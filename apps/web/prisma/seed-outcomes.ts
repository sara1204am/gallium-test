// Outcome measurement domain seed (Casper Sub-project D).
// Idempotent: all writes use upsert keyed on stable IDs / unique fields.
// Called from seed.ts main() after seedForms().

import { PrismaClient, type InputJsonValue } from './seed-shared';

const prisma = new PrismaClient();

const nowEpoch = () => Math.floor(Date.now() / 1000);

// ─── Stable IDs ───────────────────────────────────────────────────────────────

const SCALE_IDS = {
  PROF_1_5: 'seed-scale-prof-1-5-00000000000',
  LIKERT_1_5: 'seed-scale-likert-1-5-000000000',
  RISK_LEVEL: 'seed-scale-risk-level-000000000',
  GOAL_STATUS: 'seed-scale-goal-status-00000000',
  CHANGE_RATING: 'seed-scale-change-rating-000000',
} as const;

// Existing 7 indicators keep their original padded IDs (already in DB + referenced by bindings).
// New indicators use clean slug IDs: seed-ind-<code-with-dashes>.
const INDICATOR_IDS = {
  overall_case_risk:        'seed-ind-overall-case-risk-00000',
  satisfaction_usefulness:  'seed-ind-satisfaction-usefulnes',
  parental_confidence:      'seed-ind-parental-confidence-000',
  knowledge_skills_gained:  'seed-ind-knowledge-skills-00000',
  family_housing:           'seed-ind-family-housing-0000000',
  family_safety:            'seed-ind-family-safety-00000000',
  parent_change_motivation: 'seed-ind-parent-change-motivati',
} as const;

// ─── Scale + option definitions ───────────────────────────────────────────────

type ScaleOptionSeed = {
  code: string;
  en: string;
  es: string;
  rank: number | null;
  isNA: boolean;
  sortOrder: number;
};

type ScaleSeed = {
  id: string;
  code: string;
  en: string;
  es: string;
  kind: 'ordinal' | 'categorical' | 'count';
  options: ScaleOptionSeed[];
};

const SCALES: ScaleSeed[] = [
  {
    id: SCALE_IDS.PROF_1_5,
    code: 'PROF_1_5',
    en: 'Proficiency 1–5',
    es: 'Nivel 1–5',
    kind: 'ordinal',
    options: [
      { code: '1', en: '1 — Beginning',    es: '1 — Inicial',      rank: 1, isNA: false, sortOrder: 0 },
      { code: '2', en: '2 — Developing',   es: '2 — En desarrollo', rank: 2, isNA: false, sortOrder: 1 },
      { code: '3', en: '3 — Approaching',  es: '3 — En progreso',  rank: 3, isNA: false, sortOrder: 2 },
      { code: '4', en: '4 — Meeting',      es: '4 — Logrado',      rank: 4, isNA: false, sortOrder: 3 },
      { code: '5', en: '5 — Exceeding',    es: '5 — Destacado',    rank: 5, isNA: false, sortOrder: 4 },
      { code: 'na', en: 'N/A',             es: 'N/A',              rank: null, isNA: true, sortOrder: 5 },
    ],
  },
  {
    id: SCALE_IDS.LIKERT_1_5,
    code: 'LIKERT_1_5',
    en: 'Likert 1–5',
    es: 'Likert 1–5',
    kind: 'ordinal',
    options: [
      { code: '1', en: '1 — Strongly disagree', es: '1 — Muy en desacuerdo', rank: 1, isNA: false, sortOrder: 0 },
      { code: '2', en: '2 — Disagree',           es: '2 — En desacuerdo',    rank: 2, isNA: false, sortOrder: 1 },
      { code: '3', en: '3 — Neutral',            es: '3 — Neutral',          rank: 3, isNA: false, sortOrder: 2 },
      { code: '4', en: '4 — Agree',              es: '4 — De acuerdo',       rank: 4, isNA: false, sortOrder: 3 },
      { code: '5', en: '5 — Strongly agree',     es: '5 — Muy de acuerdo',   rank: 5, isNA: false, sortOrder: 4 },
      { code: 'na', en: 'N/A',                   es: 'N/A',                  rank: null, isNA: true, sortOrder: 5 },
    ],
  },
  {
    id: SCALE_IDS.RISK_LEVEL,
    code: 'RISK_LEVEL',
    en: 'Risk level',
    es: 'Nivel de riesgo',
    kind: 'ordinal',
    options: [
      { code: 'none',     en: 'None',     es: 'Ninguno', rank: 0, isNA: false, sortOrder: 0 },
      { code: 'low',      en: 'Low',      es: 'Bajo',    rank: 1, isNA: false, sortOrder: 1 },
      { code: 'medium',   en: 'Medium',   es: 'Medio',   rank: 2, isNA: false, sortOrder: 2 },
      { code: 'high',     en: 'High',     es: 'Alto',    rank: 3, isNA: false, sortOrder: 3 },
      { code: 'critical', en: 'Critical', es: 'Crítico', rank: 4, isNA: false, sortOrder: 4 },
    ],
  },
  {
    id: SCALE_IDS.GOAL_STATUS,
    code: 'GOAL_STATUS',
    en: 'Goal status',
    es: 'Estado del objetivo',
    kind: 'categorical',
    options: [
      { code: 'planned',              en: 'Planned',              es: 'Planificado',              rank: 0, isNA: false, sortOrder: 0 },
      { code: 'in_progress',          en: 'In progress',          es: 'En progreso',              rank: 1, isNA: false, sortOrder: 1 },
      { code: 'partially_achieved',   en: 'Partially achieved',   es: 'Parcialmente alcanzado',   rank: 2, isNA: false, sortOrder: 2 },
      { code: 'achieved',             en: 'Achieved',             es: 'Alcanzado',                rank: 3, isNA: false, sortOrder: 3 },
      { code: 'not_achieved',         en: 'Not achieved',         es: 'No alcanzado',             rank: 0, isNA: false, sortOrder: 4 },
      { code: 'na',                   en: 'N/A',                  es: 'N/A',                      rank: null, isNA: true, sortOrder: 5 },
    ],
  },
  {
    id: SCALE_IDS.CHANGE_RATING,
    code: 'CHANGE_RATING',
    en: 'Change rating',
    es: 'Valoración de cambio',
    kind: 'categorical',
    options: [
      { code: 'improvement',         en: 'Improvement',         es: 'Mejora',                rank: 2,    isNA: false, sortOrder: 0 },
      { code: 'partial_improvement', en: 'Partial improvement', es: 'Mejora parcial',        rank: 1,    isNA: false, sortOrder: 1 },
      { code: 'no_change',           en: 'No change',           es: 'Sin cambio',            rank: 0,    isNA: false, sortOrder: 2 },
      { code: 'deterioration',       en: 'Deterioration',       es: 'Empeoramiento',         rank: -1,   isNA: false, sortOrder: 3 },
      { code: 'na',                  en: 'N/A',                 es: 'N/A',                   rank: null, isNA: true,  sortOrder: 4 },
    ],
  },
];

// ─── Indicator definitions ────────────────────────────────────────────────────

type IndicatorSeed = {
  id: string;
  code: string;
  en: string;
  es: string;
  domain: string;
  scaleId: string;
};

// Full legacy Casper indicator catalog.
// The 7 pre-existing indicators keep their original padded IDs (stable, already in DB).
// All remaining indicators use clean slug IDs: seed-ind-<code-with-dashes> (all ≤50 chars, no collisions).
const INDICATORS: IndicatorSeed[] = [
  // ── family_environment / PROF_1_5 ─────────────────────────────────────────
  {
    id: INDICATOR_IDS.family_housing,
    code: 'family_housing',
    en: 'Family housing stability',
    es: 'Estabilidad de vivienda familiar',
    domain: 'family_environment',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-family-financial-stability',
    code: 'family_financial_stability',
    en: 'Family financial stability',
    es: 'Estabilidad económica familiar',
    domain: 'family_environment',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-parental-employment',
    code: 'parental_employment',
    en: 'Parental employment',
    es: 'Empleo de los padres',
    domain: 'family_environment',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-support-network',
    code: 'support_network',
    en: 'Support network',
    es: 'Red de apoyo',
    domain: 'family_environment',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-family-conflict-level',
    code: 'family_conflict_level',
    en: 'Family conflict level',
    es: 'Nivel de conflicto familiar',
    domain: 'family_environment',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-predictability-routine',
    code: 'predictability_routine',
    en: 'Predictability and routine',
    es: 'Previsibilidad y rutinas',
    domain: 'family_environment',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-significant-adult-engagement',
    code: 'significant_adult_engagement',
    en: 'Significant adult engagement',
    es: 'Vinculación con adulto significativo',
    domain: 'family_environment',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: INDICATOR_IDS.family_safety,
    code: 'family_safety',
    en: 'Family safety',
    es: 'Seguridad familiar',
    domain: 'family_environment',
    scaleId: SCALE_IDS.PROF_1_5,
  },

  // ── parental_capacity / PROF_1_5 ──────────────────────────────────────────
  {
    id: 'seed-ind-parent-understanding-needs',
    code: 'parent_understanding_needs',
    en: 'Parent understanding of child needs',
    es: 'Comprensión parental de las necesidades del niño',
    domain: 'parental_capacity',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-parent-emotional-sensitivity',
    code: 'parent_emotional_sensitivity',
    en: 'Parent emotional sensitivity',
    es: 'Sensibilidad emocional de los padres',
    domain: 'parental_capacity',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-parent-emotional-support',
    code: 'parent_emotional_support',
    en: 'Parent emotional support',
    es: 'Apoyo emocional de los padres',
    domain: 'parental_capacity',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-parent-crisis-response',
    code: 'parent_crisis_response',
    en: 'Parent crisis response',
    es: 'Respuesta parental ante crisis',
    domain: 'parental_capacity',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-parent-boundaries-rules',
    code: 'parent_boundaries_rules',
    en: 'Parent boundaries and rules',
    es: 'Límites y normas parentales',
    domain: 'parental_capacity',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-parent-supporting-development',
    code: 'parent_supporting_development',
    en: 'Parent supporting child development',
    es: 'Apoyo parental al desarrollo del niño',
    domain: 'parental_capacity',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-parent-consistency-care',
    code: 'parent_consistency_care',
    en: 'Parent consistency of care',
    es: 'Consistencia en los cuidados parentales',
    domain: 'parental_capacity',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-parent-service-engagement',
    code: 'parent_service_engagement',
    en: 'Parent engagement with services',
    es: 'Compromiso de los padres con los servicios',
    domain: 'parental_capacity',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: INDICATOR_IDS.parent_change_motivation,
    code: 'parent_change_motivation',
    en: 'Parent motivation for change',
    es: 'Motivación de los padres para el cambio',
    domain: 'parental_capacity',
    scaleId: SCALE_IDS.PROF_1_5,
  },

  // ── health / PROF_1_5 ─────────────────────────────────────────────────────
  {
    id: 'seed-ind-health-access',
    code: 'health_access',
    en: 'Health service access',
    es: 'Acceso a servicios de salud',
    domain: 'health',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-health-parent-understanding',
    code: 'health_parent_understanding',
    en: 'Parent understanding of health needs',
    es: 'Comprensión parental de las necesidades de salud',
    domain: 'health',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-health-treatment-followup',
    code: 'health_treatment_followup',
    en: 'Health treatment follow-up',
    es: 'Seguimiento del tratamiento de salud',
    domain: 'health',
    scaleId: SCALE_IDS.PROF_1_5,
  },

  // ── child_development / PROF_1_5 ──────────────────────────────────────────
  {
    id: 'seed-ind-child-gross-motor',
    code: 'child_gross_motor',
    en: 'Child gross motor development',
    es: 'Desarrollo motor grueso del niño',
    domain: 'child_development',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-child-fine-motor',
    code: 'child_fine_motor',
    en: 'Child fine motor development',
    es: 'Desarrollo motor fino del niño',
    domain: 'child_development',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-child-communication',
    code: 'child_communication',
    en: 'Child communication development',
    es: 'Desarrollo comunicativo del niño',
    domain: 'child_development',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-child-cognitive',
    code: 'child_cognitive',
    en: 'Child cognitive development',
    es: 'Desarrollo cognitivo del niño',
    domain: 'child_development',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-child-emotional-regulation',
    code: 'child_emotional_regulation',
    en: 'Child emotional regulation',
    es: 'Regulación emocional del niño',
    domain: 'child_development',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-child-social-interaction',
    code: 'child_social_interaction',
    en: 'Child social interaction',
    es: 'Interacción social del niño',
    domain: 'child_development',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-child-behaviour',
    code: 'child_behaviour',
    en: 'Child behaviour',
    es: 'Conducta del niño',
    domain: 'child_development',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-child-autonomy',
    code: 'child_autonomy',
    en: 'Child autonomy',
    es: 'Autonomía del niño',
    domain: 'child_development',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-child-play-participation',
    code: 'child_play_participation',
    en: 'Child play participation',
    es: 'Participación del niño en el juego',
    domain: 'child_development',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-child-group-participation',
    code: 'child_group_participation',
    en: 'Child group participation',
    es: 'Participación del niño en grupo',
    domain: 'child_development',
    scaleId: SCALE_IDS.PROF_1_5,
  },

  // ── socialization / PROF_1_5 ──────────────────────────────────────────────
  {
    id: 'seed-ind-social-school-inclusion',
    code: 'social_school_inclusion',
    en: 'School inclusion',
    es: 'Inclusión escolar',
    domain: 'socialization',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-social-edu-cooperation',
    code: 'social_edu_cooperation',
    en: 'Educational cooperation',
    es: 'Cooperación educativa',
    domain: 'socialization',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-social-service-access',
    code: 'social_service_access',
    en: 'Social service access',
    es: 'Acceso a servicios sociales',
    domain: 'socialization',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-social-inclusion',
    code: 'social_inclusion',
    en: 'Social inclusion',
    es: 'Inclusión social',
    domain: 'socialization',
    scaleId: SCALE_IDS.PROF_1_5,
  },
  {
    id: 'seed-ind-social-community-support',
    code: 'social_community_support',
    en: 'Community support',
    es: 'Apoyo comunitario',
    domain: 'socialization',
    scaleId: SCALE_IDS.PROF_1_5,
  },

  // ── safety_risk / RISK_LEVEL ──────────────────────────────────────────────
  {
    id: 'seed-ind-risk-violence',
    code: 'risk_violence',
    en: 'Risk of violence',
    es: 'Riesgo de violencia',
    domain: 'safety_risk',
    scaleId: SCALE_IDS.RISK_LEVEL,
  },
  {
    id: 'seed-ind-risk-neglect',
    code: 'risk_neglect',
    en: 'Risk of neglect',
    es: 'Riesgo de negligencia',
    domain: 'safety_risk',
    scaleId: SCALE_IDS.RISK_LEVEL,
  },
  {
    id: 'seed-ind-risk-self-harm',
    code: 'risk_self_harm',
    en: 'Risk of self-harm',
    es: 'Riesgo de autolesión',
    domain: 'safety_risk',
    scaleId: SCALE_IDS.RISK_LEVEL,
  },
  {
    id: 'seed-ind-risk-suicide',
    code: 'risk_suicide',
    en: 'Risk of suicide',
    es: 'Riesgo de suicidio',
    domain: 'safety_risk',
    scaleId: SCALE_IDS.RISK_LEVEL,
  },
  {
    id: 'seed-ind-risk-abandonment',
    code: 'risk_abandonment',
    en: 'Risk of abandonment',
    es: 'Riesgo de abandono',
    domain: 'safety_risk',
    scaleId: SCALE_IDS.RISK_LEVEL,
  },
  {
    id: 'seed-ind-risk-dangerous-env',
    code: 'risk_dangerous_env',
    en: 'Risk of dangerous environment',
    es: 'Riesgo de entorno peligroso',
    domain: 'safety_risk',
    scaleId: SCALE_IDS.RISK_LEVEL,
  },
  {
    id: 'seed-ind-risk-family-addiction',
    code: 'risk_family_addiction',
    en: 'Risk related to family addiction',
    es: 'Riesgo relacionado con adicciones familiares',
    domain: 'safety_risk',
    scaleId: SCALE_IDS.RISK_LEVEL,
  },
  {
    id: INDICATOR_IDS.overall_case_risk,
    code: 'overall_case_risk',
    en: 'Overall case risk',
    es: 'Riesgo global del caso',
    domain: 'safety_risk',
    scaleId: SCALE_IDS.RISK_LEVEL,
  },

  // ── participant_outcomes / LIKERT_1_5 ─────────────────────────────────────
  {
    id: INDICATOR_IDS.parental_confidence,
    code: 'parental_confidence',
    en: 'Parental confidence',
    es: 'Confianza parental',
    domain: 'participant_outcomes',
    scaleId: SCALE_IDS.LIKERT_1_5,
  },
  {
    id: 'seed-ind-reduced-isolation',
    code: 'reduced_isolation',
    en: 'Reduced isolation',
    es: 'Reducción del aislamiento',
    domain: 'participant_outcomes',
    scaleId: SCALE_IDS.LIKERT_1_5,
  },
  {
    id: INDICATOR_IDS.knowledge_skills_gained,
    code: 'knowledge_skills_gained',
    en: 'Knowledge and skills gained',
    es: 'Conocimientos y habilidades adquiridos',
    domain: 'participant_outcomes',
    scaleId: SCALE_IDS.LIKERT_1_5,
  },
  {
    id: INDICATOR_IDS.satisfaction_usefulness,
    code: 'satisfaction_usefulness',
    en: 'Satisfaction with usefulness',
    es: 'Satisfacción con la utilidad',
    domain: 'participant_outcomes',
    scaleId: SCALE_IDS.LIKERT_1_5,
  },
  {
    id: 'seed-ind-family-calm',
    code: 'family_calm',
    en: 'Family calm',
    es: 'Calma familiar',
    domain: 'participant_outcomes',
    scaleId: SCALE_IDS.LIKERT_1_5,
  },
  {
    id: 'seed-ind-family-conflict-mgmt',
    code: 'family_conflict_mgmt',
    en: 'Family conflict management',
    es: 'Gestión del conflicto familiar',
    domain: 'participant_outcomes',
    scaleId: SCALE_IDS.LIKERT_1_5,
  },

  // ── consultation / LIKERT_1_5 ─────────────────────────────────────────────
  {
    id: 'seed-ind-consultation-clarity',
    code: 'consultation_clarity',
    en: 'Consultation clarity',
    es: 'Claridad de la consulta',
    domain: 'consultation',
    scaleId: SCALE_IDS.LIKERT_1_5,
  },
  {
    id: 'seed-ind-consultation-next-steps',
    code: 'consultation_next_steps',
    en: 'Consultation next steps',
    es: 'Próximos pasos de la consulta',
    domain: 'consultation',
    scaleId: SCALE_IDS.LIKERT_1_5,
  },

  // ── crisis / RISK_LEVEL ───────────────────────────────────────────────────
  {
    id: 'seed-ind-crisis-risk-level',
    code: 'crisis_risk_level',
    en: 'Crisis risk level',
    es: 'Nivel de riesgo en crisis',
    domain: 'crisis',
    scaleId: SCALE_IDS.RISK_LEVEL,
  },

  // ── material_support / CHANGE_RATING ─────────────────────────────────────
  {
    id: 'seed-ind-material-immediate-effect',
    code: 'material_immediate_effect',
    en: 'Material support immediate effect',
    es: 'Efecto inmediato del apoyo material',
    domain: 'material_support',
    scaleId: SCALE_IDS.CHANGE_RATING,
  },
];

// ─── Demo bindings ────────────────────────────────────────────────────────────

const FEEDBACK_FORM_ID = 'seed-form-feedback-000000000000000';

const BINDING_IDS = {
  overall_rating: 'seed-bind-feedback-overall-rating',
  risk: 'seed-bind-feedback-risk-000000000',
} as const;

// ─── Main export ──────────────────────────────────────────────────────────────

export async function seedOutcomes(): Promise<void> {
  // 1. Scales
  for (const scale of SCALES) {
    const nameTranslations: InputJsonValue = { en: scale.en, es: scale.es };
    await prisma.measurement_scale.upsert({
      where: { id: scale.id },
      update: { code: scale.code, name: scale.en, nameTranslations, kind: scale.kind, updatedAt: nowEpoch() },
      create: {
        id: scale.id,
        code: scale.code,
        name: scale.en,
        nameTranslations,
        kind: scale.kind,
        updatedAt: nowEpoch(),
      },
    });

    // Options — upsert by scaleId+code unique constraint
    for (const opt of scale.options) {
      const labelTranslations: InputJsonValue = { en: opt.en, es: opt.es };
      await prisma.scale_option.upsert({
        where: { scaleId_code: { scaleId: scale.id, code: opt.code } },
        update: { label: opt.en, labelTranslations, rank: opt.rank, isNA: opt.isNA, sortOrder: opt.sortOrder, updatedAt: nowEpoch() },
        create: {
          scaleId: scale.id,
          code: opt.code,
          label: opt.en,
          labelTranslations,
          rank: opt.rank,
          isNA: opt.isNA,
          sortOrder: opt.sortOrder,
          updatedAt: nowEpoch(),
        },
      });
    }
  }
  console.log(`  ✓ measurement_scales (${SCALES.length}) + options`);

  // 2. Indicators
  for (const ind of INDICATORS) {
    const nameTranslations: InputJsonValue = { en: ind.en, es: ind.es };
    await prisma.indicator.upsert({
      where: { id: ind.id },
      update: { code: ind.code, name: ind.en, nameTranslations, domain: ind.domain, scaleId: ind.scaleId, updatedAt: nowEpoch() },
      create: {
        id: ind.id,
        code: ind.code,
        name: ind.en,
        nameTranslations,
        domain: ind.domain,
        scaleId: ind.scaleId,
        updatedAt: nowEpoch(),
      },
    });
  }
  console.log(`  ✓ indicators (${INDICATORS.length})`);

  // 3. Demo bindings for the Feedback survey
  //    overall_rating → satisfaction_usefulness (LIKERT_1_5): option codes '1'..'5' match directly, no valueMap.
  await prisma.indicator_field_binding.upsert({
    where: { id: BINDING_IDS.overall_rating },
    update: {
      formDefinitionId: FEEDBACK_FORM_ID,
      fieldName: 'overall_rating',
      indicatorId: INDICATOR_IDS.satisfaction_usefulness,
      scaleId: SCALE_IDS.LIKERT_1_5,
      updatedAt: nowEpoch(),
    },
    create: {
      id: BINDING_IDS.overall_rating,
      formDefinitionId: FEEDBACK_FORM_ID,
      fieldName: 'overall_rating',
      indicatorId: INDICATOR_IDS.satisfaction_usefulness,
      scaleId: SCALE_IDS.LIKERT_1_5,
      updatedAt: nowEpoch(),
    },
  });

  //    risk → overall_case_risk (RISK_LEVEL): option codes none/low/medium/high/critical match directly, no valueMap.
  await prisma.indicator_field_binding.upsert({
    where: { id: BINDING_IDS.risk },
    update: {
      formDefinitionId: FEEDBACK_FORM_ID,
      fieldName: 'risk',
      indicatorId: INDICATOR_IDS.overall_case_risk,
      scaleId: SCALE_IDS.RISK_LEVEL,
      updatedAt: nowEpoch(),
    },
    create: {
      id: BINDING_IDS.risk,
      formDefinitionId: FEEDBACK_FORM_ID,
      fieldName: 'risk',
      indicatorId: INDICATOR_IDS.overall_case_risk,
      scaleId: SCALE_IDS.RISK_LEVEL,
      updatedAt: nowEpoch(),
    },
  });
  console.log('  ✓ indicator_field_bindings (2 demo bindings for feedback-survey)');
}
