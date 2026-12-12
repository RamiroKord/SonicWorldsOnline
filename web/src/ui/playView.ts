// Signed-in screen: header, game canvas (integer-scaled), controls and stats.

import type { AppUser, AuthService } from '../auth/service';
import type { Game, GameStats } from '../engine/game';
import { h } from './dom';
import { appHeader, fitCanvas } from './shell';

export interface PlayView {
  destroy(): void;
}

export async function renderPlayView(root: HTMLElement, auth: AuthService, user: AppUser): Promise<PlayView> {
  const canvas = h('canvas', { class: 'game-canvas', 'aria-label': 'Game', tabindex: '0' });
  const stage = h('div', { class: 'stage' }, canvas);
  const stats = h('pre', { class: 'stats', hidden: true });

  const help = h(
    'p',
    { class: 'help' },
    'Move: arrows / WASD · Jump: Z, X, C or Space · Roll: down while running · Spin dash: hold down + jump, release down · Pause: Enter / Esc · Debug: F3 · Gamepads supported',
  );

  root.replaceChildren(h('div', { class: 'play-page' }, ...appHeader(auth, user, 'play'), stage, help, stats));

  // The engine is code-split: it only loads once someone is signed in.
  const { Game } = await import('../engine/game');
  const game: Game = new Game(canvas);

  const unfit = fitCanvas(canvas, stage, 72);

  game.onStats = (s: GameStats) => {
    stats.hidden = !game.renderer.showDebug;
    if (stats.hidden) return;
    stats.textContent =
      `fps ${s.fps}  state ${s.state}${s.paused ? ' (paused)' : ''}\n` +
      `x ${s.x.toFixed(1)}  y ${s.y.toFixed(1)}  ground ${s.ground}\n` +
      `gsp ${s.groundSpeed.toFixed(2)} px/f  angle ${s.angle.toFixed(1)}°  deaths ${s.deaths}`;
  };
  game.start();
  canvas.focus();

  return {
    destroy() {
      unfit();
      game.destroy();
    },
  };
}
