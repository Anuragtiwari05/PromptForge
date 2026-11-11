import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Guards the design system: every text and background pair in
 * docs/DESIGN.md must meet WCAG AA in both themes. Values are read from
 * globals.css so the check cannot drift from what ships.
 */

const css = readFileSync(
  fileURLToPath(new URL("./app/globals.css", import.meta.url)),
  "utf8",
);

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`Selector not found: ${selector}`);
  const block = css.slice(start, css.indexOf("\n}", start));
  const result: Record<string, string> = {};
  for (const match of block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    result[match[1]] = match[2];
  }
  return result;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [foreground, background, minimum ratio]. 4.5 for text, 3 for UI shapes.
const PAIRS: Array<[string, string, number]> = [
  ["ink", "background", 4.5],
  ["ink", "surface", 4.5],
  ["muted", "background", 4.5],
  ["muted", "surface", 4.5],
  ["signal-ink", "signal", 4.5],
  ["housing-ink", "housing", 4.5],
  ["housing-muted", "housing", 4.5],
  ["focus", "background", 4.5],
  ["focus", "surface", 4.5],
  ["fault", "background", 4.5],
  ["fault", "surface", 4.5],
  ["led-ok", "surface", 3],
  ["led-ok", "housing", 3],
  ["signal", "housing", 3],
];

const themes: Array<[string, Record<string, string>]> = [
  [":root", tokens(":root")],
  ['[data-theme="dark"]', tokens('[data-theme="dark"]')],
];

describe.each(themes)("colour tokens, %s", (_name, theme) => {
  it.each(PAIRS)("%s on %s meets %s:1", (fg, bg, minimum) => {
    expect(theme[fg], `missing token --${fg}`).toBeDefined();
    expect(theme[bg], `missing token --${bg}`).toBeDefined();
    expect(contrast(theme[fg], theme[bg])).toBeGreaterThanOrEqual(minimum);
  });
});

describe("colour tokens", () => {
  it("keeps the signal colour identical in both themes", () => {
    expect(tokens(":root").signal).toBe("#f2c230");
    expect(tokens('[data-theme="dark"]').signal).toBe("#f2c230");
  });

  it("uses the spec values for the dark page and panel", () => {
    const dark = tokens('[data-theme="dark"]');
    expect(dark.background).toBe("#141a18");
    expect(dark.surface).toBe("#1d2522");
  });
});
