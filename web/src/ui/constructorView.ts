// Constructor mode: build a tile level, test-play it, save it in the browser,
// and export/import it as a JSON file.

import type { AppUser, AuthService } from '../auth/service';
import type { CellRect, Editor } from '../engine/editor';
import type { EditorTool, OverlayState } from '../engine/editorOverlay';
import type { Game } from '../engine/game';
import type { Level } from '../engine/level';
import type { LevelSize, TileMap } from '../engine/tileMap';
import { h } from './dom';
import { loadLocalLevel, saveLocalLevel } from './levelStore';
import type { PlayView } from './playView';
import { appHeader, fitCanvas } from './shell';

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const SAVE_DELAY_MS = 600;
const PREVIEW_PX = 48;

type Drag =
  | { kind: 'paint' | 'erase'; c: number; r: number }
  | { kind: 'fill'; c: number; r: number }
  | { kind: 'spawn' }
  | { kind: 'pan'; clientX: number; clientY: number; camX: number; camY: number };

export async function renderConstructorView(root: HTMLElement, auth: AuthService, user: AppUser): Promise<PlayView> {
  const canvas = h('canvas', { class: 'game-canvas', 'aria-label': 'Level editor', tabindex: '0' });
  const stage = h('div', { class: 'stage' }, canvas);
  const toolbar = h('div', { class: 'toolbar', role: 'toolbar', 'aria-label': 'Constructor tools' });
  const palette = h('aside', { class: 'palette', 'aria-label': 'Pieces' });
  const help = h(
    'p',
    { class: 'help' },
    'Left click: place · Shift+drag: fill a rectangle (1×1 pieces) · Right click: erase · Middle drag or Space+drag: pan · Arrows/WASD: scroll · Wheel: zoom · ' +
      'B brush · E eraser · P start point · F/V flip · [ ] or 1–9 pieces · G grid · Ctrl+Z / Ctrl+Y undo/redo · T test play',
  );
  root.replaceChildren(h('div', { class: 'play-page' }, ...appHeader(auth, user, 'build'), toolbar, h('div', { class: 'build-main' }, palette, stage), help));

  // The engine is code-split: it only loads once someone is signed in.
  const [{ Game }, { TileMap, LEVEL_SIZES, LevelFileError, MAX_NAME, parseLevel, serializeLevel }, { Editor }, { drawEditorOverlay, pieceCanvas }, { PIECES, TILE }, { HITBOX }] =
    await Promise.all([
      import('../engine/game'),
      import('../engine/tileMap'),
      import('../engine/editor'),
      import('../engine/editorOverlay'),
      import('../engine/tiles'),
      import('../engine/playerDefs'),
    ]);

  // ---- state ----

  let map: TileMap = restore();
  let level!: Level;
  let game!: Game;
  let editor!: Editor;
  let tool: EditorTool = 'paint';
  let piece = 0;
  let orient = 0;
  let showGrid = true;
  let hover: { c: number; r: number } | null = null;
  let fillRect: CellRect | null = null;
  let drag: Drag | null = null;
  let spaceHeld = false;
  let saveTimer = 0;
  let unsaved = false;

  let restoreFailed = false;
  function restore(): TileMap {
    const saved = loadLocalLevel(user.uid);
    if (saved) {
      try {
        return parseLevel(saved);
      } catch (e) {
        console.warn('Could not load the saved constructor level:', e);
        restoreFailed = true;
      }
    }
    return TileMap.starter();
  }

  const overlayState = (): OverlayState => ({
    map,
    tool,
    piece,
    orient,
    showGrid,
    hover,
    fillRect,
    eraseCells: tool === 'erase' && hover ? editor.pieceCells(hover.c, hover.r) : [],
  });

  // ---- toolbar ----

  const status = h('span', { class: 'status', role: 'status' });
  const btn = (label: string, title: string, onclick: () => void) => h('button', { type: 'button', class: 'secondary small', title, onclick }, label);

  const testBtn = h('button', { type: 'button', class: 'primary small', title: 'Test play from the start point (T)', onclick: () => toggleTest() }, '▶ Test');
  const toolBtns: Record<EditorTool, HTMLButtonElement> = {
    paint: btn('Brush', 'Place pieces (B)', () => setTool('paint')),
    erase: btn('Eraser', 'Erase pieces (E)', () => setTool('erase')),
    spawn: btn('Start point', 'Set where the player starts (P)', () => setTool('spawn')),
  };
  const flipXBtn = btn('Flip ↔', 'Mirror the piece left/right (F)', () => setOrient(orient ^ 1));
  const flipYBtn = btn('Flip ↕', 'Mirror the piece up/down, for ceilings (V)', () => setOrient(orient ^ 2));
  const undoBtn = btn('Undo', 'Undo (Ctrl+Z)', () => editor.undo());
  const redoBtn = btn('Redo', 'Redo (Ctrl+Y)', () => editor.redo());
  const gridBtn = btn('Grid', 'Show the grid (G)', () => {
    showGrid = !showGrid;
    refresh();
  });
  const zoomOutBtn = btn('−', 'Zoom out (−)', () => zoomBy(1));
  const zoomInBtn = btn('+', 'Zoom in (+)', () => zoomBy(-1));

  const nameInput = h('input', { class: 'field', type: 'text', 'aria-label': 'Level name', maxlength: String(MAX_NAME) });
  nameInput.addEventListener('input', () => {
    map.name = nameInput.value.slice(0, MAX_NAME);
    scheduleSave();
  });

  const sizeSelect = h(
    'select',
    { class: 'field', 'aria-label': 'Size of a new level' },
    ...(Object.keys(LEVEL_SIZES) as LevelSize[]).map((k) => {
      const { cols, rows } = LEVEL_SIZES[k];
      return h('option', { value: k, selected: k === 'medium' }, `${k[0].toUpperCase()}${k.slice(1)} (${cols}×${rows})`);
    }),
  );
  const newBtn = btn('New', 'Start a new level of the chosen size', () => {
    if (!confirm('Start a new level? The current one will be replaced. Export it first if you want to keep it.')) return;
    mount(TileMap.starter(sizeSelect.value as LevelSize));
    saveNow();
    setStatus('New level started.');
  });

  const fileInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  fileInput.addEventListener('change', () => void importFile());
  const importBtn = btn('Import', 'Load a level file', () => fileInput.click());
  const exportBtn = btn('Export', 'Download this level as a file', exportFile);

  toolbar.append(
    h('div', { class: 'tool-group' }, testBtn),
    h('div', { class: 'tool-group' }, toolBtns.paint, toolBtns.erase, toolBtns.spawn),
    h('div', { class: 'tool-group' }, flipXBtn, flipYBtn),
    h('div', { class: 'tool-group' }, undoBtn, redoBtn),
    h('div', { class: 'tool-group' }, gridBtn, zoomOutBtn, zoomInBtn),
    h('span', { class: 'spacer' }),
    h('div', { class: 'tool-group' }, nameInput),
    h('div', { class: 'tool-group' }, sizeSelect, newBtn, importBtn, exportBtn, fileInput),
    status,
  );

  // ---- palette ----

  const pieceBtns = PIECES.map((p, i) => {
    const preview = h('canvas', { class: 'piece-preview' });
    const key = i < 9 ? ` (${i + 1})` : '';
    const b = h('button', { type: 'button', class: 'piece-btn', title: p.name + key, 'aria-label': p.name, onclick: () => selectPiece(i) }, preview, h('span', {}, p.name));
    return { b, preview };
  });
  palette.append(...pieceBtns.map((x) => x.b));

  function drawPreviews(): void {
    PIECES.forEach((p, i) => {
      const src = pieceCanvas(i, orient);
      const c = pieceBtns[i].preview;
      c.width = src.width;
      c.height = src.height;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(src, 0, 0);
      const s = PREVIEW_PX / (TILE * Math.max(p.w, p.h));
      c.style.width = `${src.width * s}px`;
      c.style.height = `${src.height * s}px`;
    });
  }

  // ---- game + editor ----

  const unfit = fitCanvas(canvas, stage, 72);

  function mount(next: TileMap): void {
    if (game) game.destroy();
    drag = null;
    fillRect = null;
    map = next;
    level = map.toLevel();
    game = new Game(canvas, level);
    editor = new Editor(map, onEdit);
    game.onBuildOverlay = (ctx, view) => drawEditorOverlay(ctx, view, overlayState());
    game.setMode('build');
    game.start();
    nameInput.value = map.name;
    refresh();
  }

  function onEdit(area: CellRect | null): void {
    level.spawn = { ...map.spawn };
    if (area) {
      map.rasterize(level.terrain, area.c0, area.r0, area.c1, area.r1);
      game.renderer.invalidate(area.c0 * TILE, area.r0 * TILE, area.c1 * TILE, area.r1 * TILE);
    }
    scheduleSave();
    refresh();
  }

  function refresh(): void {
    const building = game.mode === 'build';
    testBtn.textContent = building ? '▶ Test' : '■ Stop';
    testBtn.title = building ? 'Test play from the start point (T)' : 'Back to building (T)';
    for (const [t, b] of Object.entries(toolBtns)) b.setAttribute('aria-pressed', String(t === tool));
    flipXBtn.setAttribute('aria-pressed', String(!!(orient & 1)));
    flipYBtn.setAttribute('aria-pressed', String(!!(orient & 2)));
    gridBtn.setAttribute('aria-pressed', String(showGrid));
    undoBtn.disabled = !building || !editor.canUndo;
    redoBtn.disabled = !building || !editor.canRedo;
    zoomOutBtn.disabled = !building || game.buildZoom >= 4;
    zoomInBtn.disabled = !building || game.buildZoom <= 1;
    pieceBtns.forEach(({ b }, i) => b.setAttribute('aria-pressed', String(i === piece && tool === 'paint')));
    palette.classList.toggle('disabled', !building);
    toolbar.classList.toggle('testing', !building);
    canvas.style.cursor = !building ? '' : drag?.kind === 'pan' ? 'grabbing' : spaceHeld ? 'grab' : 'crosshair';
  }

  function setTool(t: EditorTool): void {
    tool = t;
    refresh();
  }

  function selectPiece(i: number): void {
    piece = (i + PIECES.length) % PIECES.length;
    tool = 'paint';
    refresh();
  }

  function setOrient(o: number): void {
    orient = o & 3;
    tool = 'paint';
    drawPreviews();
    refresh();
  }

  function toggleTest(): void {
    finishDrag();
    hover = null;
    game.setMode(game.mode === 'build' ? 'play' : 'build');
    canvas.focus();
    refresh();
  }

  function zoomBy(step: number, anchor?: { fx: number; fy: number }): void {
    if (game.mode !== 'build') return;
    const fx = anchor?.fx ?? 0.5;
    const fy = anchor?.fy ?? 0.5;
    const before = game.buildView;
    const wx = before.left + fx * before.width;
    const wy = before.top + fy * before.height;
    game.setBuildZoom(game.buildZoom + step);
    const after = game.buildView;
    // Keep the world point under the anchor where it was.
    game.buildCam.x = wx - fx * after.width + after.width / 2;
    game.buildCam.y = wy - fy * after.height + after.height / 2;
    game.clampBuildCam();
    refresh();
  }

  // ---- saving, import, export ----

  function setStatus(text: string, error = false): void {
    status.textContent = text;
    status.classList.toggle('error', error);
  }

  function scheduleSave(): void {
    unsaved = true;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveNow, SAVE_DELAY_MS);
  }

  function saveNow(): void {
    clearTimeout(saveTimer);
    try {
      saveLocalLevel(user.uid, serializeLevel(map));
      unsaved = false;
      setStatus('Saved in this browser.');
    } catch (e) {
      console.error(e);
      setStatus('Not saved: browser storage is full or blocked. Export the level to keep it.', true);
    }
  }

  const flush = () => {
    if (unsaved) saveNow();
  };

  async function importFile(): Promise<void> {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) return setStatus('That file is too large to be a level.', true);
    try {
      const next = parseLevel(JSON.parse(await file.text()));
      mount(next);
      saveNow();
      setStatus(`Imported “${next.name}”.`);
    } catch (e) {
      setStatus(e instanceof LevelFileError ? e.message : e instanceof SyntaxError ? 'That file is not valid JSON.' : 'Could not read that file.', true);
    }
  }

  function exportFile(): void {
    const blob = new Blob([JSON.stringify(serializeLevel(map))], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const base = map.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'level';
    const a = h('a', { href: url, download: `${base}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---- pointer ----

  function pointerWorld(e: { clientX: number; clientY: number }) {
    const rect = canvas.getBoundingClientRect();
    const v = game.buildView;
    const fx = (e.clientX - rect.left) / rect.width;
    const fy = (e.clientY - rect.top) / rect.height;
    const x = v.left + fx * v.width;
    const y = v.top + fy * v.height;
    return { x, y, c: Math.floor(x / TILE), r: Math.floor(y / TILE), fx, fy, scale: v.width / rect.width };
  }

  /** Cells on the line from a to b, excluding a. */
  function* cellsBetween(c0: number, r0: number, c1: number, r1: number): Generator<[number, number]> {
    const n = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0));
    for (let i = 1; i <= n; i++) yield [Math.round(c0 + ((c1 - c0) * i) / n), Math.round(r0 + ((r1 - r0) * i) / n)];
  }

  const spawnFromFeet = (x: number, y: number) => editor.setSpawn(x, y - HITBOX.NORMAL.h / 2);

  function onPointerDown(e: PointerEvent): void {
    if (game.mode !== 'build' || drag) return;
    canvas.focus();
    const p = pointerWorld(e);
    if (e.button === 1 || (e.button === 0 && spaceHeld)) {
      drag = { kind: 'pan', clientX: e.clientX, clientY: e.clientY, camX: game.buildCam.x, camY: game.buildCam.y };
    } else if (e.button === 2 || (e.button === 0 && tool === 'erase')) {
      editor.begin();
      editor.erase(p.c, p.r);
      drag = { kind: 'erase', c: p.c, r: p.r };
    } else if (e.button === 0 && tool === 'spawn') {
      editor.begin();
      spawnFromFeet(p.x, p.y);
      drag = { kind: 'spawn' };
    } else if (e.button === 0 && tool === 'paint') {
      const pc = PIECES[piece];
      if (e.shiftKey && pc.w === 1 && pc.h === 1) {
        drag = { kind: 'fill', c: p.c, r: p.r };
        fillRect = { c0: p.c, r0: p.r, c1: p.c + 1, r1: p.r + 1 };
      } else {
        editor.begin();
        editor.place(p.c, p.r, piece, orient);
        drag = { kind: 'paint', c: p.c, r: p.r };
      }
    } else {
      return;
    }
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    refresh();
  }

  function onPointerMove(e: PointerEvent): void {
    if (game.mode !== 'build') return;
    const p = pointerWorld(e);
    hover = { c: p.c, r: p.r };
    if (!drag) return;
    switch (drag.kind) {
      case 'pan':
        game.buildCam.x = drag.camX - (e.clientX - drag.clientX) * p.scale;
        game.buildCam.y = drag.camY - (e.clientY - drag.clientY) * p.scale;
        game.clampBuildCam();
        break;
      case 'erase':
        for (const [c, r] of cellsBetween(drag.c, drag.r, p.c, p.r)) editor.erase(c, r);
        drag.c = p.c;
        drag.r = p.r;
        break;
      case 'paint': {
        const pc = PIECES[piece];
        if (pc.w === 1 && pc.h === 1) {
          for (const [c, r] of cellsBetween(drag.c, drag.r, p.c, p.r)) editor.place(c, r, piece, orient);
          drag.c = p.c;
          drag.r = p.r;
        } else if (Math.abs(p.c - drag.c) >= pc.w || Math.abs(p.r - drag.r) >= pc.h) {
          // Bigger pieces tile edge to edge along the drag (a row of slopes).
          const c = drag.c + Math.trunc((p.c - drag.c) / pc.w) * pc.w;
          const r = drag.r + Math.trunc((p.r - drag.r) / pc.h) * pc.h;
          editor.place(c, r, piece, orient);
          drag.c = c;
          drag.r = r;
        }
        break;
      }
      case 'fill':
        fillRect = { c0: Math.min(drag.c, p.c), r0: Math.min(drag.r, p.r), c1: Math.max(drag.c, p.c) + 1, r1: Math.max(drag.r, p.r) + 1 };
        break;
      case 'spawn':
        spawnFromFeet(p.x, p.y);
        break;
    }
  }

  function finishDrag(): void {
    if (drag?.kind === 'fill' && fillRect) editor.fill(fillRect.c0, fillRect.r0, fillRect.c1 - 1, fillRect.r1 - 1, piece, orient);
    fillRect = null;
    drag = null;
    editor.end();
    refresh();
  }

  // Trackpads send many small wheel events: zoom one step per notch's worth.
  let wheelAcc = 0;
  function onWheel(e: WheelEvent): void {
    if (game.mode !== 'build') return;
    e.preventDefault();
    wheelAcc += e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY : Math.sign(e.deltaY) * 100;
    if (Math.abs(wheelAcc) < 60) return;
    const p = pointerWorld(e);
    zoomBy(Math.sign(wheelAcc), { fx: p.fx, fy: p.fy });
    wheelAcc = 0;
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', finishDrag);
  canvas.addEventListener('pointercancel', finishDrag);
  canvas.addEventListener('pointerleave', () => {
    if (!drag) hover = null;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', onWheel, { passive: false });

  // ---- keyboard ----

  const typing = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (typing(e) || e.altKey || e.metaKey) return;
    if (e.code === 'KeyT' && !e.ctrlKey) {
      e.preventDefault();
      if (!e.repeat) toggleTest();
      return;
    }
    if (game.mode !== 'build') return;
    if (e.ctrlKey) {
      if (e.code === 'KeyZ' && !e.shiftKey) editor.undo();
      else if (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey)) editor.redo();
      else return;
      e.preventDefault();
      return;
    }
    const digit = /^Digit([1-9])$/.exec(e.code);
    if (digit) selectPiece(Number(digit[1]) - 1);
    else if (e.code === 'BracketLeft') selectPiece(piece - 1);
    else if (e.code === 'BracketRight') selectPiece(piece + 1);
    else if (e.code === 'KeyB') setTool('paint');
    else if (e.code === 'KeyE') setTool('erase');
    else if (e.code === 'KeyP') setTool('spawn');
    else if (e.code === 'KeyF') setOrient(orient ^ 1);
    else if (e.code === 'KeyV') setOrient(orient ^ 2);
    else if (e.code === 'KeyG') {
      showGrid = !showGrid;
      refresh();
    } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') zoomBy(1);
    else if (e.code === 'Equal' || e.code === 'NumpadAdd') zoomBy(-1);
    else if (e.code === 'Space') {
      spaceHeld = true;
      refresh();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'Space' && spaceHeld) {
      spaceHeld = false;
      refresh();
    }
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('pagehide', flush);

  mount(map);
  drawPreviews();
  if (restoreFailed) setStatus('Your saved level could not be loaded, so a new one was started. Editing will overwrite the old save.', true);
  else setStatus('Changes are saved in this browser.');
  canvas.focus();

  return {
    destroy() {
      flush();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pagehide', flush);
      unfit();
      game.destroy();
    },
  };
}
