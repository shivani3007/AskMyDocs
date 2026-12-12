"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import {
  ApiError,
  deleteDocument,
  listDocuments,
  retryDocument,
} from "@/lib/api";
import {
  DOCUMENT_SKELETON_ROW_COUNT,
  LIST_PAGE_SIZE,
  POLL_FAILURE_NOTICE_THRESHOLD,
  POLL_INTERVAL_MS,
} from "@/lib/constants";
import type { Document, UploadResponse } from "@/lib/types";
import { DocumentList } from "@/components/documents/DocumentList";
import { OriginalDialog } from "@/components/documents/OriginalDialog";
import { UploadBox } from "@/components/documents/UploadBox";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

type ManagerState = {
  documents: Document[];
  total: number;
  loading: boolean;
  error: string;
};

type RefreshKind = "initial" | "background" | "poll";

type DeleteDialogState = {
  document: Document | null;
  snapshot: Document | null;
  pending: boolean;
  error: string | null;
};

const CLOSED_DELETE_DIALOG: DeleteDialogState = {
  document: null,
  snapshot: null,
  pending: false,
  error: null,
};

function getErrorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "Something went wrong. Please try again.";
}

function mergePreservingOrder(
  current: Document[],
  incoming: Document[],
): Document[] {
  const incomingById = new Map(
    incoming.map((document) => [document.id, document]),
  );
  const seenIds = new Set<string>();
  const merged: Document[] = [];

  for (const document of current) {
    const updated = incomingById.get(document.id);
    if (updated && !seenIds.has(updated.id)) {
      merged.push(updated);
      seenIds.add(updated.id);
    }
  }
  for (const document of incoming) {
    if (!seenIds.has(document.id)) {
      merged.push(document);
      seenIds.add(document.id);
    }
  }

  return merged;
}

function DocumentListSkeleton() {
  return (
    <div aria-busy="true" role="status" className="space-y-3">
      <span className="sr-only">Loading your documents...</span>
      {Array.from({ length: DOCUMENT_SKELETON_ROW_COUNT }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white lg:h-16 lg:rounded-none lg:border-0 lg:border-b"
        />
      ))}
    </div>
  );
}

export function DocumentsManager({
  focusFallbackRef,
}: {
  focusFallbackRef: RefObject<HTMLHeadingElement | null>;
}) {
  const [state, setState] = useState<ManagerState>({
    documents: [],
    total: 0,
    loading: true,
    error: "",
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const [connectionProblem, setConnectionProblem] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [deletedChatsNotice, setDeletedChatsNotice] = useState("");
  const [deleteDialog, setDeleteDialog] =
    useState<DeleteDialogState>(CLOSED_DELETE_DIALOG);
  const [originalDocument, setOriginalDocument] = useState<Document | null>(
    null,
  );
  const [originalTrigger, setOriginalTrigger] =
    useState<HTMLElement | null>(null);
  const [originalTitleSnapshot, setOriginalTitleSnapshot] = useState("");
  const [originalOpenSequence, setOriginalOpenSequence] = useState(0);
  const [interactionVersion, setInteractionVersion] = useState(0);
  const documentsRef = useRef<Document[]>([]);
  const loadedLimitRef = useRef(LIST_PAGE_SIZE);
  const listRequestSequenceRef = useRef(0);
  const pollInFlightRef = useRef(false);
  const consecutivePollFailuresRef = useRef(0);
  const dialogDocument = deleteDialog.document ?? deleteDialog.snapshot;

  const replaceDocuments = useCallback((documents: Document[]) => {
    const previousById = new Map(
      documentsRef.current.map((document) => [document.id, document]),
    );
    const updates = documents.flatMap((document) => {
      const previous = previousById.get(document.id);
      if (previous?.status !== "processing" || document.status === "processing") {
        return [];
      }

      return [
        document.status === "ready"
          ? `${document.filename} is ready`
          : `${document.filename} failed to process`,
      ];
    });

    documentsRef.current = documents;
    setState((current) => ({ ...current, documents }));
    if (updates.length > 0) {
      setAnnouncement(updates.join(". "));
    }
  }, []);

  const refreshDocuments = useCallback(
    async (kind: RefreshKind = "background"): Promise<boolean | null> => {
      const requestSequence = ++listRequestSequenceRef.current;
      if (kind === "initial") {
        setState((current) => ({ ...current, loading: true, error: "" }));
      } else if (kind === "background") {
        setState((current) => ({ ...current, error: "" }));
      }

      try {
        const response = await listDocuments(loadedLimitRef.current, 0);
        if (requestSequence !== listRequestSequenceRef.current) {
          return null;
        }

        const documents = mergePreservingOrder(
          documentsRef.current,
          response.documents,
        );
        loadedLimitRef.current = Math.max(LIST_PAGE_SIZE, documents.length);
        replaceDocuments(documents);
        setState((current) => ({
          ...current,
          total: response.total,
          loading: false,
          error: "",
        }));
        return true;
      } catch (error) {
        if (requestSequence !== listRequestSequenceRef.current) {
          return null;
        }

        if (kind === "poll") {
          return false;
        }

        setState((current) => ({
          ...current,
          loading: false,
          error: getErrorMessage(error),
        }));
        return false;
      }
    },
    [replaceDocuments],
  );

  useEffect(() => {
    void refreshDocuments("initial");
  }, [refreshDocuments]);

  const handleUploadComplete = useCallback(
    async ({ document, duplicate }: UploadResponse) => {
      const currentDocuments = documentsRef.current;
      const existingIdIndex = currentDocuments.findIndex(
        (current) => current.id === document.id,
      );
      const sameFilenameIndex = currentDocuments.findIndex(
        (current) => current.filename === document.filename,
      );
      let updatedDocuments: Document[];

      if (existingIdIndex >= 0) {
        updatedDocuments = currentDocuments.map((current) =>
          current.id === document.id ? document : current,
        );
      } else {
        updatedDocuments = [
          document,
          ...currentDocuments.filter(
            (current) => current.filename !== document.filename,
          ),
        ];
      }

      updatedDocuments = updatedDocuments.slice(0, loadedLimitRef.current);
      loadedLimitRef.current = Math.max(
        LIST_PAGE_SIZE,
        updatedDocuments.length,
      );
      replaceDocuments(updatedDocuments);
      setState((current) => ({
        ...current,
        total:
          !duplicate && document.version === 1 && sameFilenameIndex < 0
            ? current.total + 1
            : current.total,
      }));
      await refreshDocuments("background");
    },
    [refreshDocuments, replaceDocuments],
  );

  const handleRetry = useCallback(
    async (document: Document) => {
      const response = await retryDocument(document.id);
      replaceDocuments(
        documentsRef.current.map((current) =>
          current.id === document.id ? response.document : current,
        ),
      );
    },
    [replaceDocuments],
  );

  const handleRequestDelete = useCallback((document: Document) => {
    setDeleteDialog({
      document,
      snapshot: document,
      pending: false,
      error: null,
    });
  }, []);

  const handleOpenOriginal = useCallback(
    (document: Document, trigger: HTMLButtonElement) => {
      setInteractionVersion((version) => version + 1);
      setOriginalOpenSequence((sequence) => sequence + 1);
      setOriginalTrigger(trigger);
      setOriginalTitleSnapshot(document.filename);
      setOriginalDocument(document);
    },
    [],
  );

  const handleDeleteConfirmation = useCallback(() => {
    setOriginalDocument(null);
  }, []);

  const handleCloseOriginal = useCallback(() => {
    setOriginalDocument(null);
  }, []);

  const removeDocument = useCallback(
    (documentId: string) => {
      const currentDocuments = documentsRef.current;
      const remainingDocuments = currentDocuments.filter(
        (current) => current.id !== documentId,
      );
      if (remainingDocuments.length === currentDocuments.length) {
        return;
      }

      replaceDocuments(remainingDocuments);
      setState((current) => ({
        ...current,
        total: Math.max(0, current.total - 1),
      }));
    },
    [replaceDocuments],
  );

  const handleConfirmDelete = useCallback(async () => {
    const document = deleteDialog.document;
    if (!document || deleteDialog.pending) {
      return;
    }

    setDeleteDialog((current) =>
      current.document?.id === document.id
        ? { ...current, pending: true, error: null }
        : current,
    );

    let response: Awaited<ReturnType<typeof deleteDocument>> | undefined;
    let deleteFailed = false;
    let deleteFailure: unknown;
    try {
      response = await deleteDocument(document.id);
    } catch (error) {
      deleteFailed = true;
      deleteFailure = error;
    } finally {
      if (
        !deleteFailed ||
        (deleteFailure instanceof ApiError && deleteFailure.status === 404)
      ) {
        setDeleteDialog((current) => ({
          ...current,
          document: null,
          pending: false,
          error: null,
        }));
      } else {
        setDeleteDialog((current) =>
          current.document?.id === document.id
            ? { ...current, pending: false }
            : current,
        );
      }
    }

    if (deleteFailed) {
      if (deleteFailure instanceof ApiError && deleteFailure.status === 404) {
        removeDocument(document.id);
        await refreshDocuments("background");
        setState((current) => ({
          ...current,
          error: "This document no longer exists",
        }));
      } else if (!(deleteFailure instanceof ApiError && deleteFailure.status === 401)) {
        setDeleteDialog((current) =>
          current.document?.id === document.id
            ? { ...current, error: getErrorMessage(deleteFailure) }
            : current,
        );
      }
      return;
    }

    if (!response) {
      return;
    }

    setDeletedChatsNotice(
      response.deletedConversations > 0
        ? `Also deleted ${response.deletedConversations} ${
            response.deletedConversations === 1 ? "chat" : "chats"
          } that used this document.`
        : "",
    );
    removeDocument(document.id);
    await refreshDocuments("background");
  }, [deleteDialog, refreshDocuments, removeDocument]);

  async function handleLoadMore() {
    const offset = documentsRef.current.length;
    const requestSequence = ++listRequestSequenceRef.current;
    setLoadingMore(true);
    setState((current) => ({ ...current, error: "" }));

    try {
      const response = await listDocuments(LIST_PAGE_SIZE, offset);
      if (requestSequence !== listRequestSequenceRef.current) {
        return;
      }

      const currentDocuments = documentsRef.current;
      const seenIds = new Set(currentDocuments.map((document) => document.id));
      const nextDocuments = [...currentDocuments];
      for (const document of response.documents) {
        if (!seenIds.has(document.id)) {
          nextDocuments.push(document);
          seenIds.add(document.id);
        }
      }
      loadedLimitRef.current = Math.max(LIST_PAGE_SIZE, nextDocuments.length);
      replaceDocuments(nextDocuments);
      setState((current) => ({
        ...current,
        total: response.total,
        error: "",
      }));
    } catch (error) {
      if (requestSequence === listRequestSequenceRef.current) {
        setState((current) => ({ ...current, error: getErrorMessage(error) }));
      }
    } finally {
      setLoadingMore(false);
    }
  }

  const hasProcessingDocuments = state.documents.some(
    (document) => document.status === "processing",
  );

  useEffect(() => {
    if (!hasProcessingDocuments) {
      consecutivePollFailuresRef.current = 0;
      setConnectionProblem(false);
      return;
    }
    if (state.loading || loadingMore) {
      return;
    }

    let cancelled = false;
    let timer: number | undefined;

    const scheduleNextPoll = () => {
      if (
        cancelled ||
        globalThis.document.visibilityState !== "visible"
      ) {
        return;
      }
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
      timer = window.setTimeout(() => {
        timer = undefined;
        void poll();
      }, POLL_INTERVAL_MS);
    };

    const poll = async () => {
      if (cancelled) {
        return;
      }
      if (globalThis.document.visibilityState !== "visible") {
        return;
      }
      if (pollInFlightRef.current) {
        scheduleNextPoll();
        return;
      }

      pollInFlightRef.current = true;
      try {
        const succeeded = await refreshDocuments("poll");
        if (!cancelled) {
          if (succeeded === false) {
            consecutivePollFailuresRef.current += 1;
            if (
              consecutivePollFailuresRef.current >=
              POLL_FAILURE_NOTICE_THRESHOLD
            ) {
              setConnectionProblem(true);
            }
          } else if (succeeded === true) {
            consecutivePollFailuresRef.current = 0;
            setConnectionProblem(false);
          }
        }
      } finally {
        pollInFlightRef.current = false;
        scheduleNextPoll();
      }
    };

    const handleVisibilityChange = () => {
      if (globalThis.document.visibilityState === "visible") {
        if (timer !== undefined) {
          window.clearTimeout(timer);
          timer = undefined;
        }
        void poll();
      } else if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
    };

    globalThis.document.addEventListener(
      "visibilitychange",
      handleVisibilityChange,
    );
    scheduleNextPoll();

    return () => {
      cancelled = true;
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
      globalThis.document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange,
      );
    };
  }, [
    hasProcessingDocuments,
    loadingMore,
    refreshDocuments,
    state.loading,
  ]);

  return (
    <div className="space-y-6">
      <UploadBox onUploaded={handleUploadComplete} />

      {deletedChatsNotice && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950"
        >
          <p>{deletedChatsNotice}</p>
          <button
            type="button"
            aria-label="Dismiss deleted chats notice"
            className="shrink-0 rounded font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
            onClick={() => setDeletedChatsNotice("")}
          >
            Dismiss
          </button>
        </div>
      )}

      {connectionProblem && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Connection problem, retrying...
        </p>
      )}

      {state.error && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 sm:flex-row sm:items-center"
        >
          <p>{state.error}</p>
          <button
            type="button"
            className="shrink-0 rounded-lg border border-rose-300 bg-white px-3 py-2 font-semibold text-rose-900 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-800"
            onClick={() => void refreshDocuments("background")}
          >
            Try again
          </button>
        </div>
      )}

      {state.loading && state.documents.length === 0 ? (
        <DocumentListSkeleton />
      ) : state.documents.length === 0 && !state.error ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-8 text-center text-sm text-slate-600">
          No documents yet. Supported types: PDF, DOCX, TXT and MD.
        </p>
      ) : (
        state.documents.length > 0 && (
          <div
            aria-busy={state.loading || loadingMore}
            className="space-y-3"
          >
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <DocumentList
                documents={state.documents}
                onRetry={handleRetry}
                onRequestDelete={handleRequestDelete}
                onOriginal={handleOpenOriginal}
                onDeleteConfirmation={handleDeleteConfirmation}
                interactionVersion={interactionVersion}
              />
            </div>
            <div className="flex flex-col items-start justify-between gap-3 text-sm text-slate-600 sm:flex-row sm:items-center">
              <p>
                Showing {state.documents.length} of {state.total}
              </p>
              {state.total > state.documents.length && (
                <button
                  type="button"
                  disabled={loadingMore}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                  onClick={() => void handleLoadMore()}
                >
                  {loadingMore ? "Loading..." : "Load more"}
                </button>
              )}
            </div>
          </div>
        )
      )}

      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
      <OriginalDialog
        document={originalDocument}
        open={originalDocument !== null}
        openSequence={originalOpenSequence}
        titleSnapshot={originalTitleSnapshot}
        triggerElement={originalTrigger}
        onClose={handleCloseOriginal}
      />
      <ConfirmDialog
        open={deleteDialog.document !== null}
        title="Delete document?"
        description={
          dialogDocument ? (
            <div className="space-y-2">
              <p
                title={dialogDocument.filename}
                className="line-clamp-2 break-words font-semibold text-slate-950 [overflow-wrap:anywhere]"
              >
                {dialogDocument.filename}
              </p>
              <p>
                This permanently removes the file, all of its versions, and any
                chats that used it. This cannot be undone.
              </p>
              {dialogDocument.version >= 2 && (
                <p>
                  This includes all {dialogDocument.version} versions.
                </p>
              )}
            </div>
          ) : null
        }
        confirmLabel="Delete document"
        tone="danger"
        pending={deleteDialog.pending}
        errorMessage={deleteDialog.error}
        fallbackFocusRef={focusFallbackRef}
        onConfirm={handleConfirmDelete}
        onCancel={() =>
          setDeleteDialog((current) => ({
            ...current,
            document: null,
            pending: false,
            error: null,
          }))
        }
      />
    </div>
  );
}