import { ROUND_TICKS } from '../time';
import { InputTape, TAPE_VERSION, TapeError } from './input-tape';

const HEADER_BYTES = 3;
const RUN_BYTES = 3;
const MAX_BYTES = HEADER_BYTES + ROUND_TICKS * RUN_BYTES;
export const MAX_TAPE_ENCODED_LENGTH = Math.ceil((MAX_BYTES * 4) / 3);

function encodeBase64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export const TapeCodec = {
  encode(tape: InputTape): string {
    const bytes = new Uint8Array(HEADER_BYTES + tape.length * RUN_BYTES);
    const view = new DataView(bytes.buffer);
    view.setUint8(0, TAPE_VERSION);
    view.setUint16(1, tape.length, true);
    let offset = HEADER_BYTES;
    for (let tick = 0; tick < tape.length;) {
      const frame = tape.at(tick)!;
      const start = tick++;
      while (tick < tape.length && tape.at(tick) === frame) tick++;
      view.setUint8(offset, frame);
      view.setUint16(offset + 1, tick - start, true);
      offset += RUN_BYTES;
    }
    return encodeBase64url(bytes.subarray(0, offset));
  },

  decode(encoded: unknown): InputTape {
    if (typeof encoded !== 'string')
      throw new TapeError('malformed', 'Expected a base64url string.');
    if (encoded.length > MAX_TAPE_ENCODED_LENGTH)
      throw new TapeError('oversized', 'Encoded tape exceeds its size limit.');
    if (/[^A-Za-z0-9_-]/.test(encoded) || encoded.length % 4 === 1)
      throw new TapeError('malformed', 'Expected unpadded base64url.');
    const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (character) =>
      character.charCodeAt(0),
    );
    if (encodeBase64url(bytes) !== encoded)
      throw new TapeError('malformed', 'Nonzero base64url padding bits.');
    if (bytes.length < HEADER_BYTES)
      throw new TapeError('truncated', 'Incomplete tape header.');
    if (bytes[0] !== TAPE_VERSION)
      throw new TapeError(
        'unsupported-version',
        'Unsupported tape version: re-record required.',
      );

    const view = new DataView(bytes.buffer);
    const length = view.getUint16(1, true);
    if (length > ROUND_TICKS)
      throw new TapeError('oversized', 'Tape exceeds the round length.');
    if ((bytes.length - HEADER_BYTES) % RUN_BYTES !== 0)
      throw new TapeError('truncated', 'Incomplete tape run.');

    const frames = new Uint8Array(length);
    let written = 0;
    let previous = -1;
    for (
      let offset = HEADER_BYTES;
      offset < bytes.length;
      offset += RUN_BYTES
    ) {
      const frame = view.getUint8(offset);
      const count = view.getUint16(offset + 1, true);
      if (
        frame > 31 ||
        frame === previous ||
        count === 0 ||
        count > length - written
      )
        throw new TapeError('malformed', 'Invalid or noncanonical tape run.');
      frames.fill(frame, written, written + count);
      written += count;
      previous = frame;
    }
    if (written !== length)
      throw new TapeError(
        'truncated',
        'Tape ends before the declared tick count.',
      );
    return new InputTape(frames);
  },
};
