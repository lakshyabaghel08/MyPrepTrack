# Design System — Focused Study Desk (`PrePTracK`)

## Aesthetic Direction

- **World**: Archival Study Desk — high-legibility cool paper (`#f5f6f8` / `#ffffff`) in Daylight mode and quiet nocturnal navy (`#0d111a` / `#141b29`) in Dark mode, anchoring crisp 1px borders (`12–16px` radii, one elevation mechanism per surface) paired with botanical sage (`#0f9d6a` / `#8bc34a`) dedicated to Focus and Forest progress.
- **WCAG AA Compliance**: Primary buttons in Dark mode maintain `>= 4.5:1` contrast (`#ffffff` on `#3d5be6`, `5.1:1`), and explicit `::placeholder` styling (`#8996ba` on `#121a33`, `5.8:1`) replaces low-contrast defaults.

## Information Architecture (5 Hubs)

1. **Today** (`/dashboard`, `/tasks`, `/calendar`) — Single-priority study cockpit + Planner & Calendar sub-tabs.
2. **Focus** (`/timer`, `/forest`, `/hours`) — Self-contained Flip Clock / Ring room (`Focus`) with Witherwood leaves, Forest Canopy, & Study Hours.
3. **Practice** (`/test-centre`, `/topic`, `/smart`, `/mistakes`, `/q-revision`, `/runner`, `/report`) — Separate MPPSC/UPSC PYQ practice, Mistake Book, and Question SM-2 Queue.
4. **Syllabus** (`/mppsc-syllabus`, `/syllabus`, `/revision`, `/lectures`, `/tests`, `/answers`) — Exam-track aware syllabi, R1–R5, Lectures, Mocks, & Answers.
5. **Library** (`/bank`, `/analytics`, `/current-affairs`) — Question Bank Manager, Analytics, & Current Affairs.

Plus Settings & Sync (`/settings`), global `Ctrl+K` Command Palette (accessible on both desktop and mobile), and `?` Study Guide modal.

## Typography

- **Sans**: `InterVariable` (bundled `.woff2`)
- **Display**: `ManropeVariable` (bundled `.woff2`)
- **Devanagari**: `NotoDevanagariVariable` (`unicode-range: U+0900-097F`, `line-height: 1.92`, zero letter-spacing)
- **Mono / Tabular Figures**: `ui-monospace`, `font-variant-numeric: tabular-nums` strictly for timers, clocks, counts, marks, and shortcuts.

## Motion, Choreography & Gestures

- **Instant (0ms)**: Route switches, `Ctrl+K` command palette, keyboard hotkeys, theme toggles.
- **Compositor-Only Transitions**: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` (`140–220ms` for popovers, modals, toasts); `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)` (`320ms` for edge drawers/sheets). Properties restricted to `transform` and `opacity`.
- **No Uniform Staggers / Single Container Entrance**: Panes carry their contents; interactive exits animate along their entry axis and drop movement under `prefers-reduced-motion: reduce`.
- **1:1 Pointer Gestures (`src/ui/gestures.ts`)**: Direct DOM `transform` writes during `pointermove` (no React state re-renders), `touch-action: pan-y` on horizontal swipe targets and `pan-x` on bottom sheets, dismissing cleanly on distance OR velocity (`>= 0.45 px/ms`) with WAAPI release settle.

## Mobile-Native Platform Rules

- Viewport: `width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content` (pinch-to-zoom enabled).
- Global `-webkit-tap-highlight-color: transparent`, `overscroll-behavior: none` on root, `overscroll-behavior: contain` on inner scrollers.
- Dynamic viewport sizing (`100dvh` app shell / drawers, `100svh` auth), `16px` minimum inputs on coarse pointers / mobile viewports, `touch-action: manipulation` + `user-select: none` on buttons/tabs, and capability-gated `@media (hover: hover) and (pointer: fine)` for all hover states.
- Safe-area `env(safe-area-inset-*)` clearance on fixed topbars, mobile tabbars, sheets, toasts, and fullscreen Focus.
