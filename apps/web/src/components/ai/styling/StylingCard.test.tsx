// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { AgentStyleCard } from '@ga10/shared';
import { StylingCard } from './StylingCard';

const mockPutSection = vi.fn();
const mockFetchAllSettings = vi.fn();

vi.mock('@/lib/api/system-settings', () => ({
  fetchAllSettings: () => mockFetchAllSettings(),
  putSection: (s: string, b: unknown) => mockPutSection(s, b),
}));

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, params?: Record<string, string | number>) => {
    if (params) return `${key}(${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(',')})`;
    return key;
  },
}));

vi.mock('@/context/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}));

function Wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

function card(over: Partial<AgentStyleCard> = {}): AgentStyleCard {
  return {
    type: 'style',
    scope: 'theme',
    summary: 'Switch primary to orange in dark mode',
    mode: 'dark',
    tokens: { primary: '#ff6b35', primaryFg: '#ffffff', bg: '#0a0a0a', fg: '#fafafa', border: '#262626', muted: '#737373', danger: '#ef4444', radius: '0.5rem' },
    ...over,
  };
}

beforeEach(() => {
  mockPutSection.mockReset();
  mockFetchAllSettings.mockReset();
  mockFetchAllSettings.mockResolvedValue({
    themes: { defaultId: 'custom', mode: 'light', customColors: { primary: '#000000', primaryFg: '#ffffff', bg: '#ffffff', fg: '#000000', border: '#cccccc', muted: '#666666', danger: '#cc0000', radius: '4px' } },
    branding: { logoH: null, logoV: null, favicon: null, faviconSizes: null, preset: null, platformName: 'Gallium' },
    login: { layout: 'split-right', solidColor: '#2563eb', overlayText: '', imageUrls: [], showPasskey: true, showForgot: true, showRemember: true, showBeneficiary: true },
    portal: { layout: 'split-card', gradientFrom: '#2563eb', gradientTo: '#172554', imageKeys: [], imageUrls: [], overlayText: '', showSignup: true },
  });
});

afterEach(() => {
  cleanup();
});

describe('<StylingCard />', () => {
  it('renders the summary, scope label, and Apply button', () => {
    render(<Wrapper><StylingCard card={card()} /></Wrapper>);
    expect(screen.getByTestId('styling-card')).toBeInTheDocument();
    expect(screen.getByTestId('styling-card')).toHaveAttribute('data-scope', 'theme');
    expect(screen.getByText(/Switch primary to orange in dark mode/)).toBeInTheDocument();
    expect(screen.getByTestId('styling-apply')).toBeInTheDocument();
  });

  it('calls putSection with the theme payload when Apply is clicked', async () => {
    mockPutSection.mockResolvedValue({});
    const user = userEvent.setup();
    render(<Wrapper><StylingCard card={card()} /></Wrapper>);
    await user.click(screen.getByTestId('styling-apply'));
    await waitFor(() => expect(mockPutSection).toHaveBeenCalled());
    const [section, body] = mockPutSection.mock.calls[0] ?? [];
    expect(section).toBe('themes');
    expect(body).toMatchObject({
      defaultId: 'custom',
      mode: 'dark',
      customColors: expect.objectContaining({ primary: '#ff6b35' }),
    });
  });

  it('routes to the portal section when scope=portal', async () => {
    mockPutSection.mockResolvedValue({});
    const user = userEvent.setup();
    render(
      <Wrapper>
        <StylingCard
          card={card({ scope: 'portal', layout: 'split-card', gradientFrom: '#10b981', gradientTo: '#0ea5e9', showSignup: false })}
        />
      </Wrapper>,
    );
    await user.click(screen.getByTestId('styling-apply'));
    await waitFor(() => expect(mockPutSection).toHaveBeenCalled());
    const [section, body] = mockPutSection.mock.calls[0] ?? [];
    expect(section).toBe('portal');
    expect(body).toMatchObject({ layout: 'split-card', gradientFrom: '#10b981', gradientTo: '#0ea5e9', showSignup: false });
  });

  it('routes to the branding section with current logo keys preserved', async () => {
    mockPutSection.mockResolvedValue({});
    mockFetchAllSettings.mockResolvedValue({
      themes: { defaultId: 'custom', mode: 'light', customColors: { primary: '', primaryFg: '', bg: '', fg: '', border: '', muted: '', danger: '', radius: '' } },
      branding: { logoH: 'logo-h', logoV: 'logo-v', favicon: 'fav', faviconSizes: null, preset: null, platformName: 'OldName' },
      login: { layout: 'split-right', solidColor: '', overlayText: '', imageUrls: [], showPasskey: true, showForgot: true, showRemember: true, showBeneficiary: true },
      portal: { layout: 'split-card', gradientFrom: '', gradientTo: '', imageKeys: [], imageUrls: [], overlayText: '', showSignup: true },
    });
    const user = userEvent.setup();
    render(<Wrapper><StylingCard card={card({ scope: 'branding', platformName: 'NewName' })} /></Wrapper>);
    await user.click(screen.getByTestId('styling-apply'));
    await waitFor(() => expect(mockPutSection).toHaveBeenCalled());
    const [section, body] = mockPutSection.mock.calls[0] ?? [];
    expect(section).toBe('branding');
    expect(body).toMatchObject({ logoHKey: 'logo-h', logoVKey: 'logo-v', faviconKey: 'fav', platformName: 'NewName', presetId: null });
  });

  it('routes to the login section with the proposed solid color', async () => {
    mockPutSection.mockResolvedValue({});
    const user = userEvent.setup();
    render(
      <Wrapper>
        <StylingCard card={card({ scope: 'login', layout: 'solid-color-modal', solidColor: '#1e3a8a' })} />
      </Wrapper>,
    );
    await user.click(screen.getByTestId('styling-apply'));
    await waitFor(() => expect(mockPutSection).toHaveBeenCalled());
    const [section, body] = mockPutSection.mock.calls[0] ?? [];
    expect(section).toBe('login');
    expect(body).toMatchObject({ layout: 'solid-color-modal', solidColor: '#1e3a8a' });
  });

  it('falls back to current settings when the LLM omits tokens', async () => {
    mockPutSection.mockResolvedValue({});
    mockFetchAllSettings.mockResolvedValue({
      themes: { defaultId: 'custom', mode: 'light', customColors: { primary: '#aaaaaa', primaryFg: '#bbbbbb', bg: '#cccccc', fg: '#dddddd', border: '#eeeeee', muted: '#010101', danger: '#020202', radius: '4px' } },
      branding: { logoH: null, logoV: null, favicon: null, faviconSizes: null, preset: null, platformName: 'X' },
      login: { layout: 'split-right', solidColor: '', overlayText: '', imageUrls: [], showPasskey: true, showForgot: true, showRemember: true, showBeneficiary: true },
      portal: { layout: 'split-card', gradientFrom: '', gradientTo: '', imageKeys: [], imageUrls: [], overlayText: '', showSignup: true },
    });
    const user = userEvent.setup();
    render(<Wrapper><StylingCard card={card({ tokens: { primary: 'red' } })} /></Wrapper>);
    await user.click(screen.getByTestId('styling-apply'));
    await waitFor(() => expect(mockPutSection).toHaveBeenCalled());
    const [, body] = mockPutSection.mock.calls[0] ?? [];
    expect((body as { customColors: { primary: string } }).customColors.primary).toBe('#aaaaaa');
  });
});
