import { parseGameSettings } from '../app/game-settings';
import type { GameSettings } from '../app/game-settings';
import {
  DEFAULT_BINDINGS,
  KEY_ACTIONS,
  keyLabel,
  remap,
} from '../app/key-bindings';
import type { KeyAction } from '../app/key-bindings';

type Field =
  | 'motion-level'
  | 'master-volume'
  | 'sfx-volume'
  | 'shake-strength'
  | 'mute'
  | 'bloom'
  | 'high-contrast'
  | 'text-scale';
const KEY_SLOTS = [0, 1] as const;

export class SettingsPanel {
  private readonly dialog: HTMLDialogElement;
  private readonly status: HTMLElement;
  private readonly buttons: {
    button: HTMLButtonElement;
    action: KeyAction;
    slot: 0 | 1;
  }[] = [];
  private readonly read: () => GameSettings;
  private readonly apply: (settings: GameSettings) => void;
  private pending: (typeof this.buttons)[number] | undefined;
  private scope: AbortController | undefined;

  constructor(
    dialog: HTMLDialogElement,
    read: () => GameSettings,
    apply: (settings: GameSettings) => void,
  ) {
    this.dialog = dialog;
    this.read = read;
    this.apply = apply;
    this.status = dialog.querySelector('#key-status')!;
    const group = dialog.querySelector('#key-bindings')!;
    for (const action of KEY_ACTIONS) {
      const row = document.createElement('div');
      const name = document.createElement('span');
      name.textContent =
        action === 'Dash' ? action : `Move ${action.toLowerCase()}`;
      row.append(name);
      for (const slot of KEY_SLOTS) {
        const button = document.createElement('button');
        button.type = 'button';
        row.append(button);
        this.buttons.push({ button, action, slot });
      }
      group.append(row);
    }
  }

  open(): void {
    if (this.dialog.open) return;
    this.refresh();
    this.dialog.showModal();
    this.scope?.abort();
    this.scope = new AbortController();
    const { signal } = this.scope;
    for (const binding of this.buttons) {
      binding.button.addEventListener(
        'click',
        () => {
          this.pending = binding;
          this.status.textContent = 'Press a new key, or Esc to cancel.';
        },
        { signal },
      );
    }
    this.dialog.querySelector('#reset-keys')!.addEventListener(
      'click',
      () => {
        this.apply({ ...this.read(), keys: DEFAULT_BINDINGS });
        this.refresh('Default keys restored.');
      },
      { signal },
    );
    this.dialog.addEventListener('change', () => this.readControls(), {
      signal,
    });
    this.dialog.addEventListener('keydown', (event) => this.captureKey(event), {
      signal,
    });
    this.dialog.addEventListener(
      'close',
      () => {
        this.scope?.abort();
        this.refresh();
      },
      { signal },
    );
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
  }

  private field<T extends HTMLInputElement | HTMLSelectElement>(
    name: Field,
  ): T {
    return this.dialog.querySelector<T>(`#${name}`)!;
  }

  private refresh(message = ''): void {
    const settings = this.read();
    const { feedback } = settings;
    this.pending = undefined;
    this.status.textContent = message;
    this.field('motion-level').value = feedback.motion;
    this.field('master-volume').value = String(
      Math.round(feedback.master * 100),
    );
    this.field('sfx-volume').value = String(Math.round(feedback.sfx * 100));
    this.field('shake-strength').value = String(
      Math.round(feedback.shake * 100),
    );
    this.field<HTMLInputElement>('mute').checked = feedback.muted;
    this.field<HTMLInputElement>('bloom').checked = settings.bloom;
    this.field<HTMLInputElement>('high-contrast').checked =
      settings.highContrast;
    this.field('text-scale').value = String(settings.textScale);
    for (const { button, action, slot } of this.buttons) {
      const code = settings.keys[action][slot];
      const label = code ? keyLabel(code) : 'Set';
      button.textContent = label;
      button.setAttribute(
        'aria-label',
        `${action} ${slot === 0 ? 'primary' : 'alternate'} key, ${label}`,
      );
    }
  }

  private readControls(): void {
    const previous = this.read();
    this.apply(
      parseGameSettings({
        ...previous,
        feedback: {
          schemaVersion: 1,
          motion: this.field('motion-level').value,
          master:
            this.field<HTMLInputElement>('master-volume').valueAsNumber / 100,
          sfx: this.field<HTMLInputElement>('sfx-volume').valueAsNumber / 100,
          shake:
            this.field<HTMLInputElement>('shake-strength').valueAsNumber / 100,
          muted: this.field<HTMLInputElement>('mute').checked,
        },
        bloom: this.field<HTMLInputElement>('bloom').checked,
        highContrast: this.field<HTMLInputElement>('high-contrast').checked,
        textScale: Number(this.field('text-scale').value),
      }),
    );
  }

  private captureKey(event: KeyboardEvent): void {
    if (!this.pending) return;
    if (event.code === 'Tab') {
      this.refresh();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat || event.code === 'Enter') return;
    if (event.code === 'Escape') {
      this.refresh('Key change cancelled.');
      return;
    }
    const { action, slot } = this.pending;
    const settings = this.read();
    const keys = remap(settings.keys, action, slot, event.code);
    if (!keys) {
      this.status.textContent =
        'Choose an unused letter, number, arrow, Space or Shift.';
      return;
    }
    this.apply({ ...settings, keys });
    this.refresh(`${action} set to ${keyLabel(event.code)}.`);
  }
}
