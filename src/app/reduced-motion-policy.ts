export type MotionLevel = 'full' | 'reduced' | 'minimal';
export type MotionPreference = MotionLevel | 'system';

export class ReducedMotionPolicy {
  private systemReduced: boolean;
  private preference: MotionPreference;

  constructor(systemReduced: boolean, preference: MotionPreference = 'system') {
    this.systemReduced = systemReduced;
    this.preference = preference;
  }

  get level(): MotionLevel {
    if (this.preference !== 'system') return this.preference;
    return this.systemReduced ? 'reduced' : 'full';
  }

  apply(systemReduced: boolean, preference: MotionPreference): void {
    this.systemReduced = systemReduced;
    this.preference = preference;
  }
}
