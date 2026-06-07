'use client';

import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { MicState } from './types';

const WAVE_BARS = [6, 12, 8, 16, 10, 14, 7, 13, 9];

export function InputBar({
  value,
  onChange,
  onSend,
  sending,
  micState,
  onMicToggle,
  disabled,
  limitReached,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  sending: boolean;
  micState: MicState;
  onMicToggle: () => void;
  disabled: boolean;
  limitReached: boolean;
}) {
  const t = useTranslations('aiAssistant');
  const taRef = useRef<HTMLTextAreaElement>(null);
  const [focus, setFocus] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure textarea height whenever the value changes.
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(120, ta.scrollHeight)}px`;
  }, [value]);

  const recording = micState === 'recording';
  const transcribing = micState === 'transcribing';
  const sendDisabled = disabled || sending || !value.trim();

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!sendDisabled) onSend();
    }
  };

  return (
    <div className="ai-input">
      <div className={`ai-input-field${focus ? ' is-focus' : ''}${disabled ? ' is-disabled' : ''}`}>
        {recording ? (
          <div className="ai-wave" role="img" aria-label={t('input.recording')}>
            {WAVE_BARS.map((h, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length decorative waveform, never reordered.
              <span key={`${i}-${h}`} style={{ height: h, animationDelay: `${i * 0.08}s` }} />
            ))}
          </div>
        ) : (
          <textarea
            ref={taRef}
            rows={1}
            value={value}
            placeholder={
              limitReached ? t('input.limitReached') : transcribing ? t('input.transcribing') : t('input.placeholder')
            }
            disabled={disabled || transcribing}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKey}
            onFocus={() => setFocus(true)}
            onBlur={() => setFocus(false)}
            aria-label={t('input.ariaLabel')}
          />
        )}
        <button
          type="button"
          className={`ai-mic${recording ? ' is-recording' : ''}`}
          aria-label={recording ? t('input.stop') : t('input.dictate')}
          disabled={disabled || transcribing}
          onClick={onMicToggle}
        >
          <i
            className={`pi ${transcribing ? 'pi-spin pi-spinner' : recording ? 'pi-stop-circle' : 'pi-microphone'}`}
            aria-hidden="true"
          />
        </button>
      </div>
      <button type="button" className="ai-send" aria-label={t('input.send')} disabled={sendDisabled} onClick={onSend}>
        <i className={`pi ${sending ? 'pi-spin pi-spinner' : 'pi-send'}`} aria-hidden="true" />
      </button>
    </div>
  );
}
