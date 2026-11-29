export const BRAND_LOGO_SRC = '/assets/aistudio/Glossy_Pink-Orange_Fashion_M_Icon_b2dfad2e.png';

interface BrandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  alt?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  xs: 'w-6 h-6 rounded-[7px]',
  sm: 'w-8 h-8 rounded-[9px]',
  md: 'w-9 h-9 rounded-[10px]',
  lg: 'w-12 h-12 rounded-[14px]',
};

export function BrandLogo({ size = 'md', alt = 'شعار مودانا', className = '' }: BrandLogoProps) {
  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden shrink-0 select-none shadow-xs ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src={BRAND_LOGO_SRC}
        alt={alt}
        className="w-full h-full object-cover scale-[1.30]"
        draggable={false}
      />
    </span>
  );
}
