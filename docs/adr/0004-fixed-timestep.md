# Use a fixed 60 Hz simulation step

## Status

Accepted.

## Context

Rendering runs at the display cadence while input tapes index authoritative ticks.

## Decision

Use a fixed-step accumulator with a bounded number of steps per callback and interpolate borrowed views.

## Alternatives

Building movement from the elapsed frame delta would couple replay to the display schedule.

## Consequences

Rendering and simulation cadence can vary independently. Long stalls shed excess elapsed time.

## Risks

Incorrect rebasing on focus changes could introduce a catch-up burst.

## Validation

Run fixed-step, clock and refresh-cadence tests. [Game loop](../../src/app/loop/game-loop.ts)
