'use client';
// useNotifications — TanStack Query hook for portal notifications.
// Polls the unread-count endpoint every 60s for the bell badge,
// and provides helpers to mark notifications as read.
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { portalApi } from '@/lib/api/portal-client';
import type { NotificationDto } from '@/server/services/portal-notifications.service';

interface NotificationsResponse {
  notifications: NotificationDto[];
  page: number;
  limit: number;
}

interface UnreadCountResponse {
  count: number;
}

export interface UseNotificationsOptions {
  page?: number;
  unreadOnly?: boolean;
  enabled?: boolean;
}

const UNREAD_COUNT_KEY = ['portal', 'notifications', 'unread-count'] as const;

export function useNotifications(options: UseNotificationsOptions = {}) {
  const { page = 1, unreadOnly = false, enabled = true } = options;
  const queryClient = useQueryClient();

  const listQuery = useQuery<NotificationsResponse>({
    queryKey: ['portal', 'notifications', { page, unreadOnly }],
    queryFn: () =>
      portalApi.get<NotificationsResponse>('/api/portal/notifications', {
        query: { page, unread: unreadOnly ? 1 : undefined },
      }),
    staleTime: 30 * 1000, // 30s
    enabled,
  });

  const unreadCountQuery = useQuery<UnreadCountResponse>({
    queryKey: UNREAD_COUNT_KEY,
    queryFn: () => portalApi.get<UnreadCountResponse>('/api/portal/notifications/unread-count'),
    staleTime: 30 * 1000,
    refetchInterval: 60 * 1000, // Poll every 60s
  });

  const markReadMutation = useMutation({
    mutationFn: (notificationId: string) =>
      portalApi.patch(`/api/portal/notifications/${notificationId}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['portal', 'notifications'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => portalApi.post('/api/portal/notifications/read-all'),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['portal', 'notifications'] });
    },
  });

  return {
    notifications: listQuery.data?.notifications ?? [],
    isLoading: listQuery.isLoading,
    unreadCount: unreadCountQuery.data?.count ?? 0,
    isCountLoading: unreadCountQuery.isLoading,
    markRead: (id: string) => markReadMutation.mutate(id),
    markAllRead: () => markAllReadMutation.mutate(),
    isMarkingRead: markReadMutation.isPending,
    isMarkingAllRead: markAllReadMutation.isPending,
  };
}
