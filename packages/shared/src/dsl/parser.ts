// Form Builder v3a DSL — Pratt parser.
// Produces an AST that the evaluator walks. NO eval. NO new Function.

import { tokenize, type Token, type TokKind, LexError } from './lexer';

export type AstNode =
  | { kind: 'num'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'bool'; value: boolean }
  | { kind: 'ref'; name: string }
  | { kind: 'call'; fn: string; args: AstNode[] }
  | { kind: 'unary'; op: '!' | '-'; operand: AstNode }
  | { kind: 'binary'; op: BinOp; left: AstNode; right: AstNode }
  | { kind: 'ternary'; cond: AstNode; then: AstNode; else_: AstNode };

export type BinOp =
  | '+' | '-' | '*' | '/' | '%'
  | '==' | '!=' | '<' | '<=' | '>' | '>='
  | '&&' | '||';

export class ParseError extends SyntaxError {
  constructor(message: string, public pos: number) {
    super(`${message} at pos ${pos}`);
  }
}

const BINARY_PREC: Partial<Record<TokKind, number>> = {
  '||': 1,
  '&&': 2,
  '==': 3, '!=': 3,
  '<': 4, '<=': 4, '>': 4, '>=': 4,
  '+': 5, '-': 5,
  '*': 6, '/': 6, '%': 6,
};

export const ALLOWED_FUNCTIONS = new Set([
  'min', 'max', 'abs', 'floor', 'ceil', 'round', 'sum', 'avg',
  'if', 'coalesce', 'len',
  'daysBetween', 'addDays', 'formatDate', 'parseDate',
  'lower', 'upper', 'trim',
]);

export function parse(src: string): AstNode {
  let tokens: Token[];
  try {
    tokens = tokenize(src);
  } catch (e) {
    if (e instanceof LexError) throw new ParseError(e.message, e.pos);
    throw e;
  }
  let p = 0;

  function peek(): Token {
    // biome-ignore lint/style/noNonNullAssertion: tokens always ends with EOF
    return tokens[p]!;
  }
  function eat(): Token {
    // biome-ignore lint/style/noNonNullAssertion: tokens always ends with EOF
    return tokens[p++]!;
  }
  function expect(kind: TokKind, ctx?: string): Token {
    const t = eat();
    if (t.kind !== kind) throw new ParseError(`Expected ${kind}${ctx ? ` (${ctx})` : ''}, got ${t.kind}`, t.pos);
    return t;
  }

  function parseExpr(minPrec: number): AstNode {
    let left = parseUnary();
    for (;;) {
      const op = peek();
      // Ternary is right-associative, lowest precedence; only consume at top level.
      if (op.kind === '?' && minPrec === 0) {
        eat();
        const then_ = parseExpr(0);
        expect(':', 'ternary');
        const else_ = parseExpr(0);
        left = { kind: 'ternary', cond: left, then: then_, else_ };
        return left;
      }
      const prec = BINARY_PREC[op.kind];
      if (prec === undefined || prec <= minPrec) break;
      eat();
      // Left-associative: right side parsed with prec (same-level operators don't right-bind).
      const right = parseExpr(prec);
      left = { kind: 'binary', op: op.kind as BinOp, left, right };
    }
    return left;
  }

  function parseUnary(): AstNode {
    const t = peek();
    if (t.kind === '!' || t.kind === '-') {
      eat();
      const operand = parseUnary();
      return { kind: 'unary', op: t.kind, operand };
    }
    return parsePrimary();
  }

  function parsePrimary(): AstNode {
    const t = eat();
    if (t.kind === 'NUM') return { kind: 'num', value: Number(t.raw) };
    if (t.kind === 'STR') return { kind: 'str', value: t.raw };
    if (t.kind === 'REF') return { kind: 'ref', name: t.raw };
    if (t.kind === 'ID') {
      if (t.raw === 'true') return { kind: 'bool', value: true };
      if (t.raw === 'false') return { kind: 'bool', value: false };
      if (peek().kind === '(') {
        if (!ALLOWED_FUNCTIONS.has(t.raw)) {
          throw new ParseError(`Function not allowed: ${t.raw}`, t.pos);
        }
        eat(); // (
        const args: AstNode[] = [];
        if (peek().kind !== ')') {
          args.push(parseExpr(0));
          while (peek().kind === ',') { eat(); args.push(parseExpr(0)); }
        }
        expect(')', 'function args');
        return { kind: 'call', fn: t.raw, args };
      }
      throw new ParseError(`Bare identifier '${t.raw}' not allowed. Use {${t.raw}} for field refs.`, t.pos);
    }
    if (t.kind === '(') {
      const inner = parseExpr(0);
      expect(')', 'parenthesized expr');
      return inner;
    }
    throw new ParseError(`Unexpected token '${t.kind}'`, t.pos);
  }

  const ast = parseExpr(0);
  const trailing = peek();
  if (trailing.kind !== 'EOF') {
    throw new ParseError(`Unexpected trailing token '${trailing.kind}'`, trailing.pos);
  }
  return ast;
}

/** Collect every field name referenced by `{name}` in the AST. */
export function collectRefs(node: AstNode, out: Set<string> = new Set()): Set<string> {
  switch (node.kind) {
    case 'num': case 'str': case 'bool': return out;
    case 'ref': out.add(node.name); return out;
    case 'unary': collectRefs(node.operand, out); return out;
    case 'binary': collectRefs(node.left, out); collectRefs(node.right, out); return out;
    case 'ternary': collectRefs(node.cond, out); collectRefs(node.then, out); collectRefs(node.else_, out); return out;
    case 'call': for (const a of node.args) collectRefs(a, out); return out;
  }
}
