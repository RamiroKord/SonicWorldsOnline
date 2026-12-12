import { describe, expect, it } from 'vitest';
import { Editor, type CellRect } from '../src/engine/editor';
import { emptyFrame } from '../src/engine/input';
import { Player, State } from '../src/engine/player';
import { Solid } from '../src/engine/terrain';
import { LevelFileError, TileMap, parseLevel, serializeLevel } from '../src/engine/tileMap';
import { EMPTY, FLIP_X, FLIP_Y, PIECES, PIECE_INDEX, TILE, cellMask, decodeCell, encodeCell, isValidCell } from '../src/engine/tiles';

const id = (name: string) => PIECE_INDEX.get(name)!;
const solidCount = (m: Uint8Array) => m.reduce((n, v) => n + (v !== Solid.Empty ? 1 : 0), 0);

describe('tile pieces', () => {
  it('encodes and decodes cells', () => {
    const v = encodeCell(id('pipe8'), 63, FLIP_X | FLIP_Y);
    expect(decodeCell(v)).toEqual({ piece: id('pipe8'), part: 63, orient: 3 });
    expect(decodeCell(EMPTY)).toBeNull();
    expect(isValidCell(v)).toBe(true);
    expect(isValidCell(encodeCell(id('block'), 1, 0))).toBe(false); // a 1×1 piece has one part
    expect(isValidCell(encodeCell(PIECES.length, 0, 0))).toBe(false);
  });

  it('piece ids are unique and every piece fits the part bits', () => {
    expect(new Set(PIECES.map((p) => p.id)).size).toBe(PIECES.length);
    for (const p of PIECES) expect(p.w * p.h).toBeLessThanOrEqual(64);
  });

  it('a 45° slope rises to the right, and flips mirror it', () => {
    const m = cellMask(encodeCell(id('slope45'), 0, 0));
    expect(m[15 * TILE + 0]).toBe(Solid.Full); // bottom left
    expect(m[0 * TILE + 0]).toBe(Solid.Empty); // top left
    expect(m[0 * TILE + 15]).toBe(Solid.Full); // top right
    expect(solidCount(m)).toBeGreaterThan(110);
    expect(solidCount(m)).toBeLessThan(146);

    const fx = cellMask(encodeCell(id('slope45'), 0, FLIP_X));
    expect(fx[0 * TILE + 0]).toBe(Solid.Full);
    expect(fx[0 * TILE + 15]).toBe(Solid.Empty);
    const fy = cellMask(encodeCell(id('slope45'), 0, FLIP_Y));
    expect(fy[0 * TILE + 0]).toBe(Solid.Full); // a ceiling slope
    expect(fy[15 * TILE + 0]).toBe(Solid.Empty);
  });

  it('a multi-tile slope is continuous across its parts', () => {
    // 2×1 slope: the left part tops out at half height, the right part starts there.
    const left = cellMask(encodeCell(id('slope27'), 0, 0));
    const right = cellMask(encodeCell(id('slope27'), 1, 0));
    const surface = (m: Uint8Array, x: number) => {
      for (let y = 0; y < TILE; y++) if (m[y * TILE + x]) return y;
      return TILE;
    };
    expect(surface(left, 0)).toBe(16);
    expect(Math.abs(surface(left, 15) - surface(right, 0))).toBeLessThanOrEqual(1);
    expect(surface(right, 15)).toBe(0);
  });

  it('one-way platforms are TopOnly', () => {
    const m = cellMask(encodeCell(id('platform'), 0, 0));
    expect(m[0]).toBe(Solid.TopOnly);
    expect(m[15 * TILE]).toBe(Solid.Empty);
  });
});

describe('tile map', () => {
  it('rasterizes cells into terrain', () => {
    const map = new TileMap(32, 16);
    map.set(2, 3, encodeCell(id('block'), 0, 0));
    const level = map.toLevel();
    expect(level.terrain.width).toBe(32 * TILE);
    expect(level.terrain.get(2 * TILE, 3 * TILE)).toBe(Solid.Full);
    expect(level.terrain.get(3 * TILE, 3 * TILE)).toBe(Solid.Empty);
    expect(level.limits).toEqual({ left: 0, right: 32 * TILE, top: 0, bottom: 16 * TILE });

    map.set(2, 3, EMPTY);
    map.rasterize(level.terrain, 2, 3, 3, 4);
    expect(level.terrain.get(2 * TILE, 3 * TILE)).toBe(Solid.Empty);
  });

  it('round-trips through the file format', () => {
    const map = TileMap.starter('small');
    map.name = 'Round trip';
    map.set(10, 5, encodeCell(id('round4'), 7, FLIP_X));
    map.spawn = { x: 100, y: 200 };
    const file = JSON.parse(JSON.stringify(serializeLevel(map)));
    expect(file.cells.length).toBeLessThan(40); // run-length encoded
    const back = parseLevel(file);
    expect(back.name).toBe('Round trip');
    expect(back.cols).toBe(map.cols);
    expect(back.spawn).toEqual({ x: 100, y: 200 });
    expect(Array.from(back.cells)).toEqual(Array.from(map.cells));
  });

  it('remaps pieces by id', () => {
    const map = new TileMap(20, 14);
    map.set(0, 0, encodeCell(id('half'), 0, 0));
    const file = serializeLevel(map);
    // Same file, but with a piece table in a different order.
    file.pieces = ['half', 'block'];
    file.cells = file.cells.map((v, i) => (i % 2 === 0 && v !== EMPTY ? encodeCell(0, 0, 0) : v));
    expect(parseLevel(file).get(0, 0)).toBe(encodeCell(id('half'), 0, 0));
  });

  it('rejects bad files', () => {
    const good = () => serializeLevel(new TileMap(20, 14));
    const bad = (patch: object) => () => parseLevel({ ...good(), ...patch });
    expect(() => parseLevel(null)).toThrow(LevelFileError);
    expect(() => parseLevel({ hello: 1 })).toThrow(LevelFileError);
    expect(bad({ version: 99 })).toThrow(LevelFileError);
    expect(bad({ cols: 100000 })).toThrow(LevelFileError);
    expect(bad({ cols: 1024, rows: 256 })).toThrow(LevelFileError); // too many cells
    expect(bad({ cells: [0, 5] })).toThrow(LevelFileError); // too short
    expect(bad({ cells: [0, 20 * 14 + 1] })).toThrow(LevelFileError); // too long
    expect(bad({ cells: [encodeCell(200, 0, 0), 280] })).toThrow(LevelFileError); // no such piece
    expect(bad({ pieces: ['nope'], cells: [encodeCell(0, 0, 0), 280] })).toThrow(/does not know/);
    expect(bad({ cells: [encodeCell(0, 5, 0), 280] })).toThrow(LevelFileError); // part out of range
    expect(bad({ spawn: { x: 'a', y: 1 } })).toThrow(LevelFileError);
  });
});

describe('editor', () => {
  const setup = () => {
    const map = new TileMap(32, 16);
    const areas: Array<CellRect | null> = [];
    return { map, areas, editor: new Editor(map, (a) => areas.push(a)) };
  };

  it('places a multi-tile piece and erases it as a whole', () => {
    const { map, editor, areas } = setup();
    editor.place(4, 4, id('pipe4'), FLIP_X);
    expect(areas.at(-1)).toEqual({ c0: 4, r0: 4, c1: 8, r1: 8 });
    expect(decodeCell(map.get(7, 7))).toEqual({ piece: id('pipe4'), part: 15, orient: FLIP_X });

    editor.erase(6, 5);
    for (let r = 4; r < 8; r++) for (let c = 4; c < 8; c++) expect(map.get(c, r)).toBe(EMPTY);
  });

  it('erases only the cells that still belong to a piece', () => {
    const { map, editor } = setup();
    editor.place(0, 0, id('slope27'), 0);
    editor.place(1, 0, id('block'), 0); // overwrites the slope's right half
    editor.erase(0, 0);
    expect(map.get(0, 0)).toBe(EMPTY);
    expect(map.get(1, 0)).toBe(encodeCell(id('block'), 0, 0));
  });

  it('undoes and redoes a stroke as one step', () => {
    const { map, editor } = setup();
    const block = encodeCell(id('block'), 0, 0);
    editor.begin();
    editor.place(1, 1, id('block'), 0);
    editor.place(2, 1, id('block'), 0);
    editor.place(1, 1, id('half'), 0); // same cell twice in one stroke
    editor.setSpawn(50, 60);
    editor.end();
    editor.fill(0, 5, 3, 6, id('block'), 0);
    expect(map.get(3, 6)).toBe(block);

    editor.undo();
    expect(map.get(3, 6)).toBe(EMPTY);
    expect(map.get(2, 1)).toBe(block);
    editor.undo();
    expect(map.get(1, 1)).toBe(EMPTY);
    expect(map.get(2, 1)).toBe(EMPTY);
    expect(map.spawn).toEqual(new TileMap(32, 16).spawn);
    expect(editor.canUndo).toBe(false);

    editor.redo();
    expect(map.get(1, 1)).toBe(encodeCell(id('half'), 0, 0));
    expect(map.spawn).toEqual({ x: 50, y: 60 });
    editor.place(9, 9, id('block'), 0); // a new edit clears redo
    expect(editor.canRedo).toBe(false);
  });

  it('ignores edits outside the level', () => {
    const { map, editor } = setup();
    editor.place(30, 14, id('pipe4'), 0); // only a 2×2 corner fits
    expect(map.get(31, 15)).not.toBe(EMPTY);
    editor.place(-5, -5, id('block'), 0);
    expect(editor.canUndo).toBe(true);
  });
});

describe('playing a constructor level', () => {
  it('runs up a row of slopes onto a plateau', () => {
    const map = TileMap.starter('small'); // ground top at row 28
    const editor = new Editor(map);
    const slope = id('slope27');
    // Ramp up three rows: 2×1 slopes stacked on blocks, then a plateau.
    for (let step = 0; step < 3; step++) {
      const r = 27 - step;
      editor.place(20 + step * 2, r, slope, 0);
      editor.fill(22 + step * 2, r, 60, r, id('block'), 0);
    }
    const level = map.toLevel();
    const p = new Player(level.terrain);
    p.spawn = level.spawn;
    p.limits = level.limits;
    p.respawn();

    for (let i = 0; i < 60 * 3; i++) p.update({ ...emptyFrame(), right: true }, 1 / 60);
    expect(p.deaths).toBe(0);
    expect(p.x).toBeGreaterThan(40 * TILE);
    expect(p.state).toBe(State.Normal);
    expect(p.y).toBeLessThan(25 * TILE); // standing on the plateau (top at row 25)
  });

  it('dies in a pit and respawns at the start point', () => {
    const map = TileMap.starter('small');
    const editor = new Editor(map);
    for (let r = 28; r < 32; r++) for (let c = 12; c < 20; c++) editor.erase(c, r);
    const level = map.toLevel();
    const p = new Player(level.terrain);
    p.spawn = level.spawn;
    p.limits = level.limits;
    p.respawn();
    for (let i = 0; i < 60 * 3 && p.deaths === 0; i++) p.update({ ...emptyFrame(), right: true }, 1 / 60);
    expect(p.deaths).toBe(1);
    expect(p.x).toBe(level.spawn.x);
  });
});
