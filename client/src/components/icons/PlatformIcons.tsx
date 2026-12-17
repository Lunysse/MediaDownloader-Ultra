import { useId, type SVGProps } from 'react';
import { Globe, History, Sparkles } from 'lucide-react';
import type { TabId } from '../../types/media';

export type BrandIconProps = SVGProps<SVGSVGElement> & {
  className?: string;
};

/** Logo oficial vectorial de YouTube (24x24) */
export function YouTubeBrandIcon({ className = 'w-5 h-5', ...rest }: BrandIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className} {...rest}>
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  );
}

/** Logo oficial vectorial de TikTok (24x24) */
export function TikTokBrandIcon({ className = 'w-5 h-5', ...rest }: BrandIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className} {...rest}>
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
    </svg>
  );
}

/** Logo oficial vectorial de Spotify (24x24) */
export function SpotifyBrandIcon({ className = 'w-5 h-5', ...rest }: BrandIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className} {...rest}>
      <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.72 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
    </svg>
  );
}

/** Logo oficial vectorial de X (Twitter) (24x24) */
export function XBrandIcon({ className = 'w-5 h-5', ...rest }: BrandIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className} {...rest}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

/** Logo oficial vectorial de Facebook (24x24) */
export function FacebookBrandIcon({ className = 'w-5 h-5', ...rest }: BrandIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className} {...rest}>
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}

/** Logo oficial vectorial de Instagram (24x24) */
export function InstagramBrandIcon({ className = 'w-5 h-5', ...rest }: BrandIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className} {...rest}>
      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
    </svg>
  );
}

/** Icono vectorial de ojo (revelar) */
export function EyeIcon({ className = 'w-3.5 h-3.5', ...rest }: BrandIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/** Icono vectorial de ojo tachado (ocultar) */
export function EyeOffIcon({ className = 'w-3.5 h-3.5', ...rest }: BrandIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
      <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
      <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
      <path d="m2 2 20 20" />
    </svg>
  );
}

/** Icono vectorial de cohete (Próximas actualizaciones) */
export function RocketIcon({ className = 'w-[18px] h-[18px]', ...rest }: BrandIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
      <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
      <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" />
      <path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
    </svg>
  );
}

/** Logo oficial vectorial de Google Chrome */
export function ChromeBrandIcon({ className = 'w-7 h-7', ...rest }: BrandIconProps) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className} {...rest}>
      <defs>
        <linearGradient id={`chrome-red-${uid}`} x1="6" y1="6" x2="42" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EA4335" />
          <stop offset="100%" stopColor="#D93025" />
        </linearGradient>
        <linearGradient id={`chrome-green-${uid}`} x1="4" y1="14" x2="26" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34A853" />
          <stop offset="100%" stopColor="#1E8E3E" />
        </linearGradient>
        <linearGradient id={`chrome-yellow-${uid}`} x1="24" y1="14" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FCC934" />
          <stop offset="100%" stopColor="#FBBC04" />
        </linearGradient>
      </defs>
      {/* Sector Verde (izquierda inferior) */}
      <path
        fill={`url(#chrome-green-${uid})`}
        d="M5.2 12.6A22 22 0 0 0 23.2 46l6.2-10.7L24 34a10 10 0 0 1-8.7-5L5.2 12.6z"
      />
      {/* Sector Amarillo (derecha inferior) */}
      <path
        fill={`url(#chrome-yellow-${uid})`}
        d="M24 14l8.7 5a10 10 0 0 1 0 10L23.2 46A22 22 0 0 0 44.3 15.4H24z"
      />
      {/* Sector Rojo (superior) */}
      <path
        fill={`url(#chrome-red-${uid})`}
        d="M24 2A22 22 0 0 0 5.2 12.6l8.6 14.9A10 10 0 0 1 24 14h20.3A22 22 0 0 0 24 2z"
      />
      {/* Anillo blanco y núcleo azul oficial */}
      <circle cx="24" cy="24" r="10.2" fill="#FFFFFF" />
      <circle cx="24" cy="24" r="8.2" fill="#1A73E8" />
    </svg>
  );
}

/** Logo oficial vectorial de Microsoft Edge */
export function EdgeBrandIcon({ className = 'w-7 h-7', ...rest }: BrandIconProps) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 256 256" aria-hidden="true" className={className} {...rest}>
      <defs>
        <linearGradient id={`edge-bottom-${uid}`} x1="63" y1="196" x2="218" y2="196" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0C59A4" />
          <stop offset="100%" stopColor="#114A8B" />
        </linearGradient>
        <radialGradient id={`edge-shadow-${uid}`} cx="161" cy="186" r="96" gradientUnits="userSpaceOnUse">
          <stop offset="0.72" stopColor="#000000" stopOpacity="0" />
          <stop offset="0.95" stopColor="#000000" stopOpacity="0.45" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.6" />
        </radialGradient>
        <linearGradient id={`edge-mid-${uid}`} x1="156" y1="100" x2="48" y2="205" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1B9DE2" />
          <stop offset="52%" stopColor="#1588D8" />
          <stop offset="100%" stopColor="#0078D4" />
        </linearGradient>
        <linearGradient id={`edge-top-${uid}`} x1="35" y1="54" x2="210" y2="162" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#35C1F1" />
          <stop offset="45%" stopColor="#2FC9D4" />
          <stop offset="100%" stopColor="#65E8A8" />
        </linearGradient>
      </defs>
      {/* Curva inferior azul profundo */}
      <path
        fill={`url(#edge-bottom-${uid})`}
        d="M235.7 195.4a93.7 93.7 0 0 1-10.6 4.7 101.6 101.6 0 0 1-35.9 6.4c-47.3 0-88.5-32.5-88.5-74.3a31.5 31.5 0 0 1 16.5-27.3c-42.8 1.8-53.8 46.4-53.8 72.5 0 73.9 68.1 81.4 82.8 81.4 7.9 0 19.8-2.3 27-4.5l1.3-.4a121.4 121.4 0 0 0 63.3-52.2 4 4 0 0 0-2.1-6.3z"
        transform="translate(-4 -8) scale(1.02)"
      />
      <path
        fill={`url(#edge-shadow-${uid})`}
        d="M235.7 195.4a93.7 93.7 0 0 1-10.6 4.7 101.6 101.6 0 0 1-35.9 6.4c-47.3 0-88.5-32.5-88.5-74.3a31.5 31.5 0 0 1 16.5-27.3c-42.8 1.8-53.8 46.4-53.8 72.5 0 73.9 68.1 81.4 82.8 81.4 7.9 0 19.8-2.3 27-4.5l1.3-.4a121.4 121.4 0 0 0 63.3-52.2 4 4 0 0 0-2.1-6.3z"
        transform="translate(-4 -8) scale(1.02)"
      />
      {/* Ola media azul */}
      <path
        fill={`url(#edge-mid-${uid})`}
        d="M110.3 246.3A79.2 79.2 0 0 1 87.6 226a80.7 80.7 0 0 1 29.5-121.1c3.1-1.5 8.5-4.1 15.5-4a32.4 32.4 0 0 1 25.8 13.1 31.9 31.9 0 0 1 6.3 18.7c0-.2 24.5-79.6-80-79.6-43.9 0-80 41.7-80 78.2a130 130 0 0 0 12.1 56A128 128 0 0 0 164.6 254a75.6 75.6 0 0 1-54.3-7.7z"
        transform="translate(0 -6)"
      />
      {/* Cresta superior verde-cian */}
      <path
        fill={`url(#edge-top-${uid})`}
        d="M156.9 153.8c-.8 1.1-3.3 2.5-3.3 5.7 0 2.6 1.7 5.1 4.7 7.2 14.4 10 41.5 8.7 41.6 8.7a59.5 59.5 0 0 0 30.3-8.4A61.4 61.4 0 0 0 256 119.8c.3-22.4-8-37.3-11.3-43.9C223.4 34.4 177.8 10 128 10A128 128 0 0 0 0 136.2c.5-36.5 36.8-66.1 80-66.1 3.5 0 23.5.3 42 10.1 16.3 8.6 24.9 19 30.8 29.2 6.2 10.6 7.3 24.2 7.3 29.5s-2.1 12.9-3.2 14.9z"
        transform="translate(0 -6)"
      />
    </svg>
  );
}

/** Logo oficial vectorial de Brave */
export function BraveBrandIcon({ className = 'w-7 h-7', ...rest }: BrandIconProps) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className} {...rest}>
      <defs>
        <linearGradient id={`brave-shield-${uid}`} x1="24" y1="3" x2="24" y2="45" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF7A18" />
          <stop offset="52%" stopColor="#FB542B" />
          <stop offset="100%" stopColor="#DF2226" />
        </linearGradient>
      </defs>
      {/* Escudo heráldico Brave */}
      <path
        fill={`url(#brave-shield-${uid})`}
        d="M24 3L11.2 7.2 6.5 13.8l2.7 15.1L16.3 40 24 45l7.7-5 7.1-11.1 2.7-15.1-4.7-6.6L24 3z"
      />
      {/* Melena lateral cálida sutil */}
      <path
        fill="#FF9F38"
        d="M11.2 7.2L24 3l12.8 4.2-3.5 4.8L24 9.5 14.7 12z"
        opacity="0.55"
      />
      {/* Rostro geométrico oficial del león blanco */}
      <path
        fill="#FFFFFF"
        d="M24 10.6l-8.4 3.7-2.6 5.5 3.6 3.2-1.8 5.2 4.1 5.1 5.1 2.9 5.1-2.9 4.1-5.1-1.8-5.2 3.6-3.2-2.6-5.5L24 10.6z"
      />
      {/* Ceño / frente facetada */}
      <path
        fill="#FB542B"
        d="M16.1 17.7l7.9 3 7.9-3-3.1-1.9-4.8 1.5-4.8-1.5-3.1 1.9z"
      />
      {/* Ojos y puente nasal */}
      <path
        fill="#FF5000"
        d="M16.6 20.6l5 1.8-2.3 2.4-2.7-4.2zm14.8 0l-5 1.8 2.3 2.4 2.7-4.2zM24 22.8l-3.1 4.1L24 30l3.1-3.1-3.1-4.1z"
      />
      {/* Mandíbula / barbilla blanca limpia */}
      <path
        fill="#F8FAFC"
        d="M24 31.1l-3.4-2-1.7 1.9L24 35.6l5.1-4.6-1.7-1.9-3.4 2z"
      />
    </svg>
  );
}

/** Logo oficial vectorial de Opera */
export function OperaBrandIcon({ className = 'w-7 h-7', ...rest }: BrandIconProps) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className} {...rest}>
      <defs>
        <linearGradient id={`opera-main-${uid}`} x1="24" y1="3" x2="24" y2="45" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF1B2D" />
          <stop offset="65%" stopColor="#F00018" />
          <stop offset="100%" stopColor="#A70014" />
        </linearGradient>
        <linearGradient id={`opera-inner-${uid}`} x1="24" y1="8" x2="24" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9C000A" />
          <stop offset="50%" stopColor="#D30016" />
          <stop offset="100%" stopColor="#FF4D58" />
        </linearGradient>
      </defs>
      {/* Anillo principal O con recorte elíptico exacto */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        fill={`url(#opera-main-${uid})`}
        d="M24 2C11.85 2 2 11.85 2 24s9.85 22 22 22 22-9.85 22-22S36.15 2 24 2zm0 8.5c-5.45 0-9.3 6.04-9.3 13.5S18.55 37.5 24 37.5s9.3-6.04 9.3-13.5S29.45 10.5 24 10.5z"
      />
      {/* Sombra tridimensional interior derecha del anillo Opera */}
      <path
        fill={`url(#opera-inner-${uid})`}
        d="M25.6 5.2c5.9 0 11.1 3.7 13.9 9.5 1.4 3 2.1 6.2 1.9 9.5-.5 7.9-5.8 14.3-12.7 16.4-2.1.6-4.2.9-6.2.8 4.9-2.2 8.1-7.9 8.1-14.9 0-7.7-4-13.8-9.3-14.9-1.5-.3-3 .1-4.3.7 2.5-4.3 5.5-7.1 8.6-7.1z"
        opacity="0.88"
      />
    </svg>
  );
}

/** Logo studio de Alune Editor (claqueta/timelines NLE estilo Premiere) */
export function AluneBrandIcon({ className = 'w-5 h-5', ...rest }: BrandIconProps) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} {...rest}>
      <defs>
        <linearGradient id={`alune-grad-${uid}`} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C084FC" />
          <stop offset="55%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>
      <rect x="2.2" y="2.2" width="19.6" height="19.6" rx="5.5" fill="#130D2E" stroke={`url(#alune-grad-${uid})`} strokeWidth="1.7" />
      {/* Play / Blade NLE */}
      <path d="M9.1 7.6L16.2 12l-7.1 4.4V7.6z" fill={`url(#alune-grad-${uid})`} />
      {/* Marcadores de pista timeline */}
      <rect x="5" y="18.2" width="6.2" height="1.5" rx="0.75" fill="#38BDF8" opacity="0.9" />
      <rect x="12.2" y="18.2" width="6.8" height="1.5" rx="0.75" fill="#A855F7" opacity="0.9" />
    </svg>
  );
}

/** Devuelve el componente de icono oficial correspondiente a cada pestaña */
export function PlatformIcon({
  tab,
  className = 'w-[18px] h-[18px]'
}: {
  tab: TabId;
  className?: string;
}) {
  switch (tab) {
    case 'youtube':
      return <YouTubeBrandIcon className={className} />;
    case 'tiktok':
      return <TikTokBrandIcon className={className} />;
    case 'spotify':
      return <SpotifyBrandIcon className={className} />;
    case 'twitter':
      return <XBrandIcon className={className} />;
    case 'facebook':
      return <FacebookBrandIcon className={className} />;
    case 'instagram':
      return <InstagramBrandIcon className={className} />;
    case 'generic':
      return <Globe className={className} strokeWidth={2} />;
    case 'gif':
      return <Sparkles className={className} strokeWidth={2} />;
    case 'alune':
      return <AluneBrandIcon className={className} />;
    case 'history':
      return <History className={className} strokeWidth={2} />;
    case 'roadmap':
      return <RocketIcon className={className} />;
  }
}
