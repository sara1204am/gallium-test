'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { AnonymizerEntityType } from '@ga10/shared/types/anonymizer';
import { searchEntities, type EntitySearchResult } from '@/lib/api/anonymizer';

interface Props {
  entityType: AnonymizerEntityType;
  value: EntitySearchResult | null;
  onSelect: (entity: EntitySearchResult | null) => void;
  disabled?: boolean;
}

export function EntitySearch({ entityType, value, onSelect, disabled }: Props): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  const [q, setQ] = useState(value ? value.name : '');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<EntitySearchResult[] | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQ(value ? value.name : '');
  }, [value, entityType]);

  useEffect(() => {
    if (value && q === value.name) return;
    if (q.trim().length < 2) {
      setResults(null);
      setOpen(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    setOpen(true);
    const handle = setTimeout(() => {
      searchEntities(entityType, q.trim())
        .then(({ items }) => {
          setResults(items);
          setLoading(false);
        })
        .catch(() => {
          setResults([]);
          setLoading(false);
        });
    }, 300);
    return () => clearTimeout(handle);
  }, [q, entityType, value]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  return (
    <div className="field" ref={boxRef} style={{ position: 'relative' }}>
      <label className="field__label">{t('step1.searchLabel')}</label>
      <div className="input-wrap">
        <i className="pi pi-search" />
        <input
          className="input input--icon"
          data-testid="entity-search-input"
          placeholder={t('step1.searchPlaceholder')}
          value={q}
          disabled={disabled}
          onChange={(e) => {
            setQ(e.target.value);
            if (value) onSelect(null);
          }}
          onFocus={() => {
            if (results) setOpen(true);
          }}
        />
        <span className="input-wrap__end">
          {loading && <span className="spinner spinner--dark" />}
          {value && !loading && <i className="pi pi-check-circle" style={{ color: 'var(--success)', fontSize: 16 }} />}
        </span>
      </div>
      {open && (
        <div className="entity-results">
          {loading && <div className="muted" style={{ padding: '14px 16px', fontSize: 13 }}>{t('step1.searching')}</div>}
          {!loading && results && results.length === 0 && (
            <div className="muted" style={{ padding: 16, fontSize: 13, textAlign: 'center' }}>{t('step1.noResults')}</div>
          )}
          {!loading &&
            results?.map((r) => (
              <button
                key={r.id}
                type="button"
                className="entity-result"
                data-testid={`entity-result-${r.id}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelect(r);
                  setOpen(false);
                }}
              >
                <span className="audit__by-avatar" style={{ width: 32, height: 32, fontSize: 12 }}>{r.initials}</span>
                <span className="grow">
                  <span style={{ display: 'block', fontWeight: 600, fontSize: 13.5 }}>{r.name}</span>
                  <span className="muted" style={{ display: 'block', fontSize: 12 }}>{r.sub}</span>
                </span>
                {r.office && <span className="badge badge--outline">{r.office}</span>}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
