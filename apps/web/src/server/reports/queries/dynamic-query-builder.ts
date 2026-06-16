import type { PrismaClient } from '@prisma/client';
import { type CustomQueryDefinition, type ModelMeta, QueryFilter } from '@ga10/shared';
import { REPORTABLE_MODELS, ALLOWED_RELATIONS_PATHS } from '../reportable-schema';

/**
 * Errores específicos del constructor de consultas dinámicas.
 */
export class QueryValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QueryValidationError';
  }
}

/**
 * Bloquea recursivamente cualquier intento de contaminación de prototipo o inyecciones
 * validando que ninguna clave u objeto contenga términos maliciosos.
 */
function sanitizeValueRecursively(val: any): void {
  if (val === null || val === undefined) return;
  if (typeof val === 'object') {
    for (const key of Object.keys(val)) {
      if (
        key === '__proto__' ||
        key === 'constructor' ||
        key === 'prototype' ||
        key.startsWith('$')
      ) {
        throw new QueryValidationError(`Clave prohibida detectada en filtro: ${key}`);
      }
      sanitizeValueRecursively(val[key]);
    }
  } else if (typeof val === 'string') {
    if (
      val.includes('__proto__') ||
      val.includes('constructor') ||
      val.includes('prototype')
    ) {
      throw new QueryValidationError(`Valor string prohibido detectado en filtro: ${val}`);
    }
  }
}

export class DynamicQueryBuilderService {
  /**
   * Devuelve los modelos y campos autorizados de la lista blanca.
   */
  static getReportableSchema(): Record<string, ModelMeta> {
    return REPORTABLE_MODELS;
  }

  /**
   * Valida en profundidad y recursivamente una definición de consulta dinámica.
   */
  static validateQueryDefinition(def: CustomQueryDefinition): void {
    if (!def.models || def.models.length === 0) {
      throw new QueryValidationError('Debe seleccionar al menos un modelo.');
    }

    // 1. Validar que todos los modelos seleccionados estén en la lista blanca
    for (const model of def.models) {
      if (!REPORTABLE_MODELS[model]) {
        throw new QueryValidationError(`El modelo "${model}" no está en la lista blanca.`);
      }
    }

    // 2. Validar que las relaciones seleccionadas existan y sean seguras
    if (def.relations) {
      for (const path of def.relations) {
        if (!Array.isArray(path)) {
          throw new QueryValidationError('La ruta de relación debe ser un arreglo.');
        }
        if (path.length < 2) {
          throw new QueryValidationError('La ruta de relación debe tener al menos dos elementos.');
        }
        if (path.length > 5) {
          throw new QueryValidationError(`La ruta de relación excede la profundidad máxima permitida de 5: ${path.join(' -> ')}`);
        }
        if (new Set(path).size !== path.length) {
          throw new QueryValidationError(`Ruta de relación circular o redundante detectada: ${path.join(' -> ')}`);
        }

        for (const model of path) {
          if (typeof model !== 'string') {
            throw new QueryValidationError('Los elementos de la ruta de relación deben ser strings.');
          }
          if (
            model === '__proto__' ||
            model === 'constructor' ||
            model === 'prototype'
          ) {
            throw new QueryValidationError(`Clave prohibida detectada en relación: ${model}`);
          }
        }

        for (let i = 0; i < path.length - 1; i++) {
          const fromModel = path[i] as string;
          const toModel = path[i + 1] as string;
          if (!def.models.includes(fromModel) || !def.models.includes(toModel)) {
            throw new QueryValidationError(
              `Los modelos de la relación "${fromModel} -> ${toModel}" deben estar seleccionados en la lista de modelos.`
            );
          }
          const allowedRelations = ALLOWED_RELATIONS_PATHS[fromModel];
          if (!allowedRelations || !allowedRelations[toModel]) {
            throw new QueryValidationError(
              `La ruta de relación "${fromModel} -> ${toModel}" no está autorizada en la lista blanca.`
            );
          }
        }
      }
    }

    // 3. Validar columnas seleccionadas
    if (!def.columns || def.columns.length === 0) {
      throw new QueryValidationError('Debe seleccionar al menos una columna para el reporte.');
    }
    for (const col of def.columns) {
      const parts = col.split('.');
      if (parts.length < 2) {
        throw new QueryValidationError(`Formato de columna inválido: "${col}". Debe ser "modelo.campo".`);
      }
      const field = parts[parts.length - 1] as string;
      const model = parts[parts.length - 2] as string;
      if (!model || !field) {
        throw new QueryValidationError(`Formato de columna inválido: "${col}". Debe ser "modelo.campo".`);
      }
      if (!def.models.includes(model)) {
        throw new QueryValidationError(`La columna "${col}" pertenece a un modelo no seleccionado.`);
      }
      const modelMeta = REPORTABLE_MODELS[model];
      if (!modelMeta || !modelMeta.fields[field]) {
        throw new QueryValidationError(`El campo "${field}" no está permitido en el modelo "${model}".`);
      }
    }

    // 4. Validación profunda y recursiva de filtros
    if (def.filters) {
      for (const filter of def.filters) {
        // Sanitizar contra contaminación de prototipos
        sanitizeValueRecursively(filter);

        const parts = filter.field.split('.');
        if (parts.length < 2) {
          throw new QueryValidationError(`Formato de campo en filtro inválido: "${filter.field}".`);
        }
        const field = parts[parts.length - 1] as string;
        const modelsChain = parts.slice(0, -1);

        // El primer modelo del filtro debe estar seleccionado
        const firstModel = modelsChain[0] as string;
        if (!def.models.includes(firstModel)) {
          throw new QueryValidationError(`El filtro sobre "${filter.field}" pertenece a un modelo no seleccionado.`);
        }

        const primaryModel = def.models[0];
        if (firstModel !== primaryModel) {
          const pathExists = def.relations?.some(
            (p) => p[0] === primaryModel && p.includes(firstModel)
          );
          if (!pathExists) {
            throw new QueryValidationError(
              `El modelo "${firstModel}" en el filtro "${filter.field}" no está conectado al modelo principal "${primaryModel}" mediante ninguna relación.`
            );
          }
        }

        // Validar la cadena de relaciones del filtro
        for (let i = 0; i < modelsChain.length - 1; i++) {
          const fromM = modelsChain[i] as string;
          const toM = modelsChain[i + 1] as string;
          if (!def.models.includes(toM)) {
            throw new QueryValidationError(`El modelo "${toM}" en la ruta de filtro "${filter.field}" no está seleccionado.`);
          }
          const allowed = ALLOWED_RELATIONS_PATHS[fromM];
          if (!allowed || !allowed[toM]) {
            throw new QueryValidationError(
              `La ruta de relación "${fromM} -> ${toM}" en el filtro "${filter.field}" no está autorizada en la lista blanca.`
            );
          }
        }

        const targetModel = modelsChain[modelsChain.length - 1] as string;
        const modelMeta = REPORTABLE_MODELS[targetModel];
        if (!modelMeta) {
          throw new QueryValidationError(`Modelo no encontrado para el filtro: "${filter.field}".`);
        }
        const fieldMeta = modelMeta.fields[field];
        if (!fieldMeta) {
          throw new QueryValidationError(`El campo "${field}" en el filtro no está permitido en el modelo "${targetModel}".`);
        }

        // Validar operador
        const allowedOperators = [
          'equals',
          'contains',
          'lt',
          'gt',
          'lte',
          'gte',
          'in',
          'not',
          'notIn',
          'startsWith',
          'endsWith',
        ];
        if (!allowedOperators.includes(filter.operator)) {
          throw new QueryValidationError(`Operador de filtro no permitido: "${filter.operator}".`);
        }

        // Validar tipo de datos básico
        const val = filter.value;
        if (val !== null && val !== undefined) {
          const checkSingleValue = (v: any) => {
            if (fieldMeta.dataType === 'number') {
              if (typeof v !== 'number' && isNaN(Number(v))) {
                throw new QueryValidationError(`El valor para el campo "${filter.field}" debe ser de tipo numérico.`);
              }
            } else if (fieldMeta.dataType === 'boolean') {
              if (typeof v !== 'boolean' && v !== 'true' && v !== 'false') {
                throw new QueryValidationError(`El valor para el campo "${filter.field}" debe ser booleano.`);
              }
            } else if (fieldMeta.dataType === 'datetime') {
              const parsed = typeof v === 'string' ? Date.parse(v) : (v instanceof Date ? v.getTime() : NaN);
              if (isNaN(parsed)) {
                throw new QueryValidationError(`El valor para el campo "${filter.field}" debe ser una fecha/hora válida (ISO).`);
              }
            }
          };

          if (filter.operator === 'in' || filter.operator === 'notIn') {
            if (!Array.isArray(val)) {
              throw new QueryValidationError(`El valor para el operador "${filter.operator}" debe ser un arreglo.`);
            }
            val.forEach(checkSingleValue);
          } else {
            checkSingleValue(val);
          }
        }
      }
    }
  }

  /**
   * Compila de forma completamente segura un objeto nativo `{ select, where }` de Prisma.
   */
  static buildPrismaQuery(def: CustomQueryDefinition): { select: any; where: any } {
    DynamicQueryBuilderService.validateQueryDefinition(def);

    const primaryModel = def.models[0];
    if (!primaryModel) {
      throw new QueryValidationError('Debe seleccionar al menos un modelo.');
    }
    const select: any = {};
    const where: any = {};

    // 1. Inicializar selecciones de columnas del modelo principal
    for (const col of def.columns) {
      const parts = col.split('.');
      const field = parts[parts.length - 1] as string;
      const model = parts[parts.length - 2] as string;
      if (model === primaryModel) {
        select[field] = true;
      }
    }

    // 2. Procesar relaciones autorizadas para anidar selecciones
    if (def.relations) {
      for (const path of def.relations) {
        if (path[0] !== primaryModel) continue;

        let currentSelect = select;
        for (let i = 0; i < path.length - 1; i++) {
          const fromModel = path[i] as string;
          const toModel = path[i + 1] as string;
          const allowed = ALLOWED_RELATIONS_PATHS[fromModel];
          const relationField = allowed ? allowed[toModel] : undefined;
          if (!relationField) break;

          if (!currentSelect[relationField]) {
            currentSelect[relationField] = { select: {} };
          } else if (!currentSelect[relationField].select) {
            currentSelect[relationField].select = {};
          }

          currentSelect = currentSelect[relationField].select;

          // Agregar columnas del modelo relacionado
          for (const col of def.columns) {
            const parts = col.split('.');
            const cField = parts[parts.length - 1] as string;
            const cModel = parts[parts.length - 2] as string;
            if (cModel === toModel) {
              currentSelect[cField] = true;
            }
          }
        }
      }
    }

    // 3. Compilar filtros a la cláusula where de Prisma
    if (def.filters && def.filters.length > 0) {
      const andConditions: any[] = [];

      for (const filter of def.filters) {
        const parts = filter.field.split('.');
        const field = parts[parts.length - 1] as string;
        const modelsChain = parts.slice(0, -1);
        const targetModel = modelsChain[modelsChain.length - 1] as string;

        const operator = filter.operator;
        let value = filter.value;

        // Coerción de tipos segura
        const modelMeta = REPORTABLE_MODELS[targetModel];
        if (!modelMeta) continue;
        const fieldMeta = modelMeta.fields[field];
        if (!fieldMeta) continue;

        if (value !== null && value !== undefined) {
          if (operator === 'in' || operator === 'notIn') {
            value = (value as unknown[]).map((v) => {
              if (fieldMeta.dataType === 'number') return Number(v);
              if (fieldMeta.dataType === 'boolean') return String(v) === 'true';
              if (fieldMeta.dataType === 'datetime') return new Date(v as string | number);
              return v;
            });
          } else {
            if (fieldMeta.dataType === 'number') value = Number(value);
            if (fieldMeta.dataType === 'boolean') value = String(value) === 'true';
            if (fieldMeta.dataType === 'datetime') value = new Date(value);
          }
        }

        // Estructura de filtro Prisma
        const filterExpr: any = {};
        if (operator === 'contains' || operator === 'startsWith' || operator === 'endsWith') {
          filterExpr[operator] = value;
          filterExpr.mode = 'insensitive';
        } else {
          filterExpr[operator] = value;
        }

        // Anidar cláusulas where para la cadena relacional
        let fullModelsChain = [...modelsChain];
        const primaryModel = def.models[0];
        const firstModel = modelsChain[0] as string;
        if (firstModel !== primaryModel && def.relations) {
          const path = def.relations.find(
            (p) => p[0] === primaryModel && p.includes(firstModel)
          );
          if (path) {
            const idx = path.indexOf(firstModel);
            const prefix = path.slice(0, idx);
            fullModelsChain = [...prefix, ...modelsChain];
          }
        }

        let currentWhereObj: any = { [field]: filterExpr };
        let isValidPath = true;

        for (let i = fullModelsChain.length - 2; i >= 0; i--) {
          const fromM = fullModelsChain[i] as string;
          const toM = fullModelsChain[i + 1] as string;
          const allowed = ALLOWED_RELATIONS_PATHS[fromM];
          const relationField = allowed ? allowed[toM] : undefined;
          if (!relationField) {
            isValidPath = false;
            break;
          }
          currentWhereObj = { [relationField]: currentWhereObj };
        }

        if (isValidPath) {
          andConditions.push(currentWhereObj);
        }
      }

      if (andConditions.length > 0) {
        where.AND = andConditions;
      }
    }

    return { select, where };
  }

  /**
   * Construye los metadatos de columnas expuestas para la definición de consulta de forma determinista.
   */
  static computeColumns(def: CustomQueryDefinition): { key: string; label: string; dataType: string }[] {
    if (!def.columns) return [];

    return def.columns.map((col) => {
      const parts = col.split('.');
      if (parts.length < 2) {
        throw new QueryValidationError(`Formato de columna inválido: "${col}".`);
      }
      const field = parts[parts.length - 1] as string;
      const model = parts[parts.length - 2] as string;

      const modelMeta = REPORTABLE_MODELS[model];
      if (!modelMeta) {
        throw new QueryValidationError(`Modelo no encontrado para la columna: "${col}".`);
      }
      const meta = modelMeta.fields[field];
      if (!meta) {
        throw new QueryValidationError(`Campo no encontrado para la columna: "${col}".`);
      }
      return {
        key: col,
        label: meta.label,
        dataType: meta.dataType,
      };
    });
  }

  /**
   * Ejecuta la consulta de base de datos validada de forma nativa sin aplanamiento.
   */
  static async runDynamicQuery(
    prisma: PrismaClient,
    def: CustomQueryDefinition
  ): Promise<{ data: any[]; columns: { key: string; label: string; dataType: string }[] }> {
    // 1. Doble validación de entrada
    DynamicQueryBuilderService.validateQueryDefinition(def);

    const primaryModel = def.models[0];
    if (!primaryModel) {
      throw new QueryValidationError('Debe seleccionar al menos un modelo.');
    }
    const { select, where } = DynamicQueryBuilderService.buildPrismaQuery(def);

    // 2. Ejecutar la consulta dinámicamente sobre el delegado correcto de Prisma
    // Dynamic delegate lookup by model name — Prisma's client is keyed by model,
    // but the key is only known at runtime, so we narrow to a minimal findMany shape.
    const delegate = (prisma as unknown as Record<string, { findMany?: (args: unknown) => Promise<unknown[]> }>)[
      primaryModel
    ];
    if (!delegate || typeof delegate.findMany !== 'function') {
      throw new QueryValidationError(`Delegado de Prisma no encontrado para el modelo "${primaryModel}".`);
    }

    const items = await delegate.findMany({
      select,
      where,
    });

    // 3. Construir metadatos de columnas expuestas de forma determinista usando computeColumns
    const columnsMeta = DynamicQueryBuilderService.computeColumns(def);

    return {
      data: items,
      columns: columnsMeta,
    };
  }
}
