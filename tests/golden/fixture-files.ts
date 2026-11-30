import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GREYBOX_SIM_VERSION } from '../../src/app/load-greybox';
import { parseFixture } from './replay';

const GREYBOX_FILES = new Set([
  'first-echo-clear.json',
  'round-timeout.json',
  'six-rounds-failed.json',
]);

export function readFixtureFiles() {
  const directory = fileURLToPath(new URL('./fixtures/', import.meta.url));
  const attract = fileURLToPath(
    new URL('../../src/data/attract/', import.meta.url),
  );
  const proofs = fileURLToPath(
    new URL('../../src/data/proofs/', import.meta.url),
  );
  return [directory, attract, proofs].flatMap((folder) =>
    readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
      .map((entry) => entry.name)
      .sort()
      .map((name) => {
        const path = join(folder, name);
        const source = readFileSync(path, 'utf8');
        const data: unknown = JSON.parse(source);
        return {
          name,
          path,
          source,
          proof: folder === proofs,
          fixture: parseFixture(
            data,
            GREYBOX_FILES.has(name) ? GREYBOX_SIM_VERSION : undefined,
          ),
        };
      }),
  );
}
