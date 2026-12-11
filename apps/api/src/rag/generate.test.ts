import assert from "node:assert/strict";
import test from "node:test";
import { createTextGenerator } from "./generate";

test("text generator sends prompts to the configured Gemini model", async () => {
  let receivedPrompt = "";
  const generateText = createTextGenerator({
    apiKey: "test-gemini-api-key",
    clientFactory: () => ({
      models: {
        generateContent: async ({ contents }) => {
          receivedPrompt = contents;
          return { text: "Gemini response" };
        },
      },
    }),
  });

  assert.equal(await generateText("test prompt"), "Gemini response");
  assert.equal(receivedPrompt, "test prompt");
});
