// Form Builder v3a DSL — lexer.
// Tokenizes a restricted expression language. No eval, no Function, no statements.
// Allowed: numbers, strings ('…' or "…"), field refs {name}, identifiers (true/false
// and allowlisted functions), arithmetic, comparison, logical, ternary, parens.

export type TokKind =
  | 'NUM' | 'STR' | 'REF' | 'ID'
  | '+' | '-' | '*' | '/' | '%'
  | '==' | '!=' | '<' | '<=' | '>' | '>='
  | '&&' | '||' | '!'
  | '(' | ')' | ',' | '?' | ':' | 'EOF';

export interface Token {
  kind: TokKind;
  raw: string;
  pos: number;
}

export class LexError extends SyntaxError {
  constructor(message: string, public pos: number) {
    super(`${message} at pos ${pos}`);
  }
}

const SINGLE_CHAR: Record<string, TokKind> = {
  '+': '+', '-': '-', '*': '*', '/': '/', '%': '%',
  '(': '(', ')': ')', ',': ',', '?': '?', ':': ':',
};

export function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src.charAt(i);
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') { i++; continue; }
    const pos = i;

    // number literal (integer or decimal)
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

    // string literal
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
      if (i >= src.length) throw new LexError('Unterminated string', pos);
      i++; // consume closing quote
      out.push({ kind: 'STR', raw, pos });
      continue;
    }

    // field ref {name}
    if (ch === '{') {
      i++;
      let raw = '';
      while (i < src.length && src.charAt(i) !== '}') {
        raw += src.charAt(i);
        i++;
      }
      if (i >= src.length) throw new LexError('Unterminated field ref', pos);
      i++; // consume }
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(raw)) {
        throw new LexError(`Invalid field name: ${raw}`, pos);
      }
      out.push({ kind: 'REF', raw, pos });
      continue;
    }

    // two-char operators must be checked before their single-char siblings
    const two = src.substring(i, i + 2);
    if (two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' || two === '||') {
      out.push({ kind: two as TokKind, raw: two, pos });
      i += 2;
      continue;
    }

    if (ch === '<' || ch === '>' || ch === '!') {
      out.push({ kind: ch as TokKind, raw: ch, pos });
      i++;
      continue;
    }

    const single = SINGLE_CHAR[ch];
    if (single) {
      out.push({ kind: single, raw: ch, pos });
      i++;
      continue;
    }

    // identifier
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

    throw new LexError(`Unexpected character '${ch}'`, pos);
  }
  out.push({ kind: 'EOF', raw: '', pos: src.length });
  return out;
}
