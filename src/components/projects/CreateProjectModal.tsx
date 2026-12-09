'use client'

import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'
import SearchableSelect from '@/components/SearchableSelect'
import ProjectLogoField from '@/components/projects/ProjectLogoField'
import { removeProjectLogo, uploadProjectLogo, validateProjectLogoFile } from '@/lib/projectLogos'

export default function CreateProjectModal() {
  const [isOpen, setIsOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const router = useRouter()
  const supabase = createClient()
  
  const [isLoading, setIsLoading] = useState(false)
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [companies, setCompanies] = useState<any[]>([])
  
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    start_date: '',
    target_date: '',
    status: 'planning',
    company_id: ''
  })

  useEffect(() => {
    setMounted(true)
    async function fetchCompanies() {
      const { data } = await supabase.from('companies').select('id, name').order('name')
      setCompanies(data || [])
      if (data && data.length > 0) {
        // Default to the company currently in view so the new project is not filtered out.
        const activeCompanyId = document.cookie
          .match(/(?:^|;\s*)activeCompanyId=([^;]+)/)?.[1]
        const preferred = activeCompanyId && data.some(c => c.id === activeCompanyId)
          ? activeCompanyId
          : data[0].id
        setFormData(prev => ({ ...prev, company_id: preferred }))
      }
    }
    fetchCompanies()
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setIsLoading(true)

    const { data: { user } } = await supabase.auth.getUser()
    
    if (!user) {
      toast.error('Authentication error. Please log in again.')
      setIsLoading(false)
      return
    }

    // Check user profile role
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    if (!profile || !['project_manager', 'developer', 'super_admin'].includes(profile.role)) {
      toast.error('Permission Denied: Your account role must be "Project Manager", "Developer" or "Super Admin" to create projects.')
      setIsLoading(false)
      return
    }

    if (!formData.company_id) {
      toast.error('Please select a company for this project.')
      setIsLoading(false)
      return
    }

    if (logoFile) {
      const logoError = validateProjectLogoFile(logoFile)
      if (logoError) {
        toast.error(logoError)
        setIsLoading(false)
        return
      }
    }

    const payload = {
      name: formData.name.trim(),
      description: formData.description?.trim() || null,
      status: formData.status,
      company_id: formData.company_id,
      start_date: formData.start_date || null,
      target_date: formData.target_date || null,
      created_by: user.id
    }

    const { data: createdProject, error } = await supabase
      .from('projects')
      .insert(payload)
      .select('id')
      .single()

    if (error) {
      if (error.message.includes('row-level security')) {
        toast.error('Database permission error: Your database role does not allow creating projects in this company.')
      } else {
        toast.error(`Error: ${error.message}`)
      }
      setIsLoading(false)
    } else {
      let logoUploadFailed = false
      if (logoFile) {
        try {
          const logoPath = await uploadProjectLogo(supabase, createdProject.id, logoFile)
          const { error: logoError } = await supabase
            .from('projects')
            .update({ logo_path: logoPath })
            .eq('id', createdProject.id)
          if (logoError) {
            await removeProjectLogo(supabase, logoPath)
            throw logoError
          }
        } catch (logoError) {
          logoUploadFailed = true
          toast.error(`Project created, but its logo could not be saved: ${logoError instanceof Error ? logoError.message : 'Unknown upload error'}`)
        }
      }

      if (!logoUploadFailed) toast.success('Project created successfully!')
      setIsOpen(false)
      setLogoFile(null)
      setFormData({
        name: '',
        description: '',
        start_date: '',
        target_date: '',
        status: 'planning',
        company_id: formData.company_id
      })
      router.refresh()
      setIsLoading(false)
    }
  }

  return (
    <>
      <button 
        onClick={() => setIsOpen(true)}
        className="py-2 px-5 bg-[var(--sys-primary)] text-white hover:bg-[#1a2333] rounded-xl font-bold text-sm whitespace-nowrap transition-colors shadow-lg"
      >
        + Create Project
      </button>

      {isOpen && mounted && createPortal(
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-gray-100 dark:border-slate-800 flex justify-between items-center bg-gray-50/50 dark:bg-slate-900">
              <h2 className="text-xl font-extrabold text-[var(--sys-primary-text)]">Create Project</h2>
              <button 
                onClick={() => setIsOpen(false)}
                className="text-gray-400 dark:text-slate-500 hover:text-gray-600 dark:hover:text-slate-300 transition-colors p-2 rounded-full hover:bg-gray-100 dark:hover:bg-slate-800"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto flex-1">
              <form id="create-project-form" onSubmit={handleSubmit} className="space-y-6">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-2">Project Name <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    required
                    className="w-full px-4 py-3 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)] font-medium dark:text-white"
                    value={formData.name}
                    onChange={(e) => setFormData({...formData, name: e.target.value})}
                  />
                </div>
                
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-2">Company <span className="text-red-500">*</span></label>
                  <SearchableSelect
                    options={companies}
                    value={formData.company_id}
                    onChange={(val) => setFormData({...formData, company_id: val})}
                    placeholder="Search and select a company..."
                  />
                </div>

                <ProjectLogoField projectName={formData.name} file={logoFile} onFileChange={setLogoFile} disabled={isLoading} />

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-2">Description</label>
                  <textarea
                    rows={3}
                    className="w-full px-4 py-3 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)] font-medium dark:text-white"
                    value={formData.description}
                    onChange={(e) => setFormData({...formData, description: e.target.value})}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-2">Start Date</label>
                    <input
                      type="date"
                      className="w-full px-4 py-3 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)] font-medium dark:text-white"
                      value={formData.start_date}
                      onChange={(e) => setFormData({...formData, start_date: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-2">Target Date</label>
                    <input
                      type="date"
                      className="w-full px-4 py-3 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)] font-medium dark:text-white"
                      value={formData.target_date}
                      onChange={(e) => setFormData({...formData, target_date: e.target.value})}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-2">Status</label>
                  <select
                    className="w-full px-4 py-3 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)] font-medium dark:text-white"
                    value={formData.status}
                    onChange={(e) => setFormData({...formData, status: e.target.value})}
                  >
                    <option value="planning">Planning</option>
                    <option value="in_progress">In Progress</option>
                    <option value="completed">Completed</option>
                    <option value="on_hold">On Hold</option>
                  </select>
                </div>
              </form>
            </div>

            <div className="p-6 border-t border-gray-100 dark:border-slate-800 flex justify-end gap-3 bg-white dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-6 py-2.5 bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700 rounded-xl font-bold transition-colors"
                disabled={isLoading}
              >
                Cancel
              </button>
              <button
                form="create-project-form"
                type="submit"
                disabled={isLoading}
                className="px-6 py-2.5 text-white bg-[var(--sys-primary)] hover:bg-[#1a2333] rounded-xl font-bold transition-colors shadow-lg disabled:opacity-50"
              >
                {isLoading ? 'Creating...' : 'Create Project'}
              </button>
            </div>
          </div>
        </div>
      , document.body)}
    </>
  )
}
