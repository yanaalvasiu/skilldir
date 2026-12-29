# skilldir UI Instructions

Recreate the site exactly as it is. Stack: Astro (static), plain CSS in one file (`src/styles/global.css`), Inter Variable font, `@lucide/astro` icons. No UI framework, no Tailwind. Tiny inline vanilla JS only.

**Character:** quiet, type-led, minimal. A single narrow column, hairline borders, muted greys, one orange accent. Never add shadows, gradients (except the detail-page glow), or heavy color.

## 1. Design tokens

```css
:root {
  --bg:#fcfcfc; --fg:#111; --muted:#6b6b70; --line:#ececee; --chip:#f3f3f5;
  --accent:#ff5a1f; --accent-fg:#fff; --warn:#f5a524;
  --font:'Inter Variable',Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;
  --mono:ui-monospace,'SF Mono',Menlo,monospace;
}
:root[data-theme='dark'] {
  --bg:#0e0e10; --fg:#f2f2f3; --muted:#7c7c82; --line:#222226; --chip:#1a1a1d;
  --accent:#ff6a33; --accent-fg:#1a0a03;
}
```

- Reset: `* { box-sizing:border-box; margin:0 }`. Body: 15px/1.5, `--font`, antialiased, flex column, `min-height:100dvh`, `overflow-x:clip`, bottom padding `env(safe-area-inset-bottom)`.
- Links inherit color, no underline. Buttons: no background/border, inherit font and color, pointer.
- Icons: lucide only, `display:block; flex:none`. Sizes: 12–16px.
- Theme: `data-theme` on `<html>`, saved in `localStorage.theme`, default follows the system. Set in an inline script in `<head>` (no flash). Toggle button swaps Sun/Moon icons via CSS.
- Per-category color: set `--h` (oklch hue) inline on an element with class `dom`.
  - `--c: oklch(0.68 0.13 var(--h))` (dark: `oklch(0.74 0.12 var(--h))`)
  - `--t: color-mix(in srgb, var(--c) 16%, var(--bg))` (tint)

### Category hues and icons

| Skills | Hue | Icon | MCP | Hue | Icon |
|---|---|---|---|---|---|
| Design | 340 | palette | Dev | 250 | code-xml |
| Frontend | 250 | monitor | Browser | 205 | globe |
| Backend | 160 | server | Docs | 85 | book-open |
| Mobile | 295 | smartphone | Data | 160 | database |
| DevOps | 205 | cloud | Cloud | 230 | cloud |
| Data | 85 | database | Design | 340 | palette |
| Agents | 25 | bot | Productivity | 50 | zap |
| Marketing | 50 | megaphone | Search | 185 | search |
| Documents | 120 | file-text | Security | 25 | shield-check |
| Business | 100 | briefcase | | | |
| Coding | 140 | code | | | |
| Media | 5 | clapperboard | | | |
| Security | 65 | lock | | | |
| Research | 320 | flask-conical | Other | 270 | shapes |
| Automation | 185 | zap | | | |
| Other | 270 | shapes | | | |

## 2. Layout

- `.wrap`: width 100%, centered, side padding 16px. Max width: 640px base, 720px ≥768px, 760px ≥1200px.
- Page order: floating header, (desktop sidebar), content, footer. Footer sticks to the bottom (`margin-top:auto`).

## 3. Global shell (`Base` layout)

### Header (floating icon nav)
- `header.top`: `position:sticky; top:12px; margin-top:12px; z-index:10`.
- Inside `.wrap`: flex row, 4px gap, height 48px, centered.
- Left: logo link = 24×24 `logo.png` (radius 6px) + "skilldir" (weight 600, letter-spacing -0.02em), 8px gap, `margin-right:auto`.
- Right: pill `.nav` (padding 4px, gap 2px, radius 999px, 1px `--line` border, bg 80% `--chip` with blur 10px). Contains four 32px round `.icon-btn`s (16px icons, muted → fg on hover with `--bg` background):
  1. Search → `/#browse`
  2. Plug → `/mcp`
  3. GitHub mark → repo (new tab)
  4. Sun/Moon theme toggle
- Backdrop: `::before` blur layer (bg 55% transparent, blur 12px, masked with a bottom fade), visible only when scrolled >8px (`.stuck`).
- Hides on scroll down past 80px (`.hide`: translateY(-90px), opacity 0, no pointer events), returns on scroll up. Ignore scroll deltas <6px. Transition 0.25s.

### Desktop sidebar (only ≥1100px)
- Fixed, left 24px, vertically centered, width 180px, scrolls without scrollbar, 14px text.
- Headings "Browse" and "Categories": 13px, accent color, preceded by a 36px×1px line, 18px top margin.
- Links: muted, padding `3px 0 3px 46px`, with a 14px×1px `--line` tick on the left. Hover or `aria-current`: fg color and the tick grows to 28px in accent.
- Browse: Skills (`/`), MCP servers (`/mcp/`), New this week (`/new/`). Categories: every skill domain → `/category/<slug>/`.

### Footer
- Muted 12px, padding `64px 0 40px`. Inner `.wrap`: flex, 16px gap, 1px top border, 20px top padding.
- "© year skilldir" (pushed left), then GitHub (13px icon + text), New, Submit, Privacy, Terms. Links turn fg on hover.

## 4. Home (`/`) and MCP (`/mcp`)

Both pages share the same structure: hero then `Browse` component.

### Hero
- Padding `72px 0 32px` (`40px 0 24px` ≤520px). Left aligned.
- `h1`: 30px (26px mobile), weight 600, line-height 1.15, letter-spacing -0.03em. Bold sentence plus a muted `<span>` continuation.
  - Skills: **"Agent skills, ranked."** *SKILL.md files from GitHub, ranked and refreshed daily.*
  - MCP: **"MCP servers, ranked."** *Give your agent hands: browsers, repos, docs and clouds.*
- Stats row: flex wrap, gap 8px 16px, margin `20px 0 24px`, muted 13px, each item = 14px icon + text: Layers "N skills" (MCP: Plug "N servers"), Star "N categories", Flame "updated daily".
- Link row: "Browse" + arrow-down (14px), 14px text, 1px `--line` underline that darkens to fg on hover → `#browse`.

### Browse component (`<main class="wrap" id="browse">`)

**Tools row** (margin-top 32px, flex wrap, 8px gap):
1. Search box (order 1, flex 1): input with `--chip` background, no border, radius 10px, padding `10px 62px 10px 38px`, no outline. Muted placeholder "Search skills" / "Search servers". 16px search icon absolutely at left 13px. Font 16px (15px ≥768px; prevents iOS zoom). A `/` key badge sits at the right (10px): 11px, 1px border (2px bottom), radius 6px, `--bg` fill, muted. Hidden when the input is focused or has text, and on touch devices. Pressing `/` outside a form field focuses the search.
2. View toggle (order 2, stretches full height): pill group, padding 3px, radius 10px, `--chip` bg. Two 34px-wide buttons (List, LayoutGrid icons, 16px). Active: `--bg` fill, fg color, 1px `--line` ring. Choice saved in `localStorage.view`.
3. Sort select (order 3, full width row below): quiet, no background. 13px arrow-up-down icon + native `<select>` in muted 13px (14px mobile) that goes fg on hover/focus. Options: "Top", "Repo stars", "Trending · 7 days", "Newly listed", "Recently updated".

**Category tabs** (`.chips`): horizontal scroll, hidden scrollbar, gap 20px, margin `12px 0 20px`, 1px bottom `--line`. Each tab: text only, 14px muted, padding `8px 0`, 2px transparent bottom border (overlaps the line with `margin-bottom:-1px`). Active: fg text plus accent underline. First tab "Trending" (with a Last week / Last month switch, sort menu hidden), then "All", then categories (only ones that have items), ordered by total 7-day star growth (ties by rank). `?d=<Category>` preselects a tab.

**List rows** (`ul.list`, no bullets). Each `li.row.dom` (flex, baseline aligned, gap 10px, padding `10px 8px`, radius 8px, hover `--chip` background; no hover fill on touch, active fill instead):
- Category icon (15px, `--c` color)
- Name: weight 500, one line, ellipsis, max-width 60%. Its `::after` covers the whole row, so the entire row is the link (focus ring: 2px accent, inset). External links open in a new tab.
- Description: muted, one line, ellipsis, takes the remaining width.
- Flame icon (13px, accent) if the repo grows faster than 90% of the others.
- Stars: 12px mono muted, star icon + count (`1.2k` format).
- Rows are pre-sorted by the "Top" score (`src/lib/rank.ts`), at most two per repo in each page.

**Grid view** (`.list.grid`): 2 columns, 8px gap (1 column ≤520px). Each row becomes a card: 1px border, radius 12px, padding 12px, wrapping; name takes the flexible width; description drops to its own line, 13px, clamped to 2 lines.

**Mobile rows (≤520px):** padding `12px 8px`, wrap; description on its own line (13px, 2-line clamp, left padding 23px to align under the name).

**Paging:** shows 15 rows at first. Pill "View more (N more)" + arrow-down button below the list (centered, margin-top 20px, 13px, `--chip` bg, 1px border, radius 999px, press scale 0.97) adds 15 more. Hidden when nothing is left. Search or category change resets to 15. Empty state: centered muted "No skills match." (padding 32px).

**Behavior:** search needs every word to match (name, tags, repo or description), name matches first. `?q=` and `?d=` stay in the address. Sort reorders rows then resets paging.

## 5. Skill detail (`/skills/<id>`)

`main.wrap.detail.dom` with `--h` set to the skill's domain hue. Padding `32px 16px 48px`.

1. **Glow:** absolute, top of page, 360px tall, behind content, radial gradient of `--t` fading out (mask fade to transparent).
2. **Back link:** arrow-left + "All skills", muted 13px, margin-bottom 24px, → `/#browse`.
3. **Header:** flex row, 14px gap. A 44×44 rounded (12px) tile with `--t` fill, `--c` icon (20px), 1px border in 30% `--c`. Beside it: `h1` (22px, weight 600, -0.02em) and a meta row (muted 13px, gap 12px, wrap): category tag pill (`--c` text on `--t`, 12px, padding `1px 9px`, radius 999px, icon + name), star count, repo link (GitHub icon), license if present, stars gained this week, date the skill folder last changed. Compatibility and repo topics follow as muted notes.
4. **Lead:** description, 16px (15px mobile), line-height 1.55, margin `24px 0 12px`.
5. **"View on GitHub ↗"** link: 13px muted, GitHub icon + arrow-up-right (12px), new tab.
6. **Warning callout** (only if the skill bundles scripts): flex, padding `10px 12px`, radius 10px, 13px, `--warn` text on a 10% `--warn` tint with a 25% `--warn` border, triangle-alert icon. Text: "Bundles executable scripts. Read before installing."
7. **Install:** label, numbered steps ("Run a command in your project root", "Restart your agent", "Ask for it by name"): 14px, 20px round number badges (`--chip` fill, 1px border, 11px muted). Then a `.card` (1px border, radius 12px, `--chip` bg): a tab bar (padding 6px, bottom border) with pill tabs "CLI", "Claude Code" (`.claude/skills`) and "Codex, Cursor" (`.agents/skills`), with ", SKILL.md only" added when there is no full zip (active: `--bg` fill + 1px ring) and a right-aligned "Copy" button (copy icon, 12px; label flips to "Copied" for 1.2s). Below: command in 12px mono, padding 14px, `word-break:break-all`.
8. **Preview SKILL.md:** section label, then a scrollable `pre.preview` (max-height 420px, `--chip` bg, 1px border, radius 12px, padding 14px, 12px mono, wraps text, focusable). If a zip exists, a 32px round download button sits at the right of the label row.

**Section label (`.sec`):** 12px, weight 500, uppercase, 0.04em tracking, muted, margin `36px 0 12px`.

## 6. Other pages

`/category/<slug>/` and `/new/` are plain paged lists (45 rows) with a back link. A skill page shows the pinned commit under the install card, a note instead of the preview when the license does not allow copying, and ends with up to 6 related rows. `/mcp/<id>/` pages hold each server's details and config. `/mcp/category/<slug>/` lists one MCP category, linked from `/mcp`.

`/privacy` and `/terms` use the same `Base` shell and `.wrap`. Use the `.md` styles for prose: h1 18px, h2 16px, h3 15px (weight 600), paragraphs at 80% fg, lists indented 20px, inline code on `--chip` (12.5px mono, radius 5px), code blocks on `--chip` (radius 10px, padding 12px).

## 7. Motion and interaction

- All hovers: 0.15s color/background transitions. Buttons press to `scale(0.97)`.
- Header hide/show 0.25s. No other animation.
- Keyboard: `/` focuses search; focus rings are 2px accent.

## 8. Meta and assets

- Title format: `Agent skills (SKILL.md) and MCP servers, ranked · skilldir` (detail: `<name> agent skill by <owner> · skilldir`). Meta description trimmed to 160 chars.
- Open Graph and Twitter large-image tags use `/og.png` (1200×630). `theme-color #fcfcfc`. Favicon `/favicon.png`, `apple-touch-icon.png`. Viewport includes `viewport-fit=cover`.
- JSON-LD: WebSite on home; BreadcrumbList on detail pages, plus SoftwareSourceCode on skills; ItemList on category and MCP lists. Sitemap `lastmod` on skill pages.

## 9. Do not

- No extra colors beyond tokens and per-category hues.
- No shadows (except the 1px active-tab ring), no heavy borders, no rounded corners beyond 6/8/10/12px and pills.
- No frameworks, no client routing, no animation libraries.
