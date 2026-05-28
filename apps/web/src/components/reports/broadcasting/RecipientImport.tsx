'use client';
import { useRef, useState } from 'react';
import { Button } from 'primereact/button';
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

  function handleFile(file: File) {
    setError(null);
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

        setPreview(rows.slice(0, 5));
        onImport(rows);
      },
      error: (err) => {
        setError(err.message);
      },
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <Button
          label={t('selectFile')}
          icon="pi pi-upload"
          severity="secondary"
          outlined
          onClick={() => inputRef.current?.click()}
        />
        <span className="text-xs text-gray-500">{t('hint')}</span>
        <input
          ref={inputRef}
          type="file"
          accept=".csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
            e.target.value = '';
          }}
        />
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {preview.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-medium text-gray-600">{t('preview', { count: preview.length })}</p>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left text-gray-500">
                <th className="py-1 pr-3">externalId</th>
                <th className="py-1 pr-3">name</th>
                <th className="py-1">email</th>
              </tr>
            </thead>
            <tbody>
              {preview.map((row) => (
                <tr key={row.externalId} className="border-b">
                  <td className="py-1 pr-3 font-mono">{row.externalId}</td>
                  <td className="py-1 pr-3">{row.name}</td>
                  <td className="py-1 text-gray-500">{row.email ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
