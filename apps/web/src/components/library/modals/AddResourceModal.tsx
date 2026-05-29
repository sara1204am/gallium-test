// AddResourceModal — 2-step "Add Resource" flow (tmp/library/CLAUDE.md §8.5).
//
// Step 1: pick a type (File card / Link card). Step 2: a details form whose
// shape depends on the chosen type.
//
//  • FILE path reuses the existing `useLibraryUpload` state machine (init →
//    presigned PUT / multipart → confirm/complete → scan). The modal holds a
//    single queued entry; on submit we apply the batch metadata (category +
//    tags), start the upload, await `allSettled`, then fetch the created
//    `LibraryItem` and PATCH any extra fields (description/expiry) that the
//    upload init does not carry. AI metadata suggestions come from
//    `suggestMetadata({filename, mime})`.
//  • LINK path creates the item with `createLinkItem`. On URL blur we fetch OG
//    metadata via `fetchLinkMetadata` (preview card) and AI suggestions via
//    `suggestMetadata({url})`.
//
// A "public" visibility selection enables a quick-link after creation
// (`enableQuickLink`); published vs draft maps onto `status` indirectly — new
// items are created published by default server-side; "draft" is requested by
// leaving the item unpublished via the visibility selection (team/private =
// published team-scoped, public = published + quick-link).
'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Dropdown } from 'primereact/dropdown';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useLibraryUpload } from '@/hooks/useLibraryUpload';
import {
  type LibraryItem,
  type MetadataSuggestion,
  createLinkItem,
  enableQuickLink,
  fetchLinkMetadata,
  getLibraryItem,
  suggestMetadata,
  updateLibraryItem,
} from '@/lib/api/library';
import { useToast } from '@/context/ToastContext';
import { useLibraryStore } from '@/store/library';
import { CATEGORY_COLORS } from '@/lib/library-constants';
import { formatBytes } from '@/lib/resource-utils';
import { Modal } from '@/components/library/ui/Modal';
import { Field } from '@/components/library/ui/Field';
import { TagField } from '@/components/library/ui/TagField';
import { Icon } from '@/components/library/ui/Icon';

export interface AddResourceModalProps {
  /** Called with the freshly created item after a successful add. */
  onCreated: (item: LibraryItem) => void;
}

type ResType = 'file' | 'link';
type Visibility = 'public' | 'team' | 'private';

interface AddForm {
  name: string;
  category: string;
  description: string;
  tags: string[];
  url: string;
  visibility: Visibility;
}

const EMPTY: AddForm = {
  name: '',
  category: '',
  description: '',
  tags: [],
  url: '',
  visibility: 'team',
};

interface LinkPreview {
  loading: boolean;
  title?: string | null;
  domain?: string;
  favicon?: string | null;
}

export function AddResourceModal({ onCreated }: AddResourceModalProps) {
  const t = useTranslations('dashboardPages');
  const toast = useToast();
  const showAddModal = useLibraryStore((s) => s.showAddModal);
  const setShowAddModal = useLibraryStore((s) => s.setShowAddModal);

  const nameId = useId();
  const catId = useId();
  const descId = useId();
  const urlId = useId();
  const catListId = useId();

  const [step, setStep] = useState<1 | 2>(1);
  const [resType, setResType] = useState<ResType | null>(null);
  const [form, setForm] = useState<AddForm>(EMPTY);
  const [dragging, setDragging] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSug, setAiSug] = useState<MetadataSuggestion | null>(null);
  const [linkPreview, setLinkPreview] = useState<LinkPreview | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // The file path delegates the actual upload to the shared state machine.
  const upload = useLibraryUpload();
  const uploadRef = useRef(upload);
  uploadRef.current = upload;
  const fileEntry = upload.entries[0] ?? null;
  const pickedFile = fileEntry?.file ?? null;

  // Wire scan-result notifications (same pattern as LibraryUploadDialog) so a
  // queued file eventually resolves clean/infected.
  const handleScanRef = useRef(upload.handleScanNotification);
  handleScanRef.current = upload.handleScanNotification;
  useWebSocket({
    onMessage: useCallback((event: string, payload: unknown) => {
      if (event !== 'notification:new') return;
      const p = payload as { id?: unknown; level?: unknown };
      if (typeof p.id !== 'string') return;
      const level =
        p.level === 'error' || p.level === 'success' || p.level === 'warning' || p.level === 'info'
          ? p.level
          : 'info';
      handleScanRef.current({ id: p.id, level });
    }, []),
  });

  const setF = useCallback(<K extends keyof AddForm>(k: K, v: AddForm[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
  }, []);

  const reset = useCallback(() => {
    setStep(1);
    setResType(null);
    setForm(EMPTY);
    setDragging(false);
    setAiLoading(false);
    setAiSug(null);
    setLinkPreview(null);
    setSubmitting(false);
    uploadRef.current.reset();
  }, []);

  const close = useCallback(() => {
    reset();
    setShowAddModal(false);
  }, [reset, setShowAddModal]);

  // Reset the form each time the modal re-opens.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset is stable; only re-run on open transition.
  useEffect(() => {
    if (showAddModal) reset();
  }, [showAddModal]);

  // ── AI suggestion (file) ──────────────────────────────────────────────────
  const runFileSuggest = useCallback(
    (file: File) => {
      setAiLoading(true);
      setAiSug(null);
      suggestMetadata({ filename: file.name, mime: file.type || 'application/octet-stream' })
        .then((sug) => {
          setAiSug(sug);
          setForm((f) => ({
            ...f,
            name: f.name || sug.name,
            category: f.category || sug.category,
            description: f.description || sug.summary,
          }));
        })
        .catch(() => {
          /* AI is best-effort — silently skip suggestions */
        })
        .finally(() => setAiLoading(false));
    },
    [],
  );

  const pickFile = useCallback(
    (files: File[]) => {
      const f = files[0];
      if (!f) return;
      uploadRef.current.reset();
      uploadRef.current.addFiles([f]);
      setForm((prev) => ({ ...prev, name: prev.name || f.name.replace(/\.[^/.]+$/, '') }));
      runFileSuggest(f);
    },
    [runFileSuggest],
  );

  const clearFile = useCallback(() => {
    uploadRef.current.reset();
    setAiSug(null);
    setAiLoading(false);
  }, []);

  // ── Link metadata + AI suggestion (link) ──────────────────────────────────
  const handleUrlBlur = useCallback(
    (url: string) => {
      if (!url || !/^https?:\/\//i.test(url)) return;
      setLinkPreview({ loading: true });
      fetchLinkMetadata(url)
        .then((meta) => {
          let domain = url;
          try {
            domain = new URL(url).hostname;
          } catch {
            /* keep raw url */
          }
          setLinkPreview({
            loading: false,
            title: meta.title,
            domain: meta.siteName ?? domain,
            favicon: meta.favicon,
          });
          setForm((f) => ({ ...f, name: f.name || meta.title || `Resource from ${domain}` }));
        })
        .catch(() => setLinkPreview(null));
      setAiLoading(true);
      suggestMetadata({ url })
        .then((sug) => {
          setAiSug(sug);
          setForm((f) => ({
            ...f,
            name: f.name || sug.name,
            category: f.category || sug.category,
            description: f.description || sug.summary,
          }));
        })
        .catch(() => {
          /* best-effort */
        })
        .finally(() => setAiLoading(false));
    },
    [],
  );

  const addSuggestedTag = (tag: string) => {
    setForm((f) => (f.tags.includes(tag) ? f : { ...f, tags: [...f.tags, tag] }));
  };

  // ── Post-create visibility handling (public → quick-link) ─────────────────
  const applyVisibility = useCallback(
    async (item: LibraryItem): Promise<LibraryItem> => {
      if (form.visibility !== 'public') return item;
      try {
        await enableQuickLink(item.id);
        const fresh = await getLibraryItem(item.id);
        return fresh;
      } catch {
        return item;
      }
    },
    [form.visibility],
  );

  // ── Submit ────────────────────────────────────────────────────────────────
  const submitLink = useCallback(async () => {
    const created = await createLinkItem({
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      type: 'link',
      url: form.url.trim(),
      categoryCt: form.category.trim() || undefined,
      tags: form.tags.length ? form.tags : undefined,
      expiresAt: undefined,
    });
    return applyVisibility(created);
  }, [applyVisibility, form]);

  // The file-upload completion is asynchronous; we resolve a promise once the
  // hook reports `allSettled`, then read the created libraryId from the entry.
  const settleResolveRef = useRef<((item: LibraryItem | null) => void) | null>(null);
  useEffect(() => {
    if (!settleResolveRef.current) return;
    if (upload.allSettled) {
      const id = upload.entries[0]?.libraryId ?? null;
      const resolve = settleResolveRef.current;
      settleResolveRef.current = null;
      if (!id) {
        resolve(null);
        return;
      }
      void getLibraryItem(id)
        .then((item) => resolve(item))
        .catch(() => resolve(null));
    } else if (upload.entries.length > 0 && upload.entries.every((e) => e.state === 'error')) {
      const resolve = settleResolveRef.current;
      settleResolveRef.current = null;
      resolve(null);
    }
  }, [upload.allSettled, upload.entries]);

  const submitFile = useCallback(async (): Promise<LibraryItem | null> => {
    const u = uploadRef.current;
    if (!u.entries[0]) return null;
    u.renameEntry(u.entries[0].id, form.name.trim() || u.entries[0].file.name);
    u.setMetadata({
      categoryCt: form.category.trim(),
      tags: form.tags,
    });
    const settled = new Promise<LibraryItem | null>((resolve) => {
      settleResolveRef.current = resolve;
    });
    u.startUpload();
    const item = await settled;
    if (!item) return null;
    // Apply the fields the upload init does not carry (description), then
    // visibility (public quick-link).
    if (form.description.trim()) {
      try {
        const patched = await updateLibraryItem(item.id, {
          description: form.description.trim(),
        });
        return applyVisibility(patched);
      } catch {
        return applyVisibility(item);
      }
    }
    return applyVisibility(item);
  }, [applyVisibility, form]);

  const submit = useCallback(async () => {
    if (submitting || !form.name.trim()) return;
    if (resType === 'file' && !pickedFile) return;
    if (resType === 'link' && form.url.trim().length < 5) return;
    setSubmitting(true);
    try {
      const item = resType === 'file' ? await submitFile() : await submitLink();
      if (!item) {
        toast.error(t('library.toast.createFailed'));
        setSubmitting(false);
        return;
      }
      onCreated(item);
      close();
      toast.success(t('library.toast.created'));
    } catch {
      toast.error(t('library.toast.createFailed'));
      setSubmitting(false);
    }
  }, [submitting, form, resType, pickedFile, submitFile, submitLink, onCreated, close, toast, t]);

  const canSubmit =
    Boolean(form.name.trim()) &&
    (resType === 'file' ? Boolean(pickedFile) : form.url.trim().length >= 5) &&
    !submitting;

  const visOptions = [
    { label: t('library.visibility.public'), value: 'public' },
    { label: t('library.visibility.team'), value: 'team' },
    { label: t('library.visibility.private'), value: 'private' },
  ];

  if (!showAddModal) return null;

  const headerTitle =
    step === 1
      ? t('library.add.title')
      : resType === 'file'
        ? t('library.add.uploadFile')
        : t('library.add.addLink');
  const headerSubtitle =
    step === 1 ? t('library.add.chooseType') : t('library.add.fillDetails');

  return (
    <Modal
      visible={showAddModal}
      onHide={close}
      width="540px"
      header={
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--lib-fg)' }}>{headerTitle}</span>
          <span style={{ fontSize: 12, color: 'var(--lib-fg-muted)' }}>{headerSubtitle}</span>
        </div>
      }
    >
      <div style={{ padding: '4px 4px 4px' }}>
        {/* Step indicator */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 22 }}>
          {[1, 2].map((n) => (
            <div key={n} style={{ display: 'contents' }}>
              <div
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: step >= n ? 'var(--lib-accent)' : 'var(--lib-border)',
                  color: step >= n ? '#fff' : 'var(--lib-fg-subtle)',
                  fontSize: 11,
                  fontWeight: 800,
                  flexShrink: 0,
                }}
              >
                {step > n ? <Icon name="check" size={11} color="#fff" /> : n}
              </div>
              {n < 2 ? (
                <div
                  style={{
                    flex: 1,
                    height: 1,
                    background: step > n ? 'var(--lib-accent)' : 'var(--lib-border)',
                  }}
                />
              ) : null}
            </div>
          ))}
        </div>

        {step === 1 ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <TypeCard
              icon="upload"
              bg="#dbeafe"
              color="#3b82f6"
              title={t('library.add.typeFile')}
              subtitle={t('library.add.typeFileHint')}
              onClick={() => {
                setResType('file');
                setStep(2);
              }}
            />
            <TypeCard
              icon="link"
              bg="#ede9fe"
              color="#8b5cf6"
              title={t('library.add.typeLink')}
              subtitle={t('library.add.typeLinkHint')}
              onClick={() => {
                setResType('link');
                setStep(2);
              }}
            />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
            {/* Back + type chip */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setResType(null);
                  clearFile();
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  color: 'var(--lib-fg-muted)',
                  fontSize: 12,
                  fontWeight: 600,
                  padding: 0,
                }}
              >
                <Icon name="chevLeft" size={13} /> {t('library.actions.back')}
              </button>
              <span style={{ color: 'var(--lib-border)' }}>|</span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--lib-accent)',
                  background: 'var(--lib-accent-surf)',
                  padding: '2px 9px',
                  borderRadius: 12,
                  border: '1px solid var(--lib-accent-border)',
                }}
              >
                {resType === 'file' ? t('library.add.typeFile') : t('library.add.typeLink')}
              </span>
            </div>

            {/* File drop zone / picked file */}
            {resType === 'file' && !pickedFile ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  pickFile(Array.from(e.dataTransfer.files));
                }}
                onClick={() => fileRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileRef.current?.click();
                  }
                }}
                // biome-ignore lint/a11y/useSemanticElements: dropzone wraps a hidden <input type=file>; a div with button semantics + key handlers is the standard accessible drag-drop pattern
                role="button"
                tabIndex={0}
                style={{
                  border: `2px dashed ${dragging ? 'var(--lib-accent)' : 'var(--lib-border)'}`,
                  borderRadius: 'var(--lib-radius-xl, 12px)',
                  padding: '28px 20px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 8,
                  background: dragging ? 'var(--lib-accent-surf)' : 'var(--lib-surface-2)',
                  cursor: 'pointer',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: 'var(--lib-accent-surf)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="upload" size={19} color="var(--lib-accent)" />
                </div>
                <p style={{ margin: 0, fontSize: 13.5, fontWeight: 700, color: 'var(--lib-fg)' }}>
                  {t('library.add.dropFile')}
                </p>
                <p style={{ margin: 0, fontSize: 11.5, color: 'var(--lib-fg-muted)' }}>
                  {t('library.add.dropHint')}
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  style={{ display: 'none' }}
                  onChange={(e) => pickFile(Array.from(e.target.files ?? []))}
                />
              </div>
            ) : null}

            {resType === 'file' && pickedFile ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '11px 13px',
                  border: '1px solid var(--lib-border)',
                  borderRadius: 'var(--lib-radius-lg, 10px)',
                  background: 'var(--lib-surface-2)',
                }}
              >
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    background: '#dbeafe',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Icon name="file" size={15} color="#3b82f6" />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: 'var(--lib-fg)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {pickedFile.name}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--lib-fg-muted)' }}>
                    {formatBytes(pickedFile.size)}
                    {submitting && fileEntry ? ` · ${fileEntry.progress}%` : ''}
                  </div>
                </div>
                {aiLoading ? (
                  <span style={{ fontSize: 11, color: 'var(--lib-accent)', fontWeight: 700 }}>
                    {t('library.add.analyzing')}
                  </span>
                ) : null}
                {!submitting ? (
                  <button
                    type="button"
                    aria-label={t('library.actions.removeFile')}
                    onClick={clearFile}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', padding: 2 }}
                  >
                    <Icon name="x" size={14} color="var(--lib-fg-subtle)" />
                  </button>
                ) : null}
              </div>
            ) : null}

            {/* Link URL field + preview */}
            {resType === 'link' ? (
              <Field label={t('library.fields.url')} required htmlFor={urlId}>
                <InputText
                  id={urlId}
                  type="url"
                  placeholder="https://..."
                  value={form.url}
                  onChange={(e) => setF('url', e.target.value)}
                  onBlur={(e) => handleUrlBlur(e.target.value)}
                  className="w-full"
                  style={{ width: '100%' }}
                />
                {linkPreview && !linkPreview.loading ? (
                  <div
                    style={{
                      marginTop: 8,
                      padding: '8px 11px',
                      border: '1px solid var(--lib-border)',
                      borderRadius: 'var(--lib-radius-md, 8px)',
                      background: 'var(--lib-surface-2)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Icon name="link" size={13} color="var(--lib-accent)" />
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--lib-fg)' }}>
                      {linkPreview.title || linkPreview.domain}
                    </span>
                  </div>
                ) : null}
                {linkPreview?.loading ? (
                  <div style={{ marginTop: 6, fontSize: 12, color: 'var(--lib-accent)', fontWeight: 600 }}>
                    {t('library.add.fetchingMetadata')}
                  </div>
                ) : null}
              </Field>
            ) : null}

            {/* AI suggestions */}
            {aiSug ? (
              <div
                style={{
                  padding: '11px 13px',
                  borderRadius: 'var(--lib-radius-lg, 10px)',
                  background: 'var(--lib-accent-surf)',
                  border: '1px solid var(--lib-accent-border)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                  <Icon name="sparkles" size={13} color="var(--lib-accent)" />
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      color: 'var(--lib-accent)',
                      letterSpacing: '.04em',
                      textTransform: 'uppercase',
                    }}
                  >
                    {t('library.add.aiSuggestions')}
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {aiSug.tags.map((tag) => {
                    const added = form.tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => addSuggestedTag(tag)}
                        style={{
                          padding: '3px 9px',
                          borderRadius: 12,
                          background: added ? 'var(--lib-accent)' : 'var(--lib-surface)',
                          color: added ? '#fff' : 'var(--lib-accent)',
                          border: '1px solid var(--lib-accent-border)',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                        }}
                      >
                        {added ? '✓ ' : '+ '}#{tag}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <Field label={t('library.fields.name')} required htmlFor={nameId}>
              <InputText
                id={nameId}
                value={form.name}
                onChange={(e) => setF('name', e.target.value)}
                placeholder={t('library.fields.namePlaceholder')}
                className="w-full"
                style={{ width: '100%' }}
              />
            </Field>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label={t('library.fields.category')} htmlFor={catId}>
                <InputText
                  id={catId}
                  value={form.category}
                  onChange={(e) => setF('category', e.target.value)}
                  placeholder={t('library.fields.categoryPlaceholder')}
                  list={catListId}
                  className="w-full"
                  style={{ width: '100%' }}
                />
                <datalist id={catListId}>
                  {Object.keys(CATEGORY_COLORS).map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
              <Field label={t('library.fields.visibility')}>
                <Dropdown
                  value={form.visibility}
                  options={visOptions}
                  onChange={(e) => setF('visibility', e.value as Visibility)}
                  style={{ width: '100%' }}
                />
              </Field>
            </div>

            <Field label={t('library.fields.description')} htmlFor={descId}>
              <InputTextarea
                id={descId}
                value={form.description}
                onChange={(e) => setF('description', e.target.value)}
                placeholder={t('library.fields.descriptionPlaceholder')}
                rows={2}
                style={{ width: '100%', resize: 'none' }}
              />
            </Field>

            <Field label={t('library.fields.tags')}>
              <TagField
                value={form.tags}
                onChange={(tags) => setF('tags', tags)}
                placeholder={t('library.fields.tagsPlaceholder')}
                ariaLabel={t('library.fields.tags')}
              />
            </Field>

            <div
              style={{
                display: 'flex',
                gap: 10,
                justifyContent: 'flex-end',
                paddingTop: 6,
                borderTop: '1px solid var(--lib-border)',
                marginTop: 2,
              }}
            >
              <Button label={t('library.actions.cancel')} outlined size="small" onClick={close} disabled={submitting} />
              <Button
                label={submitting ? t('library.add.adding') : t('library.add.addResource')}
                icon="pi pi-plus"
                size="small"
                onClick={submit}
                disabled={!canSubmit}
              />
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

interface TypeCardProps {
  icon: 'upload' | 'link';
  bg: string;
  color: string;
  title: string;
  subtitle: string;
  onClick: () => void;
}

function TypeCard({ icon, bg, color, title, subtitle, onClick }: TypeCardProps) {
  const [hover, setHover] = useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 10,
        padding: '20px 18px',
        border: `2px solid ${hover ? 'var(--lib-accent)' : 'var(--lib-border)'}`,
        borderRadius: 'var(--lib-radius-xl, 12px)',
        cursor: 'pointer',
        background: hover ? 'var(--lib-accent-surf)' : 'var(--lib-surface)',
        textAlign: 'left',
        transition: 'all .15s',
        fontFamily: 'inherit',
      }}
    >
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: 10,
          background: bg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={20} color={color} />
      </div>
      <div>
        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--lib-fg)', marginBottom: 2 }}>
          {title}
        </div>
        <div style={{ fontSize: 12, color: 'var(--lib-fg-muted)' }}>{subtitle}</div>
      </div>
    </button>
  );
}
