"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

const checklistSections = [
  {
    title: "Visual Layout & Alignment",
    items: [
      "No Broken Layouts: Check that cards, tables, modals, and containers aren't overlapping, overflowing, or clipping text.",
      "Spacing & Alignment: Confirm labels, inputs, buttons, and table columns align cleanly (consistent padding, margins, and row heights).",
      "Typography & Readability: Verify font families, sizes, weights, and colors match the system's style, and that text has enough contrast against backgrounds.",
      "Icons & Images: Ensure all icons, logos, and uploaded images load properly without broken links, stretching, or pixelation.",
      "Responsive / Resize Check: Briefly test at standard desktop, laptop, and smaller window widths to confirm scrollbars, sidebars, and headers behave properly.",
    ],
  },
  {
    title: "Text, Labels & Formatting",
    items: [
      "Spelling & Grammar: Scan titles, button labels, placeholders, tooltips, and error messages for typos or awkward wording.",
      "Clear, Consistent Naming: Check that terms match across pages (e.g., if a status is Draft on the list view, it shouldn't randomly say Pending on the detail view).",
      "Numbers, Dates & Currency: Confirm formatting is consistent (decimal places, currency symbols, date format, and proper timezone display).",
    ],
  },
  {
    title: "Navigation & Basic Controls",
    items: [
      "Menus & Links: Click through sidebar/navbar items, breadcrumbs, tabs, and links to make sure none lead to 404s or blank pages.",
      "Buttons & Actions: Verify primary/secondary buttons (Save, Cancel, Edit, Delete, Close) are clickable, properly labeled, and disabled or hidden when they shouldn't be used.",
      "Active States & Focus: Check that the current page/tab is highlighted and that hover/focus states work visually.",
      "Modals & Drawers: Confirm pop-ups open smoothly, close via the X / Cancel button (and Esc key if supported), and lock background scrolling if needed.",
    ],
  },
  {
    title: "Forms & Basic Input Behavior",
    items: [
      "Required Field Indicators: Verify required fields are clearly marked (e.g., asterisk *).",
      "Input Types & Masks: Make sure date pickers open properly, numeric fields reject letters, and searchable dropdowns filter smoothly instead of forcing endless scrolling.",
      "Tab Order: Press Tab through forms to confirm focus moves in a logical top-to-bottom, left-to-right order.",
      "Basic Validation Feedback: Leave a required field blank and submit; confirm a clear, field-level error message appears without breaking the layout.",
      "Read-Only / Disabled States: Verify locked fields (e.g., auto-assigned center, posted records) clearly look uneditable and cannot be modified.",
    ],
  },
  {
    title: "Tables, Lists, Filters & Pagination",
    items: [
      "Empty States: When there are no records or search results, verify a clean \"No records found\" message shows instead of a blank screen.",
      "Loading States: Check that spinners or skeletons appear during data fetches and don't hang indefinitely.",
      "Searchable Filter Dropdowns (Growing Data): Verify that filter dropdowns pulling from growing datasets (e.g., users, items, suppliers, centers, categories) include an inline search bar/autocomplete instead of forcing endless scrolling.",
      "Filter Dropdown UX: Confirm dropdown menus stay within viewport bounds, show a \"No matches found\" state when search yields nothing, and allow clearing the selected filter easily.",
      "Pagination Controls: Verify Previous / Next buttons, page numbers, and First / Last controls work accurately, and are disabled at the boundaries (page 1 / final page).",
      "Items Per Page & Record Count: Confirm the rows/items per page selector updates the table properly and the displayed total/range (e.g., Showing 1-10 of 124) stays accurate after filtering or searching.",
      "Filter + Pagination Reset: Applying a new filter or search should reset the table back to Page 1 so users don't get stuck on an empty later page.",
      "Long Text Handling: Test a long name or description to see if it wraps or truncates cleanly (e.g., with ...) instead of blowing out the table width.",
    ],
  },
  {
    title: "Feedback & Error Handling",
    items: [
      "Success & Error Alerts: Confirm toast messages/banners appear after saving, updating, or failing, with clear, non-technical wording.",
      "No Raw Errors: Make sure there are no raw stack traces, undefined/null values, or unformatted JSON exposed in the UI.",
      "Confirmation Prompts: Check that destructive actions (like Delete, Cancel, or Post) trigger a confirmation dialog so users can't accidentally commit them.",
    ],
  },
];

export default function QaGuidelinesInfo() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-haspopup="dialog"
        className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300 dark:hover:bg-amber-900/40"
      >
        <svg
          className="h-5 w-5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M8.228 9c.549-1.165 2.03-2 3.772-2s3.223.835 3.772 2c.55 1.166.147 2.528-.994 3.093-.542.26-.994.54-.994 1.093V14m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
        Auditor Guide
      </button>

      {isOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm sm:p-6"
            onClick={() => setIsOpen(false)}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="qa-guidelines-title"
              className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
              onClick={(event) => event.stopPropagation()}
            >
              <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-700 sm:px-7">
                <div>
                  <h2
                    id="qa-guidelines-title"
                    className="text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl"
                  >
                    QA Auditor Checklist
                  </h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Use these checks as a guide while reviewing a module.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close auditor guide"
                  className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <svg
                    className="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </header>

              <div className="min-h-0 overflow-y-auto px-5 py-5 sm:px-7">
                <div className="grid gap-5 md:grid-cols-2">
                  {checklistSections.map((section, sectionIndex) => (
                    <section
                      key={section.title}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/50"
                    >
                      <h3 className="mb-3 text-sm font-extrabold text-slate-900 dark:text-white">
                        {sectionIndex + 1}. {section.title}
                      </h3>
                      <ul className="space-y-3">
                        {section.items.map((item) => {
                          const [label, ...description] = item.split(": ");
                          return (
                            <li
                              key={item}
                              className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300"
                            >
                              <span
                                aria-hidden="true"
                                className="mt-1 h-4 w-4 shrink-0 rounded border border-slate-400 bg-white dark:border-slate-500 dark:bg-slate-900"
                              />
                              <span>
                                <strong className="font-bold text-slate-800 dark:text-slate-100">
                                  {label}:
                                </strong>{" "}
                                {description.join(": ")}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))}
                </div>
              </div>

              <footer className="flex justify-end border-t border-slate-200 px-5 py-4 dark:border-slate-700 sm:px-7">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600"
                >
                  Close
                </button>
              </footer>
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
