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
Resuming preserves the tick count and starts with a fresh timestamp. Window
blur handling belongs to the later gameplay milestones.

The bottom-left DOM readout samples completed steps and presentation frames
in a rolling one-second window at millisecond resolution. The preallocated
ring records multiple callbacks within one millisecond. It expires old slots
by timestamp, including after long pauses. A string is built at most every
250 ms and the DOM changes only when the displayed values change. In graphics
fallback FPS counts presentation callbacks driving the DOM. The readout is
visible by default through M1 and moves behind the debug flag in M10.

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
disposal clear the held and latched input. The landing page has no RUN owner.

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
