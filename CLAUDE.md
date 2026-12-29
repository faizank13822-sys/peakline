# PEAKLINE

Singleplayer 3D ski and snowboard game for the browser. The full spec is `docs/design-spec.md`.

**Read `docs/progress.md` at the start of every session.** It says which milestone is next.
Choices made where the spec was open are in `docs/decisions.md`.

## Commands

- `npm install` once
- `npm run dev` run locally at http://localhost:5173
- `npm test` unit tests (simulation, judging, parks, replays)
- `npm run e2e` browser tests (Playwright)
- `npm run build` type check and production build into `dist/`
- `node scripts/shot.mjs <park> <name> "<js>"` saves a screenshot to `.shots/` (`P` is the test handle in `src/testing.ts`)
- `node scripts/budget.mjs` counts draw calls and triangles, `npx tsx scripts/medals.ts` estimates scores per park

## Rules that matter

- `src/sim/` and `src/judge/` never import Three.js, touch the DOM, read the clock or call `Math.random`.
- All tuning numbers live in `src/config.ts`.
- Small targeted fixes. Do not rewrite working files.
- Bump `SIM_VERSION` in `src/config.ts` whenever a change alters physics, or old replays will drift.
