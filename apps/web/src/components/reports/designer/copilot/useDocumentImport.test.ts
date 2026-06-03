// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useDocumentImport } from './useDocumentImport';

let wsOnMessage: ((event: string, payload: unknown) => void) | undefined;
vi.mock('@/hooks/useWebSocket', () => ({
  useWebSocket: (opts?: { onMessage?: (e: string, p: unknown) => void }) => {
    wsOnMessage = opts?.onMessage;
    return { connected: true, status: 'connected', lastMessage: null };
  },
}));

const SPEC = {
  pages: [{ size: 'A4', orientation: 'portrait', blocks: [
    { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.1, w: 0.5, h: 0.05 }, role: 'header', text: 'X', confidence: 1 },
    { id: 'b2', type: 'image', bbox: { x: 0.1, y: 0.3, w: 0.2, h: 0.1 }, role: 'body', confidence: 1 },
  ] }],
  palette: { primary: '#000', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: [],
};

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ spec: SPEC }) }));
});
afterEach(() => vi.restoreAllMocks());

const png = new File([new Uint8Array([1])], 'r.png', { type: 'image/png' });

describe('useDocumentImport', () => {
  it('moves idle -> analyzing -> review and stores the spec', async () => {
    const { result } = renderHook(() => useDocumentImport());
    expect(result.current.status).toBe('idle');
    await act(async () => { await result.current.analyze(png); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    expect(result.current.spec?.pages[0]?.blocks).toHaveLength(2);
  });

  it('deleteBlock removes a block from the working spec', async () => {
    const { result } = renderHook(() => useDocumentImport());
    await act(async () => { await result.current.analyze(png); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    act(() => result.current.deleteBlock('b1'));
    expect(result.current.spec?.pages[0]?.blocks.map((b) => b.id)).toEqual(['b2']);
  });

  it('setBlockType reclassifies a block', async () => {
    const { result } = renderHook(() => useDocumentImport());
    await act(async () => { await result.current.analyze(png); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    act(() => result.current.setBlockType('b2', 'qr'));
    expect(result.current.spec?.pages[0]?.blocks.find((b) => b.id === 'b2')?.type).toBe('qr');
  });

  it('reset returns to idle and clears the spec', async () => {
    const { result } = renderHook(() => useDocumentImport());
    await act(async () => { await result.current.analyze(png); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    act(() => result.current.reset());
    expect(result.current.status).toBe('idle');
    expect(result.current.spec).toBeNull();
  });

  it('analyze sets error status + errorCode on a failed response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: { code: 'invalid_file' } }) }));
    const { result } = renderHook(() => useDocumentImport());
    await act(async () => { await result.current.analyze(png); });
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.errorCode).toBe('invalid_file');
  });

  it('generate returns the canvas and settles status back to review on success', async () => {
    const canvas = { schemaVersion: 1, pages: [], selectedPageId: null, selectedElementIds: [] };
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ spec: SPEC }) })   // analyze
      .mockResolvedValueOnce({ ok: true, json: async () => ({ canvasState: canvas, templateId: 't1' }) }), // generate
    );
    const { result } = renderHook(() => useDocumentImport());
    await act(async () => { await result.current.analyze(png); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    let out: unknown;
    await act(async () => { out = await result.current.generate('create', 'Doc'); });
    expect(out).toEqual({ canvasState: canvas, templateId: 't1' });
    await waitFor(() => expect(result.current.status).toBe('review'));
  });

  it('refine posts the spec + instruction and replaces the spec on success', async () => {
    const refined = { ...SPEC, fontFamily: 'modern' };
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ spec: SPEC }) })       // analyze (image sync)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ spec: refined }) }),   // refine
    );
    const { result } = renderHook(() => useDocumentImport());
    const png = new File([new Uint8Array([1])], 'r.png', { type: 'image/png' });
    await act(async () => { await result.current.analyze(png); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    await act(async () => { await result.current.refine('Modernize the design'); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    expect(result.current.spec?.fontFamily).toBe('modern');
  });

  it('handles the async DOCX path: analyze -> converting -> ws job:done -> recognize -> review', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 202, json: async () => ({ async: true, importId: 'imp-1', jobId: 'job-1' }) }) // import-document
      .mockResolvedValueOnce({ ok: true, json: async () => ({ spec: SPEC }) }), // recognize-converted
    );
    const { result } = renderHook(() => useDocumentImport());
    const docx = new File([new Uint8Array([1])], 'r.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    await act(async () => { await result.current.analyze(docx); });
    await waitFor(() => expect(result.current.status).toBe('converting'));
    // Simulate the worker finishing:
    await act(async () => { wsOnMessage?.('job:done', { jobId: 'job-1', result: { importId: 'imp-1' } }); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(result.current.spec?.pages[0]?.blocks).toHaveLength(SPEC.pages[0]!.blocks.length);
  });

  it('stores previewImage from the analyze response and edits bbox/binding', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ spec: SPEC, previewImage: 'PVDATA' }) }));
    const { result } = renderHook(() => useDocumentImport());
    const png = new File([new Uint8Array([1])], 'r.png', { type: 'image/png' });
    await act(async () => { await result.current.analyze(png); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    expect(result.current.previewImage).toBe('PVDATA');

    const id = result.current.spec!.pages[0]!.blocks[0]!.id;
    act(() => result.current.setBlockBbox(id, { x: 0.2, y: 0.3, w: 0.4, h: 0.1 }));
    expect(result.current.spec!.pages[0]!.blocks[0]!.bbox).toEqual({ x: 0.2, y: 0.3, w: 0.4, h: 0.1 });

    act(() => result.current.setBlockBinding(id, 'persona.nombre'));
    expect(result.current.spec!.pages[0]!.blocks[0]!.binding).toBe('persona.nombre');
    act(() => result.current.setBlockBinding(id, ''));
    expect(result.current.spec!.pages[0]!.blocks[0]!.binding).toBeUndefined();
  });
});
