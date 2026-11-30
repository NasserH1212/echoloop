import type { Scene } from '../core/types';

export const SCENE_TRANSITIONS = {
  boot: ['title'],
  title: ['run'],
  run: ['pause', 'rewind', 'results'],
  pause: ['run', 'title'],
  rewind: ['run'],
  results: ['run', 'title'],
} as const;
export type SceneName = keyof typeof SCENE_TRANSITIONS;

export class SceneHost {
  private readonly scenes: Readonly<Record<SceneName, Scene>>;
  private current: SceneName | undefined;
  private version = 0;

  constructor(scenes: Readonly<Record<SceneName, Scene>>) {
    this.scenes = scenes;
  }

  get name(): SceneName | undefined {
    return this.current;
  }

  activate(next: SceneName): void {
    if (this.current === next) return;
    const allowed: readonly SceneName[] = this.current
      ? SCENE_TRANSITIONS[this.current]
      : ['boot'];
    if (!allowed.includes(next)) {
      const message = `Invalid scene transition ${this.current ?? 'unmounted'} → ${next}.`;
      if (import.meta.env.DEV) throw new Error(message);
      console.error(message);
      return;
    }
    const token = ++this.version;
    if (this.current) this.scenes[this.current].exit();
    this.current = next;
    this.scenes[next].enter({
      token,
      isCurrent: (candidate) => candidate === this.version,
    });
  }

  update(delta: number, alpha: number): void {
    if (this.current) this.scenes[this.current].update(delta, alpha);
  }

  dispose(): void {
    this.version++;
    if (this.current) this.scenes[this.current].exit();
    this.current = undefined;
  }
}
