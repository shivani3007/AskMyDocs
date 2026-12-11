"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ApiError,
  askQuestion,
  deleteConversation,
  getConversation,
  listConversations,
  listDocuments,
} from "@/lib/api";
import {
  CHAT_DOCUMENTS_PREVIEW_LIMIT,
  CONVERSATION_TITLE_MAX_LENGTH,
  CONVERSATIONS_PAGE_SIZE,
  MESSAGES_PER_EXCHANGE,
  STILL_WORKING_AFTER_MS,
} from "@/lib/constants";
import type {
  ChatMessage,
  ConversationSummary,
  Document,
} from "@/lib/types";
import { useUserId } from "@/components/layout/UserScope";
import { Composer } from "@/components/chat/Composer";
import { ConversationSidebar } from "@/components/chat/ConversationSidebar";
import { MessageList } from "@/components/chat/MessageList";
import type {
  DisplayChatEntry,
  FailedChatEntry,
} from "@/components/chat/MessageBubble";

type ChatClientProps = {
  initialConversationId: string | null;
};

type ConversationMetadata = {
  title: string | null;
  createdAt: string;
};

function getErrorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "Something went wrong. Please try again.";
}

function getConversationIdFromPathname(pathname: string): string | null {
  const segments = pathname.split("/").filter(Boolean);
  if (
    segments.length === 2 &&
    segments[0] === "chat" &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(segments[1])
  ) {
    return segments[1].toLowerCase();
  }
  return null;
}

function mergeConversationLists(
  current: ConversationSummary[],
  incoming: ConversationSummary[],
  replace: boolean,
  pinned: Map<string, ConversationSummary>,
  deletedIds: Set<string>,
): ConversationSummary[] {
  const base = replace ? incoming : [...current, ...incoming];
  const uniqueBase = new Map<string, ConversationSummary>();
  for (const conversation of base) {
    if (!deletedIds.has(conversation.id)) {
      uniqueBase.set(conversation.id, conversation);
    }
  }

  const pinnedItems = [...pinned.values()]
    .filter((conversation) => !deletedIds.has(conversation.id))
    .sort(
      (left, right) =>
        new Date(right.lastMessageAt).getTime() -
        new Date(left.lastMessageAt).getTime(),
    );
  const pinnedIds = new Set(pinnedItems.map((conversation) => conversation.id));

  return [
    ...pinnedItems,
    ...[...uniqueBase.values()].filter(
      (conversation) => !pinnedIds.has(conversation.id),
    ),
  ];
}

export function ChatClient({ initialConversationId }: ChatClientProps) {
  const userId = useUserId();
  const pathname = usePathname();
  const routeConversationId = getConversationIdFromPathname(pathname ?? "");
  const [entries, setEntries] = useState<DisplayChatEntry[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(
    initialConversationId,
  );
  const [pending, setPending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(
    initialConversationId !== null,
  );
  const [error, setError] = useState("");
  const [historyMissing, setHistoryMissing] = useState(false);
  const [freshAfterMissing, setFreshAfterMissing] = useState(false);
  const [stillWorking, setStillWorking] = useState(false);
  const [notice, setNotice] = useState("");
  const [documentNotice, setDocumentNotice] = useState("");
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationTotal, setConversationTotal] = useState(0);
  const [loadedConversationCount, setLoadedConversationCount] = useState(0);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMoreConversations, setLoadingMoreConversations] =
    useState(false);
  const [conversationListError, setConversationListError] = useState("");

  const conversationIdRef = useRef<string | null>(initialConversationId);
  const routeConversationIdRef = useRef<string | null>(initialConversationId);
  const locallyResetRouteRef = useRef(false);
  const lastHandledRouteRef = useRef<string | null | undefined>(undefined);
  const loadedHistoryForRef = useRef<string | null>(null);
  const conversationMetadataRef = useRef<ConversationMetadata | null>(null);
  const historyMessageCountRef = useRef(0);
  const requestSequenceRef = useRef(0);
  const activeControllerRef = useRef<AbortController | null>(null);
  const requestPendingRef = useRef(false);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const conversationsRef = useRef<ConversationSummary[]>([]);
  const pinnedConversationsRef = useRef(
    new Map<string, ConversationSummary>(),
  );
  const deletedConversationIdsRef = useRef(new Set<string>());
  const recentlyCreatedIdsRef = useRef(new Set<string>());
  const fetchedConversationIdsRef = useRef(new Set<string>());
  const nextConversationOffsetRef = useRef(0);
  const conversationListRequestRef = useRef(0);
  const initialConversationListLoadRef = useRef(false);
  const mountedRef = useRef(false);
  const documentsRequestRef = useRef<Promise<void> | null>(null);

  useLayoutEffect(() => {
    routeConversationIdRef.current = routeConversationId;
  }, [routeConversationId]);

  const writeConversations = useCallback(
    (
      update: (
        current: ConversationSummary[],
      ) => ConversationSummary[],
    ) => {
      setConversations((current) => {
        const next = update(current);
        conversationsRef.current = next;
        return next;
      });
    },
    [],
  );

  const setActiveConversationId = useCallback((id: string | null) => {
    conversationIdRef.current = id;
    setConversationId(id);
  }, []);

  const cancelCurrentWork = useCallback(() => {
    requestSequenceRef.current += 1;
    activeControllerRef.current?.abort();
    activeControllerRef.current = null;
    requestPendingRef.current = false;
    setStillWorking(false);
    setPending(false);
  }, []);

  const clearConversation = useCallback(
    (updateUrl: boolean, focusComposer: boolean) => {
      cancelCurrentWork();
      if (updateUrl && routeConversationIdRef.current !== null) {
        locallyResetRouteRef.current = true;
      }
      routeConversationIdRef.current = null;
      setActiveConversationId(null);
      setEntries([]);
      setLoadingHistory(false);
      setError("");
      setHistoryMissing(false);
      setFreshAfterMissing(false);
      setNotice("");
      loadedHistoryForRef.current = null;
      conversationMetadataRef.current = null;
      historyMessageCountRef.current = 0;

      if (
        updateUrl &&
        typeof window !== "undefined" &&
        window.location.pathname !== "/chat"
      ) {
        window.history.replaceState(null, "", "/chat");
      }
      if (focusComposer) {
        requestAnimationFrame(() => composerRef.current?.focus());
      }
    },
    [cancelCurrentWork, setActiveConversationId],
  );

  const loadConversationPage = useCallback(
    async (offset: number, replace: boolean) => {
      const requestId = ++conversationListRequestRef.current;
      setConversationListError("");
      if (replace) {
        setLoadingConversations(true);
      } else {
        setLoadingMoreConversations(true);
      }

      try {
        const response = await listConversations(
          CONVERSATIONS_PAGE_SIZE,
          offset,
        );
        if (
          requestId !== conversationListRequestRef.current ||
          !mountedRef.current
        ) {
          return;
        }

        writeConversations((current) =>
          mergeConversationLists(
            current,
            response.conversations,
            replace,
            pinnedConversationsRef.current,
            deletedConversationIdsRef.current,
          ),
        );
        if (replace) {
          fetchedConversationIdsRef.current.clear();
        }
        for (const conversation of response.conversations) {
          fetchedConversationIdsRef.current.add(conversation.id);
        }
        nextConversationOffsetRef.current = replace
          ? response.conversations.length
          : offset + response.conversations.length;
        setLoadedConversationCount(nextConversationOffsetRef.current);
        if (replace) {
          const responseIds = new Set(
            response.conversations.map((conversation) => conversation.id),
          );
          let missingCreatedCount = 0;
          for (const id of recentlyCreatedIdsRef.current) {
            if (responseIds.has(id)) {
              recentlyCreatedIdsRef.current.delete(id);
            } else {
              missingCreatedCount += 1;
            }
          }
          setConversationTotal(response.total + missingCreatedCount);
        } else {
          setConversationTotal(response.total);
        }
      } catch (requestError) {
        if (
          requestId === conversationListRequestRef.current &&
          mountedRef.current
        ) {
          setConversationListError(getErrorMessage(requestError));
        }
      } finally {
        if (
          requestId === conversationListRequestRef.current &&
          mountedRef.current
        ) {
          setLoadingConversations(false);
          setLoadingMoreConversations(false);
        }
      }
    },
    [writeConversations],
  );

  const loadHistory = useCallback(
    async (id: string) => {
      cancelCurrentWork();
      const requestId = ++requestSequenceRef.current;
      const controller = new AbortController();
      activeControllerRef.current = controller;
      const routeIdAtStart = routeConversationIdRef.current;

      setActiveConversationId(id);
      setEntries([]);
      setLoadingHistory(true);
      setError("");
      setHistoryMissing(false);
      setFreshAfterMissing(false);
      setNotice("");
      loadedHistoryForRef.current = null;

      try {
        const detail = await getConversation(id, controller.signal);
        if (
          controller.signal.aborted ||
          requestId !== requestSequenceRef.current ||
          routeConversationIdRef.current !== routeIdAtStart ||
          conversationIdRef.current !== id
        ) {
          return;
        }

        setEntries(
          detail.messages.map((message) => ({ type: "message", message })),
        );
        setActiveConversationId(detail.conversation.id);
        setHistoryMissing(false);
        setError("");
        loadedHistoryForRef.current = detail.conversation.id;
        conversationMetadataRef.current = {
          title: detail.conversation.title,
          createdAt: detail.conversation.createdAt,
        };
        historyMessageCountRef.current = detail.messages.length;
      } catch (requestError) {
        if (
          controller.signal.aborted ||
          requestId !== requestSequenceRef.current ||
          routeConversationIdRef.current !== routeIdAtStart ||
          conversationIdRef.current !== id
        ) {
          return;
        }
        if (
          requestError instanceof ApiError &&
          requestError.status === 404
        ) {
          setHistoryMissing(true);
          setError("");
          setEntries([]);
        } else {
          setError(getErrorMessage(requestError));
        }
      } finally {
        if (requestId === requestSequenceRef.current) {
          activeControllerRef.current = null;
          setLoadingHistory(false);
        }
      }
    },
    [cancelCurrentWork, setActiveConversationId],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestSequenceRef.current += 1;
      lastHandledRouteRef.current = undefined;
      activeControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (documentsRequestRef.current) {
      return;
    }
    documentsRequestRef.current = listDocuments(
      CHAT_DOCUMENTS_PREVIEW_LIMIT,
      0,
    )
      .then((response) => {
        if (response.total === 0) {
          setDocumentNotice("none");
          return;
        }
        const processingCount = response.documents.filter(
          (document: Document) => document.status === "processing",
        ).length;
        if (processingCount > 0) {
          setDocumentNotice(
            `${processingCount} document${
              processingCount === 1 ? "" : "s"
            } still processing. Answers may be incomplete until they finish.`,
          );
        }
      })
      .catch(() => {
        setDocumentNotice("");
      });
  }, []);

  useEffect(() => {
    if (routeConversationId === lastHandledRouteRef.current) {
      return;
    }
    const previousRouteId = lastHandledRouteRef.current;
    lastHandledRouteRef.current = routeConversationId;

    if (
      routeConversationId !== null &&
      routeConversationId === conversationIdRef.current &&
      loadedHistoryForRef.current === routeConversationId
    ) {
      return;
    }
    if (routeConversationId === null) {
      if (locallyResetRouteRef.current) {
        locallyResetRouteRef.current = false;
        return;
      }
      if (previousRouteId === undefined) {
        return;
      }
      const timer = window.setTimeout(() => {
        if (
          routeConversationIdRef.current === null &&
          conversationIdRef.current !== null
        ) {
          clearConversation(false, false);
        }
      }, 0);
      return () => window.clearTimeout(timer);
    }
    locallyResetRouteRef.current = false;
    const conversationToLoad = routeConversationId;
    const timer = window.setTimeout(() => {
      if (routeConversationIdRef.current === conversationToLoad) {
        void loadHistory(conversationToLoad);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [clearConversation, loadHistory, routeConversationId]);

  useEffect(() => {
    if (!initialConversationListLoadRef.current) {
      initialConversationListLoadRef.current = true;
      void loadConversationPage(0, true);
    }
  }, [loadConversationPage]);

  useEffect(() => {
    if (!pending) {
      return;
    }
    const timer = window.setTimeout(
      () => setStillWorking(true),
      STILL_WORKING_AFTER_MS,
    );
    return () => window.clearTimeout(timer);
  }, [pending]);

  function isCurrentQuestionRequest(
    requestId: number,
    controller: AbortController,
    routeIdAtStart: string | null,
    targetConversationId: string | null,
  ): boolean {
    return (
      !controller.signal.aborted &&
      requestId === requestSequenceRef.current &&
      routeConversationIdRef.current === routeIdAtStart &&
      conversationIdRef.current === targetConversationId
    );
  }

  function updateSidebarAfterAnswer(
    id: string,
    targetConversationId: string | null,
    question: string,
    createdAt: string,
  ) {
    const existing = conversationsRef.current.find(
      (conversation) => conversation.id === id,
    );
    const metadata = conversationMetadataRef.current;
    const title =
      existing?.title ??
      (targetConversationId === null
        ? question.slice(0, CONVERSATION_TITLE_MAX_LENGTH)
        : metadata?.title ?? question.slice(0, CONVERSATION_TITLE_MAX_LENGTH));
    const summary: ConversationSummary = {
      id,
      title,
      createdAt: existing?.createdAt ?? metadata?.createdAt ?? createdAt,
      lastMessageAt: createdAt,
      messageCount:
        (existing?.messageCount ?? historyMessageCountRef.current) +
        MESSAGES_PER_EXCHANGE,
    };

    pinnedConversationsRef.current.set(id, summary);
    deletedConversationIdsRef.current.delete(id);
    writeConversations((current) => [
      summary,
      ...current.filter((conversation) => conversation.id !== id),
    ]);
    if (targetConversationId === null) {
      recentlyCreatedIdsRef.current.add(id);
      setConversationTotal((current) => current + 1);
    }
    historyMessageCountRef.current = summary.messageCount;
    conversationMetadataRef.current = {
      title,
      createdAt: summary.createdAt,
    };
  }

  async function performQuestion(
    question: string,
    userMessage: ChatMessage,
    targetConversationId: string | null,
    routeIdAtStart: string | null,
    requestId: number,
    controller: AbortController,
    allowMissingConversationRecovery: boolean,
  ) {
    try {
      const response = await askQuestion(
        question,
        targetConversationId,
        controller.signal,
      );
      if (
        !isCurrentQuestionRequest(
          requestId,
          controller,
          routeIdAtStart,
          targetConversationId,
        )
      ) {
        return;
      }

      setActiveConversationId(response.conversationId);
      loadedHistoryForRef.current = response.conversationId;
      setLoadingHistory(false);
      setError("");
      setHistoryMissing(false);
      setFreshAfterMissing(false);
      setEntries((current) => [
        ...current,
        { type: "message", message: response.message },
      ]);
      updateSidebarAfterAnswer(
        response.conversationId,
        targetConversationId,
        question,
        response.message.createdAt,
      );

      if (targetConversationId === null) {
        routeConversationIdRef.current = response.conversationId;
        window.history.replaceState(
          null,
          "",
          `/chat/${encodeURIComponent(response.conversationId)}`,
        );
      }
    } catch (requestError) {
      if (
        !isCurrentQuestionRequest(
          requestId,
          controller,
          routeIdAtStart,
          targetConversationId,
        )
      ) {
        return;
      }

      if (
        requestError instanceof ApiError &&
        requestError.status === 404 &&
        targetConversationId !== null &&
        allowMissingConversationRecovery
      ) {
        setActiveConversationId(null);
        setLoadingHistory(false);
        setError("");
        setHistoryMissing(false);
        setFreshAfterMissing(true);
        loadedHistoryForRef.current = null;
        conversationMetadataRef.current = null;
        historyMessageCountRef.current = 0;
        setNotice(
          "This conversation is no longer available. Starting a new chat.",
        );
        setEntries([{ type: "message", message: userMessage }]);
        await performQuestion(
          question,
          userMessage,
          null,
          routeIdAtStart,
          requestId,
          controller,
          false,
        );
        return;
      }

      const failure: FailedChatEntry = {
        type: "error",
        id: globalThis.crypto.randomUUID(),
        questionId: userMessage.id,
        question,
        conversationId: targetConversationId,
        message: getErrorMessage(requestError),
      };
      setEntries((current) => [
        ...current.filter(
          (entry) =>
            entry.type !== "error" || entry.questionId !== userMessage.id,
        ),
        failure,
      ]);
    }
  }

  function beginQuestion(
    question: string,
    userMessage: ChatMessage,
    targetConversationId: string | null,
    routeIdAtStart: string | null,
  ) {
    if (requestPendingRef.current) {
      return;
    }

    const requestId = ++requestSequenceRef.current;
    const controller = new AbortController();
    activeControllerRef.current = controller;
    requestPendingRef.current = true;
    setStillWorking(false);
    setPending(true);
    void performQuestion(
      question,
      userMessage,
      targetConversationId,
      routeIdAtStart,
      requestId,
      controller,
      true,
    ).finally(() => {
      if (requestId === requestSequenceRef.current) {
        requestPendingRef.current = false;
        activeControllerRef.current = null;
        setStillWorking(false);
        setPending(false);
      }
    });
  }

  function handleSend(question: string) {
    const routeIdAtStart = routeConversationIdRef.current;
    const targetConversationId = conversationIdRef.current;
    const routeIsReady =
      routeIdAtStart === targetConversationId || freshAfterMissing;
    if (
      requestPendingRef.current ||
      loadingHistory ||
      historyMissing ||
      error ||
      !routeIsReady
    ) {
      return;
    }

    const userMessage: ChatMessage = {
      id: globalThis.crypto.randomUUID(),
      role: "user",
      content: question,
      answered: null,
      createdAt: new Date().toISOString(),
      citations: [],
    };
    setEntries((current) => [...current, { type: "message", message: userMessage }]);
    setNotice("");
    beginQuestion(
      question,
      userMessage,
      targetConversationId,
      routeIdAtStart,
    );
  }

  function handleRetry(failed: FailedChatEntry) {
    if (requestPendingRef.current) {
      return;
    }
    const userMessageEntry = entries.find(
      (entry) =>
        entry.type === "message" && entry.message.id === failed.questionId,
    );
    if (
      !userMessageEntry ||
      userMessageEntry.type !== "message" ||
      userMessageEntry.message.role !== "user" ||
      conversationIdRef.current !== failed.conversationId
    ) {
      return;
    }
    const routeIsReady =
      routeConversationIdRef.current === failed.conversationId ||
      (failed.conversationId === null && freshAfterMissing);
    if (!routeIsReady) {
      return;
    }

    setEntries((current) =>
      current.filter((entry) => entry.type !== "error" || entry.id !== failed.id),
    );
    beginQuestion(
      failed.question,
      userMessageEntry.message,
      failed.conversationId,
      routeConversationIdRef.current,
    );
  }

  const handleNewChat = useCallback(() => {
    clearConversation(true, true);
  }, [clearConversation]);

  const handleDeleteConversation = useCallback(
    async (id: string) => {
      await deleteConversation(id);
      deletedConversationIdsRef.current.add(id);
      pinnedConversationsRef.current.delete(id);
      recentlyCreatedIdsRef.current.delete(id);
      if (fetchedConversationIdsRef.current.delete(id)) {
        nextConversationOffsetRef.current = Math.max(
          0,
          nextConversationOffsetRef.current - 1,
        );
        setLoadedConversationCount((current) => Math.max(0, current - 1));
      }
      writeConversations((current) =>
        current.filter((conversation) => conversation.id !== id),
      );
      setConversationTotal((current) => Math.max(0, current - 1));
      if (conversationIdRef.current === id) {
        clearConversation(true, false);
        requestAnimationFrame(() => composerRef.current?.focus());
      }
    },
    [clearConversation, writeConversations],
  );

  const handleLoadMoreConversations = useCallback(() => {
    if (
      loadingMoreConversations ||
      nextConversationOffsetRef.current >= conversationTotal
    ) {
      return;
    }
    void loadConversationPage(nextConversationOffsetRef.current, false);
  }, [
    conversationTotal,
    loadConversationPage,
    loadingMoreConversations,
  ]);

  const retryConversationList = useCallback(() => {
    void loadConversationPage(0, true);
  }, [loadConversationPage]);

  const retryHistory = useCallback(() => {
    if (conversationIdRef.current) {
      void loadHistory(conversationIdRef.current);
    }
  }, [loadHistory]);

  const routeIsReady =
    routeConversationId === conversationId ||
    (conversationId === null && freshAfterMissing);
  const composerDisabled =
    loadingHistory ||
    Boolean(error) ||
    historyMissing ||
    !routeIsReady;

  return (
    <div className="mt-4 min-w-0 lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-stretch lg:gap-4">
      <ConversationSidebar
        key={userId}
        conversations={conversations}
        total={conversationTotal}
        loadedCount={loadedConversationCount}
        activeConversationId={conversationId}
        loading={loadingConversations}
        loadingMore={loadingMoreConversations}
        error={conversationListError}
        onNewChat={handleNewChat}
        onDelete={handleDeleteConversation}
        onLoadMore={handleLoadMoreConversations}
        onRetry={retryConversationList}
      />
      <div className="flex min-h-[65vh] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:h-full lg:min-h-0 lg:w-full">
        {documentNotice && (
          <div
            role={documentNotice === "none" ? "note" : "status"}
            className={`border-b px-4 py-3 text-sm ${
              documentNotice === "none"
                ? "border-indigo-100 bg-indigo-50 text-indigo-950"
                : "border-amber-200 bg-amber-50 text-amber-950"
            }`}
          >
            {documentNotice === "none" ? (
              <p>
                Upload a document first.{" "}
                <Link
                  href="/documents"
                  className="font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
                >
                  Go to documents
                </Link>
              </p>
            ) : (
              documentNotice
            )}
          </div>
        )}
        {notice && (
          <p
            role="status"
            className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
          >
            {notice}
          </p>
        )}
        {historyMissing ? (
          <div className="m-auto max-w-md px-5 py-10 text-center">
            <p className="text-sm text-slate-700">
              This conversation doesn&apos;t exist or was deleted.
            </p>
            <Link
              href="/chat"
              className="mt-4 inline-flex rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-800"
            >
              Start a new chat
            </Link>
          </div>
        ) : (
          <>
            {error && (
              <div
                role="alert"
                className="m-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
              >
                <p className="min-w-0 break-words [overflow-wrap:anywhere]">
                  {error}
                </p>
                <button
                  type="button"
                  className="rounded-lg border border-rose-300 bg-white px-3 py-2 font-semibold text-rose-900 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-800"
                  onClick={retryHistory}
                >
                  Try again
                </button>
              </div>
            )}
            <MessageList
              entries={entries}
              loadingHistory={loadingHistory}
              pending={pending}
              stillWorking={stillWorking}
              onRetry={handleRetry}
            />
            <Composer
              textareaRef={composerRef}
              disabled={composerDisabled}
              pending={pending}
              onSend={handleSend}
            />
          </>
        )}
      </div>
    </div>
  );
}
