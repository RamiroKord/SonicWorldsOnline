// Canvas 2D renderer at the original 320×224 resolution, scaled up with
// nearest-neighbour by CSS. Terrain art is procedural; the background and
// player skin are optional images (see sprites.ts).

import { DEG } from './math';
import type { Camera } from './camera';
import type { Player } from './player';
import { HITBOX } from './playerDefs';
import { frameIndex, loadEHZBackground, type EHZBackground, type Skin } from './sprites';
import { Solid, type Terrain } from './terrain';

export const VIEW_W = 320;
export const VIEW_H = 224;
const CHUNK = 256;
const EDGE_SHADE = 6;

type RGB = readonly [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

const PALETTE = {
  edge1: hex('#9be7a1'),
  edge2: hex('#4caf6a'),
  edge3: hex('#2f6e46'),
  dirtA: hex('#8c6247'),
  dirtB: hex('#7b543c'),
  dirtLine: hex('#6a4632'),
  plankTop: hex('#f2dcae'),
  plank: hex('#c69c66'),
};

export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  private chunks = new Map<string, HTMLCanvasElement>();
  private animTime = 0;
  private poseTime = 0;
  private lastPose = '';
  showDebug = false;
  /** Size of the view in world pixels (the canvas resolution). Larger than 320×224 only when zoomed out in constructor mode. */
  viewW = VIEW_W;
  viewH = VIEW_H;
  /** Optional player sprite skin; null draws the placeholder character. */
  skin: Skin | null = null;
  private ehzBackground: EHZBackground | null = null;
  private backgroundTime = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly terrain: Terrain,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not supported in this browser.');
    this.ctx = ctx;
    this.setViewSize(VIEW_W, VIEW_H);
    void loadEHZBackground().then((background) => (this.ehzBackground = background));
  }

  setViewSize(w: number, h: number): void {
    this.viewW = w;
    this.viewH = h;
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx.imageSmoothingEnabled = false; // reset by resizing
  }

  /** Forget cached terrain art over a pixel area, after the terrain changed there. */
  invalidate(x0: number, y0: number, x1: number, y1: number): void {
    // Edge shading reaches EDGE_SHADE pixels into neighbouring solid ground.
    const c0 = Math.floor((x0 - EDGE_SHADE) / CHUNK);
    const c1 = Math.floor((x1 + EDGE_SHADE) / CHUNK);
    const r0 = Math.floor((y0 - EDGE_SHADE) / CHUNK);
    const r1 = Math.floor((y1 + EDGE_SHADE) / CHUNK);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.chunks.delete(`${c},${r}`);
  }

  /** Constructor mode: plain sky and terrain only, so the editor overlay stays readable. */
  drawEditorScene(left: number, top: number): void {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#2a3b6b';
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    // The level area itself is lighter than the outside.
    ctx.fillStyle = '#5d86c9';
    ctx.fillRect(-left, -top, this.terrain.width, this.terrain.height);
    this.drawTerrain(left, top);
  }

  draw(cam: Camera, player: Player, delta: number): void {
    const ctx = this.ctx;
    const left = cam.left;
    const top = cam.top;
    this.backgroundTime += delta;

    this.drawBackground(left, top);
    this.drawTerrain(left, top);

    const speedFactor = player.ground ? Math.max(1, Math.abs(player.groundSpeed) / 60) : 4;
    this.animTime += delta * speedFactor;
    if (player.pose !== this.lastPose) {
      this.lastPose = player.pose;
      this.poseTime = 0;
    }
    const anim = this.skin?.animations[player.pose];
    this.poseTime += delta * (anim?.speedScaled ? Math.max(1, Math.abs(player.groundSpeed) / 360) : 1);
    if (!this.drawSkinnedPlayer(player, left, top)) this.drawPlayer(player, left, top);

    if (this.showDebug) this.drawDebug(player, left, top);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  // ---- background ----

  private drawBackground(left: number, top: number): void {
    const ctx = this.ctx;
    if (this.ehzBackground) {
      this.drawEHZBackground(left);
      return;
    }
    const sky = ctx.createLinearGradient(0, 0, 0, this.viewH);
    sky.addColorStop(0, '#3a6fd8');
    sky.addColorStop(0.7, '#8fc1f0');
    sky.addColorStop(1, '#cfe6f7');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    this.hills(left * 0.15, top * 0.05, 150, 24, 0.011, '#9db8e8');
    this.hills(left * 0.35, top * 0.12, 175, 18, 0.023, '#6f9fd6');
  }

  private drawEHZBackground(left: number): void {
    const ctx = this.ctx;
    const bg = this.ehzBackground!;

    ctx.fillStyle = '#78a8d8';
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    this.drawParallaxRow(bg.sky, left * 0.01, 0, 512, 80);

    const lakeFrame = Math.floor(this.backgroundTime * 5) % 4;
    this.drawParallaxStrip(bg.lake, left * 0.01, lakeFrame * 48, 104, 512, 48);

    this.drawParallaxRow(bg.hills, left * 0.25, 120, 512, 32);
    this.drawParallaxRow(bg.layers[0], left * 0.30, 152, 16, 8);
    this.drawParallaxRow(bg.layers[1], left * 0.325, 160, 16, 8);
    this.drawParallaxRow(bg.layers[2], left * 0.35, 168, 16, 8);
    this.drawParallaxRow(bg.layers[3], left * 0.40, 176, 16, 8);
    this.drawParallaxRow(bg.layers[4], left * 0.45, 184, 16, 8);
    this.drawParallaxRow(bg.layers[5], left * 0.50, 192, 16, 8);
    this.drawParallaxRow(bg.layers[6], left * 0.55, 200, 16, 16);
    this.drawParallaxRow(bg.layers[6], left * 0.60, 216, 16, 16);
  }

  private drawParallaxRow(image: CanvasImageSource, scroll: number, y: number, width: number, height: number): void {
    const ctx = this.ctx;
    let x = -((Math.floor(scroll) % width + width) % width);
    for (; x < this.viewW; x += width) ctx.drawImage(image, x, y, width, height);
  }

  private drawParallaxStrip(image: CanvasImageSource, scroll: number, sourceY: number, y: number, width: number, height: number): void {
    const ctx = this.ctx;
    let x = -((Math.floor(scroll) % width + width) % width);
    for (; x < this.viewW; x += width) ctx.drawImage(image, 0, sourceY, width, height, x, y, width, height);
  }

  private hills(scrollX: number, scrollY: number, base: number, amp: number, freq: number, color: string): void {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, this.viewH);
    for (let x = 0; x <= this.viewW; x += 4) {
      const wx = x + scrollX;
      const y = base - scrollY * 0.2 - amp * (Math.sin(wx * freq) * 0.6 + Math.sin(wx * freq * 2.3 + 1.7) * 0.4);
      ctx.lineTo(x, Math.round(y));
    }
    ctx.lineTo(this.viewW, this.viewH);
    ctx.closePath();
    ctx.fill();
  }

  // ---- terrain (cached 256×256 chunks) ----

  private drawTerrain(left: number, top: number): void {
    const c0 = Math.floor(left / CHUNK);
    const c1 = Math.floor((left + this.viewW - 1) / CHUNK);
    const r0 = Math.floor(top / CHUNK);
    const r1 = Math.floor((top + this.viewH - 1) / CHUNK);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (c < 0 || r < 0 || c * CHUNK >= this.terrain.width || r * CHUNK >= this.terrain.height) continue;
        this.ctx.drawImage(this.chunk(c, r), c * CHUNK - left, r * CHUNK - top);
      }
    }
  }

  private chunk(c: number, r: number): HTMLCanvasElement {
    const key = `${c},${r}`;
    const cached = this.chunks.get(key);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = CHUNK;
    canvas.height = CHUNK;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(CHUNK, CHUNK);
    const t = this.terrain;
    const ox = c * CHUNK;
    const oy = r * CHUNK;

    for (let y = 0; y < CHUNK; y++) {
      for (let x = 0; x < CHUNK; x++) {
        const wx = ox + x;
        const wy = oy + y;
        const v = t.get(wx, wy);
        if (v === Solid.Empty) continue;
        let color: RGB;
        if (v === Solid.TopOnly) {
          color = t.get(wx, wy - 1) === Solid.TopOnly ? PALETTE.plank : PALETTE.plankTop;
        } else {
          const e = edgeDistance(t, wx, wy, EDGE_SHADE);
          if (e <= 2) color = PALETTE.edge1;
          else if (e <= 4) color = PALETTE.edge2;
          else if (e <= 6) color = PALETTE.edge3;
          else if ((wy & 15) === 0 || (wx & 15) === 0) color = PALETTE.dirtLine;
          else color = ((wx >> 4) + (wy >> 4)) & 1 ? PALETTE.dirtA : PALETTE.dirtB;
        }
        const i = (y * CHUNK + x) * 4;
        img.data[i] = color[0];
        img.data[i + 1] = color[1];
        img.data[i + 2] = color[2];
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    this.chunks.set(key, canvas);
    return canvas;
  }

  // ---- player (sprite skin) ----

  /** Draws the player from the skin; false if there is no skin frame for this pose. */
  private drawSkinnedPlayer(p: Player, left: number, top: number): boolean {
    const anim = this.skin?.animations[p.pose];
    if (!this.skin || !anim) return false;
    const f = anim.frames[frameIndex(anim, this.poseTime)];
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(Math.round(p.x) - left, Math.round(p.y) - top);
    const rotate = anim.rotate ?? (p.pose === 'walk' || p.pose === 'run' || p.pose === 'dash');
    if (rotate) ctx.rotate((p.spriteRotation - 90) * DEG);
    ctx.scale(p.direction, 1);
    const ox = f.ox ?? f.w / 2;
    const oy = f.oy ?? f.h / 2;
    ctx.drawImage(this.skin.image, f.x, f.y, f.w, f.h, -Math.round(ox), -Math.round(oy), f.w, f.h);
    ctx.restore();
    return true;
  }

  // ---- player (placeholder character) ----

  private drawPlayer(p: Player, left: number, top: number): void {
    const ctx = this.ctx;
    const x = Math.round(p.x) - left;
    const y = Math.round(p.y) - top;
    const body = '#ff7a45';
    const dark = '#b8431d';
    const belly = '#ffe1c2';

    ctx.save();
    ctx.translate(x, y);

    const balled = p.pose === 'roll' || p.pose === 'spinDash' || p.size.h === HITBOX.ROLL.h;
    if (balled) {
      const spin = p.pose === 'spinDash' ? this.animTime * 30 : (p.groundSpeed / 60) * this.animTime * 0.5;
      const r = p.pose === 'spinDash' ? 11 : 13;
      const cy = p.pose === 'spinDash' ? 8 : 0;
      ctx.translate(0, cy);
      ctx.fillStyle = body;
      ctx.strokeStyle = dark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.rotate(spin * p.direction);
      ctx.strokeStyle = belly;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        ctx.moveTo(Math.cos(a) * 4, Math.sin(a) * 4);
        ctx.lineTo(Math.cos(a) * (r - 3), Math.sin(a) * (r - 3));
      }
      ctx.stroke();
      ctx.restore();
      return;
    }

    const rotatable = p.pose === 'walk' || p.pose === 'run' || p.pose === 'dash';
    if (rotatable) ctx.rotate((p.spriteRotation - 90) * DEG);
    ctx.scale(p.direction, 1);

    const lean = p.pose === 'skid' ? -0.25 : p.pose === 'push' ? 0.3 : p.pose === 'dash' ? 0.2 : 0;
    const squash = p.pose === 'crouch' ? 0.6 : 1;
    ctx.transform(1, 0, -lean, 1, 0, 0);

    // Feet: alternate while moving.
    const moving = p.pose === 'walk' || p.pose === 'run' || p.pose === 'dash';
    const cycle = moving ? Math.sin(this.animTime * 12) * (p.pose === 'walk' ? 4 : 6) : 0;
    ctx.fillStyle = dark;
    ctx.fillRect(Math.round(-6 + cycle), 15, 7, 4);
    ctx.fillRect(Math.round(1 - cycle), 15, 7, 4);

    // Body.
    const h = 30 * squash;
    const by = 16 - h;
    ctx.fillStyle = body;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, by + h / 2, 9, h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = belly;
    ctx.beginPath();
    ctx.ellipse(2, by + h * 0.62, 5, h * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eye looks in the facing direction (and up when looking up).
    const eyeY = by + h * 0.28 + (p.pose === 'lookUp' ? -3 : 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(3, Math.round(eyeY) - 3, 5, 6);
    ctx.fillStyle = '#1b1b2f';
    ctx.fillRect(6, Math.round(eyeY) - 2, 2, 4);

    ctx.restore();
  }

  // ---- debug: hitbox and position ----

  private drawDebug(p: Player, left: number, top: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(Math.round(p.x) - left, Math.round(p.y) - top);
    const snapped = Math.round(p.angle / (90 * DEG)) * 90 * DEG;
    ctx.rotate(p.ground ? snapped : 0);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1;
    ctx.strokeRect(-p.size.w / 2 + 0.5, -p.size.h / 2 + 0.5, p.size.w - 1, p.size.h - 1);
    ctx.fillStyle = '#ff2d55';
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
}

/** Distance (1..max) to the nearest empty pixel in the four directions, or max+1. */
function edgeDistance(t: Terrain, x: number, y: number, max: number): number {
  for (let d = 1; d <= max; d++) {
    if (t.get(x, y - d) === Solid.Empty || t.get(x - d, y) === Solid.Empty || t.get(x + d, y) === Solid.Empty || t.get(x, y + d) === Solid.Empty) {
      // Out-of-level counts as empty only above, so the level floor isn't outlined.
      if (y + d >= t.height && t.get(x, y - d) !== Solid.Empty && t.get(x - d, y) !== Solid.Empty && t.get(x + d, y) !== Solid.Empty) continue;
      return d;
    }
  }
  return max + 1;
}
