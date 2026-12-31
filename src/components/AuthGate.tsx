import { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import type { AuthProvider } from 'firebase/auth';
import { Check, Copy, Eye, EyeOff, Loader2, Mail, Smartphone } from 'lucide-react';
import { auth, githubProvider, googleProvider, microsoftProvider } from '../lib/firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import { AppLogo } from './AppLogo';
import backdropImg from '../assets/images/dark_aurora_backdrop_1798660216545.jpg';

interface AuthGateProps {
  pendingInviteCode?: string | null;
}

type AuthMode = 'signin' | 'signup';
type BusyProvider = 'google' | 'github' | 'microsoft' | 'email' | 'reset' | null;

const AUTHORIZED_DOMAINS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;
const PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

function extractAuthErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: unknown }).code ?? '');
  }
  return '';
}

export function AuthGate({ pendingInviteCode }: AuthGateProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState<BusyProvider>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [unauthorizedHost, setUnauthorizedHost] = useState<string | null>(null);
  const [showProvidersLink, setShowProvidersLink] = useState(false);
  const [copiedHost, setCopiedHost] = useState(false);

  const isBusy = busy !== null;

  const clearFeedback = () => {
    setError(null);
    setNotice(null);
    setUnauthorizedHost(null);
    setShowProvidersLink(false);
    setCopiedHost(false);
  };

  const handleCopyHost = async () => {
    if (!unauthorizedHost) return;
    try {
      await navigator.clipboard.writeText(unauthorizedHost);
      setCopiedHost(true);
      setTimeout(() => setCopiedHost(false), 1800);
    } catch {
      setCopiedHost(false);
    }
  };

  const mapAuthError = (err: unknown, providerLabel: string) => {
    const code = extractAuthErrorCode(err);
    const msg = err instanceof Error ? err.message : `Unable to continue with ${providerLabel}.`;

    if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      setUnauthorizedHost(host || null);
      setError(`This domain is not authorized for ${providerLabel} sign-in yet.`);
    } else if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
      setShowProvidersLink(true);
      setError(`${providerLabel} sign-in is not enabled yet in Firebase Authentication.`);
    } else if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      msg.includes('popup-closed-by-user') ||
      msg.includes('cancelled-popup-request')
    ) {
      setError('Sign-in popup was closed before completing.');
    } else if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
      setError('Popup was blocked by the browser. Allow popups for this site and try again.');
    } else if (code === 'auth/account-exists-with-different-credential') {
      setError(
        'An account with this email already exists using a different sign-in method. Sign in with that original provider instead.',
      );
    } else if (code === 'auth/email-already-in-use') {
      setError('An account with this email already exists. Switch to Sign in to access it.');
    } else if (code === 'auth/weak-password') {
      setError('Password must be at least 6 characters long.');
    } else if (code === 'auth/invalid-email') {
      setError('Enter a valid Gmail or email address.');
    } else if (
      code === 'auth/invalid-credential' ||
      code === 'auth/user-not-found' ||
      code === 'auth/wrong-password'
    ) {
      setError('Incorrect email or password. Try again or reset your password.');
    } else if (code === 'auth/too-many-requests') {
      setError('Too many attempts. Wait a moment and try again.');
    } else if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
      setError('Network error while connecting to authentication. Check your connection and try again.');
    } else {
      setError(msg);
    }
  };

  const handleOAuthSignIn = async (
    providerKey: 'google' | 'github' | 'microsoft',
    provider: AuthProvider,
    label: string,
  ) => {
    clearFeedback();
    setBusy(providerKey);
    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      mapAuthError(err, label);
    } finally {
      setBusy(null);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Enter your Gmail or email address.');
      return;
    }
    if (password.length < (mode === 'signup' ? 6 : 1)) {
      setError(
        mode === 'signup'
          ? 'Password must be at least 6 characters long.'
          : 'Enter your password.',
      );
      return;
    }

    setBusy('email');
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        const cleanName = displayName.trim().slice(0, 60);
        if (cleanName) {
          await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
        }
        await sendEmailVerification(cred.user).catch(() => {});
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
    } catch (err) {
      mapAuthError(err, 'Email / Password');
    } finally {
      setBusy(null);
    }
  };

  const handlePasswordReset = async () => {
    clearFeedback();
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Enter your email address above first, then click Forgot password.');
      return;
    }
    setBusy('reset');
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setNotice(`Password reset link sent to ${cleanEmail}. Check your inbox (and spam folder).`);
    } catch (err) {
      mapAuthError(err, 'Email / Password');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="relative min-h-[100dvh] bg-[#0B0E11] text-[#E6EDF3] flex items-center justify-center px-4 sm:px-6 py-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] overflow-hidden">
      <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
        <img
          src={backdropImg}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0E11]/35 via-[#0B0E11]/55 to-[#0B0E11]/85" />
      </div>

      <main className="relative z-10 w-full max-w-md bg-[#13181F]/95 border border-[#262D38] rounded-xl p-6 sm:p-7 space-y-5 shadow-2xl">
        <div className="flex flex-col items-center text-center space-y-2.5">
          <AppLogo size={52} />
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#E6EDF3]">
              Progress Tracker
            </h1>
            <p className="text-sm text-[#8B949E] leading-relaxed">
              {pendingInviteCode
                ? 'Sign in or create an account to accept your competition invite and track streaks live.'
                : 'Track daily tasks, build streaks, and compete with friends across every device.'}
            </p>
          </div>
        </div>

        {/* Fast Social / OAuth Sign-In */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => void handleOAuthSignIn('google', googleProvider, 'Google')}
            disabled={isBusy}
            className="w-full inline-flex items-center justify-center gap-3 px-4 py-2.5 rounded-lg bg-[#E6EDF3] hover:bg-white text-[#0B0E11] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
          >
            {busy === 'google' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
            )}
            <span>{busy === 'google' ? 'Signing in…' : 'Continue with Google'}</span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void handleOAuthSignIn('github', githubProvider, 'GitHub')}
              disabled={isBusy}
              className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#0B0E11] hover:bg-[#1A212B] border border-[#262D38] text-[#E6EDF3] text-sm font-medium transition-colors disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
            >
              {busy === 'github' ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <svg className="w-4 h-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55 0-.27-.01-1.17-.02-2.12-3.2.69-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.58.23 2.75.11 3.04.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.13 0 1.54-.01 2.78-.01 3.16 0 .31.21.67.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
                </svg>
              )}
              <span>GitHub</span>
            </button>

            <button
              type="button"
              onClick={() => void handleOAuthSignIn('microsoft', microsoftProvider, 'Microsoft')}
              disabled={isBusy}
              className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#0B0E11] hover:bg-[#1A212B] border border-[#262D38] text-[#E6EDF3] text-sm font-medium transition-colors disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
            >
              {busy === 'microsoft' ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="2" y="2" width="9.5" height="9.5" fill="#F25022" />
                  <rect x="12.5" y="2" width="9.5" height="9.5" fill="#7FBA00" />
                  <rect x="2" y="12.5" width="9.5" height="9.5" fill="#00A4EF" />
                  <rect x="12.5" y="12.5" width="9.5" height="9.5" fill="#FFB900" />
                </svg>
              )}
              <span>Microsoft</span>
            </button>
          </div>

          <button
            type="button"
            disabled
            aria-disabled="true"
            className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#0B0E11]/60 border border-[#262D38] text-[#6E7681] text-sm cursor-not-allowed"
          >
            <span className="inline-flex items-center gap-2">
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>Mobile number</span>
            </span>
            <span className="text-[11px] font-medium text-[#F59E0B]">Upcoming</span>
          </button>
        </div>

        {/* Divider */}
        <div className="relative flex items-center gap-3">
          <div className="flex-1 h-px bg-[#262D38]" />
          <span className="text-[11px] uppercase tracking-wider text-[#6E7681] shrink-0">
            or Gmail ID / email
          </span>
          <div className="flex-1 h-px bg-[#262D38]" />
        </div>

        {/* Email & Password Register / Sign-In */}
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 p-1 rounded-lg bg-[#0B0E11] border border-[#262D38]">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                clearFeedback();
              }}
              className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === 'signin'
                  ? 'bg-[#1A212B] text-[#E6EDF3]'
                  : 'text-[#8B949E] hover:text-[#E6EDF3]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                clearFeedback();
              }}
              className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'bg-[#1A212B] text-[#E6EDF3]'
                  : 'text-[#8B949E] hover:text-[#E6EDF3]'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3">
            {mode === 'signup' && (
              <div className="space-y-1">
                <label htmlFor="auth-name" className="block text-xs font-medium text-[#8B949E]">
                  Display name (optional)
                </label>
                <input
                  id="auth-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your name"
                  autoComplete="name"
                  disabled={isBusy}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-base sm:text-sm text-[#E6EDF3] placeholder:text-[#6E7681] disabled:opacity-60"
                />
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#8B949E]">
                Gmail ID or email
              </label>
              <input
                id="auth-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@gmail.com"
                autoComplete="email"
                required
                disabled={isBusy}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-base sm:text-sm text-[#E6EDF3] placeholder:text-[#6E7681] disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label htmlFor="auth-password" className="block text-xs font-medium text-[#8B949E]">
                  Password
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => void handlePasswordReset()}
                    disabled={isBusy}
                    className="text-xs text-[#10B981] hover:text-[#39D353] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {busy === 'reset' ? 'Sending…' : 'Forgot password?'}
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  required
                  disabled={isBusy}
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-base sm:text-sm text-[#E6EDF3] placeholder:text-[#6E7681] disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6E7681] hover:text-[#E6EDF3] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
            >
              {busy === 'email' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Mail className="w-4 h-4" />
              )}
              <span>
                {busy === 'email'
                  ? mode === 'signup'
                    ? 'Creating account…'
                    : 'Signing in…'
                  : mode === 'signup'
                    ? 'Create account with email'
                    : 'Sign in with email'}
              </span>
            </button>
          </form>
        </div>

        {notice && (
          <div
            className="rounded-lg bg-[#10B981]/10 border border-[#10B981]/30 px-3 py-2.5 text-xs text-[#6EE7B7] leading-relaxed"
            role="status"
          >
            {notice}
          </div>
        )}

        {error && (
          <div
            className="rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 px-3 py-2.5 text-left space-y-2"
            role="alert"
          >
            <p className="text-xs text-[#FCA5A5] leading-relaxed">{error}</p>
            {unauthorizedHost && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 rounded-md bg-[#0B0E11]/80 border border-[#262D38] px-2.5 py-1.5">
                  <code className="text-[11px] font-mono text-[#E6EDF3] truncate">
                    {unauthorizedHost}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyHost}
                    className="inline-flex items-center gap-1 shrink-0 text-[11px] font-medium text-[#10B981] hover:text-[#39D353] cursor-pointer"
                  >
                    {copiedHost ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-[#8B949E] leading-relaxed">
                  Add this domain in{' '}
                  <a
                    href={AUTHORIZED_DOMAINS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#10B981] hover:text-[#39D353] underline underline-offset-2"
                  >
                    Firebase Authentication settings
                  </a>{' '}
                  under <span className="text-[#E6EDF3]">Authorized domains</span>, then try again.
                </p>
              </div>
            )}
            {showProvidersLink && (
              <p className="text-[11px] text-[#8B949E] leading-relaxed">
                Turn it on in{' '}
                <a
                  href={PROVIDERS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#10B981] hover:text-[#39D353] underline underline-offset-2"
                >
                  Firebase Sign-in method settings
                </a>
                , then retry.
              </p>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
