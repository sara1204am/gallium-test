'use client';

// Dashboard Builder — Add Widget catalog.
// Faithful port of the prototype `AddWidgetModal` + `CatCard`: gradient AI
// banner, search, category chips (All / KPIs / Lists / Charts / Activity /
// Community), a built-in catalog grid with per-card live preview and an
// "Added" disabled state, and a Community section.
//
// Wave-5 extension points:
//  - `onGenerateAi`   — AI banner CTA (renders the banner only when provided).
//  - `communityWidgets` + `onAddCommunity` — when provided, the Community
//    category renders the shared widgets; when absent, the chip still shows but
//    the section is a "coming soon" empty state.

import { type ReactNode, useState } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import {
  DASHBOARD_CATALOG,
  DASHBOARD_CATEGORIES,
  WIDGET_TONES,
  type AiWidgetSpec,
  type WidgetCatalogEntry,
  type WidgetTone,
  type WidgetType,
} from '@ga10/shared';
import { Modal } from '../Modal';
import { ModalHead } from '../ModalHead';

/**
 * A community-shared widget entry. Mirrors the prototype's community shape;
 * Wave 5 (AI/Community) reuses this exact type.
 */
export interface CommunityWidget {
  id: string;
  name: string;
  author: string;
  /** Tone used for the author chip. */
  authorTone: string;
  /** Usage count across the team. */
  uses: number;
  /** Relative "shared X ago" string. */
  ago: string;
  /** The AI spec the community widget renders from. */
  spec: AiWidgetSpec;
}

export interface AddWidgetModalProps {
  visible: boolean;
  onHide: () => void;
  /** Add a built-in catalog widget. */
  onAdd: (type: WidgetType) => void;
  /** Widget types/ids already on the dashboard — rendered as "Added". */
  existingKeys?: Set<string>;
  /** Wave-5: AI banner CTA. Banner renders only when this is provided. */
  onGenerateAi?: () => void;
  /** Wave-5: community-shared widgets to render in the Community category. */
  communityWidgets?: CommunityWidget[];
  /** Wave-5: add a community widget. */
  onAddCommunity?: (widget: CommunityWidget) => void;
  /**
   * Per-card live preview. Supplied by the orchestrator to avoid importing the
   * in-flight widget renderers. Falls back to an empty preview when absent.
   */
  renderCatalogPreview?: (entry: WidgetCatalogEntry) => ReactNode;
  /** Per-card live preview for a community widget. */
  renderCommunityPreview?: (widget: CommunityWidget) => ReactNode;
}

const COMMUNITY = 'Community';

/** Icon-badge background/fg from the tone, mirroring the prototype `toneStyle`. */
function toneStyle(tone: string) {
  const palette = WIDGET_TONES[tone as WidgetTone] ?? WIDGET_TONES.blue;
  return { background: palette.bg, color: palette.fg };
}

const SEARCH_INPUT_STYLE = {
  border: 'none',
  outline: 'none',
  flex: 1,
  font: 'inherit',
  fontSize: 13,
  background: 'transparent',
  color: 'var(--g-text)',
  boxShadow: 'none',
  padding: 0,
} as const;

interface CatCardProps {
  name: string;
  sub: string;
  desc: string;
  tone: string;
  icon: string;
  added: boolean;
  ai?: boolean;
  preview: ReactNode;
  addLabel: string;
  addedLabel: string;
  onAdd: () => void;
}

function CatCard({
  name,
  sub,
  desc,
  tone,
  icon,
  added,
  ai,
  preview,
  addLabel,
  addedLabel,
  onAdd,
}: CatCardProps) {
  return (
    <div
      className={`cat-card${added ? ' is-added' : ''}`}
      onClick={added ? undefined : onAdd}
    >
      <div className="cat-card__head">
        <div className="cat-card__ic" style={toneStyle(tone)}>
          <i className={`pi ${icon}`} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="cat-card__name">
            {name}
            {ai && (
              <span className="ai-tag sm">
                <i className="pi pi-sparkles" />
                AI
              </span>
            )}
          </div>
          <div className="cat-card__cat">{sub}</div>
        </div>
        {added ? (
          <span className="cat-card__added">
            <i className="pi pi-check" />
            {addedLabel}
          </span>
        ) : (
          <span className="cat-card__add">
            <i className="pi pi-plus" />
            {addLabel}
          </span>
        )}
      </div>
      <div className="cat-card__preview">{preview}</div>
      <div className="cat-card__desc">{desc}</div>
    </div>
  );
}

export function AddWidgetModal({
  visible,
  onHide,
  onAdd,
  existingKeys,
  onGenerateAi,
  communityWidgets,
  onAddCommunity,
  renderCatalogPreview,
  renderCommunityPreview,
}: AddWidgetModalProps) {
  const t = useTranslations('dashboardPages.builder');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');

  const added = existingKeys ?? new Set<string>();
  const comm = communityWidgets ?? [];
  const ql = q.toLowerCase();
  const cats = [...DASHBOARD_CATEGORIES, COMMUNITY];

  const builtins = DASHBOARD_CATALOG.filter(
    (w) =>
      (cat === 'All' || w.cat === cat) &&
      (w.name.toLowerCase().includes(ql) || w.desc.toLowerCase().includes(ql)),
  );
  const communityList = comm.filter(
    (c) =>
      (cat === 'All' || cat === COMMUNITY) &&
      (c.name.toLowerCase().includes(ql) ||
        c.author.toLowerCase().includes(ql)),
  );

  const showBuiltins = cat !== COMMUNITY ? builtins : [];
  const total = showBuiltins.length + communityList.length;

  const catLabel = (c: string) =>
    c === 'All'
      ? t('addWidget.categories.all')
      : c === COMMUNITY
        ? t('addWidget.categories.community')
        : t(`addWidget.categories.${c.toLowerCase()}`);

  return (
    <Modal visible={visible} onHide={onHide} width={820}>
      <ModalHead
        icon="pi-plus"
        title={t('addWidget.title')}
        sub={t('addWidget.subtitle')}
        onClose={onHide}
      />
      <div className="modal__body" style={{ maxHeight: '74vh' }}>
        {onGenerateAi && (
          <button type="button" className="ai-banner" onClick={onGenerateAi}>
            <div className="ai-banner__orb">
              <i className="pi pi-sparkles" />
            </div>
            <div style={{ flex: 1, textAlign: 'left' }}>
              <div className="ai-banner__t">{t('addWidget.aiBanner.title')}</div>
              <div className="ai-banner__s">{t('addWidget.aiBanner.subtitle')}</div>
            </div>
            <span className="ai-banner__cta">
              {t('addWidget.aiBanner.cta')}
              <i className="pi pi-arrow-right" />
            </span>
          </button>
        )}

        <div
          style={{
            display: 'flex',
            gap: 12,
            margin: '16px 0 14px',
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          <div className="search" style={{ width: 260 }}>
            <i className="pi pi-search" />
            <InputText
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('addWidget.searchPlaceholder')}
              style={SEARCH_INPUT_STYLE}
            />
          </div>
          <div className="chips">
            {cats.map((c) => (
              <button
                key={c}
                type="button"
                className={`chip${cat === c ? ' active' : ''}`}
                onClick={() => setCat(c)}
              >
                {c === COMMUNITY && (
                  <i className="pi pi-users" style={{ fontSize: 11, marginRight: 5 }} />
                )}
                {catLabel(c)}
              </button>
            ))}
          </div>
        </div>

        {total === 0 ? (
          <div className="wstate" style={{ minHeight: 180 }}>
            <i className="pi pi-search" />
            <div className="wstate__title">{t('addWidget.empty.title')}</div>
            <div className="wstate__sub">
              {cat === COMMUNITY
                ? t('addWidget.empty.communitySub')
                : t('addWidget.empty.sub')}
            </div>
          </div>
        ) : (
          <>
            {showBuiltins.length > 0 && (
              <div className="catalog">
                {showBuiltins.map((w) => (
                  <CatCard
                    key={w.type}
                    name={w.name}
                    sub={`${w.cat} · ${w.kind.toUpperCase()}`}
                    desc={w.desc}
                    tone={w.tone}
                    icon={w.icon}
                    added={added.has(w.type)}
                    preview={renderCatalogPreview ? renderCatalogPreview(w) : null}
                    addLabel={t('addWidget.add')}
                    addedLabel={t('addWidget.added')}
                    onAdd={() => onAdd(w.type)}
                  />
                ))}
              </div>
            )}

            {communityList.length > 0 && (
              <>
                {cat === 'All' && (
                  <div className="catalog-divider">
                    <i className="pi pi-users" />
                    {t('addWidget.communityDivider')}
                  </div>
                )}
                <div className="catalog">
                  {communityList.map((c) => (
                    <CatCard
                      key={c.id}
                      name={c.name}
                      sub={t('addWidget.communityBy', {
                        author: c.author,
                        uses: c.uses ?? 0,
                      })}
                      desc={c.ago || t('addWidget.communityShared')}
                      tone={c.spec.tone}
                      icon={c.spec.icon}
                      ai
                      added={added.has(c.id)}
                      preview={
                        renderCommunityPreview ? renderCommunityPreview(c) : null
                      }
                      addLabel={t('addWidget.add')}
                      addedLabel={t('addWidget.added')}
                      onAdd={() => onAddCommunity?.(c)}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
