'use client'

import { useState, useEffect, use } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'
import SearchableSelect from '@/components/SearchableSelect'
import ProjectLogoField from '@/components/projects/ProjectLogoField'
import { removeProjectLogo, uploadProjectLogo, validateProjectLogoFile } from '@/lib/projectLogos'

export default function EditProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const resolvedParams = use(params)
  const router = useRouter()
  const supabase = createClient()
  
  const [isLoading, setIsLoading] = useState(false)
  const [isFetching, setIsFetching] = useState(true)
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [currentLogoPath, setCurrentLogoPath] = useState<string | null>(null)
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    start_date: '',
    target_date: '',
    status: 'planning',
    company_id: ''
  })
  
  const [companies, setCompanies] = useState<any[]>([])

  useEffect(() => {
    async function fetchProject() {
      const { data, error } = await supabase
        .from('projects')
        .select('*')
        .eq('id', resolvedParams.projectId)
        .single()
        
      if (data) {
        setCurrentLogoPath(data.logo_path || null)
        setFormData({
          name: data.name,
          description: data.description || '',
          start_date: data.start_date || '',
          target_date: data.target_date || '',
          status: data.status,
          company_id: data.company_id || ''
        })
      }
      
      const { data: companiesData } = await supabase.from('companies').select('id, name').order('name')
      setCompanies(companiesData || [])
      if (error) {
        toast.error('Could not load project')
        router.push('/projects')
      }
      setIsFetching(false)
    }
    fetchProject()
  }, [resolvedParams.projectId, supabase, router])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setIsLoading(true)

    if (logoFile) {
      const logoError = validateProjectLogoFile(logoFile)
      if (logoError) {
        toast.error(logoError)
        setIsLoading(false)
        return
      }
    }

    let logoPath = currentLogoPath
    if (logoFile) {
      try {
        logoPath = await uploadProjectLogo(supabase, resolvedParams.projectId, logoFile)
      } catch (logoError) {
        toast.error(logoError instanceof Error ? logoError.message : 'Could not upload project logo.')
        setIsLoading(false)
        return
      }
    }

    const { error } = await supabase
      .from('projects')
      .update({ ...formData, logo_path: logoPath })
      .eq('id', resolvedParams.projectId)

    if (error) {
      if (logoFile && logoPath !== currentLogoPath) await removeProjectLogo(supabase, logoPath)
      toast.error(error.message)
      setIsLoading(false)
    } else {
      if (logoFile && currentLogoPath) await removeProjectLogo(supabase, currentLogoPath)
      toast.success('Project updated successfully!')
      router.push(`/projects/${resolvedParams.projectId}`)
      router.refresh()
    }
  }

  if (isFetching) return <div className="p-12 text-center text-gray-500 font-medium">Loading project data...</div>

  return (
    <div className="max-w-2xl mx-auto bg-white p-8 sm:p-10 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
      <h1 className="text-3xl font-extrabold text-[var(--sys-primary-text)] mb-8">Edit Project</h1>
      <form onSubmit={handleSubmit} className="space-y-6">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Project Name <span className="text-red-500">*</span></label>
          <input type="text" required className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)] font-medium" value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} />
        </div>
        
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Company <span className="text-red-500">*</span></label>
          <SearchableSelect
            options={companies}
            value={formData.company_id}
            onChange={(val) => setFormData({...formData, company_id: val})}
            placeholder="Search and select a company..."
          />
        </div>
        <ProjectLogoField projectName={formData.name} file={logoFile} onFileChange={setLogoFile} currentLogoPath={currentLogoPath} disabled={isLoading} />
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Description</label>
          <textarea rows={3} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)] font-medium" value={formData.description} onChange={(e) => setFormData({...formData, description: e.target.value})} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Start Date</label>
            <input type="date" className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)] font-medium" value={formData.start_date} onChange={(e) => setFormData({...formData, start_date: e.target.value})} />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Target Date</label>
            <input type="date" className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)] font-medium" value={formData.target_date} onChange={(e) => setFormData({...formData, target_date: e.target.value})} />
          </div>
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Status</label>
          <select className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)] font-medium" value={formData.status} onChange={(e) => setFormData({...formData, status: e.target.value})}>
            <option value="planning">Planning</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="on_hold">On Hold</option>
          </select>
        </div>
        <div className="pt-4 flex gap-4">
          <button type="button" onClick={() => router.back()} className="flex-1 py-3.5 px-4 bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-xl font-bold transition-colors">Cancel</button>
          <button type="submit" disabled={isLoading} className="flex-1 py-3.5 px-4 text-white bg-[var(--sys-primary)] hover:bg-[#1a2333] rounded-xl font-bold transition-colors shadow-lg disabled:opacity-50">
            {isLoading ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  )
}
