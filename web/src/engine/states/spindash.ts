// Port of Scripts/Player/States/SpinDash.gd.
// Simplification: keeps the normal hitbox instead of the offset crouch box.

import type { Player } from '../player';
import { Input, State, type PlayerState } from '../playerDefs';

export class SpinDashState implements PlayerState {
  constructor(private readonly p: Player) {}

  process(delta: number): void {
    const p = this.p;
    p.pose = 'spinDash';

    if (p.anyActionPressed() && p.spindashPower < 8) {
      p.spindashPower = Math.min(p.spindashPower + 2, 8);
    }

    // Release when down is let go.
    if (p.inputs[Input.Y] <= 0) {
      p.movement.x = (8 + Math.floor(p.spindashPower) / 2) * 60 * p.direction;
      p.setState(State.Roll);
      p.camLockTime = Math.max(p.camLockTime, (p.spindashPower + 8) / 60);
      p.pose = 'roll';
      return;
    }

    p.spindashPower -= (p.spindashPower / 0.125 / 256) * 60 * delta;
  }

  physics(): void {
    if (!this.p.ground) this.p.setState(State.Air);
  }
}
