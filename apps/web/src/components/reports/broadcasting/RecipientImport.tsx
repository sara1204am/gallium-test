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
          border: `2px dashed ${dragOver ? '#3b82f6' : '#d1d5db'}`,
          borderRadius: 10,
          padding: '28px 20px',
          textAlign: 'center',
          cursor: 'pointer',
          background: dragOver ? '#eff6ff' : '#fafafa',
          transition: 'all 0.15s ease',
        }}
      >
        <input ref={inputRef} type="file" accept=".csv" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ''; }} />
        <i className="pi pi-upload" style={{ fontSize: 28, color: '#6b7280', marginBottom: 8, display: 'block' }} />
        <div style={{ fontWeight: 600, fontSize: 14, color: '#374151' }}>
          {fileName || t('selectFile')}
        </div>
        <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 4 }}>CSV — {t('hint')}</div>
      </div>

      {error && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: '#dc2626' }}>
          <i className="pi pi-times-circle" />
          <span>{error}</span>
        </div>
      )}

      {preview.length > 0 && (
        <div className="mt-2 border border-gray-200 rounded-lg overflow-hidden shadow-sm">
          <div className="bg-gray-50 px-4 py-2 border-b border-gray-200 flex flex-col sm:flex-row sm:justify-between sm:items-center text-xs gap-1">
            <span className="font-semibold text-gray-700">{t('preview', { count: preview.length })}</span>
            <span className="text-gray-500 font-medium">{t('loadedFields')} <span className="font-mono text-[10px] bg-white px-1 py-0.5 rounded border border-gray-200">externalId</span>, <span className="font-mono text-[10px] bg-white px-1 py-0.5 rounded border border-gray-200">name</span>. {t('optionalFields')} <span className="font-mono text-[10px] bg-white px-1 py-0.5 rounded border border-gray-200">email</span></span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-gray-50/50 border-b border-gray-200 text-gray-600">
                <tr>
                  <th className="px-4 py-2 font-semibold">externalId</th>
                  <th className="px-4 py-2 font-semibold">name</th>
                  <th className="px-4 py-2 font-semibold">email</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {preview.map((row) => (
                  <tr key={row.externalId} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-2 font-mono text-gray-600">{row.externalId}</td>
                    <td className="px-4 py-2 text-gray-800 font-medium">{row.name}</td>
                    <td className="px-4 py-2 text-gray-500">{row.email ?? <span className="italic opacity-60">—</span>}</td>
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
