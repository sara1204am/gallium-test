// REQ-23: classify a schema diff between two form versions into one of
// three buckets so the publish pipeline can decide whether to allow the
// change automatically or require a migration wizard.
//
//   safe         — no impact on stored responses; auto-publish.
//   forward-only — new captures use the new shape; old responses keep the
//                  pinned `schemaVersion`. Auto-publish, but the renderer must
//                  hydrate old responses with the pinned definition.
//   unsafe       — would break the read path of stored responses (e.g. a type
//                  change on a field that already has values). Requires a
//                  migration wizard before publish can proceed.

import type { LeafField } from '@ga10/shared';

export type DiffClass = 'safe' | 'forward-only' | 'unsafe';

export interface ClassifiedOp {
  fieldUid?: string;
  fieldKey?: string;
  kind: DiffClass;
  reason: string;
}

export interface ClassifyResult {
  overall: DiffClass;
  ops: ClassifiedOp[];
}

function indexByUid(fields: LeafField[]): Map<string, LeafField> {
  const out = new Map<string, LeafField>();
  for (const f of fields) {
    if (f.uid) out.set(f.uid, f);
  }
  return out;
}

export function classifyOperation(prev: LeafField[], next: LeafField[]): ClassifyResult {
  const ops: ClassifiedOp[] = [];
  const prevByUid = indexByUid(prev);
  const nextByUid = indexByUid(next);

  for (const [uid, pf] of prevByUid) {
    const nf = nextByUid.get(uid);
    if (!nf) {
      if (pf.deprecated) {
        ops.push({ fieldUid: uid, fieldKey: pf.key, kind: 'forward-only', reason: 'deprecated field removed' });
      } else {
        ops.push({ fieldUid: uid, fieldKey: pf.key, kind: 'unsafe', reason: 'active field removed' });
      }
      continue;
    }
    if (pf.type !== nf.type) {
      ops.push({
        fieldUid: uid,
        fieldKey: nf.key,
        kind: 'unsafe',
        reason: `type changed: ${pf.type} → ${nf.type}`,
      });
      continue;
    }
    if (pf.key !== nf.key) {
      ops.push({
        fieldUid: uid,
        fieldKey: nf.key,
        kind: 'forward-only',
        reason: `key renamed: ${pf.key} → ${nf.key}`,
      });
    }
    const pReq = Boolean(pf.validators?.required);
    const nReq = Boolean(nf.validators?.required);
    if (!pReq && nReq) {
      ops.push({
        fieldUid: uid,
        fieldKey: nf.key,
        kind: 'forward-only',
        reason: 'required toggled on',
      });
    }
  }

  for (const [uid, nf] of nextByUid) {
    if (!prevByUid.has(uid)) {
      ops.push({ fieldUid: uid, fieldKey: nf.key, kind: 'safe', reason: 'new field added' });
    }
  }

  let overall: DiffClass = 'safe';
  for (const op of ops) {
    if (op.kind === 'unsafe') {
      overall = 'unsafe';
      break;
    }
    if (op.kind === 'forward-only') overall = 'forward-only';
  }

  return { overall, ops };
}
