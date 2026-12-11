"use client";

import { useRouter } from "next/navigation";

export function TryAgainButton() {
  const router = useRouter();

  return (
    <button
      type="button"
      className="rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-800"
      onClick={() => router.refresh()}
    >
      Try again
    </button>
  );
}
