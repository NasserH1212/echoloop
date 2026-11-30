# Use a hand-written structure-of-arrays ECS

## Status

Accepted.

## Context

A round reset must reproduce entity identity, stores and iteration exactly.

## Decision

Use fixed-capacity typed arrays and generational integer handles. Retire slots when their generation reaches its limit.

## Alternatives

Object-per-entity storage and a third-party ECS would add behavior outside the locked layout.

## Consequences

Store order is reviewable and hash coverage is explicit.

## Risks

An omitted store or stale entity handle can corrupt replay.

## Validation

Run allocator, stale-ID and hash tests. [World](../../src/core/ecs/world.ts) · [Pool](../../src/core/ecs/entity-pool.ts)
