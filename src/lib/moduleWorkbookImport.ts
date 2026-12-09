import ExcelJS from 'exceljs'
import { MODULE_STATUSES, STATUS_GROUPS } from '@/lib/moduleStatuses'
import { PLATFORM_OPTIONS, WORKSTREAM_OPTIONS } from '@/lib/moduleClassifications'

export const MODULE_IMPORT_HEADERS = [
  'Module Name',
  'Category',
  'Platform',
  'Workstream',
  'Priority',
  'Developer',
  'Developer ID',
  'Status',
  'Development Date',
  'Deadline',
  'Revision Count',
  'Website Link',
  'Module Document Link',
  'Description',
] as const

export interface ModuleImportDeveloper {
  id: string
  full_name: string
}

export interface ModuleImportRecord {
  name: string
  category: string
  platform: string | null
  workstream: string | null
  priority: string
  assigned_developer_id: string | null
  status: string
  development_date: string | null
  deadline: string
  revision_count: number
  website_link: string | null
  module_document_url: string | null
  description: string | null
}

export interface ModuleWorkbookParseResult {
  records: ModuleImportRecord[]
  errors: string[]
  rowCount: number
}

const MAX_IMPORT_ROWS = 500
const MAX_REPORTED_ERRORS = 100

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, ' ')
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function datePartsToIso(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function parseDateCell(value: unknown, displayText: string): { value: string | null; invalid: boolean } {
  if ((value == null || (typeof value === 'string' && !value.trim())) && !displayText.trim()) {
    return { value: null, invalid: false }
  }

  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return {
      value: datePartsToIso(value.getFullYear(), value.getMonth() + 1, value.getDate()),
      invalid: false,
    }
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000)
    return { value: date.toISOString().slice(0, 10), invalid: false }
  }

  const text = displayText.trim()
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text)
  if (isoMatch) {
    const value = datePartsToIso(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]))
    return { value, invalid: !value }
  }

  const usDateMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text)
  if (usDateMatch) {
    const value = datePartsToIso(Number(usDateMatch[3]), Number(usDateMatch[1]), Number(usDateMatch[2]))
    return { value, invalid: !value }
  }

  return { value: null, invalid: true }
}

function parseHttpUrl(value: string): string | null | false {
  const text = value.trim()
  if (!text) return null
  try {
    const url = new URL(text)
    return url.protocol === 'http:' || url.protocol === 'https:' ? text : false
  } catch {
    return false
  }
}

export async function parseModuleWorkbook(
  data: ArrayBuffer,
  developers: readonly ModuleImportDeveloper[],
): Promise<ModuleWorkbookParseResult> {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(data as never)
  const worksheet = workbook.getWorksheet('Modules') ?? workbook.worksheets[0]
  if (!worksheet) return { records: [], errors: ['The workbook has no worksheets.'], rowCount: 0 }

  let headerRowNumber = 0
  let headers = new Map<string, number>()
  for (let rowNumber = 1; rowNumber <= Math.min(5, worksheet.rowCount); rowNumber += 1) {
    const row = worksheet.getRow(rowNumber)
    const candidateHeaders = new Map<string, number>()
    for (let columnNumber = 1; columnNumber <= row.cellCount; columnNumber += 1) {
      const header = normalizeHeader(row.getCell(columnNumber).text)
      if (header) candidateHeaders.set(header, columnNumber)
    }
    if (candidateHeaders.has('module name')) {
      headerRowNumber = rowNumber
      headers = candidateHeaders
      break
    }
  }

  if (!headerRowNumber) {
    return { records: [], errors: ['A header row containing "Module Name" was not found in the first five rows.'], rowCount: 0 }
  }

  const requiredHeaders = ['Module Name', 'Deadline']
  const missingHeaders = requiredHeaders.filter((header) => !headers.has(normalizeHeader(header)))
  if (missingHeaders.length > 0) {
    return {
      records: [],
      errors: [`Missing required columns: ${missingHeaders.join(', ')}.`],
      rowCount: 0,
    }
  }

  const records: ModuleImportRecord[] = []
  const errors: string[] = []
  let rowCount = 0
  let suppressedErrors = 0
  const reportError = (message: string) => {
    if (errors.length < MAX_REPORTED_ERRORS) errors.push(message)
    else suppressedErrors += 1
  }
  const allowedStatuses = new Set<string>(STATUS_GROUPS.createManager)
  const availableStatusLabels = MODULE_STATUSES
    .filter((item) => allowedStatuses.has(item.value))
    .map((item) => item.label)
    .join(', ')
  const developerNames = new Map<string, ModuleImportDeveloper[]>()
  const developersById = new Map(developers.map((developer) => [developer.id, developer]))
  for (const developer of developers) {
    const key = normalizeText(developer.full_name)
    const matches = developerNames.get(key) ?? []
    matches.push(developer)
    developerNames.set(key, matches)
  }

  for (let rowNumber = headerRowNumber + 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber)
    const hasValues = Array.from(headers.values()).some((columnNumber) => row.getCell(columnNumber).text.trim())
    if (!hasValues) continue
    rowCount += 1
    if (rowCount > MAX_IMPORT_ROWS) {
      reportError(`The workbook exceeds the ${MAX_IMPORT_ROWS}-row import limit.`)
      break
    }

    let hasRowError = false
    const addRowError = (message: string) => {
      hasRowError = true
      reportError(`Row ${rowNumber}: ${message}`)
    }
    const getCell = (header: string) => {
      const columnNumber = headers.get(normalizeHeader(header))
      return columnNumber ? row.getCell(columnNumber) : null
    }
    const getText = (header: string) => getCell(header)?.text.trim() ?? ''

    const name = getText('Module Name')
    if (!name) addRowError('Module Name is required.')

    const categoryText = normalizeText(getText('Category')).replace(/ /g, '_')
    const category = !categoryText
      ? 'new_module'
      : categoryText === 'new_module' || categoryText === 'revise_module'
        ? categoryText
        : null
    if (!category) addRowError('Category must be New Module or Revise Module.')

    const priority = normalizeText(getText('Priority')) || 'medium'
    if (!['critical', 'high', 'medium', 'low'].includes(priority)) {
      addRowError('Priority must be Critical, High, Medium, or Low.')
    }

    const statusText = normalizeText(getText('Status')) || 'pending'
    const status = MODULE_STATUSES.find((item) =>
      normalizeText(item.value) === statusText || normalizeText(item.label) === statusText,
    )?.value
    if (!status) {
      addRowError(`Status is not recognized. Available statuses: ${availableStatusLabels}.`)
    } else if (!allowedStatuses.has(status)) {
      const label = MODULE_STATUSES.find((item) => item.value === status)?.label || status
      addRowError(`Status "${label}" is unavailable for new modules. Available statuses: ${availableStatusLabels}.`)
    }

    const deadlineCell = getCell('Deadline')
    const deadline = deadlineCell
      ? parseDateCell(deadlineCell.value, deadlineCell.text)
      : { value: null, invalid: false }
    if (!deadline.value) addRowError(deadline.invalid ? 'Deadline is not a valid date.' : 'Deadline is required.')

    const developmentDateCell = getCell('Development Date')
    const developmentDate = developmentDateCell
      ? parseDateCell(developmentDateCell.value, developmentDateCell.text)
      : { value: null, invalid: false }
    if (developmentDate.invalid) addRowError('Development Date is not a valid date.')

    const platformText = normalizeText(getText('Platform'))
    const platform = platformText
      ? PLATFORM_OPTIONS.find((option) => normalizeText(option.value) === platformText || normalizeText(option.label) === platformText)?.value ?? null
      : null
    if (platformText && !platform) addRowError('Platform must be Web, Mobile, or Kiosk.')

    const workstreamText = normalizeText(getText('Workstream'))
    const workstream = workstreamText
      ? WORKSTREAM_OPTIONS.find((option) => normalizeText(option.value) === workstreamText || normalizeText(option.label) === workstreamText)?.value ?? null
      : null
    if (workstreamText && !workstream) addRowError('Workstream must be Reports or Operations.')

    const developerName = getText('Developer')
    const developerId = getText('Developer ID')
    let assignedDeveloperId: string | null = null
    if (developerId) {
      const developer = developersById.get(developerId)
      if (!developer) {
        addRowError('Developer ID is not a developer assigned to this project.')
      } else if (developerName && normalizeText(developerName) !== 'unassigned' && normalizeText(developerName) !== normalizeText(developer.full_name)) {
        addRowError('Developer name does not match Developer ID.')
      } else {
        assignedDeveloperId = developerId
      }
    } else if (developerName && normalizeText(developerName) !== 'unassigned') {
      const matches = developerNames.get(normalizeText(developerName)) ?? []
      if (matches.length === 0) addRowError(`Developer "${developerName}" is not assigned to this project.`)
      else if (matches.length > 1) addRowError(`Developer "${developerName}" is ambiguous; provide a Developer ID.`)
      else assignedDeveloperId = matches[0].id
    }

    const websiteLink = parseHttpUrl(getText('Website Link'))
    if (websiteLink === false) addRowError('Website Link must be a valid HTTP or HTTPS URL.')
    const moduleDocumentUrl = parseHttpUrl(getText('Module Document Link'))
    if (moduleDocumentUrl === false) addRowError('Module Document Link must be a valid HTTP or HTTPS URL.')

    const revisionText = getText('Revision Count')
    const revisionCount = revisionText ? Number(revisionText) : 0
    if (!Number.isInteger(revisionCount) || revisionCount < 0) {
      addRowError('Revision Count must be a whole number greater than or equal to zero.')
    }

    if (!hasRowError) {
      records.push({
        name,
        category: category!,
        platform,
        workstream,
        priority,
        assigned_developer_id: assignedDeveloperId,
        status: status!,
        development_date: developmentDate.value,
        deadline: deadline.value!,
        revision_count: revisionCount,
        website_link: websiteLink === false ? null : websiteLink,
        module_document_url: moduleDocumentUrl === false ? null : moduleDocumentUrl,
        description: getText('Description') || null,
      })
    }
  }

  if (rowCount === 0) reportError('The worksheet does not contain any module rows.')
  if (suppressedErrors > 0) errors.push(`${suppressedErrors} additional validation errors were omitted.`)

  return { records, errors, rowCount }
}