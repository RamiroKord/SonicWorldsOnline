// Constructor-mode overlay: grid, level bounds, start point, the piece under
// the cursor and the erase/fill previews. Drawn in world pixels on top of
// Renderer.drawEditorScene().

import type { CellRect } from './editor';
import type { BuildView } from './game';
import { HITBOX } from './playerDefs';
import { Solid } from './terrain';
import type { TileMap } from './tileMap';
import { PIECES, TILE, cellMask, encodeCell } from './tiles';

export type EditorTool = 'paint' | 'erase' | 'spawn';

export interface OverlayState {
  map: TileMap;
  tool: EditorTool;
  piece: number;
  orient: number;
  showGrid: boolean;
  /** Cell under the pointer. */
  hover: { c: number; r: number } | null;
  /** Rectangle fill being dragged. */
  fillRect: CellRect | null;
  /** Cells the erase tool would clear. */
  eraseCells: ReadonlyArray<readonly [number, number]>;
}

const pieceImages = new Map<string, HTMLCanvasElement>();

/** A piece drawn at 1 px per terrain pixel, for palettes and the cursor ghost. */
export function pieceCanvas(piece: number, orient: number): HTMLCanvasElement {
  const key = `${piece}:${orient}`;
  const cached = pieceImages.get(key);
  if (cached) return cached;
  const p = PIECES[piece];
  const canvas = document.createElement('canvas');
  canvas.width = p.w * TILE;
  canvas.height = p.h * TILE;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(canvas.width, canvas.height);
  for (let cy = 0; cy < p.h; cy++) {
    for (let cx = 0; cx < p.w; cx++) {
      const mask = cellMask(encodeCell(piece, cx + cy * p.w, orient));
      for (let ly = 0; ly < TILE; ly++) {
        for (let lx = 0; lx < TILE; lx++) {
          const v = mask[ly * TILE + lx];
          if (v === Solid.Empty) continue;
          const i = ((cy * TILE + ly) * canvas.width + cx * TILE + lx) * 4;
          const [r, g, b] = v === Solid.TopOnly ? [158, 230, 255] : [255, 211, 92];
          img.data[i] = r;
          img.data[i + 1] = g;
          img.data[i + 2] = b;
          img.data[i + 3] = 255;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  pieceImages.set(key, canvas);
  return canvas;
}

export function drawEditorOverlay(ctx: CanvasRenderingContext2D, view: BuildView, s: OverlayState): void {
  const { map } = s;
  const px = Math.max(1, Math.round(view.zoom / 2)); // lines stay visible when zoomed out
  ctx.setTransform(1, 0, 0, 1, -view.left, -view.top);

  if (s.showGrid) drawGrid(ctx, view, map, px);

  // Level bounds.
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = px;
  ctx.strokeRect(-px / 2, -px / 2, map.pixelWidth + px, map.pixelHeight + px);

  drawSpawn(ctx, map, px);

  if (s.fillRect) {
    const r = s.fillRect;
    ctx.fillStyle = 'rgba(255,211,92,0.35)';
    ctx.fillRect(r.c0 * TILE, r.r0 * TILE, (r.c1 - r.c0) * TILE, (r.r1 - r.r0) * TILE);
    ctx.strokeStyle = '#ffd35c';
    ctx.strokeRect(r.c0 * TILE, r.r0 * TILE, (r.c1 - r.c0) * TILE, (r.r1 - r.r0) * TILE);
  } else if (s.hover) {
    const { c, r } = s.hover;
    if (s.tool === 'paint') {
      const p = PIECES[s.piece];
      ctx.globalAlpha = 0.65;
      ctx.drawImage(pieceCanvas(s.piece, s.orient), c * TILE, r * TILE);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#ffd35c';
      ctx.strokeRect(c * TILE, r * TILE, p.w * TILE, p.h * TILE);
    } else if (s.tool === 'erase') {
      ctx.fillStyle = 'rgba(255,70,90,0.45)';
      for (const [x, y] of s.eraseCells) ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
      ctx.strokeStyle = '#ff4660';
      ctx.strokeRect(c * TILE, r * TILE, TILE, TILE);
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function drawGrid(ctx: CanvasRenderingContext2D, view: BuildView, map: TileMap, px: number): void {
  const x0 = Math.max(0, Math.floor(view.left / TILE));
  const x1 = Math.min(map.cols, Math.ceil((view.left + view.width) / TILE));
  const y0 = Math.max(0, Math.floor(view.top / TILE));
  const y1 = Math.min(map.rows, Math.ceil((view.top + view.height) / TILE));
  for (const major of [false, true]) {
    ctx.fillStyle = major ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.12)';
    for (let c = x0; c <= x1; c++) if ((c % 8 === 0) === major) ctx.fillRect(c * TILE, y0 * TILE, px, (y1 - y0) * TILE);
    for (let r = y0; r <= y1; r++) if ((r % 8 === 0) === major) ctx.fillRect(x0 * TILE, r * TILE, (x1 - x0) * TILE, px);
  }
}

function drawSpawn(ctx: CanvasRenderingContext2D, map: TileMap, px: number): void {
  const { w, h } = HITBOX.NORMAL;
  const x = Math.round(map.spawn.x - w / 2);
  const y = Math.round(map.spawn.y - h / 2);
  ctx.fillStyle = 'rgba(255,122,69,0.35)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#ff7a45';
  ctx.lineWidth = px;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = '#ff7a45';
  ctx.font = `bold ${8 * px}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('START', x + w / 2, y - 3 * px);
  ctx.textAlign = 'start';
}
