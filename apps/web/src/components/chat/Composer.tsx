"use client";

import {
  useEffect,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import {
  CHAT_TEXTAREA_MAX_HEIGHT_PX,
  QUESTION_COUNTER_THRESHOLD,
  QUESTION_MAX_LENGTH,
} from "@/lib/constants";

type ComposerProps = {
  disabled: boolean;
  pending: boolean;
  onSend: (question: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
};

export function Composer({
  disabled,
  pending,
  onSend,
  textareaRef,
}: ComposerProps) {
  const [question, setQuestion] = useState("");

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) {
      return;
    }
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(
      textarea.scrollHeight,
      CHAT_TEXTAREA_MAX_HEIGHT_PX,
    )}px`;
  }, [question, textareaRef]);

  function submitQuestion() {
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion || disabled || pending) {
      return;
    }

    onSend(trimmedQuestion);
    setQuestion("");
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitQuestion();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submitQuestion();
    }
  }

  const showCounter =
    question.length / QUESTION_MAX_LENGTH > QUESTION_COUNTER_THRESHOLD;

  return (
    <form
      onSubmit={handleSubmit}
      className="shrink-0 border-t border-slate-200 bg-white/95 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:p-4"
    >
      {showCounter && (
        <p
          aria-live="polite"
          className="mb-2 text-right text-xs text-slate-600"
        >
          {question.length} / {QUESTION_MAX_LENGTH} characters
        </p>
      )}
      <label htmlFor="chat-question" className="sr-only">
        Question
      </label>
      <div className="flex items-end gap-2">
        <textarea
          ref={textareaRef}
          id="chat-question"
          aria-label="Question"
          rows={2}
          maxLength={QUESTION_MAX_LENGTH}
          disabled={disabled}
          placeholder="Ask a question about your documents"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={handleKeyDown}
          className="min-h-12 min-w-0 flex-1 resize-none overflow-y-auto rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm leading-6 text-slate-900 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-100"
        />
        <button
          type="submit"
          disabled={disabled || pending || question.trim().length === 0}
          aria-label="Send question"
          className="shrink-0 rounded-xl bg-indigo-700 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-800 disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {pending ? "Sending..." : "Send"}
        </button>
      </div>
    </form>
  );
}
