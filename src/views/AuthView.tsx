import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Copy, Eye, EyeOff, Loader2, Mail, Scissors } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStudio } from '../context/StudioContext';
import { trackEvent } from '../utils/analytics';

type AuthMode = 'signin' | 'signup' | 'forgot';

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function AuthView({ initialMode = 'signin' }: { initialMode?: AuthMode }) {
  const { loginWithGoogle, loginWithEmail, registerWithEmail, sendPasswordReset, enterAsGuest, formatError } =
    useAuth();
  const { toast } = useStudio();
  const navigate = useNavigate();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<'none' | 'google' | 'form'>('none');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [unauthorizedHost, setUnauthorizedHost] = useState('');
  const [copiedHost, setCopiedHost] = useState(false);

  const handleGoogle = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setUnauthorizedHost('');
    setBusy('google');
    trackEvent('signup_started', { path: mode === 'signup' ? '/signup' : '/login' });
    try {
      const user = await loginWithGoogle();
      trackEvent('signup_completed', { path: mode === 'signup' ? '/signup' : '/login', userId: user.uid });
      toast(`Welcome, ${user.displayName || user.email || 'creator'}!`, 'success');
      navigate('/dashboard');
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/unauthorized-domain' && typeof window !== 'undefined') {
        setUnauthorizedHost(window.location.hostname);
        setErrorMsg(
          'Google Sign-In needs this domain added to Firebase Authorized Domains. You can sign up or sign in with Email & Password below right now—it works immediately on any domain.'
        );
      } else {
        setErrorMsg(formatError(err));
      }
    } finally {
      setBusy('none');
    }
  };

  const handleCopyHost = () => {
    if (!unauthorizedHost || !navigator.clipboard) return;
    void navigator.clipboard.writeText(unauthorizedHost).then(() => {
      setCopiedHost(true);
      toast('Domain copied to clipboard.', 'success');
      setTimeout(() => setCopiedHost(false), 2000);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    setBusy('form');
    try {
      if (mode === 'forgot') {
        await sendPasswordReset(cleanEmail);
        setInfoMsg('Password reset link sent. Check your inbox and spam folder.');
        toast('Password reset email sent.', 'success');
      } else if (mode === 'signup') {
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters long.');
          return;
        }
        trackEvent('signup_started', { path: '/signup' });
        const created = await registerWithEmail(name, cleanEmail, password);
        trackEvent('signup_completed', { path: '/signup', userId: created.uid });
        toast('Account created! Verification email sent.', 'success');
        navigate('/dashboard');
      } else {
        if (!password) {
          setErrorMsg('Enter your password to sign in.');
          return;
        }
        await loginWithEmail(cleanEmail, password);
        toast('Signed in successfully.', 'success');
        navigate('/dashboard');
      }
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusy('none');
    }
  };

  const handleContinueAsGuest = () => {
    enterAsGuest();
    navigate('/dashboard');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--app-canvas)] text-[var(--app-text)]">
      <header className="h-14 sm:h-16 px-4 sm:px-6 flex items-center justify-between border-b border-[var(--app-border)] pt-safe">
        <Link to="/" className="flex items-center gap-2 text-[var(--app-text)] font-[var(--font-display)] font-bold text-base sm:text-lg whitespace-nowrap shrink-0">
          <Scissors className="w-5 h-5 text-accent" strokeWidth={2.5} />
          AI Clip Studio
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--app-text-muted)] hover:text-[var(--app-text)] transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Back to Home</span>
          <span className="sm:hidden">Home</span>
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 pb-safe">
        <div className="w-full max-w-md glass-card rounded-2xl p-5 sm:p-8 space-y-5 sm:space-y-6">
          <div className="space-y-1.5">
            <h1 className="font-[var(--font-display)] text-xl sm:text-2xl font-bold tracking-tight text-[var(--app-text)]">
              {mode === 'signup'
                ? 'Create your account'
                : mode === 'forgot'
                ? 'Reset your password'
                : 'Sign in to your studio'}
            </h1>
            <p className="text-sm text-[var(--app-text-muted)]">
              {mode === 'signup'
                ? 'Save your personal theme, layout, and dashboard preferences across sessions.'
                : mode === 'forgot'
                ? 'Enter your email and we will send a secure reset link.'
                : 'Pick up right where you left off with your personalized workspace.'}
            </p>
          </div>

          {mode !== 'forgot' && (
            <>
              <button
                type="button"
                disabled={busy !== 'none'}
                onClick={() => void handleGoogle()}
                className="w-full min-h-[48px] py-2.5 px-4 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] hover:bg-[var(--app-elevated)] text-[var(--app-text)] text-sm font-medium flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
              >
                {busy === 'google' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <GoogleMark />
                )}
                Continue with Google
              </button>

              <div className="flex items-center gap-3 text-xs text-[var(--app-text-subtle)]">
                <div className="h-px flex-1 bg-[var(--app-border)]" />
                <span>or with email</span>
                <div className="h-px flex-1 bg-[var(--app-border)]" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <label className="block space-y-1.5 text-xs font-medium text-[var(--app-text-muted)]">
                <span>Full name</span>
                <input
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-[16px] sm:text-sm text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
                />
              </label>
            )}

            <label className="block space-y-1.5 text-xs font-medium text-[var(--app-text-muted)]">
              <span>Email address</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-[16px] sm:text-sm text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
              />
            </label>

            {mode !== 'forgot' && (
              <label className="block space-y-1.5 text-xs font-medium text-[var(--app-text-muted)]">
                <div className="flex items-center justify-between">
                  <span>Password</span>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg('');
                        setInfoMsg('');
                        setMode('forgot');
                      }}
                      className="text-xs text-accent hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                    className="w-full min-h-[46px] pl-3.5 pr-11 py-2.5 rounded-xl bg-[var(--app-canvas)] border border-[var(--app-border)] text-[16px] sm:text-sm text-[var(--app-text)] focus:outline-none focus:border-[var(--app-accent)]"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[var(--app-text-subtle)] hover:text-[var(--app-text)]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl border border-rose-500/35 bg-rose-500/10 text-xs text-rose-500 dark:text-rose-200 space-y-2">
                <div>{errorMsg}</div>
                {unauthorizedHost && (
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-rose-500/20">
                    <code className="num-tab text-[11px] truncate text-[var(--app-text)]">
                      {unauthorizedHost}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyHost}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] text-[11px] font-medium text-[var(--app-text)] hover:bg-[var(--app-elevated)] shrink-0"
                    >
                      {copiedHost ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedHost ? 'Copied' : 'Copy domain'}
                    </button>
                  </div>
                )}
              </div>
            )}
            {infoMsg && (
              <div className="p-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-200">
                {infoMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={busy !== 'none'}
              className="w-full py-2.5 px-4 rounded-xl btn-accent text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {busy === 'form' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Mail className="w-4 h-4" />
              )}
              {mode === 'signup'
                ? 'Create Account'
                : mode === 'forgot'
                ? 'Send Reset Link'
                : 'Sign In'}
            </button>
          </form>

          <div className="space-y-3 pt-2 border-t border-[var(--app-border)] text-center text-xs text-[var(--app-text-muted)]">
            {mode === 'signin' ? (
              <p>
                New here?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setInfoMsg('');
                    setMode('signup');
                  }}
                  className="text-accent font-medium hover:underline"
                >
                  Create an account
                </button>
              </p>
            ) : (
              <p>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setInfoMsg('');
                    setMode('signin');
                  }}
                  className="text-accent font-medium hover:underline"
                >
                  Sign in
                </button>
              </p>
            )}

            <button
              type="button"
              onClick={handleContinueAsGuest}
              className="text-xs text-[var(--app-text-subtle)] hover:text-[var(--app-text)] underline underline-offset-4"
            >
              Explore Studio without signing in
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
