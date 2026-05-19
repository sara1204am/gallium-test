'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { redirectOnUnauthorized } from '@/lib/api/client';
import type { CapabilityMap, CapabilityState } from '@/server/ai/capabilities';

const AICapabilityContext = createContext<CapabilityMap>({});

export function AICapabilityProvider({ children }: { children: React.ReactNode }) {
  const [capabilities, setCapabilities] = useState<CapabilityMap>({});

  useEffect(() => {
    fetch('/api/ai/capabilities')
      .then((r) => {
        if (r.status === 401) { redirectOnUnauthorized(); return null; }
        return r.ok ? (r.json() as Promise<{ capabilities: CapabilityMap }>) : null;
      })
      .then((data) => {
        if (data?.capabilities) setCapabilities(data.capabilities);
      })
      .catch(() => {});
  }, []);

  return <AICapabilityContext.Provider value={capabilities}>{children}</AICapabilityContext.Provider>;
}

const FALLBACK: CapabilityState = { enabled: false, visibility: 'hidden' };

export function useAICapabilityContext(key: string): CapabilityState {
  const map = useContext(AICapabilityContext);
  return map[key] ?? FALLBACK;
}
