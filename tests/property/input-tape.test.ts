import fc from 'fast-check';
import { expect, it } from 'vitest';
import { InputTape, TapeError } from '../../src/core/replay/input-tape';
import { TapeCodec } from '../../src/core/replay/tape-codec';
import { ROUND_TICKS } from '../../src/core/time';

const inputFrame = fc.integer({ min: 0, max: 31 });
const outOfRangeFrame = fc.integer({ min: 32, max: 255 });

it('round-trips held bitfields and canonicalizes their runs', () => {
  const frames = fc.oneof(
    fc.array(inputFrame, { maxLength: ROUND_TICKS }),
    fc
      .array(fc.tuple(inputFrame, fc.integer({ min: 1, max: ROUND_TICKS })), {
        maxLength: 10,
      })
      .map((runs) =>
        runs
          .flatMap(([frame, count]) => Array<number>(count).fill(frame))
          .slice(0, ROUND_TICKS),
      ),
  );
  fc.assert(
    fc.property(frames, (original) => {
      const encoded = TapeCodec.encode(new InputTape(original));
      const decoded = TapeCodec.decode(encoded);
      expect(
        Array.from({ length: decoded.length }, (_, tick) => decoded.at(tick)),
      ).toEqual(original);
      expect(TapeCodec.encode(decoded)).toBe(encoded);
    }),
    { numRuns: 200 },
  );
});

it('rejects an invalid byte in any run even when the tape length is valid', () => {
  fc.assert(
    fc.property(
      outOfRangeFrame,
      fc.integer({ min: 1, max: ROUND_TICKS }),
      (frame, length) => {
        const bytes = Buffer.from([
          1,
          length & 255,
          length >>> 8,
          frame,
          length & 255,
          length >>> 8,
        ]);
        expect(() => TapeCodec.decode(bytes.toString('base64url'))).toThrow(
          TapeError,
        );
      },
    ),
  );
});
