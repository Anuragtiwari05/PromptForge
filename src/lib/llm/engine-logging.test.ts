import { describe, expect, it } from "vitest";
import { z } from "zod";
import { generateStructured, streamText } from "@/lib/llm/engine";
import type { LlmCallRecord } from "@/lib/llm/types";
import { fakeAdapter } from "@/test/fake-adapter";

const schema = z.object({ answer: z.string() });
const options = { purpose: "clarify", ipHash: "hash" } as const;
const messages = [{ role: "user", content: "hi" }] as const;

/** A logger that takes a while, like a real database write. */
function slowLogger() {
  const written: LlmCallRecord[] = [];
  const log = async (record: LlmCallRecord) => {
    await new Promise((resolve) => setTimeout(resolve, 40));
    written.push(record);
  };
  return { written, log };
}

describe("call logging is finished before the call returns", () => {
  it("generateStructured waits for the log write (serverless can stop right after)", async () => {
    const { written, log } = slowLogger();
    const groq = fakeAdapter("groq", [{ object: { answer: "x" } }]);

    await generateStructured(schema, [...messages], options, {
      chain: [groq],
      log,
    });

    expect(written).toHaveLength(1);
  });

  it("waits for the log write of a failed call too", async () => {
    const { written, log } = slowLogger();
    const groq = fakeAdapter("groq", [{ object: { wrong: true } }]);

    const result = await generateStructured(schema, [...messages], options, {
      chain: [groq],
      log,
    });

    expect(result.ok).toBe(false);
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({
      status: "error",
      errorCode: "invalid_output",
    });
  });

  it("streamText settles its result only after the log write", async () => {
    const { written, log } = slowLogger();
    const groq = fakeAdapter("groq", [{ chunks: ["a", "b"] }]);

    const stream = streamText([...messages], options, { chain: [groq], log });
    for await (const chunk of stream.textStream) void chunk;
    await stream.result;

    expect(written).toHaveLength(1);
  });
});
