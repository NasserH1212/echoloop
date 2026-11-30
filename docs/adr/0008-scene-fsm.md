# Model the browser lifecycle with a scene FSM

## Status

Accepted.

## Context

Boot, title, pause, rewind and results own different focus, listeners and motions.

## Decision

Use an explicit transition table, activation tokens and scene-scoped listeners. Keep match state in its own session.

## Alternatives

Independent boolean visibility flags could express contradictory active scenes.

## Consequences

Each scene has deterministic enter and exit behavior.

## Risks

A late callback could mutate an inactive scene or leave input bound.

## Validation

Run token invalidation and browser focus tests. [Scene host](../../src/app/scene-host.ts)
