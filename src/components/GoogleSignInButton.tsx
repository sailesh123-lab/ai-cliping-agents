import { Loader2, LogOut, RefreshCw } from 'lucide-react';
import { useStudio } from '../context/StudioContext';

export function GoogleSignInButton({
  label = 'Sign in with Google',
  compact = false,
}: {
  label?: string;
  compact?: boolean;
}) {
  const {
    youtubeAuthUser,
    youtubeAccessToken,
    youtubeChannelTitle,
    youtubeAuthBusy,
    youtubeAuthError,
    signInYouTube,
    signOutYouTube,
  } = useStudio();

  const needsDomainCopy = Boolean(youtubeAuthError && youtubeAuthError.includes('Authorized Domains'));

  if (youtubeAccessToken && youtubeAuthUser) {
    return (
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2 text-[12.5px] text-emerald-600 dark:text-emerald-300">
          {youtubeAuthUser.photoURL && (
            <img
              src={youtubeAuthUser.photoURL}
              alt={youtubeAuthUser.displayName || 'Google user'}
              className="w-6 h-6 rounded-full border border-[var(--app-border)] shrink-0"
              referrerPolicy="no-referrer"
            />
          )}
          <span className="font-medium text-[var(--app-text)]">
            {youtubeChannelTitle || youtubeAuthUser.displayName || youtubeAuthUser.email}
          </span>
          {!compact && youtubeAuthUser.email && (
            <span className="text-[var(--app-text-muted)] hidden sm:inline">({youtubeAuthUser.email})</span>
          )}
        </div>
        <button
          type="button"
          disabled={youtubeAuthBusy}
          onClick={() => void signInYouTube()}
          className="px-2.5 py-1.5 rounded-lg bg-[var(--app-elevated)] hover:opacity-90 border border-[var(--app-border)] text-[var(--app-text)] text-[12px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
          title="Refresh YouTube permission"
        >
          {youtubeAuthBusy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          Refresh
        </button>
        <button
          type="button"
          disabled={youtubeAuthBusy}
          onClick={() => void signOutYouTube()}
          className="px-2.5 py-1.5 rounded-lg bg-[var(--app-surface)] hover:bg-red-500/15 border border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-red-500 text-[12px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-start gap-2 max-w-full">
      <button
        type="button"
        disabled={youtubeAuthBusy}
        onClick={() => void signInYouTube()}
        className="inline-flex items-center justify-center gap-2.5 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-60 text-[#1F1F1F] font-medium text-[13px] min-h-[42px] px-4 py-2 border border-slate-300/80 shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        {youtubeAuthBusy ? (
          <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
        ) : (
          <svg
            version="1.1"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 48 48"
            className="w-4 h-4 block shrink-0"
          >
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
            <path fill="none" d="M0 0h48v48H0z" />
          </svg>
        )}
        <span>{youtubeAuthBusy ? 'Signing in...' : label}</span>
      </button>
      {youtubeAuthError && !compact && (
        <div className="text-[11.5px] leading-snug text-rose-500 dark:text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2 max-w-sm">
          <div>{youtubeAuthError}</div>
          {needsDomainCopy && typeof window !== 'undefined' && (
            <button
              type="button"
              onClick={() => void navigator.clipboard?.writeText(window.location.hostname)}
              className="mt-1.5 underline font-medium text-[var(--app-text)]"
            >
              Copy hostname ({window.location.hostname})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
