import { query } from "../../db/pool";

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  created_at: Date;
}

interface PublicUserRow {
  id: string;
  email: string;
  created_at: Date;
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const result = await query<UserRow>(
    "SELECT id, email, password_hash, created_at FROM users WHERE email = $1 LIMIT 1",
    [email]
  );
  return result.rows[0] ?? null;
}

export async function findUserById(
  id: string
): Promise<{ id: string; email: string; createdAt: Date } | null> {
  const result = await query<PublicUserRow>(
    "SELECT id, email, created_at FROM users WHERE id = $1 LIMIT 1",
    [id]
  );
  const user = result.rows[0];

  if (!user) {
    return null;
  }

  return { id: user.id, email: user.email, createdAt: user.created_at };
}

export async function createUser(
  email: string,
  passwordHash: string
): Promise<{ id: string; email: string; createdAt: Date }> {
  const result = await query<UserRow>(
    "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at",
    [email, passwordHash]
  );
  const user = result.rows[0];

  if (!user) {
    throw new Error("User insert returned no row");
  }

  return { id: user.id, email: user.email, createdAt: user.created_at };
}
