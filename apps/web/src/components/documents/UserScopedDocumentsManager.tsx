"use client";

import { DocumentsManager } from "@/components/documents/DocumentsManager";
import { useUserId } from "@/components/layout/UserScope";

export function UserScopedDocumentsManager() {
  const userId = useUserId();
  return <DocumentsManager key={userId} />;
}
