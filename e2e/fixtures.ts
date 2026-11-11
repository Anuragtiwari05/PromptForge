import { expect, test as base, type Page } from "@playwright/test";

/**
 * A stand-in for Cloudflare's Turnstile script, so the tests need no network
 * and the invisible check resolves at once with a token.
 */
const TURNSTILE_STUB = `
window.turnstile = {
  render: function (el, options) { window.__turnstileCallback = options.callback; return "stub-widget"; },
  execute: function () { setTimeout(function () { window.__turnstileCallback && window.__turnstileCallback("stub-token"); }, 5); },
  reset: function () {},
  remove: function () {}
};
`;

export const test = base.extend({
  page: async ({ page }, provide) => {
    await page.route("**/challenges.cloudflare.com/**", (route) =>
      route.fulfill({ contentType: "text/javascript", body: TURNSTILE_STUB }),
    );
    await provide(page);
  },
});

export { expect };

/** Collect console errors and uncaught exceptions for the whole test. */
export function trackProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  return problems;
}

/**
 * Press Tab until the focused element matches `selector` (and, if given, its
 * text matches `text`). Fails if it is not reached, so a broken tab order is
 * caught instead of silently skipped.
 */
export async function tabUntil(
  page: Page,
  selector: string,
  text?: RegExp,
): Promise<void> {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    await page.keyboard.press("Tab");
    const found = await page.evaluate(
      ([sel, source]) => {
        const element = document.activeElement;
        if (!element || !element.matches(sel)) return false;
        return !source || new RegExp(source).test(element.textContent ?? "");
      },
      [selector, text?.source] as const,
    );
    if (found) return;
  }
  throw new Error(`Never reached "${selector}" with the keyboard.`);
}

export const IDEA = "Build a REST API for a library system";

export async function describe(page: Page, idea = IDEA): Promise<void> {
  await page.getByLabel("Your idea").fill(idea);
  await page.getByRole("button", { name: "Continue" }).click();
}

/** Idea, skip the questions, choose Claude, forge, and wait for the score. */
export async function forge(page: Page): Promise<void> {
  await page.goto("/");
  await describe(page, IDEA);
  await page.getByRole("button", { name: "Skip questions" }).click();
  await page.getByRole("radio", { name: /^Claude Chat assistant/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Forge prompt" }).click();
  await expect(page.getByTestId("score-value")).toHaveText("67");
}
