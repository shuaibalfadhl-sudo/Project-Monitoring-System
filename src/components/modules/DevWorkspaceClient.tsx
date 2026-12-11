"use client";

import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/lib/supabase/client";
import { requestRefresh } from "@/lib/coalescedRefresh";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import DocumentHistorySection from "@/components/modules/DocumentHistorySection";
import StatusHistorySection from "@/components/modules/StatusHistorySection";
import ModuleFeedbackList from "@/components/weekly-plans/ModuleFeedbackList";
import ModuleFeedbackForm from "@/components/modules/ModuleFeedbackForm";
import { submitModuleStatusWithFeedback } from "@/lib/moduleFeedback";
import type { ModuleFeedbackDraft } from "@/types/moduleFeedback";
import ConfirmStatusModal from "@/components/modules/ConfirmStatusModal";
import ModuleClassChips from "@/components/modules/ModuleClassChips";
import OnHoldReasonNote from "@/components/modules/OnHoldReasonNote";
import QaResultCard from "@/components/modules/QaResultCard";
import PrototypeSection from "@/components/modules/PrototypeSection";
import { statusLabel as registryStatusLabel, statusBadgeClass, STATUS_GROUPS, statusesIn } from "@/lib/moduleStatuses";
import ModuleSortSelect from "@/components/ui/ModuleSortSelect";
import { sortModuleList, type ModuleSortOrder } from "@/lib/moduleSorting";

interface DevModule {
  id: string;
  name: string;
  description: string | null;
  priority: string;
  status: string;
  created_at?: string | null;
  updated_at?: string | null;
  deadline?: string | null;
  category?: string | null;
  platform?: string | null;
  workstream?: string | null;
  on_hold_remarks?: string | null;
  assigned_developer_name?: string | null;
  module_document_url?: string | null;
  website_link?: string | null;
  qa_result_document_url?: string | null;
  prototype?: string | null;
  project: {
    id: string;
    name: string;
  };
}

interface DevWorkspaceClientProps {
  initialModules: DevModule[];
  isSuperAdmin?: boolean;
}

export default function DevWorkspaceClient({ initialModules, isSuperAdmin = false }: DevWorkspaceClientProps) {
  const [modules, setModules] = useState<DevModule[]>(initialModules);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState<ModuleSortOrder>("default");
  const [projectFilter, setProjectFilter] = useState("all");
  const [isProjectDropdownOpen, setIsProjectDropdownOpen] = useState(false);
  const [projectSearch, setProjectSearch] = useState("");
  const projectDropdownRef = useRef<HTMLDivElement>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [selectedModule, setSelectedModule] = useState<DevModule | null>(null);
  const [statusChangeTarget, setStatusChangeTarget] = useState<{
    module: DevModule;
    newStatus: "revising" | "pm_review" | "developing";
    actionLabel: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [moduleFeedbackDraft, setModuleFeedbackDraft] = useState<ModuleFeedbackDraft>({ text: "", files: [] });
  const [websiteLinkDraft, setWebsiteLinkDraft] = useState("");

  const router = useRouter();
  const supabase = createClient();

  const closeModuleDetails = () => {
    setSelectedModule(null);
    setModuleFeedbackDraft({ text: "", files: [] });
  };

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    setModules(initialModules);
  }, [initialModules]);

  useEffect(() => {
    const channel = supabase
      .channel("dev-workspace-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "project_modules" }, () => {
        requestRefresh(router.refresh); // one shared refresh for all listeners (lib/coalescedRefresh)
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [supabase, router]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        projectDropdownRef.current &&
        !projectDropdownRef.current.contains(event.target as Node)
      ) {
        setIsProjectDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleConfirmStatusChange = async () => {
    if (!statusChangeTarget) return;
    const { module: mod, newStatus, actionLabel } = statusChangeTarget;
    const websiteLink = websiteLinkDraft.trim();
    if (newStatus === "pm_review" && !websiteLink) {
      toast.error("Please enter the website link before submitting for PM Review.");
      return;
    }
    if (newStatus === "pm_review") {
      try {
        const url = new URL(websiteLink);
        if (url.protocol !== "http:" && url.protocol !== "https:") {
          throw new Error("Invalid protocol");
        }
      } catch {
        toast.error("Please enter a valid website URL starting with http:// or https://.");
        return;
      }
    }
    setSubmittingId(mod.id);
    try {
      const payload: Record<string, string> = { status: newStatus };
      if (newStatus === "pm_review") payload.website_link = websiteLink;

      await submitModuleStatusWithFeedback(supabase, {
        moduleId: mod.id,
        draft: newStatus === "pm_review" ? moduleFeedbackDraft : { text: "", files: [] },
        updateStatus: () =>
          supabase
            .from("project_modules")
            .update(payload)
            .eq("id", mod.id),
      });

      setModuleFeedbackDraft({ text: "", files: [] });

      if (newStatus === "pm_review") {
        setModules((prev) => prev.filter((m) => m.id !== mod.id));
        if (selectedModule?.id === mod.id) setSelectedModule(null);
        toast.success(`"${mod.name}" submitted for PM Review`);
      } else {
        setModules((prev) =>
          prev.map((m) => (m.id === mod.id ? { ...m, status: newStatus } : m))
        );
        if (selectedModule?.id === mod.id) {
          setSelectedModule((prev) => (prev ? { ...prev, status: newStatus } : null));
        }
        const label = newStatus === "developing" ? "Developing" : "Revising";
        toast.success(`"${mod.name}" status updated to ${label}`);
      }

      setStatusChangeTarget(null);
      router.refresh();
    } catch (err: unknown) {
      console.error("Error changing module status:", err);
      const message =
        err && typeof err === "object" && "message" in err && typeof err.message === "string"
          ? err.message
          : null;
      toast.error(
        message
          ? `Could not ${actionLabel.toLowerCase()}: ${message}`
          : `Could not ${actionLabel.toLowerCase()}. Your feedback draft was kept so you can retry.`
      );
    } finally {
      setSubmittingId(null);
    }
  };

  const openStatusModal = (mod: DevModule) => {
    const act = nextAction(mod);
    setModuleFeedbackDraft({ text: "", files: [] });
    setWebsiteLinkDraft(act.newStatus === "pm_review" ? mod.website_link?.trim() || "" : "");
    setStatusChangeTarget({ module: mod, newStatus: act.newStatus, actionLabel: act.actionLabel });
  };

  // Map a module's current status to its next developer action
  const nextAction = (mod: DevModule) => {
    if (mod.status === "revision")
      return { newStatus: "revising" as const, actionLabel: "Start Revision" };
    if (mod.status === "development")
      return { newStatus: "developing" as const, actionLabel: "Start Development" };
    return { newStatus: "pm_review" as const, actionLabel: "Submit for PM Review" };
  };

  const actionButtonClass = (ns: "revising" | "developing" | "pm_review") =>
    ns === "revising"
      ? "bg-purple-600 hover:bg-purple-700 active:scale-95"
      : ns === "developing"
      ? "bg-blue-600 hover:bg-blue-700 active:scale-95"
      : "bg-indigo-600 hover:bg-indigo-700 active:scale-95";

  const actionButtonText = (ns: "revising" | "developing" | "pm_review") =>
    ns === "pm_review" ? "For PM Review" : ns === "developing" ? "Start Development" : "Start Revision";

  const actionBusyText = (ns: "revising" | "developing" | "pm_review") =>
    ns === "pm_review" ? "Submitting..." : "Starting...";

  const statusLabel = (s?: string) => registryStatusLabel(s);

  const getPriorityColor = (priority?: string) => {
    switch (priority) {
      case "critical": return "bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-400 border-red-200 dark:border-red-800/50";
      case "high": return "bg-orange-100 dark:bg-orange-900/40 text-orange-800 dark:text-orange-400 border-orange-200 dark:border-orange-800/50";
      case "medium": return "bg-yellow-100 dark:bg-yellow-900/40 text-yellow-800 dark:text-yellow-400 border-yellow-200 dark:border-yellow-800/50";
      case "low": return "bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-400 border-green-200 dark:border-green-800/50";
      default: return "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700";
    }
  };

  const getStatusBadge = (status: string) => statusBadgeClass(status);

  const generatePagination = (current: number, total: number) => {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    if (current <= 3) return [1, 2, 3, 4, "...", total];
    if (current >= total - 2) return [1, "...", total - 3, total - 2, total - 1, total];
    return [1, "...", current - 1, current, current + 1, "...", total];
  };

  const projectOptions = Array.from(
    new Map(modules.map((m) => [m.project.id, m.project.name] as [string, string])).entries(),
  )
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const filtered = sortModuleList(
    modules.filter((m) => {
      const term = searchTerm.toLowerCase();
      const matchSearch = m.name.toLowerCase().includes(term) ||
        m.project.name.toLowerCase().includes(term) ||
        (m.assigned_developer_name?.toLowerCase().includes(term) ?? false);
      const matchStatus = statusFilter === "all" || m.status === statusFilter;
      const matchPriority = priorityFilter === "all" || m.priority === priorityFilter;
      const matchProject = projectFilter === "all" || m.project.id === projectFilter;
      return matchSearch && matchStatus && matchPriority && matchProject;
    }),
    sortOrder,
  );

  const totalPages = Math.ceil(filtered.length / itemsPerPage);
  const paginated = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  const devCount = filtered.filter((m) => m.status === "development").length;
  const developingCount = filtered.filter((m) => m.status === "developing").length;
  const revisionCount = filtered.filter((m) => m.status === "revision").length;
  const revCount = filtered.filter((m) => m.status === "revising").length;

  return (
    <div className="w-full bg-white dark:bg-slate-900 p-8 sm:p-10 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] transition-colors duration-300">
      <h1 className="text-3xl font-extrabold text-[var(--sys-primary-text)] mb-6">Dev Workspace</h1>

      <div className="mb-8 flex flex-col items-start gap-4">
        <div className="flex gap-4 flex-wrap">
          <div className="pms-pipeline-stat pms-pipeline-stat-blue bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-900/30 p-5 rounded-2xl shadow-sm min-w-44">
            <h3 className="text-xs font-bold text-blue-700 dark:text-blue-400 uppercase tracking-wider mb-1">In Development</h3>
            <p className="text-4xl font-black text-blue-600 dark:text-blue-400">{devCount}</p>
          </div>
          <div className="pms-pipeline-stat pms-pipeline-stat-cyan bg-cyan-50 dark:bg-cyan-900/20 border border-cyan-100 dark:border-cyan-900/30 p-5 rounded-2xl shadow-sm min-w-44">
            <h3 className="text-xs font-bold text-cyan-700 dark:text-cyan-400 uppercase tracking-wider mb-1">Developing</h3>
            <p className="text-4xl font-black text-cyan-600 dark:text-cyan-400">{developingCount}</p>
          </div>
          <div className="pms-pipeline-stat pms-pipeline-stat-rose bg-rose-50 dark:bg-rose-900/20 border border-rose-100 dark:border-rose-900/30 p-5 rounded-2xl shadow-sm min-w-44">
            <h3 className="text-xs font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider mb-1">Revision</h3>
            <p className="text-4xl font-black text-rose-600 dark:text-rose-400">{revisionCount}</p>
          </div>
          <div className="pms-pipeline-stat pms-pipeline-stat-purple bg-purple-50 dark:bg-purple-900/20 border border-purple-100 dark:border-purple-900/30 p-5 rounded-2xl shadow-sm min-w-44">
            <h3 className="text-xs font-bold text-purple-700 dark:text-purple-400 uppercase tracking-wider mb-1">Revising</h3>
            <p className="text-4xl font-black text-purple-600 dark:text-purple-400">{revCount}</p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row w-full gap-3 items-center sm:justify-end">
          <button
            onClick={() => { setIsRefreshing(true); router.refresh(); setTimeout(() => setIsRefreshing(false), 1000); }}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-3 py-2 border border-gray-200 dark:border-slate-700 rounded-xl text-sm font-medium bg-white dark:bg-slate-800 text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-60"
          >
            <svg className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </button>

          <div className="relative w-full sm:w-96">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <svg className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              className="w-full pl-10 pr-4 py-2 border border-gray-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium bg-white dark:bg-slate-800 dark:text-white transition-colors"
              placeholder="Search modules, projects, developers..."
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
            />
          </div>

          {/* Project Filter (searchable) */}
          <div ref={projectDropdownRef} className="relative w-full sm:w-64">
            <button
              type="button"
              onClick={() => setIsProjectDropdownOpen((o) => !o)}
              className="w-full px-4 py-2 border border-gray-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium bg-white dark:bg-slate-800 dark:text-white transition-colors flex justify-between items-center gap-2 text-left"
            >
              <span className="truncate">
                {projectFilter === "all"
                  ? "All Projects"
                  : projectOptions.find((p) => p.id === projectFilter)?.name || "All Projects"}
              </span>
              <svg
                className={`w-4 h-4 shrink-0 text-gray-500 dark:text-slate-400 transition-transform ${isProjectDropdownOpen ? "rotate-180" : ""}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {isProjectDropdownOpen && (
              <div className="absolute z-50 w-full mt-1 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl shadow-lg max-h-60 flex flex-col overflow-hidden">
                <div className="p-2 border-b border-gray-100 dark:border-slate-700 bg-white dark:bg-slate-800">
                  <input
                    type="text"
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm dark:text-white"
                    placeholder="Search projects..."
                    value={projectSearch}
                    onChange={(e) => setProjectSearch(e.target.value)}
                    autoFocus
                  />
                </div>
                <div className="overflow-y-auto p-1 flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      setProjectFilter("all");
                      setIsProjectDropdownOpen(false);
                      setProjectSearch("");
                      setCurrentPage(1);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium ${projectFilter === "all" ? "bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300" : "text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-700"}`}
                  >
                    All Projects
                  </button>
                  {projectOptions
                    .filter((p) => p.name.toLowerCase().includes(projectSearch.toLowerCase()))
                    .map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setProjectFilter(p.id);
                          setIsProjectDropdownOpen(false);
                          setProjectSearch("");
                          setCurrentPage(1);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium truncate ${projectFilter === p.id ? "bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300" : "text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-700"}`}
                      >
                        {p.name}
                      </button>
                    ))}
                  {projectOptions.filter((p) => p.name.toLowerCase().includes(projectSearch.toLowerCase())).length === 0 && (
                    <div className="px-3 py-4 text-center text-sm text-gray-500 dark:text-slate-400 font-medium">
                      No projects found.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <select
            className="w-full sm:w-40 px-4 py-2 border border-gray-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium bg-white dark:bg-slate-800 dark:text-white transition-colors"
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
          >
            <option value="all">All Statuses</option>
            {statusesIn(STATUS_GROUPS.devWorkspace).map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>

          <select
            className="w-full sm:w-32 px-4 py-2 border border-gray-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium bg-white dark:bg-slate-800 dark:text-white transition-colors"
            value={priorityFilter}
            onChange={(e) => { setPriorityFilter(e.target.value); setCurrentPage(1); }}
          >
            <option value="all">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <ModuleSortSelect
            value={sortOrder}
            onChange={(value) => {
              setSortOrder(value);
              setCurrentPage(1);
            }}
            accentClass="focus:ring-blue-500"
          />
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden transition-colors duration-300">
        {filtered.length === 0 ? (
          <div className="text-center py-12 bg-gray-50/50 dark:bg-slate-800/40">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 mx-auto mb-3 flex items-center justify-center">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <p className="text-gray-600 dark:text-slate-300 font-bold text-base">
              {modules.length === 0 ? "No modules in your workspace" : "No modules match your filters"}
            </p>
            <p className="text-gray-400 dark:text-slate-500 text-xs mt-1">
              {modules.length === 0 ? "All tasks are clear — great work!" : "Try adjusting your search or filter settings."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 dark:bg-slate-800/50 border-b-2 border-gray-100 dark:border-slate-800">
                  <th className="py-4 px-6 font-bold text-sm text-gray-500 dark:text-slate-400 uppercase tracking-wider text-center w-24">Priority</th>
                  <th className="py-4 px-6 font-bold text-sm text-gray-500 dark:text-slate-400 uppercase tracking-wider">Module Name</th>
                  <th className="py-4 px-6 font-bold text-sm text-gray-500 dark:text-slate-400 uppercase tracking-wider">Project</th>
                  {isSuperAdmin && (
                    <th className="py-4 px-6 font-bold text-sm text-gray-500 dark:text-slate-400 uppercase tracking-wider">Assigned Dev</th>
                  )}
                  <th className="py-4 px-6 font-bold text-sm text-gray-500 dark:text-slate-400 uppercase tracking-wider">Status</th>
                  <th className="py-4 px-6 font-bold text-sm text-gray-500 dark:text-slate-400 uppercase tracking-wider text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                {paginated.map((mod) => {
                  const isSubmitting = submittingId === mod.id;
                  const act = nextAction(mod);
                  return (
                    <tr
                      key={mod.id}
                      onClick={() => setSelectedModule(mod)}
                      className="hover:bg-blue-50/40 dark:hover:bg-slate-800/80 transition-colors cursor-pointer group"
                    >
                      <td className="py-4 px-6 text-center">
                        <span className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full border text-xs font-bold capitalize ${getPriorityColor(mod.priority)}`}>
                          {mod.priority}
                        </span>
                      </td>
                      <td className="py-4 px-6">
                        <span className="font-bold text-[var(--sys-primary-text)] group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors block">{mod.name}</span>
                        <ModuleClassChips platform={mod.platform} workstream={mod.workstream} />
                      </td>
                      <td className="py-4 px-6">
                        <span className="font-semibold text-gray-600 dark:text-slate-300">{mod.project.name}</span>
                      </td>
                      {isSuperAdmin && (
                        <td className="py-4 px-6">
                          {mod.assigned_developer_name ? (
                            <span className="inline-flex items-center gap-1.5">
                              <span className="w-6 h-6 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-400 text-[10px] font-black flex items-center justify-center uppercase">
                                {mod.assigned_developer_name.charAt(0)}
                              </span>
                              <span className="text-sm font-semibold text-gray-600 dark:text-slate-300">{mod.assigned_developer_name}</span>
                            </span>
                          ) : (
                            <span className="text-xs text-gray-400 dark:text-slate-500 italic">Unassigned</span>
                          )}
                        </td>
                      )}
                      <td className="py-4 px-6">
                        <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border capitalize ${getStatusBadge(mod.status)}`}>
                          {statusLabel(mod.status)}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openStatusModal(mod);
                          }}
                          disabled={isSubmitting}
                          className={`py-2 px-4 ${actionButtonClass(act.newStatus)} text-white text-xs font-bold rounded-xl transition-all shadow-md disabled:opacity-50 whitespace-nowrap`}
                        >
                          {isSubmitting ? actionBusyText(act.newStatus) : actionButtonText(act.newStatus)}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {totalPages > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between border-t border-gray-100 dark:border-slate-800 px-6 py-4 gap-4">
                <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-start">
                  <p className="text-sm text-gray-700 dark:text-slate-300 font-medium">
                    Showing <span className="font-bold">{(currentPage - 1) * itemsPerPage + (paginated.length > 0 ? 1 : 0)}</span>{" "}
                    to <span className="font-bold">{Math.min(currentPage * itemsPerPage, filtered.length)}</span>{" "}
                    of <span className="font-bold">{filtered.length}</span> modules
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-500 dark:text-slate-400 font-medium">Show</span>
                    <select
                      value={itemsPerPage}
                      onChange={(e) => { setItemsPerPage(Number(e.target.value)); setCurrentPage(1); }}
                      className="border border-gray-200 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium bg-white dark:bg-slate-800 dark:text-white px-2 py-1 cursor-pointer"
                    >
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                      <option value={20}>20</option>
                      <option value={50}>50</option>
                    </select>
                  </div>
                </div>
                {totalPages > 1 && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                      disabled={currentPage === 1}
                      className="w-8 h-8 flex items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 dark:text-slate-500 dark:hover:bg-slate-700 disabled:opacity-30 transition-colors"
                    >
                      <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M12.79 5.23a.75.75 0 01-.02 1.06L8.832 10l3.938 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z" clipRule="evenodd" />
                      </svg>
                    </button>
                    <div className="flex items-center gap-1">
                      {generatePagination(currentPage, totalPages).map((page, i) =>
                        page === "..." ? (
                          <span key={`e-${i}`} className="w-8 h-8 flex items-center justify-center text-gray-400 dark:text-slate-500 font-bold">...</span>
                        ) : (
                          <button
                            key={`p-${page}`}
                            onClick={() => setCurrentPage(page as number)}
                            className={`w-8 h-8 flex items-center justify-center rounded-md text-sm font-bold transition-all ${currentPage === page ? "bg-indigo-600 text-white shadow-sm" : "text-gray-500 hover:bg-gray-100 dark:text-slate-400 dark:hover:bg-slate-700"}`}
                          >
                            {page}
                          </button>
                        )
                      )}
                    </div>
                    <button
                      onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                      disabled={currentPage === totalPages}
                      className="w-8 h-8 flex items-center justify-center rounded-md bg-gray-100 text-gray-400 hover:bg-gray-200 dark:bg-slate-800 dark:text-slate-500 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
                    >
                      <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z" clipRule="evenodd" />
                      </svg>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Module Detail Modal */}
      {selectedModule && mounted && createPortal(
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4"
          onClick={closeModuleDetails}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full max-w-2xl sm:max-w-3xl overflow-hidden flex flex-col max-h-[90vh] border border-gray-100 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-6 border-b border-gray-100 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-900 flex justify-between items-start">
              <div>
                <h2 className="text-xl font-extrabold text-[var(--sys-primary-text)]">Module Details</h2>
                <p className="text-sm font-semibold text-gray-500 dark:text-slate-400 mt-1">{selectedModule.project.name}</p>
              </div>
              <button
                onClick={closeModuleDetails}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-slate-200 transition-colors p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5">
              {/* Module Name */}
              <div>
                <p className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-1">Module Name</p>
                <p className="text-lg font-extrabold text-slate-800 dark:text-white">{selectedModule.name}</p>
                <ModuleClassChips platform={selectedModule.platform} workstream={selectedModule.workstream} />
                <OnHoldReasonNote remarks={selectedModule.on_hold_remarks} />
              </div>

              {/* Description */}
              {selectedModule.description && (
                <div>
                  <p className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-1">Description</p>
                  <div className="bg-gray-50 dark:bg-slate-800 rounded-xl p-4 border border-gray-100 dark:border-slate-700 space-y-3">
                    {selectedModule.description.split("\n").map((line, i) =>
                      line.trim() === "" ? (
                        <div key={i} className="h-2" />
                      ) : (
                        <p key={i} className="text-sm text-slate-700 dark:text-slate-300 leading-7">{line}</p>
                      )
                    )}
                  </div>
                </div>
              )}

              {/* Priority + Status + Dev row */}
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <p className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-1">Priority</p>
                  <span className={`inline-flex items-center px-3 py-1 rounded-full border text-xs font-bold capitalize ${getPriorityColor(selectedModule.priority)}`}>
                    {selectedModule.priority}
                  </span>
                </div>
                <div>
                  <p className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-1">Status</p>
                  <span className={`inline-flex items-center px-3 py-1 rounded-full border text-xs font-bold ${getStatusBadge(selectedModule.status)}`}>
                    {statusLabel(selectedModule.status)}
                  </span>
                </div>
                <div>
                  <p className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-1">Assigned Dev</p>
                  {selectedModule.assigned_developer_name ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-6 h-6 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-400 text-[10px] font-black flex items-center justify-center uppercase">
                        {selectedModule.assigned_developer_name.charAt(0)}
                      </span>
                      <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">{selectedModule.assigned_developer_name}</span>
                    </span>
                  ) : (
                    <span className="text-xs text-gray-400 dark:text-slate-500 italic">Unassigned</span>
                  )}
                </div>
              </div>

              {/* Category & Deadline */}
              {(selectedModule.category || selectedModule.deadline) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {selectedModule.category && (
                    <div>
                      <p className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-1">Category</p>
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 capitalize">{selectedModule.category}</p>
                    </div>
                  )}
                  {selectedModule.deadline && (
                    <div>
                      <p className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-1">Deadline</p>
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                        {new Date(selectedModule.deadline).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Document and Testing Links */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-gray-50 dark:bg-slate-800/60 border border-gray-100 dark:border-slate-800">
                  <h3 className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-2">
                    Module Document
                  </h3>
                  {selectedModule.module_document_url ? (
                    <a
                      href={selectedModule.module_document_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                      </svg>
                      View Document ↗
                    </a>
                  ) : (
                    <p className="text-sm font-semibold text-gray-400 dark:text-slate-500 italic">
                      No attached document by PM
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-gray-50 dark:bg-slate-800/60 border border-gray-100 dark:border-slate-800">
                  <h3 className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-2">
                    Website Link (Testing)
                  </h3>
                  {selectedModule.website_link ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedModule.website_link) {
                            navigator.clipboard.writeText(selectedModule.website_link);
                            setCopiedLink(true);
                            toast.success("Website link copied to clipboard!");
                            setTimeout(() => setCopiedLink(false), 2000);
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${copiedLink
                            ? "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700"
                            : "bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 hover:bg-purple-200 dark:hover:bg-purple-900/50 border border-purple-200 dark:border-purple-800"
                          }`}
                        title="Copy website link"
                      >
                        {copiedLink ? (
                          <>
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                            </svg>
                            Copied!
                          </>
                        ) : (
                          <>
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                            </svg>
                            Copy Link
                          </>
                        )}
                      </button>
                      <a
                        href={selectedModule.website_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-gray-500 hover:text-purple-600 dark:text-slate-400 dark:hover:text-purple-300 hover:underline"
                      >
                        Open ↗
                      </a>
                    </div>
                  ) : (
                    <p className="text-sm font-semibold text-gray-400 dark:text-slate-500 italic">
                      No website link provided
                    </p>
                  )}
                </div>
              </div>

              <PrototypeSection
                key={`${selectedModule.id}:${selectedModule.prototype ?? ''}`}
                projectId={selectedModule.project.id}
                moduleId={selectedModule.id}
                prototypePath={selectedModule.prototype ?? null}
                canManage={false}
                canPreview={false}
              />

              <QaResultCard documentUrl={selectedModule.qa_result_document_url} />

              {/* Module Feedback */}
              <div className="mt-6">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white mb-4">
                  Module Feedback
                </h3>
                <ModuleFeedbackList
                  key={`${selectedModule.id}:${selectedModule.status}`}
                  moduleId={selectedModule.id}
                  limit={1}
                />
              </div>

              {/* QA Document History */}
              <DocumentHistorySection moduleId={selectedModule.id} />
              <StatusHistorySection moduleId={selectedModule.id} />
            </div>

            {/* Modal Footer */}
            <div className="p-6 border-t border-gray-100 dark:border-slate-800 bg-gray-50/30 dark:bg-slate-900 flex justify-end gap-3">
              <button
                onClick={closeModuleDetails}
                className="px-5 py-2.5 text-sm font-bold text-gray-600 dark:text-slate-400 bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 rounded-xl transition-colors"
              >
                Close
              </button>
              {(() => {
                const selAct = nextAction(selectedModule);
                return (
                  <button
                    onClick={() => openStatusModal(selectedModule)}
                    disabled={submittingId === selectedModule.id}
                    className={`px-5 py-2.5 text-sm font-bold text-white ${actionButtonClass(selAct.newStatus)} rounded-xl transition-all shadow-md disabled:opacity-50`}
                  >
                    {submittingId === selectedModule.id ? actionBusyText(selAct.newStatus) : actionButtonText(selAct.newStatus)}
                  </button>
                );
              })()}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Confirmation Modal */}
      <ConfirmStatusModal
        isOpen={!!statusChangeTarget}
        onClose={() => setStatusChangeTarget(null)}
        onConfirm={handleConfirmStatusChange}
        isLoading={!!submittingId}
        maxWidthClass={statusChangeTarget?.newStatus === "pm_review" ? "max-w-2xl" : "max-w-xl"}
        title={statusChangeTarget?.actionLabel ?? "Confirm"}
        message={
          <>
            Are you sure you want to{" "}
            {statusChangeTarget?.newStatus === "revising" ? (
              <>
                start revision for{" "}
                <span className="font-bold text-slate-800 dark:text-white">"{statusChangeTarget?.module.name}"</span>?
                Status will change to <span className="font-bold text-purple-600 dark:text-purple-400">Revising</span>.
              </>
            ) : statusChangeTarget?.newStatus === "developing" ? (
              <>
                start development for{" "}
                <span className="font-bold text-slate-800 dark:text-white">"{statusChangeTarget?.module.name}"</span>?
                Status will change to <span className="font-bold text-blue-600 dark:text-blue-400">Developing</span>.
              </>
            ) : (
              <>
                submit{" "}
                <span className="font-bold text-slate-800 dark:text-white">"{statusChangeTarget?.module.name}"</span> for{" "}
                <span className="font-bold text-indigo-600 dark:text-indigo-400">PM Review</span>?
              </>
            )}
          </>
        }
        confirmText={statusChangeTarget?.newStatus === "pm_review" ? "Submit" : statusChangeTarget?.actionLabel ?? "Confirm"}
        confirmButtonClass={
          statusChangeTarget?.newStatus === "revising"
            ? "bg-purple-600 hover:bg-purple-700 text-white shadow-purple-500/20"
            : statusChangeTarget?.newStatus === "developing"
            ? "bg-blue-600 hover:bg-blue-700 text-white shadow-blue-500/20"
            : "bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-500/20"
        }
      >
        {statusChangeTarget?.newStatus === "pm_review" && (
          <div className="mb-6 space-y-5 text-left">
            <div>
              <label
                htmlFor="pm-review-website-link"
                className="mb-2 block text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300"
              >
                Website Link <span className="text-red-500">*</span>
              </label>
              <input
                id="pm-review-website-link"
                type="url"
                required
                aria-required="true"
                placeholder="https://..."
                value={websiteLinkDraft}
                onChange={(event) => setWebsiteLinkDraft(event.target.value)}
                disabled={!!submittingId}
                className={`w-full rounded-xl border bg-white px-4 py-3 text-sm font-medium text-slate-800 outline-none transition placeholder:text-slate-400 focus:ring-4 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-slate-800 dark:text-slate-100 ${
                  websiteLinkDraft.trim()
                    ? "border-gray-200 focus:border-[var(--sys-primary)] focus:ring-[var(--sys-primary)]/10 dark:border-slate-700"
                    : "border-red-500 focus:border-red-500 focus:ring-red-500/10 dark:border-red-500"
                }`}
              />
              <p className="mt-2 text-xs font-medium text-slate-400">
                Required before submitting this module for PM Review.
              </p>
            </div>
            <ModuleFeedbackForm
              key={statusChangeTarget.module.id}
              draft={moduleFeedbackDraft}
              onDraftChange={setModuleFeedbackDraft}
              busy={!!submittingId}
            />
          </div>
        )}
      </ConfirmStatusModal>
    </div>
  );
}