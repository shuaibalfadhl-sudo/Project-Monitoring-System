'use client'

import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import {
  parseModuleWorkbook,
  type ModuleImportDeveloper,
  type ModuleImportRecord,
} from '@/lib/moduleWorkbookImport'

const MAX_FILE_BYTES = 10 * 1024 * 1024

function importErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : 'The workbook could not be read.'
  if (/anchors/i.test(message)) {
    return 'This workbook contains embedded images, charts, shapes, or unsupported drawing objects. Remove them or copy the module data into a clean .xlsx workbook.'
  }
  return message
}

export default function ImportModulesButton({
  projectId,
}: {
  projectId: string
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [isParsing, setIsParsing] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [fileName, setFileName] = useState('')
  const [records, setRecords] = useState<ModuleImportRecord[]>([])
  const [validationErrors, setValidationErrors] = useState<string[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()
  const supabase = createClient()

  function resetImport() {
    setFileName('')
    setRecords([])
    setValidationErrors([])
    if (inputRef.current) inputRef.current.value = ''
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setFileName(file.name)
    setRecords([])
    setValidationErrors([])
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setValidationErrors(['Choose an Excel workbook in .xlsx format.'])
      return
    }
    if (file.size > MAX_FILE_BYTES) {
      setValidationErrors(['The workbook must be 10 MB or smaller.'])
      return
    }

    setIsParsing(true)
    try {
      const { data, error } = await supabase
        .from('project_members')
        .select('user_id, profiles!inner(full_name, role)')
        .eq('project_id', projectId)
        .in('profiles.role', ['developer', 'devops', 'trainee'])

      if (error) throw error

      const memberRows = (data ?? []) as unknown as {
        user_id: string
        profiles: { full_name: string | null } | null
      }[]
      const developers: ModuleImportDeveloper[] = memberRows.map((member) => ({
        id: member.user_id,
        full_name: member.profiles?.full_name || '',
      }))
      const result = await parseModuleWorkbook(await file.arrayBuffer(), developers)
      setRecords(result.records)
      setValidationErrors(result.errors)
      if (result.errors.length === 0) {
        toast.success(`${result.rowCount} module rows are ready to import.`)
      }
    } catch (error) {
      setValidationErrors([importErrorMessage(error)])
    } finally {
      setIsParsing(false)
    }
  }

  async function importModules() {
    if (records.length === 0 || validationErrors.length > 0) return
    setIsImporting(true)
    const payload = records.map((record) => ({ ...record, project_id: projectId }))

    try {
      const { error } = await supabase.from('project_modules').insert(payload)
      if (error) throw error

      toast.success(`${records.length} modules imported successfully.`)
      setIsOpen(false)
      resetImport()
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The modules could not be imported.')
    } finally {
      setIsImporting(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 16V4m-4 4 4-4 4 4M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
        </svg>
        Import Excel
      </button>

      {isOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-modules-title"
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <header className="border-b border-gray-100 bg-gray-50/50 px-6 py-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 id="import-modules-title" className="text-xl font-extrabold text-[var(--sys-primary-text)]">Import Modules</h2>
              <p className="mt-1 text-sm font-medium text-gray-500 dark:text-slate-400">
                Add complete module rows from an .xlsx workbook.
              </p>
            </header>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
              <section aria-labelledby="module-import-rules-title" className="space-y-3">
                <h3 id="module-import-rules-title" className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                  Import Rules
                </h3>
                <ul className="grid gap-x-6 gap-y-3 text-xs leading-relaxed text-gray-600 dark:text-slate-300 sm:grid-cols-2">
                  <li><strong className="text-slate-800 dark:text-slate-100">Workbook:</strong> .xlsx only, up to 10 MB and 500 module rows. Use a data-only sheet without embedded pictures, charts, or shapes.</li>
                  <li><strong className="text-slate-800 dark:text-slate-100">Required:</strong> Module Name and Deadline columns, with a value in both for every module row.</li>
                  <li><strong className="text-slate-800 dark:text-slate-100">Defaults:</strong> Blank or omitted Category, Priority, and Status become New Module, Medium, and Pending.</li>
                  <li><strong className="text-slate-800 dark:text-slate-100">Allowed values:</strong> Category: New Module or Revise Module. Priority: Critical, High, Medium, or Low. Platform: Web, Mobile, or Kiosk. Workstream: Reports or Operations.</li>
                  <li><strong className="text-slate-800 dark:text-slate-100">Status:</strong> Pending, For Data Gathering, Development, Developing, PM Review, For QA, Trainee Approve, or Deployed.</li>
                  <li><strong className="text-slate-800 dark:text-slate-100">Other details:</strong> Dates use MM/DD/YYYY or YYYY-MM-DD. Links must start with HTTP or HTTPS. Assigned developers must be project members; use their name or ID.</li>
                  <li><strong className="text-slate-800 dark:text-slate-100">Validation:</strong> Every row is checked first. Any error blocks the entire import; no partial rows are added.</li>
                </ul>
              </section>

              <div className="rounded-2xl border border-dashed border-gray-300 p-5 dark:border-slate-600">
                <input
                  ref={inputRef}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={handleFileChange}
                  className="sr-only"
                />
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {fileName || 'No workbook selected'}
                    </p>
                    <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">Excel .xlsx, up to 10 MB, maximum 500 module rows.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    disabled={isParsing || isImporting}
                    className="shrink-0 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-bold text-[var(--sys-primary-text)] hover:bg-gray-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Choose Excel File
                  </button>
                </div>
              </div>

              {isParsing && <p className="text-sm font-medium text-gray-500 dark:text-slate-400">Checking workbook rows...</p>}

              {validationErrors.length > 0 && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/50 dark:bg-red-950/30">
                  <p className="text-sm font-bold text-red-700 dark:text-red-300">Fix these workbook issues before importing:</p>
                  <ul className="mt-2 max-h-40 list-inside list-disc space-y-1 overflow-y-auto text-sm text-red-700 dark:text-red-300">
                    {validationErrors.slice(0, 10).map((message, index) => <li key={`${index}-${message}`}>{message}</li>)}
                  </ul>
                  {validationErrors.length > 10 && (
                    <p className="mt-2 text-xs font-semibold text-red-700 dark:text-red-300">
                      And {validationErrors.length - 10} more issue(s).
                    </p>
                  )}
                </div>
              )}

              {!isParsing && records.length > 0 && validationErrors.length === 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                  {records.length} module rows are complete and ready to import.
                </div>
              )}
            </div>

            <footer className="flex justify-end gap-3 border-t border-gray-100 bg-white px-6 py-5 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false)
                  resetImport()
                }}
                disabled={isImporting}
                className="rounded-xl bg-gray-100 px-5 py-2.5 font-bold text-gray-700 transition-colors hover:bg-gray-200 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={importModules}
                disabled={isParsing || isImporting || records.length === 0 || validationErrors.length > 0}
                className="rounded-xl bg-[var(--sys-primary)] px-5 py-2.5 font-bold text-white shadow-sm transition-colors hover:bg-[#1a2333] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isImporting ? 'Importing...' : `Import ${records.length || ''} Modules`}
              </button>
            </footer>
          </section>
        </div>,
        document.body,
      )}
    </>
  )
}