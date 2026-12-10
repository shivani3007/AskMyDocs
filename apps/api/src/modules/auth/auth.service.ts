import bcrypt from "bcryptjs";
import { HTTP_STATUS } from "../../config/constants";
import { AppError } from "../../utils/AppError";
import { BCRYPT_COST } from "../../config/constants";
import { signToken } from "./token";
import { createUser, findUserByEmail } from "./auth.repository";

const dummyPasswordHash = bcrypt.hash("askmydocs-login-dummy-password", BCRYPT_COST);

export async function signup(
  email: string,
  password: string
): Promise<{ id: string; email: string; createdAt: Date }> {
  if (await findUserByEmail(email)) {
    throw new AppError(HTTP_STATUS.CONFLICT, "Email already registered");
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  try {
    return await createUser(email, passwordHash);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      throw new AppError(HTTP_STATUS.CONFLICT, "Email already registered");
    }
    throw error;
  }
}

export async function login(
  email: string,
  password: string
): Promise<{
  user: { id: string; email: string; createdAt: Date };
  token: string;
}> {
  const user = await findUserByEmail(email);
  const passwordHash = user?.password_hash ?? (await dummyPasswordHash);
  const passwordMatches = await bcrypt.compare(password, passwordHash);

  if (!user || !passwordMatches) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Invalid email or password");
  }

  return {
    user: { id: user.id, email: user.email, createdAt: user.created_at },
    token: signToken(user.id),
  };
}
