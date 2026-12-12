// Test level built from shapes. It covers the barebones physics cases:
// flat ground, slopes, rolling hills, a step wall, a low ceiling, a
// half-pipe (wall running), one-way platforms, a quarter-pipe launch and a
// bottomless pit. Player-made levels use the tile format in tileMap.ts.

import { Solid, Terrain } from './terrain';

export interface Level {
  name: string;
  terrain: Terrain;
  spawn: { x: number; y: number };
  limits: { left: number; right: number; top: number; bottom: number };
}

const GROUND = 900;

/** Piecewise surface height for the main ground, by x. */
function mainSurface(x: number): number {
  const tan22 = Math.tan((22.5 * Math.PI) / 180);
  if (x < 600) return GROUND;
  if (x < 900) return GROUND - (x - 600) * tan22; // 22.5° up
  const plateau = GROUND - 300 * tan22;
  if (x < 1100) return plateau;
  const low = plateau + 176;
  if (x < 1276) return plateau + (x - 1100); // 45° down
  if (x < 1500) return low;
  // Two rolling hills that start and end flat, then a flat run-up.
  if (x < 2100) return low - 24 * (1 - Math.cos(((x - 1500) / 300) * Math.PI * 2));
  if (x < 2300) return low;
  return GROUND; // step wall up at x = 2300
}

export function buildTestLevel(): Level {
  const width = 6000;
  const height = 1400;
  const t = new Terrain(width, height);

  // Main ground up to the half-pipe.
  t.fillBelow(0, 2800, mainSurface);

  // Low ceiling to bonk on.
  t.fillRect(2450, 800, 2600, 840);

  // Half-pipe: vertical walls into a semicircle bottom (center 3100, 1000).
  t.fillRect(2800, GROUND, 3400, height);
  t.fillRect(2900, GROUND, 3300, 1000, Solid.Empty);
  t.fillCircle(3100, 1000, 200, Solid.Empty);

  // Flat run with one-way platforms.
  t.fillRect(3400, GROUND, 4528, height);
  t.fillRect(3600, 840, 3700, 848, Solid.TopOnly);
  t.fillRect(3760, 780, 3860, 788, Solid.TopOnly);
  t.fillRect(3920, 720, 4040, 728, Solid.TopOnly);

  // Quarter-pipe that launches straight up, then a plateau and a slope down.
  t.fillRect(4400, 772, 4900, height);
  t.fillCircle(4400, 772, 128, Solid.Empty);
  t.fillBelow(4900, 5100, (x) => 772 + (x - 4900) * (128 / 200));
  t.fillBelow(5100, 5200, () => GROUND);

  // Bottomless pit 5200-5300, then the final stretch and an end wall.
  t.fillBelow(5300, width, () => GROUND);
  t.fillRect(5960, 600, width, GROUND);

  return {
    name: 'Test Zone',
    terrain: t,
    spawn: { x: 120, y: GROUND - 19 },
    limits: { left: 0, right: width, top: 0, bottom: height },
  };
}
