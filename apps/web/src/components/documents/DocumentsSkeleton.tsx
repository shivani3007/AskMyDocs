import { DOCUMENT_SKELETON_ROW_COUNT } from "@/lib/constants";

type DocumentsSkeletonProps = {
  includeUpload?: boolean;
};

export function DocumentsSkeleton({
  includeUpload = true,
}: DocumentsSkeletonProps) {
  return (
    <div aria-busy="true" role="status" className="space-y-6">
      <span className="sr-only">Loading your documents...</span>
      {includeUpload && (
        <div
          aria-hidden="true"
          className="h-28 animate-pulse rounded-xl border-2 border-dashed border-slate-200 bg-white"
        />
      )}
      <div className="space-y-3" aria-hidden="true">
        <div className="hidden h-12 animate-pulse rounded-lg bg-slate-100 lg:block" />
        {Array.from({ length: DOCUMENT_SKELETON_ROW_COUNT }, (_, index) => (
          <div
            key={index}
            className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white lg:h-16 lg:rounded-none lg:border-0 lg:border-b"
          />
        ))}
      </div>
    </div>
  );
}
