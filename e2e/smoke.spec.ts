import { expect, test, type Page } from "@playwright/test";

// Colours from docs/DESIGN.md, as the browser reports them.
const PAGE_BG = {
  light: "rgb(228, 230, 227)", // #E4E6E3
  dark: "rgb(20, 26, 24)", // #141A18
};

function trackProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  return problems;
}

const bodyBackground = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test("the page loads with the idle forge shell and no console errors", async ({
  page,
}) => {
  const problems = trackProblems(page);

  await page.goto("/");

  await expect(page).toHaveTitle("PromptForge");
  await expect(page.getByText("PromptForge", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // Three-step rail, Describe is the current step.
  const steps = page
    .getByRole("navigation", { name: "Progress" })
    .locator("li");
  await expect(steps).toHaveText(["Describe", "Clarify", "Prompt"]);
  await expect(steps.first()).toHaveAttribute("aria-current", "step");

  await expect(page.getByLabel("Your idea")).toBeEditable();
  await expect(
    page.getByRole("button", { name: "Forge prompt" }),
  ).toBeDisabled();

  expect(problems).toEqual([]);
});

test("the theme toggle switches both ways and the choice survives a reload", async ({
  page,
}) => {
  const problems = trackProblems(page);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");

  const html = page.locator("html");
  const toggle = page.getByRole("button", {
    name: "Switch between light and dark theme",
  });

  await expect(html).toHaveAttribute("data-theme", "light");
  expect(await bodyBackground(page)).toBe(PAGE_BG.light);

  await toggle.click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  expect(await bodyBackground(page)).toBe(PAGE_BG.dark);

  // A manual choice persists across reloads, even though the system says light.
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  expect(await bodyBackground(page)).toBe(PAGE_BG.dark);

  await toggle.click();
  await expect(html).toHaveAttribute("data-theme", "light");
  expect(await bodyBackground(page)).toBe(PAGE_BG.light);

  expect(problems).toEqual([]);
});

test("the theme follows the system setting by default, with no flash", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });

  // Check the very first frame after parsing, before React has hydrated.
  await page.goto("/", { waitUntil: "commit" });
  await page.waitForFunction(() => document.readyState !== "loading");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await bodyBackground(page)).toBe(PAGE_BG.dark);

  // And it keeps following the system until the visitor chooses.
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("GET /api/health reports status and service flags without secrets", async ({
  request,
}) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);

  const body = await response.json();
  expect(body.status).toBe("ok");
  expect(new Date(body.time).toString()).not.toBe("Invalid Date");
  expect(Object.keys(body.services).sort()).toEqual([
    "database",
    "gemini",
    "groq",
    "turnstile",
  ]);
  for (const flag of Object.values(body.services)) {
    expect(typeof flag).toBe("boolean");
  }
});
