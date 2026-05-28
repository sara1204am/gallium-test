import { startOfMonth, endOfMonth, subMonths, subDays, startOfDay } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

export type DynamicDateExpr =
  | 'inicio_mes_anterior'
  | 'fin_mes_anterior'
  | 'inicio_mes_actual'
  | 'fin_mes_actual'
  | 'hace_7_dias'
  | 'hace_30_dias'
  | 'hoy'
  | 'ayer';

const DYNAMIC_EXPRS: string[] = [
  'inicio_mes_anterior', 'fin_mes_anterior',
  'inicio_mes_actual', 'fin_mes_actual',
  'hace_7_dias', 'hace_30_dias',
  'hoy', 'ayer',
];

export function resolveDynamicParam(expr: string, executionDate: Date, timezone: string): Date {
  const z = toZonedTime(executionDate, timezone);
  switch (expr as DynamicDateExpr) {
    case 'inicio_mes_anterior': return startOfMonth(subMonths(z, 1));
    case 'fin_mes_anterior':    return endOfMonth(subMonths(z, 1));
    case 'inicio_mes_actual':   return startOfMonth(z);
    case 'fin_mes_actual':      return endOfMonth(z);
    case 'hace_7_dias':         return subDays(z, 7);
    case 'hace_30_dias':        return subDays(z, 30);
    case 'hoy':                 return startOfDay(z);
    case 'ayer':                return startOfDay(subDays(z, 1));
    default:                    return new Date(expr);
  }
}

export function resolveSubscriptionParams(
  params: Record<string, unknown>,
  executionDate: Date,
  timezone: string,
): Record<string, unknown> {
  const resolved: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(params)) {
    if (typeof val === 'string' && DYNAMIC_EXPRS.includes(val)) {
      resolved[key] = resolveDynamicParam(val, executionDate, timezone);
    } else {
      resolved[key] = val;
    }
  }
  return resolved;
}
