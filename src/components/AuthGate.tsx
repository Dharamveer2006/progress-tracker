import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Check, Copy, Loader2 } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import { AppLogo } from './AppLogo';
import backdropImg from '../assets/images/progress_dark_backdrop_1798658321453.jpg';

interface AuthGateProps {
  pendingInviteCode?: string | null;
}

const AUTHORIZED_DOMAINS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

export function AuthGate({ pendingInviteCode }: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unauthorizedHost, setUnauthorizedHost] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);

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

  const handleGoogleSignIn = async () => {
    setError(null);
    setUnauthorizedHost(null);
    setCopiedHost(false);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setUnauthorizedHost(host || null);
        setError('This domain is not authorized for Google Sign-In yet.');
      } else if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        msg.includes('popup-closed-by-user') ||
        msg.includes('cancelled-popup-request')
      ) {
        setError('Sign-in popup was closed before completing.');
      } else if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
        setError('Popup was blocked by the browser. Allow popups for this site and try again.');
      } else if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
        setError('Network error while connecting to Google Sign-In. Check your connection and try again.');
      } else if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
        setError('Google Sign-In is disabled in Firebase Authentication. Enable the Google provider in Firebase Console.');
      } else {
        setError(msg);
      }
      setSigningIn(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] bg-[#0B0E11] text-[#E6EDF3] flex items-center justify-center px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-hidden">
      <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
        <img
          src={backdropImg}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-85"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0E11]/45 via-[#0B0E11]/60 to-[#0B0E11]/85" />
      </div>

      <main className="relative z-10 w-full max-w-sm bg-[#13181F]/95 border border-[#262D38] rounded-xl p-6 sm:p-8 space-y-6 text-center shadow-2xl">
        <div className="flex flex-col items-center space-y-3">
          <AppLogo size={52} />
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#E6EDF3]">
              Progress Tracker
            </h1>
            <p className="text-sm text-[#8B949E] leading-relaxed">
              {pendingInviteCode
                ? 'Sign in with Google to accept your competition invite and track streaks live.'
                : 'Track daily tasks, build streaks, and compete with friends across every device.'}
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={signingIn}
            className="w-full inline-flex items-center justify-center gap-3 px-4 py-3 sm:py-2.5 rounded-lg bg-[#E6EDF3] hover:bg-white text-[#0B0E11] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
          >
            {signingIn ? (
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
            <span>{signingIn ? 'Signing in…' : 'Continue with Google'}</span>
          </button>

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
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
