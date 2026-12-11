// User-facing messages for Firebase Auth error codes.

const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/invalid-login-credentials': 'Email or password is incorrect.',
  'auth/wrong-password': 'Email or password is incorrect.',
  'auth/user-not-found': 'Email or password is incorrect.',
  'auth/invalid-email': 'That email address is not valid.',
  'auth/missing-email': 'Enter your email address.',
  'auth/missing-password': 'Enter your password.',
  'auth/email-already-in-use': 'An account with this email already exists. Try signing in.',
  'auth/weak-password': 'Choose a password with at least 6 characters.',
  'auth/too-many-requests': 'Too many attempts. Wait a moment and try again.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/popup-closed-by-user': 'The Google sign-in window was closed before finishing.',
  'auth/cancelled-popup-request': 'The Google sign-in window was closed before finishing.',
  'auth/unauthorized-domain': 'This domain is not authorized for sign-in. Add it in Firebase Console → Authentication → Settings → Authorized domains.',
  'auth/operation-not-allowed': 'This sign-in method is not enabled in the Firebase project.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/configuration-not-found':
    'Authentication is not set up for this Firebase project. In Firebase Console open Authentication, click "Get started" and enable the sign-in methods.',
  'auth/admin-restricted-operation': 'Creating accounts is disabled for this Firebase project.',
  'auth/requests-from-referer-are-blocked': 'This site is not allowed to use the Firebase API key. Check the key\'s website restrictions in Google Cloud Console.',
};

export function authMessage(e: unknown): string {
  const code = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : '';
  if (MESSAGES[code]) return MESSAGES[code];
  if (code.startsWith('auth/api-key-not-valid')) return 'The Firebase API key is invalid. Check VITE_FIREBASE_API_KEY.';
  if (code.startsWith('auth/requests-from-referer')) return MESSAGES['auth/requests-from-referer-are-blocked'];
  // Keep the code visible so unexpected failures can be diagnosed.
  console.error('Auth error', e);
  return `Something went wrong (${code || 'unknown error'}). Please try again.`;
}
