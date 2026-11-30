# Keep time effects in presentation

## Status

Accepted.

## Context

Cuts and rewind should feel distinct while preserving the recorded tick sequence.

## Decision

Integrate hit stop and slowdown into the application clock. Render rewind from sampled views and restore the match through WaveRunner.

## Alternatives

Recording wall-clock inputs or scaling authoritative physics would couple tape outcome to feel tuning.

## Consequences

Visual tuning and motion preferences can change wall-clock presentation without changing the tape.

## Risks

Incorrect clock rebasing may introduce a skipped or accelerated presentation interval.

## Validation

Run hit-stop budget and golden replay tests. [Combat clock](../../src/app/combat-clock.ts) · [Rewind history](../../src/app/rewind-history.ts)
