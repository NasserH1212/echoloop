import { expect, it } from 'vitest';
import {
  InputRecorder,
  InputTape,
  TapeError,
  TapePlayer,
} from '../../src/core/replay/input-tape';
import type { TapeErrorCode } from '../../src/core/replay/input-tape';
import {
  MAX_TAPE_ENCODED_LENGTH,
  TapeCodec,
} from '../../src/core/replay/tape-codec';
import { ROUND_TICKS } from '../../src/core/time';

const pack = (...bytes: number[]) => Buffer.from(bytes).toString('base64url');

it('encodes the locked byte layout with little-endian 16-bit counts', () => {
  const frames = [...new Uint8Array(258).fill(16), 31, 31];
  const encoded = pack(1, 4, 1, 16, 2, 1, 31, 2, 0);
  expect(TapeCodec.encode(new InputTape(frames))).toBe(encoded);
  const tape = TapeCodec.decode(encoded);
  expect(
    Array.from({ length: tape.length }, (_, tick) => tape.at(tick)),
  ).toEqual(frames);
});

it('supports an empty tape and the largest possible encoded tape', () => {
  const empty = new InputTape([]);
  expect(TapeCodec.encode(empty)).toBe(pack(1, 0, 0));
  expect(TapeCodec.decode(pack(1, 0, 0)).length).toBe(0);
  const full = new InputTape(
    Array.from({ length: ROUND_TICKS }, (_, tick) => tick % 32),
  );
  const encoded = TapeCodec.encode(full);
  expect(encoded.length).toBe(4804);
  expect(encoded.length).toBe(MAX_TAPE_ENCODED_LENGTH);
  const player = new TapePlayer(TapeCodec.decode(encoded));
  expect(player.frameAt(ROUND_TICKS - 1)).toBe((ROUND_TICKS - 1) % 32);
});

it('copies source storage and keeps finished recordings independent of recorder reuse', () => {
  const source = Uint8Array.of(8, 8, 16);
  const tape = new InputTape(source);
  source.fill(0);
  const player = new TapePlayer(tape);
  expect(player.frameAt(2)).toBe(16);
  expect(player.frameAt(0)).toBe(8);
  for (const tick of [-1, 3, 1.5, NaN, Infinity])
    expect(player.frameAt(tick)).toBe(0);

  const recorder = new InputRecorder();
  recorder.record(31);
  const first = recorder.finish();
  recorder.record(4);
  const second = recorder.finish();
  recorder.reset();
  recorder.record(16);
  expect(first.length).toBe(1);
  expect(first.at(0)).toBe(31);
  expect(second.length).toBe(2);
  expect(second.at(1)).toBe(4);
  expect(recorder.finish().at(0)).toBe(16);
});

it('rejects bad frames before coercion or recorder mutation', () => {
  const recorder = new InputRecorder();
  for (const frame of [-1, 32, 256, 1.5, NaN, Infinity]) {
    expect(() => new InputTape([frame])).toThrow(TapeError);
    expect(() => recorder.record(frame)).toThrow(TapeError);
  }
  expect(() => new InputTape(Array<number>(1))).toThrow(TapeError);
  expect(recorder.finish().length).toBe(0);
  for (let tick = 0; tick < ROUND_TICKS; tick++) recorder.record(31);
  expect(() => recorder.record(0)).toThrow(
    expect.objectContaining({ code: 'oversized' }),
  );
  expect(recorder.finish().at(ROUND_TICKS - 1)).toBe(31);
  expect(() => new InputTape(new Uint8Array(ROUND_TICKS + 1))).toThrow(
    expect.objectContaining({ code: 'oversized' }),
  );
});

const cases: ReadonlyArray<readonly [string, string, TapeErrorCode]> = [
  ['padding', 'AQAA=', 'malformed'],
  ['whitespace', 'AQAA\n', 'malformed'],
  ['standard base64 symbols', 'AQ+/', 'malformed'],
  ['impossible base64 length', 'A', 'malformed'],
  ['nonzero padding bits', 'AR', 'malformed'],
  ['missing header', '', 'truncated'],
  ['partial header', pack(1, 0), 'truncated'],
  ['unknown version', pack(2, 0, 0), 'unsupported-version'],
  ['too many declared ticks', pack(1, 177, 4), 'oversized'],
  [
    'too many encoded characters',
    'A'.repeat(MAX_TAPE_ENCODED_LENGTH + 1),
    'oversized',
  ],
  ['partial run', pack(1, 1, 0, 31, 1), 'truncated'],
  ['too few expanded ticks', pack(1, 2, 0, 31, 1, 0), 'truncated'],
  ['out-of-range frame', pack(1, 1, 0, 32, 1, 0), 'malformed'],
  ['zero-length run', pack(1, 1, 0, 31, 0, 0), 'malformed'],
  ['run longer than remaining ticks', pack(1, 1, 0, 31, 2, 0), 'malformed'],
  [
    'run appended after declared length',
    pack(1, 1, 0, 31, 1, 0, 16, 1, 0),
    'malformed',
  ],
  ['adjacent equal runs', pack(1, 2, 0, 31, 1, 0, 31, 1, 0), 'malformed'],
];

it.each(cases)('rejects %s with a typed error', (_, encoded, code) => {
  expect(() => TapeCodec.decode(encoded)).toThrow(TapeError);
  expect(() => TapeCodec.decode(encoded)).toThrow(
    expect.objectContaining({ code }),
  );
});

it('rejects a non-string serialized tape with a typed error', () => {
  for (const input of [null, undefined, 0, ['AQAA']])
    expect(() => TapeCodec.decode(input)).toThrow(
      expect.objectContaining({ name: 'TapeError', code: 'malformed' }),
    );
});

it('tells fixture owners to re-record an unsupported tape version', () => {
  expect(() => TapeCodec.decode(pack(2, 0, 0))).toThrow('re-record required');
});
