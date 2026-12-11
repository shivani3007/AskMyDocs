"use client";

import { useState } from "react";
import { SNIPPET_PREVIEW_CHARS } from "@/lib/constants";
import type { Citation } from "@/lib/types";

type SourceGroup = {
  documentId: string;
  filename: string;
  pageStart: number | null;
  pageEnd: number | null;
  snippet: string;
};

function getPageLabel(
  pageStart: number | null,
  pageEnd: number | null,
): string | null {
  if (pageStart === null) {
    return null;
  }
  if (pageEnd !== null && pageEnd !== pageStart) {
    return `pp. ${pageStart}-${pageEnd}`;
  }
  return `p. ${pageStart}`;
}

function groupSources(citations: Citation[]): SourceGroup[] {
  const groups = new Map<string, SourceGroup & { snippets: Set<string> }>();

  for (const citation of citations) {
    const key = JSON.stringify([
      citation.documentId,
      citation.pageStart,
      citation.pageEnd,
    ]);
    const group = groups.get(key);
    if (group) {
      if (citation.snippet) {
        group.snippets.add(citation.snippet);
      }
      continue;
    }

    groups.set(key, {
      documentId: citation.documentId,
      filename: citation.filename,
      pageStart: citation.pageStart,
      pageEnd: citation.pageEnd,
      snippet: "",
      snippets: new Set(citation.snippet ? [citation.snippet] : []),
    });
  }

  return [...groups.values()].map(({ snippets, ...group }) => ({
    ...group,
    snippet: [...snippets].join(" "),
  }));
}

function SourceItem({ source }: { source: SourceGroup }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = source.snippet.length > SNIPPET_PREVIEW_CHARS;
  const snippet =
    isLong && !expanded
      ? `${source.snippet.slice(0, SNIPPET_PREVIEW_CHARS)}...`
      : source.snippet;
  const page = getPageLabel(source.pageStart, source.pageEnd);

  return (
    <li className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
        <span
          title={source.filename}
          className="max-w-full truncate font-semibold text-slate-900 sm:max-w-[24rem]"
        >
          {source.filename}
        </span>
        {page && <span className="shrink-0 text-slate-600">{page}</span>}
      </div>
      {source.snippet && (
        <p className="mt-2 break-words whitespace-pre-wrap text-sm text-slate-700">
          {snippet}
        </p>
      )}
      {isLong && (
        <button
          type="button"
          className="mt-2 rounded text-sm font-medium text-indigo-800 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
          aria-label={`${expanded ? "Show less" : "Show more"} snippet for ${source.filename}`}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </li>
  );
}

export function Sources({ citations }: { citations: Citation[] }) {
  const sources = groupSources(citations);
  if (sources.length === 0) {
    return null;
  }

  return (
    <div className="mt-3 space-y-2">
      <div
        role="list"
        aria-label="Cited documents"
        className="flex flex-wrap gap-2"
      >
        {sources.map((source) => {
          const page = getPageLabel(source.pageStart, source.pageEnd);
          const label = page ? `${source.filename} · ${page}` : source.filename;
          return (
            <span
              role="listitem"
              key={`${source.documentId}-${source.pageStart}-${source.pageEnd}`}
              title={source.filename}
              className="max-w-full truncate rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-950"
            >
              {label}
            </span>
          );
        })}
      </div>
      <details className="text-sm">
        <summary className="w-fit cursor-pointer rounded font-medium text-indigo-800 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700">
          Sources ({sources.length})
        </summary>
        <ul className="mt-2 space-y-2">
          {sources.map((source) => (
            <SourceItem
              key={`${source.documentId}-${source.pageStart}-${source.pageEnd}`}
              source={source}
            />
          ))}
        </ul>
      </details>
    </div>
  );
}
