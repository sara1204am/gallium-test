'use client';

import { useState, useRef, useEffect } from 'react';

interface LibraryCollapsibleProps {
  title: string;
  icon?: string;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

export function LibraryCollapsible({ title, icon, badge, defaultOpen = false, children }: LibraryCollapsibleProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const contentRef = useRef<HTMLDivElement>(null);
  const [contentHeight, setContentHeight] = useState<number | undefined>(defaultOpen ? undefined : 0);

  useEffect(() => {
    if (isOpen) {
      setContentHeight(contentRef.current?.scrollHeight);
      const timer = setTimeout(() => setContentHeight(undefined), 300); // Remove height limit after transition
      return () => clearTimeout(timer);
    } else {
      setContentHeight(contentRef.current?.scrollHeight);
      // Small delay to allow the browser to register the explicit height before transitioning to 0
      requestAnimationFrame(() => {
        setContentHeight(0);
      });
    }
  }, [isOpen]);

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden shadow-sm transition-all duration-200 group">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-5 py-4 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      >
        <div className="flex items-center gap-3">
          {icon && <i className={`pi ${icon} text-xl text-gray-400 dark:text-gray-500 group-hover:text-indigo-500 transition-colors`} />}
          <span className="font-semibold text-gray-900 dark:text-gray-100">{title}</span>
          {badge && <div className="ml-2">{badge}</div>}
        </div>
        <div className="flex items-center justify-center w-8 h-8 rounded-full bg-gray-50 dark:bg-gray-800 group-hover:bg-gray-200 dark:group-hover:bg-gray-700 transition-colors">
          <i
            className={`pi pi-chevron-down text-sm text-gray-500 transition-transform duration-300 ${
              isOpen ? '-rotate-180' : ''
            }`}
          />
        </div>
      </button>
      <div
        className="transition-all duration-300 ease-in-out overflow-hidden"
        style={{ height: contentHeight === undefined ? 'auto' : `${contentHeight}px` }}
      >
        <div ref={contentRef} className="px-5 pb-5 pt-1 border-t border-gray-100 dark:border-gray-800">
          {children}
        </div>
      </div>
    </div>
  );
}
