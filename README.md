# Learning Helpers *(working title)*

A free-first, mobile-friendly visual learning suite built for phones, tablets, and PCs. Currently live with **Földrajz / Geography** interactive blind maps and a Hungarian **Érettségi** exam simulator.

> Final suite name, branding, and licensing are planned in **Phase 2**.

- **Live App:** https://n0tn3o.github.io/learning-helpers/
- **Full Plan:** [Roadmap & Architecture Plan](./ROADMAP.md)

## What's Live Today (Phases 0 & 1)

- **11 Geography Packs**
  - **World:** Landforms (`world-landforms-101`, `world-landforms-erettsegi`), Hydrography (`world-hydrography-20`, 68 items), Combined Érettségi (`world-erettsegi-combined`, 177 items), Countries (`world-countries`), Capitals (`world-capitals`)
  - **Europe:** Countries (`europe-countries`), Capitals (`europe-capitals`)
  - **Hungary:** Physical Geography (`hungary-physical`), Counties (`hungary-counties`), County Seats (`hungary-county-seats`)
- **Learning & Exam Modes:** Study, Practice, and configurable Exam Simulator with spaced repetition, difficulty tiers, Hungarian education-level filtering (`Teljes`, `Általános iskola`, `Középszintű érettségi`, `Emelt szintű érettségi`), weak-spot review, reverse modes, and URL-shareable custom decks.
- **Hub & Accessibility:** Subject Hub with smart Exam Prep next-step recommendations, local Profile page (default level, progress overview, data reset), dark/light themes, colorblind-safe palette, offline Service Worker, and optional cookieless PostHog analytics (EU Cloud) with a privacy toggle.

## Tech Stack

- **App & Build:** Vite 6, Svelte 5
- **Map Engine:** Canvas 2D renderer with `Path2D` caching, progressive LOD, `d3`, `topojson-client`, `world-atlas` (`110m` / `50m`), and lazy `10m` regional basemaps (`europe-10m.json`, `hungary-10m.json`)
- **Testing:** Vitest
- **Analytics (optional):** `posthog-js` (cookieless EU Cloud mode)

## Local Development

```bash
npm ci            # Install dependencies
npm run dev       # Start dev server (dev release channel)
npm test          # Run Vitest unit & integration tests
npm run build     # Build production bundle
npm run build:dev # Build dev-channel preview bundle
npm run preview   # Preview built dist/ locally
```

- **Environment variables:** Copy `.env.example` to `.env.local` and optionally set `VITE_POSTHOG_KEY` and `VITE_POSTHOG_HOST` (leave blank to disable analytics locally).
- **Release gating:** Feature, subject, exam-track, and pack visibility are controlled centrally in `release.config.js` using `'prod' | 'dev' | 'off'` stages.

## Roadmap Overview

See [ROADMAP.md](./ROADMAP.md) for architecture details and full task checklists.

| Phase | Focus | Status |
| --- | --- | --- |
| Phase 0 | Geography Blind Map foundation | Done |
| Phase 1 | Geography expansion, Svelte 5 migration & quality hardening | Done |
| Phase 2 | Branding & Licensing | Next |
| Phase 3 | Hosting & Custom Domain | Planned |
| Phase 4 | Installable PWA & Offline Experience | Planned |
| Phase 5 | CMS, Content Lifecycle & Experimentation | Planned |
| Phase 6 | Multi-Subject Suite & Specialized Renderers | Planned |
| Phase 7 | Accounts, Cross-Device Sync & Monetization | Planned |

## License

No license has been selected yet. Licensing, repository visibility, and third-party/map-data attributions are scheduled to be finalized in **Phase 2 (Branding & Licensing)**.
