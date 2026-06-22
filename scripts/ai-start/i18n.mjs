// Bilingual message catalog (RF-01). Every string is short (RNF-03).
// makeT(lang) returns a translator: t(key, params) with {placeholder} interpolation.
// Validation reason codes are translated here too, so validate.mjs stays i18n-free.

export const SUPPORTED_LANGS = ['en', 'es'];

const MESSAGES = {
  en: {
    'banner.title': 'AI Environment Startup',
    'lang.prompt': 'Language — Idioma (en/es)',
    'discover.running': 'Discovering AI components…',
    'discover.summary':
      '{total} components found — {skill} skills, {agent} agents, {subAgent} sub-agents',
    'discover.none': 'No AI components found. Check ai.config.json sources.',
    'state.header': 'Current status',
    'state.active': 'already active',
    'state.new': 'new',
    'state.changed': 'changed',
    'state.allActive':
      'All components are already active. Nothing to start (use --force to re-validate).',
    'restart.none': 'No active components to restart.',
    'restart.prompt':
      'Restart active components? Numbers (comma-separated), "all", or Enter to cancel',
    'restart.selected': '{count} component(s) marked for restart.',
    'restart.cancelled': 'No components selected — nothing restarted.',
    'start.header': 'Starting components',
    'start.started': 'started',
    'start.error': 'error',
    'start.skipped': 'skipped (already active)',
    'summary.header': 'Summary',
    'summary.counts': '{total} total · {ok} ✓ · {error} ✗ · {skipped} skipped',
    'col.name': 'Name',
    'col.type': 'Type',
    'col.status': 'Status',
    'col.description': 'Description',
    'export.prompt': 'Export a Markdown report? (y/N)',
    'export.pathPrompt': 'Destination directory',
    'export.done': 'Report saved to {path}',
    'export.skipped': 'Report not exported.',
    'export.failed': 'Could not write report: {error}',
    'report.title': 'AI Environment — Startup Report',
    'report.dateTime': 'Date/Time',
    'report.os': 'Operating System',
    'report.componentsHeader': 'Components',
    'report.issuesHeader': 'Warnings & Errors',
    'report.noIssues': 'No warnings or errors.',
    done: 'Done.',
    // Validation reason codes
    'reason.skill.unreadable': 'file could not be read or parsed',
    'reason.skill.no-description': 'missing "description" in frontmatter',
    'reason.skill.no-title': 'missing a Markdown "# " title',
    'reason.agent.missing-id': 'manifest entry has no "id"',
    'reason.agent.no-model': 'agent "{id}" has no "model"',
    'reason.agent.no-triggers': 'agent "{id}" has no "triggers"',
    'reason.agent.no-responsibilities': 'agent "{id}" has no "responsibilities"',
    'reason.subAgent.unresolvedDep': 'depends on unknown agent "{dep}"',
  },
  es: {
    'banner.title': 'Arranque del Entorno de IA',
    'lang.prompt': 'Idioma — Language (es/en)',
    'discover.running': 'Descubriendo componentes de IA…',
    'discover.summary':
      '{total} componentes encontrados — {skill} skills, {agent} agentes, {subAgent} sub-agentes',
    'discover.none': 'No se encontraron componentes de IA. Revisa las fuentes en ai.config.json.',
    'state.header': 'Estado actual',
    'state.active': 'ya activo',
    'state.new': 'nuevo',
    'state.changed': 'modificado',
    'state.allActive':
      'Todos los componentes ya están activos. Nada que iniciar (usa --force para re-validar).',
    'restart.none': 'No hay componentes activos para reiniciar.',
    'restart.prompt':
      '¿Reiniciar componentes activos? Números (separados por comas), "all", o Enter para cancelar',
    'restart.selected': '{count} componente(s) marcado(s) para reinicio.',
    'restart.cancelled': 'Ningún componente seleccionado — no se reinició nada.',
    'start.header': 'Iniciando componentes',
    'start.started': 'iniciado',
    'start.error': 'error',
    'start.skipped': 'omitido (ya activo)',
    'summary.header': 'Resumen',
    'summary.counts': '{total} en total · {ok} ✓ · {error} ✗ · {skipped} omitidos',
    'col.name': 'Nombre',
    'col.type': 'Tipo',
    'col.status': 'Estado',
    'col.description': 'Descripción',
    'export.prompt': '¿Exportar un reporte Markdown? (s/N)',
    'export.pathPrompt': 'Directorio de destino',
    'export.done': 'Reporte guardado en {path}',
    'export.skipped': 'Reporte no exportado.',
    'export.failed': 'No se pudo escribir el reporte: {error}',
    'report.title': 'Entorno de IA — Reporte de Arranque',
    'report.dateTime': 'Fecha/Hora',
    'report.os': 'Sistema Operativo',
    'report.componentsHeader': 'Componentes',
    'report.issuesHeader': 'Advertencias y Errores',
    'report.noIssues': 'Sin advertencias ni errores.',
    done: 'Listo.',
    // Validation reason codes
    'reason.skill.unreadable': 'no se pudo leer o parsear el archivo',
    'reason.skill.no-description': 'falta "description" en el frontmatter',
    'reason.skill.no-title': 'falta un título Markdown "# "',
    'reason.agent.missing-id': 'la entrada del manifest no tiene "id"',
    'reason.agent.no-model': 'el agente "{id}" no tiene "model"',
    'reason.agent.no-triggers': 'el agente "{id}" no tiene "triggers"',
    'reason.agent.no-responsibilities': 'el agente "{id}" no tiene "responsibilities"',
    'reason.subAgent.unresolvedDep': 'depende de un agente desconocido "{dep}"',
  },
};

/** Returns "es" for Spanish answers, otherwise "en". */
export function normalizeLang(input) {
  const v = String(input || '')
    .trim()
    .toLowerCase();
  if (v === 'es' || v === 'español' || v === 'espanol' || v === 'spanish') return 'es';
  return 'en';
}

/**
 * Build a translator for the given language.
 * @param {string} lang
 * @returns {(key: string, params?: Record<string, string|number>) => string}
 */
export function makeT(lang) {
  const dict = MESSAGES[lang] || MESSAGES.en;
  return (key, params) => {
    let str = dict[key] ?? MESSAGES.en[key] ?? key;
    if (params) {
      for (const [k, val] of Object.entries(params)) {
        str = str.replaceAll(`{${k}}`, String(val));
      }
    }
    return str;
  };
}

/** Translate a Validation's reasonCode (+params) into a human string, or "" if ok. */
export function translateReason(t, validation) {
  if (!validation || validation.status === 'ok' || !validation.reasonCode) return '';
  return t(`reason.${validation.reasonCode}`, validation.reasonParams);
}
