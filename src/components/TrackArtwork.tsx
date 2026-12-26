import { Disc3, Music } from 'lucide-react';
import { useEffect, useState } from 'react';

interface TrackArtworkProps {
  src?: string;
  alt: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'fill';
  rounded?: string;
  className?: string;
  variant?: 'music' | 'album';
}

const SIZE_CLASSES: Record<NonNullable<TrackArtworkProps['size']>, string> = {
  xs: 'w-9 h-9',
  sm: 'w-11 h-11',
  md: 'w-16 h-16',
  lg: 'w-28 h-28',
  xl: 'w-52 h-52 sm:w-56 sm:h-56',
  fill: 'w-full h-full aspect-square',
};

export function TrackArtwork({
  src,
  alt,
  size = 'sm',
  rounded = 'rounded-xl',
  className = '',
  variant = 'music',
}: TrackArtworkProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const showImage = Boolean(src) && !failed;
  const Icon = variant === 'album' ? Disc3 : Music;
  const iconSize = size === 'xl' || size === 'fill' ? 48 : size === 'lg' ? 28 : size === 'md' ? 22 : 16;

  return (
    <div
      style={showImage ? undefined : { background: 'var(--accent-soft)' }}
      className={`relative overflow-hidden shrink-0 ${SIZE_CLASSES[size]} ${rounded} ${className} ${
        showImage ? 'bg-neutral-950' : 'border border-[var(--border-subtle)]'
      }`}
    >
      {showImage ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover opacity-100"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-accent opacity-70">
          <Icon size={iconSize} strokeWidth={1.6} aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
