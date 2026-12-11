"use client";

type AppErrorProps = {
  error: unknown;
  reset: () => void;
  retry: () => void;
};

export default function AppError({ reset }: AppErrorProps) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl shadow-slate-200/60 sm:p-9">
        <h1 className="text-2xl font-semibold text-slate-900">
          Something went wrong
        </h1>
        <p role="alert" className="mt-4 text-sm leading-6 text-slate-700">
          We couldn&apos;t load this page. Please try again.
        </p>
        <button
          type="button"
          className="mt-6 rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-800"
          onClick={reset}
        >
          Try again
        </button>
      </section>
    </main>
  );
}
