// Signed-in screen: header, game canvas (integer-scaled), controls and stats.

import type { AppUser, AuthService } from '../auth/service';
import { authMessage } from '../auth/errors';
import type { Game, GameStats } from '../engine/game';
import { h } from './dom';

export interface PlayView {
  destroy(): void;
}

export async function renderPlayView(root: HTMLElement, auth: AuthService, user: AppUser): Promise<PlayView> {
  const canvas = h('canvas', { class: 'game-canvas', 'aria-label': 'Game', tabindex: '0' });
  const stage = h('div', { class: 'stage' }, canvas);
  const stats = h('pre', { class: 'stats', hidden: true });

  const signOutBtn = h('button', { type: 'button', class: 'secondary small', onclick: () => auth.signOut() }, 'Sign out');
  const header = h(
    'header',
    { class: 'topbar' },
    h('span', { class: 'brand small' }, 'Worlds Online'),
    h('span', { class: 'spacer' }),
    h('span', { class: 'user' }, user.displayName || user.email || 'Player'),
    signOutBtn,
  );

  let banner: HTMLElement | null = null;
  if (user.passwordAccount && !user.emailVerified) {
    const msg = h('span', {}, 'Please verify your email address. Check your inbox for the link.');
    const resend = h('button', { type: 'button', class: 'link' }, 'Resend email');
    resend.addEventListener('click', async () => {
      resend.disabled = true;
      try {
        await auth.resendVerification();
        msg.textContent = 'Verification email sent.';
      } catch (e) {
        msg.textContent = authMessage(e);
      }
    });
    banner = h('div', { class: 'banner' }, msg, resend);
  }

  const help = h(
    'p',
    { class: 'help' },
    'Move: arrows / WASD · Jump: Z, X, C or Space · Roll: down while running · Spin dash: hold down + jump, release down · Pause: Enter / Esc · Debug: F3 · Gamepads supported',
  );

  root.replaceChildren(h('div', { class: 'play-page' }, header, banner, stage, help, stats));

  // The engine is code-split: it only loads once someone is signed in.
  const { Game } = await import('../engine/game');
  const game: Game = new Game(canvas);

  const fit = () => {
    const availW = stage.clientWidth;
    const availH = Math.max(224, window.innerHeight - stage.getBoundingClientRect().top - 72);
    const scale = Math.max(1, Math.floor(Math.min(availW / 320, availH / 224)));
    canvas.style.width = `${320 * scale}px`;
    canvas.style.height = `${224 * scale}px`;
  };
  fit();
  window.addEventListener('resize', fit);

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
      window.removeEventListener('resize', fit);
      game.destroy();
    },
  };
}
