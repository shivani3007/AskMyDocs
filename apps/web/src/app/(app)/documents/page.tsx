import { Suspense } from "react";
import { DocumentsSkeleton } from "@/components/documents/DocumentsSkeleton";
import { UserScopedDocumentsManager } from "@/components/documents/UserScopedDocumentsManager";

export default function DocumentsPage() {
  return (
    <section className="space-y-2">
      <h1
        id="documents-heading"
        tabIndex={-1}
        className="text-2xl font-semibold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-700"
      >
        Your documents
      </h1>
      <p className="text-sm text-slate-600">
        Upload documents and track their processing status.
      </p>
      <div className="pt-4">
        <Suspense fallback={<DocumentsSkeleton />}>
          <UserScopedDocumentsManager />
        </Suspense>
      </div>
    </section>
  );
}
