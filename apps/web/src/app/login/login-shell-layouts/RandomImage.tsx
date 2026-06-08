'use client';

import { useEffect, useState } from 'react';

interface RandomImageProps {
  urls: string[];
  fallback?: string;
  className?: string;
  style?: React.CSSProperties;
  alt?: string;
}

/**
 * Picks a random image URL on mount (client-side only) to avoid
 * SSR/hydration mismatches from Math.random().
 */
export function RandomImage({ urls, fallback, className, style, alt = '' }: RandomImageProps) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    if (urls.length > 0) {
      setSrc(urls[Math.floor(Math.random() * urls.length)] ?? null);
    }
  }, [urls]);

  const resolved = src ?? (urls.length > 0 ? urls[0] : fallback ?? null);
  if (!resolved) return null;

  return <img src={resolved} alt={alt} className={className} style={style} />;
}
