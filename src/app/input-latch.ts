import type { InputFrame } from '../core/types';

export { INPUT_BIT } from '../core/types';
export type { InputFrame } from '../core/types';

export class InputLatch {
  private pressed = 0;

  press(frame: InputFrame): void {
    this.pressed |= frame;
  }

  sample(held: InputFrame): InputFrame {
    const frame = held | this.pressed;
    this.clear();
    return frame;
  }

  clear(): void {
    this.pressed = 0;
  }
}
