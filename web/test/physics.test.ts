import { describe, expect, it } from 'vitest';
import { emptyFrame, type InputFrame } from '../src/engine/input';
import { buildTestLevel } from '../src/engine/level';
import { DEG, angleDeg } from '../src/engine/math';
import { Player, State } from '../src/engine/player';
import { Dir, Solid, Terrain } from '../src/engine/terrain';

const DT = 1 / 60;

function flatWorld(groundY = 200, width = 2000): Terrain {
  const t = new Terrain(width, 400);
  t.fillRect(0, groundY, width, 400);
  return t;
}

function spawn(t: Terrain, x: number, y: number): Player {
  const p = new Player(t);
  p.spawn = { x, y };
  p.limits = { left: 0, right: t.width, top: 0, bottom: t.height + 100 };
  p.respawn();
  return p;
}

function run(p: Player, frames: number, input: Partial<InputFrame> = {}): void {
  for (let i = 0; i < frames; i++) p.update({ ...emptyFrame(), ...input }, DT);
}

describe('terrain sensors', () => {
  it('measures distance to a floor and when embedded', () => {
    const t = flatWorld(200);
    expect(t.scan(10, 190, Dir.Down, 20)).toBe(10);
    expect(t.scan(10, 203.5, Dir.Down, 20)).toBe(-3.5);
    expect(t.scan(10, 150, Dir.Down, 20)).toBeNull();
  });

  it('measures slope angles in the Godot convention', () => {
    const t = new Terrain(400, 400);
    // 45° floor rising to the right: Godot angle -45°.
    t.fillPolygon([
      [0, 300],
      [200, 100],
      [200, 400],
      [0, 400],
    ]);
    const hit = t.sense(100, 190, Dir.Down, 30)!;
    expect(hit.angle / DEG).toBeCloseTo(-45, 0);
  });

  it('does not report a fake steep angle at the edge of a small step', () => {
    const t = new Terrain(400, 400);
    t.fillRect(0, 200, 200, 400);
    t.fillRect(200, 210, 400, 400);
    // Sensor 2px from the edge: one probe lands on the lower step.
    const hit = t.sense(198, 199, Dir.Down, 20)!;
    expect(hit.angle).toBe(0);
  });

  it('reads a near-vertical curve as steep, not flat', () => {
    const t = new Terrain(400, 400);
    t.fillRect(0, 0, 400, 400);
    t.fillCircle(200, 100, 100, Solid.Empty);
    t.fillRect(100, 0, 300, 100, Solid.Empty);
    // Right foot of a player hugging the right side of the bowl.
    const hit = t.sense(299, 124, Dir.Down, 14)!;
    expect(Math.abs(angleDeg(hit.angle) - 360)).toBeGreaterThan(60);
  });

  it('treats one-way platforms as solid only from above', () => {
    const t = new Terrain(100, 100);
    t.fillRect(0, 50, 100, 58, Solid.TopOnly);
    expect(t.scan(10, 40, Dir.Down, 20)).toBe(10);
    expect(t.scan(10, 70, Dir.Up, 20)).toBeNull();
    expect(t.scan(5, 54, Dir.Right, 20)).toBeNull();
  });
});

describe('player on flat ground', () => {
  it('lands and stands still', () => {
    const t = flatWorld(200);
    const p = spawn(t, 100, 150);
    run(p, 120);
    expect(p.ground).toBe(true);
    expect(p.state).toBe(State.Normal);
    expect(p.y).toBeCloseTo(200 - 19, 5);
    expect(p.movement.x).toBe(0);
  });

  it('accelerates to top speed (6 px/frame) and no further', () => {
    const t = flatWorld(200, 5000);
    const p = spawn(t, 100, 181);
    run(p, 10);
    run(p, 200, { right: true });
    expect(p.movement.x).toBeCloseTo(6 * 60, 3);
    expect(p.ground).toBe(true);
    expect(p.y).toBeCloseTo(181, 5);
  });

  it('jumps about 96 px high and lands again', () => {
    const t = flatWorld(200);
    const p = spawn(t, 100, 181);
    run(p, 10);
    let minY = p.y;
    p.update({ ...emptyFrame(), action: true }, DT);
    expect(p.ground).toBe(false);
    expect(p.state).toBe(State.Jump);
    for (let i = 0; i < 120 && !(p.ground && i > 2); i++) {
      p.update({ ...emptyFrame(), action: true }, DT);
      minY = Math.min(minY, p.y);
    }
    expect(p.ground).toBe(true);
    // Jump uses the roll hitbox (center 5px lower), height ≈ 6.5² / (2·0.21875).
    const rise = 181 + 5 - minY;
    expect(rise).toBeGreaterThan(90);
    expect(rise).toBeLessThan(102);
  });

  it('short hops when the button is released early', () => {
    const t = flatWorld(200);
    const p = spawn(t, 100, 181);
    run(p, 10);
    run(p, 1, { action: true });
    let minY = p.y;
    for (let i = 0; i < 60; i++) {
      run(p, 1);
      minY = Math.min(minY, p.y);
    }
    // Minimum hop: one frame at 6.5 px, then cut to 4 px/frame (≈ 6.5 + 4²/0.4375).
    expect(186 - minY).toBeLessThan(55);
  });

  it('stops at a wall at the push radius', () => {
    const t = flatWorld(200);
    t.fillRect(300, 0, 400, 200);
    const p = spawn(t, 100, 181);
    run(p, 10);
    run(p, 180, { right: true });
    // As in Player.gd: zeroed by the wall, then one frame of acceleration re-added.
    expect(p.movement.x).toBeLessThanOrEqual(p.acc * 60 + 1e-9);
    expect(p.x).toBeCloseTo(300 - 10, 5);
    expect(p.pushingWall).not.toBe(0);
  });
});

describe('player movement states', () => {
  it('rolls when pressing down while moving, and spin dashes from standstill', () => {
    const t = flatWorld(200, 6000);
    const p = spawn(t, 100, 181);
    run(p, 10);
    run(p, 60, { right: true });
    run(p, 1, { down: true });
    expect(p.state).toBe(State.Roll);
    expect(p.size.h).toBe(28);
    expect(p.y).toBeCloseTo(186, 5);

    const q = spawn(t, 100, 181);
    run(q, 10);
    run(q, 2, { down: true });
    run(q, 1, { down: true, action: true });
    expect(q.state).toBe(State.SpinDash);
    run(q, 1, { down: true });
    run(q, 1, { down: true, action: true });
    run(q, 1);
    expect(q.state).toBe(State.Roll);
    expect(q.movement.x).toBeGreaterThan(8 * 60);
  });

  it('follows a 45° slope and reports its angle', () => {
    const t = new Terrain(2000, 1000);
    t.fillBelow(0, 2000, (x) => (x < 400 ? 800 : Math.max(400, 800 - (x - 400))));
    const p = spawn(t, 100, 781);
    run(p, 10);
    let sawSlope = false;
    for (let i = 0; i < 240; i++) {
      run(p, 1, { right: true });
      if (p.x > 500 && p.x < 700) {
        expect(p.ground).toBe(true);
        sawSlope ||= Math.abs(p.angle / DEG + 45) < 3;
      }
    }
    expect(sawSlope).toBe(true);
  });

  it('runs up the half-pipe wall in the test level', () => {
    const level = buildTestLevel();
    const p = spawn(level.terrain, 3100, 1150);
    run(p, 30);
    expect(p.ground).toBe(true);
    p.movement.x = 12 * 60;
    let maxAngle = 0;
    for (let i = 0; i < 120; i++) {
      run(p, 1, { right: true });
      if (p.ground) {
        const a = angleDeg(p.angle);
        maxAngle = Math.max(maxAngle, a > 180 ? 360 - a : a);
      }
    }
    expect(maxAngle).toBeGreaterThan(80);
  });

  it('jumps up through a one-way platform and lands on it', () => {
    const t = flatWorld(300);
    t.fillRect(50, 240, 250, 248, Solid.TopOnly);
    const p = spawn(t, 150, 281);
    run(p, 10);
    run(p, 60, { action: true });
    run(p, 60);
    expect(p.ground).toBe(true);
    expect(p.y).toBeCloseTo(240 - 19, 5);
  });

  it('bonks on a ceiling', () => {
    const t = flatWorld(300);
    t.fillRect(0, 200, 400, 230);
    const p = spawn(t, 150, 281);
    run(p, 10);
    let minY = p.y;
    for (let i = 0; i < 60; i++) {
      run(p, 1, { action: true });
      minY = Math.min(minY, p.y);
    }
    // Roll hitbox half-height 14 under a ceiling at y = 230.
    expect(minY).toBeGreaterThanOrEqual(230 + 14 - 0.001);
    expect(p.ground).toBe(true);
  });

  it('respawns after falling into a pit', () => {
    const t = new Terrain(1000, 400);
    t.fillRect(0, 200, 300, 400);
    const p = spawn(t, 100, 181);
    run(p, 10);
    run(p, 300, { right: true });
    expect(p.deaths).toBeGreaterThan(0);
  });
});
