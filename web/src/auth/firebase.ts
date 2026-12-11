// Firebase Authentication implementation of AuthService.

import { initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import type { AppUser, AuthService } from './service';

export class FirebaseAuthService implements AuthService {
  readonly mode = 'firebase' as const;
  private readonly auth: Auth;

  constructor(config: FirebaseOptions) {
    const app = initializeApp(config);
    this.auth = getAuth(app);
    this.auth.useDeviceLanguage();
    // Complete a Google redirect sign-in if one is in progress; errors surface on the next attempt.
    getRedirectResult(this.auth).catch(() => {});
  }

  onChange(cb: (user: AppUser | null) => void): () => void {
    return onAuthStateChanged(this.auth, (u) => cb(u ? toAppUser(u) : null));
  }

  async signIn(email: string, password: string): Promise<void> {
    await signInWithEmailAndPassword(this.auth, email, password);
  }

  async signUp(name: string, email: string, password: string): Promise<void> {
    const cred = await createUserWithEmailAndPassword(this.auth, email, password);
    // The account exists from here on; follow-up failures must not report sign-up as failed.
    // The play screen offers "Resend email" if verification did not go out.
    try {
      if (name) await updateProfile(cred.user, { displayName: name });
      await sendEmailVerification(cred.user);
    } catch (e) {
      console.warn('Post sign-up step failed', e);
    }
  }

  async signInWithGoogle(): Promise<void> {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(this.auth, provider);
    } catch (e) {
      // Popups are often blocked on mobile; fall back to a full-page redirect.
      if (errorCode(e) === 'auth/popup-blocked') await signInWithRedirect(this.auth, provider);
      else throw e;
    }
  }

  async resetPassword(email: string): Promise<void> {
    await sendPasswordResetEmail(this.auth, email);
  }

  async resendVerification(): Promise<void> {
    if (this.auth.currentUser) await sendEmailVerification(this.auth.currentUser);
  }

  async signOut(): Promise<void> {
    await signOut(this.auth);
  }
}

function toAppUser(u: User): AppUser {
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    emailVerified: u.emailVerified,
    passwordAccount: u.providerData.some((p) => p.providerId === 'password'),
  };
}

export function errorCode(e: unknown): string | undefined {
  return typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : undefined;
}
