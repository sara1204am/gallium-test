'use client';

// Reports hub contextual guide. A "?" button in the hub header opens a rich
// AppDialog that is purely informational (no navigation links — those would be
// redundant with the hub's own nav cards, the same reason the "Descubre" cards
// were removed). The only action is launching the create wizard.
//
// Sections: (1) how a report is built, shown as a left-to-right FLOW;
// (2) the four data-source types and how each works (the important part — copy
// reused from `reports.wizard.dsTypes`, already translated in every locale);
// (3) distribution — subscriptions & broadcasting, given prominence; and
// (4) more features that live inside the designer and are easy to miss.
import { useState, type ReactElement } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';

interface Props {
  /** Opens the create-report wizard modal (state owned by the hub page). */
  onOpenWizard: () => void;
}

type DsKey = 'static' | 'internal' | 'prisma' | 'rest';

interface DsCard {
  key: DsKey;
  icon: string;
  color: string;
  bg: string;
  art: ReactElement;
}

// Small schematic illustrations, color-matched to each datasource type (same
// palette as WizardStepDsType). Inline so there is no asset pipeline.
function dsArt(color: string): Record<DsKey, ReactElement> {
  return {
    static: (
      <svg viewBox="0 0 120 56" width="100%" height="56" role="img" aria-hidden="true">
        <rect x="34" y="8" width="52" height="40" rx="4" fill="#fff" stroke={color} strokeWidth="2" />
        <text x="42" y="24" fontSize="13" fill={color} fontFamily="monospace">{'{ }'}</text>
        <rect x="42" y="30" width="36" height="3" rx="1.5" fill={color} opacity="0.5" />
        <rect x="42" y="37" width="28" height="3" rx="1.5" fill={color} opacity="0.3" />
      </svg>
    ),
    internal: (
      <svg viewBox="0 0 120 56" width="100%" height="56" role="img" aria-hidden="true">
        <rect x="30" y="10" width="40" height="14" rx="3" fill="#fff" stroke={color} strokeWidth="2" />
        <rect x="30" y="30" width="40" height="14" rx="3" fill="#fff" stroke={color} strokeWidth="2" />
        <circle cx="37" cy="17" r="2" fill={color} />
        <circle cx="37" cy="37" r="2" fill={color} />
        <path d="M80 16 l10 -4 l10 4 v8 c0 7 -6 11 -10 13 c-4 -2 -10 -6 -10 -13 z" fill={color} opacity="0.15" stroke={color} strokeWidth="2" />
        <path d="M85 25 l3 3 l6 -7" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
    prisma: (
      <svg viewBox="0 0 120 56" width="100%" height="56" role="img" aria-hidden="true">
        <ellipse cx="40" cy="14" rx="16" ry="5" fill="#fff" stroke={color} strokeWidth="2" />
        <path d="M24 14 v28 c0 3 7 5 16 5 s16 -2 16 -5 v-28" fill="#fff" stroke={color} strokeWidth="2" />
        <path d="M24 28 c0 3 7 5 16 5 s16 -2 16 -5" fill="none" stroke={color} strokeWidth="1.5" opacity="0.5" />
        <path d="M72 14 h28 l-10 12 v14 l-8 -4 v-10 z" fill={color} opacity="0.15" stroke={color} strokeWidth="2" strokeLinejoin="round" />
      </svg>
    ),
    rest: (
      <svg viewBox="0 0 120 56" width="100%" height="56" role="img" aria-hidden="true">
        <circle cx="60" cy="28" r="16" fill="#fff" stroke={color} strokeWidth="2" />
        <path d="M44 28 h32 M60 12 v32 M48 18 c8 6 16 6 24 0 M48 38 c8 -6 16 -6 24 0" fill="none" stroke={color} strokeWidth="1.5" opacity="0.6" />
        <path d="M16 22 h18 l-4 -4 M16 22 l4 4" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M104 34 h-18 l4 -4 M104 34 l-4 4" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  };
}

export function ReportsHubHelp({ onOpenWizard }: Props) {
  const t = useTranslations('reports.hub.help');
  const tw = useTranslations('reports.wizard');
  const [open, setOpen] = useState(false);

  const art = dsArt('currentColor');
  const dsCards: DsCard[] = [
    { key: 'static', icon: 'pi pi-database', color: '#7c3aed', bg: '#f5f3ff', art: art.static },
    { key: 'internal', icon: 'pi pi-server', color: '#0891b2', bg: '#ecfeff', art: art.internal },
    { key: 'prisma', icon: 'pi pi-table', color: '#0d9488', bg: '#f0fdfa', art: art.prisma },
    { key: 'rest', icon: 'pi pi-globe', color: '#d97706', bg: '#fffbeb', art: art.rest },
  ];

  // Creation flow steps (left-to-right).
  const flow = [
    { icon: 'pi pi-database', key: 'flowSource', color: '#7c3aed' },
    { icon: 'pi pi-table', key: 'flowColumns', color: '#0891b2' },
    { icon: 'pi pi-pencil', key: 'flowDesign', color: '#0d9488' },
    { icon: 'pi pi-send', key: 'flowDistribute', color: '#d97706' },
  ] as const;

  // Informational features (no navigation — just say where each lives).
  const features = [
    { icon: 'pi pi-sparkles', titleKey: 'featDocImport', descKey: 'featDocImportDesc', whereKey: 'featDocImportWhere' },
    { icon: 'pi pi-palette', titleKey: 'featCondFormat', descKey: 'featCondFormatDesc', whereKey: 'featCondFormatWhere' },
    { icon: 'pi pi-th-large', titleKey: 'featLayoutGallery', descKey: 'featLayoutGalleryDesc', whereKey: 'featLayoutGalleryWhere' },
    { icon: 'pi pi-link', titleKey: 'featApi', descKey: 'featApiDesc', whereKey: 'featApiWhere' },
  ] as const;

  return (
    <>
      <button type="button" className="rpt-help-btn" onClick={() => setOpen(true)} aria-label={t('aria')}>
        <i className="pi pi-question-circle" aria-hidden="true" />
        <span>{t('button')}</span>
      </button>

      <AppDialog
        visible={open}
        onHide={() => setOpen(false)}
        draggable={false}
        resizable={false}
        dismissableMask
        style={{ width: '92vw', maxWidth: 760 }}
        contentStyle={{ padding: 0, maxHeight: '78vh', overflowY: 'auto' }}
        header={
          <div className="rpt-help-head">
            <span className="rpt-help-head__icon"><i className="pi pi-compass" aria-hidden="true" /></span>
            <div>
              <div className="rpt-help-head__title">{t('title')}</div>
              <div className="rpt-help-head__sub">{t('subtitle')}</div>
            </div>
          </div>
        }
      >
        <div className="rpt-help">
          {/* ── 1. Creation flow ─────────────────────────────────────────── */}
          <section className="rpt-help-sec">
            <h3 className="rpt-help-sec__title">{t('createTitle')}</h3>
            <div className="rpt-help-flow">
              {flow.map((step, i) => (
                <div className="rpt-help-flow__item" key={step.key}>
                  <div className="rpt-help-flow__node">
                    <span className="rpt-help-flow__ic" style={{ background: `${step.color}14`, color: step.color }}>
                      <i className={step.icon} aria-hidden="true" />
                    </span>
                    <span className="rpt-help-flow__label">{t(step.key)}</span>
                  </div>
                  {i < flow.length - 1 && <i className="pi pi-chevron-right rpt-help-flow__conn" aria-hidden="true" />}
                </div>
              ))}
            </div>
            <button type="button" className="rpt-help-cta" onClick={() => { setOpen(false); onOpenWizard(); }}>
              <i className="pi pi-bolt" aria-hidden="true" />
              {t('openWizard')}
            </button>
          </section>

          {/* ── 2. Datasource types (the important part) ─────────────────── */}
          <section className="rpt-help-sec">
            <h3 className="rpt-help-sec__title">{t('dsTitle')}</h3>
            <p className="rpt-help-sec__sub">{t('dsSubtitle')}</p>
            <div className="rpt-help-ds">
              {dsCards.map((d) => (
                <div key={d.key} className="rpt-help-ds__card" style={{ borderColor: `${d.color}33` }}>
                  <div className="rpt-help-ds__art" style={{ background: d.bg, color: d.color }}>{d.art}</div>
                  <div className="rpt-help-ds__body">
                    <div className="rpt-help-ds__name">
                      <span className="rpt-help-ds__ic" style={{ background: d.bg, color: d.color }}>
                        <i className={d.icon} aria-hidden="true" />
                      </span>
                      <strong style={{ color: d.color }}>{tw(`dsTypes.${d.key}` as Parameters<typeof tw>[0])}</strong>
                    </div>
                    <p className="rpt-help-ds__how">{tw(`dsTypes.${d.key}Tooltip` as Parameters<typeof tw>[0])}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* ── 3. Distribution: subscriptions & broadcasting ────────────── */}
          <section className="rpt-help-sec">
            <h3 className="rpt-help-sec__title">{t('distTitle')}</h3>
            <div className="rpt-help-dist">
              <div className="rpt-help-dist__block" style={{ borderLeftColor: 'var(--color-primary)' }}>
                <span className="rpt-help-dist__ic" style={{ background: 'color-mix(in srgb, var(--color-primary) 12%, var(--color-surface))', color: 'var(--color-primary)' }}>
                  <i className="pi pi-clock" aria-hidden="true" />
                </span>
                <div>
                  <strong>{t('subsName')}</strong>
                  <p>{t('subsDesc')}</p>
                </div>
              </div>
              <div className="rpt-help-dist__block" style={{ borderLeftColor: 'var(--color-success)' }}>
                <span className="rpt-help-dist__ic" style={{ background: 'color-mix(in srgb, var(--color-success) 14%, var(--color-surface))', color: 'var(--color-success)' }}>
                  <i className="pi pi-send" aria-hidden="true" />
                </span>
                <div>
                  <strong>{t('bcastName')}</strong>
                  <p>{t('bcastDesc')}</p>
                </div>
              </div>
            </div>
          </section>

          {/* ── 4. More features (informational, no links) ───────────────── */}
          <section className="rpt-help-sec">
            <h3 className="rpt-help-sec__title">{t('hiddenTitle')}</h3>
            <p className="rpt-help-sec__sub">{t('hiddenSubtitle')}</p>
            <div className="rpt-help-feats">
              {features.map((f) => (
                <div key={f.titleKey} className="rpt-help-feat">
                  <span className="rpt-help-feat__ic"><i className={f.icon} aria-hidden="true" /></span>
                  <div className="rpt-help-feat__txt">
                    <strong>{t(f.titleKey)}</strong>
                    <span className="rpt-help-feat__desc">{t(f.descKey)}</span>
                    <span className="rpt-help-feat__where">
                      <i className="pi pi-map-marker" aria-hidden="true" /> {t('whereLabel')}: {t(f.whereKey)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </AppDialog>

      <style>{`
        /* Built on app theme tokens (globals.css) — tracks dark mode + presets.
           The per-datasource brand colors (purple/cyan/teal/amber) are passed
           inline and intentionally match WizardStepDsType. */
        .rpt-help-btn {
          display: inline-flex; align-items: center; gap: 7px;
          padding: 7px 14px; border-radius: 10px;
          background: var(--color-surface); border: 1px solid var(--color-border);
          color: var(--color-fg); font-size: 13px; font-weight: 600;
          cursor: pointer; transition: background 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
        }
        .rpt-help-btn:hover {
          background: color-mix(in srgb, var(--color-primary) 6%, var(--color-surface));
          border-color: color-mix(in srgb, var(--color-primary) 40%, var(--color-border));
          box-shadow: 0 2px 8px color-mix(in srgb, var(--color-primary) 12%, transparent);
        }
        .rpt-help-btn .pi { font-size: 15px; color: var(--color-primary); }

        .rpt-help-head { display: flex; align-items: center; gap: 12px; }
        .rpt-help-head__icon {
          width: 40px; height: 40px; border-radius: 11px; flex-shrink: 0;
          display: flex; align-items: center; justify-content: center;
          background: var(--color-primary); color: var(--color-primary-fg);
        }
        .rpt-help-head__icon .pi { font-size: 19px; }
        .rpt-help-head__title { font-size: 17px; font-weight: 700; color: var(--color-fg); }
        .rpt-help-head__sub { font-size: 12.5px; color: var(--color-muted); margin-top: 1px; }

        .rpt-help { padding: 8px 22px 24px; }
        .rpt-help-sec { margin-top: 24px; }
        .rpt-help-sec:first-child { margin-top: 12px; }
        .rpt-help-sec__title { font-size: 14px; font-weight: 700; color: var(--color-fg); margin: 0 0 4px; }
        .rpt-help-sec__sub { font-size: 12.5px; color: var(--color-muted); margin: 0 0 12px; line-height: 1.45; }

        /* 1. Flow */
        .rpt-help-flow {
          display: flex; align-items: stretch; gap: 4px;
          padding: 16px; border-radius: 14px; margin: 6px 0 12px;
          background: linear-gradient(135deg, var(--color-surface-2, var(--color-surface)), color-mix(in srgb, var(--color-primary) 7%, var(--color-surface)));
          border: 1px solid var(--color-border);
        }
        .rpt-help-flow__item { display: flex; align-items: center; flex: 1; min-width: 0; }
        .rpt-help-flow__node { display: flex; flex-direction: column; align-items: center; gap: 7px; flex: 1; text-align: center; }
        .rpt-help-flow__ic {
          width: 42px; height: 42px; border-radius: 12px;
          display: flex; align-items: center; justify-content: center;
          box-shadow: 0 1px 3px rgba(0,0,0,0.06);
        }
        .rpt-help-flow__ic .pi { font-size: 18px; }
        .rpt-help-flow__label { font-size: 11.5px; font-weight: 600; color: var(--color-fg); line-height: 1.2; }
        .rpt-help-flow__conn { color: var(--color-faint); font-size: 12px; margin: 0 2px; flex-shrink: 0; align-self: center; margin-bottom: 18px; }

        .rpt-help-cta {
          display: inline-flex; align-items: center; gap: 8px;
          padding: 9px 18px; border-radius: 10px; border: none; cursor: pointer;
          background: var(--color-primary); color: var(--color-primary-fg);
          font-size: 13px; font-weight: 600;
          transition: filter 150ms ease, transform 150ms ease, box-shadow 150ms ease;
        }
        .rpt-help-cta:hover { filter: brightness(1.06); transform: translateY(-1px); box-shadow: 0 6px 18px color-mix(in srgb, var(--color-primary) 30%, transparent); }
        .rpt-help-cta .pi { font-size: 14px; }

        /* 2. Datasource showcases */
        .rpt-help-ds { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
        .rpt-help-ds__card { border: 1px solid; border-radius: 13px; overflow: hidden; background: var(--color-surface); }
        .rpt-help-ds__art { padding: 4px 0; }
        .rpt-help-ds__body { padding: 12px 14px 14px; }
        .rpt-help-ds__name { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
        .rpt-help-ds__ic { width: 28px; height: 28px; border-radius: 8px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .rpt-help-ds__ic .pi { font-size: 14px; }
        .rpt-help-ds__name strong { font-size: 13.5px; }
        .rpt-help-ds__how { font-size: 12px; color: var(--color-muted); line-height: 1.5; margin: 0; }

        /* 3. Distribution */
        .rpt-help-dist { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
        .rpt-help-dist__block {
          display: flex; gap: 12px; padding: 14px 16px;
          border-radius: 12px; background: var(--color-surface-2, var(--color-surface));
          border: 1px solid var(--color-border); border-left: 3px solid;
        }
        .rpt-help-dist__ic {
          width: 38px; height: 38px; border-radius: 10px; flex-shrink: 0;
          display: flex; align-items: center; justify-content: center;
        }
        .rpt-help-dist__ic .pi { font-size: 17px; }
        .rpt-help-dist__block strong { font-size: 13.5px; color: var(--color-fg); }
        .rpt-help-dist__block p { font-size: 12px; color: var(--color-muted); line-height: 1.5; margin: 3px 0 0; }

        /* 4. More features (informational rows) */
        .rpt-help-feats { display: flex; flex-direction: column; gap: 8px; }
        .rpt-help-feat {
          display: flex; align-items: flex-start; gap: 12px; padding: 12px 14px;
          border-radius: 11px; background: var(--color-surface-2, var(--color-surface)); border: 1px solid var(--color-border);
        }
        .rpt-help-feat__ic {
          width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0;
          display: flex; align-items: center; justify-content: center;
          background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface)); color: var(--color-primary);
        }
        .rpt-help-feat__ic .pi { font-size: 16px; }
        .rpt-help-feat__txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
        .rpt-help-feat__txt strong { font-size: 13px; color: var(--color-fg); }
        .rpt-help-feat__desc { font-size: 11.5px; color: var(--color-muted); line-height: 1.4; }
        .rpt-help-feat__where { font-size: 11px; color: var(--color-faint); margin-top: 2px; display: inline-flex; align-items: center; gap: 4px; }
        .rpt-help-feat__where .pi { font-size: 11px; }

        @media (max-width: 640px) {
          .rpt-help-ds { grid-template-columns: 1fr; }
          .rpt-help-dist { grid-template-columns: 1fr; }
          .rpt-help-btn span { display: none; }
        }
      `}</style>
    </>
  );
}
