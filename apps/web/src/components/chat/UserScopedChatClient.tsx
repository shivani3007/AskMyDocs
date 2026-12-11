"use client";

import { ChatClient } from "@/components/chat/ChatClient";
import { useUserId } from "@/components/layout/UserScope";

export function UserScopedChatClient({
  initialConversationId,
}: {
  initialConversationId: string | null;
}) {
  const userId = useUserId();
  return (
    <ChatClient
      key={userId}
      initialConversationId={initialConversationId}
    />
  );
}
