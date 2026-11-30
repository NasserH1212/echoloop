# ECHOLOOP Progress

## Status

M12 — DELIVERED. On 2026-11-30 the developer accepted the automated checks and authorized a public beta on GitHub Pages. Human acceptance and final release sign-off remain pending.
M11 — VERIFIED for automated acceptance under delegated §3.4. The reference measurements, 12 recorded campaign proofs and Chromium and Firefox replay job are complete. Human accessibility checks remain pending.
M10 — DELIVERED. The developer recorded the Attract Mode hash and reported 10/10 golden checks in CI mode on 2026-11-30. They reported unclear goals and attacks and difficulty distinguishing overlapping actors. The First-Impression Gate remains pending and is deferred for the public beta.
M9 — VERIFIED on 2026-11-29. The developer approved M9 delivery and the local verification of 243/243 tests, 9/9 golden checks and the production build under §3.4.
M8 — VERIFIED on 2026-11-29. The developer reported 26/26 test files, 238/238 tests and a successful production build under §3.4.
M7 — DELIVERED. The developer approved 206/206 automated tests and explicitly deferred Feel Gate 3.
M6 — DELIVERED. The developer approved 196/196 automated tests, including synthetic 60/120/144 Hz cadence checks. Physical display and browser smoothness checks remain pending.
M5 — VERIFIED for the §21 brute-force criterion. The developer approved 189/189 tests, including 750 generated comparisons. The visual check of the Spatial cells overlay remains pending.
M4 — VERIFIED on 2026-11-29. The developer approved 185/185 tests and recorded all three golden hashes. They saw their first Echo repeat their earlier dash while they moved independently in another direction, understood how to use it, and explicitly approved Feel Gate 2 and M4.
M3 — DELIVERED. Local verification passed 172/172. The developer reported that the game was unclear on the first round and explicitly deferred Feel Gate 1. M3 remains open pending a later playtest and approval.
M2 — VERIFIED on 2026-11-29. The developer approved the 156/156 result under contract §3.4.
M1 — VERIFIED on 2026-11-29. The developer approved the local test output and confirmed the live Pages readout and hidden-tab recovery under contract §3.4.
M0 — VERIFIED on 2026-11-25. The ECHOLOOP title screen is live on [GitHub Pages](https://nasserh1212.github.io/echoloop/).

## Locked Decisions

- M1a uses 60 Hz, 1200 ticks per round, four sequential SplitMix32 seed words, twelve discarded SFC32 draws and checkpoint order a, b, c, d. App timing clamps deltas to 250 ms, runs at most four steps and discards excess whole steps. The 1e-6 ms tolerance stays outside core. Hide/resume clears the remainder and timestamp.
- `Math.imul` and the 32-bit bitwise operators `|`, `&`, `^`, `~`, `<<`, `>>`, and `>>>` are exactly specified integer operations and are allowed in core alongside the operations permitted by contract §8.
- FNV-1a 32-bit uses explicit little-endian scalars. M2 locks the exact [SoA and state-hash order](determinism.md#hash-encoding-and-coverage-policy) under §10.1–2.
- M2 locks the [WorldView and allocator contract](architecture.md#world-and-entity-lifetime) and the [v1 RLE tape layout](architecture.md#tick-input-and-tapes) under §10.1 and §10.3.
- M3 locks [tuning schema v1 and greybox timing semantics](architecture.md#m3-greybox-round) under §10.4–5. Dash is seven active ticks then 36 cooldown ticks, with idle dash using the last facing.
- M3 introduced the authored Drifter layout and linear swept-AABB candidate pass with `SIM_VERSION = 1`. M4 uses `SIM_VERSION = 2` for multi-round outcomes and retains tape v1 and the locked hash layout.
- M4 locks [motion schema v1](architecture.md#m4-waves-and-rewind) and [fixture v1](determinism.md#golden-replays). Fixture tick count spans all tapes.
- M5 uses [cells twice the maximum enemy radius](architecture.md#m5-spatial-hash), post-movement rebuilds, and duplicate-free sorted queries.
- M6 locks [render ordering, pooled views, tick-based trails and debug sampling](architecture.md#m6-rendering). Positions interpolate with one tick of delay.
- M7 locks [feedback storage v1, event delivery and presentation timing](architecture.md#m7-combat-feedback). Hit stop is 60 ms with a 120 ms rolling-second budget.
- M8 locks [campaign tuning, waves and ranks storage schema v1, layout rules v1 and enemy semantics](architecture.md#m8-enemies-and-campaign). Campaign replays use `SIM_VERSION = 3`. The three named M4 fixtures stay on the authored v2 scenario.
- M9 locks the [grid, timer and motion variants](architecture.md#m9a-shader-free-visuals) and [render tuning v1 and filter order](architecture.md#m9b-post-processing). The Full filters use F1 switches and WebGL2 fallback. Motion adds two entries under schema v1.
- M10 locks [settings v1, legacy migration, scene ownership and attract fixture routing](architecture.md#m10-first-impression). M11 adds presentation-only [adaptive quality](performance.md#adaptive-policy) and registers pars only from owner-recorded campaign proofs.
- Byte ranges are half-open. State and normalization offsets count elements. Invalid slices throw RangeError before mutation.
- Node.js 26, npm lockfile, strict TypeScript, Vite, and PixiJS v8. Pages base: `/echoloop/`. Canvas: 1600 × 1000 world units, displayed at 16:10.
- Space Grotesk and JetBrains Mono are self-hosted with OFL licenses. Core has its own import, math and clock restrictions. Recording uses a separate Vitest configuration.

## Public Contract Changes

M2 completed the §7 type definitions and added ECS, input and tape interfaces. M4 implements the existing `WaveRunner` contract. M8 uses the reserved enemy fields and event codes and retains the WorldView, SoA, tape and hash layouts.

## Files by Module

- M10–M12 cover app scenes, onboarding and settings, plus `tests/browser/`, `tooling/`, `src/data/proofs/`, `docs/adr/` and the portfolio and release guides.
- M9 visuals run through `src/ui/round-timer.ts`, `src/ui/landing.css`, `src/render/landing.ts`, `src/render/arena-post-effects.ts`, `src/render/post-shaders.ts` and `src/fx/combat-effects.ts`. Tests cover timer and feedback behavior.
- M8 enemies and generation: `src/core/sim/`, `src/app/load-campaign.ts`, `src/data/waves.json`, and the campaign tuning profile. Ranks: `src/app/echo-efficiency.ts`. Tests: `enemy-rules`, `wave-generator`, `echo-efficiency` and goldens.
- M7 feedback: `src/core/events/`, `src/app/combat-clock.ts`, `src/app/motion-registry.ts`, `src/fx/`, and `src/audio/`. Tests: `combat-feedback` and `game-audio`.
- M5 grid and M6 rendering use `src/core/spatial/spatial-hash.ts`, `src/render/`, `src/app/rewind-history.ts` and `src/app/loop/frame-stats.ts`. Tests cover brute-force spatial comparisons, render timing and refresh rates.
- M3–M4 simulation and runner: `src/core/sim/`. Rewind, configuration and export: `src/app/`, `src/data/`. Verification and recording: `tests/integration/`, `tests/golden/`.
- M2 ECS and replay are in `src/core/ecs/`, `src/core/replay/` and `src/core/types.ts`. Input is in `src/app/input-latch.ts` and `src/input/keyboard.ts`, covered by unit, property and integration tests.
- M1 runtime/readout use `src/app/loop/` and `src/ui/tick-readout.ts`. Tests cover fixed steps, time, vectors, hashes, BigInt RNG and purity. See `docs/determinism.md` for numerics. `index.html` and `src/main.ts` bootstrap the app. Fonts are in `public/fonts/`. Root configs and GitHub Actions cover tooling, CI and Pages.

## Verification Log

- 2026-11-24–27: M0 passed 44/44 on Windows and the developer confirmed Pages at `2a3aeb0`. M1a passed 105/105 including format, lint, types and build on Node v26.13.1. The developer confirmed 105/105 and a 427 ms build. [M0 run](https://github.com/NasserH1212/echoloop/actions/runs/45591222899)
- 2026-11-27–28: M1b `npm.cmd run verify` passed 119/119 across eight files on Windows. GitHub Actions verified and deployed `d459f2b` to Pages. [M1 run](https://github.com/NasserH1212/echoloop/actions/runs/46161132636)
- 2026-11-29, new local check at `d189d2e` (Codex, Windows): `npm.cmd run verify` passed 119/119 with formatting, lint, typecheck and build after an initial sandbox `spawn EPERM`. The fixed-step tests produced 600 ticks in ten seconds at nine simulated rates from 30 to 240 Hz. The visibility integration test resumed after ten seconds with unchanged tick, zero elapsed time and zero remainder.
- 2026-11-29, developer on Pages: `TICK 3970 · SIM 60 Hz · FPS 60` → `TICK 4268 · SIM 61 Hz · FPS 61` in five seconds (59.6 steps/s). After hiding for about 10.1 seconds, `TICK 3014` → `3026 · SIM 0 Hz · FPS 1`, then `3137 · SIM 62 Hz · FPS 31` two seconds later. No catch-up burst observed.
- 2026-11-29, M2 local check (Codex, Windows) passed `npm.cmd run verify`. All 156 tests in 13 files passed, including ECS and tape properties and the fixed-step keyboard integration. Formatting, lint, typecheck and production build passed.
- 2026-11-29, M3 local check (Codex, Windows) passed `npm.cmd run verify` with 172/172 tests in 16 files. Coverage includes swept collision, hit precedence, 1200 ticks, deterministic reset and round integration. The local preview served the greybox page and its JS/CSS with HTTP 200. Interactive browser verification remains pending with Feel Gate 1.
- 2026-11-29, M4 local check (Codex, Windows) passed `npm.cmd run verify` with 185/185 tests in 18 files. At delivery all three fixtures matched outcomes and reported UNRECORDED, and CI mode rejected their null hashes. After developer recording, Codex ran `npm.cmd run golden` and confirmed all three recorded hashes.
- 2026-11-29, M5 local check (Codex, Windows) passed `npm.cmd run verify` with 189/189 tests in 19 files. Spatial queries and ordered slice events matched brute force, including boundaries, multi-cell sweeps, duplicate candidates and full capacity. The three golden files retained their bytes and passed. The preview served the Spatial cells control and bundle with HTTP 200. Visual browser verification remains pending.
- 2026-11-29, M6 local check (Codex, Windows) passed `npm.cmd run verify` with 196/196 tests in 21 files and all recorded replays. Synthetic 60/120/144 Hz runs processed 60 simulation steps per second and matched both actors at every callback. Preview returned HTTP 200. Physical smoothness remains pending.
- 2026-11-29, M7 local check (Codex, Windows) passed `npm.cmd run verify` with 206/206 tests in 23 files. Tests cover event overflow, the hit-stop budget, three motion levels, ZzFX sample generation, the audio mixer and recorded replays. Audible and visual feel remain pending.
- 2026-11-29, M8 local check (Codex, Windows) passed `npm.cmd run verify` with 238/238 tests in 26 files, including enemy edge cases, rank thresholds and persistence, and 768 matching layouts across 64 seeds and two generation orders. A generated replay matched its session hash. All three recorded greybox replays passed with unchanged fixture bytes.
- 2026-11-29, M9a/M9b local checks passed `npm.cmd run verify` at 241/241 and 243/243 respectively in 27 files. Golden passed 9/9 with all M4 hashes preserved. Chrome checked timer reset, Reduced warning, filters at DPR 1 and 2, F1 switches and the unfiltered fallback.
- 2026-11-29, M10 local check (Codex, Windows) passed `npm.cmd run verify` with 250/250 tests in 28 files and a production build. Headless Chrome exercised the first cut and Echo, remapping, pause, retry, capture and the coarse-pointer note. The attract replay clears with three Echo kills on tick 75. CI mode passed 9/10 golden checks and rejected only the unrecorded attract hash.
- 2026-11-30, under delegated §18 and §3.4, the recorder filled 18 hashes and registered 12 pars. Four pre-existing files matched their original SHA-256. Local CI mode passed `npm.cmd run verify` with 270/270 in 29 files and the build, `npm.cmd run golden` with 28/28 and Chromium with 22/22. GitHub Actions passed Node, production build and Chromium and Firefox on `7ba2505`. Reference p95 was 16.8 ms and the GIF is 7 s. [CI run](https://github.com/NasserH1212/echoloop/actions/runs/46435133535)

## Waves

Campaign waves 1–12 (seed 2026): PROVEN with recorded clear fixtures. Pars are 0 Echoes for waves 1–8 and 1 Echo for waves 9–12.

## Known Issues & Risks

Replay divergence, numeric instability, hidden state, scope creep, poor feel, render cost, library compatibility, and deployment.

## Next Tasks

1. Public beta is approved with automated CI. First-Impression Gate, Feel Gates 1 and 3, physical M6 smoothness, the M5 overlay and human accessibility checks remain pending. Final release sign-off includes developer confirmation of the Pages build. [Pages deployment history](https://github.com/NasserH1212/echoloop/actions/workflows/deploy.yml)
