/**
 * Reads internal documentation MDX files for the Translation Manager from
 * `apps/web/content/translations-docs/`. Each file contributes one entry in
 * the DocsSidebar nav. The first line of every file is expected to be a
 * `# Title` heading; the title is used as the sidebar label.
 *
 * Files are sorted by filename (which carries the canonical order via the
 * `NN-slug.mdx` numeric prefix), giving editors a predictable nav order.
 *
 * This module is server-only — it touches the filesystem. Pull it from
 * Server Components or API routes, never from a client bundle.
 */
import 'server-only';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

export interface TranslationDoc {
  /** Slug derived from the filename minus the `NN-` prefix and `.mdx` extension. */
  id: string;
  /** Human-readable title parsed from the first `# Heading` line. */
  title: string;
  /** Raw MDX body (without the leading title line). Renderer interprets markdown. */
  body: string;
}

const CONTENT_DIR = join(process.cwd(), 'content', 'translations-docs');

function deriveId(filename: string): string {
  return filename
    .replace(/\.mdx$/i, '')
    .replace(/^\d+-/, '');
}

function parseTitle(raw: string, fallback: string): { title: string; body: string } {
  const lines = raw.split(/\r?\n/);
  const firstHeading = lines.findIndex((l) => /^#\s+/.test(l));
  if (firstHeading === -1) {
    return { title: fallback, body: raw };
  }
  const title = lines[firstHeading]!.replace(/^#\s+/, '').trim();
  const body = lines
    .slice(firstHeading + 1)
    .join('\n')
    .replace(/^\n+/, '');
  return { title, body };
}

/**
 * Returns every `.mdx` file in `content/translations-docs/`, sorted by
 * filename. Throws on filesystem error so the API surface fails loud
 * during development.
 */
export async function listTranslationDocs(): Promise<TranslationDoc[]> {
  const entries = await readdir(CONTENT_DIR, { withFileTypes: true });
  const files = entries
    .filter((e) => e.isFile() && e.name.endsWith('.mdx'))
    .map((e) => e.name)
    .sort();

  const docs: TranslationDoc[] = [];
  for (const filename of files) {
    const raw = await readFile(join(CONTENT_DIR, filename), 'utf-8');
    const id = deriveId(filename);
    const { title, body } = parseTitle(raw, id);
    docs.push({ id, title, body });
  }
  return docs;
}
