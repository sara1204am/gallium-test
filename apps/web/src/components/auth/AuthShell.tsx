import type { CSSProperties, ReactNode } from 'react';
import { BrandArt } from './BrandArt';
import { BrandLockup } from './BrandLockup';

export type AuthLayout = 'split-right' | 'split-left' | 'fullbg-modal' | 'solid-color-modal';

interface AuthShellProps {
  layout?: AuthLayout;
  brandName: string;
  brandSub?: string;
  brandLogoUrl?: string | null;
  /** The app's <LanguageSelector /> (client island) rendered in the top bar. */
  languageSelector?: ReactNode;
  backLink?: ReactNode;
  stepIndicator?: ReactNode;
  banner?: ReactNode;
  /** Side art for split layouts — usually <BrandPanel … />. */
  brandPanel?: ReactNode;
  /** Background color for the solid-color-modal layout (system setting). */
  solidColor?: string;
  children: ReactNode;
}

/**
 * Shared shell wrapping every auth screen. Four layout variants share one
 * form-content block; only the frame changes. Ported from the prototype
 * `AuthShell`. RSC-safe — embeds client islands (form, language selector) as
 * children/props.
 */
export function AuthShell({
  layout = 'split-right',
  brandName,
  brandSub,
  brandLogoUrl,
  languageSelector,
  backLink,
  stepIndicator,
  banner,
  brandPanel,
  solidColor,
  children,
}: AuthShellProps) {
  const header = (
    <div className="auth-topbar">
      <BrandLockup name={brandName} sub={brandSub} logoUrl={brandLogoUrl} />
      {languageSelector}
    </div>
  );

  const content = (
    <div className="auth-content">
      {backLink && <div style={{ marginBottom: 18 }}>{backLink}</div>}
      {banner}
      {stepIndicator}
      {children}
    </div>
  );

  if (layout === 'fullbg-modal' || layout === 'solid-color-modal') {
    const solid = layout === 'solid-color-modal';
    const stageStyle: CSSProperties | undefined = solid && solidColor ? { background: solidColor } : undefined;
    return (
      <div className="auth-root auth-pagein">
        <div className={`auth-modal-stage${solid ? ' solid' : ''}`} style={stageStyle}>
          {!solid && (
            <div className="auth-bg-art">
              <BrandArt style={{ position: 'absolute', inset: 0 }} />
            </div>
          )}
          <div className="auth-modal-card">
            <div style={{ marginBottom: 24 }}>{header}</div>
            {content}
          </div>
        </div>
      </div>
    );
  }

  const side = layout === 'split-left' ? 'left' : 'right';
  return (
    <div className="auth-root auth-pagein">
      <div className={`auth-split ${side}`}>
        <div className="auth-form-col">
          {header}
          {content}
          <div style={{ height: 8 }} />
        </div>
        {brandPanel}
      </div>
    </div>
  );
}
