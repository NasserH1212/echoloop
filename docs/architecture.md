# Runtime timing

The application owns the browser frame scheduler. Each callback samples a monotonic
clock, advances the fixed-step accumulator, then presents one frame. The first
callback after start or resume uses zero delta. The first simulation step has index
zero. TICK counts completed steps, including during graphics fallback.

The step duration is 1000 / 60 ms. At higher refresh rates a frame can present
without stepping; at lower rates one frame can run multiple steps. The scheduler
clamps a finite real delta to [0, 250] ms before applying time scale [0, 1].
Negative and non-finite deltas contribute zero. At most four steps run per frame:
extra whole ticks are discarded and the fractional remainder supplies alpha.
At 10 FPS this deliberately limits simulation to 40 steps per real second.

Timestamp subtraction and a repeating fractional tick period can leave the
accumulator infinitesimally short at a mathematically exact boundary. A 1e-6 ms
tolerance is used only to count whole real-time intervals. After subtraction,
a tiny negative remainder is clamped to zero. Core uses integer tick indices;
this real-time tolerance must never enter movement, collisions or replay.

Hiding the document cancels its pending callback and clears the accumulator.
The active round pauses on hide or window blur and waits for **Resume**. Resuming
preserves the round tick and starts the loop with a fresh timestamp.

The bottom-left DOM readout samples completed steps and presentation frames
in a rolling one-second window at millisecond resolution. The preallocated
ring records multiple callbacks within one millisecond. It expires old slots
by timestamp, including after long pauses. A string is built at most every
250 ms and the DOM changes only when the displayed values change. In graphics
fallback FPS counts presentation callbacks driving the DOM. The readout is
visible through M6 and moves behind the debug flag in M10. It measures the
application loop. The round HUD counts only ticks processed during RUN.

## World and entity lifetime

The SoA has 2048 columns. A live handle is `(generation << 12) | index`.
`World.view.highWater` is the exclusive upper bound for ascending iteration.
`entityAt(index)` returns `NULL_ENTITY` for vacant or invalid indices. Core uses
`World.indexOf(handle)` before accessing a store by handle. It returns `-1` if
the handle no longer identifies a live entity.

The free stack initially yields indices 0 through 2047. Reusable columns go
back on top of the stack. A column released at generation 524287 is retired for
that attempt. An unsuccessful allocation returns `NULL_ENTITY` and increments
`skippedSpawns` (an unsigned 32-bit counter). Destroy clears the column and any
dash-hit entries targeting it. Reset zeros all stores and restores the initial
allocator. Handles are attempt-local. Drop them at reset, when canonical
allocation can issue the same numeric handle again.

**WorldView (§10.1).** `highWater`, `entityAt(index)`, and read-only typed-array
references `kind`, `actorSlot`, `x`, `y`, `previousX`, `previousY`, `radius`,
`facingX`, `facingY`, `dashTicks`, and `primedSlotPlusOne`. Array access is
read-only through the TypeScript contract. Each reference points at the live
buffer and retains its identity through reset. Read active indices below
`highWater`. Core alone receives the writable stores. The complete SoA list and
its order are in [determinism.md](determinism.md#hash-encoding-and-coverage-policy).

`kind` uses `ENTITY_KIND`, with 0 for an empty slot. `actorSlot` applies only to
actors. `spawnIndex` refers to the wave's immutable enemy spawn list. Timers count
ticks, and `primedSlotPlusOne` uses 0 for unprimed and 1–6 for slots 0–5.
Dash-hit rows are keyed by actor slot and store the full target handle. Core clears
the row when starting that slot's next dash.

`WaveConfig` carries the wave ID, seed, canonical actor spawn and ordered enemy
spawns with resolved radii and drift, patrol or orbit parameters. Loaders will
inject these read-only values when gameplay is introduced. `SceneContext`
carries the activation token and an `isCurrent(token)` guard for asynchronous
work. The shared contracts live in `src/core/types.ts`.

## Tick input and tapes

The RUN owner calls `attachKeyboard(window, document, bindings)`, samples once
inside the fixed-step callback, and disposes the adapter on exit. The default
bindings are WASD, the arrows and Space, using `KeyboardEvent.code`. The adapter
prevents defaults for bound keys while attached and visible. Each sample ORs
held actions with presses since the last tick and clears those presses. A tap
between ticks appears once. Releasing one of multiple bound codes does not
release the action while another remains held. Blur, hiding the document and
disposal clear the held and latched input. The browser entry point attaches the
adapter during RUN. `DrifterWaveRunner` owns the authoritative round lifecycle.

`InputRecorder` accepts one validated bitfield per tick. `finish()` copies the
recorded prefix into an immutable `InputTape`, so resetting or reusing the
recorder preserves prior tapes. `TapePlayer.frameAt(tick)` supports indexed reads
and gives neutral input outside the tape.

**Tape v1 (§10.3).** Use canonical unpadded base64url. The bytes are a one-byte
version, an unsigned 16-bit little-endian frame count (0–1200), then zero or more
runs. Each run is one frame byte (0–31) followed by an unsigned 16-bit
little-endian count (1–1200). Adjacent runs have different frames and the counts
sum to the declared length. The maximum is 3603 bytes or 4804 encoded characters.
Decoding reports a typed `TapeError` for malformed, truncated, oversized and
unsupported-version input.

## M3 greybox round

M3 introduced one authored Drifter layout. The app validates
`src/data/tuning.json` and reports invalid fields by path. Schema version 1
has `actor` (radius, movePerSecond, pips, hitInvulnMs), `dash` (speedPerSecond,
durationMs, cooldownMs), `drifter` (radius), and `greybox` (waveId, seed,
actorSpawn, and ordered drifters with x, y, vx, vy). Positions and radii are
arena units, velocities are units per second, and durations are milliseconds.
The loader converts these to per-tick speeds and integer tick durations.

The arena is 1600 × 1000. The actor initially faces right. Dash uses the
movement direction for that tick, or the last facing direction when idle.
The dash direction stays fixed for seven active ticks, followed by a
36-tick cooldown. After hit damage, the live actor can next take damage
45 ticks after the hit. Drifters move independently and reflect at the walls.

The exported `SIM_SYSTEM_ORDER` runs the simulation systems. After enemy
movement the [spatial grid](#m5-spatial-hash) feeds candidates into the capsule
test against each enemy's end-of-tick circle. Hits are collected before
resolution and resolved by enemy index and actor slot. A sliced Drifter is
excluded from contact damage and removed before wave evaluation. At the end
of tick 1199 a clear takes precedence over timeout. A simulation attempt
freezes after clear, failure, or 1200 ticks.

The renderer borrows `WorldView` and interpolates between previous and
current positions. It receives the final state directly while paused or on
the results screen.

## M4 waves and rewind

`DrifterWaveRunner` is shared by the browser and golden tests. It starts a
wave with no Echoes, records only the live player's inputs, and stops
recording at the terminal tick. A timeout through round five enters REWIND.
When the rewind finishes, the runner finalizes the tape, restores the world,
RNG, timers, starting pips and canonical Drifters, then places the new Echo
at the actor spawn. Echoes replay from tick zero. Clear or zero pips ends the
wave. Round six also fails on timeout, after checking for a clear or zero pips.
**Retry** starts the wave from round one.

The app samples presentation transforms every two ticks, including tick zero,
into a preallocated ring. The renderer scrubs those snapshots backward while
the simulation is frozen. `motion.json` schema v1 holds a `motions` map of
named specs (durationMs, easing, reduced). RewindScrub uses 1200 ms with
easeInOutSine and a 300 ms fade-to-black when `prefers-reduced-motion` is set at
boot. Input resumes with a fresh accumulator after the reset.

F1 opens the replay panel during a wave. **Export Fixture** downloads the
current outcome, versions and tapes, including the current partial tape.
Fixture `ticks` counts all steps from wave start across the completed
recordings. Export initializes `expectedHash` to null.

### Event fields

| Event       | Slot, entity and kind                                 | Position                        | Value             |
| ----------- | ----------------------------------------------------- | ------------------------------- | ----------------- |
| DashStarted | Starting actor slot, handle and actor kind code       | Dash origin                     | Active ticks      |
| EnemySliced | Slicing actor slot, victim handle and enemy kind code | Victim's end-of-tick center     | 0                 |
| SyncPrimed  | Priming actor slot, Sync handle and Sync kind code    | Sync's end-of-tick center       | Sync window ticks |
| EchoSpawned | New Echo slot, handle and actor kind code             | Canonical actor spawn           | New round number  |
| PlayerHit   | Slot 0, live handle and actor kind code               | Live actor's end-of-tick center | Remaining pips    |
| WaveCleared | 0, NULL_ENTITY, 0                                     | 0, 0                            | Remaining pips    |
| WaveFailed  | 0, NULL_ENTITY, 0                                     | 0, 0                            | Remaining enemies |
| RoundEnded  | 0, NULL_ENTITY, 0                                     | 0, 0                            | Remaining enemies |

RoundEnded and WaveFailed on the final timeout are emitted by the runner
after the completed count reaches 1200. The pool stamps them with the
processed zero-based tick (1199). EchoSpawned is emitted and drained at tick
zero after reset. The simulation emits dash, slice, contact, clear and pip
failure at the current zero-based tick.

## M5 spatial hash

The grid has square cells with side length twice the largest configured
enemy radius. After enemy movement, the simulation inserts live enemies in
ascending index order into every cell touched by their bounding box. It
reuses the cell links and clears only the previously occupied cells.

A dash queries the cells touched by the whole clamped sweep's AABB. The
query adds a small arena-scaled margin for round-off at cell boundaries.
Per-enemy stamps suppress duplicates when an enemy occupies several cells.
A reused bit set emits candidates in ascending entity index order. The
existing swept capsule test determines hits. The simulation applies them by
enemy index and actor slot. All grid and query buffers are derived scratch
state with no hash fields.

While a wave is open, press F1 and turn on **Spatial cells**. Cyan lines show
the grid and shaded cells show the last broad phase, including any enemies
that were sliced later in that tick. The overlay is hidden during rewind
because the renderer is drawing historical positions.

## M6 rendering

The Pixi stage draws the frame, grid, dash trails, Echoes, enemies, player and
optional hitboxes in that order before the DOM overlay. Views are reused by
entity index. A view switches layer and shared geometry when its entity's
kind or actor slot changes. The live player is a filled ivory diamond with an
extended leading edge. Echoes are larger outlines with five colors and line
patterns, with opacity from 55% to 70% according to age. The Drifter uses a
six-sided silhouette. Hitboxes show the gameplay radius separately.

The renderer reads previous and current positions from `WorldView` and
interpolates by the fixed-step accumulator's alpha. The position follows the
presentation clock with one fixed tick of interpolation delay. Trail points
are sampled on active dash ticks, fade over a fixed eight ticks plus alpha,
and clear on round reset. Reduced motion shortens the trails to four ticks,
and Minimal hides them. Rewind
interpolates between two adjacent ring samples and selects the nearest
sample for facing, dash state and entity visibility.

Viewport changes coalesce into the next presentation callback. Pixi scales
the 1600 × 1000 world to the arena's CSS size, with automatic density and a
device-pixel-ratio cap of two. Arena coordinates stay fixed in core.

F1 shows the round tick and hash, active entities, Echoes, particles and skipped
spawns. It also shows nearest-rank p50/p95 for the latest 120 nonzero frame
intervals and the CPU times around the latest simulation step and render
submission. A browser/GPU display measurement is a separate verification step.
Hitboxes, spatial cells and trails can be toggled individually.

## M7 combat feedback

The simulation writes to a pool of 256 records. The app drains it after each
step in emission order and drains the new Echo event immediately after reset.
Overflow increments the F1 dropped-event counter. Overflow, playback and
effects are presentation state. They affect neither simulation decisions nor
the hash layout.

Full motion requests a 60 ms stop on a slice. The stop budget is 120 ms per
rolling second. Simultaneous requests share the active stop, and requests
that would exceed the budget are dropped. For each already clamped browser
frame the app integrates the stopped and slowed portions into the fixed-step
accumulator. The frame yields after the step that starts a stop. Its other
reserved whole steps are discarded. The contact pose stays on screen until
the next simulation tick.

The last cut runs a 600 ms presentation dilation at 0.25× with a short camera
zoom return. It starts after any active hit stop and holds the result card
until the effect finishes. The clear is already terminal in core. Particle
and ring pools cap live shards at 600 and rings at six, replacing the oldest
slot when a pool wraps. Shake and Echo reveal each replace their in-flight
instance. Echo reveal uses an underdamped spring in Full and a 150 ms fade in
Reduced.

**Motion and sound** is available on the title and pause screens. The
`ReducedMotionPolicy` chooses the operating-system preference in System
mode or uses the player's explicit Full, Reduced or Minimal choice. Reduced
uses thin slice rings, 30% of the shards, half the selected damage shake and
the 300 ms rewind fade. Minimal hides trails and combat effects, skips time
effects, and uses a 120 ms rewind fade. The setting leaves audio independent.
Feedback storage under `echoloop.feedback` uses schema v1 with `motion`,
`master`, `sfx`, `shake`, and `muted`. Unavailable storage leaves the controls
usable for the current session.

ZzFX is loaded on the first gesture, and `buildSamples` generates waveforms
cached as Web Audio buffers. The game opens and resumes its own context
within the gesture and closes the unused context opened by ZzFX's default
player. Sources use the game SFX gain, master gain and dynamics compressor.
Eight voices can play at once. Cuts within 30 ms share a cue. A cut within
60 simulation ticks raises the combo pitch by one semitone, capped at +12.
Sound failures leave gameplay running.

## M8 enemies and campaign

`waves.json` schema v1 contains `schemaVersion`, `rulesVersion`, `seed`,
three ordered four-wave `acts`, and `proofs`. A wave entry lists counts of
Drifter, Shield, Splitter and Sync, in that spawn order. Layout rules v1 use
the wave ID's one-based SFC32 output from the campaign seed as the seed of
the placement stream. Each generated wave retains the original seed for
replay. The simulation seeds its own hashed RNG at reset.

`campaign/tuning.json` schema v1 defines radii by kind, Shield turn blend,
Splitter offset, child radius and speed, grace and Sync window in
milliseconds, and a layout group. The latter contains placement attempts per
spawn, minimum gaps, the enemy limit, pattern distances and speeds, and
literal orbit coefficients. The existing tuning profile supplies the
canonical actor spawn and common actor/dash parameters. The app reports
invalid data paths and converts speeds and durations at load.

The generator bounds placement attempts, checks the player and enemy spawn
gaps and arena margins, and rejects excessive pattern speed or counts. It
includes potential children in the count limit. The Sync budget allows one
distinct Echo per Sync plus the live actor. The timing estimate includes
approach distance, dash cycles and additional visits for Splitters and Syncs.
Patrols move toward the next waypoint, snap on arrival and advance one
waypoint. Orbits correct radius every 60 ticks. The layout checks are
heuristics. Proof of a clear comes from a recorded replay.

Shield facing starts toward the live spawn and uses normalized lerp toward
the post-movement live player. The cut uses the attacker's start-of-tick
position against the Shield's post-movement center and facing. Dot products
of zero or greater block the cut. Accepted cuts enter the per-dash hit set.
A Sync prime counts as an accepted cut for same-tick contact precedence.
Sync expiry clears both priming fields before moving either actor or enemy.
Same-slot cuts preserve the original prime. A different slot can finish the
Sync through tick six after priming.

Splitters queue two Drifters in plus/minus order along the perpendicular of
the winning actor's dash. Every victim is destroyed before the queue is
applied. Children start at the exact offsets, drift outward and reflect on
their next movement if they spawn beyond a wall. Their six grace ticks begin
on that next tick. Rewind snapshots store each full handle with its shape,
radius and priming state so recycled indices can be scrubbed correctly.

The browser advances to the next wave after a clear and retries the same
wave after failure. A `proofs` entry has `waveId`, `seed`, `fixtureName` and
`echoes`. Golden verification checks the matching recorded campaign clear
and Echo count. That count is the wave's par for the recorded seed.
`echoloop.efficiency` v1 stores `schemaVersion`, `resultsVersion` (simulation
and layout rules versions), and `best` (lowest Echo count per seed and wave).
The result screen shows the current and personal best ranks when par exists,
with S at or below par, A one above par, and B beyond that.

## M9a shader-free visuals

The arena surface draws an 8 CSS pixel grid beneath a transparent Pixi
canvas. A static CSS vignette sits above the canvas and below the DOM HUD.
The grid breathes over 4800 ms in Full motion and stays fixed in Reduced and
Minimal. The HUD uses the existing self-hosted fonts with tabular timer,
round and wave numbers. The Full slice effect uses a double geometric ring
in the existing six-entry pool. Reduced uses the thin ring and Minimal
omits the slice effect.

The HUD timer follows the rectangular arena perimeter clockwise from the
top center. Five DOM segments use the remaining round ticks to fill their
share of the total perimeter distance. During play the timer uses the
renderer interpolation fraction. Pause and rewind use the exact tick
count. Each new round refills the timer. The danger color activates in the
last three seconds. Full eases the rail opacity over 400 ms from the round
clock. Reduced and Minimal keep the danger color steady.

Contract §21 initially blocked shaders while Feel Gate 2 was deferred.
The developer subsequently verified M4 after observing the first Echo
repeat their prior dash while they moved independently. All three recorded
M4 replays passed their outcome and hash checks.

## M9b post-processing

Post-processing uses PixiJS v8 `Filter`, `GlProgram` and
`UniformGroup` APIs on the existing WebGL renderer. An arena-sized filter
area remains stationary while its camera-transformed canvas contents move.
The DOM grid sits beneath the scene. The CSS vignette and HUD sit above it.

- Bloom reads the sharp scene and extracts and blurs highlights into a
  pooled texture at half the scene resolution per axis. The extraction
  uniforms are `uThreshold` and `uBlurRadius`. The composite
  stage uses `uBloom`, `uBloomFrame` and `uBloomStrength` to add the halo
  outside opaque silhouettes while preserving the full-resolution scene.
- Shockwave uses `uWaves` and `uWaveCount` for up to six refractions
  from the existing slice ring pool. Center, radius, amplitude,
  `uBandWidth` and the `uMaxShift` cap are in CSS pixels. It samples the
  scene after bloom.
- Rewind chromatic aberration uses `uSeparation` in CSS pixels, driven by
  the same rewind progress as the presentation snapshot. It samples red
  and blue on opposite sides of the center color and preserves
  premultiplied alpha.

`src/data/render/tuning.json` schema v1 defines `bloom` with strength,
threshold and blur radius, `shockwave` with band width, gain and shift cap,
and `rewind` with maximum color separation. The app validates these
fields and supplies the tuning to the renderer. The renderer validates
GLSL programs at startup and owns them until disposal. Rendering uses
viewport-sized filter targets at the scene resolution. The bloom pass
returns its half-resolution scratch target to Pixi's pool after compositing.
Each effect has a separate session-only F1 toggle. A shader failure falls
back to the geometric ring and rewind scrub. Reduced uses the thin ring
and rewind fade. Minimal uses its short fade. Adaptive quality and hardware
performance measurements are tracked for M11.

## M10 First-Impression path

The app enters BOOT, waits for the graphics shell and font readiness with a
1.5 s font deadline, and displays a loading indicator after 300 ms if needed.
`SceneHost` owns BOOT, TITLE, RUN, PAUSE, REWIND and RESULTS through an explicit
transition table. A new activation invalidates the old token before exit.
Scene-scoped listeners and motion abort at exit. The match state remains in
`GreyboxSession`. Input attaches on RUN entry and disposes on exit, so
ArenaDive and the menu exit overlap live input.

TITLE plays the final round of `data/attract/three-echo-attract.json` with the
same simulation, replaying three Echoes and a fourth tape for the live actor.
The authored scenario uses reserved wave ID 65536 and an independent world.
The golden reader replays all four tapes through the WaveRunner and the
developer records the fixture hash through the existing recording command.
The presentation holds the clear for 90 ticks before looping. Full motion
allows up to 8 CSS pixels of mouse parallax. Coarse pointer devices keep the
demo and show the desktop keyboard note.

The first run reads the player's physical key bindings for the initial hint.
A first cut or imminent timeout introduces recording. The first Echo gets a
brief cooperation hint and the HUD keeps a visual distinction between the
solid player and the outlined Echo. The dash HUD reads a derived cooldown
scalar from the runner. Pause resumes the same attempt. Results offer retry
or progression and both pause and results can return to TITLE.

`echoloop.settings` schema v1 stores `feedback`, `bloom`, `highContrast`,
`textScale` and `keys`. If the new key is absent, the reader migrates the
existing `echoloop.feedback` record into the current settings. Key bindings
store one or two unique physical codes per action. The native modal dialog
owns focus and rejects reserved keys or binding collisions. Storage failures
leave settings usable for the session.

The app parses `seed`, `wave`, `debug=1` and `capture=1`. Capture fixes the
seed to the campaign default and hides gameplay HUD, debug, hints and timer.
Wave selection and seed overrides stay in the app. The attract replay never
changes campaign proofs or Echo Efficiency data.
