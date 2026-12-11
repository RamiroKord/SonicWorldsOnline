// Camera following the player, after Player.gd's camera handling: a 16px
// horizontal dead zone, tight vertical follow on the ground, a ±32px
// vertical dead zone in the air, a 16px/frame speed cap, look up/down
// offsets, spin-dash lag and clamping to the level limits.

import { clamp, moveToward } from './math';
import type { Player } from './player';
import { HITBOX } from './playerDefs';

export class Camera {
  /** Center of the view in world pixels. */
  x = 0;
  y = 0;

  constructor(
    readonly viewW: number,
    readonly viewH: number,
  ) {}

  snapTo(p: Player): void {
    this.x = p.x;
    this.y = p.y;
    this.clampToLimits(p);
  }

  update(p: Player, delta: number): void {
    const maxSpeed = 16 * 60 * delta;
    const border = 16;

    if (p.camLockTime <= 0) {
      if (p.x > this.x + border) this.x += Math.min(p.x - (this.x + border), maxSpeed);
      else if (p.x < this.x - border) this.x -= Math.min(this.x - border - p.x, maxSpeed);
    }

    const rolling = p.size.h === HITBOX.ROLL.h;
    const targetY = p.y + p.camLookOff + (rolling ? -5 : 0);
    if (p.ground) {
      this.y = moveToward(this.y, targetY, maxSpeed);
    } else {
      const vBorder = 32;
      if (targetY > this.y + vBorder) this.y += Math.min(targetY - (this.y + vBorder), maxSpeed);
      else if (targetY < this.y - vBorder) this.y -= Math.min(this.y - vBorder - targetY, maxSpeed);
    }

    this.clampToLimits(p);
  }

  private clampToLimits(p: Player): void {
    const { left, right, top, bottom } = p.limits;
    this.x = clamp(this.x, left + this.viewW / 2, right - this.viewW / 2);
    this.y = clamp(this.y, top + this.viewH / 2, bottom - this.viewH / 2);
  }

  /** Top-left corner of the view, rounded for pixel-perfect drawing. */
  get left(): number {
    return Math.round(this.x - this.viewW / 2);
  }
  get top(): number {
    return Math.round(this.y - this.viewH / 2);
  }
}
