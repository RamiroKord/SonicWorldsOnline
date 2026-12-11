import { expect, it } from 'vitest';
import { emptyFrame, type InputFrame } from '../src/engine/input';
import { buildTestLevel } from '../src/engine/level';
import { Player } from '../src/engine/player';

/**
 * End-to-end smoke test: a simple bot holds right and, whenever it stops
 * making progress, alternates a jump and a spin dash. It must reach the end
 * of the test level without dying. Catches regressions where the player gets
 * stuck in or falls through terrain.
 */
it('a simple bot can finish the test level', () => {
  const level = buildTestLevel();
  const p = new Player(level.terrain);
  p.spawn = level.spawn;
  p.limits = level.limits;
  p.respawn();

  const macro: Partial<InputFrame>[] = [];
  const jump = () => {
    for (let i = 0; i < 25; i++) macro.push({ right: true, action: true });
  };
  const spinDash = () => {
    for (let i = 0; i < 90; i++) macro.push({ down: true });
    for (let k = 0; k < 4; k++) {
      macro.push({ down: true, action: true });
      for (let i = 0; i < 4; i++) macro.push({ down: true });
    }
  };

  let best = 0;
  let attempts = 0;
  let frames = 0;
  for (; frames < 60 * 120 && p.x < level.limits.right - 100; frames++) {
    p.update({ ...emptyFrame(), ...(macro.shift() ?? { right: true }) }, 1 / 60);
    if (frames % 60 === 0 && macro.length === 0 && p.ground) {
      if (p.x < best + 16) (attempts++ % 2 === 0 ? jump : spinDash)();
      else attempts = 0;
      best = Math.max(best, p.x);
    }
  }

  expect(p.x).toBeGreaterThanOrEqual(level.limits.right - 100);
  expect(p.deaths).toBe(0);
  expect(frames).toBeLessThan(60 * 60);
});
