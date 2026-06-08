'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAssistantStore } from '@/components/ai/assistant/store';

/**
 * `/ai` is the consolidated deep-link to the Global AI Assistant. The standalone
 * page + sidebar/topbar entries were replaced by the floating widget; visiting
 * this route opens the assistant in expanded mode over the dashboard.
 */
export default function AiDeepLinkPage() {
  const router = useRouter();
  const openPanel = useAssistantStore((s) => s.openPanel);

  useEffect(() => {
    openPanel({ expanded: true });
    router.replace('/');
  }, [openPanel, router]);

  return null;
}
