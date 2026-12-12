"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { BYTES_PER_KILOBYTE, BYTES_PER_MEGABYTE } from "@/lib/constants";
import type { Document } from "@/lib/types";
import { StatusBadge } from "@/components/documents/StatusBadge";

type DocumentRowProps = {
  document: Document;
  onRetry: (document: Document) => Promise<void>;
  onDelete: (document: Document) => Promise<void>;
  onOriginal: (document: Document, trigger: HTMLButtonElement) => void;
  onDeleteConfirmation: () => void;
  interactionVersion: number;
};

function formatFileSize(sizeBytes: number): string {
  if (sizeBytes < BYTES_PER_KILOBYTE) {
    return "<1 KB";
  }

  if (sizeBytes < BYTES_PER_MEGABYTE) {
    return `${(sizeBytes / BYTES_PER_KILOBYTE).toLocaleString(undefined, {
      maximumFractionDigits: 1,
    })} KB`;
  }

  return `${(sizeBytes / BYTES_PER_MEGABYTE).toLocaleString(undefined, {
    maximumFractionDigits: 1,
  })} MB`;
}

function formatUploadTime(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function getErrorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "Something went wrong. Please try again.";
}

export function DocumentRow({
  document,
  onRetry,
  onDelete,
  onOriginal,
  onDeleteConfirmation,
  interactionVersion,
}: DocumentRowProps) {
  const [pendingAction, setPendingAction] = useState<
    "retry" | "delete" | null
  >(null);
  const [actionError, setActionError] = useState("");
  const [confirmingDeleteVersion, setConfirmingDeleteVersion] = useState<
    number | null
  >(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const confirmationId = `delete-confirmation-${document.id}`;
  const confirmingDelete = confirmingDeleteVersion === interactionVersion;

  const closeConfirmation = useCallback(() => {
    setConfirmingDeleteVersion(null);
    requestAnimationFrame(() => deleteButtonRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!confirmingDelete) {
      return;
    }

    cancelButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeConfirmation();
      }
    };

    globalThis.document.addEventListener("keydown", handleKeyDown);
    return () => globalThis.document.removeEventListener("keydown", handleKeyDown);
  }, [closeConfirmation, confirmingDelete]);

  async function handleRetry() {
    setPendingAction("retry");
    setActionError("");
    try {
      await onRetry(document);
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setPendingAction(null);
    }
  }

  async function handleDelete() {
    setPendingAction("delete");
    setActionError("");
    try {
      await onDelete(document);
      setConfirmingDeleteVersion(null);
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <tr className="mb-3 block rounded-xl border border-slate-200 bg-white p-3 shadow-sm lg:mb-0 lg:table-row lg:rounded-none lg:border-0 lg:p-0 lg:shadow-none">
      <td className="block min-w-0 py-3 lg:table-cell lg:px-4 lg:py-4">
        <div className="flex min-w-0 items-center gap-2">
          <p
            title={document.filename}
            className="min-w-0 truncate text-sm font-semibold text-slate-900"
          >
            {document.filename}
          </p>
          {document.version > 1 && (
            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700">
              v{document.version}
            </span>
          )}
        </div>
        {document.status === "failed" && document.errorMessage && (
          <p className="mt-1 break-words text-sm text-rose-800">
            {document.errorMessage}
          </p>
        )}
        {actionError && (
          <div
            role="alert"
            className="mt-2 flex items-start justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
          >
            <span className="break-words">{actionError}</span>
            <button
              type="button"
              aria-label={`Dismiss error for ${document.filename}`}
              className="shrink-0 rounded font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-800"
              onClick={() => setActionError("")}
            >
              Dismiss
            </button>
          </div>
        )}
        {confirmingDelete && (
          <div
            id={confirmationId}
            role="group"
            aria-labelledby={`${confirmationId}-label`}
            className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3"
          >
            <p
              id={`${confirmationId}-label`}
              className="break-words text-sm text-rose-950"
            >
              Delete &apos;{document.filename}&apos;? This permanently removes
              the file, all its versions, and any chats that used it. This
              cannot be undone.
            </p>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button
                ref={cancelButtonRef}
                type="button"
                disabled={pendingAction !== null}
                aria-label={`Cancel deleting ${document.filename}`}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                onClick={closeConfirmation}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pendingAction !== null}
                aria-label={`Confirm delete ${document.filename}`}
                className="rounded-lg bg-rose-700 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-800 disabled:cursor-not-allowed disabled:opacity-60"
                onClick={handleDelete}
              >
                {pendingAction === "delete" ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        )}
      </td>
      <td className="flex items-center justify-between gap-3 border-t border-slate-100 py-2 text-sm text-slate-700 lg:table-cell lg:border-0 lg:px-4 lg:py-4">
        <span className="font-medium text-slate-500 lg:hidden">Size</span>
        <span>{formatFileSize(document.sizeBytes)}</span>
      </td>
      <td className="flex items-center justify-between gap-3 py-2 text-sm text-slate-700 lg:table-cell lg:px-4 lg:py-4">
        <span className="font-medium text-slate-500 lg:hidden">Pages</span>
        <span>{document.pageCount ?? "-"}</span>
      </td>
      <td className="flex items-center justify-between gap-3 py-2 text-sm text-slate-700 lg:table-cell lg:px-4 lg:py-4">
        <span className="font-medium text-slate-500 lg:hidden">Chunks</span>
        <span>{document.chunkCount}</span>
      </td>
      <td className="flex items-center justify-between gap-3 py-2 text-sm text-slate-700 lg:table-cell lg:px-4 lg:py-4">
        <span className="font-medium text-slate-500 lg:hidden">Uploaded</span>
        <time dateTime={document.createdAt}>
          {formatUploadTime(document.createdAt)}
        </time>
      </td>
      <td className="flex items-center justify-between gap-3 py-2 text-sm lg:table-cell lg:px-4 lg:py-4">
        <span className="font-medium text-slate-500 lg:hidden">Status</span>
        <StatusBadge status={document.status} />
      </td>
      <td className="flex items-center justify-between gap-3 border-t border-slate-100 py-3 lg:table-cell lg:border-0 lg:px-4 lg:py-4">
        <span className="font-medium text-slate-500 lg:hidden">Actions</span>
        <div className="flex flex-wrap justify-end gap-2">
          {document.status === "failed" && (
            <button
              type="button"
              disabled={pendingAction !== null}
              aria-label={`Retry processing ${document.filename}`}
              className="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-sm font-medium text-indigo-800 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              onClick={handleRetry}
            >
              {pendingAction === "retry" ? "Retrying..." : "Retry"}
            </button>
          )}
          <button
            type="button"
            aria-label={`View original ${document.filename}`}
            className="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-sm font-medium text-indigo-800 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
            onClick={(event) => onOriginal(document, event.currentTarget)}
          >
            Original
          </button>
          <button
            ref={deleteButtonRef}
            type="button"
            disabled={pendingAction !== null}
            aria-label={`Delete ${document.filename}`}
            aria-expanded={confirmingDelete}
            aria-controls={confirmingDelete ? confirmationId : undefined}
            className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm font-medium text-rose-800 hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-800 disabled:cursor-not-allowed disabled:opacity-60"
            onClick={() => {
              onDeleteConfirmation();
              setActionError("");
              setConfirmingDeleteVersion(interactionVersion);
            }}
          >
            Delete
          </button>
        </div>
      </td>
    </tr>
  );
}
