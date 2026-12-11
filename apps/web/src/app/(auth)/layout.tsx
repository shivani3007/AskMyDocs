import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/server-auth";

async function RedirectAuthenticatedUser({
  children,
}: {
  children: ReactNode;
}) {
  const result = await getServerUser();
  if (result.status === "authenticated") {
    redirect("/documents");
  }

  return children;
}

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12 sm:px-6">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/60 sm:p-9">
        <header className="mb-8 text-center">
          <p className="text-2xl font-bold tracking-tight text-indigo-800">
            AskMyDocs
          </p>
          <p className="mt-2 text-sm text-slate-600">
            Ask your documents. See the source.
          </p>
        </header>
        <Suspense
          fallback={
            <p role="status" className="py-8 text-center text-sm text-slate-600">
              Loading...
            </p>
          }
        >
          <RedirectAuthenticatedUser>{children}</RedirectAuthenticatedUser>
        </Suspense>
      </section>
    </main>
  );
}
