'use client';

// WYSIWYG consent editor with inline AI actions. Ported from the prototype's
// editor.jsx: contentEditable + document.execCommand, basic toolbar, AI-assist
// bar (Draft / Improve / Audit GDPR / Translate). Output is HTML, sanitized on
// render elsewhere.
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { htmlWordCount, langOptions } from './lib';
import { Dropdown, Field, Icon } from './ui';

export type AiAction = 'draft' | 'improve' | 'audit' | 'translate';
export interface AiContext {
  lang?: string;
  title?: string;
  content?: string;
}

export interface TranslationEditorProps {
  lang: string;
  onLang: (v: string) => void;
  title: string;
  onTitle: (v: string) => void;
  content: string;
  onContent: (html: string) => void;
  seedKey: number;
  defaultLang: boolean;
  onDefaultLang: (v: boolean) => void;
  onAi: (action: AiAction, ctx: AiContext) => void;
  titleInvalid?: string;
  contentInvalid?: string;
  compact?: boolean;
}

export function ConsentTranslationEditor(props: TranslationEditorProps) {
  const t = useTranslations('consent');
  const areaRef = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState(false);
  const [active, setActive] = useState<{ bold?: boolean; italic?: boolean; ul?: boolean; ol?: boolean }>({});

  // Re-seed the editable area whenever seedKey changes (mount, lang switch, AI apply).
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-seed is keyed on seedKey by design
  useEffect(() => {
    if (areaRef.current) areaRef.current.innerHTML = props.content || '';
  }, [props.seedKey]);

  const pushChange = () => {
    if (areaRef.current) props.onContent(areaRef.current.innerHTML);
  };
  const refreshActive = () => {
    try {
      setActive({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        ul: document.queryCommandState('insertUnorderedList'),
        ol: document.queryCommandState('insertOrderedList'),
      });
    } catch {
      /* noop */
    }
  };
  const exec = (cmd: string, val?: string) => {
    document.execCommand(cmd, false, val);
    areaRef.current?.focus();
    pushChange();
    refreshActive();
  };
  const block = (tag: string) => exec('formatBlock', tag);

  const wordCount = htmlWordCount(props.content);

  const ToolBtn = ({ cmd, icon, label, on }: { cmd?: string; icon: string; label: string; on?: boolean }) => (
    <button
      type="button"
      className={`cx-ww-btn ${on ? 'on' : ''}`}
      title={label}
      onMouseDown={(e) => {
        e.preventDefault();
        if (cmd) exec(cmd);
      }}
    >
      <Icon name={icon} />
    </button>
  );

  return (
    <div className="cx-col" style={{ gap: 16 }}>
      <div className="cx-row cx-wrap" style={{ gap: 14, alignItems: 'flex-end' }}>
        <div style={{ width: 220 }}>
          <Field label={t('editor.language')} required>
            <Dropdown value={props.lang} onChange={props.onLang} options={langOptions()} withFlags />
          </Field>
        </div>
        <button
          type="button"
          className="cx-row"
          style={{ gap: 10, paddingBottom: 9, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--g-text-2)', fontSize: 13.5 }}
          onClick={() => props.onDefaultLang(!props.defaultLang)}
        >
          <span className={`g-check ${props.defaultLang ? 'checked' : ''}`}>
            {props.defaultLang && <Icon name="check" style={{ fontSize: 11 }} />}
          </span>
          {t('editor.defaultLanguage')}
        </button>
      </div>

      <Field label={t('editor.title')} required error={props.titleInvalid}>
        <input
          className={`g-input ${props.titleInvalid ? 'invalid' : ''}`}
          placeholder={t('editor.titlePlaceholder')}
          value={props.title}
          onChange={(e) => props.onTitle(e.target.value)}
        />
      </Field>

      {/* AI assist bar */}
      <div className="cx-row cx-wrap" style={{ gap: 8 }}>
        <span style={{ fontWeight: 700, color: 'var(--g-muted)', textTransform: 'uppercase', letterSpacing: '.05em', fontSize: 12 }}>
          <Icon name="sparkles" style={{ color: 'var(--cx-violet)', marginRight: 5 }} />
          {t('ai.assist')}
        </span>
        <button type="button" className="g-btn g-btn-sm" style={{ background: 'var(--cx-ai-grad)', color: '#fff' }} onClick={() => props.onAi('draft', { lang: props.lang })}>
          <Icon name="bolt" />
          {t('ai.draft')}
        </button>
        <button type="button" className="g-btn g-btn-sm g-btn-secondary" disabled={!props.content} onClick={() => props.onAi('improve', { lang: props.lang, content: props.content, title: props.title })}>
          <Icon name="pencil" />
          {t('ai.improve')}
        </button>
        <button type="button" className="g-btn g-btn-sm g-btn-secondary" disabled={!props.content} onClick={() => props.onAi('audit', { content: props.content, title: props.title })}>
          <Icon name="shield" />
          {t('ai.audit')}
        </button>
        <button type="button" className="g-btn g-btn-sm g-btn-secondary" disabled={!props.content} onClick={() => props.onAi('translate', { lang: props.lang, content: props.content, title: props.title })}>
          <Icon name="language" />
          {t('ai.translate')}
        </button>
      </div>

      {/* WYSIWYG */}
      <Field error={props.contentInvalid}>
        <div className={`cx-ww ${focus ? 'focus' : ''} ${props.contentInvalid ? 'invalid' : ''}`}>
          <div className="cx-ww-toolbar">
            <ToolBtn cmd="bold" icon="bold" label={t('editor.bold')} on={active.bold} />
            <ToolBtn cmd="italic" icon="italic" label={t('editor.italic')} on={active.italic} />
            <span className="cx-ww-sep" />
            <button type="button" className="cx-ww-btn" title="H1" style={{ fontWeight: 800, fontSize: 12 }} onMouseDown={(e) => { e.preventDefault(); block('h1'); }}>H1</button>
            <button type="button" className="cx-ww-btn" title="H2" style={{ fontWeight: 800, fontSize: 12 }} onMouseDown={(e) => { e.preventDefault(); block('h2'); }}>H2</button>
            <button type="button" className="cx-ww-btn" title="H3" style={{ fontWeight: 800, fontSize: 11 }} onMouseDown={(e) => { e.preventDefault(); block('h3'); }}>H3</button>
            <button type="button" className="cx-ww-btn" title={t('editor.paragraph')} onMouseDown={(e) => { e.preventDefault(); block('p'); }}><Icon name="align-left" /></button>
            <span className="cx-ww-sep" />
            <ToolBtn cmd="insertUnorderedList" icon="list" label={t('editor.bulletList')} on={active.ul} />
            <ToolBtn cmd="insertOrderedList" icon="sort-numeric-down" label={t('editor.numberList')} on={active.ol} />
            <span className="cx-ww-sep" />
            <button type="button" className="cx-ww-btn" title={t('editor.link')} onMouseDown={(e) => { e.preventDefault(); const url = window.prompt('Link URL:', 'https://'); if (url && /^https?:\/\//i.test(url)) exec('createLink', url); }}><Icon name="link" /></button>
            <button type="button" className="cx-ww-btn" title={t('editor.clear')} onMouseDown={(e) => { e.preventDefault(); exec('removeFormat'); }}><Icon name="eraser" /></button>
          </div>
          <div
            ref={areaRef}
            className={`cx-ww-area ${props.compact ? 'compact' : ''}`}
            contentEditable
            suppressContentEditableWarning
            data-ph={t('editor.placeholder')}
            onInput={pushChange}
            onFocus={() => setFocus(true)}
            onBlur={() => { setFocus(false); pushChange(); }}
            onKeyUp={refreshActive}
            onMouseUp={refreshActive}
          />
          <div className="cx-ww-foot">
            <span>{t('editor.wordCount', { count: wordCount })}</span>
            <span>
              <Icon name="eye" style={{ marginRight: 4 }} />
              {t('editor.subjectsSee')}
            </span>
          </div>
        </div>
      </Field>
    </div>
  );
}
