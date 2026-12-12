// Tile pieces for constructor-mode levels.
//
// A constructor level is a grid of 16×16 cells. Each cell holds one part of a
// piece (a block, a slope, a curve…) in one of four orientations (flipped on
// X and/or Y). The grid is rasterized into the pixel Terrain the physics
// already uses, so collision works the same as in hand-built levels.

import { Solid } from './terrain';

export const TILE = 16;

export interface Piece {
  /** Stable id, stored in level files. Never rename one. */
  id: string;
  name: string;
  /** Size in tiles. */
  w: number;
  h: number;
  solid: Solid;
  /**
   * Is the point inside the piece? (x, y) are piece pixels, y down, in the
   * canonical orientation: floors face up, slopes rise to the right, curves
   * open to the upper left.
   */
  inside(x: number, y: number): boolean;
}

const T = TILE;

function slope(id: string, name: string, w: number, h: number): Piece {
  // Rises left to right across the whole piece.
  const W = w * T;
  const H = h * T;
  return { id, name, w, h, solid: Solid.Full, inside: (x, y) => y >= H - (x / W) * H };
}

function concave(r: number): Piece {
  // Quarter pipe: floor at the bottom curving up into a wall on the right.
  const R = r * T;
  return { id: `pipe${r}`, name: `Quarter pipe ${r}×${r}`, w: r, h: r, solid: Solid.Full, inside: (x, y) => x * x + y * y >= R * R };
}

function convex(r: number): Piece {
  // Rounded corner: flat top on the left curving down to a wall on the right.
  const R = r * T;
  return { id: `round${r}`, name: `Rounded corner ${r}×${r}`, w: r, h: r, solid: Solid.Full, inside: (x, y) => x * x + (y - R) * (y - R) <= R * R };
}

/** The catalog. Order is the palette order; append new pieces at the end. */
export const PIECES: readonly Piece[] = [
  { id: 'block', name: 'Block', w: 1, h: 1, solid: Solid.Full, inside: () => true },
  { id: 'half', name: 'Half block', w: 1, h: 1, solid: Solid.Full, inside: (_x, y) => y >= T / 2 },
  { id: 'platform', name: 'One-way platform', w: 1, h: 1, solid: Solid.TopOnly, inside: (_x, y) => y < T / 2 },
  slope('slope45', 'Slope 45°', 1, 1),
  slope('slope27', 'Slope 27°', 2, 1),
  slope('slope14', 'Slope 14°', 4, 1),
  slope('slope63', 'Slope 63°', 1, 2),
  concave(2),
  concave(4),
  concave(8),
  convex(2),
  convex(4),
  convex(8),
];

export const PIECE_INDEX: ReadonlyMap<string, number> = new Map(PIECES.map((p, i) => [p.id, i]));

/** Orientation bits. */
export const FLIP_X = 1;
export const FLIP_Y = 2;

// ---- cell values ----
//
// A cell is a 16-bit value: 0 = empty, otherwise
//   ((pieceIndex + 1) << 8) | (part << 2) | orient
// where part = cx + cy * piece.w is the cell's position inside the placed
// piece (max 8×8 = 64 parts) and orient is FLIP_X | FLIP_Y.

export const EMPTY = 0;

export interface CellInfo {
  piece: number;
  part: number;
  orient: number;
}

export function encodeCell(piece: number, part: number, orient: number): number {
  return ((piece + 1) << 8) | (part << 2) | (orient & 3);
}

export function decodeCell(v: number): CellInfo | null {
  if (v === EMPTY) return null;
  return { piece: (v >> 8) - 1, part: (v >> 2) & 63, orient: v & 3 };
}

/** True if v is a cell value the catalog can draw. */
export function isValidCell(v: number): boolean {
  if (v === EMPTY) return true;
  if (!Number.isInteger(v) || v < 0 || v > 0xffff) return false;
  const c = decodeCell(v)!;
  const p = PIECES[c.piece];
  return !!p && c.part < p.w * p.h;
}

// ---- masks ----

const masks = new Map<number, Uint8Array>();

/** 16×16 Solid values for one cell value (cached). */
export function cellMask(v: number): Uint8Array {
  let m = masks.get(v);
  if (m) return m;
  m = new Uint8Array(T * T);
  const c = decodeCell(v);
  if (c) {
    const p = PIECES[c.piece];
    const cx = c.part % p.w;
    const cy = Math.floor(c.part / p.w);
    const W = p.w * T;
    const H = p.h * T;
    for (let ly = 0; ly < T; ly++) {
      for (let lx = 0; lx < T; lx++) {
        // Pixel centers, then undo the flips to get canonical coordinates.
        let x = cx * T + lx + 0.5;
        let y = cy * T + ly + 0.5;
        if (c.orient & FLIP_X) x = W - x;
        if (c.orient & FLIP_Y) y = H - y;
        if (p.inside(x, y)) m[ly * T + lx] = p.solid;
      }
    }
  }
  masks.set(v, m);
  return m;
}
