import { useEffect, useState } from 'react';
import { Shirt, Watch, ShoppingBag, Footprints, Sparkles } from 'lucide-react';
import type { ProductCategory } from '../../types';

interface ProductVisualProps {
  image?: string;
  name: string;
  category: ProductCategory | string;
  subType?: string;
  color: string;
  code?: string;
  className?: string;
  compact?: boolean;
}

function resolveColorPalette(colorText: string): { bg: string; accent: string; ink: string } {
  const c = colorText.toLowerCase();
  if (c.includes('وردي') || c.includes('زهري')) {
    return { bg: '#FBF3F6', accent: '#BE185D', ink: '#831843' };
  }
  if (c.includes('عنابي') || c.includes('أحمر')) {
    return { bg: '#FAF2F2', accent: '#9F1239', ink: '#4C0519' };
  }
  if (c.includes('كحلي') || c.includes('أزرق')) {
    return { bg: '#F2F5FA', accent: '#1D4ED8', ink: '#1E3A8A' };
  }
  if (c.includes('بيج') || c.includes('كريمي') || c.includes('بني') || c.includes('ذهبي')) {
    return { bg: '#F8F5F0', accent: '#92400E', ink: '#451A03' };
  }
  if (c.includes('أبيض')) {
    return { bg: '#F5F6F8', accent: '#475569', ink: '#0F172A' };
  }
  if (c.includes('رمادي')) {
    return { bg: '#F3F4F6', accent: '#374151', ink: '#111827' };
  }
  return { bg: '#F4F4F5', accent: '#18181B', ink: '#09090B' };
}

function GarmentSilhouette({
  category,
  subType,
  accent,
  compact,
}: {
  category: string;
  subType?: string;
  accent: string;
  compact?: boolean;
}) {
  const sub = (subType || '').trim();

  if (compact) {
    if (category === 'أحذية') return <Footprints className="w-5 h-5" style={{ color: accent }} />;
    if (category === 'إكسسوارات' && sub.includes('ساعات')) return <Watch className="w-5 h-5" style={{ color: accent }} />;
    if (category === 'إكسسوارات') return <ShoppingBag className="w-5 h-5" style={{ color: accent }} />;
    return <Shirt className="w-5 h-5" style={{ color: accent }} />;
  }

  // Editorial minimalist garment SVG illustrations
  if (sub.includes('فساتين') || sub.includes('عبايات')) {
    return (
      <svg viewBox="0 0 120 140" className="w-24 h-28 drop-shadow-sm" fill="none" aria-hidden="true">
        <path
          d="M44 18 C48 26 72 26 76 18 L86 30 L76 52 L96 120 C76 126 44 126 24 120 L44 52 L34 30 Z"
          fill={accent}
          fillOpacity="0.14"
          stroke={accent}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path d="M44 52 H76" stroke={accent} strokeWidth="1.6" strokeDasharray="3 3" />
        <path d="M52 18 V32 M68 18 V32" stroke={accent} strokeWidth="1.4" opacity="0.5" />
      </svg>
    );
  }

  if (sub.includes('بنطلون')) {
    return (
      <svg viewBox="0 0 120 140" className="w-24 h-28 drop-shadow-sm" fill="none" aria-hidden="true">
        <path
          d="M34 22 H86 L92 122 H66 L60 66 L54 122 H28 Z"
          fill={accent}
          fillOpacity="0.14"
          stroke={accent}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path d="M34 32 H86" stroke={accent} strokeWidth="1.6" />
        <path d="M60 22 V48" stroke={accent} strokeWidth="1.5" opacity="0.6" />
      </svg>
    );
  }

  if (category === 'أحذية') {
    return (
      <svg viewBox="0 0 140 100" className="w-28 h-20 drop-shadow-sm" fill="none" aria-hidden="true">
        <path
          d="M22 66 V36 L44 36 C54 48 68 54 96 56 C112 57 120 64 120 74 H20 C20 70 21 68 22 66 Z"
          fill={accent}
          fillOpacity="0.14"
          stroke={accent}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path d="M20 74 H120" stroke={accent} strokeWidth="3" strokeLinecap="round" />
        <path d="M56 44 L64 52 M66 48 L74 55" stroke={accent} strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }

  if (category === 'إكسسوارات' && sub.includes('ساعات')) {
    return (
      <svg viewBox="0 0 120 140" className="w-24 h-28 drop-shadow-sm" fill="none" aria-hidden="true">
        <rect x="48" y="16" width="24" height="24" rx="4" fill={accent} fillOpacity="0.16" stroke={accent} strokeWidth="2" />
        <rect x="48" y="100" width="24" height="24" rx="4" fill={accent} fillOpacity="0.16" stroke={accent} strokeWidth="2" />
        <circle cx="60" cy="70" r="28" fill="#FFFFFF" stroke={accent} strokeWidth="2.5" />
        <circle cx="60" cy="70" r="22" stroke={accent} strokeWidth="1" strokeDasharray="2 4" opacity="0.5" />
        <path d="M60 70 V56 M60 70 L70 76" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  }

  if (category === 'إكسسوارات') {
    return (
      <svg viewBox="0 0 120 130" className="w-24 h-26 drop-shadow-sm" fill="none" aria-hidden="true">
        <path d="M44 42 C44 24 76 24 76 42" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
        <path
          d="M28 42 H92 L98 112 C98 116 94 118 90 118 H30 C26 118 22 116 22 112 Z"
          fill={accent}
          fillOpacity="0.14"
          stroke={accent}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <rect x="52" y="64" width="16" height="10" rx="2" stroke={accent} strokeWidth="1.8" />
      </svg>
    );
  }

  // Shirts, sweaters, blazers, kids sets
  return (
    <svg viewBox="0 0 120 130" className="w-24 h-26 drop-shadow-sm" fill="none" aria-hidden="true">
      <path
        d="M42 22 C48 30 72 30 78 22 L102 36 L92 60 L82 54 V112 H38 V54 L28 60 L18 36 Z"
        fill={accent}
        fillOpacity="0.14"
        stroke={accent}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M60 30 V112" stroke={accent} strokeWidth="1.4" strokeDasharray="3 4" opacity="0.55" />
    </svg>
  );
}

export function ProductVisual({
  image,
  name,
  category,
  subType,
  color,
  code,
  className = '',
  compact = false,
}: ProductVisualProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [image]);

  const hasValidImage = Boolean(image && image.trim().length > 0 && !imgError);
  const palette = resolveColorPalette(color);

  if (hasValidImage) {
    return (
      <img
        src={image}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  if (compact) {
    return (
      <div
        className={`w-full h-full flex items-center justify-center relative overflow-hidden ${className}`}
        style={{ backgroundColor: palette.bg }}
        aria-label={name}
      >
        <GarmentSilhouette category={category} subType={subType} accent={palette.accent} compact />
      </div>
    );
  }

  return (
    <div
      className={`w-full h-full flex flex-col items-center justify-center relative overflow-hidden select-none p-4 ${className}`}
      style={{ backgroundColor: palette.bg }}
      aria-label={name}
    >
      <div
        className="absolute inset-0 opacity-30 pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(circle at 80% 20%, ${palette.accent}22 0%, transparent 55%)`,
        }}
      />
      <GarmentSilhouette category={category} subType={subType} accent={palette.accent} />
      <div className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide opacity-75" style={{ color: palette.ink }}>
        {code && <span className="font-mono">{code}</span>}
        {code && <span aria-hidden="true">·</span>}
        <span>{color}</span>
      </div>
      <Sparkles className="hidden" />
    </div>
  );
}
