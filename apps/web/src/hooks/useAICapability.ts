'use client';

import type { CapabilityState } from '@/server/ai/capabilities';
import { useAICapabilityContext } from '@/context/AICapabilityContext';

export function useAICapability(key: string): CapabilityState {
  return useAICapabilityContext(key);
}
