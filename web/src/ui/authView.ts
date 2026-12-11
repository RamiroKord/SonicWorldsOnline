// Sign in / create account / reset password screen.

import { authMessage } from '../auth/errors';
import type { AuthService } from '../auth/service';
import { h } from './dom';

type Mode = 'signin' | 'signup' | 'reset';

export function renderAuthView(root: HTMLElement, auth: AuthService): void {
  let mode: Mode = 'signin';
  let busy = false;

  const status = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
  const name = h('input', { type: 'text', name: 'name', autocomplete: 'nickname', placeholder: 'Player name', maxlength: '32' });
  const email = h('input', { type: 'email', name: 'email', autocomplete: 'email', placeholder: 'Email', required: true });
  const password = h('input', { type: 'password', name: 'password', placeholder: 'Password', required: true, minlength: '6' });
  const submit = h('button', { type: 'submit', class: 'primary' });
  const google = h('button', { type: 'button', class: 'secondary', onclick: () => run(() => auth.signInWithGoogle()) }, 'Continue with Google');

  const nameRow = h('label', {}, h('span', {}, 'Player name'), name);
  const passwordRow = h('label', {}, h('span', {}, 'Password'), password);
  const tabSignIn = h('button', { type: 'button', role: 'tab', onclick: () => setMode('signin') }, 'Sign in');
  const tabSignUp = h('button', { type: 'button', role: 'tab', onclick: () => setMode('signup') }, 'Create account');
  const forgot = h('button', { type: 'button', class: 'link', onclick: () => setMode(mode === 'reset' ? 'signin' : 'reset') });
  const divider = h('div', { class: 'divider' }, h('span', {}, 'or'));

  const form = h(
    'form',
    { class: 'auth-form', novalidate: true, onsubmit: (e: Event) => onSubmit(e) },
    nameRow,
    h('label', {}, h('span', {}, 'Email'), email),
    passwordRow,
    submit,
    forgot,
  );

  const card = h(
    'main',
    { class: 'auth-card' },
    h('h1', { class: 'brand' }, 'Worlds Online'),
    h('p', { class: 'tagline' }, 'A 2D platformer engine in your browser.'),
    h('div', { class: 'tabs', role: 'tablist' }, tabSignIn, tabSignUp),
    form,
    divider,
    google,
    status,
    auth.mode === 'dev' ? h('p', { class: 'dev-note' }, 'Dev mode: auth is bypassed locally (VITE_AUTH_DISABLED).') : null,
  );

  root.replaceChildren(h('div', { class: 'auth-page' }, card));
  setMode('signin');

  function setMode(next: Mode) {
    mode = next;
    status.textContent = '';
    status.className = 'status';
    tabSignIn.setAttribute('aria-selected', String(mode === 'signin'));
    tabSignUp.setAttribute('aria-selected', String(mode === 'signup'));
    nameRow.hidden = mode !== 'signup';
    passwordRow.hidden = mode === 'reset';
    password.required = mode !== 'reset';
    password.autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
    submit.textContent = mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link';
    forgot.textContent = mode === 'reset' ? 'Back to sign in' : 'Forgot password?';
    forgot.hidden = mode === 'signup';
    divider.hidden = google.hidden = mode === 'reset';
  }

  function onSubmit(e: Event) {
    e.preventDefault();
    const em = email.value.trim();
    const pw = password.value;
    if (!em) return show('Enter your email address.', true);
    if (mode !== 'reset' && pw.length < 6) return show('Passwords have at least 6 characters.', true);

    if (mode === 'signin') run(() => auth.signIn(em, pw));
    else if (mode === 'signup') run(() => auth.signUp(name.value.trim(), em, pw));
    else
      run(async () => {
        await auth.resetPassword(em);
        // Same message whether or not the account exists, to avoid leaking which emails are registered.
        show('If an account exists for that email, a reset link is on its way.', false);
      });
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    busy = true;
    for (const b of [submit, google]) b.disabled = true;
    show('', false);
    try {
      await action();
    } catch (err) {
      show(authMessage(err), true);
    } finally {
      busy = false;
      for (const b of [submit, google]) b.disabled = false;
    }
  }

  function show(msg: string, isError: boolean) {
    status.textContent = msg;
    status.className = isError ? 'status error' : 'status';
  }
}
