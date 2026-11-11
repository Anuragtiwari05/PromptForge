import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { describe, expect, forge, test } from "./fixtures";

const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function violations(page: Page) {
  // Let step transitions and fades finish: axe would read half-faded text as low contrast.
  await page.waitForTimeout(700);
  const results = await new AxeBuilder({ page }).withTags(RULES).analyze();
  return results.violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    nodes: v.nodes.map((n) => n.target.join(" ")).slice(0, 4),
  }));
}

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.evaluate((value) => {
    document.documentElement.setAttribute("data-theme", value);
  }, theme);
}

/** Share the current prompt and return the public path, for example /p/abc... */
async function shareCurrent(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Stop sharing" }),
  ).toBeVisible();
  const href = await page
    .getByRole("link", { name: /^\/p\// })
    .getAttribute("href");
  if (!href) throw new Error("No share link was shown.");
  return href;
}

test.describe("accessibility (axe)", () => {
  for (const theme of ["dark", "light"] as const) {
    test(`the home page has no violations in the ${theme} theme`, async ({
      page,
    }) => {
      await page.goto("/");
      await expect(page.getByLabel("Your idea")).toBeVisible();
      await setTheme(page, theme);
      expect(await violations(page)).toEqual([]);
    });
  }

  test("every step of the flow and the History panel have no violations", async ({
    page,
  }) => {
    // Six axe scans and a whole flow: slower than the default 30 s when run alongside other tests.
    test.setTimeout(120_000);
    await page.goto("/");
    await describe(page);
    await expect(
      page.getByRole("button", { name: "Skip questions" }),
    ).toBeVisible();
    expect(await violations(page)).toEqual([]);

    await page.getByRole("button", { name: "Skip questions" }).click();
    await expect(page.getByRole("radio").first()).toBeVisible();
    expect(await violations(page)).toEqual([]);

    await page.getByRole("radio", { name: /^Claude Chat assistant/ }).check();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(
      page.getByRole("button", { name: "Forge prompt" }),
    ).toBeVisible();
    expect(await violations(page)).toEqual([]);

    await page.getByRole("button", { name: "Forge prompt" }).click();
    await expect(page.getByTestId("score-value")).toHaveText("67");
    expect(await violations(page)).toEqual([]);

    await setTheme(page, "light");
    expect(await violations(page)).toEqual([]);

    await page.getByRole("button", { name: /^History/ }).click();
    await expect(page.getByRole("dialog", { name: "History" })).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });

  test("a shared prompt page has no violations", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(90_000);
    await forge(page);
    const href = await shareCurrent(page);

    const guest = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
    });
    const reader = await guest.newPage();
    await reader.goto(href);
    await expect(reader.getByRole("heading", { level: 1 })).toBeVisible();
    for (const theme of ["dark", "light"] as const) {
      await setTheme(reader, theme);
      expect(await violations(reader)).toEqual([]);
    }
    await guest.close();
  });

  test("the 404 page has no violations", async ({ page }) => {
    const response = await page.goto("/p/this-link-does-not-exist-0000");
    expect(response?.status()).toBe(404);
    expect(await violations(page)).toEqual([]);
  });
});

test.describe("small screens (375px)", () => {
  test.use({ viewport: { width: 375, height: 800 } });

  const noSideScroll = (page: Page) =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );

  test("nothing scrolls sideways on any step, the panel or a shared page", async ({
    page,
    browser,
  }, testInfo) => {
    await page.goto("/");
    expect(await noSideScroll(page)).toBe(true);

    await describe(page);
    await expect(
      page.getByRole("button", { name: "Skip questions" }),
    ).toBeVisible();
    expect(await noSideScroll(page)).toBe(true);

    await page.getByRole("button", { name: "Skip questions" }).click();
    await expect(page.getByRole("radio").first()).toBeVisible();
    expect(await noSideScroll(page)).toBe(true);

    await page.getByRole("radio", { name: /^Claude Chat assistant/ }).check();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Forge prompt" }).click();
    await expect(page.getByTestId("score-value")).toHaveText("67");
    expect(await noSideScroll(page)).toBe(true);

    const href = await shareCurrent(page);
    expect(await noSideScroll(page)).toBe(true);

    await page.getByRole("button", { name: /^History/ }).click();
    await expect(page.getByRole("dialog", { name: "History" })).toBeVisible();
    expect(await noSideScroll(page)).toBe(true);
    await page.keyboard.press("Escape");

    const guest = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 375, height: 800 },
    });
    const reader = await guest.newPage();
    await reader.goto(href);
    await expect(reader.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await noSideScroll(reader)).toBe(true);
    await guest.close();
  });
});
