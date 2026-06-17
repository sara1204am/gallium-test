import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('node:child_process', () => ({ execFile: vi.fn() }));
vi.mock('node:fs/promises', () => ({
  mkdtemp: vi.fn().mockResolvedValue('/tmp/docx-x'),
  writeFile: vi.fn().mockResolvedValue(undefined),
  readFile: vi.fn().mockResolvedValue(Buffer.from('%PDF-1.4 fake')),
  rm: vi.fn().mockResolvedValue(undefined),
}));

import { execFile } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { convertDocxToPdf } from './libreoffice';

beforeEach(() => {
  // execFile is callback-style; make it call back success.
  vi.mocked(execFile).mockImplementation(((_cmd: string, _args: string[], _opts: unknown, cb: (e: Error | null) => void) => {
    cb(null);
    return {} as never;
  }) as never);
});

describe('convertDocxToPdf', () => {
  it('invokes soffice headless --convert-to pdf and returns the PDF buffer', async () => {
    const out = await convertDocxToPdf(Buffer.from('docx-bytes'));
    expect(out.subarray(0, 4).toString()).toBe('%PDF');
    const args = vi.mocked(execFile).mock.calls[0]![1] as string[];
    expect(args).toContain('--headless');
    expect(args).toContain('--convert-to');
    expect(args).toContain('pdf');
    expect(args.some((a) => a.startsWith('-env:UserInstallation='))).toBe(true);
    expect(readFile).toHaveBeenCalled();
    expect(rm).toHaveBeenCalled(); // temp dir cleaned up
  });
});
