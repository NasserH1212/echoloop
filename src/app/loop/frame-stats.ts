const WINDOW = 120;

export class FrameStats {
  private readonly samples = new Float64Array(WINDOW);
  private readonly sorted = new Float64Array(WINDOW);
  private count = 0;
  private cursor = 0;
  private stepMs = 0;
  private renderMs = 0;

  get sampleCount(): number {
    return this.count;
  }

  reset(): void {
    this.count = 0;
    this.cursor = 0;
    this.stepMs = 0;
    this.renderMs = 0;
  }

  recordStep(ms: number): void {
    this.stepMs = ms;
  }

  recordFrame(intervalMs: number, renderMs: number): void {
    this.renderMs = renderMs;
    if (intervalMs <= 0 || !Number.isFinite(intervalMs)) return;
    this.samples[this.cursor] = intervalMs;
    this.cursor = (this.cursor + 1) % WINDOW;
    this.count = Math.min(this.count + 1, WINDOW);
  }

  snapshot() {
    const ordered = this.sorted.subarray(0, this.count);
    ordered.set(this.samples.subarray(0, this.count));
    ordered.sort();
    return {
      p50: ordered[Math.ceil(this.count * 0.5) - 1],
      p95: ordered[Math.ceil(this.count * 0.95) - 1],
      stepMs: this.stepMs,
      renderMs: this.renderMs,
    };
  }
}
