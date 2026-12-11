import { TryAgainButton } from "@/components/layout/TryAgainButton";

export function ServerUnavailable() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl shadow-slate-200/60 sm:p-9">
        <h1 className="text-2xl font-semibold text-slate-900">
          Can&apos;t reach the server
        </h1>
        <p
          role="alert"
          className="mt-4 text-sm leading-6 text-slate-700"
        >
          AskMyDocs is temporarily unavailable. Your session is safe. Please try
          again in a moment.
        </p>
        <div className="mt-6">
          <TryAgainButton />
        </div>
      </section>
    </main>
  );
}
