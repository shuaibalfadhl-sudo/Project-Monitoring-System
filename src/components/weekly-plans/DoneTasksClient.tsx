"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { requestRefresh } from "@/lib/coalescedRefresh";
import { toast } from "sonner";
import { weeklyPlanModuleLabel, weeklyPlanWeekRange } from "@/lib/weeklyPlans";
import { removeTaskFeedbackFiles, uploadTaskFeedbackFile } from "@/lib/taskFeedback";
import {
  weeklyPlanStatusMeta,
  type WeeklyPlan,
  type WeeklyPlanPerson,
  type WeeklyPlanStatus,
} from "@/types/weeklyPlan";
import DateRangeField from "./DateRangeField";
import TaskReviewModal, { type RevisionFeedback } from "./TaskReviewModal";
import TablePagination from "./TablePagination";

interface DoneTasksClientProps {
  initialPlans: WeeklyPlan[];
  people: WeeklyPlanPerson[];
  moduleNames: Record<string, string>;
  moduleStatuses: Record<string, string>;
  moduleProjects: Record<string, string>;
  viewer: { id: string; role: string };
}

function formatTimestamp(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(value));
}

export default function DoneTasksClient({
  initialPlans,
  people,
  moduleNames,
  moduleStatuses,
  moduleProjects,
  viewer,
}: DoneTasksClientProps) {
  const [plans, setPlans] = useState(initialPlans);
  const [syncedPlans, setSyncedPlans] = useState(initialPlans);
  if (initialPlans !== syncedPlans) {
    setSyncedPlans(initialPlans);
    setPlans(initialPlans);
  }

  const [reviewPlanId, setReviewPlanId] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [statusSaving, setStatusSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [weekStart, setWeekStart] = useState("");
  const [weekEnd, setWeekEnd] = useState("");
  const reviewPlan = plans.find((plan) => plan.id === reviewPlanId) ?? null;

  const supabase = createClient();
  const router = useRouter();
  const isSuperAdmin = viewer.role === "super_admin";
  const canEdit = (plan: WeeklyPlan) => plan.created_by === viewer.id || isSuperAdmin;

  useEffect(() => {
    const channel = supabase
      .channel("done-tasks-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "weekly_plans" }, () => {
        requestRefresh(router.refresh);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "project_modules" }, () => {
        requestRefresh(router.refresh);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, router]);

  const peopleById = useMemo(
    () => new Map(people.map((person) => [person.id, person.full_name || person.email || "Unknown user"])),
    [people],
  );
  const nameOf = (id: string | null) => (id ? peopleById.get(id) ?? "Unknown user" : "Unknown user");

  const donePlans = useMemo(() => plans.filter((plan) => plan.status === "done"), [plans]);
  const filteredDonePlans = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return donePlans.filter((plan) => {
      if (weekStart) {
        const selectedEnd = weekEnd || weekStart;
        if (!(plan.date_weekly <= selectedEnd && (plan.date_weekly_end ?? plan.date_weekly) >= weekStart)) {
          return false;
        }
      }
      if (!term) return true;
      const moduleLabel = weeklyPlanModuleLabel(plan.module, moduleNames) ?? "";
      const moduleProject = plan.module ? moduleProjects[plan.module] ?? "" : "";
      const assignee = plan.assigned_personnel ? peopleById.get(plan.assigned_personnel) ?? "" : "";
      const creator = peopleById.get(plan.created_by) ?? "";
      return `${plan.title} ${plan.description ?? ""} ${moduleLabel} ${moduleProject} ${assignee} ${creator}`
        .toLowerCase()
        .includes(term);
    });
  }, [
    donePlans,
    searchTerm,
    weekStart,
    weekEnd,
    moduleNames,
    moduleProjects,
    peopleById,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredDonePlans.length / itemsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedPlans = filteredDonePlans.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage);

  const performStatusChange = async (
    plan: WeeklyPlan,
    next: WeeklyPlanStatus,
    message = "Status updated.",
  ): Promise<boolean> => {
    const previous = plan.status;
    setPlans((prev) => prev.map((item) => (item.id === plan.id ? { ...item, status: next } : item)));
    try {
      const { error } = await supabase
        .from("weekly_plans")
        .update({ status: next, updated_by: viewer.id, updated_at: new Date().toISOString() })
        .eq("id", plan.id);
      if (error) throw error;
      toast.success(message);
      router.refresh();
      return true;
    } catch (error) {
      console.error(error);
      setPlans((prev) => prev.map((item) => (item.id === plan.id ? { ...item, status: previous } : item)));
      toast.error("Could not update the status. Please try again.");
      return false;
    }
  };

  const restoreLinkedModuleStatus = async (
    moduleId: string,
    fromStatus: string,
    restoreStatus: string,
  ): Promise<boolean> => {
    const { data, error } = await supabase
      .from("project_modules")
      .update({ status: restoreStatus })
      .eq("id", moduleId)
      .eq("status", fromStatus)
      .select("id")
      .maybeSingle();
    if (error || !data) {
      console.error(
        "Could not restore linked module status after task review failed.",
        error ?? new Error("The linked module status changed before rollback."),
      );
      return false;
    }
    return true;
  };

  const confirmDecision = async (
    next: "completed" | "revision",
    feedback?: RevisionFeedback,
    updateLinkedModule = false,
  ) => {
    if (!reviewPlan) return;
    const plan = reviewPlan;
    let insertedId: number | null = null;
    const uploadedPaths: string[] = [];
    const linkedModuleNextStatus = next === "completed" ? "for_qa" : "revision";
    let linkedModuleUpdated = false;
    let linkedModuleSkipped = false;
    let moduleStatusForUpdate: string | null = null;

    setStatusSaving(true);
    try {
      if (updateLinkedModule) {
        if (!plan.module) {
          toast.error("This task does not have a linked module to update.");
          return;
        }
        const { data: linkedModule, error: moduleLookupError } = await supabase
          .from("project_modules")
          .select("status")
          .eq("id", plan.module)
          .single();
        if (moduleLookupError) throw moduleLookupError;
        moduleStatusForUpdate = linkedModule.status;
      }

      if (next === "revision" && feedback) {
        for (const file of feedback.files) {
          uploadedPaths.push(await uploadTaskFeedbackFile(supabase, viewer.id, file));
        }
        const { data, error } = await supabase
          .from("task_feedback")
          .insert({ task_id: plan.id, feedback: feedback.message, file_paths: uploadedPaths })
          .select("id")
          .single();
        if (error) throw error;
        insertedId = data.id;
      }

      if (updateLinkedModule && plan.module) {
        const { data, error } = await supabase
          .from("project_modules")
          .update({ status: linkedModuleNextStatus })
          .eq("id", plan.module)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (data) {
          linkedModuleUpdated = true;
        } else {
          linkedModuleSkipped = true;
        }
      }

      const successMessage = linkedModuleUpdated
        ? next === "completed"
          ? "Task completed and linked module moved to For QA."
          : "Task sent for revision and linked module moved to Revision."
        : linkedModuleSkipped
          ? next === "completed"
            ? "Task marked as completed. The linked module was not changed."
            : "Task sent for revision. The linked module was not changed."
          : next === "completed"
            ? "Task marked as completed."
            : "Task sent back for revision.";
      const ok = await performStatusChange(plan, next, successMessage);
      if (!ok) {
        if (linkedModuleUpdated && plan.module && moduleStatusForUpdate) {
          const restored = await restoreLinkedModuleStatus(
            plan.module,
            linkedModuleNextStatus,
            moduleStatusForUpdate,
          );
          if (!restored) {
            toast.error("The task review failed and the module status could not be restored.");
          }
        }
        if (insertedId !== null) {
          const { error } = await supabase.from("task_feedback").delete().eq("id", insertedId);
          if (error) console.error(error);
        }
        await removeTaskFeedbackFiles(supabase, uploadedPaths);
        return;
      }
      setReviewPlanId(null);
    } catch (error) {
      console.error(error);
      if (linkedModuleUpdated && plan.module && moduleStatusForUpdate) {
        const restored = await restoreLinkedModuleStatus(
          plan.module,
          linkedModuleNextStatus,
          moduleStatusForUpdate,
        );
        if (!restored) {
          toast.error("The task review failed and the module status could not be restored.");
        }
      }
      if (insertedId !== null) {
        const { error: deleteError } = await supabase.from("task_feedback").delete().eq("id", insertedId);
        if (deleteError) console.error(deleteError);
      }
      await removeTaskFeedbackFiles(supabase, uploadedPaths);
      toast.error("Could not save the review decision. Please try again.");
    } finally {
      setStatusSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
            <svg className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          <input
            type="text"
            value={searchTerm}
            onChange={(event) => {
              setSearchTerm(event.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search task, module, or person..."
            aria-label="Search done tasks"
            className="w-full rounded-xl border border-gray-200 bg-white py-2 pl-10 pr-4 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)]/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>
        <div className="w-full shrink-0 sm:w-64">
          <DateRangeField
            start={weekStart}
            end={weekEnd}
            onChange={(start, end) => {
              setWeekStart(start);
              setWeekEnd(end);
              setCurrentPage(1);
            }}
            placeholder="All weeks"
          />
        </div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          <span className="font-bold">{filteredDonePlans.length}</span> of {donePlans.length} done{" "}
          {donePlans.length === 1 ? "task" : "tasks"}
          {isSuperAdmin ? " across all plans" : " you created or were assigned"}
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-800 overflow-hidden">
        {filteredDonePlans.length === 0 ? (
          <p className="p-10 text-center text-sm font-medium text-slate-500 dark:text-slate-400 italic">
            {donePlans.length === 0
              ? "No done tasks yet. Tasks marked done will appear here."
              : "No done tasks match your search or date filter."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[800px]">
              <thead>
                <tr className="border-b border-gray-100 dark:border-slate-800 text-left text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="px-5 py-3.5">Task</th>
                  <th className="px-5 py-3.5">Assigned to</th>
                  {isSuperAdmin && <th className="px-5 py-3.5">Created by</th>}
                  <th className="px-5 py-3.5">Module</th>
                  <th className="px-5 py-3.5">Date range</th>
                  <th className="px-5 py-3.5">Marked done</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Action</th>
                </tr>
              </thead>
              <tbody>
                {paginatedPlans.map((plan) => {
                  const meta = weeklyPlanStatusMeta(plan.status);
                  const moduleLabel = weeklyPlanModuleLabel(plan.module, moduleNames);
                  const moduleProject = plan.module ? moduleProjects[plan.module] ?? "" : "";
                  return (
                    <tr
                      key={plan.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setReviewPlanId(plan.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setReviewPlanId(plan.id);
                        }
                      }}
                      className="border-b last:border-0 border-gray-50 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer focus:outline-none focus:bg-slate-50 dark:focus:bg-slate-800/40"
                    >
                      <td className="px-5 py-3.5 max-w-64">
                        <p className="font-bold text-slate-800 dark:text-slate-100 truncate">{plan.title}</p>
                        {plan.description && (
                          <p className="text-xs font-medium text-slate-400 truncate mt-0.5">{plan.description}</p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap font-semibold text-slate-600 dark:text-slate-300">
                        {plan.assigned_personnel ? nameOf(plan.assigned_personnel) : "Unassigned"}
                      </td>
                      {isSuperAdmin && (
                        <td className="px-5 py-3.5 whitespace-nowrap font-semibold text-slate-600 dark:text-slate-300">
                          {nameOf(plan.created_by)}
                        </td>
                      )}
                      <td className="px-5 py-3.5 max-w-48">
                        {moduleLabel ? (
                          <>
                            <p className="font-semibold text-slate-700 dark:text-slate-300 truncate">{moduleLabel}</p>
                            {moduleProject && (
                              <p className="text-xs font-medium text-slate-400 truncate mt-0.5">{moduleProject}</p>
                            )}
                          </>
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap font-semibold text-slate-600 dark:text-slate-300">
                        {weeklyPlanWeekRange(plan.date_weekly, plan.date_weekly_end ?? undefined)}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {formatTimestamp(plan.updated_at)}
                        {plan.updated_by && (
                          <span className="block text-[10px] font-medium text-slate-400 mt-0.5">
                            by {nameOf(plan.updated_by)}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${meta.badge}`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.dot }} />
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setReviewPlanId(plan.id);
                          }}
                          className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[var(--sys-primary)] hover:opacity-90 transition-opacity shadow-sm whitespace-nowrap"
                        >
                          Review Result
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {filteredDonePlans.length > 0 && (
          <TablePagination
            totalItems={filteredDonePlans.length}
            currentPage={safePage}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={(size) => {
              setItemsPerPage(size);
              setCurrentPage(1);
            }}
          />
        )}
      </div>

      {reviewPlan && (
        <TaskReviewModal
          key={reviewPlan.id}
          plan={reviewPlan}
          people={people}
          moduleNames={moduleNames}
          moduleProjects={moduleProjects}
          linkedModuleStatus={
            reviewPlan.module ? moduleStatuses[reviewPlan.module] : undefined
          }
          canEdit={canEdit(reviewPlan)}
          busy={statusSaving}
          onClose={() => setReviewPlanId(null)}
          onConfirm={(next, feedback, updateLinkedModule) =>
            void confirmDecision(next, feedback, updateLinkedModule)
          }
        />
      )}
    </div>
  );
}