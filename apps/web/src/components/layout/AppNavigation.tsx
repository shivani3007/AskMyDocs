"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function AppNavigation() {
  const pathname = usePathname();
  const documentsActive =
    pathname === "/documents" || pathname.startsWith("/documents/");
  const chatActive = pathname === "/chat" || pathname.startsWith("/chat/");

  return (
    <nav aria-label="Main navigation" className="flex items-center gap-1">
      <Link
        href="/documents"
        aria-current={documentsActive ? "page" : undefined}
        className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 aria-[current=page]:bg-indigo-50 aria-[current=page]:text-indigo-900"
      >
        Documents
      </Link>
      <Link
        href="/chat"
        aria-current={chatActive ? "page" : undefined}
        className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 aria-[current=page]:bg-indigo-50 aria-[current=page]:text-indigo-900"
      >
        Chat
      </Link>
    </nav>
  );
}
