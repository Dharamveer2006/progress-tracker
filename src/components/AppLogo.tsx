import { useState } from 'react';
import logoImg from '../assets/images/cadence_emblem_logo_1798660218060.jpg';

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
        className={`inline-flex items-center justify-center rounded-xl bg-[#13181F] border border-[#262D38] shrink-0 ${className}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-3/5 h-3/5" fill="none">
          <path
            d="M5 17L10 9L14 14L19 7"
            stroke="#10B981"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M15 7H19V11"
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
      className={`rounded-xl object-cover border border-[#262D38]/90 shrink-0 ${className}`}
    />
  );
}
