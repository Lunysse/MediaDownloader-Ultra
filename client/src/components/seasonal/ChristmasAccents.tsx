interface SantaHatProps {
  className?: string;
}

/** Gorrita navideña vectorial limpia y estilizada para iconos y logo */
export function SantaHat({ className = 'w-5 h-5' }: SantaHatProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Cuerpo rojo del gorro con sombreado suave */}
      <path
        d="M5.5 21.5C7 12.5 14 7 22.5 8.5C25.2 9 27.3 11 27.8 13.8C24.8 12.6 22.5 13 21.2 15.2C20.2 17 20.5 19.5 22.2 21.5H5.5Z"
        fill="url(#santa_red)"
      />
      {/* Brillo especular sutil */}
      <path
        d="M9.5 18.2C10.8 13 15 10 20.5 10.4"
        stroke="rgba(255,255,255,0.35)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {/* Borde blanco esponjoso */}
      <rect x="3.5" y="19.5" width="20.5" height="5" rx="2.5" fill="#F8FAFC" />
      <rect x="4.5" y="22.8" width="18.5" height="1.4" rx="0.7" fill="rgba(148,163,184,0.35)" />
      {/* Pompón blanco */}
      <circle cx="27.2" cy="14.2" r="3.1" fill="#FFFFFF" />
      <circle cx="27.7" cy="14.8" r="2.2" fill="rgba(226,232,240,0.45)" />
      <defs>
        <linearGradient id="santa_red" x1="6" y1="9" x2="26" y2="21" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FF3B5C" />
          <stop offset="1" stopColor="#C81E3A" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function SnowflakeSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07" />
      <path d="M12 5l-2-1.5M12 5l2-1.5M12 19l-2 1.5M12 19l2 1.5" />
      <path d="M5 12l-1.5-2M5 12l-1.5 2M19 12l1.5-2M19 12l1.5 2" />
    </svg>
  );
}
