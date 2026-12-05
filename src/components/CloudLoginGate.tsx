import React from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  Cloud,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';

interface CloudLoginGateProps {
  user: User | null;
  busy: boolean;
  syncing: boolean;
  error: string | null;
  onSignIn: () => Promise<void>;
  onRetryRestore: () => Promise<void>;
  onSignOutCloud: () => Promise<void>;
  onLockBack: () => void;
}

export const CloudLoginGate: React.FC<CloudLoginGateProps> = ({
  user,
  busy,
  syncing,
  error,
  onSignIn,
  onRetryRestore,
  onSignOutCloud,
  onLockBack,
}) => {
  const isUnverified = Boolean(user && !user.emailVerified);
  const isVerifiedAwaitingSync = Boolean(user && user.emailVerified);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-950 px-4 py-6 text-slate-100">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl sm:p-8">
        <div className="flex items-center gap-3 border-b border-slate-800 pb-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
            {isVerifiedAwaitingSync && syncing ? (
              <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
            ) : (
              <AlertTriangle className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate font-display text-base font-bold tracking-tight text-white">
              Gulf International Traders
            </p>
            <p className="truncate text-xs text-slate-400">
              Lahore Branch · Step 2 of 2
            </p>
          </div>
        </div>

        <div className="mt-6">
          <h1 className="font-display text-xl font-bold text-white">
            {isVerifiedAwaitingSync && syncing
              ? 'Restoring Cloud Ledger...'
              : isUnverified
                ? 'Verified Account Required'
                : 'Sign In to Cloud Save & Restore'}
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            {isVerifiedAwaitingSync && syncing
              ? `Connecting to your saved cloud ledger as ${user?.email || 'your Google account'}. Please wait a moment.`
              : isUnverified
                ? 'This Google account email is not verified. Sign out and sign in with your verified business Google account to continue.'
                : 'You must sign in to Cloud Save & Restore before accessing the ledger. The app will not move forward without Cloud Save connected.'}
          </p>
        </div>

        {!(isVerifiedAwaitingSync && syncing) && (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-xs leading-relaxed text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <p className="font-semibold text-amber-100">Warning: Required to protect your data</p>
              <p className="mt-0.5 text-[11px] text-amber-200/90">
                Signing in loads your latest bills, parties, stock, and cash balances and ensures
                every change saves automatically across devices and restarts.
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-300">
            {error}
          </div>
        )}

        <div className="mt-6 space-y-2.5">
          {!user && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onSignIn()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Cloud className="h-4 w-4" />
              )}
              <span>
                {busy ? 'Connecting to Cloud...' : 'Sign In with Google to Continue'}
              </span>
            </button>
          )}

          {isUnverified && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onSignOutCloud()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Cloud className="h-4 w-4" />}
              <span>Switch Google Account</span>
            </button>
          )}

          {isVerifiedAwaitingSync && !syncing && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onRetryRestore()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                <span>Retry Cloud Restore</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onSignOutCloud()}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-60"
              >
                <span>Switch Google Account ({user?.email})</span>
              </button>
            </>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={onLockBack}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Back to Password Login</span>
          </button>
        </div>
      </div>
    </div>
  );
};
