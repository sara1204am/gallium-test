// Calc-column expression evaluator — eval-free, self-contained.
//
// Replaces the previous `new Function(...)` live-preview evaluator (P1-6).
// It parses and evaluates exactly the expression shapes the CalcColumnDialog
// operators produce (see OPERATOR_DEFS in CalcColumnDialog.tsx):
//   - arithmetic: + - * / ** %, parentheses, unary minus
//   - comparison: == != < <= > >=  and ternary  cond ? a : b
//   - string concat via +
//   - allowlisted globals:  Math.<fn>(...) , Date.now() , new Date(...)
//   - allowlisted member methods/props on the resulting values only
//
// There is NO `eval`, NO `new Function`, NO Function constructor. Property and
// method access is restricted to a hard allowlist (see ALLOWED_* below), so
// sandbox-escape inputs like `constructor.constructor(...)` or `globalThis`
// are rejected at parse/eval time rather than reaching the JS engine.

// ── Result type ───────────────────────────────────────────────────────────────

export type CalcResult =
  | { ok: true; value: unknown }
  | { ok: false; error: string };

// ── Allowlists ────────────────────────────────────────────────────────────────

// Math.* functions usable as `Math.<name>(args)`.
const MATH_FNS = new Set([
  'max', 'min', 'abs', 'round', 'floor', 'ceil', 'sqrt', 'log', 'pow',
]);

// Methods callable on a string/number result value, e.g. `value.<name>(args)`.
const STRING_METHODS = new Set([
  'slice', 'split', 'replace', 'toUpperCase', 'toLowerCase', 'trim', 'join',
]);

// Methods callable on a Date instance.
const DATE_METHODS = new Set([
  'getFullYear', 'getMonth', 'getDate', 'getTime',
]);

// Bare property reads allowed via `.<name>` (no call).
const ALLOWED_PROPS = new Set(['length']);

// ── Tokenizer ─────────────────────────────────────────────────────────────────

type TokKind =
  | 'NUM' | 'STR' | 'REF' | 'ID'
  | '+' | '-' | '*' | '/' | '%' | '**'
  | '==' | '!=' | '<' | '<=' | '>' | '>='
  | '(' | ')' | '[' | ']' | ',' | '.' | '?' | ':' | 'EOF';

interface Token {
  kind: TokKind;
  raw: string;
  pos: number;
}

class CalcError extends Error {}

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src.charAt(i);
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') { i++; continue; }
    const pos = i;

    // number literal
    if ((ch >= '0' && ch <= '9') || (ch === '.' && src.charAt(i + 1) >= '0' && src.charAt(i + 1) <= '9')) {
      let raw = '';
      let sawDot = false;
      while (i < src.length) {
        const c = src.charAt(i);
        if (c >= '0' && c <= '9') { raw += c; i++; continue; }
        if (c === '.' && !sawDot) { sawDot = true; raw += c; i++; continue; }
        break;
      }
      out.push({ kind: 'NUM', raw, pos });
      continue;
    }

    // string literal ('…' or "…")
    if (ch === "'" || ch === '"') {
      const quote = ch;
      i++;
      let raw = '';
      while (i < src.length && src.charAt(i) !== quote) {
        if (src.charAt(i) === '\\' && i + 1 < src.length) {
          const next = src.charAt(i + 1);
          raw += next === 'n' ? '\n' : next === 't' ? '\t' : next;
          i += 2;
        } else {
          raw += src.charAt(i);
          i++;
        }
      }
      if (i >= src.length) throw new CalcError('Cadena sin cerrar');
      i++; // closing quote
      out.push({ kind: 'STR', raw, pos });
      continue;
    }

    // field ref {{name}}
    if (ch === '{' && src.charAt(i + 1) === '{') {
      i += 2;
      let raw = '';
      while (i < src.length && !(src.charAt(i) === '}' && src.charAt(i + 1) === '}')) {
        raw += src.charAt(i);
        i++;
      }
      if (i >= src.length) throw new CalcError('Referencia de campo sin cerrar');
      i += 2; // closing }}
      const name = raw.trim();
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
        throw new CalcError(`Nombre de campo inválido: ${name}`);
      }
      out.push({ kind: 'REF', raw: name, pos });
      continue;
    }

    // ** before *
    if (ch === '*' && src.charAt(i + 1) === '*') { out.push({ kind: '**', raw: '**', pos }); i += 2; continue; }

    // two-char comparison operators
    const two = src.substring(i, i + 2);
    if (two === '==' || two === '!=' || two === '<=' || two === '>=') {
      out.push({ kind: two as TokKind, raw: two, pos });
      i += 2;
      continue;
    }

    if (ch === '<' || ch === '>') { out.push({ kind: ch as TokKind, raw: ch, pos }); i++; continue; }

    if ('+-*/%().,?:[]'.includes(ch)) {
      out.push({ kind: ch as TokKind, raw: ch, pos });
      i++;
      continue;
    }

    // identifier (Math, Date, new, function/method names, true/false)
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
      let raw = '';
      while (i < src.length) {
        const c = src.charAt(i);
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_') {
          raw += c;
          i++;
        } else break;
      }
      out.push({ kind: 'ID', raw, pos });
      continue;
    }

    throw new CalcError(`Carácter no permitido: '${ch}'`);
  }
  out.push({ kind: 'EOF', raw: '', pos: src.length });
  return out;
}

// ── AST ───────────────────────────────────────────────────────────────────────

type Ast =
  | { kind: 'num'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'bool'; value: boolean }
  | { kind: 'ref'; name: string }
  | { kind: 'unary'; op: '-'; operand: Ast }
  | { kind: 'binary'; op: BinOp; left: Ast; right: Ast }
  | { kind: 'ternary'; cond: Ast; then: Ast; else_: Ast }
  // Math.<fn>(args) or Date.now()
  | { kind: 'globalCall'; obj: 'Math' | 'Date'; fn: string; args: Ast[] }
  // new Date(args)
  | { kind: 'newDate'; args: Ast[] }
  // member method call:  target.method(args)
  | { kind: 'method'; target: Ast; method: string; args: Ast[] }
  // member property read: target.prop
  | { kind: 'prop'; target: Ast; prop: string }
  // index access: target[index]
  | { kind: 'index'; target: Ast; index: Ast };

type BinOp =
  | '+' | '-' | '*' | '/' | '%' | '**'
  | '==' | '!=' | '<' | '<=' | '>' | '>=';

const BINARY_PREC: Partial<Record<TokKind, number>> = {
  '==': 1, '!=': 1,
  '<': 2, '<=': 2, '>': 2, '>=': 2,
  '+': 3, '-': 3,
  '*': 4, '/': 4, '%': 4,
  '**': 5,
};

// ── Parser (Pratt) ────────────────────────────────────────────────────────────

function parse(src: string): Ast {
  const tokens = tokenize(src);
  let p = 0;

  const peek = (): Token => tokens[p] as Token;
  const eat = (): Token => tokens[p++] as Token;
  function expect(kind: TokKind): Token {
    const t = eat();
    if (t.kind !== kind) throw new CalcError(`Se esperaba '${kind}', se encontró '${t.kind}'`);
    return t;
  }

  function parseExpr(minPrec: number): Ast {
    let left = parseUnary();
    for (;;) {
      const op = peek();
      // Ternary: lowest precedence, only at top level.
      if (op.kind === '?' && minPrec === 0) {
        eat();
        const then = parseExpr(0);
        expect(':');
        const else_ = parseExpr(0);
        left = { kind: 'ternary', cond: left, then, else_ };
        return left;
      }
      const prec = BINARY_PREC[op.kind];
      if (prec === undefined || prec <= minPrec) break;
      eat();
      // ** is right-associative; others left-associative.
      const rightPrec = op.kind === '**' ? prec - 1 : prec;
      const right = parseExpr(rightPrec);
      left = { kind: 'binary', op: op.kind as BinOp, left, right };
    }
    return left;
  }

  function parseUnary(): Ast {
    const t = peek();
    if (t.kind === '-') {
      eat();
      return { kind: 'unary', op: '-', operand: parseUnary() };
    }
    if (t.kind === '+') { eat(); return parseUnary(); } // unary plus: no-op
    return parsePostfix(parsePrimary());
  }

  // Handle chained .method(), .prop, [index] suffixes.
  function parsePostfix(node: Ast): Ast {
    let cur = node;
    for (;;) {
      const t = peek();
      if (t.kind === '.') {
        eat();
        const name = eat();
        if (name.kind !== 'ID') throw new CalcError('Se esperaba un nombre de propiedad tras "."');
        if (peek().kind === '(') {
          const args = parseArgs();
          cur = { kind: 'method', target: cur, method: name.raw, args };
        } else {
          if (!ALLOWED_PROPS.has(name.raw)) {
            throw new CalcError(`Propiedad no permitida: ${name.raw}`);
          }
          cur = { kind: 'prop', target: cur, prop: name.raw };
        }
        continue;
      }
      if (t.kind === '[') {
        eat();
        const index = parseExpr(0);
        expect(']');
        cur = { kind: 'index', target: cur, index };
        continue;
      }
      break;
    }
    return cur;
  }

  function parseArgs(): Ast[] {
    expect('(');
    const args: Ast[] = [];
    if (peek().kind !== ')') {
      args.push(parseExpr(0));
      while (peek().kind === ',') { eat(); args.push(parseExpr(0)); }
    }
    expect(')');
    return args;
  }

  function parsePrimary(): Ast {
    const t = eat();
    if (t.kind === 'NUM') return { kind: 'num', value: Number(t.raw) };
    if (t.kind === 'STR') return { kind: 'str', value: t.raw };
    if (t.kind === 'REF') return { kind: 'ref', name: t.raw };
    if (t.kind === '(') {
      const inner = parseExpr(0);
      expect(')');
      return inner;
    }
    if (t.kind === 'ID') {
      if (t.raw === 'true') return { kind: 'bool', value: true };
      if (t.raw === 'false') return { kind: 'bool', value: false };

      // new Date(...)
      if (t.raw === 'new') {
        const ctor = eat();
        if (ctor.kind !== 'ID' || ctor.raw !== 'Date') {
          throw new CalcError('Sólo se permite "new Date(...)"');
        }
        const args = parseArgs();
        return { kind: 'newDate', args };
      }

      // Math.<fn>(...) or Date.now()
      if (t.raw === 'Math' || t.raw === 'Date') {
        expect('.');
        const fn = eat();
        if (fn.kind !== 'ID') throw new CalcError(`Se esperaba un método de ${t.raw}`);
        if (t.raw === 'Math' && !MATH_FNS.has(fn.raw)) {
          throw new CalcError(`Función Math no permitida: ${fn.raw}`);
        }
        if (t.raw === 'Date' && fn.raw !== 'now') {
          throw new CalcError(`Función Date no permitida: ${fn.raw}`);
        }
        const args = parseArgs();
        return { kind: 'globalCall', obj: t.raw, fn: fn.raw, args };
      }

      throw new CalcError(`Identificador no permitido: ${t.raw}`);
    }
    throw new CalcError(`Token inesperado: '${t.kind}'`);
  }

  const ast = parseExpr(0);
  if (peek().kind !== 'EOF') {
    throw new CalcError(`Token sobrante: '${peek().kind}'`);
  }
  return ast;
}

// ── Evaluator ─────────────────────────────────────────────────────────────────

function toNum(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Number(v);
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Date) return v.getTime();
  return NaN;
}

function looseEq(l: unknown, r: unknown): boolean {
  if (l === r) return true;
  if (l == null && r == null) return true;
  if (l == null || r == null) return false;
  if (typeof l === 'number' || typeof r === 'number') return toNum(l) === toNum(r);
  return String(l) === String(r);
}

function evalNode(node: Ast, row: Record<string, unknown>): unknown {
  switch (node.kind) {
    case 'num': return node.value;
    case 'str': return node.value;
    case 'bool': return node.value;
    case 'ref': {
      if (!(node.name in row)) throw new CalcError(`Campo "${node.name}" no encontrado`);
      return row[node.name];
    }
    case 'unary': return -toNum(evalNode(node.operand, row));
    case 'binary': {
      const l = evalNode(node.left, row);
      const r = evalNode(node.right, row);
      switch (node.op) {
        case '+':
          if (typeof l === 'string' || typeof r === 'string') return String(l) + String(r);
          return toNum(l) + toNum(r);
        case '-': return toNum(l) - toNum(r);
        case '*': return toNum(l) * toNum(r);
        case '/': return toNum(l) / toNum(r);
        case '%': return toNum(l) % toNum(r);
        case '**': return toNum(l) ** toNum(r);
        case '==': return looseEq(l, r);
        case '!=': return !looseEq(l, r);
        case '<': return toNum(l) < toNum(r);
        case '<=': return toNum(l) <= toNum(r);
        case '>': return toNum(l) > toNum(r);
        case '>=': return toNum(l) >= toNum(r);
      }
      throw new CalcError('Operador no soportado');
    }
    case 'ternary':
      return evalNode(node.cond, row) ? evalNode(node.then, row) : evalNode(node.else_, row);
    case 'globalCall': {
      const args = node.args.map((a) => evalNode(a, row));
      if (node.obj === 'Math') {
        const fn = (Math as unknown as Record<string, ((...n: number[]) => number) | undefined>)[node.fn];
        if (!fn) throw new CalcError(`Función Math no permitida: ${node.fn}`);
        return fn(...args.map(toNum));
      }
      // Date.now()
      return Date.now();
    }
    case 'newDate': {
      const args = node.args.map((a) => evalNode(a, row));
      // Only the (value) and () forms are reachable from the operator builders.
      if (args.length === 0) return new Date();
      return new Date(args[0] as string | number);
    }
    case 'index': {
      const target = evalNode(node.target, row);
      const idx = evalNode(node.index, row);
      if (Array.isArray(target)) return target[toNum(idx)];
      if (typeof target === 'string') return target.charAt(toNum(idx));
      throw new CalcError('Indexación no permitida sobre este valor');
    }
    case 'prop': {
      const target = evalNode(node.target, row);
      // ALLOWED_PROPS gate is enforced at parse time; only 'length' reaches here.
      if (typeof target === 'string' || Array.isArray(target)) return target.length;
      throw new CalcError(`No se puede leer ".${node.prop}" de este valor`);
    }
    case 'method': {
      const target = evalNode(node.target, row);
      const args = node.args.map((a) => evalNode(a, row));
      return callMethod(target, node.method, args);
    }
  }
}

function callMethod(target: unknown, method: string, args: unknown[]): unknown {
  if (target instanceof Date) {
    if (!DATE_METHODS.has(method)) throw new CalcError(`Método de fecha no permitido: ${method}`);
    if (method === 'getFullYear') return target.getFullYear();
    if (method === 'getMonth') return target.getMonth();
    if (method === 'getDate') return target.getDate();
    return target.getTime();
  }

  if (Array.isArray(target)) {
    if (method === 'slice') return target.slice(toNum(args[0]), args[1] === undefined ? undefined : toNum(args[1]));
    if (method === 'join') return target.join(String(args[0] ?? ','));
    throw new CalcError(`Método de arreglo no permitido: ${method}`);
  }

  if (typeof target === 'string') {
    if (!STRING_METHODS.has(method)) throw new CalcError(`Método de texto no permitido: ${method}`);
    switch (method) {
      case 'slice': return target.slice(toNum(args[0]), args[1] === undefined ? undefined : toNum(args[1]));
      case 'split': return target.split(String(args[0] ?? ''));
      case 'replace': return target.replaceAll(String(args[0] ?? ''), String(args[1] ?? ''));
      case 'toUpperCase': return target.toUpperCase();
      case 'toLowerCase': return target.toLowerCase();
      case 'trim': return target.trim();
      case 'join': throw new CalcError('join no aplica a texto');
    }
  }

  throw new CalcError(`Método "${method}" no permitido para este valor`);
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Parse and evaluate a calc-column `expression` against a `row` object,
 * resolving `{{key}}` references from the row. Pure, eval-free, deterministic.
 */
export function evaluateCalc(expression: string, row: Record<string, unknown>): CalcResult {
  const src = expression.trim();
  if (!src) return { ok: false, error: 'Expresión vacía' };
  try {
    const ast = parse(src);
    const value = evalNode(ast, row);
    return { ok: true, value };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Error de evaluación' };
  }
}

/**
 * Resolve a table cell's raw value: a calculated column (carrying an
 * `expression`) is evaluated against the row; a plain column reads its `field`.
 * Used by every table renderer (designer, @react-pdf, HTML/Puppeteer) so a
 * calculated column shows the same value everywhere. Invalid expression → null.
 */
export function cellValueFor(
  row: Record<string, unknown>,
  field: string,
  expression?: string,
): unknown {
  if (expression) {
    const r = evaluateCalc(expression, row);
    return r.ok ? r.value : null;
  }
  return row[field];
}

/**
 * Compute a datasource's CALCULATED columns into each row, keyed by the column
 * `key` (e.g. `_calc_123`), so every downstream consumer (table cells bound by
 * field, charts, text bindings) sees the calculated value as a plain field. Run
 * this once when resolving rows for a datasource — calc columns are defined on
 * the datasource (`columns[].expression`), not on the rows. Invalid → null.
 */
export function applyCalcColumns(
  rows: Record<string, unknown>[],
  columns: { key: string; expression?: string }[] | undefined,
): Record<string, unknown>[] {
  const calc = (columns ?? []).filter((c) => c.expression);
  if (calc.length === 0) return rows;
  return rows.map((row) => {
    const out: Record<string, unknown> = { ...row };
    for (const c of calc) {
      const r = evaluateCalc(c.expression!, row);
      out[c.key] = r.ok ? r.value : null;
    }
    return out;
  });
}
