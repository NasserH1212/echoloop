# Keep the MVP on the main thread

## Status

Accepted.

## Context

The simulation is bounded, and the MVP needs a reproducible baseline with minimal coordination.

## Decision

Run the simulation and presentation on the main thread with fixed budgets.

## Alternatives

Workers and shared buffers would require state mirroring and intra-frame synchronization outside the MVP contract.

## Consequences

State ownership is local and replay has one synchronous path.

## Risks

Heavy presentation may exceed the frame budget on some hardware.

## Validation

Measure frame intervals and adaptive quality on the reference desktop. [Performance](../performance.md)
