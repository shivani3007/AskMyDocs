"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import type { ConversationSummary } from "@/lib/types";

type ConversationSidebarProps = {
  conversations: ConversationSummary[];
  total: number;
  loadedCount: number;
  activeConversationId: string | null;
  loading: boolean;
  loadingMore: boolean;
  error: string;
  onNewChat: () => void;
  onDelete: (id: string) => Promise<void>;
  onLoadMore: () => void;
  onRetry: () => void;
};

function getShortDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(date);
}

function getTitle(conversation: ConversationSummary): string {
  return conversation.title?.trim() || "Untitled chat";
}

export function ConversationSidebar({
  conversations,
  total,
  loadedCount,
  activeConversationId,
  loading,
  loadingMore,
  error,
  onNewChat,
  onDelete,
  onLoadMore,
  onRetry,
}: ConversationSidebarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const chatsButtonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const deleteButtonRefs = useRef(new Map<string, HTMLButtonElement>());

  const closeDrawer = useCallback((returnFocus: boolean) => {
    setDrawerOpen(false);
    if (returnFocus) {
      requestAnimationFrame(() => chatsButtonRef.current?.focus());
    }
  }, []);

  useEffect(() => {
    if (drawerOpen) {
      requestAnimationFrame(() => {
        panelRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
      });
    }
  }, [drawerOpen]);

  useEffect(() => {
    if (!drawerOpen && !confirmingId) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (confirmingId) {
          const id = confirmingId;
          setConfirmingId(null);
          setDeleteError("");
          requestAnimationFrame(() =>
            deleteButtonRefs.current.get(id)?.focus(),
          );
        }
        if (drawerOpen) {
          closeDrawer(true);
        }
        return;
      }
      if (drawerOpen && event.key === "Tab") {
        const focusableElements = panelRef.current?.querySelectorAll<
          HTMLButtonElement | HTMLAnchorElement
        >('a[href], button:not([disabled])');
        const visibleElements = [...(focusableElements ?? [])].filter(
          (element) => element.getClientRects().length > 0,
        );
        const firstElement = visibleElements[0];
        const lastElement = visibleElements.at(-1);
        const activeElement = globalThis.document.activeElement;
        if (
          event.shiftKey &&
          (activeElement === firstElement ||
            !panelRef.current?.contains(activeElement))
        ) {
          event.preventDefault();
          lastElement?.focus();
        } else if (!event.shiftKey && activeElement === lastElement) {
          event.preventDefault();
          firstElement?.focus();
        }
      }
    };

    globalThis.document.addEventListener("keydown", handleKeyDown);
    return () => globalThis.document.removeEventListener("keydown", handleKeyDown);
  }, [closeDrawer, confirmingId, drawerOpen]);

  useEffect(() => {
    if (confirmingId) {
      requestAnimationFrame(() => cancelButtonRef.current?.focus());
    }
  }, [confirmingId]);

  async function handleDelete(id: string) {
    setDeletingId(id);
    setDeleteError("");
    try {
      await onDelete(id);
      setConfirmingId(null);
      if (id === activeConversationId && drawerOpen) {
        closeDrawer(true);
      }
    } catch (error) {
      setDeleteError(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  function startNewChat() {
    closeDrawer(drawerOpen);
    setConfirmingId(null);
    onNewChat();
  }

  return (
    <>
      <button
        ref={chatsButtonRef}
        type="button"
        aria-expanded={drawerOpen}
        aria-controls="conversation-sidebar"
        className="mb-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 lg:hidden"
        onClick={() => setDrawerOpen(true)}
      >
        Chats
      </button>
      {drawerOpen && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close chats menu"
          className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
          onClick={() => closeDrawer(true)}
        />
      )}
      <aside
        ref={panelRef}
        id="conversation-sidebar"
        role={drawerOpen ? "dialog" : "complementary"}
        aria-modal={drawerOpen ? true : undefined}
        aria-label="Conversation history"
        className={`${
          drawerOpen
            ? "fixed inset-y-0 left-0 z-40 flex w-[min(85vw,20rem)] max-w-xs flex-col overflow-hidden"
            : "hidden"
        } min-h-0 min-w-0 border-r border-slate-200 bg-white p-4 shadow-xl lg:flex lg:h-full lg:w-full lg:flex-col lg:overflow-hidden lg:rounded-xl lg:border lg:shadow-sm ${
          drawerOpen ? "lg:static lg:inset-auto lg:left-auto lg:z-auto lg:max-w-none lg:shadow-sm" : ""
        }`}
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">Chats</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Start a new chat"
              className="shrink-0 rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-800"
              onClick={startNewChat}
            >
              New chat
            </button>
            <button
              type="button"
              aria-label="Close chats menu"
              className="rounded-lg px-2 py-1 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 lg:hidden"
              onClick={() => closeDrawer(true)}
            >
              Close
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 shrink-0 break-words rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 [overflow-wrap:anywhere]"
          >
            <p>{error}</p>
            <button
              type="button"
              className="mt-2 rounded font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-800"
              onClick={onRetry}
            >
              Try again
            </button>
          </div>
        )}

        <div className="mt-4 min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">
          {loading ? (
            <div aria-busy="true" role="status" className="space-y-2">
              <span className="sr-only">Loading chats...</span>
              {Array.from({ length: 5 }, (_, index) => (
                <div
                  key={index}
                  aria-hidden="true"
                  className="h-14 animate-pulse rounded-lg bg-slate-100"
                />
              ))}
            </div>
          ) : conversations.length === 0 && !error ? (
            <p className="text-sm text-slate-600">No chats yet</p>
          ) : (
            <ul className="min-w-0 space-y-2">
              {conversations.map((conversation) => {
                const title = getTitle(conversation);
                const active = conversation.id === activeConversationId;
                const date = getShortDate(conversation.lastMessageAt);
                const confirmationId = `delete-chat-${conversation.id}`;

                return (
                  <li
                    key={conversation.id}
                    className={`min-w-0 rounded-lg border p-2 ${
                      active
                        ? "border-indigo-300 bg-indigo-50"
                        : "border-slate-200"
                    }`}
                  >
                    <div className="flex min-w-0 items-start gap-1">
                      <Link
                        href={`/chat/${encodeURIComponent(conversation.id)}`}
                        aria-current={active ? "page" : undefined}
                        className="min-w-[7rem] flex-1 rounded-md px-2 py-1.5 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 aria-[current=page]:bg-indigo-100"
                        onClick={() => {
                          if (drawerOpen) {
                            closeDrawer(true);
                          }
                        }}
                      >
                        <span
                          title={title}
                          className="block min-w-0 truncate text-sm font-medium text-slate-900"
                        >
                          {title}
                        </span>
                        {date && (
                          <time
                            dateTime={conversation.lastMessageAt}
                            className="mt-0.5 block whitespace-nowrap text-xs text-slate-600"
                          >
                            {date}
                          </time>
                        )}
                      </Link>
                      <button
                        ref={(element) => {
                          if (element) {
                            deleteButtonRefs.current.set(
                              conversation.id,
                              element,
                            );
                          } else {
                            deleteButtonRefs.current.delete(conversation.id);
                          }
                        }}
                        type="button"
                        aria-label={`Delete chat: ${title}`}
                        aria-expanded={confirmingId === conversation.id}
                        aria-controls={
                          confirmingId === conversation.id
                            ? confirmationId
                            : undefined
                        }
                        className="shrink-0 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-800"
                        onClick={() => {
                          setDeleteError("");
                          setConfirmingId(conversation.id);
                        }}
                      >
                        Delete
                      </button>
                    </div>
                    {confirmingId === conversation.id && (
                      <div
                        id={confirmationId}
                        role="group"
                        aria-label={`Confirm deleting ${title}`}
                        className="mt-2 min-w-0 rounded-lg bg-rose-50 p-3"
                      >
                        <p className="break-words text-sm text-rose-950 [overflow-wrap:anywhere]">
                          Delete this chat? This cannot be undone.
                        </p>
                        {deleteError && (
                          <p
                            role="alert"
                            className="mt-2 break-words text-sm text-rose-900 [overflow-wrap:anywhere]"
                          >
                            {deleteError}
                          </p>
                        )}
                        <div className="mt-3 flex flex-wrap justify-end gap-2">
                          <button
                            ref={cancelButtonRef}
                            type="button"
                            disabled={deletingId === conversation.id}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-60"
                            aria-label={`Cancel deleting chat: ${title}`}
                            onClick={() => {
                              setConfirmingId(null);
                              setDeleteError("");
                              requestAnimationFrame(() =>
                                deleteButtonRefs.current
                                  .get(conversation.id)
                                  ?.focus(),
                              );
                            }}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === conversation.id}
                            aria-label={`Confirm delete chat: ${title}`}
                            className="rounded-lg bg-rose-700 px-2.5 py-1.5 text-sm font-semibold text-white hover:bg-rose-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-800 disabled:cursor-not-allowed disabled:opacity-60"
                            onClick={() => void handleDelete(conversation.id)}
                          >
                            {deletingId === conversation.id
                              ? "Deleting..."
                              : "Delete"}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!loading && total > loadedCount && (
            <button
              type="button"
              disabled={loadingMore}
              className="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              onClick={onLoadMore}
            >
              {loadingMore ? "Loading..." : "Load more"}
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
