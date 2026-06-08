'use client';

import { useRef, useState } from 'react';

interface UploadZoneProps {
  label: string;
  sublabel?: string;
  accept?: string;
  hint?: string;
  preview: string | null;
  onFile: (file: File) => void | Promise<void>;
  onClear: () => void;
}

/**
 * Wrapper is a positioned `<div>` so we can render the dropzone `<button>` and
 * the remove `<button>` as siblings — nesting buttons is invalid HTML and would
 * trigger a hydration error.
 */
export function UploadZone({ label, sublabel, accept, hint, preview, onFile, onClear }: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) await onFile(f);
        }}
        style={{
          position: 'relative',
          border: `2px dashed ${dragOver ? 'var(--color-primary)' : 'var(--color-border)'}`,
          background: dragOver ? 'rgba(37,99,235,0.05)' : 'transparent',
          borderRadius: 'var(--radius, 6px)',
          padding: '22px 18px',
          minHeight: 120,
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          textAlign: 'center',
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) await onFile(f);
            e.target.value = '';
          }}
        />
        {preview ? (
          <>
            <img src={preview} alt="" style={{ maxHeight: 56, objectFit: 'contain' }} />
            <p style={{ marginTop: 8, fontSize: 12, color: 'var(--color-muted)' }}>Click or drop to replace</p>
          </>
        ) : (
          <>
            <div style={{ width: 38, height: 38, background: 'var(--color-surface, #f8fafc)', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
              <i className="pi pi-cloud-upload" style={{ fontSize: 18, color: 'var(--color-muted)' }} />
            </div>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>{label}</p>
            {sublabel && <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-muted)' }}>{sublabel}</p>}
            {hint && <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--color-muted)' }}>{hint}</p>}
          </>
        )}
      </button>

      {preview && (
        <button
          type="button"
          aria-label="Remove"
          onClick={(e) => { e.stopPropagation(); onClear(); }}
          style={{
            position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12,
            background: 'var(--color-danger)', color: '#fff', border: 'none', cursor: 'pointer',
            fontSize: 14, lineHeight: '24px', zIndex: 1,
          }}
        >×</button>
      )}
    </div>
  );
}
