import type { TestProject } from 'vitest/node';
import type { ReplayFixture } from '../../src/app/replay-fixture';
import { readFixtureFiles } from '../golden/fixture-files';
import { replayFixture } from '../golden/replay';

interface BrowserReplay {
  readonly fixture: ReplayFixture;
  readonly nodeHash: string;
}

declare module 'vitest' {
  interface ProvidedContext {
    browserReplays: readonly BrowserReplay[];
    requireRecordedHashes: boolean;
  }
}

export function setup(project: TestProject): void {
  project.provide(
    'browserReplays',
    readFixtureFiles().map(({ fixture }) => ({
      fixture,
      nodeHash: replayFixture(fixture),
    })),
  );
  project.provide('requireRecordedHashes', Boolean(process.env.CI));
}
