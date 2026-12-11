type AuthFormSkeletonProps = {
  mode: "login" | "signup";
};

export function AuthFormSkeleton({ mode }: AuthFormSkeletonProps) {
  const action = mode === "signup" ? "sign-up" : "login";

  return (
    <div
      role="status"
      aria-label={`Loading ${action} form`}
      className="animate-pulse"
    >
      <span className="sr-only">Loading {action} form...</span>
      <div aria-hidden="true">
        <div className="mb-7 space-y-2">
          <div className="h-8 w-2/3 rounded bg-slate-200" />
          <div className="h-4 w-full rounded bg-slate-100" />
        </div>
        <div className="space-y-5">
          <div>
            <div className="h-4 w-12 rounded bg-slate-200" />
            <div className="mt-2 h-11 rounded-lg border border-slate-200 bg-slate-50" />
          </div>
          <div>
            <div className="h-4 w-20 rounded bg-slate-200" />
            <div className="mt-2 h-11 rounded-lg border border-slate-200 bg-slate-50" />
            <div className="mt-2 h-4 w-28 rounded bg-slate-100" />
          </div>
          <div className="h-12 rounded-lg bg-indigo-200" />
        </div>
        <div className="mx-auto mt-6 h-4 w-3/4 rounded bg-slate-100" />
      </div>
    </div>
  );
}
