'use client';

// Anonymizer — per-field rule selector.
//
// Compact pill that displays the currently-assigned rule for a single field
// and opens a grouped popover (None / System / Custom) on click. The popover
// is rendered in a portal at document.body with `position: fixed` so it floats
// above all scroll containers (the field-list has `overflow-y: auto` which
// would otherwise clip it). Each option fetches a live preview via
// GET /api/admin/anonymizer/presets/preview?rule=… on hover (debounced 300ms).

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import {
  ANONYMIZER_SYSTEM_PRESETS,
  systemPresetI18nId,
  type AnonymizerFieldRule,
  type AnonymizerPreset,
  type AnonymizerSystemPreset,
} from '@ga10/shared/types/anonymizer';
import { previewAnonymizerPresetRule } from '@/lib/api/anonymizer';

interface Props {
  field: string;
  rule: AnonymizerFieldRule;
  customs: AnonymizerPreset[];
  onChange: (rule: AnonymizerFieldRule) => void;
  testId?: string;
}

interface PopCoords {
  top: number;
  left: number;
  width: number;
  flipUp: boolean;
}

const POP_WIDTH = 320;
const POP_GAP = 6;
const POP_MAX_HEIGHT = 380;
const VIEWPORT_PAD = 8;

function measure(trigger: HTMLElement): PopCoords {
  const r = trigger.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(POP_WIDTH, vw - VIEWPORT_PAD * 2);
  const desiredLeft = r.right - width;
  const left = Math.max(VIEWPORT_PAD, Math.min(desiredLeft, vw - width - VIEWPORT_PAD));
  const spaceBelow = vh - r.bottom - VIEWPORT_PAD;
  const flipUp = spaceBelow < 180 && r.top > vh - r.bottom;
  const top = flipUp ? Math.max(VIEWPORT_PAD, r.top - POP_GAP) : r.bottom + POP_GAP;
  return { top, left, width, flipUp };
}

export function FieldRuleSelector({ field, rule, customs, onChange, testId }: Props): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<PopCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    const measureNow = () => {
      if (triggerRef.current) setCoords(measure(triggerRef.current));
    };
    measureNow();
    window.addEventListener('resize', measureNow);
    window.addEventListener('scroll', measureNow, true);
    return () => {
      window.removeEventListener('resize', measureNow);
      window.removeEventListener('scroll', measureNow, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDocPointer = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t)) return;
      if (popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocPointer);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocPointer);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const label = describeRule(rule, customs, t);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`rule-pill${rule.kind === 'none' ? ' rule-pill--default' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-testid={testId ? `${testId}-trigger` : undefined}
      >
        <i className={`pi ${rule.kind === 'none' ? 'pi-circle' : rule.kind === 'system' ? 'pi-bolt' : 'pi-bookmark'}`} />
        <span>{label}</span>
        <i className="pi pi-chevron-down" style={{ fontSize: 9, opacity: 0.6 }} />
      </button>

      {open && coords && typeof document !== 'undefined' && createPortal(
        <div className="az">
          <div
            ref={popRef}
            className="rule-popover"
            role="listbox"
            style={{
              position: 'fixed',
              top: coords.flipUp ? 'auto' : coords.top,
              bottom: coords.flipUp ? `calc(100vh - ${coords.top}px)` : 'auto',
              left: coords.left,
              width: coords.width,
              maxHeight: POP_MAX_HEIGHT,
              zIndex: 9999,
            }}
            data-testid={testId ? `${testId}-popover` : undefined}
          >
            <RuleOption
              kind="none"
              label={t('step2.defaultRule')}
              onClick={() => {
                onChange({ field, kind: 'none' });
                setOpen(false);
              }}
              active={rule.kind === 'none'}
            />
            {ANONYMIZER_SYSTEM_PRESETS.map((p) => (
              <RuleOption
                key={p.id}
                kind="system"
                preset={p}
                label={t(`presets.system.${systemPresetI18nId(p.id)}.name`)}
                onClick={() => {
                  onChange({ field, kind: 'system', presetId: p.id });
                  setOpen(false);
                }}
                active={rule.kind === 'system' && rule.presetId === p.id}
              />
            ))}
            {customs.length > 0 && (
              <>
                <div className="rule-popover__sep">
                  <span>{t('presets.customHeader')}</span>
                </div>
                {customs.map((c) => (
                  <RuleOption
                    key={c.id}
                    kind="custom"
                    preset={c}
                    label={c.name}
                    onClick={() => {
                      onChange({ field, kind: 'custom', presetId: c.id });
                      setOpen(false);
                    }}
                    active={rule.kind === 'custom' && rule.presetId === c.id}
                  />
                ))}
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

function describeRule(
  rule: AnonymizerFieldRule,
  customs: AnonymizerPreset[],
  t: (k: string) => string,
): string {
  if (rule.kind === 'none' || !rule.presetId) return t('step2.defaultRule');
  if (rule.kind === 'system') return t(`presets.system.${systemPresetI18nId(rule.presetId!)}.name`);
  const c = customs.find((x) => x.id === rule.presetId);
  return c?.name ?? rule.presetId;
}

interface OptionProps {
  kind: 'none' | 'system' | 'custom';
  label: string;
  onClick: () => void;
  active: boolean;
  preset?: AnonymizerSystemPreset | AnonymizerPreset;
}

function RuleOption({ kind, label, onClick, active, preset }: OptionProps): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  const [preview, setPreview] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onHover = () => {
    if (kind === 'none') return;
    if (timer.current) clearTimeout(timer.current);
    setPreviewError(false);
    timer.current = setTimeout(async () => {
      setPreviewLoading(true);
      try {
        const rule = kind === 'system' ? (preset as AnonymizerSystemPreset).rule : (preset as AnonymizerPreset).rule;
        const res = await previewAnonymizerPresetRule(rule);
        setPreview(res.value);
      } catch {
        setPreview(null);
        setPreviewError(true);
      } finally {
        setPreviewLoading(false);
      }
    }, 300);
  };

  const onLeave = () => {
    if (timer.current) clearTimeout(timer.current);
    setPreview(null);
    setPreviewLoading(false);
    setPreviewError(false);
  };

  const icon = kind === 'none' ? 'pi-circle' : kind === 'system' ? 'pi-bolt' : 'pi-bookmark';

  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      className={`rule-option${active ? ' rule-option--active' : ''}`}
      onClick={onClick}
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
    >
      <i className={`pi ${icon}`} />
      <span className="rule-option__label">{label}</span>
      {kind !== 'none' && (
        <span className="rule-option__preview">
          {previewLoading ? <i className="pi pi-spinner pi-spin" /> : preview ? <code>{truncate(preview, 28)}</code> : previewError ? <i className="pi pi-exclamation-triangle rule-option__preview--error" role="img" title={t('presets.previewError')} aria-label={t('presets.previewError')} /> : null}
        </span>
      )}
    </button>
  );
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}
