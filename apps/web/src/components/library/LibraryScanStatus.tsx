'use client';

import { type LibraryItem } from '@/lib/api/library';

export function LibraryScanStatus({ item, variant = 'badge' }: { item: LibraryItem, variant?: 'badge' | 'banner' }) {
  if (item.type === 'link' || item.type === 'embed') {
    return null; // Not applicable for non-files
  }

  const status = item.scanStatus || 'PENDING';

  if (variant === 'banner') {
    if (status !== 'INFECTED') return null;
    return (
      <div className="w-full bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-lg p-4 flex items-start gap-3 mt-4">
        <i className="pi pi-exclamation-triangle text-red-600 dark:text-red-500 text-xl mt-0.5" />
        <div>
          <h4 className="text-sm font-semibold text-red-900 dark:text-red-400">Malware Detected</h4>
          <p className="text-sm text-red-700 dark:text-red-300 mt-1">
            This file has been flagged by our security scanners as potentially malicious. Downloads and previews have been disabled to protect your device.
          </p>
        </div>
      </div>
    );
  }

  // Badge variant
  if (status === 'PENDING') {
    return (
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-400 text-xs font-semibold shadow-sm transition-all relative overflow-hidden">
        <div className="absolute inset-0 w-full h-full animate-[shimmer_2s_infinite] bg-gradient-to-r from-transparent via-white/40 dark:via-white/10 to-transparent -translate-x-full"></div>
        <i className="pi pi-spinner pi-spin" />
        <span>Scanning</span>
      </div>
    );
  }

  if (status === 'CLEAN') {
    return (
      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 text-xs font-semibold shadow-sm">
        <i className="pi pi-check-circle" />
        <span>Clean</span>
      </div>
    );
  }

  if (status === 'INFECTED') {
    return (
      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-xs font-semibold shadow-sm animate-pulse">
        <i className="pi pi-shield" />
        <span>Infected</span>
      </div>
    );
  }

  return null;
}
