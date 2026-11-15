import React from 'react';

export interface KaironLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'mark' | 'full' | 'lockup';
  className?: string;
  onClick?: () => void;
}

export function KaironMark({ size = 36, className = '' }: { size?: number; className?: string }) {
  const uid = React.useId().replace(/:/g, '');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`kairon-brand-mark ${className}`}
      aria-label="Kairon Nexus Emblem"
    >
      <defs>
        {/* Background Velvet Pine Container Gradient */}
        <linearGradient id={`kBg-${uid}`} x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#142c22" />
          <stop offset="50%" stopColor="#0d2019" />
          <stop offset="100%" stopColor="#081510" />
        </linearGradient>

        {/* Sand Beige Pillar Gradient */}
        <linearGradient id={`kPillar-${uid}`} x1="12" y1="9" x2="18.5" y2="39" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="40%" stopColor="#faf6f0" />
          <stop offset="100%" stopColor="#ede4d4" />
        </linearGradient>

        {/* Electric Purple Ascending Wing */}
        <linearGradient id={`kPurpleWing-${uid}`} x1="20" y1="24" x2="38" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f3e8ff" />
          <stop offset="45%" stopColor="#c084fc" />
          <stop offset="100%" stopColor="#9333ea" />
        </linearGradient>

        {/* Champagne Sand Anchoring Wing */}
        <linearGradient id={`kSandWing-${uid}`} x1="20" y1="23" x2="38" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="50%" stopColor="#ede4d4" />
          <stop offset="100%" stopColor="#dfceb7" />
        </linearGradient>

        {/* Radial Spark Bloom */}
        <radialGradient id={`kSparkGlow-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="45%" stopColor="#c084fc" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#9333ea" stopOpacity="0" />
        </radialGradient>

        {/* Luminous Wing Glow Filter */}
        <filter id={`kGlow-${uid}`} x="-20%" y="-20%" width="140%" height="140%" filterUnits="userSpaceOnUse">
          <feDropShadow dx="0" dy="1" stdDeviation="2.5" floodColor="#a855f7" floodOpacity="0.45" />
        </filter>
      </defs>

      {/* 1. Outer Architectural Squircle Frame */}
      <rect
        x="1.5"
        y="1.5"
        width="45"
        height="45"
        rx="12.5"
        fill={`url(#kBg-${uid})`}
        stroke="rgba(244, 239, 230, 0.28)"
        strokeWidth="1.2"
      />

      {/* 2. Inner Electric Purple Velvet Rim */}
      <rect
        x="2.5"
        y="2.5"
        width="43"
        height="43"
        rx="11.5"
        fill="none"
        stroke="rgba(192, 132, 252, 0.25)"
        strokeWidth="1"
      />

      {/* 3. The Kairos Predictive Orbit Ring */}
      <path
        d="M 9 27 C 13 12, 35 11, 40 21"
        stroke="rgba(244, 239, 230, 0.22)"
        strokeWidth="1"
        strokeDasharray="2.5 2.5"
        strokeLinecap="round"
      />

      {/* 4. The Monogram Glyph: "The Kairos Nexus" */}
      {/* 4A. Vertical Pillar (The Bedrock) */}
      <path
        d="M 12 11 C 12 9.89 12.89 9 14 9 H 16.5 C 17.6 9 18.5 9.89 18.5 11 V 37 C 18.5 38.1 17.6 39 16.5 39 H 14 C 12.89 39 12 38.1 12 37 Z"
        fill={`url(#kPillar-${uid})`}
      />

      {/* 4B. Upper Wing (Electric Purple Momentum) */}
      <path
        d="M 21.5 24.5 L 31.8 11.2 C 32.4 10.4 33.6 10.2 34.4 10.8 L 35.8 11.9 C 36.6 12.5 36.7 13.7 36 14.5 L 26.5 26.8 Z"
        fill={`url(#kPurpleWing-${uid})`}
        filter={`url(#kGlow-${uid})`}
      />

      {/* 4C. Lower Anchor Wing (Sand Beige Account Foundation) */}
      <path
        d="M 21.5 23.5 L 26.5 21.2 L 36.2 33.5 C 36.9 34.3 36.7 35.5 35.9 36.1 L 34.5 37.2 C 33.7 37.8 32.5 37.6 31.9 36.8 Z"
        fill={`url(#kSandWing-${uid})`}
      />

      {/* 5. The Kairos Decisive Nexus Spark */}
      <g transform="translate(22.5, 24)">
        <circle cx="0" cy="0" r="5" fill={`url(#kSparkGlow-${uid})`} />
        {/* Diamond Star */}
        <path
          d="M 0 -4 L 1.3 -1.2 L 4 0 L 1.3 1.2 L 0 4 L -1.3 1.2 L -4 0 L -1.3 -1.2 Z"
          fill="#ffffff"
        />
        <circle cx="0" cy="0" r="1.1" fill="#c084fc" />
      </g>
    </svg>
  );
}

export function KaironLogo({
  size = 'md',
  variant = 'lockup',
  className = '',
  onClick
}: KaironLogoProps) {
  const pixelSizes = { xs: 24, sm: 28, md: 36, lg: 44, xl: 52 };
  const px = pixelSizes[size] || 36;

  if (variant === 'mark') {
    return (
      <div className={`kairon-logo-mark-wrap ${className}`} onClick={onClick}>
        <KaironMark size={px} />
      </div>
    );
  }

  return (
    <div
      className={`kairon-designated-logo logo-size-${size} ${className}`}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      <div className="logo-mark-anchor">
        <KaironMark size={px} />
      </div>
      <div className="kairon-brand-type">
        <div className="kairon-brand-wordmark">
          <span className="brand-word-kairon">Kairon</span>
          <span className="brand-dot-nexus" />
        </div>
        {variant === 'lockup' && size !== 'xs' && (
          <span className="brand-subtext">CUSTOMER RETENTION INTELLIGENCE</span>
        )}
      </div>
    </div>
  );
}

export default KaironLogo;
