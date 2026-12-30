import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { AppLogo } from './AppLogo';
import backdropImg from '../assets/images/progress_dark_backdrop_1798658321453.jpg';

interface AuthGateProps {
  pendingInviteCode?: string | null;
}

export function AuthGate({ pendingInviteCode }: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (msg.includes('popup-closed-by-user')) {
        setError('Sign-in popup was closed before completing.');
      } else if (msg.includes('popup-blocked')) {
        setError('Popup was blocked by the browser. Allow popups for this site and try again.');
      } else {
        setError(msg);
      }
      setSigningIn(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] bg-[#0B0E11] text-[#E6EDF3] flex items-center justify-center p-4 sm:p-6 overflow-hidden">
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
            <p className="text-xs text-[#EF4444]" role="alert">
              {error}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
