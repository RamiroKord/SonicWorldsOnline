// Game loop: fixed 60 Hz simulation (the original logic is tuned per 60 Hz
// frame), rendering on requestAnimationFrame. The only part of the engine
// that touches the DOM, apart from the renderers and input.
//
// Two modes: 'play' runs the player; 'build' (constructor mode) freezes the
// simulation, pans a free camera with the direction keys and lets the UI
// draw the editor overlay on top of the terrain.

import { Camera } from './camera';
import { InputSource, type InputFrame } from './input';
import { buildTestLevel, type Level } from './level';
import { Player, State } from './player';
import { Renderer, VIEW_H, VIEW_W } from './renderer';
import { loadSkin } from './sprites';

const STEP = 1 / 60;
/** Build-mode camera speed, in screen pixels per second. */
const PAN_SPEED = 360;

export type GameMode = 'play' | 'build';

/** What the build-mode overlay needs to map the view to the world. */
export interface BuildView {
  left: number;
  top: number;
  /** View size in world pixels. */
  width: number;
  height: number;
  zoom: number;
}
const MAX_STEPS_PER_FRAME = 5;

export interface GameStats {
  fps: number;
  state: string;
  x: number;
  y: number;
  groundSpeed: number;
  angle: number;
  ground: boolean;
  deaths: number;
  paused: boolean;
}

export class Game {
  readonly level: Level;
  readonly player: Player;
  readonly camera = new Camera(VIEW_W, VIEW_H);
  readonly renderer: Renderer;
  private readonly input = new InputSource();

  paused = false;
  mode: GameMode = 'play';
  /** Build-mode camera center, in world pixels. */
  readonly buildCam = { x: 0, y: 0 };
  /** Build-mode zoom out: 1 shows 320×224 world pixels, 2 shows 640×448… */
  buildZoom = 2;
  /** Draws on top of the terrain in build mode. */
  onBuildOverlay?: (ctx: CanvasRenderingContext2D, view: BuildView) => void;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private fpsFrames = 0;
  private fpsTime = 0;
  private fps = 0;
  private pauseHeld = false;

  /** Called about 4 times a second with debug stats. */
  onStats?: (s: GameStats) => void;

  private readonly onKey = (e: KeyboardEvent) => {
    if (e.code === 'F3') {
      e.preventDefault();
      this.renderer.showDebug = !this.renderer.showDebug;
    }
  };
  private readonly onVisibility = () => {
    if (document.hidden) this.paused = true;
  };

  constructor(canvas: HTMLCanvasElement, level: Level = buildTestLevel()) {
    this.level = level;
    this.player = new Player(this.level.terrain);
    this.player.spawn = { ...this.level.spawn };
    this.player.limits = { ...this.level.limits };
    this.player.respawn();
    this.camera.snapTo(this.player);
    this.renderer = new Renderer(canvas, this.level.terrain);
    void loadSkin().then((skin) => (this.renderer.skin = skin));
    window.addEventListener('keydown', this.onKey);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  setMode(mode: GameMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.paused = false;
    this.acc = 0;
    if (mode === 'play') {
      this.renderer.setViewSize(VIEW_W, VIEW_H);
      this.player.spawn = { ...this.level.spawn };
      this.player.respawn();
      this.camera.snapTo(this.player);
    } else {
      this.buildCam.x = this.camera.x;
      this.buildCam.y = this.camera.y;
      this.applyBuildZoom();
    }
  }

  setBuildZoom(zoom: number): void {
    this.buildZoom = Math.min(4, Math.max(1, Math.round(zoom)));
    if (this.mode === 'build') this.applyBuildZoom();
  }

  /** The current build-mode view (also valid between frames, for pointer mapping). */
  get buildView(): BuildView {
    const width = this.renderer.viewW;
    const height = this.renderer.viewH;
    return { left: Math.round(this.buildCam.x - width / 2), top: Math.round(this.buildCam.y - height / 2), width, height, zoom: this.buildZoom };
  }

  private applyBuildZoom(): void {
    this.renderer.setViewSize(VIEW_W * this.buildZoom, VIEW_H * this.buildZoom);
    this.clampBuildCam();
  }

  /** Keep some of the level in view; a level smaller than the view is centered. */
  clampBuildCam(): void {
    const { left, right, top, bottom } = this.level.limits;
    const margin = 64;
    const fit = (v: number, lo: number, hi: number, size: number) => (hi - lo + margin * 2 <= size ? (lo + hi) / 2 : Math.min(hi + margin - size / 2, Math.max(lo - margin + size / 2, v)));
    this.buildCam.x = fit(this.buildCam.x, left, right, this.renderer.viewW);
    this.buildCam.y = fit(this.buildCam.y, top, bottom, this.renderer.viewH);
  }

  start(): void {
    this.last = performance.now();
    const frame = (now: number) => {
      this.raf = requestAnimationFrame(frame);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(frame);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.input.dispose();
    window.removeEventListener('keydown', this.onKey);
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  private frame(now: number): void {
    const elapsed = Math.min((now - this.last) / 1000, 0.25);
    this.last = now;

    const frame = this.input.sample();
    if (this.mode === 'build') {
      this.pauseHeld = frame.pause;
      this.buildFrame(frame, elapsed);
      return;
    }
    if (frame.pause && !this.pauseHeld) this.paused = !this.paused;
    this.pauseHeld = frame.pause;

    if (!this.paused) {
      this.acc += elapsed;
      let steps = 0;
      while (this.acc >= STEP && steps < MAX_STEPS_PER_FRAME) {
        const deaths = this.player.deaths;
        this.player.update(frame, STEP);
        if (this.player.deaths !== deaths) this.camera.snapTo(this.player);
        else this.camera.update(this.player, STEP);
        this.acc -= STEP;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.acc = 0; // too far behind: drop time
    }

    this.renderer.draw(this.camera, this.player, this.paused ? 0 : elapsed);
    if (this.paused) this.drawPaused();

    this.fpsFrames++;
    this.fpsTime += elapsed;
    if (this.fpsTime >= 0.25) {
      this.fps = Math.round(this.fpsFrames / this.fpsTime);
      this.fpsFrames = 0;
      this.fpsTime = 0;
      const p = this.player;
      this.onStats?.({
        fps: this.fps,
        state: State[p.state],
        x: p.x,
        y: p.y,
        groundSpeed: p.groundSpeed / 60,
        angle: (p.angle * 180) / Math.PI,
        ground: p.ground,
        deaths: p.deaths,
        paused: this.paused,
      });
    }
  }

  private buildFrame(frame: InputFrame, elapsed: number): void {
    const speed = PAN_SPEED * this.buildZoom * (frame.action ? 3 : 1) * elapsed;
    this.buildCam.x += ((frame.right ? 1 : 0) - (frame.left ? 1 : 0)) * speed;
    this.buildCam.y += ((frame.down ? 1 : 0) - (frame.up ? 1 : 0)) * speed;
    this.clampBuildCam();
    const view = this.buildView;
    this.renderer.drawEditorScene(view.left, view.top);
    this.onBuildOverlay?.(this.renderer.ctx, view);
    this.renderer.ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private drawPaused(): void {
    const ctx = this.renderer.ctx;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2);
    ctx.textAlign = 'start';
  }
}
