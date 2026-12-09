export type ProjectStatus = 'planning' | 'in_progress' | 'completed' | 'on_hold'

export interface Project {
  id: string
  name: string
  description: string | null
  logo_path: string | null
  status: ProjectStatus
  start_date: string | null
  target_date: string | null
  created_by: string
  created_at: string
}

export type ModuleStatus = 'pending' | 'for data gathering' | 'for_data_gathering' | 'development' | 'pm_review' | 'for_qa' | 'auditing' | 'trainee_approve' | 'for revision' | 'for_revision' | 'revision' | 'revising' | 'qa_approved' | 'deployment' | 'deployed' | 'on_hold'

export interface ProjectModule {
  id: string
  project_id: string
  name: string
  description: string | null
  priority: string
  status: ModuleStatus
  created_at: string
  qa_acknowledged_at?: string | null
  qa_acknowledged_by?: string | null
  qa_acknowledged_by_name?: string | null
  qa_result_acknowledged_at?: string | null
  qa_result_acknowledged_by?: string | null
  qa_result_acknowledged_by_name?: string | null
  module_document_url?: string | null
  qa_result_document_url?: string | null
  assigned_developer_id?: string | null
  assigned_developer_name?: string | null
  assigned_auditor?: string | null
  assigned_auditor_name?: string | null
  category?: string | null
  platform?: string | null
  workstream?: string | null
  revision_count?: number
  deadline?: string | null
  development_date?: string | null
  website_link?: string | null
  on_hold_remarks?: string | null
  prototype?: string | null
}

export interface ProjectMember {
  project_id: string
  user_id: string
  is_owner: boolean
  created_at: string
  profiles?: {
    full_name: string
    role: string
  }
}
