"use client";

import { Suspense, useRef } from "react";
import { DocumentsSkeleton } from "@/components/documents/DocumentsSkeleton";
import { UserScopedDocumentsManager } from "@/components/documents/UserScopedDocumentsManager";

export function DocumentsPageContent() {
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  return (
    <section className="space-y-2">
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-2xl font-semibold text-slate-900 focus:outline-2 focus:outline-offset-2 focus:outline-indigo-700"
      >
        Your documents
      </h1>
      <p className="text-sm text-slate-600">
        Upload documents and track their processing status.
      </p>
      <div className="pt-4">
        <Suspense fallback={<DocumentsSkeleton />}>
          <UserScopedDocumentsManager focusFallbackRef={headingRef} />
        </Suspense>
      </div>
    </section>
  );
}
