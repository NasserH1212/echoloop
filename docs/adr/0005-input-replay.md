# Record inputs for Echoes

## Status

Accepted.

## Context

The game needs reusable runs in which Echoes can interact with the current world.

## Decision

Record a validated input bitfield per tick and replay through normal actor movement. Store immutable RLE-encoded tapes.

## Alternatives

Position recording simplifies playback and would require a separate interaction system to reconstruct dash events.

## Consequences

Echoes share the live movement implementation and a compact tape format.

## Risks

An input latch, encoding or reset change could alter the recorded path.

## Validation

Run codec properties and replay outcomes in the browser matrix. [Tape codec](../../src/core/replay/tape-codec.ts)
