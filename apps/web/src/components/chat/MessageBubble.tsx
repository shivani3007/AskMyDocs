import Link from "next/link";
import type { ChatMessage } from "@/lib/types";
import { Sources } from "@/components/chat/Sources";

export type FailedChatEntry = {
  type: "error";
  id: string;
  questionId: string;
  question: string;
  conversationId: string | null;
  message: string;
};

export type DisplayChatEntry =
  | { type: "message"; message: ChatMessage }
  | FailedChatEntry;

export function MessageBubble({
  entry,
  onRetry,
}: {
  entry: DisplayChatEntry;
  onRetry: (entry: FailedChatEntry) => void;
}) {
  if (entry.type === "error") {
    return (
      <div className="flex justify-start">
        <div
          role="alert"
          className="min-w-0 max-w-[min(75ch,92%)] rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-950 sm:max-w-[min(75ch,80%)]"
        >
          <p className="break-words whitespace-pre-wrap [overflow-wrap:anywhere]">
            {entry.message}
          </p>
          <button
            type="button"
            className="mt-3 rounded-lg border border-rose-300 bg-white px-3 py-2 font-semibold text-rose-900 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-800"
            aria-label="Try the same question again"
            onClick={() => onRetry(entry)}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const { message } = entry;
  const isUser = message.role === "user";
  const isNotFound = !isUser && message.answered === false;

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <article
        aria-label={isUser ? "Your message" : "Assistant response"}
        className={`min-w-0 max-w-[min(75ch,92%)] rounded-2xl px-4 py-3 text-sm leading-6 sm:max-w-[min(75ch,80%)] ${
          isUser
            ? "bg-indigo-700 text-white"
            : isNotFound
              ? "border border-slate-200 bg-slate-100 text-slate-800"
              : "border border-slate-200 bg-white text-slate-900 shadow-sm"
        }`}
      >
        {isNotFound && (
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-600">
            Not found in your documents
          </p>
        )}
        <p className="break-words whitespace-pre-wrap [overflow-wrap:anywhere]">
          {message.content}
        </p>
        {isNotFound && (
          <p className="mt-3 text-sm text-slate-700">
            Try rephrasing, or check that the right documents are uploaded and
            ready.{" "}
            <Link
              href="/documents"
              className="font-semibold text-indigo-800 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
            >
              View documents
            </Link>
          </p>
        )}
        {!isUser && message.answered === true && (
          <>
            {message.citations.length > 0 ? (
              <Sources citations={message.citations} />
            ) : (
              <p className="mt-2 text-xs text-slate-600">
                Sources for this answer are no longer available.
              </p>
            )}
          </>
        )}
      </article>
    </div>
  );
}
