# Constrain authoritative arithmetic

## Status

Accepted.

## Context

Replays must agree across JavaScript engines.

## Decision

Store continuous state in Float64 and restrict authoritative arithmetic to the documented exact operations. Use literal rotation coefficients in data.

## Alternatives

General-purpose trigonometry simplifies orbit code and introduces engine-dependent approximation.

## Consequences

The allowed operations can be checked statically and the raw floating-point state can be hashed.

## Risks

New code can introduce hidden precision or byte-order differences.

## Validation

Run the purity lint fixture and compare each browser replay against Node. [Numeric policy](../determinism.md)
