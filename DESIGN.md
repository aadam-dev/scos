# SCOS — Design System

## Visual Theme
Quiet institutional operations for Student Committees. A well-kept committee minute book: barely-warm paper ground, near-black ink, and **IOU blue** reserved for action, selection and brand moments. Precision (tabular figures, hairline rules, explicit status) carries the confidence, not ornament. Brass is a rare thread, never a theme.

- **Workspace (product register):** Restrained colour, Inter, dense but breathable, light by default with a dark theme people can choose (Light, Dark, Same as device). One framed window on a quiet canvas.
- **Public site (brand register):** Source Serif 4 display over Archivo body. IOU blue carries more surface (hero bands, CTA blocks), generous whitespace, editorial rhythm. Same tokens as the workspace so it never feels like two products.

Adapted from the Mirepa Ledger system: same structure and motion discipline, but IOU blue (hue 257) replaces Mirepa indigo, and gold appears only as a rare brass highlight.

## Color Palette (OKLCH)
Semantic tokens live in `src/app/globals.css`, which is the source of truth if a value here differs. The numeric `ink-*` / `brand-*` scales remain only on public pages.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--canvas` | `oklch(0.935 0.006 90)` | `oklch(0.13 0.01 265)` | Backdrop behind the workspace window |
| `--bg` | `oklch(0.975 0.005 90)` | `oklch(0.165 0.012 265)` | App/page ground (maps to shadcn `--background`) |
| `--surface` | `oklch(1 0 0)` | `oklch(0.205 0.013 265)` | Cards, panels, tables |
| `--surface-2` | `oklch(0.96 0.006 90)` | `oklch(0.235 0.014 265)` | Rail, toolbars, zebra rows |
| `--line` | `oklch(0.905 0.007 90)` | `oklch(0.32 0.014 265)` | Hairlines, borders |
| `--line-strong` | `oklch(0.84 0.01 265)` | `oklch(0.4 0.016 265)` | Input borders, scrollbar |
| `--ink` | `oklch(0.2 0.016 265)` | `oklch(0.95 0.006 265)` | Primary text |
| `--ink-2` | `oklch(0.42 0.022 265)` | `oklch(0.76 0.012 265)` | Secondary text (≥4.5:1 on surface) |
| `--ink-3` | `oklch(0.54 0.022 265)` | `oklch(0.64 0.012 265)` | Meta text, ≥14px only |
| `--brand` | `oklch(0.5 0.16 257)` | `oklch(0.74 0.13 255)` | Primary actions, links, selection |
| `--brand-strong` | `oklch(0.41 0.13 257)` | `oklch(0.83 0.1 252)` | Hover/pressed, chip text |
| `--brand-tint` | `oklch(0.955 0.022 250)` | `oklch(0.29 0.06 257)` | Selected rows, soft fills |
| `--brass` | `oklch(0.64 0.09 82)` | `oklch(0.74 0.08 82)` | Rare highlight: signed, verified, officer-approved |
| `--pos` | `oklch(0.5 0.1 155)` | `oklch(0.74 0.11 155)` | Approved, on track |
| `--neg` | `oklch(0.53 0.16 27)` | `oklch(0.72 0.14 27)` | Rejected, overdue, errors |
| `--warn` | `oklch(0.6 0.12 70)` | `oklch(0.78 0.12 75)` | Pending, needs revision |
| `--rail-active` | `#123B86` | `= --brand` | The open app (with `--rail-active-ink`) |
| `--btn-bg` | `#123B86` | `= --brand` | The one main action (with `--btn-ink`) |
| `--iou-navy` | `#0D1B3D` | same | Demo bar, check-in screen |

Tailwind utilities exist for each: `bg-surface`, `text-ink-2`, `border-line`, `bg-brand-tint`, `text-pos`, `text-brass`, etc.

Rules:
- Brass is a highlight, not a fill. At most one brass element per screen; never on buttons or backgrounds.
- `--gold` (a brighter yellow) survives only inside the public `.kente-divider` and legacy marketing sections.
- Colour is never the only signal. Status uses `StatusChip`: tone + icon + label.
- Dark mode covers the whole workspace. It is switched in the side bar and on Profile, kept in `localStorage` as `scos:theme`, and never applied to public pages or print.
- A tint that lies over the page (`.material`) is mixed in sRGB, not OKLCH: mixing towards transparent in OKLCH shifts the hue.

## Typography
- **Workspace UI:** Inter (`--font-workspace`, via `next/font`). Page titles 36px regular, primary figure 60px light, supporting figures 32px and 22px, body 14px.
- **Figures:** `.tabular` (tabular, lining numerals) for hours, counts, dates, IDs and any column of numbers. No monospace for figures. JetBrains Mono is reserved for codes (attendance codes, IDs).
- **Public display:** Source Serif 4 (`--font-display`, `.font-display`, `.heading-hero`): weight 500, `clamp(2.25rem, 1.4rem + 3.2vw, 4.25rem)`, letter-spacing −0.02em, `text-wrap: balance`.
- **Public body/UI:** Archivo (`--font-sans`), unchanged.
- Hours display as `12.5 h`; dates as `5 Dec 2026`; always with units.

## Layout
- **Workspace window:** one framed window (`.workspace-window`: 28px corners, `--shadow-window`) on the `--canvas` backdrop with 16px outer margin on ≥768px; edge-to-edge on mobile.
- **Left rail:** one icon per app, then the open app's own pages beside it. The open app is a filled IOU-blue circle. Everything comes from `src/lib/apps.ts`; nothing else declares a destination.
- **Phone:** a translucent top bar and a bottom tab bar. The full menu slides in from the side and can be swiped away.
- **Content:** max 1440px, 16px padding on mobile, 32px on desktop.
- **Spacing:** 4px base: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 72.
- **Radius:** 10px controls, 22px cards (`.workspace-card`), 999px chips and rail pills.
- **Public:** 12-column grid, 1200px measure, 65–72ch prose.

## Components
- **Cards:** `.workspace-card`: white surface, 22px corners, faint border, `--shadow-card`, 16px apart.
- **Buttons:** primary (`--btn-bg`: IOU `#123B86` in light, a lighter blue in dark; one per screen), secondary (surface + line), quiet (text), danger. States: hover, focus-visible, active, disabled, loading. Focus ring: 2px offset + 2px brand at 55%.
- **Status chips:** `StatusChip` (`src/components/ui/status-chip.tsx`) with tones `pos | neg | warn | brand | brass | neutral`. Always an icon and a visible label.
- **Tables:** 40px rows, sticky header, numeric columns right-aligned with `.tabular`, row hover `--surface-2`.
- **Empty states:** one sentence on what appears here and the primary action.
- **Kente divider:** `.kente-divider` stays as the public-site signature at hero tops and document headers. It never appears inside the workspace.

## Motion
Motion explains where you are; it never decorates.
- **Between pages:** the rail and top bar never move; the rail's highlight changes at once.
- **Into a page:** `PageEnter` (`src/components/layout/page-enter.tsx`) builds the page in reading order. Header first, then each section ~70ms after the previous, rising 6px as it fades in over 280ms. The step is clamped so a page is fully settled in **under 700ms** regardless of child count (budget 640ms). Use `startMs` to put a side column a beat behind the main one.
- **Within a page:** state changes take 150–220ms with `cubic-bezier(0.22, 1, 0.36, 1)` (`--ease-out`). The rail width change is 200ms. Content that stays mounted never replays its entrance.
- **Loading:** skeletons at real size, never a spinner.
- **`prefers-reduced-motion: reduce`:** `.page-enter-item` animation is removed, and every animation/transition duration and delay collapses globally, so nothing ever waits to appear.
- **Touch:** controls respond on press (scale .97 in 100ms), panels follow the finger, and things leave the way they came.
- **`prefers-reduced-transparency` and `prefers-contrast: more`:** translucent bars become solid, and lines get stronger.
- Motion is CSS-driven so server-rendered HTML is visible on first paint.

## Do / Don't
- Do lead each screen with the decision it needs (what is pending, who owns it, what is next).
- Do keep IOU blue for actions and selection; keep surfaces quiet.
- Don't use gradient hero metrics, identical stat-tile grids, or decorative brass.
- Don't convey status by colour alone.
