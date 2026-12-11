// Port of Scripts/Objects/PhysicsObject.gd.
//
// Units and conventions follow the GDScript so states can be ported line by
// line: `movement` is in px/second (original per-frame values × 60). While
// grounded, movement.x is the ground speed along the surface and movement.y
// is 0; airborne, movement is world-space velocity and angle is 0.

import { DEG, rotate, sign, snapAngle, type Vec2 } from './math';
import { DIR_VEC, Dir, type SensorHit, type Terrain } from './terrain';

export interface Size {
  w: number;
  h: number;
}

/** Collision mode (direction "down" points) for an angle. */
export function modeDir(angle: number): Dir {
  const s = Math.round(snapAngle(angle) / (90 * DEG));
  // 0 floor, 1 (90°) feet point left, 2 ceiling, 3 (270°) feet point right
  return [Dir.Down, Dir.Left, Dir.Up, Dir.Right][s];
}

const rightOf = (d: Dir): Dir => ((d + 1) & 3) as Dir;
const opposite = (d: Dir): Dir => ((d + 2) & 3) as Dir;

export class PhysicsObject {
  x = 0;
  y = 0;
  movement: Vec2 = { x: 0, y: 0 };
  ground = false;
  angle = 0;
  size: Size = { w: 18, h: 38 };

  /** Max distance moved per collision sub-step (moveStepLength = 8*60 px/s). */
  maxStep = 8;
  /** Floor look-ahead cap while grounded (groundLookDistance). */
  groundLookDistance = 14;

  /** Side of a wall touched this frame along the object's x axis: -1, 1, or 0 for none. */
  wallContact = 0;

  get pushRadius(): number {
    return Math.max(this.size.w / 2 + 1, 10);
  }

  /** Called when the object lands on a floor (connectFloor). */
  protected onLand(): void {}
  /** Called when the object hits a ceiling it does not attach to (connectCeiling). */
  protected onCeiling(): void {}

  step(terrain: Terrain, delta: number): void {
    this.wallContact = 0;
    if (this.ground) this.groundStep(terrain, delta);
    else this.airStep(terrain, delta);
  }

  // ---- grounded ----

  private groundStep(terrain: Terrain, delta: number): void {
    const travel = Math.hypot(this.movement.x, this.movement.y) * delta;
    const steps = Math.max(1, Math.ceil(travel / this.maxStep));
    for (let i = 0; i < steps; i++) {
      const v = rotate(this.movement, this.angle);
      this.x += (v.x * delta) / steps;
      this.y += (v.y * delta) / steps;
      this.collideWalls(terrain);
      if (!this.snapToFloor(terrain)) {
        this.disconnectFromFloor();
        return;
      }
    }
  }

  /** Floor sensors (verticalSensorLeft/Right): returns false if no floor in reach. */
  private snapToFloor(terrain: Terrain): boolean {
    const extend = Math.min(Math.abs(this.movement.x / 60) + 4, this.groundLookDistance);
    const hit = this.floorSensors(terrain, extend);
    if (!hit) return false;
    const [dx, dy] = DIR_VEC[modeDir(this.angle)];
    this.x += dx * hit.dist;
    this.y += dy * hit.dist;
    this.angle = hit.angle;
    return true;
  }

  /** Nearest hit of the two foot sensors along the current mode's down. */
  floorSensors(terrain: Terrain, maxDist: number): SensorHit | null {
    const down = modeDir(this.angle);
    const [dx, dy] = DIR_VEC[down];
    const [rx, ry] = DIR_VEC[rightOf(down)];
    const hw = this.size.w / 2 - 0.01;
    const hh = this.size.h / 2;
    const fx = this.x + dx * hh;
    const fy = this.y + dy * hh;
    const a = terrain.sense(fx - rx * hw, fy - ry * hw, down, maxDist);
    const b = terrain.sense(fx + rx * hw, fy + ry * hw, down, maxDist);
    if (a && b) return a.dist <= b.dist ? a : b;
    return a ?? b;
  }

  /** Wall sensors (horizontalSensor + backSensor), perpendicular to the mode. */
  private collideWalls(terrain: Terrain): void {
    const down = this.ground ? modeDir(this.angle) : Dir.Down;
    const [dx, dy] = DIR_VEC[down];
    // On completely flat ground the sensors drop 8px so low steps still block.
    const lower = this.ground && Math.round(this.angle / DEG) === 0 ? 8 : 0;
    const ox = this.x + dx * lower;
    const oy = this.y + dy * lower;
    const r = this.pushRadius;
    const right = rightOf(down);

    for (const dir of [right, opposite(right)]) {
      const dist = terrain.scan(ox, oy, dir, r);
      if (dist === null || dist > r) continue;
      const [wx, wy] = DIR_VEC[dir];
      if (dist < r) {
        this.x -= wx * (r - dist);
        this.y -= wy * (r - dist);
      }
      // Side of this wall along the object's own x axis. Airborne the mode is
      // always floor, so in both cases movement.x is the speed along that axis.
      const side = dir === right ? 1 : -1;
      if (sign(this.movement.x) === side) this.movement.x = 0;
      this.wallContact = side;
    }
  }

  // ---- airborne ----

  private airStep(terrain: Terrain, delta: number): void {
    const travel = Math.max(Math.abs(this.movement.x), Math.abs(this.movement.y)) * delta;
    const steps = Math.max(1, Math.ceil(travel / this.maxStep));
    for (let i = 0; i < steps; i++) {
      this.x += (this.movement.x * delta) / steps;
      this.y += (this.movement.y * delta) / steps;
      this.collideWalls(terrain);

      const hw = this.size.w / 2 - 0.01;
      const hh = this.size.h / 2;
      if (this.movement.y >= 0) {
        // Only an embedded foot counts as landing (ray length = half height).
        const a = terrain.sense(this.x - hw, this.y + hh, Dir.Down, 0);
        const b = terrain.sense(this.x + hw, this.y + hh, Dir.Down, 0);
        const hit = a && b ? (a.dist <= b.dist ? a : b) : (a ?? b);
        if (hit) {
          this.y += hit.dist;
          this.angle = hit.angle;
          this.ground = true;
          this.onLand();
          return;
        }
      } else {
        const a = terrain.sense(this.x - hw, this.y - hh, Dir.Up, 0);
        const b = terrain.sense(this.x + hw, this.y - hh, Dir.Up, 0);
        const hit = a && b ? (a.dist <= b.dist ? a : b) : (a ?? b);
        if (hit) {
          this.y -= hit.dist;
          if (this.tryAttachToCeiling(hit.angle)) return;
          this.movement.y = 0;
          this.onCeiling();
        }
      }
    }
  }

  /**
   * Player.touch_ceiling(): a steep enough ceiling becomes the floor, keeping
   * the vertical speed as ground speed. Shallow ceilings just stop the jump.
   */
  protected tryAttachToCeiling(ceilingAngle: number): boolean {
    const d = ((ceilingAngle / DEG) % 360 + 360) % 360;
    if (!((d >= 90 && d < 135) || (d > 225 && d <= 270))) return false;
    // Project the air velocity onto the new surface tangent.
    const gsp = this.movement.x * Math.cos(ceilingAngle) + this.movement.y * Math.sin(ceilingAngle);
    this.angle = ceilingAngle;
    this.ground = true;
    this.movement = { x: gsp, y: 0 };
    return true;
  }

  // ---- helpers used by states ----

  disconnectFromFloor(force = false): void {
    if (!this.ground && !force) return;
    this.movement = rotate(this.movement, this.angle);
    this.angle = 0;
    this.ground = false;
  }

  /** Change the hitbox, keeping the feet in place (set_state pose change). */
  setSize(next: Size): void {
    const [dx, dy] = DIR_VEC[this.ground ? modeDir(this.angle) : Dir.Down];
    const shift = (this.size.h - next.h) / 2;
    this.x += dx * shift;
    this.y += dy * shift;
    this.size = { ...next };
  }

  /** check_for_ceiling(): is there a ceiling just above the head? */
  checkForCeiling(terrain: Terrain): boolean {
    const down = this.ground ? modeDir(this.angle) : Dir.Down;
    const up = opposite(down);
    const [ux, uy] = DIR_VEC[up];
    const extend = Math.min(Math.abs(this.movement.x / 60) + 4, this.groundLookDistance);
    const hh = this.size.h / 2;
    return terrain.scan(this.x + ux * hh, this.y + uy * hh, up, extend) !== null;
  }
}
