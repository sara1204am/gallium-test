// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import enMessages from '../../../../../messages/en.json';
import type { WizardColumn } from '../wizard.types';
import { DataPreview } from './DataPreview';

afterEach(() => cleanup());

// DataPreview reads `reports.wizard.dataPreview` via useTranslations, so it must
// render inside a provider just like the real app.
function renderPreview(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

const plain: WizardColumn = { key: 'a', label: 'A', type: 'number', visible: true };
const calc: WizardColumn = {
  key: '_calc_1', label: 'Sum', type: 'number', visible: true,
  isCalculated: true, expression: '{{a}} + {{b}}',
};

describe('DataPreview calculated columns', () => {
  it('evaluates the expression per row instead of showing a blank cell', () => {
    renderPreview(<DataPreview columns={[plain, calc]} rows={[{ a: 2, b: 3 }]} />);
    expect(screen.getByText('2')).toBeInTheDocument(); // plain field
    expect(screen.getByText('5')).toBeInTheDocument(); // evaluated {{a}} + {{b}}
  });

  it('renders a placeholder (not a crash) for an invalid expression', () => {
    const bad: WizardColumn = {
      key: '_calc_2', label: 'Bad', type: 'number', visible: true,
      isCalculated: true, expression: '{{a}} +',
    };
    renderPreview(<DataPreview columns={[bad]} rows={[{ a: 1 }]} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});
