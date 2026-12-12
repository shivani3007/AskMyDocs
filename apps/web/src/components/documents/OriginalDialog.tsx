"use client";

import {
  useEffect,
  useRef,
  useState,
  type SyntheticEvent,
} from "react";
import { ApiError, getOriginalText, originalFileUrl } from "@/lib/api";
import { TEXT_PREVIEW_MAX_CHARS } from "@/lib/constants";
import type { Document, OriginalFileKind } from "@/lib/types";

type OriginalDialogProps = {
  document: Document | null;
  open: boolean;
  openSequence: number;
  titleSnapshot: string;
  triggerElement: HTMLElement | null;
  onClose: () => void;
};

type TextPreviewState =
  | {
      documentId: string;
      openSequence: number;
      retryCount: number;
      status: "ready";
      text: string;
    }
  | {
      documentId: string;
      openSequence: number;
      retryCount: number;
      status: "error";
      message: string;
    }
  | { documentId: null; status: "idle" };

function getOriginalFileKind(document: Document): OriginalFileKind {
  if (document.mimeType === "application/pdf") {
    return "pdf";
  }
  if (document.mimeType === "text/plain" || document.mimeType === "text/markdown") {
    return "text";
  }
  if (
    document.mimeType ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }

  const extension = document.filename
    .slice(document.filename.lastIndexOf("."))
    .toLowerCase();
  if (extension === ".pdf") {
    return "pdf";
  }
  if (extension === ".txt" || extension === ".md") {
    return "text";
  }
  if (extension === ".docx") {
    return "docx";
  }
  return "unsupported";
}

function getTextErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) {
    return "The original file is no longer available.";
  }
  return "We couldn't load this original file. Please try again.";
}

function TextLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading original text"
      className="space-y-3 p-4 sm:p-6"
    >
      <span className="sr-only">Loading original text...</span>
      <div aria-hidden="true" className="h-4 w-3/4 animate-pulse rounded bg-slate-200" />
      <div aria-hidden="true" className="h-4 w-full animate-pulse rounded bg-slate-200" />
      <div aria-hidden="true" className="h-4 w-5/6 animate-pulse rounded bg-slate-200" />
      <div aria-hidden="true" className="h-4 w-2/3 animate-pulse rounded bg-slate-200" />
    </div>
  );
}

export function OriginalDialog({
  document,
  open,
  openSequence,
  titleSnapshot,
  triggerElement,
  onClose,
}: OriginalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const requestSequenceRef = useRef(0);
  const wasOpenRef = useRef(false);
  const [retryCount, setRetryCount] = useState(0);
  const [textState, setTextState] = useState<TextPreviewState>({
    documentId: null,
    status: "idle",
  });

  const title = document?.filename ?? titleSnapshot;
  const fileKind = document ? getOriginalFileKind(document) : "unsupported";
  const documentId = document?.id ?? null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      wasOpenRef.current = true;
      closeButtonRef.current?.focus();
    } else {
      if (dialog.open) {
        dialog.close();
      }
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        requestAnimationFrame(() => {
          if (dialog.open) {
            return;
          }
          if (triggerElement?.isConnected) {
            triggerElement.focus();
          } else {
            globalThis.document
              .getElementById("documents-heading")
              ?.focus();
          }
        });
      }
    }
  }, [open, triggerElement]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const previousOverflow = globalThis.document.body.style.overflow;
    globalThis.document.body.style.overflow = "hidden";
    return () => {
      globalThis.document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !documentId || fileKind !== "text") {
      return;
    }

    const controller = new AbortController();
    const requestSequence = requestSequenceRef.current + 1;
    requestSequenceRef.current = requestSequence;

    void getOriginalText(documentId, controller.signal).then(
      (text) => {
        if (
          !controller.signal.aborted &&
          requestSequenceRef.current === requestSequence
        ) {
          setTextState({
            documentId,
            openSequence,
            retryCount,
            status: "ready",
            text,
          });
        }
      },
      (error: unknown) => {
        if (
          !controller.signal.aborted &&
          requestSequenceRef.current === requestSequence
        ) {
          setTextState({
            documentId,
            openSequence,
            retryCount,
            status: "error",
            message: getTextErrorMessage(error),
          });
        }
      },
    );

    return () => {
      controller.abort();
      if (requestSequenceRef.current === requestSequence) {
        requestSequenceRef.current += 1;
      }
    };
  }, [documentId, fileKind, open, openSequence, retryCount]);

  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    onClose();
  }

  const downloadUrl = document
    ? originalFileUrl(document.id, { download: true })
    : undefined;
  const viewUrl = document ? originalFileUrl(document.id) : undefined;
  const hasCurrentText =
    textState.documentId === documentId &&
    textState.status !== "idle" &&
    textState.openSequence === openSequence &&
    textState.retryCount === retryCount;
  const isViewable = fileKind === "pdf" || fileKind === "text";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="original-dialog-title"
      onCancel={handleCancel}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 m-0 h-dvh max-h-dvh w-screen max-w-none overflow-hidden border-0 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 sm:m-auto sm:h-[90dvh] sm:max-h-[90dvh] sm:w-[calc(100%-2rem)] sm:max-w-5xl sm:rounded-2xl sm:border sm:border-slate-200"
    >
      <div className="flex h-full min-h-0 flex-col">
        <header className="shrink-0 border-b border-slate-200 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <h2
                id="original-dialog-title"
                title={title}
                className="min-w-0 truncate text-base font-semibold text-slate-950"
              >
                {title}
              </h2>
              {document && document.version > 1 && (
                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700">
                  v{document.version}
                </span>
              )}
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              aria-label="Close original file"
              className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
              onClick={onClose}
            >
              Close
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {downloadUrl && (
              <a
                href={downloadUrl}
                className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
              >
                Download
              </a>
            )}
            {isViewable && viewUrl && (
              <a
                href={viewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
              >
                Open in new tab
              </a>
            )}
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {document && fileKind === "pdf" && viewUrl && (
            <>
              <iframe
                src={viewUrl}
                title={`Original file: ${document.filename}`}
                className="min-h-0 w-full flex-1 border-0"
              />
              <p className="shrink-0 border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs leading-5 text-slate-700 sm:px-6">
                If the PDF does not appear (some phones only show the first
                page), use Open in new tab or Download.
              </p>
            </>
          )}

          {document && fileKind === "text" && (
            <>
              {!hasCurrentText ? (
                <TextLoadingSkeleton />
              ) : textState.status === "error" ? (
                <div
                  role="alert"
                  className="m-4 flex flex-col items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 sm:m-6"
                >
                  <p>{textState.message}</p>
                  <button
                    type="button"
                    className="rounded-lg border border-rose-300 bg-white px-3 py-2 font-semibold text-rose-900 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-800"
                    onClick={() => setRetryCount((count) => count + 1)}
                  >
                    Try again
                  </button>
                </div>
              ) : textState.status === "ready" ? (
                <div className="min-w-0 p-4 sm:p-6">
                  <pre className="max-w-full whitespace-pre-wrap break-words font-mono text-sm leading-6 text-slate-900">
                    {textState.text.slice(0, TEXT_PREVIEW_MAX_CHARS)}
                  </pre>
                  {textState.text.length > TEXT_PREVIEW_MAX_CHARS && (
                    <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                      Showing the first{" "}
                      {TEXT_PREVIEW_MAX_CHARS.toLocaleString()} characters.
                      Download the file to see everything.
                    </p>
                  )}
                </div>
              ) : (
                <TextLoadingSkeleton />
              )}
            </>
          )}

          {document && fileKind === "docx" && downloadUrl && (
            <div className="m-auto flex w-full max-w-lg flex-col items-center gap-4 px-5 py-10 text-center">
              <p className="text-lg font-semibold text-slate-950">
                Word files can&apos;t be shown in the browser.
              </p>
              <a
                href={downloadUrl}
                className="rounded-lg bg-indigo-700 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
              >
                Download original
              </a>
            </div>
          )}

          {document && fileKind === "unsupported" && (
            <p className="m-auto px-5 py-10 text-center text-sm text-slate-700">
              This file type can&apos;t be previewed in the browser. Download
              the original file instead.
            </p>
          )}
        </div>
      </div>
    </dialog>
  );
}
