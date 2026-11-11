import { describe, expect, IDEA, test } from "./fixtures";

const heading = (
  page: import("@playwright/test").Page,
  name: RegExp | string,
) => page.getByRole("heading", { level: 2, name });
const back = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: "Back", exact: true });

test("Back goes one step at a time, from the result to the idea, and keeps what was typed", async ({
  page,
}) => {
  await page.goto("/");
  await expect(back(page)).toHaveCount(0);

  // Idea -> questions: Back returns to the idea with the text still there.
  await describe(page, IDEA);
  await expect(page.getByText(/Step 2 of 4/)).toBeVisible();
  await back(page).click();
  await expect(heading(page, "Describe your idea")).toBeVisible();
  await expect(page.getByLabel("Your idea")).toHaveValue(IDEA);

  // Questions -> tool -> summary -> result.
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Skip questions" }).click();
  await page.getByRole("radio", { name: /^Claude Chat assistant/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    heading(page, /Here's what PromptForge understood/),
  ).toBeVisible();

  // Summary -> Back is the tool step.
  await back(page).click();
  await expect(page.getByText(/Step 3 of 4/)).toBeVisible();

  // Tool -> Back is the questions again ("Change your answers").
  await back(page).click();
  await expect(heading(page, "A few questions")).toBeVisible();

  // Questions -> Back is the idea.
  await back(page).click();
  await expect(heading(page, "Describe your idea")).toBeVisible();
  await expect(page.getByLabel("Your idea")).toHaveValue(IDEA);
});

test("Back from the result shows the summary, and Back to prompt returns to the prompt", async ({
  page,
}) => {
  await page.goto("/");
  await describe(page, IDEA);
  await page.getByRole("button", { name: "Skip questions" }).click();
  await page.getByRole("radio", { name: /^Claude Chat assistant/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Forge prompt" }).click();
  await expect(page.getByTestId("score-value")).toHaveText("67");

  await back(page).click();
  await expect(
    heading(page, /Here's what PromptForge understood/),
  ).toBeVisible();
  // A prompt exists, so this is a look back: no second Forge, no editing.
  await expect(page.getByRole("button", { name: "Forge prompt" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: "Change tool" })).toHaveCount(
    0,
  );

  await page.getByRole("button", { name: "Back to prompt" }).click();
  await expect(heading(page, "Your prompt")).toBeVisible();
  await expect(page.getByTestId("score-value")).toHaveText("67");
});

test("the browser's back button steps back too", async ({ page }) => {
  await page.goto("/");
  await describe(page, IDEA);
  await page.getByRole("button", { name: "Skip questions" }).click();
  await expect(page.getByText(/Step 3 of 4/)).toBeVisible();

  // The site stays open; the previous step is shown.
  await page.goBack();
  await expect(heading(page, "A few questions")).toBeVisible();
  await expect(page).toHaveURL(/localhost:3100\/$/);

  // And again: back to the idea, still on the same page.
  await page.goBack();
  await expect(heading(page, "Describe your idea")).toBeVisible();
  await expect(page.getByLabel("Your idea")).toHaveValue(IDEA);
});
