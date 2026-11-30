import type { FrameStats } from './frame-stats';

export const FRAME_BUDGET_MS = 16.7;
const POLL_MS = 250;
const DOWNGRADE_MS = 2000;
const RESTORE_MS = 6000;
const RESTORE_FRAME_MS = 15;

export class AdaptiveQuality {
  private sampleMs = 0;
  private sustainedMs = 0;
  private reduced = false;

  get low(): boolean {
    return this.reduced;
  }

  resetTiming(): void {
    this.sampleMs = this.sustainedMs = 0;
  }

  observe(intervalMs: number, stats: FrameStats): boolean {
    if (intervalMs <= 0 || !Number.isFinite(intervalMs)) return false;
    this.sampleMs += intervalMs;
    if (this.sampleMs < POLL_MS) return false;
    const observedMs = this.sampleMs;
    this.sampleMs = 0;
    if (stats.sampleCount < 8) return false;
    const p95 = stats.snapshot().p95!;
    const qualifies = this.reduced
      ? p95 <= RESTORE_FRAME_MS
      : p95 > FRAME_BUDGET_MS;
    this.sustainedMs = qualifies ? this.sustainedMs + observedMs : 0;
    if (this.sustainedMs < (this.reduced ? RESTORE_MS : DOWNGRADE_MS))
      return false;
    this.reduced = !this.reduced;
    this.sustainedMs = 0;
    return true;
  }
}
