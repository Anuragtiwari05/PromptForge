import type { Page } from "@playwright/test";
import { describe, expect, IDEA, test } from "./fixtures";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

/** Idea, skip the questions, choose Claude, forge, and wait for the score. */
async function forge(page: Page) {
  await page.goto("/");
  await describe(page, IDEA);
  await page.getByRole("button", { name: "Skip questions" }).click();
  await page.getByRole("radio", { name: /^Claude Chat assistant/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Forge prompt" }).click();
  await expect(page.getByTestId("score-value")).toHaveText("67");
}

const openHistory = async (page: Page) => {
  await page.getByRole("button", { name: /^History/ }).click();
  return page.getByRole("dialog", { name: "History" });
};

test("a forged prompt shows up in History and can be reopened after a refresh", async ({
  page,
}) => {
  await page.goto("/");
  const empty = await openHistory(page);
  await expect(
    empty.getByText("Your forged prompts will show up here."),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  await forge(page);

  // It was saved with its title, tool and score.
  let panel = await openHistory(page);
  const entry = panel.getByRole("button", { name: /Claude · Score 67/ });
  await expect(entry).toBeVisible();
  await page.keyboard.press("Escape");

  // History survives a refresh. Start over, then open the entry.
  await page.reload();
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.getByLabel("Your idea")).toBeVisible();

  panel = await openHistory(page);
  await panel.getByRole("button", { name: /Claude · Score 67/ }).click();

  // The full session is back from the server: PET, prompt and score.
  await expect(
    page.getByRole("heading", { level: 2, name: "Your prompt" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Generated prompt" }),
  ).toContainText("<persona>");
  await expect(page.getByTestId("score-value")).toHaveText("67");
});

test("a prompt whose session is gone opens as a saved copy that can still be copied and downloaded", async ({
  page,
}) => {
  await forge(page);
  await page.getByRole("button", { name: "Start over" }).click();

  // The server no longer has the session.
  await page.route("**/api/sessions/*", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "not_found",
              message: "Not found.",
              retryable: false,
            },
          }),
        })
      : route.continue(),
  );

  const panel = await openHistory(page);
  await panel.getByRole("button", { name: /Claude · Score 67/ }).click();
  await expect(page.getByText("Saved copy", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Generated prompt" }),
  ).toContainText("<persona>");

  await page.getByRole("button", { name: "Copy" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    "<persona>",
  );
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download .md" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("promptforge-claude.md");
});

test("an entry can be deleted, and Clear history asks first", async ({
  page,
}) => {
  await forge(page);
  const panel = await openHistory(page);

  await panel.getByRole("button", { name: "Clear history" }).click();
  const confirm = page.getByRole("dialog", { name: "Clear all history?" });
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(
    panel.getByRole("button", { name: /Claude · Score 67/ }),
  ).toBeVisible();

  await panel
    .getByRole("button", { name: /^Delete ".*" from history$/ })
    .click();
  await expect(
    panel.getByText("Your forged prompts will show up here."),
  ).toBeVisible();
});

test("share, open the link in a fresh browser, stop sharing, and the link is gone", async ({
  page,
  browser,
}, testInfo) => {
  await forge(page);

  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Stop sharing" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Copy link" }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/\/p\/[A-Za-z0-9_-]{16,}$/);

  // The link survives a refresh, because the delete code is kept with history.
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Stop sharing" }),
  ).toBeVisible();

  // Someone with no cookies and no history can read it, and only read it.
  const guest = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
  });
  const reader = await guest.newPage();
  const response = await reader.goto(link);
  expect(response?.status()).toBe(200);
  await expect(reader.getByText("Prompt for Claude")).toBeVisible();
  await expect(reader.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(reader.getByRole("button", { name: "Copy" })).toBeVisible();
  await expect(
    reader.getByRole("link", { name: "Made with PromptForge" }),
  ).toBeVisible();
  await expect(reader.getByText("<persona>").first()).toBeVisible();
  await expect(reader.getByRole("button", { name: "Share" })).toHaveCount(0);
  await expect(reader.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
  await expect(reader.locator('meta[property="og:title"]')).toHaveAttribute(
    "content",
    /REST API/,
  );
  await expect(
    reader.locator('meta[property="og:description"]'),
  ).toHaveAttribute("content", /built with PromptForge/);

  // Stop sharing: the buttons go back and the link is a 404 straight away.
  await page.getByRole("button", { name: "Stop sharing" }).click();
  await expect(
    page.getByRole("button", { name: "Share", exact: true }),
  ).toBeVisible();
  const gone = await reader.goto(link);
  expect(gone?.status()).toBe(404);
  await guest.close();
});
