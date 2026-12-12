// Constructor-mode level: a grid of tile cells, its start point, and the
// JSON file format it is saved in. Rasterizes into a Terrain for play.

import type { Level } from './level';
import { HITBOX } from './playerDefs';
import { Terrain } from './terrain';
import { EMPTY, PIECES, PIECE_INDEX, TILE, cellMask, decodeCell, encodeCell, isValidCell } from './tiles';

export const LEVEL_FORMAT = 'worlds-online-level';
export const LEVEL_VERSION = 1;
export const MAX_COLS = 1024;
export const MAX_ROWS = 256;
/** Caps the terrain at 16 Mpx (16 MB). */
export const MAX_CELLS = 65536;
export const MAX_NAME = 60;

export const LEVEL_SIZES = {
  small: { cols: 128, rows: 32 },
  medium: { cols: 256, rows: 48 },
  large: { cols: 512, rows: 64 },
} as const;
export type LevelSize = keyof typeof LEVEL_SIZES;

export interface Point {
  x: number;
  y: number;
}

export class TileMap {
  readonly cells: Uint16Array;
  name = 'My Level';
  /** Player start (the player's center, in pixels). */
  spawn: Point;

  constructor(
    readonly cols: number,
    readonly rows: number,
  ) {
    if (!validSize(cols, rows)) throw new Error(`Invalid level size ${cols}×${rows}.`);
    this.cells = new Uint16Array(cols * rows);
    this.spawn = { x: 3 * TILE, y: TILE * 2 };
  }

  get pixelWidth(): number {
    return this.cols * TILE;
  }
  get pixelHeight(): number {
    return this.rows * TILE;
  }

  inBounds(c: number, r: number): boolean {
    return c >= 0 && r >= 0 && c < this.cols && r < this.rows;
  }

  get(c: number, r: number): number {
    return this.inBounds(c, r) ? this.cells[r * this.cols + c] : EMPTY;
  }

  set(c: number, r: number, v: number): void {
    if (this.inBounds(c, r)) this.cells[r * this.cols + c] = v;
  }

  /** Write cells [c0, c1) × [r0, r1) into the terrain. */
  rasterize(terrain: Terrain, c0 = 0, r0 = 0, c1 = this.cols, r1 = this.rows): void {
    c0 = Math.max(0, c0);
    r0 = Math.max(0, r0);
    c1 = Math.min(this.cols, c1);
    r1 = Math.min(this.rows, r1);
    const tw = terrain.width;
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) {
        const mask = cellMask(this.cells[r * this.cols + c]);
        for (let ly = 0; ly < TILE; ly++) {
          const row = (r * TILE + ly) * tw + c * TILE;
          terrain.data.set(mask.subarray(ly * TILE, ly * TILE + TILE), row);
        }
      }
    }
  }

  /** A playable level. After editing cells, rasterize() the changed area into its terrain again. */
  toLevel(): Level {
    const terrain = new Terrain(this.pixelWidth, this.pixelHeight);
    this.rasterize(terrain);
    return {
      name: this.name,
      terrain,
      spawn: { ...this.spawn },
      limits: { left: 0, right: this.pixelWidth, top: 0, bottom: this.pixelHeight },
    };
  }

  /** A new level with flat ground along the bottom. */
  static starter(size: LevelSize = 'medium'): TileMap {
    const { cols, rows } = LEVEL_SIZES[size];
    const map = new TileMap(cols, rows);
    const block = encodeCell(PIECE_INDEX.get('block')!, 0, 0);
    const groundTop = rows - 4;
    for (let r = groundTop; r < rows; r++) for (let c = 0; c < cols; c++) map.set(c, r, block);
    map.spawn = { x: 4 * TILE, y: groundTop * TILE - HITBOX.NORMAL.h / 2 - 1 };
    return map;
  }
}

function validSize(cols: number, rows: number): boolean {
  return Number.isInteger(cols) && Number.isInteger(rows) && cols >= 20 && rows >= 14 && cols <= MAX_COLS && rows <= MAX_ROWS && cols * rows <= MAX_CELLS;
}

// ---- file format ----

export interface LevelFileV1 {
  format: typeof LEVEL_FORMAT;
  version: 1;
  name: string;
  cols: number;
  rows: number;
  spawn: Point;
  /** Piece ids; a cell's piece number indexes this table, not the catalog. */
  pieces: string[];
  /** Run-length encoded cells, row by row: [value, count, value, count, …]. */
  cells: number[];
}

export class LevelFileError extends Error {}

export function serializeLevel(map: TileMap): LevelFileV1 {
  const cells: number[] = [];
  const data = map.cells;
  for (let i = 0; i < data.length; ) {
    const v = data[i];
    let n = 1;
    while (i + n < data.length && data[i + n] === v) n++;
    cells.push(v, n);
    i += n;
  }
  return {
    format: LEVEL_FORMAT,
    version: LEVEL_VERSION,
    name: map.name,
    cols: map.cols,
    rows: map.rows,
    spawn: { x: Math.round(map.spawn.x), y: Math.round(map.spawn.y) },
    pieces: PIECES.map((p) => p.id),
    cells,
  };
}

/** Parse and validate an untrusted level file (already JSON-decoded). */
export function parseLevel(json: unknown): TileMap {
  const fail = (msg: string): never => {
    throw new LevelFileError(msg);
  };
  if (!json || typeof json !== 'object') fail('Not a level file.');
  const f = json as Partial<LevelFileV1>;
  if (f.format !== LEVEL_FORMAT) fail('Not a Worlds Online level file.');
  if (f.version !== LEVEL_VERSION) fail(`Unsupported level version ${String(f.version)}.`);
  const { cols, rows } = f as LevelFileV1;
  if (!validSize(cols, rows)) fail('The level size is invalid or too large.');

  if (!Array.isArray(f.pieces) || f.pieces.length > 255 || !f.pieces.every((p) => typeof p === 'string')) fail('The piece table is invalid.');
  const remap = f.pieces!.map((id) => PIECE_INDEX.get(id) ?? -1);

  const map = new TileMap(cols, rows);
  if (!Array.isArray(f.cells) || f.cells.length % 2 !== 0) fail('The cell data is invalid.');
  const cells = f.cells!;
  let at = 0;
  for (let i = 0; i < cells.length; i += 2) {
    const v = cells[i];
    const n = cells[i + 1];
    if (!Number.isInteger(n) || n < 1 || at + n > map.cells.length) fail('The cell data does not match the level size.');
    let out = EMPTY;
    if (v !== EMPTY) {
      if (!Number.isInteger(v) || v < 0 || v > 0xffff) fail('The cell data is invalid.');
      const c = decodeCell(v)!;
      const piece = remap[c.piece];
      if (piece === undefined || piece < 0) fail(`The level uses a piece this version does not know (${String(f.pieces![c.piece])}).`);
      out = encodeCell(piece, c.part, c.orient);
      if (!isValidCell(out)) fail('The cell data is invalid.');
    }
    map.cells.fill(out, at, at + n);
    at += n;
  }
  if (at !== map.cells.length) fail('The cell data does not match the level size.');

  const s = f.spawn;
  if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.y)) fail('The start point is invalid.');
  map.spawn = { x: clampNum(s!.x, 0, map.pixelWidth), y: clampNum(s!.y, 0, map.pixelHeight) };

  if (typeof f.name === 'string') map.name = f.name.slice(0, MAX_NAME);
  return map;
}

const clampNum = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
