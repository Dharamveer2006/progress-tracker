import { useState } from 'react';
import logoImg from '../assets/images/progress_tracker_logo_1798658322139.jpg';

interface AppLogoProps {
  size?: number;
  className?: string;
}

export function AppLogo({ size = 28, className = '' }: AppLogoProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center rounded-lg bg-[#13181F] border border-[#262D38] shrink-0 ${className}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-3/5 h-3/5" fill="none">
          <rect x="4" y="13" width="3.5" height="7" rx="1.2" fill="#10B981" />
          <rect x="10" y="9" width="3.5" height="11" rx="1.2" fill="#10B981" />
          <path
            d="M15.5 11.5L17.5 13.5L21 8.5"
            stroke="#39D353"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  return (
    <img
      src={logoImg}
      alt="Progress Tracker logo"
      referrerPolicy="no-referrer"
      width={size}
      height={size}
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
      className={`rounded-lg object-cover border border-[#262D38]/80 shrink-0 ${className}`}
    />
  );
}
