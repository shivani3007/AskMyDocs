import { CHARS_PER_TOKEN } from "../config/constants";

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}
