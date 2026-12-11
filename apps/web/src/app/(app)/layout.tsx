import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/LogoutButton";
import { getServerUser } from "@/lib/server-auth";

// Protected output requires a per-user, request-time /auth/me check.
export const instant = false;

async function AuthenticatedApp({ children }: { children: ReactNode }) {
  const user = await getServerUser();
  if (!user) {
    redirect("/login?sessionExpired=1");
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <span className="text-lg font-bold tracking-tight text-indigo-800">
            AskMyDocs
          </span>
          <div className="flex items-center gap-4">
            <span className="max-w-[14rem] truncate text-sm text-slate-600">
              {user.email}
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">{children}</main>
    </div>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <p role="status" className="p-8 text-center text-sm text-slate-600">
          Loading...
        </p>
      }
    >
      <AuthenticatedApp>{children}</AuthenticatedApp>
    </Suspense>
  );
}
