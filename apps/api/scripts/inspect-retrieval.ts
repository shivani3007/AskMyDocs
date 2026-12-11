import { env } from "../src/config/env";
import { INSPECT_RETRIEVAL_PREVIEW_CHARS } from "../src/config/constants";
import { findUserByEmail } from "../src/modules/auth/auth.repository";
import { embedQuery } from "../src/rag/embed";
import { IngestionError } from "../src/rag/errors";
import { retrieveChunksWithDiagnostics } from "../src/rag/retrieve";

async function main(): Promise<void> {
  if (env.NODE_ENV === "production") {
    console.error("inspect-retrieval is disabled in production");
    process.exitCode = 1;
    return;
  }

  const [email, ...questionParts] = process.argv.slice(2);
  const question = questionParts.join(" ").trim();
  if (!email || !question) {
    console.error('Usage: npm run inspect-retrieval -- <user-email> "<question>"');
    process.exitCode = 1;
    return;
  }

  try {
    const user = await findUserByEmail(email.trim().toLowerCase());
    if (!user) {
      console.error("User not found");
      process.exitCode = 1;
      return;
    }

    const embedding = await embedQuery(question);
    const result = await retrieveChunksWithDiagnostics(
      user.id,
      question,
      embedding
    );
    for (const chunk of result.chunks) {
      const pages =
        chunk.pageStart === null
          ? "n/a"
          : chunk.pageStart === chunk.pageEnd
            ? String(chunk.pageStart)
            : `${chunk.pageStart}-${chunk.pageEnd}`;
      console.log(
        `${chunk.filename} | pages ${pages} | type ${chunk.chunkType} | vectorScore ${chunk.vectorScore ?? "n/a"} | fusedScore ${chunk.fusedScore} | ${chunk.content.slice(0, INSPECT_RETRIEVAL_PREVIEW_CHARS)}`
      );
    }
    console.log(`Best vector score: ${result.bestVectorScore ?? "n/a"}`);
    console.log(`Relevance gate passed: ${result.gatePassed}`);
  } catch (error) {
    if (error instanceof IngestionError) {
      console.error(error.message);
    } else {
      console.error("Could not inspect retrieval");
    }
    process.exitCode = 1;
  }
}

void main();
