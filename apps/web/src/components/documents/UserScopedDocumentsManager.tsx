"use client";

import type { RefObject } from "react";
import { DocumentsManager } from "@/components/documents/DocumentsManager";
import { useUserId } from "@/components/layout/UserScope";

export function UserScopedDocumentsManager({
  focusFallbackRef,
}: {
  focusFallbackRef: RefObject<HTMLHeadingElement | null>;
}) {
  const userId = useUserId();
  return (
    <DocumentsManager
      key={userId}
      focusFallbackRef={focusFallbackRef}
    />
  );
}
