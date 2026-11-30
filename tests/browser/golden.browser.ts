import { describe, expect, inject, it } from 'vitest';
import { replayFixture } from '../golden/replay';

describe('browser golden replays', () => {
  const replays = inject('browserReplays');
  const requireRecorded = inject('requireRecordedHashes');
  it.each(
    replays.map(({ fixture, nodeHash }) => ({
      name: fixture.name,
      fixture,
      nodeHash,
    })),
  )('matches Node and the recorded hash for $name', ({ fixture, nodeHash }) => {
    expect(replayFixture(fixture)).toBe(nodeHash);
    if (requireRecorded) {
      expect(
        fixture.expectedHash,
        `UNRECORDED: ${fixture.name}`,
      ).not.toBeNull();
    }
  });
});
