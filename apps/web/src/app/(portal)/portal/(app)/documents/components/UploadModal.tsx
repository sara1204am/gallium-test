'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import { DOCUMENT_MIME_TYPES, DOCUMENT_MAX_BYTES } from '@ga10/shared/schemas/portal';
import { Modal } from '@/components/portal/ui/Modal';
import { Button } from '@/components/portal/ui/Button';
import { Field } from '@/components/portal/ui/Field';
import { Input } from '@/components/portal/ui/Input';
import { Select } from '@/components/portal/ui/Select';

const CATEGORIES = ['identity', 'housing', 'financial', 'health', 'other'] as const;

interface Props {
  onClose: () => void;
  onUploaded: () => void;
}

export function UploadModal({ onClose, onUploaded }: Props) {
  const t = useTranslations('portal.documents');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setFileError(null);
    const selected = e.target.files?.[0] ?? null;
    if (!selected) return;

    const allowedMimes: readonly string[] = DOCUMENT_MIME_TYPES;
    if (!allowedMimes.includes(selected.type)) {
      setFileError(`Unsupported file type. Allowed: ${DOCUMENT_MIME_TYPES.join(', ')}`);
      setFile(null);
      return;
    }
    if (selected.size > DOCUMENT_MAX_BYTES) {
      setFileError('File exceeds 10 MB limit.');
      setFile(null);
      return;
    }

    setFile(selected);
    if (!name) setName(selected.name.replace(/\.[^.]+$/, ''));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) { setFileError('Please choose a file.'); return; }
    if (!name.trim()) return;
    if (!category) return;

    setSubmitting(true);
    setServerError(null);
    try {
      await portalApi.post('/api/portal/documents', {
        name: name.trim(),
        categoryCt: category,
        mimeType: file.type,
        sizeBytes: file.size,
        // storagePath omitted — Phase 7 wires the actual MinIO upload
      });
      onUploaded();
    } catch (e) {
      const code = e instanceof PortalApiError ? e.code : 'upload_error';
      setServerError(code);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={t('upload')}
      onClose={onClose}
      width={480}
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={submitting}
            onClick={handleSubmit as unknown as React.MouseEventHandler}
          >
            {t('upload')}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} noValidate>
        {serverError && (
          <div
            role="alert"
            style={{
              padding: '10px 14px',
              background: 'var(--error-soft)',
              color: 'var(--error)',
              borderRadius: 'var(--r-md)',
              fontSize: 13,
              marginBottom: 16,
            }}
          >
            {serverError}
          </div>
        )}

        {/* File picker */}
        <div style={{ marginBottom: 16 }}>
          <Field label="File" error={fileError ?? undefined}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon="upload"
                onClick={() => fileInputRef.current?.click()}
              >
                {file ? file.name : 'Choose file'}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept={DOCUMENT_MIME_TYPES.join(',')}
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />
            </div>
          </Field>
        </div>

        {/* Name */}
        <div style={{ marginBottom: 16 }}>
          <Field label={t('name')}>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('name')}
              required
            />
          </Field>
        </div>

        {/* Category */}
        <div style={{ marginBottom: 8 }}>
          <Field label={t('category')}>
            <Select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              required
            >
              <option value="" disabled>
                {t('category')}
              </option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {t(`categories.${cat}`)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}
