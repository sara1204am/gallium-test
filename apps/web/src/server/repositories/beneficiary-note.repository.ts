import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

const NOTE_SELECT = {
  id: true,
  beneficiaryId: true,
  body: true,
  color: true,
  x: true,
  y: true,
  w: true,
  h: true,
  zIndex: true,
  createdBy: true,
  createdAt: true,
  updatedAt: true,
  author: { select: { id: true, firstName: true, lastName: true } },
} as const;

export type BeneficiaryNoteRow = {
  id: string;
  beneficiaryId: string;
  body: string;
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  author: { id: string; firstName: string | null; lastName: string | null } | null;
};

export async function listNotes(db: Db, beneficiaryId: string): Promise<BeneficiaryNoteRow[]> {
  return db.beneficiary_note.findMany({
    where: { beneficiaryId, softDelete: false },
    select: NOTE_SELECT,
    orderBy: { zIndex: 'asc' },
  }) as Promise<BeneficiaryNoteRow[]>;
}

export async function findNoteById(db: Db, id: string): Promise<BeneficiaryNoteRow | null> {
  return db.beneficiary_note.findFirst({
    where: { id, softDelete: false },
    select: NOTE_SELECT,
  }) as Promise<BeneficiaryNoteRow | null>;
}

export async function maxZIndex(db: Db, beneficiaryId: string): Promise<number> {
  const top = await db.beneficiary_note.aggregate({
    where: { beneficiaryId, softDelete: false },
    _max: { zIndex: true },
  });
  return top._max.zIndex ?? 0;
}

export async function createNote(
  db: Db,
  data: {
    beneficiaryId: string;
    body: string;
    color: string;
    x: number;
    y: number;
    w: number;
    h: number;
    zIndex: number;
    createdBy: string | null;
  },
): Promise<BeneficiaryNoteRow> {
  return db.beneficiary_note.create({ data, select: NOTE_SELECT }) as Promise<BeneficiaryNoteRow>;
}

export async function updateNote(
  db: Db,
  id: string,
  data: Partial<{ body: string; color: string; x: number; y: number; w: number; h: number; zIndex: number }>,
): Promise<BeneficiaryNoteRow> {
  return db.beneficiary_note.update({ where: { id }, data, select: NOTE_SELECT }) as Promise<BeneficiaryNoteRow>;
}

export async function softDeleteNote(db: Db, id: string): Promise<void> {
  await db.beneficiary_note.update({ where: { id }, data: { softDelete: true } });
}
