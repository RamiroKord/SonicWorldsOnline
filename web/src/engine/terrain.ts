// Terrain collision.
//
// The Godot version collides RayCast2D sensors against TileMap collision
// polygons and reads the surface normal from the hit. Here the level is a
// pixel-resolution solidity grid, sensors are cardinal pixel scans, and the
// surface angle is measured by probing the surface on either side of the
// sensor. That gives the same per-hit data (distance + angle) the GDScript
// works with, for any shape, without authoring per-tile angles.

import { DEG } from './math';

export enum Dir {
  Down = 0,
  Right = 1,
  Up = 2,
  Left = 3,
}

export const DIR_VEC: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

/** Angle of a surface hit straight on from each direction (no slope). */
export const DIR_FLAT_ANGLE = [0, 270 * DEG, 180 * DEG, 90 * DEG];

export enum Solid {
  Empty = 0,
  /** Solid from every side. */
  Full = 1,
  /** Only solid to sensors pointing down: a one-way, jump-through platform. */
  TopOnly = 2,
}

export interface SensorHit {
  /** Distance from the sensor point to the surface along the cast. Negative = embedded. */
  dist: number;
  /** Surface angle, Godot convention (see math.ts). */
  angle: number;
}

/** How far a sensor searches back out of solid ground. */
const MAX_BACK = 16;
/** Distance between the sensor and each angle probe. */
const PROBE = 4;
/** Max height difference a probe may report (slope up to atan(24/4) ≈ 80°). */
const PROBE_RANGE = 24;

export class Terrain {
  readonly data: Uint8Array;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8Array(width * height);
  }

  get(x: number, y: number): Solid {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return Solid.Empty;
    return this.data[y * this.width + x] as Solid;
  }

  set(x: number, y: number, v: Solid): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.data[y * this.width + x] = v;
  }

  isSolid(x: number, y: number, dir: Dir): boolean {
    const v = this.get(x, y);
    return v === Solid.Full || (v === Solid.TopOnly && dir === Dir.Down);
  }

  /**
   * Scan from (px, py) along `dir`. Returns the signed distance to the first
   * surface edge, searching up to `maxDist` forward, or up to MAX_BACK back
   * if the start point is already inside solid ground. Null if nothing found.
   */
  scan(px: number, py: number, dir: Dir, maxDist: number): number | null {
    const [dx, dy] = DIR_VEC[dir];
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const step = dx + dy; // +1 for down/right, -1 for up/left
    const solidAt = (k: number) => this.isSolid(ix + dx * k, iy + dy * k, dir);

    let k: number;
    if (solidAt(0)) {
      // A one-way platform only counts if we can back out of it: embedded in
      // its middle from below must not snap the sensor up through it.
      k = 0;
      while (solidAt(k - 1)) {
        k--;
        if (k <= -MAX_BACK) return null;
      }
    } else {
      const limit = Math.ceil(maxDist) + 1;
      k = 1;
      while (!solidAt(k)) {
        k++;
        if (k > limit) return null;
      }
    }

    const along = dx !== 0 ? px : py;
    const basePix = dx !== 0 ? ix : iy;
    const pix = basePix + step * k;
    const edge = step > 0 ? pix : pix + 1;
    const dist = (edge - along) * step;
    return dist <= maxDist ? dist : null;
  }

  /** Scan plus surface angle. */
  sense(px: number, py: number, dir: Dir, maxDist: number): SensorHit | null {
    const dist = this.scan(px, py, dir, maxDist);
    if (dist === null) return null;
    return { dist, angle: this.surfaceAngle(px, py, dir, dist) };
  }

  /**
   * Measure the surface angle at a sensor hit from the slope on each side,
   * PROBE pixels along the surface tangent:
   * - both sides agree (curves, peaks): average them;
   * - they disagree (a ledge or step edge): take the flatter one, so walking
   *   off a step does not register a fake steep slope;
   * - only one side exists (the other is a drop or buried in a wall): use it,
   *   so near-vertical surfaces read as steep rather than flat.
   */
  surfaceAngle(px: number, py: number, dir: Dir, dist: number): number {
    const [dx, dy] = DIR_VEC[dir];
    // Tangent pointing to the player's "right" for this cast direction.
    const tx = dy;
    const ty = -dx;
    const a = this.scan(px - tx * PROBE, py - ty * PROBE, dir, dist + PROBE_RANGE);
    const b = this.scan(px + tx * PROBE, py + ty * PROBE, dir, dist + PROBE_RANGE);
    const sa = a !== null && Math.abs(a - dist) <= PROBE_RANGE ? (dist - a) / PROBE : null;
    const sb = b !== null && Math.abs(b - dist) <= PROBE_RANGE ? (b - dist) / PROBE : null;

    let slope: number;
    if (sa !== null && sb !== null) {
      slope = Math.abs(sa - sb) <= 1 ? (sa + sb) / 2 : Math.abs(sa) <= Math.abs(sb) ? sa : sb;
    } else if (sa !== null) {
      slope = sa;
    } else if (sb !== null) {
      slope = sb;
    } else {
      return DIR_FLAT_ANGLE[dir];
    }
    // Surface tangent in world space: one unit along t, `slope` along the cast.
    return Math.atan2(ty + dy * slope, tx + dx * slope);
  }

  // ---- Authoring helpers (used by level builders) ----

  fillRect(x0: number, y0: number, x1: number, y1: number, v: Solid = Solid.Full): void {
    const xa = Math.max(0, Math.floor(x0));
    const xb = Math.min(this.width, Math.ceil(x1));
    const ya = Math.max(0, Math.floor(y0));
    const yb = Math.min(this.height, Math.ceil(y1));
    for (let y = ya; y < yb; y++) this.data.fill(v, y * this.width + xa, y * this.width + xb);
  }

  /** Fill every column from surface(x) down to the bottom of the level. */
  fillBelow(x0: number, x1: number, surface: (x: number) => number, v: Solid = Solid.Full): void {
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(this.width, Math.ceil(x1)); x++) {
      const top = Math.max(0, Math.round(surface(x + 0.5)));
      for (let y = top; y < this.height; y++) this.data[y * this.width + x] = v;
    }
  }

  /** Set every pixel whose center lies inside the circle. */
  fillCircle(cx: number, cy: number, r: number, v: Solid): void {
    const ya = Math.max(0, Math.floor(cy - r));
    const yb = Math.min(this.height, Math.ceil(cy + r));
    for (let y = ya; y < yb; y++) {
      const dy = y + 0.5 - cy;
      const half = Math.sqrt(Math.max(0, r * r - dy * dy));
      const xa = Math.max(0, Math.round(cx - half));
      const xb = Math.min(this.width, Math.round(cx + half));
      if (xb > xa) this.data.fill(v, y * this.width + xa, y * this.width + xb);
    }
  }

  /** Scanline polygon fill (even-odd), pixel centers inside are set. */
  fillPolygon(points: ReadonlyArray<readonly [number, number]>, v: Solid = Solid.Full): void {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of points) {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    const xs: number[] = [];
    for (let y = Math.max(0, Math.floor(minY)); y < Math.min(this.height, Math.ceil(maxY)); y++) {
      const sy = y + 0.5;
      xs.length = 0;
      for (let i = 0; i < points.length; i++) {
        const [x0, y0] = points[i];
        const [x1, y1] = points[(i + 1) % points.length];
        if (y0 <= sy !== y1 <= sy) xs.push(x0 + ((sy - y0) / (y1 - y0)) * (x1 - x0));
      }
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const xa = Math.max(0, Math.round(xs[i]));
        const xb = Math.min(this.width, Math.round(xs[i + 1]));
        if (xb > xa) this.data.fill(v, y * this.width + xa, y * this.width + xb);
      }
    }
  }
}
