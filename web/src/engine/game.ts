// Game loop: fixed 60 Hz simulation (the original logic is tuned per 60 Hz
// frame), rendering on requestAnimationFrame. The only part of the engine
// that touches the DOM, apart from the renderer.

import { Camera } from './camera';
import { InputSource } from './input';
import { buildTestLevel, type Level } from './level';
import { Player, State } from './player';
import { Renderer, VIEW_H, VIEW_W } from './renderer';
import { loadSkin } from './sprites';

const STEP = 1 / 60;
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

  constructor(canvas: HTMLCanvasElement) {
    this.level = buildTestLevel();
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
