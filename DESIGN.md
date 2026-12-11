# PHM-DataWiki Design System (`DESIGN.md`)

## 1. Design Direction & Mode

- **Aesthetic World:** **Warm Tactile Editorial** (Craft.do inspired) × **Operate Mode** (research-grade PHM dataset workbench).
- **Philosophy:** As warm, calm, and structured as a fine-press scientific monograph or tactile research notebook, while maintaining crisp precision for dense tables, facet filtering, waveform inspection, and cross-filtering analytics.
- **Themes:** Light-first (`#FCF9F7` warm paper canvas) paired with a first-class Warm Charcoal Dark Mode (`#161514` canvas, zero cyber-neon), persisted in `localStorage`.

---

## 2. Warm Paper Color Tokens & Decoupled Semantic Palette

All text-on-surface pairings maintain WCAG AA contrast ($\ge 4.5:1$ for body/labels, $\ge 3:1$ for large display text and chart bars).

### Core Surfaces, Chrome & Ink
| Token | Light Mode | Dark Mode | Usage |
| :--- | :--- | :--- | :--- |
| `--canvas` | `#FCF9F7` | `#161514` | Warm off-white / warm charcoal canvas |
| `--surface` | `#FFFFFF` | `#201E1C` | Cards, data tables, chart panels, dialogs, inspector sheet |
| `--surface-recessed` | `#F4EFEA` | `#2A2724` | Inputs, segmented tracks, table headers, KV cells |
| `--surface-hover` | `#F9F6F2` | `#262320` | Subtle warm hover tint for table rows & items |
| `--chrome` | `rgba(252, 249, 247, 0.88)` | `rgba(28, 26, 24, 0.88)` | Floating pill Topbar (`blur(18px) saturate(160%)`) |
| `--border-hairline` | `rgba(20, 19, 17, 0.085)` | `rgba(252, 249, 247, 0.09)` | 1px subtle warm structural borders (`#E8E3DC` feel) |
| `--border-strong` | `rgba(20, 19, 17, 0.16)` | `rgba(252, 249, 247, 0.18)` | Hover & focus boundary emphasis |
| `--text-primary` | `#141311` | `#F5F1EB` | Primary headings & dataset titles (`--text-display`: `#030302`) |
| `--text-secondary` | `#4A4743` | `#C8C1B8` | Summaries, body prose, table cells |
| `--text-muted` | `#78736C` | `#938C84` | Labels, metadata keys, subtle counts |
| `--cta-bg` / `--cta-fg` | `#141311` / `#FFFFFF` | `#F5F1EB` / `#141311` | Primary CTA ink buttons |
| `--accent` | `#3B63B8` | `#8AA9EC` | Selected states, active indicators, focus rings |

### Three Strictly Decoupled Semantic Color Families
1. **Domain Pastel Badges (`frontend/src/lib/facets.ts`)**
   - **发动机 (Engine):** Mist Blue `#E7EEFC` / border `#CBD9F6` / text `#233B70` / dot `#6E92DE` (Dark: `rgba(138,169,236,0.14)` / `#A8C1F5`)
   - **电池 (Battery):** Mint Green `#E5F4EA` / border `#C3E6CE` / text `#1B5730` / dot `#57B374` (Dark: `rgba(125,212,151,0.14)` / `#88DBA0`)
   - **轴承 (Bearing):** Butter Yellow `#FCF2CC` / border `#EFE09D` / text `#754D00` / dot `#DFB23B` (Dark: `rgba(245,213,110,0.14)` / `#F5D56E`)
   - **其他 / 齿轮箱:** Warm Clay Sand `#EFE7E0` / border `#DFD3C8` / text `#5C493C` / dot `#A98F7A` (Dark: `rgba(214,197,182,0.14)` / `#D6C5B6`)
2. **Analytics 24px Editorial Paper Backdrops (Neutral, Domain-Agnostic)**
   - **Hero Panel:** Neutral Warm Linen Sand `#F4EFE8` (Dark: `rgba(244, 239, 232, 0.045)`) + static `.paper-grain`
   - **Waveform Gallery Panel:** Pale Misty Sage `#EDF4EF` (Dark: `rgba(155, 216, 169, 0.055)`) + static `.paper-grain`
3. **Functional Callouts & States (Distinct from Bearing Butter Yellow)**
   - **PHM Analysis Highlights:** Soft Mist Blue `#EDF2FC` / border `#D2DEF7` / text `#1E325C`
   - **PHM Pitfalls Warning:** Warm Terracotta Amber `#FCEBD9` / border `#E6C2A3` / text `#8C3B00` (Dark: `rgba(235,146,86,0.12)` / `#F2B484`)
   - **Match Reasons (`match_reasons`):** Sage Green `#E9F3EC` / text `#245B37`
   - **Compare Diff Row Highlight (`hasDiff`):** Subtle Mist Blue `rgba(59, 99, 184, 0.06)`
   - **Destructive / Error:** Low-saturation Brick Red `#C23B2B` (Dark: `#F08074`)

---

## 3. Offline-First Editorial Typography

- **Zero External Font CDNs:** `frontend/index.html` contains zero blocking external stylesheet requests. English editorial serif `@fontsource/newsreader` (`400`, `500`) is bundled locally via Vite, paired with graceful OS Chinese serif fallbacks.
- **Serif Stack (`--font-serif`):** `"Newsreader", "Source Han Serif SC", "Noto Serif SC", "Songti SC", "STSong", "SimSun", Georgia, serif`
- **Sans Stack (`--font-sans`):** `"Inter", -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei UI", sans-serif`
- **Mono Stack (`--font-mono`):** `"JetBrains Mono", "SF Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
- **Editorial Discipline:**
  - `.font-editorial`: reserved for Brand mark title, Analytics Hero H2, Waveform Gallery H3, Inspector Dataset Title, and Dialog titles (`font-weight: 500`, `line-height: 1.2`, `letter-spacing: -0.02em`).
  - Long-form summaries & insights: `14px–15px`, `line-height: 1.65`, `65ch–72ch` max measure.
  - All numeric counts, sizes, chart axes, and table columns enforce `tabular-nums`.
  - All `lucide-react` icons use light `strokeWidth={1.65}`; zero raw Unicode emojis.

---

## 4. Layout Rhythm, Floating Pill Topbar & Surface Depth

- **Floating Pill Topbar + Anti-Bleed Mask:** Sticky `pt-3 pb-2` wrapper with a top-down `--canvas` gradient fade prevents scrolled cards from peeking through the top 12px gap. Left FacetSidebar uses `sticky top-[5.25rem] max-h-[calc(100vh-6.25rem)]` (`lg:w-[15.5rem] xl:w-[17rem]`) inside a single clean `rounded-[18px]` paper card (no card-in-card nesting).
- **Scene-Specific Containers & 125% Breakpoints:**
  - Catalog View & Topbar: `max-w-[1680px]`, card grid `md:grid-cols-2 2xl:grid-cols-3` (`2` airy columns at `1280px–1535px`, `3` columns at `>= 1536px`)
  - Analytics View: `max-w-[1560px]` with `40px–56px` vertical rhythm, `300px` tall charts (`13px–14px` axis labels)
- **Radius Discipline:**
  - `rounded-full`: primary/secondary/ghost buttons (except compact `xs` buttons), `SegmentedControl`, domain/RTF/verification badges, floating topbar & dock.
  - `rounded-[10px]–[12px]`: filter pills, inputs, selects, dropdowns, tooltips.
  - `rounded-[16px]–[18px]`: dataset cards, tables, charts, inspector, dialogs.
  - `rounded-[24px]`: Analytics Hero & Waveform Gallery backdrop panels ONLY.
- **Warm Shadows & Static Paper Grain:**
  - `--shadow-card` & `--shadow-float` use warm ink rgba (`rgba(20, 19, 17, ...)`).
  - `.paper-grain` applies a tiny static 64×64 raster monochrome PNG Data-URI (`opacity: 0.035` light / `0.018` dark) with `pointer-events: none` — zero runtime SVG `<filter>` overhead.
  - `.dark .dark-plot-img` blends light-ground Matplotlib PNGs cleanly into `#201E1C` dark surfaces (`invert(0.88) sepia(0.08) hue-rotate(180deg) contrast(1.05)`).

---

## 5. Responsive Native `rem` 125% Scaling & PHM Duotone Icon System

- **Progressive Root `font-size` Scaling (`frontend/src/index.css`):**
  - Mobile (`< 640px`): `106.25%` (`1rem = 17px`)
  - Tablet (`640px–1023px`): `112.5%` (`1rem = 18px`)
  - Desktop (`>= 1024px`): `125%` (`1rem = 20px`)
  - Zero CSS `zoom` or `transform: scale()` — guarantees zero coordinate drift for Radix Portals, Dropdowns, Tooltips, and Recharts hitboxes. All typography, spacing, and key container widths are authored in `rem` while structural borders remain crisp `1px`.
- **PHM Custom Warm-Paper Duotone Micro-Icons (`frontend/src/components/ui/phm-icons.tsx`):**
  - Unified `viewBox="0 0 20 20"`, `fill="none"`, `strokeWidth="1.6"`, subtle geometric fill (`fillOpacity="0.18"` / `0.20`) inheriting semantic color via `currentColor`.
  - Covers all 7 facets strictly aligned with `app/taxonomy.py`: **Domain** (4: battery cell, turbofan intake blades, rolling bearing raceway + balls, gear fallback), **Run-to-Failure** (4), **PHM Tasks** (12), **Physical Signals** (10, including Nyquist semicircle + Warburg tail for EIS阻抗), **Size Tiers** (5), **Verification Status** (4), and **Custodian** (warm-paper initial micro-avatar).
  - **Restraint Rule:** Placed in `FacetSidebar`, `DomainBadge`/`RtfBadge`/`VerificationBadge`, active filter pills, and Analytics gallery filters; card-bottom deduplicated tags and Inspector clickable keywords remain clean text-only.
