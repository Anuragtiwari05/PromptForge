import { describe, expect, it } from "vitest";
import { z } from "zod";
import { generateStructured } from "@/lib/llm/engine";
import {
  clarifierOutputSchema,
  clarifierSchemaFor,
  scriptMismatch,
  type ClarifierOutput,
} from "@/lib/prompts/clarifier";
import { fakeAdapter } from "@/test/fake-adapter";

function answer(texts: {
  goal: string;
  question: string;
  why: string;
  options: string[];
}): ClarifierOutput {
  return {
    detected_language: { code: "xx", name: "Test", script: "Test" },
    understood_goal: texts.goal,
    task_type: "new_app",
    status: "needs_more_info",
    missing_info: [],
    questions: [
      {
        id: "q1",
        topic: "goal",
        text: texts.question,
        why: texts.why,
        type: "single_choice",
        options: texts.options,
        allow_skip: true,
      },
    ],
    assumptions: [],
    target_question_text: "t",
    you_decide_label: "y",
  };
}

const roman = answer({
  goal: "Aap kuch cool banana chahte hain.",
  question: "Aap kya banana chahte hain?",
  why: "Isse pata chalega ki kya banana hai.",
  options: ["Website", "Mobile app", "Aap decide karein"],
});
const devanagari = answer({
  goal: "आप कुछ कूल बनाना चाहते हैं।",
  question: "आप क्या बनाना चाहते हैं?",
  why: "इससे पता चलेगा कि क्या बनाना है।",
  options: ["वेबसाइट", "मोबाइल ऐप", "आप तय करें"],
});
const tamilWithTechWords = answer({
  goal: "நீங்கள் ஒரு ரெசிபி செயலியை உருவாக்க விரும்புகிறீர்கள்.",
  question: "எந்த தளத்தில் இயங்க வேண்டும்?",
  why: "தளத்தைப் பொறுத்து கருவிகள் மாறும்.",
  options: ["iOS", "Android", "Web", "நீங்கள் முடிவு செய்யுங்கள்"],
});
const english = answer({
  goal: "You want a REST API.",
  question: "Which database?",
  why: "It decides the model.",
  options: ["PostgreSQL", "MySQL"],
});

describe("scriptMismatch", () => {
  it("catches Roman-letter input answered in Devanagari (the real 'kuch cool banao' bug)", () => {
    expect(scriptMismatch("kuch cool banao", devanagari)).toMatch(/Roman/);
  });

  it("accepts Roman-letter input answered in Roman letters", () => {
    expect(scriptMismatch("kuch cool banao", roman)).toBeNull();
    expect(scriptMismatch("Build a REST API", english)).toBeNull();
  });

  it("catches Devanagari input answered in Roman letters", () => {
    expect(scriptMismatch("मुझे एक ऐप बनाना है", roman)).toMatch(
      /Indian script/,
    );
  });

  it("accepts Devanagari input answered in Devanagari", () => {
    expect(scriptMismatch("मुझे एक ऐप बनाना है", devanagari)).toBeNull();
  });

  it("allows English technical words inside an Indian-script answer", () => {
    expect(
      scriptMismatch("எனக்கு ஒரு ரெசிபி ஆப் வேண்டும்", tamilWithTechWords),
    ).toBeNull();
  });

  it("does not judge a mixed idea that is mostly Roman", () => {
    expect(
      scriptMismatch("build a website, मुझे जल्दी चाहिए please", english),
    ).toBeNull();
  });

  it("does not judge digits and symbols only", () => {
    expect(scriptMismatch("12345", english)).toBeNull();
  });
});

describe("clarifierSchemaFor", () => {
  it("only enforces the script when asked, so mock fixtures keep working", () => {
    const off = clarifierSchemaFor("kuch cool banao", { enforceScript: false });
    const on = clarifierSchemaFor("kuch cool banao", { enforceScript: true });
    expect(off.safeParse(devanagari).success).toBe(true);
    expect(on.safeParse(devanagari).success).toBe(false);
    expect(on.safeParse(roman).success).toBe(true);
  });

  it("tells the model what to fix, so the repair retry can work", () => {
    const result = clarifierSchemaFor("kuch cool banao", {
      enforceScript: true,
    }).safeParse(devanagari);
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toMatch(/Roman/);
  });

  it("repairs a wrong-script answer with one retry, through the engine", async () => {
    const provider = fakeAdapter("groq", [
      { object: devanagari },
      { object: roman },
    ]);
    const result = await generateStructured(
      clarifierSchemaFor("kuch cool banao", { enforceScript: true }),
      [{ role: "user", content: "kuch cool banao" }],
      { purpose: "clarify" },
      { chain: [provider], log: () => undefined },
    );
    expect(result.ok).toBe(true);
    expect(provider.calls).toHaveLength(2);
    expect(provider.calls[1].messages.at(-1)?.content).toMatch(/Roman/);
  });
});

describe("provider-facing schema", () => {
  it("has no maxItems anywhere: Gemini rejects it with HTTP 400 (too many states)", () => {
    const json = JSON.stringify(
      z.toJSONSchema(clarifierOutputSchema, { io: "output" }),
    );
    expect(json).not.toContain("maxItems");
    const forInput = JSON.stringify(
      z.toJSONSchema(clarifierSchemaFor("idea", { enforceScript: true }), {
        io: "output",
      }),
    );
    expect(forInput).not.toContain("maxItems");
  });
});
