import { expect, test } from "./fixtures";

test("the mic is hidden where speech recognition is unavailable, with a tip", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: undefined });
    Object.defineProperty(window, "webkitSpeechRecognition", {
      value: undefined,
    });
  });
  await page.goto("/");

  await expect(page.getByLabel("Your idea")).toBeVisible();
  await expect(page.getByRole("button", { name: "Voice" })).toHaveCount(0);
  await expect(page.getByLabel("Voice language")).toHaveCount(0);

  const tip = page.getByLabel("Voice input needs Chrome, Edge or Safari");
  await expect(tip).toBeAttached();
  await tip.focus();
  await expect(
    page.getByRole("tooltip", {
      name: "Voice input needs Chrome, Edge or Safari",
    }),
  ).toBeVisible();
});

test.describe("with a stand-in speech recognizer", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      class FakeRecognition {
        lang = "";
        continuous = false;
        interimResults = false;
        onstart: (() => void) | null = null;
        onresult: ((event: unknown) => void) | null = null;
        onerror: ((event: { error: string }) => void) | null = null;
        onend: (() => void) | null = null;
        constructor() {
          const w = window as unknown as { __recognizers: FakeRecognition[] };
          (w.__recognizers ??= []).push(this);
        }
        start() {
          setTimeout(() => this.onstart?.(), 0);
        }
        stop() {
          setTimeout(() => this.onend?.(), 0);
        }
        abort() {
          setTimeout(() => this.onend?.(), 0);
        }
        say(text: string, isFinal: boolean) {
          const result = Object.assign([{ transcript: text }], { isFinal });
          this.onresult?.({ resultIndex: 0, results: [result] });
        }
      }
      Object.defineProperty(window, "SpeechRecognition", {
        value: FakeRecognition,
      });
    });
  });

  const say = (
    page: import("@playwright/test").Page,
    text: string,
    final: boolean,
  ) =>
    page.evaluate(
      ([spoken, isFinal]) => {
        const list = (
          window as unknown as {
            __recognizers: { say: (t: string, f: boolean) => void }[];
          }
        ).__recognizers;
        list[list.length - 1]?.say(spoken as string, isFinal as boolean);
      },
      [text, final] as const,
    );

  test("speech is inserted where the cursor is, in its own script, and stop ends the recording", async ({
    page,
  }) => {
    await page.goto("/");
    const idea = page.getByLabel("Your idea");
    await idea.fill("एक ऐप बनाना है");
    // Put the cursor after the first word.
    await idea.evaluate((el: HTMLTextAreaElement) => {
      el.focus();
      el.setSelectionRange(2, 2);
    });

    await page.getByLabel("Voice language").selectOption("hi-IN");
    const mic = page.getByRole("button", { name: "Voice" });
    await expect(mic).toHaveAttribute("aria-pressed", "false");
    await mic.click();
    await expect(mic).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("Recording", { exact: true })).toBeVisible();

    // What is still being guessed shows lighter, below the box.
    await say(page, "कैलकुलेटर", false);
    await expect(page.getByTestId("voice-interim")).toHaveText("कैलकुलेटर");
    await expect(idea).toHaveValue("एक ऐप बनाना है");

    // Final text goes in at the cursor.
    await say(page, "कैलकुलेटर", true);
    await expect(idea).toHaveValue("एक कैलकुलेटर ऐप बनाना है");

    await page.getByRole("button", { name: "Stop recording" }).click();
    await expect(mic).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByText("Recording", { exact: true })).toHaveCount(0);

    // The language is remembered.
    await page.reload();
    await expect(page.getByLabel("Voice language")).toHaveValue("hi-IN");
  });

  test("a blocked microphone is explained in plain words", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Voice" }).click();
    await page.evaluate(() => {
      const list = (
        window as unknown as {
          __recognizers: { onerror: (e: { error: string }) => void }[];
        }
      ).__recognizers;
      list[list.length - 1]?.onerror({ error: "not-allowed" });
    });
    await expect(
      page
        .getByRole("region", { name: "Forge" })
        .getByRole("alert")
        .filter({ hasText: "Microphone access is blocked" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Voice" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});
