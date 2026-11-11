# PromptForge design system

Every phase follows this document. The tokens live in `src/app/globals.css`, and `src/design-tokens.test.ts` fails the build if a text and background pair stops meeting WCAG AA.

## Direction: monochrome precision

Pure black and white, sharp and confident, like a high-end developer tool. No colour at all except red for errors. All the personality comes from typography, spacing, contrast and motion. It must look professional and premium, never like a generic AI product.

## Colour

Dark is the default. The page is dark for every visitor until they choose light with the toggle.

| Token       | CSS variable    | Dark (default) | Light       | Use                         |
| ----------- | --------------- | -------------- | ----------- | --------------------------- |
| background  | `--background`  | `#000000`      | `#FFFFFF`   | Page                        |
| surface     | `--surface`     | `#0A0A0A`      | `#FAFAFA`   | Panels                      |
| raised      | `--raised`      | `#141414`      | `#F2F2F2`   | Input console, hover states |
| line        | `--line`        | `#262626`      | `#E5E5E5`   | Borders and dividers        |
| line-strong | `--line-strong` | `#404040`      | `#D4D4D4`   | Hovered and focused borders |
| ink         | `--ink`         | `#FAFAFA`      | `#0A0A0A`   | Main text                   |
| muted       | `--muted`       | `#A3A3A3`      | `#525252`   | Secondary text              |
| dim         | `--dim`         | `#808080`\*    | `#6B6B6B`\* | Hints and placeholders      |
| fault       | `--fault`       | `#EF4444`      | `#D52222`\* | Errors only                 |

\* Adjusted from the original brief to pass WCAG AA. See DECISIONS.md.

- The primary button is inverted: `ink` background with `background` text, which is white on black in dark mode and black on white in light mode.
- `fault` is for errors only and is always paired with an icon and text.
- Success is a check icon in ink, not green. Status never relies on colour alone.
- Everything else is pure greyscale. A test fails if a non-grey token appears.

### Using the tokens in code

Tailwind classes: `bg-background`, `bg-surface`, `bg-raised`, `border-line`, `border-line-strong`, `text-ink` or `text-foreground`, `text-muted-foreground` (the muted token), `text-dim`, `text-fault`.

shadcn/ui names map onto the same tokens: `primary` is ink, `card` is surface, `border` is line, `ring` is line-strong, `destructive` is fault. One trap: shadcn's `bg-muted` is the `raised` fill, while the design token called "muted" is text and is `text-muted-foreground`.

### Contrast rules

- `ink`, `muted`, `dim` and `fault` meet 4.5:1 on `background`, `surface` and `raised` in both themes.
- Borders (`line`, `line-strong`) are deliberately subtle. Every bordered control is also identified by a visible label and a `raised` fill that differs from its panel, so the border is never the only cue.
- The decorative dot grid is not text and is not held to a ratio.

## Theme

Dark by default. The visitor can switch with the toggle and the choice is saved (`localStorage`, key `pf-theme`). An inline script in `<head>` sets `data-theme` on `<html>` before first paint, so there is no flash. Without scripts the page stays dark.

Do not use `dark:` for colour. Tokens already switch with the theme. If a `dark:` variant is ever needed it matches `[data-theme="dark"]`.

## Type

| Role                          | Font       | Notes                                                                     |
| ----------------------------- | ---------- | ------------------------------------------------------------------------- |
| Everything in the interface   | Geist Sans | Loaded with `next/font/google`, as the Next.js docs describe.             |
| Input console, generated text | Geist Mono | Only in the idea console, the output console and other code-like content. |

Scale, defined in `globals.css`:

| Class           | Size                               | Use                                              |
| --------------- | ---------------------------------- | ------------------------------------------------ |
| `text-display`  | 3.25rem to 7rem, tracking -5.5%    | The wordmark. Semibold, tight, line height 0.92. |
| `text-headline` | 1.125rem to 1.5rem, tracking -1.5% | The one-line description.                        |
| `text-base`     | 1rem                               | Body                                             |
| `text-sm`       | 0.875rem                           | Labels and hints                                 |

Strong contrast between the huge wordmark and small body text is intentional. Sentence case everywhere. No all-caps labels.

Geist Mono has no Indian-script glyphs, so Hindi, Tamil and other text typed into the console falls back to the system font for those characters.

## Layout

Left aligned, a single column with a maximum width of 1100px, 16px side gutters on phones and 24px from the `sm` breakpoint, generous whitespace. The forge panel is the hero: the big wordmark, one plain line, then the panel.

```
                                         [theme]
PromptForge
Say your idea in any language. Get a prompt your AI tool understands.

+--------------------------------------------------+
| (o)--------------(o)--------------(o)            |
| Persona       Environment          Task          |
|                                                  |
| Your idea                                        |
| +----------------------------------------------+ |
| | console input (Geist Mono)                   | |
| +----------------------------------------------+ |
| [mic]                          [Forge prompt]    |
+--------------------------------------------------+
```

On mobile everything stacks and the PET track stays horizontal. The language selector is not drawn: it needs the list of voice languages the browser supports, which arrives with voice input. The mic button is present but disabled until then.

## Surfaces

| Element                  | Radius | Tailwind       |
| ------------------------ | ------ | -------------- |
| Panels                   | 8px    | `rounded-lg`   |
| Buttons, console, inputs | 6px    | `rounded-md`   |
| Smaller inner elements   | 4px    | `rounded-sm`   |
| Chips and nodes          | full   | `rounded-full` |

Inner elements always use a smaller radius than their container. 1px borders, no shadows, no blur, no gradients except the radial masks that draw the dot grid.

## Signature elements

1. **Decoding wordmark.** On first load of a visit, "PromptForge" decodes from random characters into the real letters, left to right, in about 800 ms. The real text is always in the DOM for screen readers; the scrambled text is a visual overlay. It plays once per visit (remembered in `sessionStorage`, key `pf-intro`).
2. **Dot grid spotlight.** A fine dot grid in the `line` colour. A spotlight follows the mouse and brightens nearby dots. It is hidden on touch devices and with reduced motion, and no listeners are attached in those cases.
3. **PET track.** Persona, Environment and Task as three nodes joined by a thin line. Idle nodes are outlined circles. While forging, a fill travels along the line and each node fills solid with a check mark as it completes.
4. **Light beam border.** While forging, a thin white streak travels around the border of the output console (an animated SVG stroke). It stops when forging finishes.

## Motion

The `motion` package, with shared tokens and presets in `src/lib/motion.ts`. Every animation needs a purpose. Durations mostly sit between 150 and 400 ms with smooth spring or expo-out easing.

| Moment       | What moves                                                                                                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page load    | One sequence under 1.2 s: wordmark decodes, description reveals upward from behind a mask, the forge panel rises and fades in, the PET track draws left to right. `INTRO_TIMELINE` holds the timings. |
| Typing       | Solid block caret in ink (`caret-shape: block` where supported, so it degrades to a normal ink caret). The console border brightens to `line-strong` on hover and focus.                              |
| Buttons      | Press scales to 0.97. Outline buttons fill with an inverted colour that sweeps in from the left on hover.                                                                                             |
| Step changes | Content slides horizontally with a short crossfade and focus moves to the new step heading (`stepSlide`).                                                                                             |
| Forging      | The PET track fills node by node, the light beam runs around the console, the prompt streams in with a block cursor at the end.                                                                       |

Presets ready for later phases: `scoreRing` and `countUp` (score counting up with a ring drawing), `PRESS.chip` (question chips pressing like keys), `meterBarHeights` (a mic level meter of thin vertical bars).

Reduced motion: the wordmark appears without decoding, the intro start states never apply, the spotlight and beam are off, `createTransition` and `createSpring` return zero duration, and a global CSS rule removes transitions and animations. Everything becomes an instant state change.

Never use: colour gradients, gradient text, glassmorphism or blur, floating blobs, sparkle icons, or fade-in on every section while scrolling.

### Previewing the forging animation

In `pnpm dev` only, a "Development only" strip under the console has a "Preview forging" button that plays the PET track fill, the light beam and a streamed line of text. It is guarded by `NODE_ENV !== "production"`, and a Playwright test confirms it is absent from the production build.

## Copy

Plain words and active verbs, in sentence case. The primary button says "Forge prompt". Never use words like "unleash", "magic" or "AI-powered". Error messages say what went wrong and how to fix it.

## The describe and clarify flow

Four steps inside the forge panel, each with a focusable heading (`h2`) so focus can follow the step: **Describe your idea**, **A few questions**, the tool question (its heading is the question in the visitor's own language) and **Here's what PromptForge understood**. The PET track stays at rest until generation arrives.

| Element           | Behaviour                                                                                                                                                                                                                                                                                                            |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Console           | Geist Mono textarea, live `n / 4000` counter, example chips that fill it, a collapsed context panel with hint chips. No mic until Phase 5.                                                                                                                                                                           |
| Thinking          | "Reading your idea" (or "Reading your answers") and a thin line sweeping across the top of the console (`ConsoleSweep`). No spinner. Reduced motion: a still line.                                                                                                                                                   |
| Question cards    | Cards reveal one after another, 60 ms apart. Each has the question, a one-line why and the answers. A round progress line sits under the heading ("Round 1 of 2").                                                                                                                                                   |
| Option chips      | Real radio buttons and checkboxes under the styling, so Tab, Space and arrow keys work. They press down (scale 0.94, `PRESS.chip`). A multi-choice chip shows a check mark when on. "You decide" is always the last chip. Free text questions get a small textarea and say leaving it blank lets PromptForge decide. |
| Tool cards        | Six radio cards in a grid (one column on phones), each with the tool name and a one-line description. The selected card has an ink border and a filled check.                                                                                                                                                        |
| Step change       | The old step slides out and the new one slides in (`stepSlide`, 32 px, 250 ms) with a crossfade. Back steps slide the other way. Focus moves to the new heading. Reduced motion: no travel.                                                                                                                          |
| Errors            | A bordered notice with an icon, the message and, when retrying can help, a "Try again" button. A daily limit has no retry button. Typed input and chosen options are never cleared.                                                                                                                                  |
| Non-coding notice | A calm neutral note: "PromptForge works best for coding tasks. You can still continue."                                                                                                                                                                                                                              |

Language handling in the UI: question text, answers, the understood goal and assumptions carry `lang` set to the detected language, so the browser picks the right glyphs and screen readers the right voice. Interface text stays English.

### Indian-script fonts

Geist has no Indian-script glyphs. Eight Noto Sans families (Devanagari, Tamil, Telugu, Bengali, Gujarati, Kannada, Malayalam, Gurmukhi) follow Geist in `--font-sans` and `--font-mono`. They load through `next/font/google` with `preload: false`, split by Unicode range, so a browser downloads a script's file only when text in that script is on screen. The example chips show Hindi and Tamil, so those two (about 166 KB together) load on the first screen; the other six do not download unless a visitor uses that script. `next/font` also registers a local-only "Fallback" alias for each family, which downloads nothing.
