// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import enMessages from '../../../../../messages/en.json';
import type { RecognizedSpec } from '@ga10/shared';
import { DocumentImportReviewPanel } from './DocumentImportReviewPanel';

afterEach(() => cleanup());

const spec: RecognizedSpec = {
  pages: [{ size: 'A4', orientation: 'portrait', blocks: [
    { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.1, w: 0.5, h: 0.05 }, role: 'header', text: 'Título', confidence: 0.9 },
    { id: 'b2', type: 'image', bbox: { x: 0.1, y: 0.3, w: 0.2, h: 0.1 }, role: 'body', confidence: 0.6 },
  ] }],
  palette: { primary: '#000', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: [],
};

function renderPanel(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

describe('DocumentImportReviewPanel', () => {
  it('renders one row per detected block', () => {
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={vi.fn()} onSetBlockType={vi.fn()} onGenerate={vi.fn()} onCancel={vi.fn()} busy={false} />);
    expect(screen.getByText('Título')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(2);
  });

  it('calls onDeleteBlock with the block id', () => {
    const onDeleteBlock = vi.fn();
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={onDeleteBlock} onSetBlockType={vi.fn()} onGenerate={vi.fn()} onCancel={vi.fn()} busy={false} />);
    fireEvent.click(screen.getAllByLabelText(enMessages.reports.docImport.delete)[0]!);
    expect(onDeleteBlock).toHaveBeenCalledWith('b1');
  });

  it('calls onGenerate with the chosen mode', () => {
    const onGenerate = vi.fn();
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={vi.fn()} onSetBlockType={vi.fn()} onGenerate={onGenerate} onCancel={vi.fn()} busy={false} />);
    fireEvent.click(screen.getByText(enMessages.reports.docImport.modeCreate));
    fireEvent.click(screen.getByText(enMessages.reports.docImport.generate));
    expect(onGenerate).toHaveBeenCalledWith('create');
  });

  it('calls onSetBlockType when a block type is changed', () => {
    const onSetBlockType = vi.fn();
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={vi.fn()} onSetBlockType={onSetBlockType} onGenerate={vi.fn()} onCancel={vi.fn()} busy={false} />);
    const selects = screen.getAllByLabelText(enMessages.reports.docImport.blockType);
    fireEvent.change(selects[0]!, { target: { value: 'qr' } });
    expect(onSetBlockType).toHaveBeenCalledWith('b1', 'qr');
  });

  it('calls onRefine with a preset instruction when a preset chip is clicked', () => {
    const onRefine = vi.fn();
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={vi.fn()} onSetBlockType={vi.fn()} onGenerate={vi.fn()} onCancel={vi.fn()} onRefine={onRefine} refining={false} busy={false} />);
    fireEvent.click(screen.getByText(enMessages.reports.docImport.refinePresetModernize));
    expect(onRefine).toHaveBeenCalledWith(expect.stringContaining('Modernize'));
  });

  it('calls onRefine with the typed free-text instruction', () => {
    const onRefine = vi.fn();
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={vi.fn()} onSetBlockType={vi.fn()} onGenerate={vi.fn()} onCancel={vi.fn()} onRefine={onRefine} refining={false} busy={false} />);
    const input = screen.getByPlaceholderText(enMessages.reports.docImport.refinePlaceholder);
    fireEvent.change(input, { target: { value: 'make the title bigger' } });
    fireEvent.click(screen.getByText(enMessages.reports.docImport.refineRun));
    expect(onRefine).toHaveBeenCalledWith('make the title bigger');
  });

  it('renders the preview overlay when previewImage + onSetBlockBbox are provided', () => {
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={vi.fn()} onSetBlockType={vi.fn()} onGenerate={vi.fn()} onCancel={vi.fn()} busy={false} previewImage="UFY=" onSetBlockBbox={vi.fn()} onSetBlockBinding={vi.fn()} />);
    expect(screen.getByRole('img')).toBeInTheDocument();
    expect(screen.getAllByTestId('bbox').length).toBeGreaterThan(0);
  });

  it('calls onSetBlockBinding when a binding field changes', () => {
    const onSetBlockBinding = vi.fn();
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={vi.fn()} onSetBlockType={vi.fn()} onGenerate={vi.fn()} onCancel={vi.fn()} busy={false} previewImage="x" onSetBlockBbox={vi.fn()} onSetBlockBinding={onSetBlockBinding} />);
    const bindingInput = screen.getAllByLabelText(enMessages.reports.docImport.blockBinding)[0]!;
    fireEvent.change(bindingInput, { target: { value: 'persona.nombre' } });
    expect(onSetBlockBinding).toHaveBeenCalledWith('b1', 'persona.nombre');
  });
});
