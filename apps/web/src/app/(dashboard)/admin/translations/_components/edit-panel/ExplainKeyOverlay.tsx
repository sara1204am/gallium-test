'use client';

/**
 * Ephemeral overlay anchored next to the keyPath header. Calls
 * `/api/translations/ai/explain-key/[id]` on open. No persistence.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { OverlayPanel } from 'primereact/overlaypanel';
import { AIConfigurationError, aiExplainKey, type AIExplainKey } from '@/lib/api/translations';
import { Icon } from '../ui';

export interface ExplainKeyOverlayHandle {
  /** Open the overlay anchored to `event.currentTarget`. */
  toggle: (event: React.SyntheticEvent) => void;
}

export interface ExplainKeyOverlayProps {
  keyId: string | null;
  onSiblingClick?: (keyPath: string) => void;
}

export const ExplainKeyOverlay = forwardRef<ExplainKeyOverlayHandle, ExplainKeyOverlayProps>(
  function ExplainKeyOverlay({ keyId, onSiblingClick }, ref) {
    const panelRef = useRef<OverlayPanel>(null);
    const [data, setData] = useState<AIExplainKey | null>(null);
    const [loading, setLoading] = useState(false);
    const [errMsg, setErrMsg] = useState<string | null>(null);

    useImperativeHandle(ref, () => ({
      toggle: (e) => panelRef.current?.toggle(e),
    }));

    useEffect(() => {
      if (!keyId) {
        setData(null);
        return;
      }
    }, [keyId]);

    const handleShow = () => {
      if (!keyId) return;
      if (data) return; // Cached for this open.
      setLoading(true);
      setErrMsg(null);
      aiExplainKey(keyId)
        .then((res) => setData(res))
        .catch((e) => {
          if (e instanceof AIConfigurationError) setErrMsg('AI not configured (set AI_KEY)');
          else setErrMsg(e instanceof Error ? e.message : 'AI request failed');
        })
        .finally(() => setLoading(false));
    };

    return (
      <OverlayPanel
        ref={panelRef}
        showCloseIcon
        dismissable
        style={{ width: 420, maxWidth: '95vw' }}
        onShow={handleShow}
      >
        <div style={{ fontFamily: 'var(--tm-font)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <Icon name="sparkles" size={14} color="var(--tm-ai)" />
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--tm-ai)' }}>
              AI · Explain this key
            </span>
          </div>
          {loading && (
            <div style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>Thinking…</div>
          )}
          {errMsg && (
            <div style={{ fontSize: 12, color: '#b45309', background: '#fffbeb', padding: 8, borderRadius: 6 }}>
              {errMsg}
            </div>
          )}
          {data && !loading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <ExplainSection label="Probable location" value={data.probableLocation} />
              <ExplainSection label="Tone guidance" value={data.toneGuidance} />
              <ExplainSection label="Translation notes" value={data.translationNotes} />
              {data.siblings.length > 0 && (
                <div>
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      letterSpacing: '0.05em',
                      textTransform: 'uppercase',
                      color: 'var(--tm-text-3)',
                      marginBottom: 4,
                    }}
                  >
                    Related keys
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {data.siblings.slice(0, 8).map((sib) => (
                      <button
                        key={sib}
                        type="button"
                        onClick={() => onSiblingClick?.(sib)}
                        style={{
                          fontSize: 11,
                          fontFamily: 'var(--tm-mono)',
                          color: 'var(--tm-text-2)',
                          background: '#f0f3fa',
                          padding: '2px 6px',
                          borderRadius: 4,
                          border: 'none',
                          cursor: onSiblingClick ? 'pointer' : 'default',
                        }}
                      >
                        {sib}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </OverlayPanel>
    );
  },
);

function ExplainSection({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div>
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: '0.05em',
          textTransform: 'uppercase',
          color: 'var(--tm-text-3)',
          marginBottom: 4,
        }}
      >
        {label}
      </div>
      <div style={{ fontSize: 12, color: 'var(--tm-text-2)', lineHeight: 1.4 }}>{value}</div>
    </div>
  );
}
