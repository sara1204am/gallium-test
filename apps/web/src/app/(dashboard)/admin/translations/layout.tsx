import { DM_Sans, JetBrains_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import { TranslationsToastProvider } from './_components/TranslationsToastProvider';
import './translations.css';

/**
 * Translation Manager shell. Wraps every child route in `.tm-root`, attaches
 * DM Sans + JetBrains Mono via `next/font/google` (no runtime CDN per
 * ORCHESTRATION.md §3.1), and mounts the module-level Toast.
 */
const dmSans = DM_Sans({
  subsets: ['latin'],
  display: 'swap',
  weight: ['400', '500', '600', '700'],
  variable: '--tm-dm-sans',
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  weight: ['400', '500'],
  variable: '--tm-jetbrains-mono',
});

export default async function TranslationManagerLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div
      className={`tm-root ${dmSans.variable} ${jetBrainsMono.variable}`}
      style={{ display: 'flex', flexDirection: 'column', height: '100%' }}
    >
      <TranslationsToastProvider>
        {children}
      </TranslationsToastProvider>
    </div>
  );
}
