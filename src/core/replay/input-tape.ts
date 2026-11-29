import { ROUND_TICKS } from '../time';
import type { InputFrame, InputSource, Tick } from '../types';

export const TAPE_VERSION = 1;

export type TapeErrorCode =
  'malformed' | 'truncated' | 'oversized' | 'unsupported-version';

export class TapeError extends Error {
  override readonly name = 'TapeError';
  readonly code: TapeErrorCode;

  constructor(code: TapeErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

function validateFrame(frame: number | undefined): asserts frame is InputFrame {
  if (
    frame === undefined ||
    !Number.isInteger(frame) ||
    frame < 0 ||
    frame > 31
  )
    throw new TapeError(
      'malformed',
      'A tape frame must be an integer from 0 to 31.',
    );
}

export class InputTape {
  readonly #frames: Uint8Array;

  constructor(frames: ArrayLike<InputFrame>) {
    const length = frames.length;
    if (!Number.isInteger(length) || length < 0)
      throw new TapeError('malformed', 'Invalid tape length.');
    if (length > ROUND_TICKS)
      throw new TapeError('oversized', 'Tape exceeds the round length.');
    this.#frames = new Uint8Array(length);
    for (let i = 0; i < length; i++) {
      const frame = frames[i];
      validateFrame(frame);
      this.#frames[i] = frame;
    }
    Object.freeze(this);
  }

  get length(): number {
    return this.#frames.length;
  }

  at(tick: Tick): InputFrame | undefined {
    return this.#frames[tick];
  }
}

export class InputRecorder {
  private readonly frames = new Uint8Array(ROUND_TICKS);
  private length = 0;

  record(frame: InputFrame): void {
    validateFrame(frame);
    if (this.length === ROUND_TICKS)
      throw new TapeError(
        'oversized',
        'Recorder has reached the round length.',
      );
    this.frames[this.length++] = frame;
  }

  finish(): InputTape {
    return new InputTape(this.frames.subarray(0, this.length));
  }

  reset(): void {
    this.length = 0;
  }
}

export class TapePlayer implements InputSource {
  private readonly tape: InputTape;

  constructor(tape: InputTape) {
    this.tape = tape;
  }

  frameAt(tick: Tick): InputFrame {
    return this.tape.at(tick) ?? 0;
  }
}
