// Library demo data — 100 visible resources (50 "complete" + 50 "random")
// for /library. Idempotent: re-runs delete the `seed-lib-` rows (and their
// cascade children) first.

import { ADMIN_USER_ID, HQ_OFFICE_ID, type Prisma, PrismaClient } from './seed-shared';

const prisma = new PrismaClient();

export async function seedLibrary(): Promise<void> {
  // Deterministic PRNG so re-runs produce identical data.
  let _s = 0x9e3779b9;
  const rand = () => {
    _s = (_s * 1664525 + 1013904223) >>> 0;
    return _s / 0xffffffff;
  };
  const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)] as T;
  const chance = (p: number) => rand() < p;

  const TYPES = ['document', 'image', 'video', 'audio', 'link', 'embed'] as const;
  const CATEGORIES = ['Finance', 'Design', 'HR', 'Product', 'Marketing', 'Engineering', 'Legal', 'Research', 'IT', 'Company', 'Facilities'] as const;
  const STATUSES = ['published', 'draft', 'archived'] as const;
  const SCAN = ['CLEAN', 'PENDING', 'INFECTED'] as const;
  const TAG_POOL = ['q3', 'report', 'onboarding', 'design-system', 'budget', 'roadmap', 'policy', 'research', 'launch', 'retro', 'spec', 'guide', 'template', 'review', '2025', 'final', 'confidential', 'public', 'internal', 'draft'];
  const NOUNS = ['Financial Report', 'Brand Guidelines', 'Onboarding Guide', 'Product Roadmap', 'Marketing Plan', 'Architecture Spec', 'Privacy Policy', 'Research Notes', 'Launch Checklist', 'Team Retro', 'Budget Forecast', 'Design Tokens', 'Release Notes', 'Style Guide', 'Incident Report'];
  const FILE_META: Record<string, { ext: string; mime: string }[]> = {
    document: [{ ext: 'pdf', mime: 'application/pdf' }, { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }, { ext: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }],
    image: [{ ext: 'png', mime: 'image/png' }, { ext: 'jpg', mime: 'image/jpeg' }, { ext: 'svg', mime: 'image/svg+xml' }],
    video: [{ ext: 'mp4', mime: 'video/mp4' }, { ext: 'mov', mime: 'video/quicktime' }],
    audio: [{ ext: 'mp3', mime: 'audio/mpeg' }],
  };

  const now = Date.now();
  const DAY = 24 * 60 * 60 * 1000;
  const slug = (s: string) => s.replace(/\s+/g, '-').toLowerCase();
  const tagsFor = () => {
    const target = 1 + Math.floor(rand() * 4);
    const out = new Set<string>();
    while (out.size < target) out.add(pick(TAG_POOL));
    return [...out];
  };

  const rows: Prisma.libraryCreateManyInput[] = [];
  for (let i = 0; i < 100; i++) {
    const type = TYPES[i % TYPES.length] as string;
    const isFile = type === 'document' || type === 'image' || type === 'video' || type === 'audio';
    const metas = FILE_META[type];
    const fm = isFile && metas ? metas[i % metas.length] : undefined;
    const baseName = `${pick(NOUNS)} ${i + 1}`;
    const createdAt = new Date(now - Math.floor(rand() * 120) * DAY - Math.floor(rand() * DAY));
    const id = `seed-lib-${String(i).padStart(3, '0')}`;
    const displayName = isFile && fm ? `${baseName}.${fm.ext}` : baseName;
    const status = pick(STATUSES);
    const scanStatus = isFile ? pick(SCAN) : 'CLEAN';
    const fileVersion = 1 + Math.floor(rand() * 3);
    const viewCount = Math.floor(rand() * 5000);
    const downloadCount = Math.floor(rand() * Math.max(1, viewCount / 4));
    const updatedAt = new Date(createdAt.getTime() + Math.floor(rand() * 30) * DAY).getTime();
    const expiresAt = new Date(now + (30 + Math.floor(rand() * 300)) * DAY);
    // Every row gets an aiSummary + aiTranscript. Non-media types get a
    // placeholder note so the column is never null in the UI table.
    const aiSummary = `AI summary for ${baseName}: a concise overview generated for demo purposes covering the key points of this resource.`;
    const aiTranscript = type === 'audio' || type === 'video'
      ? `Transcript for ${baseName}: [00:00] Intro. [00:30] Main content. [02:00] Wrap-up.`
      : `Transcript for ${baseName}: not applicable (${type}).`;
    const quickLink = (i % 2 === 0 ? 'seedqlc' : 'seedqlr') + String(i).padStart(3, '0');
    const description = `Complete demo resource #${i + 1}: ${baseName}. Fully populated for UI and E2E coverage.`;
    const url = type === 'link' || type === 'embed'
      ? `https://example.com/resource/${i}`
      : `https://cdn.example.com/${id}`;
    // Every row gets an embedCode. Non-embed types get a placeholder div so the
    // /library preview iframe has something to render in the demo.
    const embedCode = type === 'embed'
      ? `<iframe src="https://example.com/embed/${i}" title="${baseName}"></iframe>`
      : `<div data-stub="embed" data-type="${type}">Embed stub for ${baseName} (${type})</div>`;
    // fileKey is the MinIO object reference. For file types it's the stored
    // object; for link/embed it's a virtual pointer at the external URL.
    const fileKey = isFile
      ? `library/seed/${id}.${fm?.ext ?? 'bin'}`
      : `library/external/${id}.url`;

    rows.push({
      id,
      name: displayName,
      description,
      type,
      fileName: isFile && fm ? `${slug(baseName)}.${fm.ext}` : `${slug(baseName)}.url`,
      fileSize: isFile ? 10_000 + Math.floor(rand() * 80_000_000) : 1_000 + Math.floor(rand() * 9_000),
      fileKey,
      fileMime: isFile && fm ? fm.mime : 'text/html',
      url,
      embedCode,
      categoryCt: pick(CATEGORIES),
      tags: tagsFor(),
      quickLink,
      status,
      sortOrder: i,
      viewCount,
      downloadCount,
      officeId: HQ_OFFICE_ID,
      createdAt,
      updatedAt,
      createdBy: ADMIN_USER_ID,
      updatedBy: ADMIN_USER_ID,
      expiresAt,
      scanStatus,
      softDelete: false,
      fileVersion,
      aiSummary,
      aiTranscript,
    });
  }

  // Idempotent reset: remove prior seed-lib rows + their cascade children first.
  const ids = rows.map((r) => r.id as string);
  await prisma.library_favorite.deleteMany({ where: { libraryId: { in: ids } } });
  await prisma.library_log.deleteMany({ where: { libraryId: { in: ids } } });
  await prisma.library.deleteMany({ where: { id: { in: ids } } });
  await prisma.library.createMany({ data: rows });
  console.log(`  ✓ Seeded ${rows.length} library resources (50 complete + 50 random) for HQ office`);
}
