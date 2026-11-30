# Keep round and wave lifecycle in WaveRunner

## Status

Accepted.

## Context

Timeout, clear, failure, recording and canonical rewind must follow one order.

## Decision

The WaveRunner owns the authoritative round and invokes reset after a finalized timeout. Presentation tracks its own rewind clock.

## Alternatives

Separate round owners for replay and app would duplicate outcome logic.

## Consequences

Golden fixtures and normal play feed the same runner.

## Risks

Off-by-one expiry or partial reset can affect a later round.

## Validation

Run timeout, final tick, outcome and reset tests. [WaveRunner](../../src/core/sim/wave-runner.ts)
