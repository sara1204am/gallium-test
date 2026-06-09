'use client';

// Dashboard Builder — AI Widget Studio modal (port of the prototype
// `AiWidgetModal` in `ai.jsx`). Describe-a-widget prompt + example chips + a
// viz picker (auto/metric/bar/line/pie/list), a "generating" pulse, a generated
// live preview (rendered through `CustomWidget`), a size selector, and a
// "Share with team" checkbox. ⌘/Ctrl+Enter generates.
//
// Generation runs through the client `generateWidgetSpec` (which tries
// `window.claude` then falls back to the heuristic). On add, a `custom`
// `WidgetInstance` is materialized (`type:'custom'`, `config:{ spec, ai:true,
// sourceId }`) and bubbled up with the `share` flag; the orchestrator appends it
// to the layout and (if shared) publishes it to the community store.

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Checkbox } from 'primereact/checkbox';
import { InputTextarea } from 'primereact/inputtextarea';
import { SelectButton } from 'primereact/selectbutton';

import type { AiWidgetSpec, WidgetInstance, WidgetSize } from '@ga10/shared';
import { generateWidgetSpec } from '@/lib/dashboard/ai-heuristic';
import type { AiWidgetViz } from '@ga10/shared';

import { Modal } from '../Modal';
import { ModalHead } from '../ModalHead';
import { CustomWidget } from '../widgets/CustomWidget';
import { toneStyle } from '../widgets/widget-shared';

type GenPhase = 'idle' | 'generating' | 'ready';

const SIZE_OPTS: WidgetSize[] = ['S', 'M', 'L', 'FULL'];

/** The five prompt example chips (verbatim from the prototype `AI_EXAMPLES`). */
const AI_EXAMPLES = [
  'Overdue forms by office',
  'Document uploads over the last 7 days',
  'Beneficiaries needing follow-up',
  'Average case resolution time',
  'Library downloads by resource type',
] as const;

interface VizOpt {
  value: AiWidgetViz;
  label: string;
  icon: string;
}

export interface AiWidgetModalProps {
  visible: boolean;
  onHide: () => void;
  /** Add the materialized custom widget; `share` publishes it to Community. */
  onAdd: (widget: WidgetInstance, share: boolean) => void;
  /** Default size for the size selector before a spec is generated. */
  defaultSize?: WidgetSize;
}

export function AiWidgetModal({
  visible,
  onHide,
  onAdd,
  defaultSize = 'M',
}: AiWidgetModalProps): React.JSX.Element {
  const t = useTranslations('dashboardPages.builder');
  const [prompt, setPrompt] = useState('');
  const [vizChoice, setVizChoice] = useState<AiWidgetViz>('auto');
  const [phase, setPhase] = useState<GenPhase>('idle');
  const [spec, setSpec] = useState<AiWidgetSpec | null>(null);
  const [size, setSize] = useState<WidgetSize>(defaultSize);
  const [share, setShare] = useState(true);
  const taRef = useRef<HTMLTextAreaElement>(null);

  // Reset the studio each time it opens and focus the prompt.
  useEffect(() => {
    if (!visible) return;
    setPrompt('');
    setVizChoice('auto');
    setPhase('idle');
    setSpec(null);
    setSize(defaultSize);
    setShare(true);
    const id = window.setTimeout(() => taRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [visible, defaultSize]);

  const VIZ_OPTS: VizOpt[] = [
    { value: 'auto', label: t('ai.viz.auto'), icon: 'pi-sparkles' },
    { value: 'metric', label: t('ai.viz.metric'), icon: 'pi-hashtag' },
    { value: 'bar', label: t('ai.viz.bar'), icon: 'pi-chart-bar' },
    { value: 'line', label: t('ai.viz.line'), icon: 'pi-chart-line' },
    { value: 'pie', label: t('ai.viz.pie'), icon: 'pi-chart-pie' },
    { value: 'list', label: t('ai.viz.list'), icon: 'pi-list' },
  ];

  const run = async (vizOverride?: AiWidgetViz): Promise<void> => {
    const p = prompt.trim();
    if (!p) return;
    const viz = vizOverride ?? vizChoice;
    setPhase('generating');
    const s = await generateWidgetSpec({ prompt: p, viz });
    setSpec(s);
    setSize(s.viz === 'list' || s.viz === 'line' ? 'L' : 'M');
    setPhase('ready');
  };

  const pickViz = (v: AiWidgetViz | null): void => {
    if (!v || v === vizChoice) return;
    setVizChoice(v);
    if (phase === 'ready' && prompt.trim()) void run(v);
  };

  const pickExample = (ex: string): void => {
    setPrompt(ex);
    setPhase('idle');
    setSpec(null);
  };

  const handleAdd = (): void => {
    if (!spec) return;
    const widget: WidgetInstance = {
      id: crypto.randomUUID(),
      type: 'custom',
      title: spec.title,
      size,
      config: { spec, ai: true, sourceId: `c_${Math.random().toString(36).slice(2, 8)}` },
    };
    onAdd(widget, share);
  };

  return (
    <Modal visible={visible} onHide={onHide} width={720}>
      <ModalHead
        icon="pi-sparkles"
        title={t('ai.title')}
        sub={t('ai.subtitle')}
        onClose={onHide}
      />
      <div className="modal__body">
        {/* Prompt row */}
        <div className="field">
          <label>{t('ai.promptLabel')}</label>
          <InputTextarea
            ref={taRef}
            className="ai-prompt"
            rows={2}
            value={prompt}
            style={{ width: '100%' }}
            placeholder={t('ai.promptPlaceholder')}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void run();
            }}
          />
        </div>

        <div className="ai-examples">
          <span className="ai-examples__lbl">{t('ai.tryLabel')}</span>
          {AI_EXAMPLES.map((ex) => (
            <button key={ex} type="button" className="ai-chip" onClick={() => pickExample(ex)}>
              {ex}
            </button>
          ))}
        </div>

        {/* Widget type chooser */}
        <div className="field ai-viz-field">
          <label>
            {t('ai.widgetType')}
            <span className="ai-viz-hint">
              {vizChoice === 'auto' ? t('ai.vizHintAuto') : t('ai.vizHintForced')}
            </span>
          </label>
          <SelectButton
            value={vizChoice}
            options={VIZ_OPTS}
            optionLabel="label"
            optionValue="value"
            allowEmpty={false}
            className="ai-viz"
            onChange={(e) => pickViz(e.value as AiWidgetViz | null)}
            itemTemplate={(o: VizOpt) => (
              <span className="ai-viz__item">
                <i className={`pi ${o.icon}`} />
                {o.label}
              </span>
            )}
          />
        </div>

        {/* Generating */}
        {phase === 'generating' && (
          <div className="ai-gen">
            <div className="ai-gen__orb">
              <i className="pi pi-sparkles" />
            </div>
            <div>
              <div className="ai-gen__t">{t('ai.generatingTitle')}</div>
              <div className="ai-gen__s">{t('ai.generatingSub')}</div>
            </div>
          </div>
        )}

        {/* Result */}
        {phase === 'ready' && spec && (
          <div className="ai-result">
            <div className="config-preview" style={{ marginBottom: 0 }}>
              <div className="config-preview__label">
                <span>{t('ai.previewLabel')}</span>
                <button type="button" className="ai-regen" onClick={() => void run()}>
                  <i className="pi pi-refresh" />
                  {t('ai.regenerate')}
                </button>
              </div>
              <div className="widget" style={{ boxShadow: 'none', minHeight: 0 }}>
                <div className="widget__head" style={{ paddingBottom: 6 }}>
                  <div className="widget__icon" style={toneStyle(spec.tone)}>
                    <i className={`pi ${spec.icon}`} />
                  </div>
                  <div className="widget__title">{spec.title}</div>
                  <span className="ai-tag">
                    <i className="pi pi-sparkles" />
                    {t('frame.ai')}
                  </span>
                </div>
                <div className="widget__body">
                  <CustomWidget spec={spec} view />
                </div>
              </div>
            </div>

            <div className="ai-opts">
              <div className="field" style={{ marginBottom: 0, flex: 1 }}>
                <label>{t('ai.sizeLabel')}</label>
                <SelectButton
                  value={size}
                  options={SIZE_OPTS}
                  allowEmpty={false}
                  className="selbtn-full"
                  onChange={(e) => {
                    if (e.value) setSize(e.value as WidgetSize);
                  }}
                />
              </div>
              <label className="ai-share">
                <Checkbox
                  checked={share}
                  onChange={(e) => setShare(Boolean(e.checked))}
                />
                <div>
                  <div className="ai-share__t">
                    <i className="pi pi-users" /> {t('ai.shareTitle')}
                  </div>
                  <div className="ai-share__s">{t('ai.shareSub')}</div>
                </div>
              </label>
            </div>
          </div>
        )}
      </div>

      <div className="modal__foot">
        <Button label={t('ai.cancel')} text severity="secondary" onClick={onHide} />
        {phase === 'ready' ? (
          <Button
            label={share ? t('ai.addAndShare') : t('ai.add')}
            icon="pi pi-plus"
            onClick={handleAdd}
          />
        ) : (
          <Button
            label={phase === 'generating' ? t('ai.generating') : t('ai.generate')}
            icon={`pi ${phase === 'generating' ? 'pi-spin pi-spinner' : 'pi-sparkles'}`}
            onClick={() => void run()}
            disabled={!prompt.trim() || phase === 'generating'}
          />
        )}
      </div>
    </Modal>
  );
}
