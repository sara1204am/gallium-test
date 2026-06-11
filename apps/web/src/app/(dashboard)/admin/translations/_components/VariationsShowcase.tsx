'use client';

import { StatusTag, Icon, Btn } from './ui';
import type { StatusTagValue } from './ui';

function FakeInput({
  children,
  mono,
  h = 'auto',
  accent,
  warn,
  style,
}: {
  children?: React.ReactNode;
  mono?: boolean;
  h?: number | string;
  accent?: boolean;
  warn?: boolean;
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={{
        padding: '10px 12px',
        borderRadius: 8,
        fontSize: 13.5,
        lineHeight: 1.5,
        minHeight: typeof h === 'number' ? h : h,
        fontFamily: mono ? 'var(--tm-mono)' : 'inherit',
        border: `1px solid ${accent ? 'var(--tm-accent)' : warn ? 'var(--tm-warning)' : 'var(--tm-border)'}`,
        background: 'var(--tm-surface)',
        color: 'var(--tm-text)',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function Lbl({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tm-text-2)', marginBottom: 6 }}>{children}</div>
  );
}

function MetaRow({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
      {children}
    </div>
  );
}

function AIBadge({ confidence }: { confidence: number }) {
  return (
    <span
      style={{
        fontSize: 10,
        fontWeight: 700,
        padding: '1px 6px',
        borderRadius: 99,
        background: 'var(--tm-ai-light)',
        color: 'var(--tm-ai)',
      }}
    >
      AI {Math.round(confidence * 100)}%
    </span>
  );
}

function NeedsReviewBadge() {
  return (
    <span
      style={{
        fontSize: 10,
        fontWeight: 700,
        padding: '1px 6px',
        borderRadius: 99,
        background: 'var(--tm-warning-light)',
        color: 'var(--tm-warning)',
      }}
    >
      Needs review
    </span>
  );
}

export function VarDrawer() {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--tm-surface)',
      }}
      className="tm-root"
    >
      <div style={{ padding: '18px 22px', borderBottom: '1px solid var(--tm-border)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', gap: 9, alignItems: 'center', marginBottom: 6 }}>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  letterSpacing: '.05em',
                  textTransform: 'uppercase',
                  color: 'var(--tm-accent)',
                }}
              >
                Edit key
              </span>
              <StatusTag status="Draft" small />
            </div>
            <div className="tm-mono" style={{ fontSize: 15, fontWeight: 500 }}>
              common.greeting.welcome
            </div>
          </div>
          <Icon name="x" size={19} color="var(--tm-text-3)" />
        </div>
      </div>
      <div
        style={{
          flex: 1,
          overflow: 'hidden',
          padding: '20px 22px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div>
          <Lbl>Key path</Lbl>
          <FakeInput mono>common.greeting.welcome</FakeInput>
        </div>
        <div>
          <Lbl>Description</Lbl>
          <FakeInput style={{ color: 'var(--tm-text-2)', fontSize: 13 }}>
            Welcome banner greeting on the dashboard.
          </FakeInput>
        </div>
        <div>
          <div
            style={{
              display: 'flex',
              gap: 4,
              borderBottom: '1px solid var(--tm-border)',
              marginBottom: 14,
            }}
          >
            {([
              ['English', true, true],
              ['Español', false, true],
              ['Français', false, false],
            ] as [string, boolean, boolean][]).map(([l, sel, filled]) => (
              <div
                key={l}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '9px 13px',
                  fontSize: 13,
                  fontWeight: 600,
                  color: sel ? 'var(--tm-accent)' : 'var(--tm-text-2)',
                  borderBottom: `2px solid ${sel ? 'var(--tm-accent)' : 'transparent'}`,
                  marginBottom: -1,
                }}
              >
                {l}
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 99,
                    background: filled ? 'var(--tm-success)' : 'var(--tm-border)',
                  }}
                />
              </div>
            ))}
          </div>
          <FakeInput h={70}>Welcome back, {'{name}'}</FakeInput>
          <MetaRow>
            <span style={{ fontSize: 11.5, color: 'var(--tm-success)', fontWeight: 600 }}>✓ base value</span>
            <div style={{ flex: 1 }} />
            <span
              style={{
                fontSize: 12,
                color: 'var(--tm-ai)',
                display: 'inline-flex',
                gap: 5,
                alignItems: 'center',
              }}
            >
              <Icon name="sparkles" size={13} color="var(--tm-ai)" /> Generate
            </span>
          </MetaRow>
        </div>
      </div>
      <div
        style={{
          padding: '14px 22px',
          borderTop: '1px solid var(--tm-border)',
          display: 'flex',
          gap: 10,
          background: 'var(--tm-surface-2)',
        }}
      >
        <Btn variant="ghost">Discard</Btn>
        <div style={{ flex: 1 }} />
        <Btn variant="primary" icon="check">
          Save as draft
        </Btn>
      </div>
    </div>
  );
}

export function VarColumns() {
  const langs = [
    { l: 'English', base: true, v: 'Welcome back, {name}', status: 'PUBLISHED' as const },
    { l: 'Español', v: 'Bienvenido de nuevo, {name}', status: 'DRAFT' as const },
    { l: 'Français', v: 'Bon retour, {name}', status: 'PUBLISHED' as const, ai: 0.94 },
  ];
  return (
    <div
      className="tm-root"
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--tm-surface)',
      }}
    >
      <div
        style={{
          padding: '18px 24px',
          borderBottom: '1px solid var(--tm-border)',
          display: 'flex',
          alignItems: 'center',
          gap: 13,
        }}
      >
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
            background: 'var(--tm-accent-light)',
            color: 'var(--tm-accent)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="language" size={20} color="var(--tm-accent)" />
        </div>
        <div style={{ flex: 1 }}>
          <div className="tm-mono" style={{ fontSize: 15, fontWeight: 500 }}>
            common.greeting.welcome
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--tm-text-3)', marginTop: 2 }}>
            Welcome banner greeting on the dashboard.
          </div>
        </div>
        <StatusTag status="Draft" small />
      </div>
      <div
        style={{
          flex: 1,
          padding: '20px 24px',
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 16,
        }}
      >
        {langs.map((lg) => (
          <div
            key={lg.l}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 9,
              padding: 14,
              borderRadius: 12,
              background: lg.base ? 'var(--tm-surface-2)' : 'var(--tm-surface)',
              border: `1px solid ${lg.base ? 'var(--tm-border)' : 'var(--tm-border-light)'}`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>{lg.l}</span>
              {lg.base && (
                <span
                  style={{
                    fontSize: 9.5,
                    fontWeight: 700,
                    padding: '1px 5px',
                    borderRadius: 4,
                    background: 'var(--tm-accent-light)',
                    color: 'var(--tm-accent)',
                  }}
                >
                  BASE
                </span>
              )}
            </div>
            <FakeInput h={110} style={{ flex: 1 }}>
              {lg.v}
            </FakeInput>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', minHeight: 22 }}>
              <StatusTag status={lg.status as StatusTagValue} small />
              {lg.ai && <AIBadge confidence={lg.ai} />}
              {!lg.base && <div style={{ flex: 1 }} />}
              {!lg.base && <Icon name="sparkles" size={14} color="var(--tm-ai)" />}
            </div>
          </div>
        ))}
      </div>
      <div
        style={{
          padding: '14px 24px',
          borderTop: '1px solid var(--tm-border)',
          display: 'flex',
          gap: 10,
          alignItems: 'center',
          background: 'var(--tm-surface-2)',
        }}
      >
        <span
          style={{
            fontSize: 12,
            color: 'var(--tm-ai)',
            display: 'inline-flex',
            gap: 6,
            alignItems: 'center',
          }}
        >
          <Icon name="sparkles" size={14} color="var(--tm-ai)" /> Validate all languages
        </span>
        <div style={{ flex: 1 }} />
        <Btn variant="ghost">Cancel</Btn>
        <Btn variant="primary" icon="check">
          Save as draft
        </Btn>
      </div>
    </div>
  );
}

export function VarSplit() {
  const targets: Array<{ l: string; v: string; status?: 'DRAFT'; ai?: number; review?: boolean }> = [
    { l: 'Español', v: 'Bienvenido de nuevo, {name}', status: 'DRAFT' },
    { l: 'Français', v: 'Bon retour, {name}', ai: 0.79, review: true },
  ];
  return (
    <div
      className="tm-root"
      style={{ width: '100%', height: '100%', display: 'flex', background: 'var(--tm-surface)' }}
    >
      <div
        style={{
          width: 320,
          borderRight: '1px solid var(--tm-border)',
          padding: '20px 22px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          background: 'var(--tm-surface-2)',
        }}
      >
        <div>
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 700,
              letterSpacing: '.05em',
              textTransform: 'uppercase',
              color: 'var(--tm-accent)',
            }}
          >
            Editing
          </span>
          <div className="tm-mono" style={{ fontSize: 14.5, fontWeight: 500, marginTop: 6, wordBreak: 'break-all' }}>
            common.greeting.welcome
          </div>
        </div>
        <div>
          <Lbl>Code</Lbl>
          <FakeInput mono style={{ fontSize: 11.5, color: 'var(--tm-text-3)' }}>
            COMMON_GREETING_WELCOME
          </FakeInput>
        </div>
        <div>
          <Lbl>Description</Lbl>
          <FakeInput style={{ fontSize: 12.5, color: 'var(--tm-text-2)' }}>
            Welcome banner greeting on the dashboard.
          </FakeInput>
        </div>
        <div
          style={{
            marginTop: 'auto',
            padding: 13,
            borderRadius: 10,
            background: 'var(--tm-surface)',
            border: '1px solid var(--tm-border)',
          }}
        >
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '.05em',
              color: 'var(--tm-text-3)',
              marginBottom: 8,
            }}
          >
            English · base
          </div>
          <div style={{ fontSize: 14.5, color: 'var(--tm-text)', lineHeight: 1.5 }}>
            Welcome back, {'{name}'}
          </div>
        </div>
      </div>
      <div
        style={{
          flex: 1,
          padding: '20px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          overflow: 'hidden',
        }}
      >
        {targets.map((lg, i) => (
          <div key={i} style={{ border: '1px solid var(--tm-border)', borderRadius: 12, padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 10 }}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>{lg.l}</span>
              {lg.status && <StatusTag status="Draft" small />}
              {lg.ai && <AIBadge confidence={lg.ai} />}
              {lg.review && <NeedsReviewBadge />}
              <div style={{ flex: 1 }} />
              <span
                style={{
                  fontSize: 12,
                  color: 'var(--tm-ai)',
                  display: 'inline-flex',
                  gap: 5,
                  alignItems: 'center',
                }}
              >
                <Icon name="sparkles" size={13} color="var(--tm-ai)" /> Generate
              </span>
              <span
                style={{
                  fontSize: 12,
                  color: 'var(--tm-text-2)',
                  display: 'inline-flex',
                  gap: 5,
                  alignItems: 'center',
                }}
              >
                <Icon name="layers" size={13} color="var(--tm-text-2)" /> Suggestions
              </span>
            </div>
            <FakeInput h={56} accent={i === 0}>
              {lg.v}
            </FakeInput>
            <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
              <span style={{ fontSize: 11.5, color: 'var(--tm-success)', fontWeight: 600 }}>96% of base length</span>
              <span style={{ fontSize: 11.5, color: 'var(--tm-text-3)' }}>22 chars</span>
            </div>
          </div>
        ))}
        <div style={{ marginTop: 'auto', display: 'flex', gap: 10, alignItems: 'center' }}>
          <div style={{ flex: 1 }} />
          <Btn variant="ghost">Discard</Btn>
          <Btn variant="primary" icon="check">
            Save as draft
          </Btn>
        </div>
      </div>
    </div>
  );
}
