# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Single-user personal preparation workspace for a bilingual (English + Devanagari Hindi) Indian civil-services aspirant concurrently preparing for **UPSC CSE (with Geography Optional)** and **MPPSC State Service (Prelims & Mains)** on desktop (`1280px+`) and mobile (`390px` PWA).

## Product Purpose

PrePTracK (**MyPrepTrack**) unifies study planning, hierarchical syllabi (UPSC CSE 2027 & MPPSC 2026), previous-year question practice with separate exam banks, distinct spaced-repetition engines, and distraction-free timed focus sessions into one local-first, offline-capable web application with optional Supabase cloud sync.

## Positioning

Combines three previously separate tools without data loss or stitched seams:
- **MyMPPSC**: 1,300+ indexed PYQs (2012–2024), confidence-tagged Test Runner, Mistake Book, 6-level SM-2 question revision, and MPPSC 2026 syllabus hub.
- **PREPTRACK**: UPSC CSE 2027 5-level syllabus hierarchy, R1–R5 syllabus spaced repetition, Geography optional lecture series tracking, daily planner, mock logs, and answer writing.
- **Witherwood (Focus + Living Forest)**: Deep-focus timer with Flip Clock / Progress Ring, looping multi-track ambient soundscapes cached offline, and Witherwood's calm leaf atmosphere + living-tree growth *without* any wither/dead-tree penalty.

## Operating Context

- **4:00 AM Study-Day Boundary**: Study hours, streaks, and planner defaults roll over at `04:00` local time rather than midnight so late-night study counts toward that evening's session.
- **Exam Track Switcher**: `Combined` | `MPPSC` | `UPSC` dynamically shapes active syllabi, practice banks (`mppsc` vs `upsc` kept strictly separated), and Dashboard priorities without losing stored records.
- **Dual Focus Environments**: Long daytime paper/PYQ desk sessions and late-night Focus timer sessions (where Focus room atmospheres remain local to Focus without overriding global theme).

## Capabilities and Constraints

- Local-first persistence (`localStorage` + IndexedDB `mypreptrack` + Service Worker offline asset/audio cache) backed by Supabase RLS sync when signed in.
- Zero-loss legacy backup import (`mymppsc-backup-*.json`, `preptrack-backup-*.json`, Witherwood JSON exports) and unified JSON export.
- Dedicated Devanagari typography (`NotoDevanagariVariable`, generous line-height `1.92`, zero letter-spacing on `[lang="hi"]`).
- Rename the timer module strictly to **Focus** (eliminating naming collisions with Test Runner's distraction-free mode, labeled **Zen View**).
- Preserve Witherwood's exact delicate falling leaf animation (`#8bc34a`, `5px × 5px`, linear diagonal drift) inside Focus.

## Brand Commitments

- Name: **PrePTracK** (repository `MyPrepTrack`).
- Visual Direction: **Focused Study Desk** — cool archival paper surfaces paired with accessible PrePTracK cobalt accents and botanical sage reserved for Focus & completion states.
- No withered/dead tree punishments anywhere in Focus or Forest.
