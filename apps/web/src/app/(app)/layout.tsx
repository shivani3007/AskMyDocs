import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppNavigation } from "@/components/layout/AppNavigation";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { ServerUnavailable } from "@/components/layout/ServerUnavailable";
import { UserScopeProvider } from "@/components/layout/UserScope";
import { getServerUser } from "@/lib/server-auth";

// Protected output requires a per-user, request-time /auth/me check.
export const instant = false;

async function AuthenticatedApp({ children }: { children: ReactNode }) {
  const result = await getServerUser();
  if (result.status === "unauthenticated") {
    redirect("/login?sessionExpired=1");
  }
  if (result.status === "unavailable") {
    return <ServerUnavailable />;
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white lg:h-[var(--app-header-height)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:h-full lg:flex-nowrap lg:py-0">
          <div className="flex flex-wrap items-center gap-3 lg:flex-nowrap">
            <span className="text-lg font-bold tracking-tight text-indigo-800">
              AskMyDocs
            </span>
            <AppNavigation />
          </div>
          <div className="flex items-center gap-4">
            <span className="max-w-[14rem] truncate text-sm text-slate-600">
              {result.user.email}
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <UserScopeProvider key={result.user.id} userId={result.user.id}>
          {children}
        </UserScopeProvider>
      </main>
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
