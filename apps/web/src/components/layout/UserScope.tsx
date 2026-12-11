"use client";

import {
  createContext,
  useContext,
  useEffect,
  type ReactNode,
} from "react";

const UserIdContext = createContext<string | null>(null);

export function UserScopeProvider({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        window.location.reload();
      }
    };

    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

  return (
    <UserIdContext.Provider value={userId}>{children}</UserIdContext.Provider>
  );
}

export function useUserId(): string {
  const userId = useContext(UserIdContext);
  if (!userId) {
    throw new Error("User scope is not available");
  }
  return userId;
}
