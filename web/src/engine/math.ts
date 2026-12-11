// Small math helpers mirroring the Godot built-ins the original scripts use.
// Angle convention matches Godot (screen space, y down): a flat floor is 0,
// a floor rising to the right is negative, and rotating a vector by `a` gives
// (x·cos a − y·sin a, x·sin a + y·cos a).

export const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;

export interface Vec2 {
  x: number;
  y: number;
}

export function vec(x = 0, y = 0): Vec2 {
  return { x, y };
}

export function rotate(v: Vec2, a: number): Vec2 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}

export function moveToward(from: number, to: number, delta: number): number {
  if (Math.abs(to - from) <= delta) return to;
  return from + Math.sign(to - from) * delta;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** Godot's wrapf: wraps v into [min, max). */
export function wrap(v: number, min: number, max: number): number {
  const range = max - min;
  return v - range * Math.floor((v - min) / range);
}

/** Godot's sign(): 0 stays 0. */
export function sign(v: number): number {
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

/**
 * Port of PhysicsObject.snap_angle(): snaps an angle to the collision mode
 * it belongs to (0 floor, 90°, 180° ceiling, 270°). Thresholds are copied
 * as-is from the GDScript, including the asymmetric 134°.
 */
export function snapAngle(a: number): number {
  const d = wrap(a / DEG, 0, 360);
  if (d >= 315 || d <= 45) return 0;
  if (d > 45 && d <= 134) return 90 * DEG;
  if (d > 134 && d <= 225) return 180 * DEG;
  return 270 * DEG;
}

/** Angle in degrees wrapped to [0, 360). */
export function angleDeg(a: number): number {
  return wrap(a / DEG, 0, 360);
}

/**
 * Port of GlobalFunctions.div_by_delta(). The original constants are tuned
 * per 60 Hz frame; `k / divByDelta(delta)` turns a per-frame constant into
 * the per-step change of a px/second value.
 */
export function divByDelta(delta: number): number {
  return 0.016667 * (0.016667 / delta);
}
