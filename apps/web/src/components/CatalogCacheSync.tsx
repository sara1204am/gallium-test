'use client';

// Headless listener that keeps the persisted catalog cache fresh.
//
// Two signals invalidate the catalog queries (so any mounted screen refetches
// near-instantly and the persisted blob is refreshed):
//  1. Live: the worker `hub.emit(..., 'catalog:changed', …)` broadcast on every
//     catalog mutation/import — reaches everyone currently connected.
//  2. Reconnect: a broadcast is fire-and-forget, so a client that was offline
//     misses it. On every reconnect we re-invalidate to pull any change made
//     while the socket was down.
//
// Renders nothing. Mounted once, high in the tree (see Providers).
import { useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { isCatalogQueryKey } from '@/lib/api/catalog-keys';
import { useWebSocket, type WsStatus } from '@/hooks/useWebSocket';

export function CatalogCacheSync() {
  const queryClient = useQueryClient();
  const wasDisconnectedRef = useRef(false);

  const invalidateCatalogs = useCallback(() => {
    void queryClient.invalidateQueries({
      predicate: (query) => isCatalogQueryKey(query.queryKey),
    });
  }, [queryClient]);

  const onMessage = useCallback(
    (event: string) => {
      if (event === 'catalog:changed') invalidateCatalogs();
    },
    [invalidateCatalogs],
  );

  const onStatusChange = useCallback(
    (status: WsStatus) => {
      if (status === 'disconnected') {
        wasDisconnectedRef.current = true;
      } else if (status === 'connected' && wasDisconnectedRef.current) {
        wasDisconnectedRef.current = false;
        invalidateCatalogs(); // may have missed a broadcast while offline
      }
    },
    [invalidateCatalogs],
  );

  useWebSocket({ onMessage, onStatusChange });

  return null;
}
