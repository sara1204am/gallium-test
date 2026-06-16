'use client';

// `OfficeRelations` — tabbed "Relaciones" section for the office detail page.
// One tab per entity linked by officeId (users / contacts / documents /
// beneficiaries). Each tab lazy-loads a paginated table on demand (cursor-based
// "load more"), reusing the office read ACL + per-entity read permission
// enforced server-side. Counts come from the shared ['office-stats', id] query
// (deduped with OfficeStats). Controlled `active` tab so the Statistics cards
// can deep-link into a tab.

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  getOfficeRelations,
  getOfficeStats,
  type OfficeRelationEntity,
} from '@/lib/api/office';
import { ApiError } from '@/lib/api/client';

const ENTITIES: OfficeRelationEntity[] = ['users', 'contacts', 'documents', 'beneficiaries'];

const ENTITY_META: Record<
  OfficeRelationEntity,
  { icon: string; accent: string; statLabel: string; cols: [string, string, string] }
> = {
  users: { icon: 'pi pi-user', accent: '#f59e0b', statLabel: 'stats.users', cols: ['relations.colName', 'relations.colEmail', 'relations.colRole'] },
  contacts: { icon: 'pi pi-id-card', accent: '#10b981', statLabel: 'stats.contacts', cols: ['relations.colName', 'relations.colEmail', 'relations.colOrganization'] },
  documents: { icon: 'pi pi-file', accent: '#8b5cf6', statLabel: 'stats.documents', cols: ['relations.colName', 'relations.colCategory', 'relations.colDate'] },
  beneficiaries: { icon: 'pi pi-heart', accent: '#3b82f6', statLabel: 'stats.beneficiaries', cols: ['relations.colName', 'relations.colEmail', 'relations.colStatus'] },
};

export function OfficeRelations({
  officeId,
  active,
  onActiveChange,
}: {
  officeId: string;
  active: OfficeRelationEntity;
  onActiveChange: (entity: OfficeRelationEntity) => void;
}) {
  const t = useTranslations('dashboardPages.offices');

  const statsQuery = useQuery({
    queryKey: ['office-stats', officeId],
    queryFn: () => getOfficeStats(officeId),
  });
  const counts = statsQuery.data;
  const countOf = (e: OfficeRelationEntity): number | null => {
    if (!counts) return null;
    return e === 'users' ? counts.userCount
      : e === 'contacts' ? counts.contactCount
      : e === 'documents' ? counts.documentCount
      : counts.beneficiaryCount;
  };

  const query = useInfiniteQuery({
    queryKey: ['office-relations', officeId, active],
    queryFn: ({ pageParam }) =>
      getOfficeRelations(officeId, active, { cursor: pageParam as string | undefined, limit: 10 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const rows = query.data?.pages.flatMap((p) => p.rows) ?? [];
  const meta = ENTITY_META[active];
  const denied = query.error instanceof ApiError && query.error.status === 403;

  return (
    <section className="det-card" style={{ marginTop: 16 }}>
      <div className="det-card-hdr">
        <span className="det-card-hdr-title">
          <i className="pi pi-sitemap" aria-hidden="true" />
          {t('relations.title')}
        </span>
      </div>

      {/* Tabs */}
      <div style={S.tabs} role="tablist">
        {ENTITIES.map((e) => {
          const m = ENTITY_META[e];
          const isActive = e === active;
          const c = countOf(e);
          return (
            <button
              key={e}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onActiveChange(e)}
              style={{ ...S.tab, ...(isActive ? { ...S.tabActive, boxShadow: `inset 0 -2px 0 ${m.accent}`, color: m.accent } : {}) }}
            >
              <i className={m.icon} style={{ fontSize: 13 }} />
              {t(m.statLabel)}
              {c !== null && <span style={{ ...S.tabCount, ...(isActive ? { background: m.accent, color: '#fff' } : {}) }}>{c}</span>}
            </button>
          );
        })}
      </div>

      <div className="det-card-body">
        {denied ? (
          <div style={S.empty}>
            <i className="pi pi-lock" style={{ fontSize: 22 }} />
            <span>{t('relations.denied')}</span>
          </div>
        ) : query.isLoading ? (
          <div style={S.empty}>
            <i className="pi pi-spin pi-spinner" style={{ fontSize: 22 }} />
          </div>
        ) : rows.length === 0 ? (
          <div style={S.empty}>
            <i className="pi pi-inbox" style={{ fontSize: 22 }} />
            <span>{t('relations.empty')}</span>
          </div>
        ) : (
          <>
            <table style={S.table}>
              <thead>
                <tr>
                  {meta.cols.map((col) => (
                    <th key={col} style={S.th}>{t(col)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} style={S.tr}>
                    <td style={{ ...S.td, fontWeight: 500, color: '#0f172a' }}>{r.primary}</td>
                    <td style={S.td}>{r.secondary || '—'}</td>
                    <td style={S.td}>
                      {active === 'documents' && r.tertiary
                        ? new Date(r.tertiary).toLocaleDateString()
                        : r.tertiary || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {query.hasNextPage && (
              <button
                type="button"
                style={S.loadMore}
                disabled={query.isFetchingNextPage}
                onClick={() => query.fetchNextPage()}
              >
                {query.isFetchingNextPage ? t('relations.loading') : t('relations.loadMore')}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}

const S: Record<string, React.CSSProperties> = {
  tabs: { display: 'flex', gap: 2, padding: '0 12px', borderBottom: '1px solid #f1f5f9', flexWrap: 'wrap' },
  tab: {
    // Active underline is drawn with an inset boxShadow (not a toggled
    // border-*) so we never mix the `border` shorthand with a border longhand
    // during rerender → no React shorthand/longhand-conflict warning.
    display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 12px', background: 'none',
    border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 500, color: '#64748b', fontFamily: 'inherit',
  },
  tabActive: { fontWeight: 600 },
  tabCount: {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 18, height: 18,
    padding: '0 5px', borderRadius: 9, background: '#e2e8f0', color: '#475569', fontSize: 11, fontWeight: 700,
  },
  empty: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '28px 12px', color: '#94a3b8', fontSize: 13 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  th: { textAlign: 'left', padding: '8px 10px', color: '#64748b', fontWeight: 600, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.3, borderBottom: '1px solid #f1f5f9' },
  tr: { borderBottom: '1px solid #f8fafc' },
  td: { padding: '8px 10px', color: '#475569', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 220 },
  loadMore: {
    margin: '10px auto 2px', display: 'block', background: '#f8fafc', border: '1px solid #e2e8f0',
    borderRadius: 7, padding: '7px 16px', fontSize: 12, fontWeight: 600, color: '#475569', cursor: 'pointer', fontFamily: 'inherit',
  },
};
