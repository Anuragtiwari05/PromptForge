# PromptForge design system

Every phase follows this document. The tokens live in `src/app/globals.css`, and `src/design-tokens.test.ts` fails the build if a pair stops meeting WCAG AA.

## Direction: the factory floor

PromptForge is a machine that takes a rough idea and machines it into a precise prompt. The visual language comes from industrial robotics: brushed aluminium panels, machine-green housings, robot-arm yellow for anything that moves or takes action, and small LED status lights. It should feel professional, calm and engineered, not sci-fi and not like a typical AI product.

## Colour

Light and dark values. Light uses three shades adjusted for contrast, marked with an asterisk (see DECISIONS.md).

| Token                   | CSS variable   | Light       | Dark      | Use                                                                |
| ----------------------- | -------------- | ----------- | --------- | ------------------------------------------------------------------ |
| background (aluminium)  | `--background` | `#E4E6E3`   | `#141A18` | Page background                                                    |
| surface (panel)         | `--surface`    | `#F3F4F2`   | `#1D2522` | Panels and cards                                                   |
| housing (machine green) | `--housing`    | `#2F3D38`   | `#2A3632` | Output console, rail track                                         |
| ink                     | `--ink`        | `#1B2220`   | `#E5E8E3` | Main text                                                          |
| muted                   | `--muted`      | `#5B6662`   | `#9AA5A0` | Secondary text                                                     |
| line                    | `--line`       | `#C9CEC9`   | `#33403B` | Borders and dividers                                               |
| signal (robot yellow)   | `--signal`     | `#F2C230`   | `#F2C230` | Primary actions, active states. Text on it is always ink `#1B2220` |
| led-ok                  | `--led-ok`     | `#3D9D67`\* | `#56C285` | Success, step done                                                 |
| fault                   | `--fault`      | `#BC352B`\* | `#EE6A5F` | Errors                                                             |
| focus                   | `--focus`      | `#2362CB`\* | `#6C9BF0` | Focus rings and links                                              |

Two helper tokens cover text on the green housing: `--housing-ink` `#E8ECE6` for primary text and `--housing-muted` (`#B4BDB8` light, `#AEB8B3` dark) for secondary text. `--signal-ink` is `#1B2220` in both themes.

### Using the tokens in code

Tailwind classes: `bg-background`, `bg-surface`, `bg-housing`, `text-ink`, `text-muted-foreground` (the muted token), `border-line`, `bg-signal`, `text-signal-ink`, `text-led-ok`, `text-fault`, `ring-focus`.

shadcn/ui names are mapped onto the same tokens so its components pick up the theme: `primary` is signal, `card` is surface, `border` is line, `ring` is focus, `destructive` is fault. One trap: shadcn's `bg-muted` is a subtle fill (`--muted-fill`), while the design token called "muted" is text and is `text-muted-foreground`.

### Contrast rules

- Body and secondary text meet 4.5:1 on both the page and panel colours in both themes.
- Yellow is never used as the only indicator on a light panel (1.5:1). Pair it with ink text, a border, or put it on the housing, where it reaches 6.8:1.
- State is never colour alone. LEDs always have an accessible name, and step labels carry the same information as text.

## Theme

The page follows the system setting by default and the visitor can override it with the toggle. An inline script in `<head>` sets `data-theme` on `<html>` before first paint from the saved choice (`localStorage`, key `pf-theme`) or from `prefers-color-scheme`, so there is no flash. A CSS `prefers-color-scheme` block is the fallback when scripts are off.

Do not use `dark:` for colour. Tokens already switch with the theme. If a `dark:` variant is ever needed it matches `[data-theme="dark"]`.

## Type

| Role                 | Font                           | Notes                                                                             |
| -------------------- | ------------------------------ | --------------------------------------------------------------------------------- |
| Display and headings | Archivo (variable, width axis) | Utility `font-plate`: width 118%, weight 650. Used for the wordmark and headings. |
| Body and interface   | IBM Plex Sans (400, 500, 600)  | Default font.                                                                     |
| Generated prompt     | IBM Plex Mono (400, 500)       | Only inside the output console. Utility `font-mono`.                              |

Sentence case everywhere. No all-caps labels and no small monospace labels.

## Layout

Left aligned, a single column with a maximum width of 1100px, 16px side gutters on phones and 24px from the `sm` breakpoint. The forge panel is the hero: the first thing a visitor sees is the input box with one plain line explaining what it does. No marketing headline and no stats.

```
+--------------------------------------------------+
| PromptForge                        [theme]       |
+--------------------------------------------------+
| One line: what this does                         |
| +----------------------------------------------+ |
| | Describe  ====  Clarify  ====  Prompt        | |
| | +------------------------------------------+ | |
| | | idea input              [mic] [language] | | |
| | +------------------------------------------+ | |
| |                          [Forge prompt]      | |
| +----------------------------------------------+ |
| Quality report strip (added in Phase 7)          |
+--------------------------------------------------+
```

The mic and language selector arrive with voice input. They are not drawn before they work.

## Surfaces

| Element                       | Radius | Tailwind       |
| ----------------------------- | ------ | -------------- |
| Panels                        | 10px   | `rounded-lg`   |
| Buttons                       | 8px    | `rounded-md`   |
| Inner elements (inputs, rail) | 6px    | `rounded-sm`   |
| Chips                         | full   | `rounded-full` |

Inner elements always use a smaller radius than their container. Avoid generic soft drop shadows. Use the `machined` utility for panels: a 1px border plus an inset highlight on the top edge and an inset shade on the bottom edge, so the panel reads as a machined edge. Controls press down 1px and swap the highlight for an inset shadow.

## Motion

- One signature moment: while a prompt is generated, the three PET stations (Persona, Environment, Task) activate one after another along the rail like an assembly line. Each station's LED goes from idle to working to done, and the prompt streams into the output console.
- Motion that answers an action: the rail slides between steps, question chips press down like physical buttons, and the mic shows a live level meter made of LED bars.
- Durations stay between 150 and 300 ms. Tokens are in `src/lib/motion.ts` (`DURATION`, `EASE`) and as CSS variables (`--motion-fast`, `--motion-base`, `--motion-slow`, `ease-mechanical`).
- Never use: scroll-triggered fade-ins on every section, floating blobs, gradient text, glassmorphism, sparkle icons or purple gradients.
- Reduced motion: `MotionProvider` applies `reducedMotion="user"`, `useTransition()` returns zero duration, and a global CSS rule removes CSS transitions and animations. Movement becomes instant state changes.

## LED states

`<Led state="idle | working | done | fault" />`

| State   | Look                             |
| ------- | -------------------------------- |
| idle    | Outline only                     |
| working | Filled signal yellow with a halo |
| done    | Filled led-ok green              |
| fault   | Filled fault red                 |

## Copy

Plain words and active verbs, in sentence case. The primary button says "Forge prompt". Never use words like "unleash", "magic" or "AI-powered". Error messages say what went wrong and how to fix it.
