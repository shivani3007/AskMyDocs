"use client";

import { DocumentRow } from "@/components/documents/DocumentRow";
import type { Document } from "@/lib/types";

type DocumentListProps = {
  documents: Document[];
  onRetry: (document: Document) => Promise<void>;
  onRequestDelete: (document: Document) => void;
  onOriginal: (document: Document, trigger: HTMLButtonElement) => void;
  onDeleteConfirmation: () => void;
  interactionVersion: number;
};

export function DocumentList({
  documents,
  onRetry,
  onRequestDelete,
  onOriginal,
  onDeleteConfirmation,
  interactionVersion
}: DocumentListProps) {
  return (
    <div className="w-full">
      <table className="block w-full border-separate border-spacing-0 lg:table lg:table-fixed">
        <caption className="sr-only">Your uploaded documents</caption>
        <colgroup>
          <col className="w-[30%]" />
          <col className="w-[9%]" />
          <col className="w-[7%]" />
          <col className="w-[8%]" />
          <col className="w-[17%]" />
          <col className="w-[12%]" />
          <col className="w-[17%]" />
        </colgroup>
        <thead className="hidden bg-slate-50 text-left lg:table-header-group">
          <tr>
            <th scope="col" className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Name
            </th>
            <th scope="col" className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Size
            </th>
            <th scope="col" className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Pages
            </th>
            <th scope="col" className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Chunks
            </th>
            <th scope="col" className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Uploaded
            </th>
            <th scope="col" className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Status
            </th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-600">
              Actions
            </th>
          </tr>
        </thead>
        <tbody className="block divide-y divide-slate-100 lg:table-row-group">
          {documents.map((document) => (
            <DocumentRow
              key={document.id}
              document={document}
              onRetry={onRetry}
              onRequestDelete={onRequestDelete}
              onOriginal={onOriginal}
              onDeleteConfirmation={onDeleteConfirmation}
              interactionVersion={interactionVersion}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
