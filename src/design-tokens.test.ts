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
    result[match[1]] = match[2].toLowerCase();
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

const SURFACES = ["background", "surface", "raised"];

// [foreground, background, minimum ratio]. 4.5 for text, 3 for UI shapes.
const PAIRS: Array<[string, string, number]> = [
  ...SURFACES.flatMap((bg): Array<[string, string, number]> => [
    ["ink", bg, 4.5],
    ["muted", bg, 4.5],
    ["dim", bg, 4.5],
    ["fault", bg, 4.5],
  ]),
];

// Borders (line, line-strong) are deliberately subtle and are not checked
// here: every bordered control is also identified by a visible label and a
// fill (raised) that differs from its panel. See docs/DESIGN.md.

const themes: Array<[string, Record<string, string>]> = [
  ["dark (:root)", tokens(":root")],
  ['light ([data-theme="light"])', tokens('[data-theme="light"]')],
];

describe.each(themes)("colour tokens, %s", (_name, theme) => {
  it.each(PAIRS)("%s on %s meets %s:1", (fg, bg, minimum) => {
    expect(theme[fg], `missing token --${fg}`).toBeDefined();
    expect(theme[bg], `missing token --${bg}`).toBeDefined();
    expect(contrast(theme[fg], theme[bg])).toBeGreaterThanOrEqual(minimum);
  });

  it("is pure greyscale apart from the fault red", () => {
    for (const [name, value] of Object.entries(theme)) {
      if (name === "fault") continue;
      const [r, g, b] = [1, 3, 5].map((i) =>
        parseInt(value.slice(i, i + 2), 16),
      );
      expect(r === g && g === b, `--${name} ${value} is not grey`).toBe(true);
    }
  });

  it("inverts the primary button (ink on background)", () => {
    expect(contrast(theme.ink, theme.background)).toBeGreaterThanOrEqual(15);
  });
});

describe("colour tokens", () => {
  it("uses the spec values for the page and panel in both themes", () => {
    const dark = tokens(":root");
    const light = tokens('[data-theme="light"]');
    expect([dark.background, dark.surface, dark.raised]).toEqual([
      "#000000",
      "#0a0a0a",
      "#141414",
    ]);
    expect([light.background, light.surface, light.raised]).toEqual([
      "#ffffff",
      "#fafafa",
      "#f2f2f2",
    ]);
  });

  it("does not carry any of the old colour tokens", () => {
    for (const old of ["signal", "housing", "led-ok", "focus"]) {
      expect(css).not.toMatch(new RegExp(`--${old}\\b`));
    }
  });
});
