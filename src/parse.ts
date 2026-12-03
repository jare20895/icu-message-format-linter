/**
 * A small checker for ICU MessageFormat messages. It finds structural errors, not every rule of the specification.
 *
 * Handled: text, simple arguments ({name}), typed arguments (number, date, time), and plural, selectordinal, and select
 * blocks with nested messages (including `offset:N` and `=N` exact-value selectors in plural and selectordinal), and
 * apostrophe quoting as ICU's default (DOUBLE_OPTIONAL) mode defines it: `''` is a literal apostrophe, an apostrophe directly
 * before `{` or `}` starts quoted literal text that runs to the next single apostrophe, and any other apostrophe is
 * plain text. Quoted `#` needs no handling because `#` is not checked.
 */

export interface Problem {
  index: number; // position in the message
  message: string;
}

const TYPES = new Set(["number", "date", "time", "plural", "selectordinal", "select"]);
const BRANCHED = new Set(["plural", "selectordinal", "select"]);

class Parser {
  private pos = 0;
  readonly problems: Problem[] = [];

  constructor(private readonly text: string) {}

  parse(): Problem[] {
    this.parseMessage(false);
    if (this.pos < this.text.length) {
      this.problems.push({ index: this.pos, message: "unmatched closing brace" });
    }
    return this.problems;
  }

  private parseMessage(nested: boolean): void {
    while (this.pos < this.text.length) {
      const ch = this.text[this.pos];
      if (ch === "}") {
        if (nested) return;
        this.problems.push({ index: this.pos, message: "unmatched closing brace" });
        this.pos += 1;
        continue;
      }
      if (ch === "{") {
        this.parseArgument();
        continue;
      }
      this.pos += 1;
    }
    if (nested) this.problems.push({ index: this.pos, message: "unclosed brace" });
  }

  private parseArgument(): void {
    const start = this.pos;
    this.pos += 1; // {
    const end = this.findClose(this.pos - 1);
    const body = this.text.slice(this.pos, end === -1 ? this.text.length : end);
    if (end === -1) {
      this.problems.push({ index: start, message: "unclosed brace" });
      this.pos = this.text.length;
      return;
    }
    const parts = splitTopLevel(body);
    const name = parts[0]?.trim() ?? "";
    if (!/^[A-Za-z_][\w.-]*$/.test(name) && !/^\d+$/.test(name)) {
      this.problems.push({ index: start, message: `argument name "${name}" is not valid` });
    }
    if (parts.length === 1) {
      this.pos = end + 1;
      return;
    }
    const type = parts[1].trim();
    if (!TYPES.has(type)) {
      this.problems.push({ index: start, message: `unknown argument type "${type}"` });
      this.pos = end + 1;
      return;
    }
    if (BRANCHED.has(type)) {
      // The branch text starts after "{name," and "type," in the original message.
      const bodyStart = start + 1 + parts[0].length + 1 + parts[1].length + 1;
      this.checkBranches(start, type, parts.slice(2).join(","), bodyStart);
    }
    this.pos = end + 1;
  }

  /**
   * Check the selectors and branch messages of a plural, selectordinal, or select argument. `bodyStart` is the index of
   * `body` in the whole message, so problems are reported at their own position.
   */
  private checkBranches(start: number, type: string, body: string, bodyStart: number): void {
    const selectors: string[] = [];
    let i = 0;
    let first = true;
    while (i < body.length) {
      while (i < body.length && /\s/.test(body[i])) i += 1;
      if (i >= body.length) break;
      const selStart = i;
      while (i < body.length && body[i] !== "{" && !/\s/.test(body[i])) i += 1;
      const selector = body.slice(selStart, i);
      const at = bodyStart + selStart;
      if (first && type !== "select" && selector.startsWith("offset:")) {
        // ICU allows "offset:N" before the first selector of a plural or selectordinal argument.
        first = false;
        let value = selector.slice("offset:".length);
        if (value === "") {
          while (i < body.length && /\s/.test(body[i])) i += 1;
          const valueStart = i;
          while (i < body.length && body[i] !== "{" && !/\s/.test(body[i])) i += 1;
          value = body.slice(valueStart, i);
        }
        if (!/^[+-]?\d+(\.\d+)?$/.test(value)) {
          this.problems.push({ index: at, message: `${type} offset "${value}" is not a number` });
        }
        continue;
      }
      first = false;
      if (selector === "") {
        this.problems.push({ index: at, message: `${type} branch has no selector` });
      } else if (selector.startsWith("=") && (type === "select" || !/^=[+-]?\d+(\.\d+)?$/.test(selector))) {
        this.problems.push({ index: at, message: `${type} selector "${selector}" is not a valid exact value` });
      }
      while (i < body.length && /\s/.test(body[i])) i += 1;
      if (body[i] !== "{") {
        this.problems.push({ index: at, message: `${type} selector "${selector}" has no branch message` });
        return;
      }
      const close = matchingBrace(body, i);
      if (close === -1) {
        this.problems.push({ index: at, message: `${type} branch "${selector}" is not closed` });
        return;
      }
      selectors.push(selector);
      const innerStart = bodyStart + i + 1;
      const inner = new Parser(body.slice(i + 1, close));
      for (const p of inner.parse()) this.problems.push({ index: innerStart + p.index, message: p.message });
      i = close + 1;
    }
    if (!selectors.includes("other")) {
      this.problems.push({ index: start, message: `${type} has no "other" branch` });
    }
  }

  private findClose(openIndex: number): number {
    return matchingBrace(this.text, openIndex);
  }
}

/** Index of the brace that closes the one at `open`, or -1. */
function matchingBrace(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth += 1;
    if (text[i] === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Split on commas that are not inside a nested brace block. */
function splitTopLevel(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of body) {
    if (ch === "{") depth += 1;
    if (ch === "}") depth -= 1;
    if (ch === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts;
}

/** Placeholder for quoted or escaped characters: plain text that keeps every position unchanged. */
const MASK = "_";

/**
 * Replace apostrophe-quoted text (and the apostrophes themselves) with plain placeholder characters, so braces inside
 * quotes are not read as syntax. The result has the same length as the input, so reported positions stay correct.
 */
export function maskQuotes(text: string): { masked: string; problems: Problem[] } {
  let masked = "";
  const problems: Problem[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch !== "'") {
      masked += ch;
      i += 1;
      continue;
    }
    if (text[i + 1] === "'") {
      masked += MASK + MASK; // '' is one literal apostrophe
      i += 2;
      continue;
    }
    if (text[i + 1] !== "{" && text[i + 1] !== "}") {
      masked += ch; // a lone apostrophe is plain text
      i += 1;
      continue;
    }
    const start = i;
    masked += MASK;
    i += 1;
    let closed = false;
    while (i < text.length) {
      if (text[i] === "'" && text[i + 1] === "'") {
        masked += MASK + MASK;
        i += 2;
      } else if (text[i] === "'") {
        masked += MASK;
        i += 1;
        closed = true;
        break;
      } else {
        masked += MASK;
        i += 1;
      }
    }
    if (!closed) {
      problems.push({ index: start, message: "quoted text is not closed, so the rest of the message is literal text" });
    }
  }
  return { masked, problems };
}

export function lint(message: string): Problem[] {
  const { masked, problems } = maskQuotes(message);
  return [...problems, ...new Parser(masked).parse()];
}
