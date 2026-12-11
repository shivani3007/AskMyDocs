"use client";

import { useEffect, useRef } from "react";
import { CHAT_SCROLL_BOTTOM_THRESHOLD_PX } from "@/lib/constants";
import {
  MessageBubble,
  type DisplayChatEntry,
  type FailedChatEntry,
} from "@/components/chat/MessageBubble";

type MessageListProps = {
  entries: DisplayChatEntry[];
  loadingHistory: boolean;
  pending: boolean;
  stillWorking: boolean;
  onRetry: (entry: FailedChatEntry) => void;
};

function MessageSkeleton() {
  return (
    <div aria-busy="true" role="status" className="space-y-4 p-4">
      <span className="sr-only">Loading conversation...</span>
      <div
        aria-hidden="true"
        className="ml-auto h-16 w-3/4 max-w-md animate-pulse rounded-2xl bg-slate-200"
      />
      <div
        aria-hidden="true"
        className="h-24 w-4/5 max-w-lg animate-pulse rounded-2xl bg-slate-200"
      />
      <div
        aria-hidden="true"
        className="ml-auto h-14 w-2/3 max-w-sm animate-pulse rounded-2xl bg-slate-200"
      />
    </div>
  );
}

export function MessageList({
  entries,
  loadingHistory,
  pending,
  stillWorking,
  onRetry,
}: MessageListProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const endMarkerRef = useRef<HTMLDivElement>(null);
  const shouldFollowRef = useRef(true);

  useEffect(() => {
    if (!shouldFollowRef.current || loadingHistory) {
      return;
    }
    endMarkerRef.current?.scrollIntoView({ block: "end", behavior: "auto" });
  }, [entries, loadingHistory, pending, stillWorking]);

  function updateFollowState() {
    const container = scrollContainerRef.current;
    if (!container) {
      return;
    }
    const remaining =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    shouldFollowRef.current = remaining <= CHAT_SCROLL_BOTTOM_THRESHOLD_PX;
  }

  return (
    <div
      ref={scrollContainerRef}
      role="log"
      aria-live="polite"
      aria-label="Conversation messages"
      onScroll={updateFollowState}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5"
    >
      {loadingHistory ? (
        <MessageSkeleton />
      ) : (
        <div className="min-w-0 space-y-4">
          {entries.length === 0 && !pending && (
            <div className="mx-auto max-w-xl rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-700 sm:p-6">
              <p>
                Ask a question to find information in your uploaded documents.
              </p>
              <p className="mt-4 font-medium text-slate-800">
                You could ask:
              </p>
              <ul className="mt-2 list-inside list-disc space-y-1">
                <li>What are the key points?</li>
                <li>What dates or deadlines are mentioned?</li>
                <li>What options are compared?</li>
              </ul>
            </div>
          )}
          {entries.map((entry) => (
            <MessageBubble
              key={entry.type === "message" ? entry.message.id : entry.id}
              entry={entry}
              onRetry={onRetry}
            />
          ))}
          {pending && (
            <div className="flex justify-start">
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 shadow-sm">
                <span className="sr-only">Generating answer...</span>
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="h-2 w-2 animate-bounce rounded-full bg-indigo-600 motion-reduce:animate-none" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-indigo-600 motion-reduce:animate-none" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-indigo-600 motion-reduce:animate-none" />
                </div>
                {stillWorking && (
                  <p aria-live="polite" className="mt-2">
                    Still working... this can take a little while
                  </p>
                )}
              </div>
            </div>
          )}
          <div ref={endMarkerRef} aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
