import { CSSProperties, useEffect, useState } from 'react';
import { Scissors } from 'lucide-react';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  style?: CSSProperties;
  fallbackTitle?: string;
}

export function SafeImage({
  src,
  alt,
  className = '',
  style,
  fallbackTitle,
}: SafeImageProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (hasError || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F4EFF9] via-[#EAE1F4] to-[#F7E8F0] text-[#6D4C94] p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Scissors className="w-7 h-7 mb-2 opacity-75" strokeWidth={1.5} />
        {fallbackTitle && (
          <span className="text-xs font-medium text-[#573A7A] line-clamp-2 max-w-[160px]">
            {fallbackTitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
      style={style}
      draggable={false}
    />
  );
}
