# ECHOLOOP Progress

## Status

M2 — VERIFIED on 2026-11-29. The developer approved the 156/156 result under contract §3.4.

M1 — VERIFIED on 2026-11-29. The developer approved the local test output and confirmed the live Pages readout and hidden-tab recovery under contract §3.4.

M1a — VERIFIED locally on 2026-11-27 by the developer.

M0 — VERIFIED on 2026-11-25. The ECHOLOOP title screen is live on [GitHub Pages](https://nasserh1212.github.io/echoloop/).

## Locked Decisions

- M1a uses 60 Hz, 1200 ticks per round, four sequential SplitMix32 seed words,
  twelve discarded SFC32 draws and checkpoint order a, b, c, d.
- Application timing: clamp real deltas at 250 ms before scaling, run at most four
  ticks per frame and discard excess whole ticks. A 1e-6 ms scheduling tolerance
  stays outside core. Hide/resume clears the remainder and previous timestamp.
- `Math.imul` and the 32-bit bitwise operators `|`, `&`, `^`, `~`, `<<`, `>>`, and `>>>` are exactly specified integer operations and are allowed in core alongside the operations permitted by contract §8.
- FNV-1a 32-bit uses explicit little-endian scalars. M2 locks the exact [SoA and state-hash order](determinism.md#hash-encoding-and-coverage-policy) under §10.1–2.
- M2 locks the [WorldView and allocator contract](architecture.md#world-and-entity-lifetime) and the [v1 RLE tape layout](architecture.md#tick-input-and-tapes) under §10.1 and §10.3.
- Byte ranges are half-open. State and normalization offsets count elements;
  invalid slices throw RangeError before mutation.
- Node.js 26, npm lockfile, strict TypeScript, Vite, and PixiJS v8.
- Pages base path: `/echoloop/`.
- Landing canvas: 1600 × 1000 with a 16:10 display area.
- Space Grotesk and JetBrains Mono are self-hosted with their OFL licenses.
- Simulation code has its own import, math, and clock restrictions.
- Recording uses a separate Vitest configuration.

## Public Contract Changes

M2 completes the §7 type definitions and adds the locked ECS, input and tape interfaces. Existing M1 contracts retain their signatures.

## Files by Module

- M2 ECS and replay are in `src/core/ecs/`, `src/core/replay/` and `src/core/types.ts`. Input is in `src/app/input-latch.ts` and `src/input/keyboard.ts`.
- M2 tests cover ECS, tape validation and round trips, and keyboard-to-fixed-step recording in `tests/unit/`, `tests/property/` and `tests/integration/`.
- Runtime: `src/app/loop/`, `src/ui/tick-readout.ts`, `docs/architecture.md`.
- Runtime tests: `tests/unit/fixed-step.test.ts`, `tests/integration/game-loop.test.ts`.
- Core primitives: `src/core/time.ts`, `src/core/types.ts`, `src/core/math/vector.ts`,
  `src/core/rng/sfc32.ts`, `src/core/hash/state-hasher.ts`.
- M1a verification: `tests/unit/m1-purity.test.mjs`, `tests/unit/time-math.test.ts`,
  `tests/unit/state-hasher.test.ts`, `tests/property/sfc32.test.ts` and its BigInt
  reference. Numeric policy and threat model: `docs/determinism.md`.
- Application: `index.html`, `src/main.ts`.
- Presentation: `src/render/landing.ts`, `src/ui/landing.css`, `public/fonts/`.
- Tooling: `tooling/core-purity.mjs`, `tooling/fetch-fonts.mjs`, root configs.
- Tests: `tests/unit/core-purity.test.mjs`, `tests/unit/fonts.test.mjs`.
- CI and deployment: `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`.

## Verification Log

- 2026-11-24: M0 Windows verification on Node v26.13.1 passed all 42 core-rule tests, both font tests, lint, typecheck and production build. The local preview showed the title and arena border.
- 2026-11-25: Final M0 local verification passed 44/44. The developer confirmed the deployed title after Pages succeeded for `2a3aeb0`. [M0 run](https://github.com/NasserH1212/echoloop/actions/runs/45591222899)
- 2026-11-26: M1a local verification on Node v26.13.1 passed 105/105 across six files, including formatting, lint, typecheck and build.
- 2026-11-27: Developer screenshots confirmed M1a, 105/105 and a 427 ms Vite build.
- 2026-11-27 and 2026-11-28: M1b Windows `npm.cmd run verify` passed 119/119 across eight files, including 14 new timing and readout tests. ESLint, TypeScript and Vite passed.
- 2026-11-28: GitHub Actions verified and deployed `d459f2b` to Pages. Both `build / verify` and `deploy` succeeded. [M1 run](https://github.com/NasserH1212/echoloop/actions/runs/46161132636)
- 2026-11-29, new local check at `d189d2e` (Codex, Windows): `npm.cmd run verify` passed formatting, lint, typecheck, all 119 tests in eight files, and the production build. An initial sandbox run stopped at `spawn EPERM` before tests started.
- The fixed-step tests produced 600 ticks in ten seconds at each of nine simulated refresh rates from 30 to 240 Hz. The visibility integration test kept the tick count unchanged on the first frame after a ten-second gap, with zero elapsed time and zero interpolation remainder.
- 2026-11-29, developer observation on Pages, tab visible: `TICK 3970 · SIM 60 Hz · FPS 60` → `TICK 4268 · SIM 61 Hz · FPS 61` in five seconds. The 298 steps averaged 59.6 per second.
- Same developer, tab hidden for about 10.1 seconds: `TICK 3014` before switching, `TICK 3026 · SIM 0 Hz · FPS 1` on return, then `TICK 3137 · SIM 62 Hz · FPS 31` about two seconds later. The displayed count advanced by 12 across the switch and by 111 after return. The developer observed no catch-up burst.
- The readout refreshes at most every 250 ms. After a long pause, the first frame starts a fresh one-second measurement window. The later sample counted 62 simulation steps over 31 presentation frames, consistent with two steps per frame on average.
- 2026-11-29, M2 local check (Codex, Windows) passed `npm.cmd run verify`. All 156 tests in 13 files passed, including ECS and tape properties and the fixed-step keyboard integration. Formatting, lint, typecheck and production build passed.

## Waves

Waves 1–12: UNPROVEN. Par: undetermined.

## Known Issues & Risks

Replay divergence, numeric instability, hidden state, scope creep, poor feel,
render cost, library compatibility, and deployment.

## Next Tasks

1. M3 — DEFERRED pending separate developer approval.
