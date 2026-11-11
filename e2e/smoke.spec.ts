import { expect, test, trackProblems } from "./fixtures";
import type { Page } from "@playwright/test";

// Page background colours from docs/DESIGN.md, as the browser reports them.
const PAGE_BG = {
  dark: "rgb(0, 0, 0)", // #000000
  light: "rgb(255, 255, 255)", // #FFFFFF
};

const bodyBackground = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test("the page loads on the describe step with no console errors", async ({
  page,
}) => {
  const problems = trackProblems(page);

  await page.goto("/");

  await expect(page).toHaveTitle("PromptForge");
  await expect(
    page.getByRole("heading", { level: 1, name: "PromptForge" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Say your idea in any language. Get a prompt your AI tool understands.",
    ),
  ).toBeVisible();

  // The PET track is at rest: generation arrives in a later phase.
  const stations = page.getByRole("list", { name: "Forge progress" });
  await expect(stations.getByRole("listitem")).toHaveText([
    "Persona: waiting",
    "Environment: waiting",
    "Task: waiting",
  ]);

  await expect(
    page.getByRole("heading", { level: 2, name: "Describe your idea" }),
  ).toBeVisible();
  await expect(page.getByLabel("Your idea")).toBeEditable();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();

  // The mic is offered (this browser has speech recognition); the Forge button is not drawn yet.
  await expect(page.getByRole("button", { name: "Voice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Forge prompt" })).toHaveCount(
    0,
  );

  expect(problems).toEqual([]);
});

test("the development-only forging preview is not in the production build", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("forge-preview")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Preview forging" }),
  ).toHaveCount(0);
  await expect(page.getByTestId("light-beam")).toHaveCount(0);
});

test("the theme is dark by default, toggles both ways and survives a reload", async ({
  page,
}) => {
  const problems = trackProblems(page);
  // Dark is the default even when the system asks for light.
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");

  const html = page.locator("html");
  const toggle = page.getByRole("button", {
    name: "Switch between light and dark theme",
  });

  await expect(html).toHaveAttribute("data-theme", "dark");
  expect(await bodyBackground(page)).toBe(PAGE_BG.dark);

  await toggle.click();
  await expect(html).toHaveAttribute("data-theme", "light");
  expect(await bodyBackground(page)).toBe(PAGE_BG.light);

  // A manual choice persists across reloads.
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "light");
  expect(await bodyBackground(page)).toBe(PAGE_BG.light);

  await toggle.click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  expect(await bodyBackground(page)).toBe(PAGE_BG.dark);

  expect(problems).toEqual([]);
});

test("the first paint is already in the saved theme, with no flash", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("pf-theme", "light"));

  // Look at the document as soon as it is parsed, before React hydrates.
  await page.goto("/", { waitUntil: "commit" });
  await page.waitForFunction(() => document.readyState !== "loading");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await bodyBackground(page)).toBe(PAGE_BG.light);
});

test("the page load sequence plays once per visit", async ({ page }) => {
  const html = page.locator("html");

  await page.goto("/");
  // The sequence ends within about 1.2 s and marks itself done.
  await expect(html).toHaveAttribute("data-intro", "done", { timeout: 4000 });
  expect(await page.evaluate(() => sessionStorage.getItem("pf-intro"))).toBe(
    "1",
  );

  // A reload in the same tab does not replay it: the start states never apply.
  await page.reload();
  await expect(html).not.toHaveAttribute("data-intro", /./);
  await expect(
    page.getByRole("heading", { level: 1, name: "PromptForge" }),
  ).toBeVisible();
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("everything appears at once: no decoding, no spotlight", async ({
    page,
  }) => {
    await page.goto("/");

    // The sequence never starts, so nothing is hidden and nothing decodes.
    await expect(page.locator("html")).not.toHaveAttribute("data-intro", /./);
    const heading = page.getByRole("heading", {
      level: 1,
      name: "PromptForge",
    });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveText("PromptForge");
    expect(await heading.evaluate((el) => getComputedStyle(el).opacity)).toBe(
      "1",
    );

    // The wordmark text is its real colour at once, never transparent.
    const realText = heading.locator("span").first();
    expect(
      await realText.evaluate((el) => getComputedStyle(el).color),
    ).not.toBe("rgba(0, 0, 0, 0)");

    // The spotlight layer is switched off.
    const spot = page.locator(".dot-spot");
    expect(await spot.evaluate((el) => getComputedStyle(el).display)).toBe(
      "none",
    );
  });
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
