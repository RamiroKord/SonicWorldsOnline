// Port of Scripts/Player/States/Normal.gd (walking/running on the ground).
// Not ported: peel-out, idle variations, edge balancing, water running.

import { angleDeg, divByDelta, sign } from '../math';
import type { Player } from '../player';
import { Input, State, type PlayerState } from '../playerDefs';

export class NormalState implements PlayerState {
  skid = false;
  /** Look up/down timer; the camera pans once it reaches ±1. */
  lookTimer = 0;

  constructor(private readonly p: Player) {}

  exit(): void {
    this.skid = false;
    this.lookTimer = 0;
  }

  process(delta: number): void {
    const p = this.p;
    if (p.anyActionPressed()) {
      if (p.movement.x === 0 && p.inputs[Input.Y] > 0) {
        p.spindashPower = 0;
        p.setState(State.SpinDash);
        p.pose = 'spinDash';
      } else if (!p.checkForCeiling(p.terrain)) {
        p.actionJump();
      }
      return;
    }

    if (p.ground && !this.skid) {
      if (p.movement.x === 0) {
        if (p.inputs[Input.Y] > 0) {
          this.lookTimer = Math.max(0, this.lookTimer + delta * 0.5);
          p.pose = 'crouch';
        } else if (p.inputs[Input.Y] < 0) {
          this.lookTimer = Math.min(0, this.lookTimer - delta * 0.5);
          p.pose = 'lookUp';
        } else {
          this.lookTimer = 0;
          p.pose = 'idle';
        }
      } else if (sign(p.pushingWall) === sign(p.movement.x) && p.pushingWall !== 0) {
        p.pose = 'push';
      } else if (Math.abs(p.movement.x) < 6 * 60) {
        p.pose = 'walk';
      } else if (Math.abs(p.movement.x) < 10 * 60) {
        p.pose = 'run';
      } else {
        p.pose = 'dash';
      }
    }

    if (p.inputs[Input.X] !== 0 && !this.skid) p.direction = p.inputs[Input.X];
    else if (p.movement.x !== 0 && this.skid) p.direction = sign(p.movement.x);
  }

  physics(delta: number): void {
    const p = this.p;
    const x = p.inputs[Input.X];

    if (p.inputs[Input.Y] === 1 && x === 0 && Math.abs(p.movement.x) > 0.5 * 60) {
      p.setState(State.Roll);
      p.pose = 'roll';
      return;
    }

    if (!p.ground) {
      p.setState(State.Air);
      return;
    }

    if (!this.skid && sign(x) !== sign(p.movement.x) && Math.abs(p.movement.x) >= 5 * 60 && x !== 0 && p.horizontalLockTimer <= 0) {
      this.skid = true;
      p.pose = 'skid';
    } else if (this.skid) {
      this.skid = Math.round(p.movement.x) !== 0 && x !== sign(p.movement.x) && x !== 0;
    }

    p.movement.y = Math.min(p.movement.y, 0);

    if (Math.abs(this.lookTimer) >= 1) p.camLookAmount += delta * 4 * sign(this.lookTimer);

    const calcAngle = angleDeg(p.angle);
    const steep = calcAngle >= 46 && calcAngle <= 315;

    // Slope factor, Sonic 1/2/CD/Mania style.
    if (steep || p.movement.x !== 0) {
      p.movement.x += (p.slp * Math.sin(p.angle)) / divByDelta(delta);
    }

    // Too slow for a steep surface: slip, and drop off walls and ceilings.
    if (Math.abs(p.movement.x) < p.fall && steep) {
      const r = Math.round(calcAngle);
      if (r >= 90 && r <= 270) p.disconnectFromFloor();
      p.horizontalLockTimer = 30 / 60;
    }

    p.actionMove(delta);
  }
}

