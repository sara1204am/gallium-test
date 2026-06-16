'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { type LibraryItem, getDownloadUrl, getLibraryProgress, saveLibraryProgress } from '@/lib/api/library';

const TYPE_ICONS: Record<string, string> = {
  document: 'pi-file',
  link: 'pi-link',
  video: 'pi-video',
  image: 'pi-image',
  audio: 'pi-volume-up',
  embed: 'pi-box',
};

export function LibraryAssetPreview({ item }: { item: LibraryItem }) {
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const isFile = ['document', 'image', 'audio', 'video'].includes(item.type);
  const canPreview = isFile && item.status === 'published' && item.scanStatus !== 'INFECTED';
  const isMediaType = ['video', 'audio'].includes(item.type);

  const { data: progress } = useQuery({
    queryKey: ['library', item.id, 'progress'],
    queryFn: () => getLibraryProgress(item.id),
    enabled: isMediaType && canPreview,
    staleTime: Infinity,
  });

  useEffect(() => {
    if (!canPreview) return;
    if (!['image', 'video', 'audio'].includes(item.type)) return;
    setLoading(true);
    getDownloadUrl(item.id)
      .then((res) => { setMediaUrl(res.url); setLoading(false); })
      .catch(() => { setError(true); setLoading(false); });
  }, [item.id, item.type, canPreview]);

  // Restore playback position once both URL and progress are ready
  useEffect(() => {
    if (!mediaUrl || !progress) return;
    const timestamp = progress.lastPosition?.timestamp;
    if (!timestamp) return;
    const seconds = timestamp / 1000;
    if (videoRef.current) videoRef.current.currentTime = seconds;
    if (audioRef.current) audioRef.current.currentTime = seconds;
  }, [mediaUrl, progress]);

  const saveProgress = useCallback(async (el: HTMLVideoElement | HTMLAudioElement) => {
    if (!el.duration) return;
    const pct = Math.min(100, Math.round((el.currentTime / el.duration) * 100));
    try {
      await saveLibraryProgress(item.id, {
        progressPct: pct,
        lastPosition: { timestamp: Math.round(el.currentTime * 1000) },
      });
    } catch {
      // Non-blocking — progress save failures are silent
    }
  }, [item.id]);

  if (item.type === 'image' && canPreview) {
    if (!mediaUrl) {
      return (
        <div className="w-full h-64 bg-[var(--lib-surface-2)] rounded-[var(--lib-radius-xl)] flex items-center justify-center">
          {loading
            ? <p className="text-sm text-[var(--lib-fg-muted)] animate-pulse">Loading preview...</p>
            : error ? <p className="text-sm text-red-500">Failed to load preview</p> : null}
        </div>
      );
    }
    return (
      <div className="w-full h-64 sm:h-80 md:h-96 bg-[var(--lib-surface-2)] rounded-[var(--lib-radius-xl)] overflow-hidden shadow-inner flex items-center justify-center group relative">
        <img src={mediaUrl} alt={item.name} className="w-full h-full object-contain transition-transform duration-500 group-hover:scale-105" />
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors pointer-events-none" />
      </div>
    );
  }

  if (item.type === 'video' && canPreview) {
    if (!mediaUrl) {
      return (
        <div className="w-full h-56 bg-black rounded-[var(--lib-radius-xl)] flex items-center justify-center">
          {loading ? <p className="text-sm text-gray-400 animate-pulse">Loading video...</p> : null}
        </div>
      );
    }
    return (
      <div className="w-full bg-black rounded-[var(--lib-radius-xl)] overflow-hidden shadow-inner">
        <video
          ref={videoRef}
          src={mediaUrl}
          controls
          className="w-full max-h-96"
          playsInline
          preload="metadata"
          onPause={(e) => saveProgress(e.currentTarget)}
          onSeeked={(e) => saveProgress(e.currentTarget)}
          onEnded={(e) => saveProgress(e.currentTarget)}
        >
          <track kind="captions" />
        </video>
      </div>
    );
  }

  if (item.type === 'audio' && canPreview) {
    if (!mediaUrl) {
      return (
        <div className="w-full p-8 bg-[var(--lib-accent-surf)] rounded-[var(--lib-radius-xl)] flex items-center justify-center">
          {loading ? <p className="text-sm text-[var(--lib-fg-muted)] animate-pulse">Loading audio...</p> : null}
        </div>
      );
    }
    return (
      <div className="w-full p-8 bg-[var(--lib-accent-surf)] rounded-[var(--lib-radius-xl)] overflow-hidden shadow-inner flex flex-col items-center justify-center gap-6">
        <div className="w-24 h-24 rounded-full bg-[var(--lib-surface)] shadow-[var(--lib-shadow)] flex items-center justify-center text-[var(--lib-accent)]">
          <i className="pi pi-music text-4xl" />
        </div>
        <audio
          ref={audioRef}
          src={mediaUrl}
          controls
          className="w-full max-w-md"
          preload="metadata"
          onPause={(e) => saveProgress(e.currentTarget)}
          onSeeked={(e) => saveProgress(e.currentTarget)}
          onEnded={(e) => saveProgress(e.currentTarget)}
        >
          <track kind="captions" />
        </audio>
      </div>
    );
  }

  // Placeholder for documents, links, embed, or unplayable files
  return (
    <div className="w-full py-16 bg-[var(--lib-surface-2)] rounded-[var(--lib-radius-xl)] border border-[var(--lib-border)] flex flex-col items-center justify-center text-center shadow-inner">
      <div className="w-20 h-20 bg-[var(--lib-surface)] rounded-[var(--lib-radius-2xl)] shadow-[var(--lib-shadow)] flex items-center justify-center mb-4">
        <i className={`pi ${TYPE_ICONS[item.type] ?? 'pi-file'} text-4xl text-[var(--lib-fg-subtle)]`} />
      </div>
      <h3 className="text-lg font-medium text-[var(--lib-fg)] mb-1">{item.name}</h3>
      <p className="text-sm text-[var(--lib-fg-muted)]">
        {item.type.toUpperCase()}
        {isFile && (item.fileSize ? ` • ${(item.fileSize / 1024 / 1024).toFixed(2)} MB` : ' • Unknown size')}
      </p>
      {!canPreview && isFile && (
        <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 bg-yellow-50 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-500 text-xs font-medium rounded-full">
          <i className="pi pi-info-circle" />
          Preview unavailable ({item.status === 'draft' ? 'Draft' : item.scanStatus === 'INFECTED' ? 'Infected' : 'Unpublished'})
        </div>
      )}
    </div>
  );
}
