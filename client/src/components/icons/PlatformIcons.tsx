import type { SVGProps } from 'react';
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

/** Logo vectorial a color de Google Chrome */
export function ChromeBrandIcon({ className = 'w-7 h-7', ...rest }: BrandIconProps) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className} {...rest}>
      <circle cx="24" cy="24" r="22" fill="#4CAF50" />
      <path
        fill="#F44336"
        d="M24 2C14.7 2 6.8 7.8 3.6 16l8.9 15.4L24 14h20.4C40.9 6.9 33.1 2 24 2z"
      />
      <path
        fill="#FFC107"
        d="M24 14l8.7 15.1L23.5 46c.2 0 .3 0 .5 0 12.2 0 22-9.8 22-22 0-3.6-.9-7-2.4-10H24z"
      />
      <circle cx="24" cy="24" r="10.2" fill="#FFFFFF" />
      <circle cx="24" cy="24" r="8" fill="#1E88E5" />
    </svg>
  );
}

/** Logo vectorial a color de Microsoft Edge */
export function EdgeBrandIcon({ className = 'w-7 h-7', ...rest }: BrandIconProps) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className} {...rest}>
      <defs>
        <linearGradient id="edge-grad-1" x1="10%" y1="10%" x2="90%" y2="85%">
          <stop offset="0%" stopColor="#35C1F1" />
          <stop offset="55%" stopColor="#1D9BF0" />
          <stop offset="100%" stopColor="#0C59A4" />
        </linearGradient>
        <linearGradient id="edge-grad-2" x1="15%" y1="85%" x2="85%" y2="25%">
          <stop offset="0%" stopColor="#42E89B" />
          <stop offset="50%" stopColor="#26C6DA" />
          <stop offset="100%" stopColor="#1976D2" />
        </linearGradient>
      </defs>
      <path
        fill="url(#edge-grad-1)"
        d="M42.8 31.1c-3.3 2.1-7.4 3.1-11.6 3.1-9.5 0-16.5-6.1-16.5-14.2 0-3.1 1.4-5.9 3.9-7.5-6.7.5-12.5 5.9-12.5 13.5 0 11 9.1 19 20.1 19 7.8 0 14.3-4.1 17.5-10.7.5-1.1.1-2.5-.9-3.2z"
      />
      <path
        fill="url(#edge-grad-2)"
        d="M24 3C12.4 3 3 12.4 3 24c0 6.8 3.2 12.8 8.2 16.7-2.6-3.3-3.9-7.5-3.4-12.1.8-7.4 7.3-13.2 14.9-13.2 5.4 0 9.6 3.2 9.6 7.4 0 2.5-1.5 4.4-4 5.1 4.1.6 9.8-.5 13.7-3.4 1.3-1 2.1-2.6 2-4.3C43.1 10.6 34.4 3 24 3z"
      />
    </svg>
  );
}

/** Logo vectorial a color de Brave */
export function BraveBrandIcon({ className = 'w-7 h-7', ...rest }: BrandIconProps) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className} {...rest}>
      <defs>
        <linearGradient id="brave-grad" x1="15%" y1="5%" x2="85%" y2="95%">
          <stop offset="0%" stopColor="#FF7629" />
          <stop offset="55%" stopColor="#FB542B" />
          <stop offset="100%" stopColor="#E1251B" />
        </linearGradient>
      </defs>
      <path
        fill="url(#brave-grad)"
        d="M24 3 36.2 7.5 41 13.2 38.6 28.4 31.8 40.3 24 45 16.2 40.3 9.4 28.4 7 13.2 11.8 7.5z"
      />
      <path
        fill="#FFFFFF"
        d="M24 10.5 31.5 14l2.8 6.4-4.2 3.1 1.9 5.5L24 35.5 16 29l1.9-5.5-4.2-3.1L16.5 14z"
      />
      <path
        fill="#FB542B"
        d="M17.2 18.5 22 20.6 20.4 22.8zM30.8 18.5 26 20.6 27.6 22.8zM24 23.2 26.8 27.2 24 29.8 21.2 27.2z"
      />
    </svg>
  );
}

/** Logo vectorial a color de Opera */
export function OperaBrandIcon({ className = 'w-7 h-7', ...rest }: BrandIconProps) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className} {...rest}>
      <defs>
        <linearGradient id="opera-grad-a" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#FF4F5A" />
          <stop offset="60%" stopColor="#FF1B2D" />
          <stop offset="100%" stopColor="#B80012" />
        </linearGradient>
        <linearGradient id="opera-grad-b" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#9C000D" />
          <stop offset="50%" stopColor="#D60015" />
          <stop offset="100%" stopColor="#FF3D49" />
        </linearGradient>
      </defs>
      <path
        fill="url(#opera-grad-a)"
        d="M24 3C12.4 3 3 12.4 3 24s9.4 21 21 21 21-9.4 21-21S35.6 3 24 3zm0 33.4c-5.4 0-9.1-5.4-9.1-12.4S18.6 11.6 24 11.6s9.1 5.4 9.1 12.4-3.7 12.4-9.1 12.4z"
      />
      <path
        fill="url(#opera-grad-b)"
        d="M24 8.2c5.9 0 11.1 3.7 13.7 9.4 1.3 2.8 2 6 1.7 9.4-.6 7.5-5.7 13.5-12.4 15.1 4.1-2.5 6.8-7.4 6.8-13.1 0-7.7-4.5-13.9-9.8-13.9-3.1 0-5.8 2-7.6 5.2 1.8-7.1 5-12.1 7.6-12.1z"
        opacity="0.72"
      />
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
    case 'history':
      return <History className={className} strokeWidth={2} />;
    case 'roadmap':
      return <RocketIcon className={className} />;
  }
}
