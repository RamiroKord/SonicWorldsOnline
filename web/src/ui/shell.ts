// Shared signed-in chrome: top bar with navigation between Play and
// Constructor, and the email verification banner.

import type { AppUser, AuthService } from '../auth/service';
import { authMessage } from '../auth/errors';
import { h } from './dom';

export type Route = 'play' | 'build';

export const ROUTE_HASH: Record<Route, string> = { play: '#/', build: '#/build' };

export function currentRoute(): Route {
  return location.hash === ROUTE_HASH.build ? 'build' : 'play';
}

export function appHeader(auth: AuthService, user: AppUser, active: Route): HTMLElement[] {
  const nav = (route: Route, label: string) =>
    h('a', { class: 'nav-link', href: ROUTE_HASH[route], 'aria-current': route === active ? 'page' : undefined }, label);

  const header = h(
    'header',
    { class: 'topbar' },
    h('span', { class: 'brand small' }, 'Worlds Online'),
    h('nav', { class: 'nav' }, nav('play', 'Play'), nav('build', 'Constructor')),
    h('span', { class: 'spacer' }),
    h('span', { class: 'user' }, user.displayName || user.email || 'Player'),
    h('button', { type: 'button', class: 'secondary small', onclick: () => auth.signOut() }, 'Sign out'),
  );

  if (!(user.passwordAccount && !user.emailVerified)) return [header];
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
  return [header, h('div', { class: 'banner' }, msg, resend)];
}

/** Integer-scale a 320×224-ratio canvas to fit the stage and the window. */
export function fitCanvas(canvas: HTMLCanvasElement, stage: HTMLElement, reserveBelow: number): () => void {
  const fit = () => {
    const availW = stage.clientWidth - 32;
    const availH = Math.max(224, window.innerHeight - stage.getBoundingClientRect().top - reserveBelow);
    const scale = Math.max(1, Math.floor(Math.min(availW / 320, availH / 224)));
    canvas.style.width = `${320 * scale}px`;
    canvas.style.height = `${224 * scale}px`;
  };
  fit();
  window.addEventListener('resize', fit);
  return () => window.removeEventListener('resize', fit);
}
