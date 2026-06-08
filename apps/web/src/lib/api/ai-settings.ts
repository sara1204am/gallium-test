import type { FeaturesEnabled } from '@/components/ai/assistant/types';
import { call, getCsrfToken } from './client';

export interface UserAiSettingsDto {
  baseUrl: string;
  model: string;
  embeddingModel: string;
  featuresEnabled: FeaturesEnabled;
  feedbackOptIn: boolean;
  memoryOptIn: boolean;
  historyOptIn: boolean;
  /** A BYO key is stored (the key itself is write-only and never returned). */
  hasApiKey: boolean;
}

export interface UserAiSettingsPutBody {
  /** Non-empty = set a new key; omit/empty = keep the stored key. */
  apiKey?: string;
  clearApiKey?: boolean;
  baseUrl?: string;
  model?: string;
  embeddingModel?: string;
  featuresEnabled: FeaturesEnabled;
  feedbackOptIn: boolean;
  memoryOptIn: boolean;
  historyOptIn: boolean;
}

export function getAiSettings(): Promise<UserAiSettingsDto> {
  return call<UserAiSettingsDto>('/api/ai/settings');
}

export function putAiSettings(body: UserAiSettingsPutBody): Promise<UserAiSettingsDto> {
  return call<UserAiSettingsDto>('/api/ai/settings', {
    method: 'PUT',
    headers: { 'x-csrf-token': getCsrfToken() ?? '' },
    body: JSON.stringify(body),
  });
}
