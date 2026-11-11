import { describe, expect, IDEA, test, trackProblems } from "./fixtures";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("happy path: idea, forge, score, apply a suggestion, re-forge, copy and download", async ({
  page,
}) => {
  const problems = trackProblems(page);
  await page.goto("/");

  // Describe, skip the questions, choose Claude.
  await describe(page, IDEA);
  await page.getByRole("button", { name: "Skip questions" }).click();
  await page.getByRole("radio", { name: /^Claude Chat assistant/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: /Here's what PromptForge understood/,
    }),
  ).toBeVisible();

  // Forge: the PET breakdown appears as three cards and the track fills.
  await page.getByRole("button", { name: "Forge prompt" }).click();
  await expect(
    page.getByRole("heading", { level: 2, name: "Your prompt" }),
  ).toBeVisible();
  const pet = page.getByRole("region", { name: "PET breakdown" });
  for (const name of ["Persona", "Environment", "Task"]) {
    await expect(pet.getByRole("heading", { level: 3, name })).toBeVisible();
  }
  await expect(
    page.getByRole("list", { name: "Forge progress" }).getByRole("listitem"),
  ).toHaveText(["Persona: done", "Environment: done", "Task: done"]);

  // The prompt is formatted for Claude, and the score arrives.
  const prompt = page.getByRole("region", { name: "Generated prompt" });
  await expect(prompt).toContainText("<persona>");
  await expect(prompt).toContainText("</output_format>");
  await expect(page.getByTestId("score-value")).toHaveText("67");
  await expect(
    page
      .getByRole("list", { name: "Score by criterion" })
      .getByRole("listitem"),
  ).toHaveCount(8);
  await expect(page.getByText("All 4 checks passed")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Apply:/ })).toHaveCount(3);

  // Hovering or focusing a bar shows its evidence.
  const bar = page.getByLabel("Goal clarity: 8 out of 10");
  await bar.focus();
  await expect(
    page.getByText(
      "The goal is stated in one sentence at the start of the task.",
    ),
  ).toBeVisible();

  // Copy: the clipboard gets the raw prompt and the button says so.
  await page.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("<persona>");
  expect(copied).toContain("</output_format>");

  // Download .md
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download .md" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("promptforge-v1-claude.md");

  // Apply a suggestion: version 2 is streamed and scored higher.
  await page
    .getByRole("button", { name: "Apply: Add edge case requirements" })
    .click();
  await expect(page.getByRole("button", { name: "v2" })).toBeVisible();
  await expect(prompt).toContainText("Additionally, cover testing");
  await expect(page.getByTestId("score-value")).toHaveText("80");

  // Re-forge for ChatGPT with no new questions: version 3, a different format.
  await page.getByLabel("Re-forge for").selectOption("chatgpt");
  await expect(page.getByRole("button", { name: "v3" })).toBeVisible();
  await expect(prompt).toContainText("## Persona");
  await expect(prompt).not.toContainText("<persona>");

  // Versions can be switched back.
  await page.getByRole("button", { name: "v1" }).click();
  await expect(prompt).toContainText("<persona>");
  await expect(page.getByTestId("score-value")).toHaveText("67");

  expect(problems).toEqual([]);
});
