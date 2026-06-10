'use client';
// usePortalUser — fetches /api/portal/me via TanStack Query.
// Returns the current beneficiary profile, cached for 5 minutes.
import { useQuery } from '@tanstack/react-query';
import { portalApi } from '@/lib/api/portal-client';

export interface PortalUser {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  birthDate: string | null;
  status: string | null;
  phone: string | null;
  preferredLanguage: string | null;
  timezone: string | null;
  occupation: string | null;
  onboardingCompletedAt: string | null;
  emailVerified: boolean;
}

interface MeResponse {
  me: PortalUser;
  otpVerified: boolean;
}

export function usePortalUser() {
  const { data, isLoading, error } = useQuery<MeResponse>({
    queryKey: ['portal', 'me'],
    queryFn: () => portalApi.get<MeResponse>('/api/portal/me'),
    staleTime: 5 * 60 * 1000, // 5 minutes
    retry: 1,
  });

  return {
    user: data?.me ?? null,
    otpVerified: data?.otpVerified ?? false,
    isLoading,
    error,
  };
}
