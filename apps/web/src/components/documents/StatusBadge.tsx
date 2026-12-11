import type { DocumentStatus } from "@/lib/types";

type StatusBadgeProps = {
  status: DocumentStatus;
};

const statusStyles: Record<DocumentStatus, string> = {
  processing: "bg-amber-100 text-amber-900",
  ready: "bg-emerald-100 text-emerald-900",
  failed: "bg-rose-100 text-rose-900",
};

const statusLabels: Record<DocumentStatus, string> = {
  processing: "Processing",
  ready: "Ready",
  failed: "Failed",
};

export function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[status]}`}
    >
      {status === "processing" && (
        <span
          aria-hidden="true"
          className="size-3 animate-spin rounded-full border-2 border-amber-800 border-t-transparent"
        />
      )}
      {statusLabels[status]}
    </span>
  );
}
