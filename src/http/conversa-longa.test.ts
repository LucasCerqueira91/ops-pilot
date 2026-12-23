import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("conversa-longa prints prompt token source for each turn", async () => {
  const script = await readFile(
    new URL("../../scripts/conversa-longa.sh", import.meta.url),
    "utf8",
  );

  assert.match(script, /promptTokens=/);
  assert.match(script, /promptTokenUsage\.source/);
  assert.match(script, /prompt_tokens_source=/);
  assert.match(script, /source=%s/);
});
