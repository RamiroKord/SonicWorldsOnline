// Input sampling. Produces one InputFrame of raw button states per tick;
// the Player turns it into the original engine's 0/1/2 (none/pressed/held)
// encoding.

export interface InputFrame {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  action: boolean;
  action2: boolean;
  action3: boolean;
  pause: boolean;
}

export const emptyFrame = (): InputFrame => ({
  left: false,
  right: false,
  up: false,
  down: false,
  action: false,
  action2: false,
  action3: false,
  pause: false,
});

type Button = keyof InputFrame;

/** Default bindings (KeyboardEvent.code). Matches project.godot: arrows + Z/X/C. */
export const DEFAULT_KEYS: Record<string, Button> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  KeyA: 'left',
  KeyD: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyZ: 'action',
  Space: 'action',
  KeyX: 'action2',
  KeyC: 'action3',
  Enter: 'pause',
  Escape: 'pause',
};

export class InputSource {
  private keys = new Set<Button>();
  private readonly onDown = (e: KeyboardEvent) => this.key(e, true);
  private readonly onUp = (e: KeyboardEvent) => this.key(e, false);
  private readonly onBlur = () => this.keys.clear();

  constructor(
    private readonly target: Window = window,
    private readonly bindings: Record<string, Button> = DEFAULT_KEYS,
  ) {
    target.addEventListener('keydown', this.onDown);
    target.addEventListener('keyup', this.onUp);
    target.addEventListener('blur', this.onBlur);
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onDown);
    this.target.removeEventListener('keyup', this.onUp);
    this.target.removeEventListener('blur', this.onBlur);
  }

  private key(e: KeyboardEvent, down: boolean): void {
    // Leave typing in form fields alone.
    const el = e.target as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
    const button = this.bindings[e.code];
    if (!button) return;
    e.preventDefault();
    if (down) this.keys.add(button);
    else this.keys.delete(button);
  }

  /** Current state of keyboard and the first connected gamepad. */
  sample(): InputFrame {
    const f = emptyFrame();
    for (const k of this.keys) f[k] = true;

    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = Array.from(pads).find((p) => p && p.connected);
    if (pad) {
      const b = (i: number) => !!pad.buttons[i]?.pressed;
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      // Standard mapping: 0 A, 1 B, 2 X, 12-15 d-pad, 9 start.
      f.left ||= b(14) || ax < -0.5;
      f.right ||= b(15) || ax > 0.5;
      f.up ||= b(12) || ay < -0.5;
      f.down ||= b(13) || ay > 0.5;
      f.action ||= b(0);
      f.action2 ||= b(1);
      f.action3 ||= b(2);
      f.pause ||= b(9);
    }
    return f;
  }
}
