'use client';

import { useState, useEffect, useCallback } from 'react';
import { getOfflineDb } from '@/lib/db/offline-db';
import { getDownloadUrl } from '@/lib/api/library';
import type { LibraryItem } from '@/lib/api/library';

const QUOTA_WARN_BYTES = 50 * 1024 * 1024;

export function isOpfsSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'storage' in navigator &&
    typeof (navigator.storage as { getDirectory?: unknown }).getDirectory === 'function'
  );
}

async function opfsWrite(opfsPath: string, blob: Blob): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const parts = opfsPath.split('/');
  let dir: FileSystemDirectoryHandle = root;
  for (let i = 0; i < parts.length - 1; i++) {
    dir = await dir.getDirectoryHandle(parts[i]!, { create: true });
  }
  const fileHandle = await dir.getFileHandle(parts.at(-1)!, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
}

async function opfsDelete(opfsPath: string): Promise<void> {
  try {
    const root = await navigator.storage.getDirectory();
    const parts = opfsPath.split('/');
    let dir: FileSystemDirectoryHandle = root;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i]!);
    }
    await dir.removeEntry(parts.at(-1)!);
  } catch {
    // file already gone — ignore
  }
}

export async function opfsReadAsObjectUrl(opfsPath: string): Promise<string> {
  const root = await navigator.storage.getDirectory();
  const parts = opfsPath.split('/');
  let dir: FileSystemDirectoryHandle = root;
  for (let i = 0; i < parts.length - 1; i++) {
    dir = await dir.getDirectoryHandle(parts[i]!);
  }
  const fileHandle = await dir.getFileHandle(parts.at(-1)!);
  const file = await fileHandle.getFile();
  return URL.createObjectURL(file);
}

export function useLibraryOffline(item: LibraryItem) {
  const [isPinned, setIsPinned] = useState(false);
  const [isPinning, setIsPinning] = useState(false);
  const [isUnpinning, setIsUnpinning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quotaWarning, setQuotaWarning] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const supported = isOpfsSupported();

  useEffect(() => {
    if (!supported) return;
    getOfflineDb()
      .libraryOffline.get(item.id)
      .then((rec) => setIsPinned(!!rec));
  }, [item.id, supported]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const pin = useCallback(
    async (skipQuotaCheck = false) => {
      if (!supported || isPinning) return;
      setError(null);
      if (!skipQuotaCheck) {
        const est = await navigator.storage.estimate();
        const free = (est.quota ?? 0) - (est.usage ?? 0);
        if (free < QUOTA_WARN_BYTES) {
          setQuotaWarning(true);
          return;
        }
      }
      setQuotaWarning(false);
      setIsPinning(true);
      try {
        const { url } = await getDownloadUrl(item.id);
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Download failed: ${res.status}`);
        const blob = await res.blob();
        const opfsPath = `library/${item.id}/${item.fileName ?? item.id}`;
        await opfsWrite(opfsPath, blob);
        await getOfflineDb().libraryOffline.put({
          id: item.id,
          name: item.name,
          type: item.type,
          fileMime: item.fileMime,
          opfsPath,
          pinnedAt: Date.now(),
          fileSize: blob.size,
        });
        setIsPinned(true);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setIsPinning(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [supported, isPinning, item.id, item.name, item.type, item.fileMime, item.fileName],
  );

  const unpin = useCallback(async () => {
    if (!supported || isUnpinning) return;
    setError(null);
    setIsUnpinning(true);
    try {
      const rec = await getOfflineDb().libraryOffline.get(item.id);
      if (rec) {
        await opfsDelete(rec.opfsPath);
        await getOfflineDb().libraryOffline.delete(item.id);
      }
      setIsPinned(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setIsUnpinning(false);
    }
  }, [supported, isUnpinning, item.id]);

  return {
    supported,
    isPinned,
    isPinning,
    isUnpinning,
    error,
    quotaWarning,
    isOnline,
    pin,
    unpin,
    dismissQuotaWarning: () => setQuotaWarning(false),
    confirmPin: () => pin(true),
  };
}
