// Constructor-mode editing operations on a TileMap, with undo/redo.
// DOM-free: the UI turns pointer input into these calls.

import type { Point, TileMap } from './tileMap';
import { EMPTY, PIECES, decodeCell, encodeCell } from './tiles';

/** Cell rectangle [c0, c1) × [r0, r1). */
export interface CellRect {
  c0: number;
  r0: number;
  c1: number;
  r1: number;
}

interface Stroke {
  /** Cell index → [before, after]. */
  cells: Map<number, [number, number]>;
  spawn?: [Point, Point];
}

const MAX_UNDO = 200;

export class Editor {
  private stroke: Stroke | null = null;
  private undoStack: Stroke[] = [];
  private redoStack: Stroke[] = [];

  /**
   * @param onChange called after cells change, with the changed area, so the
   * caller can re-rasterize the terrain. Spawn changes report null.
   */
  constructor(
    readonly map: TileMap,
    private readonly onChange: (area: CellRect | null) => void = () => {},
  ) {}

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Group the edits that follow into one undo step. */
  begin(): void {
    this.end();
    this.stroke = { cells: new Map() };
  }

  end(): void {
    const s = this.stroke;
    this.stroke = null;
    if (!s || (s.cells.size === 0 && !s.spawn)) return;
    this.undoStack.push(s);
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  /** Place a piece with its top-left cell at (c, r). Parts outside the level are dropped. */
  place(c: number, r: number, piece: number, orient: number): void {
    const p = PIECES[piece];
    this.edit((set) => {
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) set(c + x, r + y, encodeCell(piece, x + y * p.w, orient));
    });
  }

  /** Fill a rectangle of cells (inclusive corners, any order) with a 1×1 piece. */
  fill(ca: number, ra: number, cb: number, rb: number, piece: number, orient: number): void {
    const v = encodeCell(piece, 0, orient);
    this.edit((set) => {
      for (let r = Math.min(ra, rb); r <= Math.max(ra, rb); r++) for (let c = Math.min(ca, cb); c <= Math.max(ca, cb); c++) set(c, r, v);
    });
  }

  /** Erase the piece covering (c, r): every cell still belonging to the same placement. */
  erase(c: number, r: number): void {
    const cells = this.pieceCells(c, r);
    if (cells.length === 0) return;
    this.edit((set) => {
      for (const [x, y] of cells) set(x, y, EMPTY);
    });
  }

  /** Cells of the placed piece that covers (c, r); [] for an empty cell. */
  pieceCells(c: number, r: number): Array<[number, number]> {
    const info = decodeCell(this.map.get(c, r));
    if (!info) return [];
    const p = PIECES[info.piece];
    const oc = c - (info.part % p.w);
    const or = r - Math.floor(info.part / p.w);
    const out: Array<[number, number]> = [];
    for (let y = 0; y < p.h; y++) {
      for (let x = 0; x < p.w; x++) {
        if (this.map.get(oc + x, or + y) === encodeCell(info.piece, x + y * p.w, info.orient)) out.push([oc + x, or + y]);
      }
    }
    return out;
  }

  setSpawn(x: number, y: number): void {
    const map = this.map;
    const next = { x: Math.min(map.pixelWidth, Math.max(0, Math.round(x))), y: Math.min(map.pixelHeight, Math.max(0, Math.round(y))) };
    const own = !this.stroke;
    if (own) this.begin();
    const s = this.stroke!;
    s.spawn = [s.spawn?.[0] ?? { ...map.spawn }, next];
    map.spawn = { ...next };
    if (own) this.end();
    this.onChange(null);
  }

  undo(): void {
    this.end();
    const s = this.undoStack.pop();
    if (!s) return;
    this.apply(s, 0);
    this.redoStack.push(s);
  }

  redo(): void {
    this.end();
    const s = this.redoStack.pop();
    if (!s) return;
    this.apply(s, 1);
    this.undoStack.push(s);
  }

  // ---- internals ----

  /** Run edits through set(), record them in the current stroke (or a one-off one) and report the area. */
  private edit(body: (set: (c: number, r: number, v: number) => void) => void): void {
    const own = !this.stroke;
    if (own) this.begin();
    const stroke = this.stroke!;
    const map = this.map;
    const area: CellRect = { c0: Infinity, r0: Infinity, c1: -Infinity, r1: -Infinity };
    body((c, r, v) => {
      if (!map.inBounds(c, r)) return;
      const i = r * map.cols + c;
      const before = map.cells[i];
      if (before === v) return;
      const rec = stroke.cells.get(i);
      if (rec) rec[1] = v;
      else stroke.cells.set(i, [before, v]);
      map.cells[i] = v;
      grow(area, c, r);
    });
    if (own) this.end();
    if (area.c1 >= area.c0) this.onChange(area);
  }

  private apply(s: Stroke, side: 0 | 1): void {
    const map = this.map;
    const area: CellRect = { c0: Infinity, r0: Infinity, c1: -Infinity, r1: -Infinity };
    for (const [i, pair] of s.cells) {
      map.cells[i] = pair[side];
      grow(area, i % map.cols, Math.floor(i / map.cols));
    }
    if (s.spawn) map.spawn = { ...s.spawn[side] };
    this.onChange(area.c1 >= area.c0 ? area : null);
  }
}

function grow(a: CellRect, c: number, r: number): void {
  a.c0 = Math.min(a.c0, c);
  a.r0 = Math.min(a.r0, r);
  a.c1 = Math.max(a.c1, c + 1);
  a.r1 = Math.max(a.r1, r + 1);
}
