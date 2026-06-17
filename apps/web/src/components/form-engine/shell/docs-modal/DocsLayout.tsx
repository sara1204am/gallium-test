'use client';

// Form Engine — DocsModal layout: left TOC + right scrollable content.
//
// Renders the table of contents (collapsing to a chip strip on mobile via CSS)
// and the scrollable article pane. Wires up scrollspy (IntersectionObserver),
// smooth-scroll on TOC click, and top/bottom scroll-shadow signals.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from 'primereact/button';
import { ArticleSection } from './ArticleSection';
import { ArticleFooter, ArticleHeader, getSections } from './docs-content';
import type { ArticleTranslate, DocsTopic, TocEntry } from './types';

interface DocsLayoutProps {
  topic: DocsTopic;
  t: ArticleTranslate;
  tocLabel: string;
}

export function DocsLayout({ topic, t, tocLabel }: DocsLayoutProps) {
  const sections = useMemo(() => getSections(topic, t), [topic, t]);
  const tocEntries: TocEntry[] = useMemo(
    () => sections.map((s) => ({ id: s.id, label: s.title, icon: s.icon })),
    [sections],
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<string>(tocEntries[0]?.id ?? '');

  // Scrollspy via IntersectionObserver on the scrollable right pane.
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const targets = Array.from(
      root.querySelectorAll<HTMLElement>('[data-fe-docs-section]'),
    );
    if (targets.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        // Pick the entry with the largest intersection ratio.
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        const top = visible[0];
        if (top) {
          const id = (top.target as HTMLElement).dataset.feDocsSection;
          if (id) setActiveId(id);
        }
      },
      {
        root,
        // A band near the top of the scroll area triggers "active".
        rootMargin: '-10% 0px -70% 0px',
        threshold: [0, 0.25, 0.5, 0.75, 1],
      },
    );
    for (const node of targets) observer.observe(node);
    return () => observer.disconnect();
  }, [topic, tocEntries.length]);

  const handleTocClick = useCallback((id: string) => {
    const root = scrollRef.current;
    if (!root) return;
    const target = root.querySelector<HTMLElement>(
      `[data-fe-docs-section="${id}"]`,
    );
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveId(id);
    }
  }, []);

  // Scroll-shadow signals (top/bottom).
  const [scrollState, setScrollState] = useState<{
    top: boolean;
    bottom: boolean;
  }>({ top: false, bottom: false });
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      const top = el.scrollTop > 4;
      const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 4;
      setScrollState((prev) =>
        prev.top === top && prev.bottom === bottom ? prev : { top, bottom },
      );
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', update);
      ro?.disconnect();
    };
  }, [topic]);

  return (
    <div className="fe-docs-modal-layout">
      <aside className="fe-docs-modal-toc" aria-label={tocLabel}>
        <div className="fe-docs-modal-toc-label">{tocLabel}</div>
        <nav className="fe-docs-modal-toc-list">
          {tocEntries.map((entry) => {
            const isActive = entry.id === activeId;
            return (
              <Button
                key={entry.id}
                type="button"
                text
                aria-current={isActive ? 'true' : undefined}
                className={`fe-docs-modal-toc-item${isActive ? ' is-active' : ''}`}
                onClick={() => handleTocClick(entry.id)}
              >
                <span className="fe-docs-modal-toc-dot" aria-hidden>
                  <i className={entry.icon} />
                </span>
                <span className="fe-docs-modal-toc-label-text">
                  {entry.label}
                </span>
              </Button>
            );
          })}
        </nav>
      </aside>

      <div
        className={`fe-docs-modal-scroll${scrollState.top ? ' has-top-shadow' : ''}${scrollState.bottom ? ' has-bottom-shadow' : ''}`}
        ref={scrollRef}
      >
        <div className="fe-docs-modal-article">
          <ArticleHeader topic={topic} t={t} />
          {sections.map((section) => (
            <ArticleSection
              key={section.id}
              id={section.id}
              icon={section.icon}
              title={section.title}
              step={section.step}
            >
              {section.content}
            </ArticleSection>
          ))}
          <ArticleFooter topic={topic} t={t} />
        </div>
      </div>
    </div>
  );
}
