# ECHOLOOP

You are a team of six, and every teammate is you from the past.

![Five Echoes dash outward and cut a Sync wave in the ECHOLOOP arena](docs/media/echoloop.gif)

[Live Demo](https://nasserh1212.github.io/echoloop/) · [Record this capture](docs/capture.md) · [Deployment status](docs/deployment.md)

## How Echoes work

Select **Start wave**, move with **WASD** or the arrows, and press **Space**
to dash through enemies. Clear every enemy while you have health and rounds
remaining. If the 20-second timer expires with enemies left, your inputs
become an Echo for the next attempt. Take another route while that Echo
repeats yours. The solid actor marked **YOU** is the one you control. Echoes
have patterned outlines that expand slightly when the actors overlap.
[Round lifecycle](src/core/sim/wave-runner.ts) · [Actor views](src/render/entity-views.ts)

The campaign has 12 seeded waves. Shields are cut from behind, Splitters spawn
two smaller targets, and Syncs require different actors to cut within the
same window. [Campaign data](src/data/waves.json) · [Enemy rules](src/core/sim/drifter-simulation.ts)

## Architecture

```mermaid
flowchart LR
    Input[Keyboard and Echo tapes] --> App[Application and fixed-step clock]
    App --> Sim[WaveRunner and simulation]
    Sim --> Events[Pooled events]
    Sim --> View[Borrowed WorldView]
    Events --> Presentation[Render, FX, audio and UI]
    View --> Presentation
```

[Architecture](docs/architecture.md) · [Decision records](docs/adr/README.md) · [Scene host](src/app/scene-host.ts)

## Determinism

The core advances at 60 ticks per second, uses seeded SFC32 and applies
moves, slices and contact damage in a fixed order. A replay drives the
same runner with the same inputs and compares its terminal outcome,
tick count and hash. [Determinism design](docs/determinism.md) · [RNG](src/core/rng/sfc32.ts)

## ECS

Fixed-capacity Float64 stores hold entity state in structure-of-arrays form.
Generational IDs reject stale handles. A canonical reset restores the
fields that feed the state hash. [World stores](src/core/ecs/world.ts) · [Entity pool](src/core/ecs/entity-pool.ts)

## Tape system

The recorder captures a bitfield per tick. The tape codec uses versioned,
run-length encoded base64url. Echoes replay those values through the same
movement rules as the live player. [Input tape](src/core/replay/input-tape.ts) · [Tape codec](src/core/replay/tape-codec.ts)

## Rendering

PixiJS interpolates the borrowed views. Slice feedback and the rewind timeline
are presentation state. The Full motion mode can apply bloom, shockwave
refraction and chromatic shift. Settings include a high-contrast palette,
three motion levels, text size and control remapping.
[Renderer](src/render/landing.ts) · [Accessibility checks](docs/accessibility.md)

## Tests

[![CI](https://github.com/NasserH1212/echoloop/actions/workflows/ci.yml/badge.svg)](https://github.com/NasserH1212/echoloop/actions/workflows/ci.yml)

Local verification passed **270 tests** covering simulation, replay, input,
collision, lifecycle, UI policy and tooling. There are **10 regression replays**
and **12 recorded campaign clears**. Chromium and Firefox passed the
cross-engine replay job on the release verification branch.
[GitHub Actions run](https://github.com/NasserH1212/echoloop/actions/runs/46435133535)
[Fully recorded status and blockers](docs/PROGRESS.md) · [Golden tests](tests/golden/replay.test.ts) · [Browser suite](vitest.browser.config.ts)

The project owner records missing reference hashes with
`npm.cmd run golden:record`. The recorder validates each replay and registers
the matching campaign pars. The CI job requires all fixtures to be recorded.
[Recording workflow](docs/determinism.md#golden-replays) · [CI](.github/workflows/ci.yml)

## Performance

On the reference Windows desktop with headless Chromium and SwiftShader,
the eight-second sample measured **16.7 ms p50 / 16.8 ms p95** frame intervals.
Adaptive quality reduced median draw calls from **3 to 1** in the sampled runs.
[Method, CPU submission times, memory and limitations](docs/performance.md)

## Run locally

Install Node.js 26. On Windows, run from the repository root:

```powershell
npm.cmd ci
npm.cmd run verify
npm.cmd run preview -- --host 127.0.0.1
```

Open the preview URL printed by Vite. During development use
`npm.cmd run dev`. Use **Esc** to pause and **F1** to inspect timings or
export a replay. These commands run the browser and UI checks:

```powershell
npm.cmd exec -- playwright install chromium firefox
npm.cmd exec -- vitest run --config vitest.browser.config.ts
node tooling/browser-check.mjs
```

[Project scripts](package.json) · [Capture and URL options](docs/capture.md)

## Credits and licenses

ECHOLOOP code is licensed under [MIT](LICENSE). PixiJS draws the arena, ZzFX
synthesizes the sounds, and Space Grotesk and JetBrains Mono provide the
typography. [Installed package notices and font licenses](THIRD_PARTY_LICENSES.md)
