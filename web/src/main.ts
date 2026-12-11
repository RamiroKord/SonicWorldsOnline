import './style.css';
import { initAuth, type AppUser } from './auth/service';
import { h } from './ui/dom';
import { renderAuthView } from './ui/authView';
import { renderPlayView, type PlayView } from './ui/playView';

const root = document.getElementById('app')!;

async function boot() {
  root.replaceChildren(h('div', { class: 'loading' }, 'Loading…'));

  const init = await initAuth();
  if (!init.ok) {
    root.replaceChildren(h('main', { class: 'auth-page' }, h('div', { class: 'auth-card' }, h('h1', { class: 'brand' }, 'Worlds Online'), h('p', { class: 'status error' }, init.error))));
    return;
  }

  const auth = init.service;
  let view: PlayView | null = null;
  let currentUid: string | null | undefined;
  let generation = 0;

  auth.onChange(async (user: AppUser | null) => {
    // Ignore token refreshes for the same user.
    if ((user?.uid ?? null) === currentUid) return;
    currentUid = user?.uid ?? null;
    const mine = ++generation;

    view?.destroy();
    view = null;
    if (!user) return renderAuthView(root, auth);

    const next = await renderPlayView(root, auth, user);
    // Signed out (or switched user) while the engine was loading.
    if (mine !== generation) next.destroy();
    else view = next;
  });
}

boot().catch((e) => {
  console.error(e);
  root.replaceChildren(h('p', { class: 'status error' }, 'Failed to start. Please reload the page.'));
});
