'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import type { Datasource, DatasourceType } from '@ga10/shared';

interface Props {
  datasource: Datasource;
  onSave: (ds: Datasource) => void;
  onCancel: () => void;
}

interface QueryMeta  { key: string; fields: string[] }
interface ModelMeta  { key: string; label: string; fields: string[] }

const TYPE_VALUES: DatasourceType[] = ['static', 'internal', 'prisma-query', 'rest-api', 'graphql'];

const DEFAULT_WHERE = '{\n  "softDelete": false\n}';
const DEFAULT_ORDERBY = '{ "createdAt": "desc" }';

export default function DatasourceEditor({ datasource, onSave, onCancel }: Props) {
  const t = useTranslations('reports.dataBuilder');

  const TYPE_OPTIONS: { value: DatasourceType; label: string }[] = [
    { value: 'static',       label: t('typeStatic') },
    { value: 'internal',     label: t('typeInternal') },
    { value: 'prisma-query', label: t('typePrismaQuery') },
    { value: 'rest-api',     label: t('typeRestApi') },
    { value: 'graphql',      label: t('typeGraphql') },
  ];
  const [name,       setName]       = useState(datasource.name ?? '');
  const [type,       setType]       = useState<DatasourceType>(datasource.type);
  const [nameTouched, setNameTouched] = useState(datasource.name !== undefined && datasource.name !== '');

  // ── internal ────────────────────────────────────────────────────────────────
  const [queryKey,       setQueryKey]       = useState(datasource.queryKey ?? '');
  const [queries,        setQueries]        = useState<QueryMeta[]>([]);
  const [queriesLoading, setQueriesLoading] = useState(false);

  // ── prisma-query ────────────────────────────────────────────────────────────
  const [model,        setModel]        = useState(datasource.model ?? '');
  const [whereStr,     setWhereStr]     = useState(
    datasource.where ? JSON.stringify(datasource.where, null, 2) : DEFAULT_WHERE,
  );
  const [selectStr,    setSelectStr]    = useState((datasource.select ?? []).join(', '));
  const [orderByStr,   setOrderByStr]   = useState(
    datasource.orderBy ? JSON.stringify(datasource.orderBy, null, 2) : DEFAULT_ORDERBY,
  );
  const [take,         setTake]         = useState(datasource.take ?? 200);
  const [models,       setModels]       = useState<ModelMeta[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [whereError,   setWhereError]   = useState<string | null>(null);
  const [orderByError, setOrderByError] = useState<string | null>(null);

  // ── rest-api / graphql ──────────────────────────────────────────────────────
  const [url,          setUrl]          = useState(datasource.url ?? '');
  const [graphqlQuery, setGraphqlQuery] = useState(datasource.graphqlQuery ?? '');
  const [restFields,   setRestFields]   = useState(
    (type === 'rest-api' || type === 'graphql') && datasource.fields
      ? datasource.fields.join(', ')
      : '',
  );

  // ── static ──────────────────────────────────────────────────────────────────
  const [staticData,    setStaticData]    = useState(
    datasource.data !== undefined ? JSON.stringify(datasource.data, null, 2) : '[]',
  );
  const [jsonError,     setJsonError]     = useState<string | null>(null);

  // ── sample data (non-static) ─────────────────────────────────────────────
  const [sampleDataStr,     setSampleDataStr]     = useState(
    datasource.sampleData !== undefined ? JSON.stringify(datasource.sampleData, null, 2) : '[]',
  );
  const [sampleJsonError,   setSampleJsonError]   = useState<string | null>(null);

  // ── fetch whitelisted queries ────────────────────────────────────────────
  useEffect(() => {
    if (type !== 'internal') return;
    setQueriesLoading(true);
    void fetch('/api/reports/queries', { credentials: 'include' })
      .then((r) => r.json() as Promise<{ queries: QueryMeta[] }>)
      .then(({ queries: q }) => setQueries(q))
      .catch(() => setQueries([]))
      .finally(() => setQueriesLoading(false));
  }, [type]);

  // ── fetch allowed Prisma models ──────────────────────────────────────────
  useEffect(() => {
    if (type !== 'prisma-query') return;
    setModelsLoading(true);
    void fetch('/api/reports/prisma-models', { credentials: 'include' })
      .then((r) => r.json() as Promise<{ models: ModelMeta[] }>)
      .then(({ models: m }) => setModels(m))
      .catch(() => setModels([]))
      .finally(() => setModelsLoading(false));
  }, [type]);

  function handleQueryKeyChange(key: string) {
    setQueryKey(key);
    if (!nameTouched && key) setName(key);
    const meta = queries.find((q) => q.key === key);
    if (meta && meta.fields.length > 0 && sampleDataStr === '[]') {
      setSampleDataStr(JSON.stringify([Object.fromEntries(meta.fields.map((f) => [f, '']))], null, 2));
    }
  }

  function handleModelChange(key: string) {
    setModel(key);
    if (!nameTouched && key) setName(key);
    const meta = models.find((m) => m.key === key);
    if (meta) {
      // Pre-fill select with all fields
      setSelectStr(meta.fields.join(', '));
      // Pre-fill sample data skeleton
      if (sampleDataStr === '[]') {
        setSampleDataStr(JSON.stringify([Object.fromEntries(meta.fields.map((f) => [f, '']))], null, 2));
      }
    }
  }

  function handleSave() {
    let data: unknown;
    let sampleData: unknown;
    let where: Record<string, unknown> | undefined;
    let orderBy: Record<string, 'asc' | 'desc'> | undefined;

    if (type === 'static') {
      try { data = JSON.parse(staticData); setJsonError(null); }
      catch { setJsonError(t('invalidJson')); return; }
    } else {
      try { sampleData = JSON.parse(sampleDataStr); setSampleJsonError(null); }
      catch { setSampleJsonError(t('invalidJsonSampleData')); return; }
    }

    if (type === 'prisma-query') {
      try { where = JSON.parse(whereStr) as Record<string, unknown>; setWhereError(null); }
      catch { setWhereError(t('invalidJsonWhere')); return; }
      if (orderByStr.trim()) {
        try { orderBy = JSON.parse(orderByStr) as Record<string, 'asc' | 'desc'>; setOrderByError(null); }
        catch { setOrderByError(t('invalidJsonOrderBy')); return; }
      }
    }

    const selectedMeta = type === 'internal'
      ? queries.find((q) => q.key === queryKey)
      : type === 'prisma-query'
        ? models.find((m) => m.key === model)
        : undefined;

    const select = type === 'prisma-query' && selectStr.trim()
      ? selectStr.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;

    const restFieldsParsed = (type === 'rest-api' || type === 'graphql') && restFields.trim()
      ? restFields.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;

    onSave({
      ...datasource,
      name:     name || undefined,
      type,
      // internal
      queryKey: type === 'internal' ? queryKey : undefined,
      // prisma-query
      model:    type === 'prisma-query' ? model : undefined,
      where:    type === 'prisma-query' ? where : undefined,
      select,
      orderBy:  type === 'prisma-query' ? orderBy : undefined,
      take:     type === 'prisma-query' ? take : undefined,
      // rest-api / graphql
      url:          (type === 'rest-api' || type === 'graphql') ? url : undefined,
      graphqlQuery: type === 'graphql' ? (graphqlQuery.trim() || undefined) : undefined,
      // static / non-static
      data:       type === 'static' ? data : undefined,
      sampleData: type !== 'static' ? sampleData : undefined,
      // fields: manual for rest/graphql; select list for prisma-query; meta for internal; preserve for static
      fields: (type === 'rest-api' || type === 'graphql')
        ? restFieldsParsed
        : type === 'prisma-query'
          ? (select && select.length > 0 ? select : selectedMeta?.fields)
          : type === 'static'
            ? datasource.fields
            : (selectedMeta ? selectedMeta.fields : undefined),
    });
  }

  const currentModelMeta = models.find((m) => m.key === model);

  return (
    <div className="space-y-4 rounded border border-[var(--color-border)] p-4">

      {/* Nombre */}
      <div>
        <label className="mb-1 block text-xs font-medium">{t('name')}</label>
        <input
          type="text"
          value={name}
          onChange={(e) => { setName(e.target.value); setNameTouched(true); }}
          placeholder={t('namePlaceholder')}
          className="w-full rounded border border-[var(--color-border)] px-2 py-1 text-sm bg-[var(--color-bg)]"
        />
      </div>

      {/* Tipo */}
      <div>
        <label className="mb-1 block text-xs font-medium">{t('type')}</label>
        <select
          value={type}
          onChange={(e) => setType(e.target.value as DatasourceType)}
          className="w-full rounded border border-[var(--color-border)] px-2 py-1 text-sm bg-[var(--color-bg)]"
        >
          {TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      </div>

      {/* ── Internal: query key dropdown ── */}
      {type === 'internal' && (
        <div>
          <label className="mb-1 block text-xs font-medium">{t('query')}</label>
          <Dropdown
            value={queryKey || null}
            options={queries.map((q) => ({ label: q.key, value: q.key }))}
            onChange={(e) => handleQueryKeyChange(e.value as string)}
            placeholder={queriesLoading ? t('loading') : t('selectQuery')}
            disabled={queriesLoading}
            className="w-full text-sm"
          />
          {queryKey && (
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              {t('key')} <code className="font-mono">{queryKey}</code>
            </p>
          )}
        </div>
      )}

      {/* ── Prisma query: model + where + select + orderBy + take ── */}
      {type === 'prisma-query' && (
        <div className="space-y-3">

          <div>
            <label className="mb-1 block text-xs font-medium">{t('model')}</label>
            <Dropdown
              value={model || null}
              options={models.map((m) => ({ label: `${m.label} (${m.key})`, value: m.key }))}
              onChange={(e) => handleModelChange(e.value as string)}
              placeholder={modelsLoading ? t('loadingModels') : t('selectModel')}
              disabled={modelsLoading}
              className="w-full text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">
              {t('where')} <span className="font-normal text-[var(--color-muted)]">{t('whereHint', { param: '{{param}}' })}</span>
            </label>
            <textarea
              value={whereStr}
              onChange={(e) => setWhereStr(e.target.value)}
              rows={5}
              spellCheck={false}
              className="w-full rounded border border-[var(--color-border)] px-2 py-1 font-mono text-xs"
            />
            {whereError && <p className="mt-1 text-xs text-[var(--color-danger)]">{whereError}</p>}
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              {t('example')} {'{"officeId":"{{officeId}}","softDelete":false}'}
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">
              {t('fieldsSelect')}
              <span className="ml-1 font-normal text-[var(--color-muted)]">{t('commaSeparated')}</span>
            </label>
            {currentModelMeta && (
              <p className="mb-1 text-xs text-[var(--color-muted)]">
                {t('available')} <span className="font-mono">{currentModelMeta.fields.join(', ')}</span>
              </p>
            )}
            <input
              type="text"
              value={selectStr}
              onChange={(e) => setSelectStr(e.target.value)}
              placeholder="id, firstName, lastName, status"
              className="w-full rounded border border-[var(--color-border)] px-2 py-1 text-sm bg-[var(--color-bg)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">
              {t('orderBy')} <span className="font-normal text-[var(--color-muted)]">{t('orderByHint')}</span>
            </label>
            <input
              type="text"
              value={orderByStr}
              onChange={(e) => setOrderByStr(e.target.value)}
              placeholder='{ "createdAt": "desc" }'
              className="w-full rounded border border-[var(--color-border)] px-2 py-1 text-sm font-mono bg-[var(--color-bg)]"
            />
            {orderByError && <p className="mt-1 text-xs text-[var(--color-danger)]">{orderByError}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">{t('rowLimit')}</label>
            <input
              type="number"
              min={1}
              max={1000}
              value={take}
              onChange={(e) => setTake(Math.min(1000, Math.max(1, Number(e.target.value))))}
              className="w-24 rounded border border-[var(--color-border)] px-2 py-1 text-sm bg-[var(--color-bg)]"
            />
            <span className="ml-2 text-xs text-[var(--color-muted)]">{t('max1000')}</span>
          </div>

        </div>
      )}

      {/* ── REST / GraphQL: URL + fields ── */}
      {(type === 'rest-api' || type === 'graphql') && (
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium">{t('url')}</label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://api.example.com/data/{{params.id}}"
              className="w-full rounded border border-[var(--color-border)] px-2 py-1 text-sm"
            />
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              {t('urlHintPrefix')} <code>{'{{params.id}}'}</code>. {t('urlHintSuffix')}
            </p>
          </div>
          {type === 'graphql' && (
            <div>
              <label className="mb-1 block text-xs font-medium">{t('graphqlQuery')}</label>
              <textarea
                value={graphqlQuery}
                onChange={(e) => setGraphqlQuery(e.target.value)}
                rows={5}
                spellCheck={false}
                placeholder={'query GetUsers($id: ID!) {\n  users(id: $id) {\n    id\n    name\n    email\n  }\n}'}
                className="w-full rounded border border-[var(--color-border)] px-2 py-1 font-mono text-xs bg-[var(--color-bg)]"
              />
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                {t('graphqlVariablesHint')}
              </p>
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium">
              {t('responseFields')}
              <span className="ml-1 font-normal text-[var(--color-muted)]">{t('commaSeparated')}</span>
            </label>
            <input
              type="text"
              value={restFields}
              onChange={(e) => setRestFields(e.target.value)}
              placeholder="id, firstName, lastName, status"
              className="w-full rounded border border-[var(--color-border)] px-2 py-1 text-sm bg-[var(--color-bg)]"
            />
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              {t('responseFieldsHint')}
            </p>
          </div>
        </div>
      )}

      {/* ── Static: JSON data ── */}
      {type === 'static' && (
        <div>
          <label className="mb-1 block text-xs font-medium">{t('jsonData')}</label>
          <textarea
            value={staticData}
            onChange={(e) => setStaticData(e.target.value)}
            rows={6}
            className="w-full rounded border border-[var(--color-border)] px-2 py-1 font-mono text-xs"
          />
          {jsonError && <p className="mt-1 text-xs text-[var(--color-danger)]">{jsonError}</p>}
        </div>
      )}

      {/* ── Sample data (all non-static) ── */}
      {type !== 'static' && (
        <div>
          <label className="mb-1 block text-xs font-medium">
            {t('sampleData')}{' '}
            <span className="font-normal text-[var(--color-muted)]">{t('sampleDataHint')}</span>
          </label>
          <textarea
            value={sampleDataStr}
            onChange={(e) => setSampleDataStr(e.target.value)}
            rows={5}
            placeholder='[{"id": "1", "firstName": "Juan", ...}]'
            className="w-full rounded border border-[var(--color-border)] px-2 py-1 font-mono text-xs"
          />
          {sampleJsonError && <p className="mt-1 text-xs text-[var(--color-danger)]">{sampleJsonError}</p>}
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            {t('sampleDataDescription')}
          </p>
        </div>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded border border-[var(--color-border)] px-3 py-1 text-xs hover:bg-[var(--color-surface)]"
        >
          {t('cancel')}
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="rounded bg-[var(--color-primary)] px-3 py-1 text-xs text-[var(--color-primary-fg)] hover:opacity-90"
        >
          {t('save')}
        </button>
      </div>
    </div>
  );
}
