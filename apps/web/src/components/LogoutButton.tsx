"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, logout } from "@/lib/api";

export function LogoutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleLogout() {
    if (pending) {
      return;
    }

    setPending(true);
    setErrorMessage("");
    try {
      await logout();
      router.replace("/login");
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Please try again.",
      );
      setPending(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      {errorMessage && (
        <span role="alert" className="text-sm text-rose-700">
          {errorMessage}
        </span>
      )}
      <button
        type="button"
        onClick={handleLogout}
        disabled={pending}
        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Logging out..." : "Log out"}
      </button>
    </div>
  );
}
