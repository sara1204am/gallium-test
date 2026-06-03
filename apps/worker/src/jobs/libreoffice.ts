// DOCX → PDF via headless LibreOffice. First child_process usage in the worker.
// Verified in deploy (the worker Docker image installs `libreoffice`); the unit
// test mocks child_process/fs to verify the invocation + temp-file handling.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const execFileP = promisify(execFile);
const SOFFICE = process.env.SOFFICE_PATH ?? 'soffice';
const TIMEOUT_MS = Number(process.env.REPORT_JOB_TIMEOUT_MS) || 60_000;

export async function convertDocxToPdf(docx: Buffer): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'docx-'));
  try {
    const inPath = join(dir, 'in.docx');
    await writeFile(inPath, docx);
    // Headless conversion. UserInstallation points the LO profile at a writable
    // temp dir (the container runs as non-root, $HOME may be read-only).
    await execFileP(
      SOFFICE,
      ['--headless', `-env:UserInstallation=file://${join(dir, 'lo')}`, '--convert-to', 'pdf', '--outdir', dir, inPath],
      { timeout: TIMEOUT_MS },
    );
    return await readFile(join(dir, 'in.pdf'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
