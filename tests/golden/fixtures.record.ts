import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import waves from '../../src/data/waves.json';
import { readFixtureFiles } from './fixture-files';
import { replayFixture } from './replay';

interface RegisteredProof {
  readonly waveId: number;
  readonly seed: number;
  readonly fixtureName: string;
  readonly echoes: number;
}

function replaceFile(
  path: string,
  name: string,
  source: string,
  update: string,
): void {
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, update, { encoding: 'utf8', flag: 'wx' });
  try {
    if (readFileSync(path, 'utf8') !== source)
      throw new Error(
        `${name} changed while recording. Run the recorder again.`,
      );
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
}

it('records only null expectedHash values after validating every replay', () => {
  const files = readFixtureFiles();
  expect(files.length).toBeGreaterThanOrEqual(3);
  const proofs: RegisteredProof[] = [...waves.proofs];
  const changes = files.flatMap(({ path, name, source, fixture, proof }) => {
    const digest = replayFixture(fixture);
    if (proof) {
      expect(fixture.expectedOutcome).toBe('cleared');
      const expected = {
        waveId: fixture.waveId,
        seed: fixture.seed >>> 0,
        fixtureName: name,
        echoes: fixture.rounds.length - 1,
      };
      const previous = proofs.find(
        ({ waveId, seed }) =>
          waveId === expected.waveId && seed === expected.seed,
      );
      if (previous) expect(previous).toEqual(expected);
      else proofs.push(expected);
    }
    if (fixture.expectedHash !== null) return [];
    const matches = source.match(/"expectedHash"\s*:\s*null\b/g);
    if (matches?.length !== 1)
      throw new Error(`${name}: expected exactly one null expectedHash.`);
    const update = source.replace(
      /("expectedHash"\s*:\s*)null\b/,
      `$1"${digest}"`,
    );
    return [{ path, name, source, update }];
  });
  for (const { path, name, source, update } of changes) {
    replaceFile(path, name, source, update);
    console.info(`RECORDED: ${name}`);
  }
  if (proofs.length !== waves.proofs.length) {
    const path = fileURLToPath(
      new URL('../../src/data/waves.json', import.meta.url),
    );
    const source = readFileSync(path, 'utf8');
    const current = JSON.parse(source) as typeof waves;
    expect(current).toEqual(waves);
    const update = {
      ...current,
      proofs: proofs.sort((a, b) => a.waveId - b.waveId || a.seed - b.seed),
    };
    replaceFile(
      path,
      'waves.json',
      source,
      JSON.stringify(update, null, 2) + '\n',
    );
    console.info(`Registered ${proofs.length} verified campaign pars.`);
  }
  console.info(
    `${changes.length} recorded. ${files.length - changes.length} existing hashes preserved.`,
  );
});
