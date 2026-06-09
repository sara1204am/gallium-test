'use client';

// Form Engine — Editor Preview drawer (faithful to the Claude Design prototype).
//
// A right-side drawer that mirrors the prototype's `LivePreview`:
//
//   • Header with a 3-option device viewport switcher (desktop / tablet /
//     mobile) and an Expand button that opens a centered Dialog for a
//     full-screen preview.
//   • Mode toggle: Form / Data / JSON.
//       - Form  — `Ga10FormsRenderer` over `toRenderFields(schema)` with sample
//                 values pre-filled (see `preview-samples.ts`). A Regenerate
//                 button rolls a new deterministic seed.
//       - Data  — flat read-only `DataTable` of `{ key, value, type }`.
//       - JSON  — `<pre><code>` of the prettified sample values + Copy.
//   • "Submit (preview)" stays sticky at the bottom of the form area. The
//     renderer's RHF/Zod pipeline validates; a Toast announces the outcome.
//
// The drawer does NOT submit anywhere — it is a pure visual sandbox.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Sidebar } from 'primereact/sidebar';
import { SelectButton } from 'primereact/selectbutton';
import { Button } from 'primereact/button';
import { AppDialog } from '@/components/ui/AppDialog';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Toast } from 'primereact/toast';
import {
  Ga10FormsRenderer,
  toRenderFields,
  type PreviewCatalogs,
} from '@/components/forms';
import type { FieldElement, FormField } from '@ga10/shared';
import { generateSampleValues, type SampleValues } from './preview-samples';

export interface PreviewDrawerProps {
  visible: boolean;
  onHide: () => void;
  schema: FieldElement[];
  /** catalogCode → renderer options, for inline choice resolution. */
  catalogs: PreviewCatalogs;
}

type PreviewMode = 'form' | 'data' | 'json';
type PreviewDevice = 'desktop' | 'tablet' | 'mobile';

const DEVICE_WIDTHS: Record<PreviewDevice, string> = {
  desktop: '100%',
  tablet: '600px',
  mobile: '360px',
};

export function PreviewDrawer({
  visible,
  onHide,
  schema,
  catalogs,
}: PreviewDrawerProps) {
  const t = useTranslations('formEngine.editor.preview');
  const [mode, setMode] = useState<PreviewMode>('form');
  const [device, setDevice] = useState<PreviewDevice>('desktop');
  const [expanded, setExpanded] = useState(false);
  const [seed, setSeed] = useState<number>(() => Date.now() >>> 0);
  const toastRef = useRef<Toast>(null);

  const fields = useMemo(
    () => toRenderFields(schema, catalogs),
    [schema, catalogs],
  );

  const sampleValues = useMemo(
    () => generateSampleValues(fields, seed),
    [fields, seed],
  );

  // Reset the seed every time the drawer (re)opens so users land on a fresh
  // sample set without having to click Regenerate.
  useEffect(() => {
    if (visible) {
      setSeed(Date.now() >>> 0);
      setExpanded(false);
    }
  }, [visible]);

  const regenerate = () => setSeed(Date.now() >>> 0);

  const handleSubmit = () => {
    toastRef.current?.show({
      severity: 'success',
      summary: t('submitToastTitle'),
      detail: t('submitToastDetail'),
      life: 3500,
    });
  };

  const body = (
    <PreviewBody
      schema={schema}
      fields={fields}
      values={sampleValues}
      catalogs={catalogs}
      mode={mode}
      setMode={setMode}
      device={device}
      setDevice={setDevice}
      seed={seed}
      onRegenerate={regenerate}
      expanded={expanded}
      onExpand={() => setExpanded(true)}
      onCollapse={() => setExpanded(false)}
      onSubmit={handleSubmit}
      toastRef={toastRef}
    />
  );

  return (
    <>
      <Sidebar
        visible={visible}
        onHide={onHide}
        position="right"
        className="fe-ed-drawer fe-ed-preview-drawer"
        style={{ width: 'min(640px, 100vw)' }}
        showCloseIcon
        header={null}
      >
        {/* The Sidebar portals to <body>; the `.fe-scope` wrapper restores the
            editor + renderer CSS scope inside the portaled subtree. */}
        <div className="fe-scope fe-ed-preview">{body}</div>
      </Sidebar>

      <AppDialog
        visible={expanded && visible}
        onHide={() => setExpanded(false)}
        showHeader={false}
        modal
        dismissableMask
        contentClassName="fe-ed-preview-dialog-content"
        className="fe-ed-preview-dialog"
        style={{ width: 'min(1400px, 100%)', height: 'min(900px, 92vh)' }}
      >
        <div className="fe-scope fe-ed-preview fe-ed-preview-fullscreen">
          {expanded && body}
        </div>
      </AppDialog>

      <Toast ref={toastRef} position="top-right" />
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PreviewBody — shared between the Sidebar and the expanded Dialog so the
// header + mode switcher + content are identical in both shells.
// ─────────────────────────────────────────────────────────────────────────────

interface PreviewBodyProps {
  schema: FieldElement[];
  fields: FormField[];
  values: SampleValues;
  catalogs: PreviewCatalogs;
  mode: PreviewMode;
  setMode: (m: PreviewMode) => void;
  device: PreviewDevice;
  setDevice: (d: PreviewDevice) => void;
  seed: number;
  onRegenerate: () => void;
  expanded: boolean;
  onExpand: () => void;
  onCollapse: () => void;
  onSubmit: () => void;
  toastRef: React.RefObject<Toast | null>;
}

function PreviewBody({
  schema,
  fields,
  values,
  catalogs,
  mode,
  setMode,
  device,
  setDevice,
  seed,
  onRegenerate,
  expanded,
  onExpand,
  onCollapse,
  onSubmit,
  toastRef,
}: PreviewBodyProps) {
  const t = useTranslations('formEngine.editor.preview');

  const modeOptions = [
    { label: t('modeForm'), value: 'form', icon: 'pi pi-pencil' },
    { label: t('modeData'), value: 'data', icon: 'pi pi-table' },
    { label: t('modeJson'), value: 'json', icon: 'pi pi-code' },
  ];

  const deviceOptions = [
    { value: 'desktop', icon: 'pi pi-desktop', label: t('device.desktop') },
    { value: 'tablet', icon: 'pi pi-tablet', label: t('device.tablet') },
    { value: 'mobile', icon: 'pi pi-mobile', label: t('device.mobile') },
  ];

  const isEmpty = fields.length === 0;

  return (
    <div className="fe-ed-preview-shell">
      {/* Header */}
      <div className="fe-ed-preview-header">
        <i className="pi pi-eye fe-ed-preview-header-icon" aria-hidden />
        <span className="fe-ed-preview-header-title">{t('title')}</span>
        {mode !== 'json' && !isEmpty && (
          <span className="fe-ed-preview-seed" title={t('seedLabel')}>
            {t('seedLabel')} {seed.toString(16).slice(-6)}
          </span>
        )}
        <span className="fe-ed-preview-spacer" />
        <SelectButton
          value={device}
          options={deviceOptions}
          onChange={(e) => e.value && setDevice(e.value as PreviewDevice)}
          itemTemplate={(opt) => (
            <span role="img" aria-label={opt.label} title={opt.label}>
              <i className={opt.icon} aria-hidden />
            </span>
          )}
          aria-label={t('device.desktop')}
          className="fe-segmented fe-segmented--icon fe-ed-preview-device"
        />
        <Button
          type="button"
          icon={expanded ? 'pi pi-window-minimize' : 'pi pi-window-maximize'}
          text
          rounded
          onClick={expanded ? onCollapse : onExpand}
          aria-label={expanded ? t('collapse') : t('expand')}
          tooltip={expanded ? t('collapse') : t('expand')}
          tooltipOptions={{ position: 'bottom' }}
          className="fe-ed-preview-iconbtn"
        />
      </div>

      {/* Mode switcher row */}
      <div className="fe-ed-preview-modes">
        <SelectButton
          value={mode}
          options={modeOptions}
          onChange={(e) => e.value && setMode(e.value as PreviewMode)}
          aria-label={t('mode')}
          itemTemplate={(opt) => (
            <span className="fe-ed-preview-mode-item">
              <i className={opt.icon} aria-hidden />
              <span>{opt.label}</span>
            </span>
          )}
          className="fe-segmented fe-ed-preview-modeswitch"
        />
        <span className="fe-ed-preview-spacer" />
        {mode === 'form' && (
          <Button
            type="button"
            label={t('regenerate')}
            icon="pi pi-refresh"
            text
            onClick={onRegenerate}
            tooltip={t('regenerateHint')}
            tooltipOptions={{ position: 'bottom' }}
            size="small"
          />
        )}
        {mode === 'json' && (
          <CopyJsonButton
            json={JSON.stringify({ schema, values }, null, 2)}
            toastRef={toastRef}
          />
        )}
      </div>

      {/* Hint row */}
      <p className="fe-ed-preview-hint">
        {mode === 'json' ? t('hintJson') : t('hint')}
      </p>

      {/* Body */}
      <div className="fe-ed-preview-body">
        {isEmpty ? (
          <div className="fe-ed-empty">
            <i className="pi pi-eye-slash" aria-hidden />
            <span className="fe-ed-empty-text">{t('empty')}</span>
          </div>
        ) : mode === 'json' ? (
          <pre className="fe-ed-preview-json">
            <code>{JSON.stringify({ schema, values }, null, 2)}</code>
          </pre>
        ) : mode === 'data' ? (
          <DataModeTable fields={fields} values={values} catalogs={catalogs} />
        ) : (
          <div
            className="fe-ed-preview-viewport"
            data-device={device}
            style={{ maxWidth: DEVICE_WIDTHS[device] }}
          >
            <Ga10FormsRenderer
              // Remount when the seed flips so RHF picks up fresh defaults.
              key={seed}
              fields={fields}
              initialValues={values}
              mode="form"
              catalogs={catalogs}
              submitLabel={t('submit')}
              enableAiSuggest={false}
              onSubmit={onSubmit}
            />
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Data-mode table — key → value → type, with light formatting (options resolve
// to their human label, dates pretty-print, arrays join).
// ─────────────────────────────────────────────────────────────────────────────

interface DataRow {
  key: string;
  value: string;
  type: string;
}

function DataModeTable({
  fields,
  values,
  catalogs,
}: {
  fields: FormField[];
  values: SampleValues;
  catalogs: PreviewCatalogs;
}) {
  const t = useTranslations('formEngine.editor.preview');

  const rows: DataRow[] = useMemo(
    () =>
      fields
        .filter(
          (f) =>
            f.type !== 'section' &&
            f.type !== 'message' &&
            f.type !== 'calculate' &&
            f.type !== 'hidden',
        )
        .map((f) => ({
          key: f.label || f.name,
          value: formatValue(f, values[f.name], catalogs),
          type: f.type,
        })),
    [fields, values, catalogs],
  );

  return (
    <DataTable
      value={rows}
      className="fe-ed-preview-datatable"
      stripedRows
      size="small"
      dataKey="key"
      emptyMessage={t('empty')}
    >
      <Column field="key" header={t('dataKey')} style={{ width: '36%' }} />
      <Column field="value" header={t('dataValue')} />
      <Column field="type" header={t('dataType')} style={{ width: '20%' }} />
    </DataTable>
  );
}

function formatValue(
  field: FormField,
  value: unknown,
  catalogs: PreviewCatalogs,
): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';

  const catalogCode = field.catalog?.catalog;
  const options =
    field.options ??
    (catalogCode
      ? catalogs[catalogCode]?.map((o) => ({
          value: o.value ?? o.code ?? o.uid ?? o.label,
          label: o.label,
        }))
      : undefined);

  if (Array.isArray(value)) {
    return value
      .map((v) => options?.find((o) => o.value === v)?.label ?? String(v))
      .join(', ');
  }
  if (typeof value === 'string' || typeof value === 'number') {
    if (options) {
      const match = options.find((o) => o.value === String(value));
      if (match) return match.label;
    }
    if (field.type === 'date' && typeof value === 'string') {
      return value;
    }
    if (field.type === 'datetime' && typeof value === 'string') {
      // Trim seconds for readability.
      return value.replace('T', ' ').slice(0, 16);
    }
    return String(value);
  }
  return JSON.stringify(value);
}

// ─────────────────────────────────────────────────────────────────────────────
// CopyJsonButton — small action paired with the JSON view.
// ─────────────────────────────────────────────────────────────────────────────

function CopyJsonButton({
  json,
  toastRef,
}: {
  json: string;
  toastRef: React.RefObject<Toast | null>;
}) {
  const t = useTranslations('formEngine.editor.preview');
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      toastRef.current?.show({
        severity: 'success',
        summary: t('copied'),
        life: 1800,
      });
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API can fail in sandboxed contexts; the toast is best-effort.
    }
  };

  return (
    <Button
      type="button"
      label={copied ? t('copied') : t('copy')}
      icon={copied ? 'pi pi-check' : 'pi pi-copy'}
      text
      size="small"
      onClick={copy}
    />
  );
}
