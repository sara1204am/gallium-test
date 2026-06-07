'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { Checkbox } from 'primereact/checkbox';
import { ProgressSpinner } from 'primereact/progressspinner';
import { useToast } from '@/context/ToastContext';
import {
  useImportTables,
  useImportUpload,
  useImportConfirm,
  useImportValidate,
  useImportBatch,
  useImportBatchDiff,
} from '@/hooks/useImportWizard';
import { useImportExecution } from '@/hooks/useImportExecution';
import { useImportValidateJob } from '@/hooks/useImportValidate';
import { useImportQuality } from '@/hooks/useImportQuality';
import { useImportErrorExplainer } from '@/hooks/useImportErrorExplainer';
import { useImportTemplates } from '@/hooks/useImportTemplates';
import type { DuplicateStrategy, FileEncoding, ImportLevel, WizardStep } from '@ga10/shared/schemas/import-registry';
import { IMPORT_PARENT_CHILD_PAIRS } from '@ga10/shared/schemas/import-registry';
import { sampleCsvUrl, sampleMultiCsvUrl, type ImportEntityDef, type ImportTemplate, type UploadBatchResult } from '@/lib/api/admin-import';
import { ImportWizard } from './_components/ImportWizard';
import { ImportDropzone } from './_components/ImportDropzone';
import { ImportPreviewTable, type ImportPreviewRow } from './_components/ImportPreviewTable';
import { ImportErrorPanel } from './_components/ImportErrorPanel';
import { ImportProgressBar } from './_components/ImportProgressBar';
import { QualityReportPanel } from './_components/QualityReportPanel';
import { TemplatePicker } from './_components/TemplatePicker';
import { EncodingSelector } from './_components/EncodingSelector';
import { StrategySelector } from './_components/StrategySelector';
import { fullWidthPage } from '@/components/full-width-page';

export function ImportClient() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center" style={{ padding: 40 }}>
          <ProgressSpinner />
        </div>
      }
    >
      <ImportClientInner />
    </Suspense>
  );
}

function ImportClientInner() {
  const t = useTranslations('dashboardPages.adminImport');
  const toast = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlEntityType = searchParams.get('entityType');
  const urlLevel = (searchParams.get('level') as ImportLevel | null) ?? null;
  const urlTemplateId = searchParams.get('templateId') ?? null;

  const tables = useImportTables();

  const [step, setStep] = useState<WizardStep>('select');
  const [entityDef, setEntityDef] = useState<ImportEntityDef | null>(null);
  const [level, setLevel] = useState<ImportLevel>(urlLevel ?? 'SINGLE');
  const [template, setTemplate] = useState<ImportTemplate | null>(null);
  const [encoding, setEncoding] = useState<FileEncoding>('utf-8');
  const [strategy, setStrategy] = useState<DuplicateStrategy>('skip');
  const [upsertKey, setUpsertKey] = useState<string>('');
  const [parentFile, setParentFile] = useState<File | null>(null);
  const [childFile, setChildFile] = useState<File | null>(null);
  const [upload, setUpload] = useState<UploadBatchResult | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [jobId, setJobId] = useState<string | null>(null);
  const [validateJobId, setValidateJobId] = useState<string | null>(null);
  const [skipToPreview, setSkipToPreview] = useState(false);

  useEffect(() => {
    if (!tables.data) return;
    if (urlEntityType) {
      const def = tables.data.entities.find((e) => e.entityType === urlEntityType);
      if (def && (!entityDef || entityDef.entityType !== def.entityType)) {
        setEntityDef(def);
      }
    }
  }, [tables.data, urlEntityType, entityDef]);

  useEffect(() => {
    if (!urlTemplateId || !template || template.id !== urlTemplateId) {
      if (!urlTemplateId) {
        if (template && !urlTemplateId) setTemplate(null);
        return;
      }
    }
  }, [urlTemplateId, template]);

  useEffect(() => {
    if (!upload || !tables.data) return;
    const fields = tables.data.entities.find((e) => e.entityType === upload.entityType)?.fields ?? [];
    if (fields.length === 0) return;
    setMapping((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const initial: Record<string, string> = { ...upload.mapping };
      if (template?.parentMapping) {
        for (const [k, v] of Object.entries(template.parentMapping)) initial[k] = v;
      }
      return initial;
    });
  }, [upload, tables.data, template]);

  const uploadMut = useImportUpload();
  const validateMut = useImportValidate(upload?.batchId ?? null);
  const confirmMut = useImportConfirm(upload?.batchId ?? null);
  const batchQ = useImportBatch(upload?.batchId ?? null, { include: 'rows' });
  const diffQ = useImportBatchDiff(upload?.batchId ?? null);
  const quality = useImportQuality(upload?.batchId ?? null);
  const explainer = useImportErrorExplainer(upload?.batchId ?? null);
  const exec = useImportExecution(jobId);
  const validateJob = useImportValidateJob(validateJobId);

  const uniqueFields = useMemo(
    () => (entityDef?.fields ?? []).filter((f) => f.unique),
    [entityDef],
  );

  const effectiveMapping = upload ? mapping : {};

  useEffect(() => {
    if (exec.done && step !== 'done') setStep('done');
  }, [exec.done, step]);

  useEffect(() => {
    if (validateJob.done && step === 'mapping') {
      batchQ.refetch();
    }
  }, [validateJob.done, step, batchQ]);

  function setFieldMapping(field: string, col: string) {
    setMapping((prev) => {
      if (!col) {
        const { [field]: _drop, ...rest } = prev;
        return rest;
      }
      return { ...prev, [field]: col };
    });
  }

  async function handleUpload() {
    if (!entityDef || !parentFile) return;
    try {
      const result = await uploadMut.mutateAsync({
        file: parentFile,
        entityType: entityDef.entityType,
        level,
        encoding,
        ...(level === 'MULTI' && childFile
          ? { childEntityType: tables.data?.parentChildPairs.find((p) => p.parent.entityType === entityDef.entityType)?.child.entityType }
          : {}),
      });
      setUpload(result);
      if (template?.parentMapping) {
        setMapping(template.parentMapping);
      } else {
        setMapping(result.mapping);
      }
      toast.success(t('toast.uploadSuccess', { count: result.totalRows }));
      if (skipToPreview) {
        setStep('preview');
      } else {
        setStep('mapping');
      }
    } catch (e) {
      toast.error(t('toast.uploadFailed'), (e as Error).message);
    }
  }

  async function handleValidate() {
    if (!upload) return;
    try {
      const res = await validateMut.mutateAsync();
      setValidateJobId(res.jobId);
      toast.info(t('toast.validateStarted'));
    } catch (e) {
      toast.error(t('toast.validateFailed'), (e as Error).message);
    }
  }

  async function handleConfirm() {
    if (!upload) return;
    try {
      const res = await confirmMut.mutateAsync({
        mapping: effectiveMapping,
        upsertKey: upsertKey || undefined,
        duplicateStrategy: strategy,
      });
      setJobId(res.jobId);
      setStep('done');
    } catch (e) {
      toast.error(t('toast.confirmFailed'), (e as Error).message);
    }
  }

  function reset() {
    setStep('select');
    setEntityDef(null);
    setLevel('SINGLE');
    setTemplate(null);
    setEncoding('utf-8');
    setStrategy('skip');
    setUpsertKey('');
    setParentFile(null);
    setChildFile(null);
    setUpload(null);
    setMapping({});
    setJobId(null);
    setValidateJobId(null);
    setSkipToPreview(false);
  }

  return (
    <main style={fullWidthPage}>
      <div className="flex flex-col gap-6">
        <header
          className="flex flex-col gap-1"
          style={{ paddingBottom: 16, borderBottom: '1px solid var(--color-border)' }}
        >
          <p style={{ margin: 0, color: 'var(--color-muted)', fontSize: 13 }}>
            <Link href="/admin">Admin</Link> / {t('breadcrumb')}
            {urlEntityType && <span> · {urlEntityType}</span>}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>{t('title')}</h1>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>{t('subtitle')}</p>
            </div>
            <div className="flex gap-2">
              <Link href="/admin/import/history">
                <Button type="button" label={t('nav.history')} icon="pi pi-history" size="small" outlined />
              </Link>
              <Link href="/admin/import/templates">
                <Button type="button" label={t('nav.templates')} icon="pi pi-bookmark" size="small" outlined />
              </Link>
            </div>
          </div>
        </header>

        <ImportWizard step={step} onStepChange={setStep}>
          {step === 'select' && (
            <SelectStep
              entityDef={entityDef}
              level={level}
              onEntityChange={setEntityDef}
              onLevelChange={setLevel}
              template={template}
              onTemplateChange={setTemplate}
              onNext={() => setStep('upload')}
              entities={tables.data?.entities ?? []}
              loading={tables.isLoading}
            />
          )}

          {step === 'upload' && entityDef && (
            <UploadStep
              entityDef={entityDef}
              level={level}
              encoding={encoding}
              onEncodingChange={setEncoding}
              parentFile={parentFile}
              childFile={childFile}
              onParentFile={setParentFile}
              onChildFile={setChildFile}
              skipToPreview={skipToPreview}
              onSkipToPreviewChange={setSkipToPreview}
              onBack={() => setStep('select')}
              onSubmit={handleUpload}
              busy={uploadMut.isPending}
            />
          )}

          {step === 'mapping' && upload && entityDef && (
            <MappingStep
              upload={upload}
              entityDef={entityDef}
              mapping={effectiveMapping}
              onMappingChange={setFieldMapping}
              strategy={strategy}
              onStrategyChange={setStrategy}
              upsertKey={upsertKey}
              onUpsertKeyChange={setUpsertKey}
              uniqueFields={uniqueFields}
              validation={batchQ.data?.batch?.validationStatus ?? null}
              validationErrors={batchQ.data?.batch?.validationErrors ?? null}
              validating={validateMut.isPending || Boolean(validateJobId && !validateJob.done)}
              onValidate={handleValidate}
              onBack={() => setStep('upload')}
              onPreview={() => setStep('preview')}
              onConfirm={handleConfirm}
              confirming={confirmMut.isPending}
            />
          )}

          {step === 'preview' && upload && (
            <PreviewStep
              upload={upload}
              rows={(batchQ.data?.rows ?? []).map((r) => ({
                rowIndex: r.rowIndex,
                status: r.status,
                operation: r.operation,
                fieldErrors: r.fieldErrors,
                data: r.rawData
                  ? Object.fromEntries(Object.entries(r.rawData).map(([k, v]) => [k, String(v ?? '')]))
                  : r.diffJson
                  ? Object.fromEntries(
                      Object.entries(r.diffJson as Record<string, { from: unknown; to: unknown }>).map(([k, v]) => [k, String(v.to ?? '')]),
                    )
                  : {},
                diff: (r.diffJson as Record<string, { from: unknown; to: unknown }>) ?? undefined,
              })) as ImportPreviewRow[]}
              diffs={diffQ.data?.diffs ?? []}
              qualityData={quality.data ?? null}
              qualityLoading={quality.isPending}
              qualityError={quality.isError ? (quality.error as Error).message : null}
              onQuality={() => quality.mutate()}
              explainData={explainer.data ?? null}
              explainLoading={explainer.isPending}
              explainError={explainer.isError ? (explainer.error as Error).message : null}
              onExplain={() => explainer.mutate()}
              onBack={() => setStep('mapping')}
              onConfirm={handleConfirm}
              confirming={confirmMut.isPending}
              batchStatus={batchQ.data?.batch?.status ?? null}
              validationStatus={batchQ.data?.batch?.validationStatus ?? null}
              totalRows={upload.totalRows}
            />
          )}

          {step === 'done' && upload && (
            <DoneStep
              batchId={upload.batchId}
              jobId={jobId}
              entityTypeLabel={entityDef?.label ?? upload.entityType}
              progress={exec.progress}
              done={exec.done}
              doneResult={batchQ.data?.batch ?? null}
              onHistory={() => router.push(`/admin/import/history/${upload.batchId}`)}
              onReset={reset}
            />
          )}
        </ImportWizard>
      </div>
    </main>
  );
}

function SelectStep({
  entityDef,
  level,
  onEntityChange,
  onLevelChange,
  template,
  onTemplateChange,
  onNext,
  entities,
  loading,
}: {
  entityDef: ImportEntityDef | null;
  level: ImportLevel;
  onEntityChange: (e: ImportEntityDef) => void;
  onLevelChange: (l: ImportLevel) => void;
  template: ImportTemplate | null;
  onTemplateChange: (t: ImportTemplate | null) => void;
  onNext: () => void;
  entities: ImportEntityDef[];
  loading: boolean;
}) {
  const t = useTranslations('dashboardPages.adminImport');
  return (
    <section className="flex flex-col gap-4">
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t('stepSelect.title')}</h2>
      {loading && <p style={{ color: 'var(--color-muted)' }}>{t('loadingTables')}</p>}
      {!loading && entities.length === 0 && (
        <p style={{ color: 'var(--color-muted)' }}>{t('noTablesDesc')}</p>
      )}
      <div className="flex flex-col gap-2">
        {entities.map((entity) => (
          <EntityCard
            key={entity.entityType}
            entity={entity}
            selected={entityDef?.entityType === entity.entityType}
            level={level}
            onSelect={() => onEntityChange(entity)}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <LevelToggle value={level} onChange={onLevelChange} />
        {entityDef && (
          <div style={{ flex: 1, minWidth: 280 }}>
            <TemplatePicker entityType={entityDef.entityType} value={template} onChange={onTemplateChange} />
          </div>
        )}
      </div>
      <div className="flex justify-end">
        <Button
          type="button"
          label={t('stepSelect.continue')}
          icon="pi pi-arrow-right"
          iconPos="right"
          disabled={!entityDef}
          onClick={onNext}
        />
      </div>
    </section>
  );
}

function EntityCard({
  entity,
  selected,
  level,
  onSelect,
}: {
  entity: ImportEntityDef;
  selected: boolean;
  level: ImportLevel;
  onSelect: () => void;
}) {
  const t = useTranslations('dashboardPages.adminImport');

  const childPairs = level === 'MULTI'
    ? IMPORT_PARENT_CHILD_PAIRS.filter((p) => p.parent.entityType === entity.entityType)
    : [];

  return (
    <div
      onClick={onSelect}
      className="flex items-center"
      style={{
        padding: '12px 16px',
        border: `1px solid ${selected ? 'var(--color-primary)' : 'var(--color-border)'}`,
        borderRadius: 'var(--radius)',
        cursor: 'pointer',
        background: selected ? 'var(--color-primary-bg, #eff6ff)' : 'var(--color-bg)',
      }}
    >
      <div className="flex items-center" style={{ flex: 1, gap: 10 }}>
        <i
          className={selected ? 'pi pi-check-circle' : 'pi pi-circle'}
          style={{ color: selected ? 'var(--color-primary)' : 'var(--color-muted)' }}
        />
        <div className="flex flex-col">
          <span style={{ fontWeight: 600, fontSize: 14 }}>{entity.label}</span>
          {entity.description && (
            <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{entity.description}</span>
          )}
        </div>
      </div>
      <div className="flex items-center" style={{ gap: 8 }}>
        <a
          href={sampleCsvUrl(entity.entityType)}
          download
          onClick={(e) => e.stopPropagation()}
          style={{
            background: 'transparent',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius)',
            padding: '5px 12px',
            fontSize: 12,
            color: 'var(--color-muted)',
            textDecoration: 'none',
          }}
        >
          {t('downloadCsv')}
        </a>
        {childPairs.map((pair) => (
          <a
            key={pair.child.entityType}
            href={sampleMultiCsvUrl(entity.entityType, pair.child.entityType)}
            download
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'transparent',
              border: '1px solid var(--color-primary)',
              borderRadius: 'var(--radius)',
              padding: '5px 12px',
              fontSize: 12,
              color: 'var(--color-primary)',
              textDecoration: 'none',
            }}
            title={pair.label}
          >
            {t('downloadMultiCsv', { child: pair.child.label })}
          </a>
        ))}
      </div>
    </div>
  );
}

function LevelToggle({ value, onChange }: { value: ImportLevel; onChange: (l: ImportLevel) => void }) {
  const t = useTranslations('dashboardPages.adminImport');
  return (
    <div className="flex flex-col gap-1">
      <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-muted)' }}>{t('levelToggle.label')}</label>
      <div className="flex items-center" style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
        {(['SINGLE', 'MULTI'] as ImportLevel[]).map((lvl) => (
          <button
            key={lvl}
            type="button"
            onClick={() => onChange(lvl)}
            style={{
              padding: '6px 14px',
              fontSize: 13,
              border: 'none',
              background: value === lvl ? 'var(--color-primary)' : 'transparent',
              color: value === lvl ? 'var(--color-primary-fg)' : 'var(--color-fg)',
              cursor: 'pointer',
            }}
          >
            {t(`levelToggle.${lvl.toLowerCase()}`)}
          </button>
        ))}
      </div>
    </div>
  );
}

function UploadStep({
  entityDef,
  level,
  encoding,
  onEncodingChange,
  parentFile,
  childFile,
  onParentFile,
  onChildFile,
  skipToPreview,
  onSkipToPreviewChange,
  onBack,
  onSubmit,
  busy,
}: {
  entityDef: ImportEntityDef;
  level: ImportLevel;
  encoding: FileEncoding;
  onEncodingChange: (e: FileEncoding) => void;
  parentFile: File | null;
  childFile: File | null;
  onParentFile: (f: File | null) => void;
  onChildFile: (f: File | null) => void;
  skipToPreview: boolean;
  onSkipToPreviewChange: (s: boolean) => void;
  onBack: () => void;
  onSubmit: () => void;
  busy: boolean;
}) {
  const t = useTranslations('dashboardPages.adminImport');
  const toast = useToast();
  const [childError, setChildError] = useState<string | null>(null);
  return (
    <section className="flex flex-col gap-4">
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
        {t('stepUpload.title', { entity: entityDef.label })}
      </h2>
      <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>{t('stepUpload.desc')}</p>
      <div className="flex flex-wrap items-end gap-3">
        <EncodingSelector value={encoding} onChange={onEncodingChange} />
        <div className="flex items-center gap-2">
          <Checkbox
            inputId="skipToPreview"
            checked={skipToPreview}
            onChange={(e) => onSkipToPreviewChange(Boolean(e.checked))}
          />
          <label htmlFor="skipToPreview" style={{ fontSize: 13 }}>
            {t('stepUpload.skipToPreview')}
          </label>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span style={{ fontSize: 13, fontWeight: 500 }}>
          {level === 'MULTI' ? t('stepUpload.parentFile') : t('stepUpload.file')}
        </span>
        <ImportDropzone
          multiple={false}
          accept=".csv,.xlsx"
          maxFiles={1}
          onFiles={(files) => onParentFile(files[0] ?? null)}
          onError={(m) => toast.error(m)}
        />
        {parentFile && (
          <div className="flex items-center justify-between" style={{ fontSize: 12, color: 'var(--color-muted)' }}>
            <span>
              {parentFile.name} · {(parentFile.size / 1024).toFixed(1)} KB
            </span>
            <Button type="button" icon="pi pi-times" text size="small" onClick={() => onParentFile(null)} />
          </div>
        )}
      </div>
      {level === 'MULTI' && (
        <div className="flex flex-col gap-2">
          <span style={{ fontSize: 13, fontWeight: 500 }}>{t('stepUpload.childFile')}</span>
          <ImportDropzone
            multiple={false}
            accept=".csv,.xlsx"
            maxFiles={1}
            onFiles={(files) => {
              setChildError(null);
              onChildFile(files[0] ?? null);
            }}
            onError={(m) => setChildError(m)}
          />
          {childError && <p style={{ color: 'var(--color-danger, #dc2626)', fontSize: 12 }}>{childError}</p>}
          {childFile && (
            <div className="flex items-center justify-between" style={{ fontSize: 12, color: 'var(--color-muted)' }}>
              <span>
                {childFile.name} · {(childFile.size / 1024).toFixed(1)} KB
              </span>
              <Button type="button" icon="pi pi-times" text size="small" onClick={() => onChildFile(null)} />
            </div>
          )}
        </div>
      )}
      <div className="flex justify-between">
        <Button type="button" label={t('back')} severity="secondary" outlined onClick={onBack} />
        <Button
          type="button"
          label={busy ? t('uploading') : t('uploadAndDetect')}
          icon="pi pi-cloud-upload"
          disabled={!parentFile || (level === 'MULTI' && !childFile) || busy}
          loading={busy}
          onClick={onSubmit}
        />
      </div>
    </section>
  );
}

function MappingStep({
  upload,
  entityDef,
  mapping,
  onMappingChange,
  strategy,
  onStrategyChange,
  upsertKey,
  onUpsertKeyChange,
  uniqueFields,
  validation,
  validationErrors,
  validating,
  onValidate,
  onBack,
  onPreview,
  onConfirm,
  confirming,
}: {
  upload: UploadBatchResult;
  entityDef: ImportEntityDef;
  mapping: Record<string, string>;
  onMappingChange: (field: string, col: string) => void;
  strategy: DuplicateStrategy;
  onStrategyChange: (s: DuplicateStrategy) => void;
  upsertKey: string;
  onUpsertKeyChange: (k: string) => void;
  uniqueFields: Array<{ name: string; label: string }>;
  validation: 'PENDING' | 'VALIDATED' | 'FAILED' | null;
  validationErrors: Array<{ field: string; message: string; code: string }> | null;
  validating: boolean;
  onValidate: () => void;
  onBack: () => void;
  onPreview: () => void;
  onConfirm: () => void;
  confirming: boolean;
}) {
  const t = useTranslations('dashboardPages.adminImport');
  return (
    <section className="flex flex-col gap-4">
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t('stepMapping.title')}</h2>
      <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>{t('stepMapping.desc')}</p>
      <div className="flex flex-wrap items-end gap-4">
        <StrategySelector value={strategy} onChange={onStrategyChange} />
        {uniqueFields.length > 0 && (
          <div className="flex flex-col gap-1" style={{ minWidth: 200 }}>
            <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-muted)' }}>{t('mapping.upsertKeyLabel')}</label>
            <Dropdown
              value={upsertKey}
              options={[
                { label: t('mapping.noUpsert'), value: '' },
                ...uniqueFields.map((f) => ({ label: `${f.label} (${f.name})`, value: f.name })),
              ]}
              optionLabel="label"
              optionValue="value"
              onChange={(e) => onUpsertKeyChange(e.value)}
            />
            <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{t('mapping.upsertKeyDesc')}</span>
          </div>
        )}
      </div>
      <div
        className="flex flex-col gap-2"
        style={{
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius)',
          padding: 12,
          maxHeight: 320,
          overflowY: 'auto',
        }}
      >
        {entityDef.fields.map((field) => (
          <div
            key={field.name}
            className="flex items-center"
            style={{ gap: 12, fontSize: 14, padding: '6px 0', borderBottom: '1px solid var(--color-border)' }}
          >
            <span style={{ width: 160, fontWeight: 500, fontFamily: 'monospace', fontSize: 13 }}>
              {field.name}
              {field.required && <span style={{ color: 'var(--color-danger, #dc2626)', marginLeft: 4 }}>*</span>}
            </span>
            <span style={{ color: 'var(--color-muted)' }}>←</span>
            <Dropdown
              value={mapping[field.name] ?? ''}
              options={[{ label: t('skipField'), value: '' }, ...upload.columns.map((c) => ({ label: c, value: c }))]}
              optionLabel="label"
              optionValue="value"
              onChange={(e) => onMappingChange(field.name, e.value)}
              style={{ flex: 1 }}
            />
            {field.helpText && (
              <span style={{ fontSize: 11, color: 'var(--color-muted)' }} title={field.helpText}>
                <i className="pi pi-info-circle" />
              </span>
            )}
          </div>
        ))}
      </div>
      {validation === 'VALIDATED' && (
        <div
          style={{ background: '#d1fae5', color: '#065f46', padding: '8px 12px', borderRadius: 'var(--radius)', fontSize: 13 }}
        >
          {t('mapping.validationPassed')}
        </div>
      )}
      {validation === 'FAILED' && validationErrors && validationErrors.length > 0 && (
        <div style={{ background: '#fee2e2', color: '#991b1b', padding: '8px 12px', borderRadius: 'var(--radius)', fontSize: 13 }}>
          <strong>{t('mapping.validationFailed')}</strong>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {validationErrors.slice(0, 5).map((e, i) => (
              <li key={i}>
                {e.field}: {e.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex justify-between">
        <Button type="button" label={t('back')} severity="secondary" outlined onClick={onBack} />
        <div className="flex gap-2">
          <Button
            type="button"
            label={validating ? t('mapping.validating') : t('mapping.validate')}
            icon="pi pi-check-circle"
            severity="secondary"
            outlined
            loading={validating}
            onClick={onValidate}
          />
          <Button type="button" label={t('mapping.preview')} icon="pi pi-eye" outlined onClick={onPreview} />
          <Button
            type="button"
            label={confirming ? t('submitting') : t('confirmImport')}
            icon="pi pi-check"
            loading={confirming}
            onClick={onConfirm}
          />
        </div>
      </div>
    </section>
  );
}

function PreviewStep({
  upload,
  rows,
  diffs,
  qualityData,
  qualityLoading,
  qualityError,
  onQuality,
  explainData,
  explainLoading,
  validationStatus,
  explainError,
  onExplain,
  onBack,
  onConfirm,
  confirming,
  batchStatus,
  totalRows,
}: {
  upload: UploadBatchResult;
  rows: ImportPreviewRow[];
  diffs: Array<{ rowIndex: number; diff: Record<string, { from: unknown; to: unknown }> }>;
  qualityData: import('@ga10/shared/schemas/import-registry').DataImportQualityReport | null;
  qualityLoading: boolean;
  qualityError: string | null;
  onQuality: () => void;
  explainData: import('@ga10/shared/schemas/import-registry').DataImportErrorExplanation | null;
  explainLoading: boolean;
  explainError: string | null;
  onExplain: () => void;
  onBack: () => void;
  onConfirm: () => void;
  confirming: boolean;
  batchStatus: string | null;
  validationStatus: string | null;
  totalRows: number;
}) {
  const t = useTranslations('dashboardPages.adminImport');
  const enrichedRows: ImportPreviewRow[] = rows.length > 0
    ? rows
    : upload.previewRows.map((row, i) => ({
        rowIndex: i,
        status: 'PENDING',
        data: row,
        diff: diffs.find((d) => d.rowIndex === i)?.diff,
      }));

  return (
    <section className="flex flex-col gap-4">
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t('stepPreview.title')}</h2>
      <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>
        {t('stepPreview.totalRows', { count: totalRows })}
      </p>
      {batchStatus && (
        <p style={{ fontSize: 12, color: 'var(--color-muted)', margin: 0 }}>
          {validationStatus
            ? t('stepPreview.validationStatus', {
                validation: t(`status.${validationStatus.toLowerCase()}` as 'status.validated'),
              })
            : t('stepPreview.batchStatus', { status: batchStatus })}
        </p>
      )}
      <div className="grid gap-4" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' }}>
        <QualityReportPanel
          report={qualityData}
          loading={qualityLoading}
          error={qualityError}
          onRefresh={onQuality}
        />
        <ImportErrorPanel
          explanation={explainData}
          loading={explainLoading}
          error={explainError}
          onRefresh={onExplain}
        />
      </div>
      <ImportPreviewTable
        rows={enrichedRows}
        columns={upload.columns}
        showDiff={diffs.length > 0}
        pageSize={20}
      />
      <div className="flex justify-between">
        <Button type="button" label={t('back')} severity="secondary" outlined onClick={onBack} />
        <Button
          type="button"
          label={confirming ? t('submitting') : t('confirmImport')}
          icon="pi pi-check"
          loading={confirming}
          onClick={onConfirm}
        />
      </div>
    </section>
  );
}

function DoneStep({
  batchId,
  jobId,
  entityTypeLabel,
  progress,
  done,
  doneResult,
  onHistory,
  onReset,
}: {
  batchId: string;
  jobId: string | null;
  entityTypeLabel: string;
  progress: { processed: number; total: number; rate?: number; etaSeconds?: number } | null;
  done: { result?: unknown; error?: string } | null;
  doneResult: {
    status: string;
    importedCount: number;
    failedCount: number;
    totalRows: number;
  } | null;
  onHistory: () => void;
  onReset: () => void;
}) {
  const t = useTranslations('dashboardPages.adminImport');
  const result = doneResult;
  const isDone = result?.status === 'DONE' || result?.status === 'PARTIAL' || result?.status === 'FAILED';

  return (
    <section className="flex flex-col gap-4">
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t('stepDone.title')}</h2>
      {jobId && !isDone && (
        <div className="flex flex-col gap-3">
          <p style={{ fontSize: 13, color: 'var(--color-muted)', margin: 0 }}>
            {t('inProgress')} · {t('jobRunning', { jobId, entityType: entityTypeLabel })}
          </p>
          {progress ? (
            <ImportProgressBar
              processed={progress.processed}
              total={progress.total}
              rate={progress.rate}
              etaSeconds={progress.etaSeconds}
            />
          ) : (
            <div className="flex items-center gap-2" style={{ color: 'var(--color-muted)', fontSize: 13 }}>
              <i className="pi pi-spin pi-spinner" />
              {t('stepDone.waitingProgress')}
            </div>
          )}
        </div>
      )}
      {done?.error && (
        <p style={{ color: 'var(--color-danger, #dc2626)', fontSize: 13 }}>{t('stepDone.jobError', { error: done.error })}</p>
      )}
      {isDone && result && (
        <div
          className="flex flex-col gap-2"
          style={{
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius)',
            padding: '14px 16px',
            background: 'var(--color-bg)',
          }}
        >
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
            {result.status === 'FAILED' ? t('importFailed') : t('importComplete')}
          </h3>
          <div className="flex flex-wrap gap-4" style={{ fontSize: 13 }}>
            <span>{t('totalRowsResult', { count: result.totalRows })}</span>
            <span style={{ color: '#065f46' }}>{t('createdCount', { count: result.importedCount })}</span>
            <span style={{ color: 'var(--color-danger, #dc2626)' }}>{t('failedCount', { count: result.failedCount })}</span>
          </div>
          <p style={{ fontSize: 12, color: 'var(--color-muted)', margin: 0 }}>
            {t('batchId')}: <code>{batchId}</code>
          </p>
        </div>
      )}
      <div className="flex justify-end gap-2">
        {isDone && (
          <Button type="button" label={t('stepDone.viewDetail')} icon="pi pi-external-link" outlined onClick={onHistory} />
        )}
        <Button type="button" label={t('importAnotherFile')} icon="pi pi-refresh" onClick={onReset} />
      </div>
    </section>
  );
}
