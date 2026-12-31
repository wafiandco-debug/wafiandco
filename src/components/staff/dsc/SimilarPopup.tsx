"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BTN, BTN_QUIET } from "@/components/staff/ui";

// A warning that has to be answered before anything is saved. Going back is the
// default: it has the focus, and Escape does the same.
export default function SimilarPopup({
  title,
  confirmLabel,
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const escape = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [onCancel]);

  return createPortal(
    <div className="staff-overlay fixed inset-0 z-[70] flex items-end justify-center bg-navy/40 p-3 sm:items-center">
      <div role="alertdialog" aria-modal="true" aria-label={title} className="w-full max-w-md rounded-2xl bg-white p-5 text-sm text-navy shadow-xl">
        <h2 className="font-serif text-lg">{title}</h2>
        <div className="mt-2">{children}</div>
        <div className="mt-4 flex flex-wrap justify-end gap-3">
          <button type="button" autoFocus className={BTN_QUIET} onClick={onCancel}>
            Go back
          </button>
          <button type="button" className={BTN} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.querySelector(".staff") ?? document.body
  );
}
