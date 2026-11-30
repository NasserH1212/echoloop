import { msToTicks, ROUND_TICKS, TICK_RATE } from '../core/time';

export function record(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new TypeError(`${path}: expected an object.`);
  return value as Record<string, unknown>;
}

export function numberIn(
  value: unknown,
  path: string,
  low: number,
  high: number,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < low ||
    value > high
  ) {
    throw new RangeError(
      `${path}: expected a finite number in [${low}, ${high}].`,
    );
  }
  return value;
}

export function integerIn(
  value: unknown,
  path: string,
  low: number,
  high: number,
): number {
  const result = numberIn(value, path, low, high);
  if (!Number.isInteger(result))
    throw new RangeError(`${path}: expected an integer.`);
  return result;
}

export function duration(value: unknown, path: string): number {
  return msToTicks(numberIn(value, path, 1, (ROUND_TICKS * 1000) / TICK_RATE));
}

export function seedAt(value: unknown, path: string): number {
  return integerIn(value, path, -2147483648, 0xffffffff);
}
