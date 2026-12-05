import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import { AuthStatus, loginWithPassword, setupInitialPassword } from '../services/ledgerApi';

interface LoginGateProps {
  authStatus: AuthStatus;
  onAuthenticated: (nextStatus: AuthStatus) => void;
}

export const LoginGate: React.FC<LoginGateProps> = ({ authStatus, onAuthenticated }) => {
  const isSetup = !authStatus.configured || authStatus.mode === 'unclaimed';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSetup) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const next = isSetup
        ? await setupInitialPassword(password)
        : await loginWithPassword(password);
      setPassword('');
      setConfirmPassword('');
      onAuthenticated(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-950 px-4 py-6 text-slate-100">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl sm:p-8">
        <div className="flex items-center gap-3 border-b border-slate-800 pb-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-400">
            {isSetup ? <KeyRound className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
          </div>
          <div>
            <p className="font-display text-base font-bold tracking-tight text-white">
              Gulf International Traders
            </p>
            <p className="text-xs text-slate-400">Lahore Branch</p>
          </div>
        </div>

        <div className="mt-6">
          <h1 className="font-display text-xl font-bold text-white">
            {isSetup ? 'Set Admin Access Password' : 'Sign In to Business Ledger'}
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            {isSetup
              ? 'Create a password to lock your cash ledger, party receivables, stock inventory, and daily reports.'
              : 'Enter your password to unlock the Lahore Branch financial ledger and daily operations.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="ledger-password"
              className="block text-xs font-semibold text-slate-300"
            >
              {isSetup ? 'New Password (min 6 characters)' : 'Password'}
            </label>
            <div className="relative mt-1.5">
              <input
                id="ledger-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoFocus
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSetup ? 'Choose a strong password' : 'Enter password'}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pl-3.5 pr-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-2.5 rounded p-1 text-slate-400 hover:text-slate-200"
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {isSetup && (
            <div>
              <label
                htmlFor="ledger-confirm-password"
                className="block text-xs font-semibold text-slate-300"
              >
                Confirm Password
              </label>
              <input
                id="ledger-confirm-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting
              ? 'Verifying...'
              : isSetup
                ? 'Save Password & Unlock Ledger'
                : 'Unlock Ledger'}
          </button>
        </form>
      </div>
    </div>
  );
};
