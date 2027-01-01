import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('email');
googleProvider.addScope('profile');
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before finishing.';
    case 'auth/cancelled-popup-request':
      return 'Sign-in cancelled. Please try again.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Allow popups for this site and retry.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled yet in Firebase Authentication console.';
    case 'auth/operation-not-supported-in-this-environment':
    case 'auth/web-storage-unsupported':
      return 'This mobile browser view blocked Google popups. Open the app in Chrome/Safari or sign in with Email & Password below.';
    case 'auth/network-request-failed':
      return 'Network error during sign-in. Check your connection and try again.';
    case 'auth/internal-error':
      return 'Google sign-in could not complete. Please retry or use Email & Password.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `Add "${host}" to Authorized Domains in Firebase Console (Project: ${firebaseConfig.projectId} → Authentication → Settings → Authorized domains).`;
    }
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export function subscribeAppAuth(onChange: (user: User | null) => void) {
  return onAuthStateChanged(auth, onChange);
}

export async function signInWithGoogleAccount(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signUpWithEmailAccount(params: {
  name: string;
  email: string;
  password: string;
}): Promise<User> {
  const result = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
  const cleanName = params.name.trim();
  if (cleanName) {
    await updateProfile(result.user, { displayName: cleanName }).catch(() => {});
  }
  await sendEmailVerification(result.user).catch(() => {});
  return result.user;
}

export async function signInWithEmailAccount(email: string, password: string): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function requestPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendCurrentEmailVerification(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Sign in first to resend your verification email.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function signOutAppAccount(): Promise<void> {
  await signOut(auth);
}
