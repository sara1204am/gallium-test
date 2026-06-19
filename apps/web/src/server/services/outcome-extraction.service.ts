// REQ-D: Outcome extraction. Given a completed/approved form assignment,
// reads the latest form_response values, maps them through indicator_field_binding
// rules, and upserts measurement rows (delete-then-insert per response).
//
// Called NON-FATALLY from submitForm (auto-approve path) and approveForm.
// Errors must never surface to the user — callers catch and log.warn.

import type { RequestContext } from '../http/context';

interface BindingWithIndicator {
  id: string;
  fieldName: string;
  indicatorId: string;
  scaleId: string;
  valueMap: unknown;
  indicator: { id: string; code: string };
}

interface ScaleOptionLookup {
  rank: number | null;
  isNA: boolean;
}

interface MeasurementInsertRow {
  indicatorId: string;
  beneficiaryId: string;
  scaleId: string;
  officeId: string | null;
  valueNum: number | null;
  valueCode: string;
  measuredOn: Date;
  sourceResponseId: string;
  sourceAssignmentId: string;
  sourceFieldName: string;
  sourceFormDefinitionId: string;
  updatedAt: number;
}

export async function extractMeasurementsForAssignment(
  ctx: RequestContext,
  assignmentId: string,
): Promise<{ inserted: number }> {
  // 1. Load assignment
  const assignment = await ctx.prisma.beneficiary_form_assignment.findUnique({
    where: { id: assignmentId },
    select: {
      id: true,
      beneficiaryId: true,
      formDefinitionId: true,
      beneficiary: { select: { officeId: true } },
    },
  });
  if (!assignment) return { inserted: 0 };

  const { beneficiaryId, formDefinitionId } = assignment;

  // 2. Load latest form_response
  const response = await ctx.prisma.form_response.findFirst({
    where: { recordModel: 'beneficiary_form_assignment', recordId: assignmentId },
    orderBy: { submittedAt: 'desc' },
    select: { id: true, values: true, submittedAt: true },
  });
  if (!response) return { inserted: 0 };

  // 3. Load bindings
  const bindings = await ctx.prisma.indicator_field_binding.findMany({
    where: { formDefinitionId, softDelete: false },
    include: { indicator: { select: { id: true, code: true } } },
  });

  if (bindings.length === 0) {
    await ctx.prisma.measurement.deleteMany({ where: { sourceResponseId: response.id } });
    return { inserted: 0 };
  }

  // 4. Load scale_options for distinct scaleIds
  const distinctScaleIds = [...new Set(bindings.map((b) => b.scaleId))];
  const scaleOptions = await ctx.prisma.scale_option.findMany({
    where: { scaleId: { in: distinctScaleIds } },
  });

  // Build Map<scaleId, Map<code, ScaleOptionLookup>>
  const optionsByScale = new Map<string, Map<string, ScaleOptionLookup>>();
  for (const opt of scaleOptions) {
    let scaleMap = optionsByScale.get(opt.scaleId);
    if (!scaleMap) {
      scaleMap = new Map<string, ScaleOptionLookup>();
      optionsByScale.set(opt.scaleId, scaleMap);
    }
    scaleMap.set(opt.code, { rank: opt.rank, isNA: opt.isNA });
  }

  // 5. Build rows
  const values = response.values as Record<string, unknown>;
  const measuredOn = response.submittedAt ?? new Date();
  const officeId = assignment.beneficiary.officeId ?? null;

  const rows: MeasurementInsertRow[] = [];

  for (const binding of bindings as BindingWithIndicator[]) {
    const raw = values[binding.fieldName];
    if (raw === null || raw === undefined || raw === '') continue;

    const valueMap = binding.valueMap as Record<string, string> | null;
    const code = String(valueMap?.[String(raw)] ?? raw);

    const scaleMap = optionsByScale.get(binding.scaleId);
    const opt = scaleMap?.get(code);
    const valueNum = opt && !opt.isNA && opt.rank != null ? opt.rank : null;

    rows.push({
      indicatorId: binding.indicatorId,
      beneficiaryId,
      scaleId: binding.scaleId,
      officeId,
      valueNum,
      valueCode: code,
      measuredOn,
      sourceResponseId: response.id,
      sourceAssignmentId: assignmentId,
      sourceFieldName: binding.fieldName,
      sourceFormDefinitionId: formDefinitionId,
      updatedAt: Math.floor(Date.now() / 1000),
    });
  }

  // 6. Transaction: delete-then-insert
  await ctx.prisma.$transaction(async (tx) => {
    await tx.measurement.deleteMany({ where: { sourceResponseId: response.id } });
    if (rows.length > 0) {
      await tx.measurement.createMany({ data: rows });
    }
  });

  // 7. Side-effect: update beneficiary.riskLevelCt if overall_case_risk binding present
  const riskBinding = (bindings as BindingWithIndicator[]).find(
    (b) => b.indicator.code === 'overall_case_risk',
  );
  if (riskBinding) {
    const riskRow = rows.find((r) => r.indicatorId === riskBinding.indicatorId);
    if (riskRow) {
      await ctx.prisma.beneficiary.update({
        where: { id: beneficiaryId },
        data: {
          riskLevelCt: riskRow.valueCode,
          updatedAt: Math.floor(Date.now() / 1000),
        },
      });
    }
  }

  return { inserted: rows.length };
}
