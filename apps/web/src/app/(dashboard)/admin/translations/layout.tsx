import { DM_Sans, JetBrains_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import { prisma } from '@/server/prisma';
import { TranslationsToastProvider } from './_components/TranslationsToastProvider';
import { OnboardingGate } from './_components/onboarding/OnboardingGate';
import { SpotlightProvider } from './_components/onboarding/SpotlightContext';
import { VisitCounter } from './_components/onboarding/VisitCounter';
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
  // RSC fetch — the gate only renders if bootstrap is complete; we still
  // mount the SpotlightProvider unconditionally so child components can
  // freely call `useSpotlight()` whether tips are queued or not.
  const settings = await prisma.translation_module_settings.findUnique({
    where: { id: 'singleton' },
    select: { bootstrapCompleted: true },
  });
  const bootstrapCompleted = Boolean(settings?.bootstrapCompleted);

  return (
    <div
      className={`tm-root ${dmSans.variable} ${jetBrainsMono.variable}`}
      style={{ display: 'flex', flexDirection: 'column', height: '100%' }}
    >
      <TranslationsToastProvider>
        <SpotlightProvider>
          {children}
          <OnboardingGate bootstrapCompleted={bootstrapCompleted} />
          <VisitCounter />
        </SpotlightProvider>
      </TranslationsToastProvider>
    </div>
  );
}
