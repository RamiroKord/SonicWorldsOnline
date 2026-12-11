// Port of Scripts/Player/States/Roll.gd.

import { angleDeg, clamp, divByDelta, sign } from '../math';
import type { Player } from '../player';
import { HITBOX, Input, State, type PlayerState } from '../playerDefs';

export class RollState implements PlayerState {
  constructor(private readonly p: Player) {}

  process(): void {
    const p = this.p;
    p.pose = 'roll';
    // Rolling jump; pass false for Sonic 1-3 style air lock, true is CD/Mania.
    if (p.anyActionPressed() && !p.checkForCeiling(p.terrain)) p.actionJump(true);
  }

  physics(delta: number): void {
    const p = this.p;
    const k = divByDelta(delta);

    if (!p.ground) {
      p.setState(State.Air, HITBOX.ROLL);
      return;
    }
    if (p.movement.x === 0) {
      p.setState(State.Normal);
      return;
    }

    p.movement.y = Math.min(p.movement.y, 0);

    // Slope factor: weaker uphill, stronger downhill.
    const s = Math.sin(p.angle);
    p.movement.x += (sign(p.movement.x) !== sign(s) ? p.slprollup * s : p.slprolldown * s) / k;

    const calcAngle = angleDeg(p.angle);
    if (Math.abs(p.movement.x) < p.fall && calcAngle >= 45 && calcAngle <= 315) {
      const r = Math.round(calcAngle);
      if (r >= 90 && r <= 270) p.disconnectFromFloor();
      p.horizontalLockTimer = 30 / 60;
    }

    if (p.movement.x !== 0) {
      const before = sign(p.movement.x);
      const x = p.inputs[Input.X];
      if (x !== 0 && sign(p.movement.x) !== x) p.movement.x += (p.rolldec / k) * x;
      p.movement.x -= (p.rollfrc / k) * sign(p.movement.x);
      if (sign(p.movement.x) !== before) p.movement.x = 0;
    }

    p.movement.x = clamp(p.movement.x, -p.toproll, p.toproll);
  }
}
