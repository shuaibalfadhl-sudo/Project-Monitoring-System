import type { SupabaseClient } from '@supabase/supabase-js'

export const PROJECT_LOGO_BUCKET = 'project-logos'
export const PROJECT_LOGO_MAX_BYTES = 5 * 1024 * 1024

const LOGO_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

export function validateProjectLogoFile(file: File): string | null {
  if (!LOGO_TYPES[file.type]) return 'Choose a PNG, JPG, or WebP image.'
  if (file.size === 0) return 'That image is empty. Choose another file.'
  if (file.size > PROJECT_LOGO_MAX_BYTES) return 'Project logos must be 5 MB or smaller.'
  return null
}

export function projectLogoUrl(path: string | null | undefined): string | null {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!path || !supabaseUrl) return null

  const encodedPath = path.split('/').map(encodeURIComponent).join('/')
  return `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/${PROJECT_LOGO_BUCKET}/${encodedPath}`
}

export async function uploadProjectLogo(
  supabase: SupabaseClient,
  projectId: string,
  file: File,
): Promise<string> {
  const extension = LOGO_TYPES[file.type]
  const path = `${projectId}/${crypto.randomUUID()}.${extension}`
  const { data, error } = await supabase.storage
    .from(PROJECT_LOGO_BUCKET)
    .upload(path, file, { cacheControl: '3600', contentType: file.type, upsert: false })

  if (error) throw error
  return data.path
}

export async function removeProjectLogo(
  supabase: SupabaseClient,
  path: string | null | undefined,
): Promise<void> {
  if (!path) return
  const { error } = await supabase.storage.from(PROJECT_LOGO_BUCKET).remove([path])
  if (error) console.warn('Failed to remove project logo', error.message)
}