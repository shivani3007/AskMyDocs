"use client";

import { useEffect, useId, useRef } from "react";
import type { ReactNode, RefObject } from "react";

type FocusFallback =
  | RefObject<HTMLElement | null>
  | (() => HTMLElement | null);

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "danger" | "default";
  pending: boolean;
  errorMessage: string | null;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  fallbackFocusRef?: FocusFallback;
};

function getFallbackTarget(
  fallbackFocusRef: FocusFallback | undefined
): HTMLElement | null {
  return typeof fallbackFocusRef === "function"
    ? fallbackFocusRef()
    : fallbackFocusRef?.current ?? null;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "default",
  pending,
  errorMessage,
  onConfirm,
  onCancel,
  fallbackFocusRef,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const focusFrameRef = useRef<number | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const previousOverflowRef = useRef("");
  const wasOpenRef = useRef(false);
  const expectedCloseEventRef = useRef(false);
  const titleId = useId();
  const descriptionId = useId();
  const errorId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (!open) {
      if (dialog.open) {
        expectedCloseEventRef.current = true;
        dialog.close();
      }
      wasOpenRef.current = false;
      return;
    }

    if (focusFrameRef.current !== null) {
      window.cancelAnimationFrame(focusFrameRef.current);
      focusFrameRef.current = null;
    }

    if (!wasOpenRef.current) {
      openerRef.current =
        globalThis.document.activeElement instanceof HTMLElement
          ? globalThis.document.activeElement
          : null;
      previousOverflowRef.current = globalThis.document.body.style.overflow;
    }
    wasOpenRef.current = true;
    globalThis.document.body.style.overflow = "hidden";
    if (!dialog.open) {
      dialog.showModal();
    }
    cancelButtonRef.current?.focus();

    return () => {
      globalThis.document.body.style.overflow = previousOverflowRef.current;
      const opener = openerRef.current;
      focusFrameRef.current = window.requestAnimationFrame(() => {
        focusFrameRef.current = null;
        const focusTarget =
          opener?.isConnected && opener.getClientRects().length > 0
            ? opener
            : getFallbackTarget(fallbackFocusRef);
        focusTarget?.focus();
      });
    };
  }, [fallbackFocusRef, open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      aria-modal="true"
      className="m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border-0 bg-transparent p-0 text-left backdrop:bg-black/50"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) {
          onCancel();
        }
      }}
      onClose={() => {
        if (expectedCloseEventRef.current) {
          expectedCloseEventRef.current = false;
          return;
        }
        if (!open) {
          return;
        }
        if (pending) {
          if (!dialogRef.current?.open) {
            dialogRef.current?.showModal();
            cancelButtonRef.current?.focus();
          }
          return;
        }
        onCancel();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !pending) {
          onCancel();
        }
      }}
    >
      <div className="w-full rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-start gap-3">
          {tone === "danger" && (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="mt-0.5 h-6 w-6 shrink-0 text-rose-700"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v4m0 4h.01M10.3 3.9 1.9 18.1A2 2 0 0 0 3.6 21h16.8a2 2 0 0 0 1.7-2.9L13.7 3.9a2 2 0 0 0-3.4 0Z"
              />
            </svg>
          )}
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="text-lg font-semibold text-slate-950"
            >
              {title}
            </h2>
            <div
              id={descriptionId}
              className="mt-2 break-words text-sm leading-6 text-slate-700 [overflow-wrap:anywhere]"
            >
              {description}
            </div>
          </div>
        </div>

        {errorMessage && (
          <p
            id={errorId}
            role="alert"
            className="mt-4 break-words rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900 [overflow-wrap:anywhere]"
          >
            {errorMessage}
          </p>
        )}

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            ref={cancelButtonRef}
            type="button"
            disabled={pending}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={pending}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
              tone === "danger"
                ? "bg-rose-700 hover:bg-rose-800 focus-visible:outline-rose-800"
                : "bg-indigo-700 hover:bg-indigo-800 focus-visible:outline-indigo-800"
            }`}
            onClick={() => void onConfirm()}
          >
            {pending && (
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="9"
                  stroke="currentColor"
                  strokeOpacity="0.35"
                  strokeWidth="3"
                />
                <path
                  d="M21 12a9 9 0 0 0-9-9"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="3"
                />
              </svg>
            )}
            {pending ? "Deleting..." : confirmLabel}
          </button>
        </div>
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {pending ? "Deleting..." : ""}
        </span>
      </div>
    </dialog>
  );
}
