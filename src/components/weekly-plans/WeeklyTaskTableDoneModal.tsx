"use client";

import { createPortal } from "react-dom";
import ModuleFeedbackForm from "@/components/modules/ModuleFeedbackForm";
import type { ModuleFeedbackDraft } from "@/types/moduleFeedback";

interface WeeklyTaskTableDoneModalProps {
  moduleName: string;
  moduleStatusLabel: string;
  websiteLink: string;
  feedback: ModuleFeedbackDraft;
  busy: boolean;
  onWebsiteLinkChange: (value: string) => void;
  onFeedbackChange: (draft: ModuleFeedbackDraft) => void;
  onCancel: () => void;
  onMarkDoneOnly: () => void;
  onSubmitForPmReview: () => void;
}

export default function WeeklyTaskTableDoneModal({
  moduleName,
  moduleStatusLabel,
  websiteLink,
  feedback,
  busy,
  onWebsiteLinkChange,
  onFeedbackChange,
  onCancel,
  onMarkDoneOnly,
  onSubmitForPmReview,
}: WeeklyTaskTableDoneModalProps) {
  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-black/40 p-4 backdrop-blur-sm">
      <div className="my-auto w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900">
        <div className="mb-5 text-center">
          <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
            Mark Task as Done
          </h3>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            The linked module, <span className="font-bold">{moduleName}</span>, is currently{" "}
            <span className="font-bold">{moduleStatusLabel}</span>.
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label
              htmlFor="weekly-task-table-website-link"
              className="mb-2 block text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300"
            >
              Website Link <span className="font-medium normal-case text-slate-400">(optional)</span>
            </label>
            <input
              id="weekly-task-table-website-link"
              type="url"
              placeholder="https://..."
              value={websiteLink}
              onChange={(event) => onWebsiteLinkChange(event.target.value)}
              disabled={busy}
              className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[var(--sys-primary)] focus:ring-4 focus:ring-[var(--sys-primary)]/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <ModuleFeedbackForm draft={feedback} onDraftChange={onFeedbackChange} busy={busy} />
          <p className="text-center text-xs font-medium text-slate-400">
            Link and module feedback are saved only if you submit for PM Review.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-xl bg-slate-100 px-5 py-2.5 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-200 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSubmitForPmReview}
            disabled={busy}
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? "Submitting..." : "Mark Done & Submit for PM Review"}
          </button>
          <button
            type="button"
            onClick={onMarkDoneOnly}
            disabled={busy}
            className="rounded-xl bg-green-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-green-700 disabled:opacity-50"
          >
            {busy ? "Updating..." : "Mark Done Only"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
