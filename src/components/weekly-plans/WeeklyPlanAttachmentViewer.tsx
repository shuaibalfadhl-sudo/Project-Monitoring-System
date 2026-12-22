"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { isImageWeeklyPlanFile, weeklyPlanFileExtension } from "@/lib/weeklyPlans";

export interface WeeklyPlanPreviewFile {
  src: string;
  name: string;
  extension?: string;
}

interface WeeklyPlanAttachmentViewerProps {
  files: WeeklyPlanPreviewFile[];
  initialIndex: number;
  onClose: () => void;
  eyebrow?: string;
}

export default function WeeklyPlanAttachmentViewer({
  files,
  initialIndex,
  onClose,
  eyebrow = "Attachment preview",
}: WeeklyPlanAttachmentViewerProps) {
  const [index, setIndex] = useState(initialIndex);
  const currentFile = files[index];
  const extension = currentFile
    ? currentFile.extension?.toLowerCase() || weeklyPlanFileExtension(currentFile.name)
    : "";
  const isImage = currentFile ? isImageWeeklyPlanFile(`.${extension}`) : false;
  const isPdf = extension === "pdf";

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      } else if (event.key === "ArrowLeft" && files.length > 1) {
        event.preventDefault();
        event.stopPropagation();
        setIndex((current) => Math.max(0, current - 1));
      } else if (event.key === "ArrowRight" && files.length > 1) {
        event.preventDefault();
        event.stopPropagation();
        setIndex((current) => Math.min(files.length - 1, current + 1));
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [files.length, onClose]);

  if (!currentFile) return null;

  const toolButton =
    "inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-bold text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40";

  return createPortal(
    <div
      className="fixed inset-0 z-[140] flex flex-col bg-slate-950/90 p-3 backdrop-blur-md sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`${currentFile.name} attachment preview`}
      onClick={onClose}
    >
      <header
        className="flex shrink-0 items-center justify-between gap-3 pb-4"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-wider text-white/50">{eyebrow}</p>
          <h2 className="truncate text-sm font-extrabold text-white">{currentFile.name}</h2>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {files.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setIndex((current) => Math.max(0, current - 1))}
                disabled={index === 0}
                className={toolButton}
                aria-label="Previous attachment"
                title="Previous attachment (Left arrow)"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
                Previous
              </button>
              <span className="min-w-12 text-center text-xs font-bold tabular-nums text-white/70">
                {index + 1} / {files.length}
              </span>
              <button
                type="button"
                onClick={() => setIndex((current) => Math.min(files.length - 1, current + 1))}
                disabled={index === files.length - 1}
                className={toolButton}
                aria-label="Next attachment"
                title="Next attachment (Right arrow)"
              >
                Next
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`${toolButton} w-9 px-0`}
            aria-label="Close attachment preview"
            title="Close (Esc)"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </header>

      <div
        className="flex min-h-0 flex-1 items-center justify-center overflow-hidden"
        onClick={(event) => event.stopPropagation()}
      >
        {isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={currentFile.src}
            alt={currentFile.name}
            className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
          />
        ) : isPdf ? (
          <iframe
            src={currentFile.src}
            title={currentFile.name}
            className="h-full w-full rounded-xl bg-white"
          />
        ) : (
          <div className="max-w-md rounded-2xl border border-white/15 bg-white/10 p-6 text-center">
            <svg className="mx-auto h-12 w-12 text-white/70" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M7 3h7l5 5v13H7a2 2 0 01-2-2V5a2 2 0 012-2zm7 0v5h5M8 13h8M8 17h8"
              />
            </svg>
            <p className="mt-4 text-sm font-bold text-white">Preview isn&apos;t available for this file type.</p>
            <p className="mt-1 text-xs text-white/60">Download the file to open it on your device.</p>
          </div>
        )}
      </div>

      <footer
        className="flex shrink-0 justify-center pt-4"
        onClick={(event) => event.stopPropagation()}
      >
        <a
          href={currentFile.src}
          download
          className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-extrabold text-slate-900 transition-colors hover:bg-slate-200"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
          </svg>
          Download
        </a>
      </footer>
    </div>,
    document.body,
  );
}
