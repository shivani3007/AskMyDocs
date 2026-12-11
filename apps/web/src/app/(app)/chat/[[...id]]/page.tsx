import { Suspense } from "react";
import type { Metadata } from "next";
import { UserScopedChatClient } from "@/components/chat/UserScopedChatClient";

export const metadata: Metadata = {
  title: "Chat | AskMyDocs",
};

type ChatPageProps = {
  params: Promise<{ id?: string[] }>;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function ChatSkeleton() {
  return (
    <div
      aria-busy="true"
      role="status"
      className="mt-5 grid min-h-[32rem] min-w-0 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[18rem_minmax(0,1fr)]"
    >
      <span className="sr-only">Loading chat...</span>
      <div
        aria-hidden="true"
        className="hidden animate-pulse rounded-xl border border-slate-200 bg-white lg:block"
      />
      <div
        aria-hidden="true"
        className="animate-pulse rounded-xl border border-slate-200 bg-white"
      />
    </div>
  );
}

async function ChatRouteContent({ params }: ChatPageProps) {
  const { id: segments } = await params;
  const initialConversationId =
    segments?.length === 1 && UUID_PATTERN.test(segments[0])
      ? segments[0]
      : null;
  const invalidPath = segments !== undefined && initialConversationId === null;

  return (
    <>
      {invalidPath && (
        <p
          role="status"
          className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          That chat link is not valid. Starting a new chat.
        </p>
      )}
      <UserScopedChatClient initialConversationId={initialConversationId} />
    </>
  );
}

export default function ChatPage({ params }: ChatPageProps) {
  return (
    <section className="space-y-2 lg:flex lg:h-[calc(100dvh-var(--app-header-height)-5rem)] lg:min-h-0 lg:flex-col lg:space-y-0">
      <h1 className="text-2xl font-semibold text-slate-900 lg:shrink-0">
        Chat with your documents
      </h1>
      <Suspense fallback={<ChatSkeleton />}>
        <ChatRouteContent params={params} />
      </Suspense>
    </section>
  );
}
