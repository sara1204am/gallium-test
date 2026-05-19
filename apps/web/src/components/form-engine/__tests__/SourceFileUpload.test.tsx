// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SourceFileUpload } from '../upload/SourceFileUpload';
import { renderWithProviders } from './test-utils';

// Mock the api module the upload hook calls — keeps the test offline.
const uploadSourceFile = vi.fn();
vi.mock('@/lib/api/form-engine', () => ({
  uploadSourceFile: (...args: unknown[]) => uploadSourceFile(...args),
}));

function pdf(name = 'intake.pdf'): File {
  return new File(['%PDF-1.4 mock'], name, { type: 'application/pdf' });
}

describe('SourceFileUpload', () => {
  it('renders a clickable dropzone', () => {
    renderWithProviders(<SourceFileUpload />);
    expect(screen.getByTestId('fe-dropzone')).toBeInTheDocument();
  });

  it('queues a selected file and rejects an unsupported type', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SourceFileUpload />);
    const input = screen
      .getByTestId('fe-source-upload')
      .querySelector('input[type="file"]') as HTMLInputElement;

    await user.upload(input, pdf());
    expect(screen.getByText('intake.pdf')).toBeInTheDocument();

    // `userEvent.upload` honours the `accept` attribute and would silently
    // drop a `.txt` file; fire the change directly to exercise the
    // component's own type guard.
    const txt = new File(['x'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(input, { target: { files: [txt] } });
    expect(screen.getByText(/Unsupported file type/)).toBeInTheDocument();
  });

  it('uploads queued files and reports the new form id', async () => {
    const user = userEvent.setup();
    uploadSourceFile.mockResolvedValue({
      formId: 'wf-new',
      fileName: 'intake.pdf',
      fileSize: 13,
      fileType: 'application/pdf',
      fileKey: 'form-engine/intake.pdf',
    });
    const onUploaded = vi.fn();
    renderWithProviders(
      <SourceFileUpload componentId="cmp-1" onUploaded={onUploaded} />,
    );
    const input = screen
      .getByTestId('fe-source-upload')
      .querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, pdf());

    await user.click(screen.getByRole('button', { name: /Upload all/ }));

    await waitFor(() => expect(onUploaded).toHaveBeenCalledWith('wf-new'));
    expect(uploadSourceFile).toHaveBeenCalledWith(
      expect.any(File),
      expect.objectContaining({ componentId: 'cmp-1' }),
    );
    expect(screen.getByTestId('fe-upload-status')).toHaveAttribute(
      'data-status',
      'done',
    );
  });
});
