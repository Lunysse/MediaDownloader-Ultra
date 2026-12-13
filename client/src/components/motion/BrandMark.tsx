import { useId } from 'react';
import { SantaHat } from '../seasonal/ChristmasAccents';

interface BrandMarkProps {
  className?: string;
  festive?: boolean;
  hatClassName?: string;
}

export function BrandMark({
  className = 'w-6 h-6',
  festive = true,
  hatClassName = 'w-5 h-5 -top-2 -right-2 rotate-[16deg]'
}: BrandMarkProps) {
  const uid = useId().replace(/:/g, '');
  const id = (name: string) => `mdu_${name}_${uid}`;

  return (
    <span className="relative inline-flex items-center justify-center">
      <svg
        viewBox="0 0 512 512"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <clipPath id={id('clip')}>
            <rect x="24" y="24" width="464" height="464" rx="116" />
          </clipPath>

          <linearGradient id={id('bg')} x1="24" y1="24" x2="488" y2="488" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0B1328" />
            <stop offset="50%" stopColor="#070B17" />
            <stop offset="100%" stopColor="#0F0B22" />
          </linearGradient>

          <radialGradient
            id={id('cyan')}
            cx="0"
            cy="0"
            r="1"
            gradientUnits="userSpaceOnUse"
            gradientTransform="translate(112 96) rotate(42) scale(310 270)"
          >
            <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.72" />
            <stop offset="48%" stopColor="#0EA5E9" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0" />
          </radialGradient>

          <radialGradient
            id={id('magenta')}
            cx="0"
            cy="0"
            r="1"
            gradientUnits="userSpaceOnUse"
            gradientTransform="translate(414 416) rotate(-135) scale(330 290)"
          >
            <stop offset="0%" stopColor="#FF2E63" stopOpacity="0.68" />
            <stop offset="45%" stopColor="#A855F7" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#A855F7" stopOpacity="0" />
          </radialGradient>

          <radialGradient
            id={id('core')}
            cx="0"
            cy="0"
            r="1"
            gradientUnits="userSpaceOnUse"
            gradientTransform="translate(256 270) scale(185)"
          >
            <stop offset="0%" stopColor="#6366F1" stopOpacity="0.32" />
            <stop offset="65%" stopColor="#06B6D4" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#06B6D4" stopOpacity="0" />
          </radialGradient>

          <linearGradient id={id('dome')} x1="256" y1="24" x2="256" y2="242" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.28" />
            <stop offset="55%" stopColor="#E0F2FE" stopOpacity="0.07" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>

          <linearGradient id={id('rim')} x1="36" y1="36" x2="476" y2="476" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.92" />
            <stop offset="28%" stopColor="#38BDF8" stopOpacity="0.55" />
            <stop offset="62%" stopColor="#C084FC" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#FB7185" stopOpacity="0.88" />
          </linearGradient>

          <linearGradient id={id('arrow')} x1="175" y1="108" x2="345" y2="338" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="58%" stopColor="#ECFEFF" />
            <stop offset="100%" stopColor="#BAE6FD" />
          </linearGradient>

          <linearGradient id={id('dock')} x1="116" y1="372" x2="396" y2="372" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#22D3EE" />
            <stop offset="50%" stopColor="#C084FC" />
            <stop offset="100%" stopColor="#FF2E63" />
          </linearGradient>
        </defs>

        <g clipPath={`url(#${id('clip')})`}>
          <rect x="24" y="24" width="464" height="464" fill={`url(#${id('bg')})`} />
          <rect x="24" y="24" width="464" height="464" fill={`url(#${id('cyan')})`} />
          <rect x="24" y="24" width="464" height="464" fill={`url(#${id('magenta')})`} />
          <rect x="24" y="24" width="464" height="464" fill={`url(#${id('core')})`} />

          <circle cx="256" cy="256" r="168" stroke="#FFFFFF" strokeOpacity="0.09" strokeWidth="2.5" />
          <circle cx="256" cy="256" r="165" stroke={`url(#${id('rim')})`} strokeOpacity="0.18" strokeWidth="1.5" />

          <path d="M 24 24 H 488 V 164 C 396 226 116 226 24 164 Z" fill={`url(#${id('dome')})`} />
        </g>

        <rect x="28" y="28" width="456" height="456" rx="112" stroke={`url(#${id('rim')})`} strokeWidth="7" />
        <rect x="37" y="37" width="438" height="438" rx="103" stroke="#FFFFFF" strokeOpacity="0.16" strokeWidth="2" />

        <path
          d="M 382 100 C 384.8 117.5 390.5 123.2 408 126 C 390.5 128.8 384.8 134.5 382 152 C 379.2 134.5 373.5 128.8 356 126 C 373.5 123.2 379.2 117.5 382 100 Z"
          fill="#F0F9FF"
        />

        <path
          d="M 256 118 V 296"
          stroke={`url(#${id('arrow')})`}
          strokeWidth="44"
          strokeLinecap="round"
        />
        <path
          d="M 164 218 L 256 310 L 348 218"
          stroke={`url(#${id('arrow')})`}
          strokeWidth="44"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 248 122 V 270"
          stroke="#FFFFFF"
          strokeOpacity="0.85"
          strokeWidth="10"
          strokeLinecap="round"
        />

        <path
          d="M 126 364 Q 256 404 386 364"
          stroke={`url(#${id('dock')})`}
          strokeWidth="30"
          strokeLinecap="round"
        />
        <path
          d="M 142 361 Q 256 396 370 361"
          stroke="#FFFFFF"
          strokeOpacity="0.58"
          strokeWidth="6"
          strokeLinecap="round"
        />
      </svg>

      {festive && (
        <SantaHat
          className={`absolute pointer-events-none drop-shadow-[0_3px_6px_rgba(0,0,0,0.65)] ${hatClassName}`}
        />
      )}
    </span>
  );
}
