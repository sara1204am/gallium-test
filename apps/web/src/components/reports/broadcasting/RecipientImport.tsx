'use client';
import { useRef, useState } from 'react';
import Papa from 'papaparse';
import { useTranslations } from 'next-intl';

export interface RecipientRow {
  externalId: string;
  name: string;
  email?: string;
  extraParams?: Record<string, unknown>;
}

interface Props {
  onImport: (rows: RecipientRow[]) => void;
}

export default function RecipientImport({ onImport }: Props) {
  const t = useTranslations('reports.broadcasting.import');
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<RecipientRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [fileName, setFileName] = useState('');

  function handleFile(file: File) {
    setError(null);
    setFileName(file.name);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const rows: RecipientRow[] = [];
        const required = ['externalId', 'name'];
        const missingCols = required.filter((c) => !results.meta.fields?.includes(c));

        if (missingCols.length > 0) {
          setError(`${t('missingColumns')}: ${missingCols.join(', ')}`);
          return;
        }

        for (const row of results.data) {
          const externalId = row['externalId']?.trim();
          const name = row['name']?.trim();
          if (!externalId || !name) continue;

          const known = new Set(['externalId', 'name', 'email']);
          const extra: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(row)) {
            if (!known.has(k) && v !== undefined && v !== '') extra[k] = v;
          }

          rows.push({
            externalId,
            name,
            email: row['email']?.trim() || undefined,
            extraParams: Object.keys(extra).length > 0 ? extra : undefined,
          });
        }

        setPreview(rows.slice(0, 10));
        onImport(rows);
      },
      error: (err) => {
        setError(err.message);
      },
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
        onClick={() => inputRef.current?.click()}
        style={{
          border: `2px dashed ${dragOver ? 'var(--color-primary, #2563eb)' : 'var(--color-border, #e5e7eb)'}`,
          borderRadius: 10,
          padding: '28px 20px',
          textAlign: 'center',
          cursor: 'pointer',
          background: dragOver ? 'color-mix(in srgb, var(--color-primary) 14%, var(--color-surface, #fff))' : 'var(--color-surface-2, #f9fafb)',
          transition: 'all 0.15s ease',
        }}
      >
        <input ref={inputRef} type="file" accept=".csv" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ''; }} />
        <i className="pi pi-upload" style={{ fontSize: 28, color: 'var(--color-muted, #6b7280)', marginBottom: 8, display: 'block' }} />
        <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--color-fg, #111827)' }}>
          {fileName || t('selectFile')}
        </div>
        <div style={{ fontSize: 12, color: 'var(--color-faint, #9ca3af)', marginTop: 4 }}>CSV — {t('hint')}</div>
      </div>

      {error && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--color-danger, #dc2626)' }}>
          <i className="pi pi-times-circle" />
          <span>{error}</span>
        </div>
      )}

      {preview.length > 0 && (
        <div className="mt-2 border border-[var(--color-border)] rounded-lg overflow-hidden shadow-sm">
          <div className="bg-[var(--color-surface-2)] px-4 py-2 border-b border-[var(--color-border)] flex flex-col sm:flex-row sm:justify-between sm:items-center text-xs gap-1">
            <span className="font-semibold text-[var(--color-fg)]">{t('preview', { count: preview.length })}</span>
            <span className="text-[var(--color-muted)] font-medium">{t('loadedFields')} <span className="font-mono text-[10px] bg-[var(--color-surface)] px-1 py-0.5 rounded border border-[var(--color-border)]">externalId</span>, <span className="font-mono text-[10px] bg-[var(--color-surface)] px-1 py-0.5 rounded border border-[var(--color-border)]">name</span>. {t('optionalFields')} <span className="font-mono text-[10px] bg-[var(--color-surface)] px-1 py-0.5 rounded border border-[var(--color-border)]">email</span></span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-gray-50/50 border-b border-[var(--color-border)] text-[var(--color-muted)]">
                <tr>
                  <th className="px-4 py-2 font-semibold">externalId</th>
                  <th className="px-4 py-2 font-semibold">name</th>
                  <th className="px-4 py-2 font-semibold">email</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)] bg-[var(--color-surface)]">
                {preview.map((row) => (
                  <tr key={row.externalId} className="hover:bg-[var(--color-surface-2)] transition-colors">
                    <td className="px-4 py-2 font-mono text-[var(--color-muted)]">{row.externalId}</td>
                    <td className="px-4 py-2 text-[var(--color-fg)] font-medium">{row.name}</td>
                    <td className="px-4 py-2 text-[var(--color-muted)]">{row.email ?? <span className="italic opacity-60">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
