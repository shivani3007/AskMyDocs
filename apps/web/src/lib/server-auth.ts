import { cookies } from "next/headers";
import type { User } from "@/lib/api";

export async function getServerUser(): Promise<User | null> {
  const cookieHeader = (await cookies()).toString();
  const apiInternalUrl = (
    process.env.API_INTERNAL_URL ?? "http://localhost:4000"
  ).replace(/\/$/, "");
  const response = await fetch(`${apiInternalUrl}/auth/me`, {
    headers: { cookie: cookieHeader },
    cache: "no-store",
  });

  if (response.status !== 200) {
    return null;
  }

  const result = (await response.json()) as { user: User };
  return result.user;
}
