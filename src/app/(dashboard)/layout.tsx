import { getUserProfile } from '@/lib/auth-utils'
import { createClient } from '@/lib/supabase/server'
import { redirect as nextRedirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import Link from 'next/link'
import CollapsibleSidebar from '@/components/layout/CollapsibleSidebar'
import TopNavbar from '@/components/layout/TopNavbar'
import DashboardRealtime from '@/components/dashboard/DashboardRealtime'
import { cookies } from 'next/headers'
import { NavCountsProvider } from '@/context/NavCountsContext'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const profile = await getUserProfile()

  if (!profile) {
    nextRedirect('/login')
  }

  const isManager = profile.role === 'project_manager'
  const isAuditor = profile.role === 'system_auditor'

  // Fetch settings for dynamic logo and name in the sidebar
  const supabaseServer = await createClient()
  const { data: settings } = await supabaseServer
    .from('system_details')
    .select('*')
    .eq('id', 1)
    .single()
  // Fetch user's companies (RLS automatically filters to ones they are a member of)
  const { data: companies } = await supabaseServer
    .from('companies')
    .select('id, name')
    .order('name')

  // Get active company from cookie
  const cookieStore = await cookies()
  let activeCompanyId = cookieStore.get('activeCompanyId')?.value || null

  // Auto-select first company if none is selected but user has companies
  if (!activeCompanyId && companies && companies.length > 0) {
    activeCompanyId = companies[0].id
  }

  // Calculate notifications based on role and active company
  let notificationCount = 0
  let notifications: { label: string, count: number, href: string }[] = []
  let forQaCount = 0
  let traineeApproveCount = 0
  let qaRevisionCount = 0
  let pmReviewCount = 0
  let qaApprovedCount = 0
  let deploymentCount = 0
  let developmentCount = 0
  let revisionCount = 0
  let revisingCount = 0

  const weeklyTasksQuery = supabaseServer
    .from('weekly_plans')
    .select('id', { count: 'exact', head: true })
    .eq('assigned_personnel', profile.id)
    .neq('status', 'done')
    .neq('status', 'completed')
  const doneTasksQuery = supabaseServer
    .from('weekly_plans')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'done')
    .eq('created_by', profile.id)
  const [{ count: weeklyTasksCountResult }, { count: doneTasksCountResult }] = await Promise.all([
    weeklyTasksQuery,
    doneTasksQuery,
  ])
  const weeklyTasksCount = weeklyTasksCountResult ?? 0
  const doneTasksCount = doneTasksCountResult ?? 0

  if (profile.role === 'system_auditor' || profile.role === 'super_admin') {
    const statuses: string[] = []

    if (profile.role === 'super_admin') {
      const { data } = await supabaseServer
        .from('projects')
        .select('project_modules(id, status)')
      data?.forEach((project: any) => {
        project.project_modules?.forEach((module: any) => statuses.push(module.status))
      })
    } else {
      let query = supabaseServer
        .from('project_members')
        .select('projects!inner(id, company_id, project_modules(id, status))')
        .eq('user_id', profile.id)
      if (activeCompanyId) {
        query = query.eq('projects.company_id', activeCompanyId)
      }
      const { data } = await query
      data?.forEach((membership: any) => {
        membership.projects?.project_modules?.forEach((module: any) => statuses.push(module.status))
      })
    }

    forQaCount = statuses.filter((status) => status === 'for_qa' || status === 'auditing').length
    traineeApproveCount = statuses.filter((status) => status === 'trainee_approve').length

    if (forQaCount > 0) {
      notificationCount += forQaCount
      notifications.push({ label: 'For QA', count: forQaCount, href: '/qa-monitoring' })
    }
    if (traineeApproveCount > 0) {
      notificationCount += traineeApproveCount
      notifications.push({ label: 'Trainee Approve', count: traineeApproveCount, href: '/trainee-approve' })
    }
  }

  if (profile.role === 'trainee') {
    let qaQuery = supabaseServer
      .from('project_modules')
      .select('id, status, projects!inner(company_id)')
      .eq('assigned_auditor', profile.id)
      .in('status', ['for_qa', 'auditing'])
    if (activeCompanyId) {
      qaQuery = qaQuery.eq('projects.company_id', activeCompanyId)
    }
    const { data: qaModules } = await qaQuery
    let qaCount = 0

    if (qaModules && qaModules.length > 0) {
      const { data: approvedHistory } = await supabaseServer
        .from('project_module_status_history')
        .select('module_id')
        .in('module_id', qaModules.map((module) => module.id))
        .eq('status', 'trainee_approve')

      const approvedModuleIds = new Set(approvedHistory?.map((entry) => entry.module_id) || [])
      qaCount = qaModules.filter((module) => !approvedModuleIds.has(module.id)).length
    }

    forQaCount = qaCount
    if (qaCount > 0) {
      notificationCount += qaCount
      notifications.push({ label: 'QA Modules', count: qaCount, href: '/qa-monitoring' })
    }

    let devQuery = supabaseServer
      .from('project_members')
      .select('projects!inner(id, company_id, project_modules(id, status, assigned_developer_id))')
      .eq('user_id', profile.id)
    if (activeCompanyId) {
      devQuery = devQuery.eq('projects.company_id', activeCompanyId)
    }
    const { data: devMemberships } = await devQuery
    const devModules: any[] = []
    devMemberships?.forEach((d: any) => {
      d.projects?.project_modules?.forEach((m: any) => {
        if (m.assigned_developer_id === profile.id && ['development', 'developing', 'revision', 'revising'].includes(m.status)) {
          devModules.push(m)
        }
      })
    })
    developmentCount = devModules.filter(m => m.status === 'development' || m.status === 'developing').length
    revisionCount = devModules.filter(m => m.status === 'revision').length
    revisingCount = devModules.filter(m => m.status === 'revising').length
    const devWorkspaceCount = developmentCount + revisionCount + revisingCount
    if (devWorkspaceCount > 0) {
      notificationCount += devWorkspaceCount
      notifications.push({ label: 'Dev Workspace', count: devWorkspaceCount, href: '/dev-workspace' })
    }
  }

  if (profile.role === 'project_manager' || profile.role === 'super_admin') {
    let query = supabaseServer
      .from('projects')
      .select('project_modules(id, status, qa_result_document_url)')
    if (activeCompanyId) {
      query = query.eq('company_id', activeCompanyId)
    }
    if (profile.role !== 'super_admin') {
      query = query.eq('created_by', profile.id)
    }
    const { data } = await query
    let count = 0
    let pmRevCount = 0
    let qaApprCount = 0
    data?.forEach((p: any) => {
      p.project_modules?.forEach((m: any) => {
        if (m.status === 'for revision' || m.status === 'for_revision') {
          count++
        }
        if (m.status === 'pm_review') {
          pmRevCount++
        }
        if (m.status === 'qa_approved') {
          qaApprCount++
        }
      })
    })
    if (count > 0) {
      notificationCount += count
      qaRevisionCount = count
      notifications.push({ label: 'QA Revision', count, href: '/qa-revision' })
    }
    if (pmRevCount > 0) {
      notificationCount += pmRevCount
      pmReviewCount = pmRevCount
      notifications.push({ label: 'Module Review', count: pmRevCount, href: '/module-review' })
    }
    if (qaApprCount > 0) {
      notificationCount += qaApprCount
      qaApprovedCount = qaApprCount
      notifications.push({ label: 'QA Approved', count: qaApprCount, href: '/qa-approve' })
    }
  }

  if (profile.role === 'developer') {
    let query = supabaseServer
      .from('project_members')
      .select('projects!inner(id, company_id, project_modules(id, status, assigned_developer_id))')
      .eq('user_id', profile.id)
    if (activeCompanyId) {
      query = query.eq('projects.company_id', activeCompanyId)
    }
    const { data } = await query
    let devModules: any[] = []
    data?.forEach((d: any) => {
      d.projects?.project_modules?.forEach((m: any) => {
        if (m.assigned_developer_id === profile.id && ['development', 'pending', 'revision', 'revising'].includes(m.status)) {
          devModules.push(m)
        }
      })
    })

    if (devModules.length > 0) {
      const devCount = devModules.filter(m => m.status === 'development').length
      const penCount = devModules.filter(m => m.status === 'pending').length
      const revCount = devModules.filter(m => m.status === 'revision').length
      const revisingCnt = devModules.filter(m => m.status === 'revising').length

      developmentCount = devCount
      revisionCount = revCount
      revisingCount = revisingCnt
      const devWorkspaceCount = devCount + revCount + revisingCnt

      if (devWorkspaceCount > 0) {
        notifications.push({ label: 'Dev Workspace', count: devWorkspaceCount, href: '/dev-workspace' })
        notificationCount += devWorkspaceCount
      }
      if (penCount > 0) {
        notifications.push({ label: 'Pending', count: penCount, href: '/modules' })
        notificationCount += penCount
      }
    }
  }

  if (profile.role === 'super_admin') {
    let query = supabaseServer
      .from('projects')
      .select('project_modules(id, status)')
    if (activeCompanyId) {
      query = query.eq('company_id', activeCompanyId)
    }
    const { data } = await query
    let devCount = 0
    let revCount = 0
    let revisingCnt = 0
    data?.forEach((p: any) => {
      p.project_modules?.forEach((m: any) => {
        if (m.status === 'development') devCount++
        else if (m.status === 'revision') revCount++
        else if (m.status === 'revising') revisingCnt++
      })
    })
    developmentCount = devCount
    revisionCount = revCount
    revisingCount = revisingCnt
    const devWorkspaceCount = devCount + revCount + revisingCnt
    if (devWorkspaceCount > 0) {
      notifications.push({ label: 'Dev Workspace', count: devWorkspaceCount, href: '/dev-workspace' })
      notificationCount += devWorkspaceCount
    }
  }

  // DevOps Dev Workspace count — only modules assigned to them, across their
  // companies' projects (RLS-scoped).
  if (profile.role === 'devops') {
    let query = supabaseServer
      .from('projects')
      .select('project_modules(id, status, assigned_developer_id)')
    if (activeCompanyId) {
      query = query.eq('company_id', activeCompanyId)
    }
    const { data } = await query
    let devCount = 0
    let revCount = 0
    let revisingCnt = 0
    data?.forEach((p: any) => {
      p.project_modules?.forEach((m: any) => {
        if (m.assigned_developer_id !== profile.id) return
        if (m.status === 'development') devCount++
        else if (m.status === 'revision') revCount++
        else if (m.status === 'revising') revisingCnt++
      })
    })
    developmentCount = devCount
    revisionCount = revCount
    revisingCount = revisingCnt
    const devWorkspaceCount = devCount + revCount + revisingCnt
    if (devWorkspaceCount > 0) {
      notifications.push({ label: 'Dev Workspace', count: devWorkspaceCount, href: '/dev-workspace' })
      notificationCount += devWorkspaceCount
    }
  }

  // DevOps (and Super Admin) "For Deployment" count — modules in 'deployment' status.
  // DevOps sees all projects in their companies (RLS-scoped); not filtered by created_by.
  if (profile.role === 'devops' || profile.role === 'super_admin') {
    let query = supabaseServer
      .from('projects')
      .select('project_modules(id, status)')
    if (activeCompanyId) {
      query = query.eq('company_id', activeCompanyId)
    }
    const { data } = await query
    let count = 0
    data?.forEach((p: any) => {
      p.project_modules?.forEach((m: any) => {
        if (m.status === 'deployment') count++
      })
    })
    if (count > 0) {
      notificationCount += count
      deploymentCount = count
      notifications.push({ label: 'For Deployment', count, href: '/deployment' })
    }
  }

  return (
    <NavCountsProvider
      profile={profile}
      activeCompanyId={activeCompanyId}
      initialForQaCount={forQaCount}
      initialTraineeApproveCount={traineeApproveCount}
      initialQaRevisionCount={qaRevisionCount}
      initialPmReviewCount={pmReviewCount}
      initialQaApproveCount={qaApprovedCount}
      initialDeploymentCount={deploymentCount}
      initialDevelopmentCount={developmentCount}
      initialRevisionCount={revisionCount}
      initialRevisingCount={revisingCount}
      initialWeeklyTasksCount={weeklyTasksCount}
      initialDoneTasksCount={doneTasksCount}
      initialNotificationCount={notificationCount}
      initialNotifications={notifications}
    >
      <div className="pms-shell min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-row transition-colors duration-300">
        <DashboardRealtime />

        {/* Collapsible Sidebar */}
        <CollapsibleSidebar
          role={profile.role}
          systemName={settings?.system_name || null}
          systemLogoUrl={settings?.system_logo_url || null}
        />

        {/* Main Content */}
        <div className="flex-1 flex flex-col min-h-screen min-w-0">
          <TopNavbar
            profileName={profile.full_name || 'User'}
            avatarUrl={profile.avatar_path || null}
            companies={companies || []}
            initialActiveCompanyId={activeCompanyId}
            notificationCount={notificationCount}
            notifications={notifications}
            role={profile.role}
            userId={profile.id}
            forQaCount={forQaCount}
            qaRevisionCount={qaRevisionCount}
          />

          <main className="pms-main flex-1 p-4 md:p-6 overflow-y-auto">
            {children}
          </main>
        </div>
      </div>
    </NavCountsProvider>
  )
}
