import { useState } from 'react';

interface SafeImageProps {
  src?: string;
  alt: string;
  fallbackLabel: string;
  className?: string;
}

export function SafeImage({ src, alt, fallbackLabel, className = '' }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  const initials = fallbackLabel
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'HL';

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-stone-200 dark:bg-[#1c212b] text-stone-600 dark:text-stone-300 font-semibold select-none ${className}`}
      >
        <span className="text-xs tracking-wide">{initials}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
