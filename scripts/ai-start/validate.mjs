// Component validation (RF-03) — the "start" step for declarative components.
// Pure: no I/O. Returns an i18n-free Validation; the caller translates reasonCode.

/** @returns {{status:'ok'|'error', reasonCode?:string, reasonParams?:Record<string,string>}} */
function err(reasonCode, reasonParams) {
  return reasonParams
    ? { status: 'error', reasonCode, reasonParams }
    : { status: 'error', reasonCode };
}

const OK = { status: 'ok' };

function validateSkill(component) {
  if (!component.raw || !component.raw.trim()) return err('skill.unreadable');
  if (!component.description || !component.description.trim()) return err('skill.no-description');
  const hasTitle = component.raw.split('\n').some((line) => line.startsWith('# '));
  if (!hasTitle) return err('skill.no-title');
  return OK;
}

function validateAgent(component, allComponents) {
  let a;
  try {
    a = JSON.parse(component.raw);
  } catch {
    return err('agent.missing-id');
  }
  if (!a || !a.id) return err('agent.missing-id');
  if (!a.model) return err('agent.no-model', { id: a.id });
  if (!a.triggers || !a.triggers.length) return err('agent.no-triggers', { id: a.id });
  if (!a.responsibilities || !a.responsibilities.length)
    return err('agent.no-responsibilities', { id: a.id });

  if (component.type === 'sub-agent') {
    const knownIds = new Set(
      allComponents.filter((c) => c.type === 'agent' || c.type === 'sub-agent').map((c) => c.id),
    );
    for (const dep of a.depends_on || []) {
      if (!knownIds.has(dep)) return err('subAgent.unresolvedDep', { dep });
    }
  }
  return OK;
}

/**
 * Validate ("start") a single component.
 * @param {{id,type,source,description,raw}} component
 * @param {Array} allComponents the full discovered list (for dependency resolution)
 * @returns {{status:'ok'|'error', reasonCode?:string, reasonParams?:Record<string,string>}}
 */
export function validateComponent(component, allComponents = []) {
  switch (component.type) {
    case 'skill':
      return validateSkill(component);
    case 'agent':
    case 'sub-agent':
      return validateAgent(component, allComponents);
    default:
      return OK; // Unknown/custom types pass by default (extensible).
  }
}
