// Authentication behind a small interface, so the UI does not depend on
// Firebase directly and engine work can run without a Firebase project.

export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  /** True for password accounts, which need email verification. */
  passwordAccount: boolean;
}

export interface AuthService {
  readonly mode: 'firebase' | 'dev';
  /** Subscribe to sign-in state; fires once with the current state. Returns an unsubscribe. */
  onChange(cb: (user: AppUser | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  signUp(name: string, email: string, password: string): Promise<void>;
  signInWithGoogle(): Promise<void>;
  resetPassword(email: string): Promise<void>;
  resendVerification(): Promise<void>;
  signOut(): Promise<void>;
}

export type AuthInit = { ok: true; service: AuthService } | { ok: false; error: string };

const REQUIRED = ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID'] as const;

export async function initAuth(): Promise<AuthInit> {
  const env = import.meta.env;
  if (env.VITE_AUTH_DISABLED === 'true') {
    if (env.PROD) {
      return { ok: false, error: 'VITE_AUTH_DISABLED is set in a production build. Remove it from the deployment environment.' };
    }
    return { ok: true, service: new DevAuthService() };
  }

  const missing = REQUIRED.filter((k) => !env[k]);
  if (missing.length) {
    return {
      ok: false,
      error: `Firebase is not configured. Missing: ${missing.join(', ')}. See web/README.md.`,
    };
  }

  // Loaded on demand so the dev bypass never pulls in the Firebase SDK.
  const { FirebaseAuthService } = await import('./firebase');
  return {
    ok: true,
    service: new FirebaseAuthService({
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    }),
  };
}

/** Local-only stand-in that signs you in as a guest. Refused in production builds. */
class DevAuthService implements AuthService {
  readonly mode = 'dev' as const;
  private user: AppUser | null = null;
  private listeners = new Set<(u: AppUser | null) => void>();

  onChange(cb: (u: AppUser | null) => void): () => void {
    this.listeners.add(cb);
    cb(this.user);
    return () => this.listeners.delete(cb);
  }

  private set(u: AppUser | null) {
    this.user = u;
    for (const l of this.listeners) l(u);
  }

  async signIn(email: string): Promise<void> {
    this.set({ uid: 'dev', email, displayName: 'Developer', emailVerified: true, passwordAccount: true });
  }
  async signUp(name: string, email: string): Promise<void> {
    this.set({ uid: 'dev', email, displayName: name, emailVerified: true, passwordAccount: true });
  }
  async signInWithGoogle(): Promise<void> {
    this.set({ uid: 'dev', email: 'dev@localhost', displayName: 'Developer', emailVerified: true, passwordAccount: false });
  }
  async resetPassword(): Promise<void> {}
  async resendVerification(): Promise<void> {}
  async signOut(): Promise<void> {
    this.set(null);
  }
}
