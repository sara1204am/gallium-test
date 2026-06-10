'use client';
// usePortalProfile — fetches the full beneficiary profile (includes address,
// marital status, education) and emergency contacts from /api/portal/me.
// Extends the base PortalUser with additional fields returned by the me endpoint.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { portalApi } from '@/lib/api/portal-client';

export interface EmergencyContact {
  id: string;
  name: string;
  relation: string;
  phone: string;
  email: string | null;
  sortOrder: number;
}

export interface PortalProfile {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  birthDate: string | null;
  phone: string | null;
  occupation: string | null;
  maritalStatusCt: string | null;
  educationLevelCt: string | null;
  addressStreet: string | null;
  addressCity: string | null;
  addressState: string | null;
  addressPostalCode: string | null;
  addressCountryCt: string | null;
  preferredLanguage: string | null;
  timezone: string | null;
}

interface ProfileResponse {
  me: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    birthDate: string | null;
    phone: string | null;
    occupation: string | null;
    maritalStatusCt: string | null;
    educationLevelCt: string | null;
    addressStreet: string | null;
    addressCity: string | null;
    addressState: string | null;
    addressPostalCode: string | null;
    addressCountryCt: string | null;
    preferredLanguage: string | null;
    timezone: string | null;
  };
  otpVerified: boolean;
}

export function usePortalProfile() {
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery<ProfileResponse>({
    queryKey: ['portal', 'me'],
    queryFn: () => portalApi.get<ProfileResponse>('/api/portal/me'),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['portal', 'me'] });
  }

  // Emergency contacts are fetched separately (scoped to profile page).
  const contactsQuery = useQuery<{ contacts: EmergencyContact[] }>({
    queryKey: ['portal', 'emergency-contacts'],
    // TODO Phase 7: replace with real endpoint GET /api/portal/profile/emergency-contacts
    queryFn: async () => ({ contacts: [] }),
    staleTime: 5 * 60 * 1000,
  });

  return {
    profile: data?.me ?? null,
    isLoading,
    error,
    invalidate,
    contacts: contactsQuery.data?.contacts ?? [],
    contactsLoading: contactsQuery.isLoading,
  };
}
