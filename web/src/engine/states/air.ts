// Port of Scripts/Player/States/Air.gd. Used for both AIR (falling) and
// JUMP (isJump = true: variable jump height).
// Not ported: shield actions, insta-shield, drop dash, character abilities
// (flight, glide, hammer), bounce reactions.

import { clamp, divByDelta } from '../math';
import type { Player } from '../player';
import { Input, State, type PlayerState } from '../playerDefs';

export class AirState implements PlayerState {
  constructor(
    private readonly p: Player,
    readonly isJump: boolean,
  ) {}

  process(): void {
    if (!this.p.ground && this.p.pose !== 'roll') this.p.pose = this.isJump ? 'roll' : 'air';
  }

  exit(): void {
    if (this.p.ground) this.p.movement.y = Math.min(this.p.movement.y, 0);
  }

  physics(delta: number): void {
    const p = this.p;
    const k = divByDelta(delta);
    const x = p.inputs[Input.X];

    // Air control.
    if (x !== 0 && p.airControl) {
      if (p.movement.x * x < p.top && Math.abs(p.movement.x) < p.top) {
        p.movement.x = clamp(p.movement.x + (p.air / k) * x, -p.top, p.top);
      }
    }

    // Air drag near the top of the arc.
    if (p.movement.y < 0 && p.movement.y > -p.releaseJmp * 60) {
      p.movement.x -= (p.movement.x / 0.125 / 256) * 60 * delta;
    }

    // Variable jump height: releasing the button cuts the rise.
    if (this.isJump && !p.anyActionHeldOrPressed() && p.movement.y < -p.releaseJmp * 60) {
      p.movement.y = -p.releaseJmp * 60;
    }

    if (x !== 0) p.direction = x;

    p.movement.y += p.grv / k;

    if (p.ground) {
      p.airControl = true;
      p.setState(State.Normal);
    }
  }
}
