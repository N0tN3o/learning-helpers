# Roadmap & Architecture Plan

## Product Vision

Build a free-first (with optional paid additions later) **visual learning helper suite** available anytime on phones, tablets, and PCs.

- **Subject Scope:** Start with **Geography** (Phases 0–1), then expand to other visually rich, self-contained subjects where interactive diagrams/maps genuinely aid memory without requiring a massive ambiguous knowledge base (e.g., anatomy, periodic table/chemistry, constellations/astronomy, music theory, cell biology, history timelines). Natural languages are intentionally out of scope due to high edge-case ambiguity.
- **Upcoming Strategic Decisions:**
  - Final suite name, branding, and licensing model (open-source vs. closed/source-available) -> **Phase 2**
  - Custom domain and migration off GitHub Pages to dedicated hosting (keeping the app a standard static Vite bundle ensures portability to Cloudflare Pages, Vercel, Netlify, or self-hosting) -> **Phase 3**

---

## Target Hardware & Performance Budget

- **Device Floor:** Phones, tablets, and PCs down to **Samsung Galaxy A54** class (mid-range mobile hardware).
- **Frame Rate Floor:** Never drop below **30 FPS** during interactive pan/zoom (targeting smooth **60 FPS** on mobile and 60–144 FPS on desktop).
- **Perceived Load & LOD:** Usable well under **25 seconds** even on slower mobile connections, masked with clear loading feedback and **progressive Level of Detail (LOD)**:
  - Render immediately with lightweight `110m` coastlines (`countries-110m.json`), then lazily upgrade to `50m` (`countries-50m.json`) on idle (desktop) or at zoom `>= 2.2` (mobile).
  - During active pan/zoom gestures on Canvas 2D: skip `setLineDash` calls, use `110m` coastlines at overview zoom (`k < 3.0`), and cap coarse-pointer canvas DPR at `2`—restoring crisp `50m` + dashes immediately on settle.
  - Batched Canvas 2D rendering with lazy `10m` regional basemaps (`europe-10m.json`, `hungary-10m.json`) alongside `110m`/`50m` world coastlines is live in production.
  - WebGL / OpenGL or richer graphics engines are not permanently ruled out; they are deferred to **Phase 6** on a per-pack basis while Canvas 2D meets all quality and FPS targets cleanly.

---

## Phase 0 — Geography Blind Map (Completed — Shipped on `main`)

**Goal:** Ship a fast, polished, mobile-ready geography blind map foundation on `main` (GitHub Pages).

- [x] Multi-pack geography architecture (`world-landforms-101`, `world-hydrography-20`)
- [x] Study, Practice, and Exam modes with difficulty tiers, spaced repetition, weak-spot practice, reverse modes, custom checklists, and URL deck sharing
- [x] Accessible dark/light themes, colorblind-safe palette, SVG icon sprite, mobile drawer/popovers, and offline service worker
- [x] **Canvas 2D map renderer** with `Path2D` caching, frustum culling, custom hit-testing, gesture LOD, adaptive mobile DPR, and dev-only `?perf=1` profiler
- [x] **Controlled feature & content rollout (`release.config.js`)**: toggle features and packs per stage (`'prod' | 'dev' | 'off'`) with build-time stripping of dev-only tools from production deploys (use `npm run build:dev` for dev-channel preview builds)
- [x] Real-device verification (PC + Android/iOS phone) on `dev`
- [x] Merge `dev` -> `main` for Phase 0 release on GitHub Pages

---

## Phase 1 — Geography Expansion, Svelte 5 & Quality Hardening (Completed — Live on `main`)

- [x] Add automated unit & integration tests (`vitest`) covering `quizEngine`, `answerMatcher`, `spacedRepetition`, `difficulty`, `deckService`, `storage`, release gating, router/registries, education levels, and pack geometry/coordinate validation (wired into CI before deploy)
- [x] Build Subject Hub shell, strict allow-listed hash router (`Option B` smart 2-level entry while 1 subject is live), `subjectRegistry` + `examTracks` (*Magyar Érettségi — Földrajz*), centered Exam Confirmation dialog, and contextual same-`packGroup` workspace switcher (promoted to `features.suiteHub: 'prod'` in `release.config.js`)
- [x] Expand World Hydrography to 68 official Érettségi items (rivers, lakes, seas/gulfs, straits/canals) and add separate 109-item `world-landforms-erettsegi` pack while keeping original `world-landforms-101` intact (101 items) as the default pack
- [x] Add Education Level curriculum tagging & filtering (`Teljes` / `Általános iskola` / `Középszintű érettségi` / `Emelt szintű érettségi`) across Hub, Workspace sidebar, and Exam Confirmation modal (Step A)
- [x] Add combined physical geography pack (`world-erettsegi-combined`, 177 items reusing Landforms + Hydrography) and flexible configurable exam simulator (stratified sampling, custom item counts, auto/fixed/untimed timers, track presets including Érettségi I. 20/20) (Step B)
- [x] Add Europe political geography packs (`europe-countries`, `europe-capitals` — 46 states & 46 capitals backed by `world-atlas` 50m polygons, microstate markers, and regional viewport framing)
- [x] Add Hungary physical geography pack (`hungary-physical` — 66 non-overlapping regions, mountains, hills, rivers, and lakes with dedicated regional Mercator projection and highlighted Hungary border)
- [x] Expand remaining regional/political geography packs (Hungary Counties & County Seats, World Countries & Capitals)
- [x] Revamp Subject Hub UI & refresh Exam Prep section (bring Érettségi / exam tracks up to date with Europe, Hungary, and World packs)
- [x] Add local Profile / Account page (no login yet): default education level setting, per-subject & per-pack progress overview, and local data reset/deletion controls
- [x] **Svelte 5 UI Migration (Stage 1 & Stage 2):** Migrated both the Subject Hub (`src/components/hub/*`) and Workspace shell (`src/components/workspace/*`, bridged via `src/views/workspaceMount.js` & `workspaceState.svelte.js`) to Svelte 5 on Vite 6, removing legacy imperative DOM modules (`src/ui/*`) while keeping `src/quiz/`, `src/deck/`, `src/data/`, `src/router/`, `src/map/`, and Vitest suites framework-agnostic
- [x] **Smart Exam Prep & Mobile Hub Polish:** Added smart Exam Prep next-step recommendations and mobile Hub layout refinements
- [x] **Privacy-Friendly Analytics:** Added cookieless PostHog analytics (EU Cloud, configured via `VITE_POSTHOG_KEY` / `VITE_POSTHOG_HOST`) with a Profile page privacy toggle
- [x] Verify performance budgets (`>= 30 FPS`, fast cold load) on Galaxy A54-class mobile hardware
- [x] **Production Rollout (`dev` -> `main`):** Promoted `features.suiteHub: 'prod'`, updated the offline Service Worker (`public/sw.js`), and deployed Phase 1 to GitHub Pages

---

## Suite Navigation & Information Architecture

The app organizes content across three levels, using a smart 2-level entry while only Geography is live (`Option B` in `src/router/hashRouter.js`):

### 1. Suite Landing Page (`#/` or `/`) — *Planned for Phase 6*
- **Continue Where You Left Off:** Quick resume card reading recent active pack/track progress across subjects from `localStorage`.
- **Subject Picker:** Visual cards for each available subject (*Földrajz / Geography*, followed by future subjects), showing pack counts, progress summary, and free/plus badges where relevant.

### 2. Subject Hub (`#/<subjectId>`, e.g., `#/geography`) — *Live Today*
Organized around two clear entry paths plus personal decks (backed by `src/data/subjectRegistry.js` and `src/data/examTracks.js`):
- **Topics / Packs:** Standalone visual packs (11 live geography packs across World, Europe, and Hungary).
- **Exam Tracks / Curricula:** Goal-driven study tracks (e.g., *Magyar Érettségi — Földrajz*) that bundle curated packs or filtered feature subsets alongside exam presets, grading scales, smart next-step recommendations, and progress tracking across the syllabus.
- **Custom Decks:** User-saved and URL-shared decks scoped to the subject.

### 3. Interactive Workspace (`#/<subjectId>/<packId>` or `#/track/<trackId>`) — *Live Today*
- Reuses the Study / Practice / Exam workspace directly.
- Includes a lightweight top-left breadcrumb / back link to return to the Subject Hub (and future Suite Landing Page), preserving active round persistence and shareable `#deck=` URLs.

### Non-Breaking Data Model Evolution

Current packs in `src/data/packs/*.js` already include `id` and `subject: 'geography'`. Future phases can layer suite metadata cleanly without breaking existing packs or stored progress:

1. **Optional pack metadata extensions:**
   - `topic`: topic group slug (e.g., `'landforms'`, `'hydrography'`)
   - `renderer`: visual engine key (default `'geo-map-canvas'`; future `'diagram-canvas'`, `'grid-interactive'`, etc.)
   - `examTracks`: array of track IDs this pack contributes to (e.g., `['hu-erettsegi-geo-kozep']`)
   - `tier`: `'free' | 'plus'`
   - `tags`: searchable keywords / curriculum tags
2. **Existing suite registries (shipped in Phase 1):**
   - `src/data/subjectRegistry.js`: subject metadata, icons, available renderers, and default hub layout.
   - `src/data/examTracks.js`: exam track definitions composing one or more packs (or feature ID subsets) plus default exam difficulty/timer rules—avoiding geometry duplication.
3. **Engine boundaries & rollout control to preserve:**
   - Keep `src/quiz/` (`quizEngine`, `spacedRepetition`, `difficulty`, `answerMatcher`), `src/state/`, `src/deck/`, and `src/i18n/` **subject- and renderer-agnostic** so every future visual subject plugs into the same quiz, spaced-repetition, deck-sharing, and exam engine.
   - Manage feature/subject/pack visibility centrally in `release.config.js` (`'prod' | 'dev' | 'off'`) so unfinished modules can be tested on `dev` / `build:dev` without leaking into deployed `main` builds.

---

## Upcoming Phases

Phases 2–7 are split into discrete tracks following natural architectural dependencies (**Branding & Licensing -> Hosting -> PWA -> CMS -> Multi-Subject -> Accounts**), while remaining flexible if priorities shift.

### Phase 2 — Branding & Licensing (Next)

- [ ] Finalize suite name, visual identity (logo, favicon/icon set, brand tokens, SEO/Open Graph metadata)
- [ ] Decide licensing model (open-source vs. source-available vs. proprietary/dual-license), add `LICENSE` file, third-party/map-data attributions, and update `package.json` metadata
- [ ] Define repository visibility and code vs. content/commercial boundaries
- [ ] Publish a short Privacy Notice covering the cookieless EU analytics (PostHog), local-only storage, and Profile opt-out toggle

### Phase 3 — Hosting & Custom Domain

- [ ] Register custom domain(s) matching the finalized brand and migrate off GitHub Pages to dedicated hosting (e.g., Cloudflare Pages, Vercel, Netlify, or self-hosting) while keeping the static Vite bundle portable
- [ ] Set up staging (`dev`) preview deploys, production (`main`) CI/CD, HTTPS, legacy GitHub Pages redirects, and environment-scoped analytics
- [ ] Choose the companion platform/edge stack (storage, database, auth/flags ecosystem) that downstream CMS and Accounts phases will build on

### Phase 4 — Installable PWA & Offline Experience

- [ ] Add `manifest.webmanifest`, brand-matched home-screen/maskable icons, and mobile install UX on the permanent production origin (avoiding pinned-origin churn before Phase 3)
- [ ] Harden Service Worker (`public/sw.js`) offline caching for packs/basemaps and graceful app-update notifications

### Phase 5 — CMS, Content Lifecycle & Experimentation

- [ ] Evolve from **Stage 1 (Current)** git-backed declarative packs validated by Vitest + `release.config.js` + `tokens.css` to **Stage 2** headless CMS + versioned JSON CDN (e.g., Cloudflare D1/R2 or Supabase) for rapid pack/style updates without full code redeploys
- [ ] Add remote feature flags and A/B experimentation (e.g., PostHog feature flags or edge bucketing) alongside `release.config.js`
- [ ] Build an in-app "What's New / Update Changelog" system to notify returning users of pack/feature updates before retiring legacy packs like `world-landforms-101`

### Phase 6 — Multi-Subject Suite & Specialized Renderers

- [ ] Activate the full 3-level Suite Landing Page (`#/` Subject Picker + cross-subject "Continue Where You Left Off") once more than one subject is live
- [ ] Ship the second visual learning subject on the shared quiz, spaced-repetition, deck, and exam engines (candidates: anatomy, periodic table/chemistry, constellations/astronomy, music theory, cell biology, history timelines)
- [ ] Support lazy-loaded per-module WebGL / 3D renderers (`renderer` field, e.g., Three.js / MapLibre GL) strictly for packs that need 3D models or heavy vector tiles, while keeping Canvas 2D for 2D maps and flat diagrams

### Phase 7 — Accounts, Cross-Device Sync & Monetization

- [ ] Add optional user accounts and authentication on top of the local Profile page (keeping free-first anonymous local usage intact)
- [ ] Implement cross-device progress, spaced-repetition, and custom deck synchronization with seamless `localStorage` migration/merge
- [ ] Introduce optional paid expansion packs (`tier: 'plus'`) once the suite spans multiple subjects
