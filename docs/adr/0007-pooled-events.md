# Use one-way pooled simulation events

## Status

Accepted.

## Context

Presentation responds to cuts and wave outcomes without changing authoritative decisions.

## Decision

Use a fixed-capacity queue with ordered emission, read-only consumers and overflow accounting.

## Alternatives

Sim-side callbacks would couple rendering or audio to authoritative updates. Per-event allocations would grow during a burst.

## Consequences

Consumer order and overflow are visible and the event stream can drive several presentation systems.

## Risks

A consumer can retain a borrowed event past the drain or miss an overflowed notification.

## Validation

Run event ordering and pool capacity tests. [Event pool](../../src/core/events/event-pool.ts)
