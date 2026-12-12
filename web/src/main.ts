import './style.css';
import { initAuth, type AppUser } from './auth/service';
import { h } from './ui/dom';
import { renderAuthView } from './ui/authView';
import { renderConstructorView } from './ui/constructorView';
import { renderPlayView, type PlayView } from './ui/playView';
import { currentRoute } from './ui/shell';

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

  let currentUser: AppUser | null = null;

  const show = async () => {
    const mine = ++generation;
    view?.destroy();
    view = null;
    const user = currentUser;
    if (!user) return renderAuthView(root, auth);

    const next = currentRoute() === 'build' ? await renderConstructorView(root, auth, user) : await renderPlayView(root, auth, user);
    // Signed out, switched user or navigated away while the engine was loading.
    if (mine !== generation) next.destroy();
    else view = next;
  };

  auth.onChange((user: AppUser | null) => {
    // Ignore token refreshes for the same user.
    if ((user?.uid ?? null) === currentUid) return;
    currentUid = user?.uid ?? null;
    currentUser = user;
    void show();
  });

  window.addEventListener('hashchange', () => {
    if (currentUser) void show();
  });
}

boot().catch((e) => {
  console.error(e);
  root.replaceChildren(h('p', { class: 'status error' }, 'Failed to start. Please reload the page.'));
});
