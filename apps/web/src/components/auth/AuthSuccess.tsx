'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

interface AuthSuccessProps {
  title: string;
  body: ReactNode;
  ctas?: ReactNode;
  /** When set, counts down from this many seconds then calls onRedirect. */
  autoRedirect?: number;
  onRedirect?: () => void;
  /** Localized "Redirecting in {seconds}s…" renderer. */
  redirectingText?: (secondsLeft: number) => string;
}

/** Success interstitial — drawn check ring, title/body, CTA column, optional auto-redirect. */
export function AuthSuccess({ title, body, ctas, autoRedirect, onRedirect, redirectingText }: AuthSuccessProps) {
  const [left, setLeft] = useState(autoRedirect ?? 0);

  // Keep the latest onRedirect in a ref so the countdown effect can depend only
  // on [left, autoRedirect] without restarting when the callback identity changes.
  const onRedirectRef = useRef(onRedirect);
  useEffect(() => {
    onRedirectRef.current = onRedirect;
  }, [onRedirect]);

  useEffect(() => {
    if (!autoRedirect) return;
    if (left <= 0) {
      onRedirectRef.current?.();
      return;
    }
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left, autoRedirect]);

  return (
    <div className="success-wrap">
      <div className="success-check ring">
        <svg
          width="38"
          height="38"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12.5l4.5 4.5L19 7" style={{ strokeDasharray: 30 }} />
        </svg>
      </div>
      <h1 className="auth-title">{title}</h1>
      <p className="auth-subtitle">{body}</p>
      {ctas && <div className="success-cta-col">{ctas}</div>}
      {autoRedirect ? (
        <div className="auto-redirect">
          <span className="rdot" /> {redirectingText ? redirectingText(left) : `Redirecting in ${left}s…`}
        </div>
      ) : null}
    </div>
  );
}
