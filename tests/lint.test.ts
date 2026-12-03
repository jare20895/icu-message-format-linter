import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { main } from "../src/cli.js";
import { lint } from "../src/index.js";

const EXAMPLES = join(dirname(fileURLToPath(import.meta.url)), "..", "examples");
const messages = (text: string) => lint(text).map((p) => p.message);

describe("lint", () => {
  it("accepts plain text and simple, typed, plural, and select arguments", () => {
    expect(messages("Hello, {name}!")).toEqual([]);
    expect(messages("Total {amount, number}")).toEqual([]);
    expect(messages("{n, plural, one {# file} other {# files}}")).toEqual([]);
    expect(messages("{s, select, a {A} other {Other}}")).toEqual([]);
  });

  it("requires an other branch for plural, selectordinal, and select", () => {
    expect(messages("{n, plural, one {x}}")).toEqual(['plural has no "other" branch']);
    expect(messages("{n, selectordinal, one {x}}")).toEqual(['selectordinal has no "other" branch']);
    expect(messages("{s, select, a {x}}")).toEqual(['select has no "other" branch']);
  });

  it("reports unbalanced braces in both directions", () => {
    expect(messages("Hello {name")).toEqual(["unclosed brace"]);
    expect(messages("Done}")).toEqual(["unmatched closing brace"]);
  });

  it("reports an unknown argument type and an invalid name", () => {
    expect(messages("{x, currencyish}")).toEqual(['unknown argument type "currencyish"']);
    expect(messages("{ bad name }")).toEqual(['argument name "bad name" is not valid']);
  });

  it("checks nested arguments inside a branch", () => {
    expect(messages("{n, plural, one {{who} saw it} other {{who} saw them}}")).toEqual([]);
    expect(messages("{n, plural, one {{who saw it} other {x}}")).not.toEqual([]);
  });

  it("treats doubled apostrophes as text", () => {
    expect(messages("Don''t {name}")).toEqual([]);
  });

  it("reads an apostrophe before a brace as the start of quoted literal text", () => {
    expect(messages("Use '{' to open")).toEqual([]);
    expect(messages("Type '}' to close")).toEqual([]);
    expect(messages("Write '{name}' literally, then {name}")).toEqual([]);
    expect(messages("{n, plural, one {'{'# brace} other {# braces '}'}}")).toEqual([]);
  });

  it("keeps a lone apostrophe as text, so it does not hide braces", () => {
    expect(messages("It's {name}'s turn")).toEqual([]);
    expect(messages("It's {name")).toEqual(["unclosed brace"]);
  });

  it("treats doubled apostrophes inside quoted text as one literal apostrophe", () => {
    expect(messages("'{it''s quoted}' {x}")).toEqual([]);
  });

  it("reports quoted text that is never closed", () => {
    const problems = lint("Hello '{name} and {other}");
    expect(problems).toEqual([
      { index: 6, message: "quoted text is not closed, so the rest of the message is literal text" },
    ]);
  });

  it("keeps positions after doubled apostrophes", () => {
    expect(lint("Don''t {name")).toEqual([{ index: 7, message: "unclosed brace" }]);
  });

  it("reports the branch selector that has no message", () => {
    expect(messages("{n, plural, one other {x}}")).toEqual(['plural selector "one" has no branch message']);
  });

  it("reports a problem inside a branch at its own position", () => {
    expect(lint("{n, plural, one {{total, currencyish}} other {x}}")).toEqual([
      { index: 17, message: 'unknown argument type "currencyish"' },
    ]);
    expect(lint("{s, select, a {x} other {Hi {who, plural, one {{bad name}} other {y}}}}")).toEqual([
      { index: 47, message: 'argument name "bad name" is not valid' },
    ]);
    expect(lint("{n, plural, one other {x}}")).toEqual([
      { index: 12, message: 'plural selector "one" has no branch message' },
    ]);
  });

  it("accepts offset: in plural and selectordinal and checks its value", () => {
    expect(messages("{n, plural, offset:1 =0 {Nobody} one {One} other {Many}}")).toEqual([]);
    expect(messages("{n, plural, offset: 2 other {#}}")).toEqual([]);
    expect(messages("{n, selectordinal, offset:1 one {#st} other {#th}}")).toEqual([]);
    expect(messages("{n, plural, offset:x other {#}}")).toEqual(['plural offset "x" is not a number']);
  });

  it("checks the values of =n selectors", () => {
    expect(messages("{n, plural, =0 {none} =1.5 {one and a half} other {y}}")).toEqual([]);
    expect(lint("{n, plural, =abc {x} other {y}}")).toEqual([
      { index: 12, message: 'plural selector "=abc" is not a valid exact value' },
    ]);
    expect(messages("{s, select, =1 {x} other {y}}")).toEqual(['select selector "=1" is not a valid exact value']);
  });

  it("reports a branch message with no selector", () => {
    expect(lint("{n, plural, {x} other {y}}")).toEqual([{ index: 12, message: "plural branch has no selector" }]);
  });
});

describe("the command", () => {
  it("prints the committed report and exits 1 for problems", () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      expect(main([join(EXAMPLES, "messages.json")])).toBe(1);
      const printed = write.mock.calls.map((c) => String(c[0])).join("");
      expect(printed).toBe(readFileSync(join(EXAMPLES, "expected-report.txt"), "utf8"));
    } finally {
      write.mockRestore();
    }
  });

  it("exits 2 for a file that cannot be read", () => {
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      expect(main([join(EXAMPLES, "missing.json")])).toBe(2);
    } finally {
      err.mockRestore();
    }
  });

  it("exits 2 with usage when given more than one file, instead of checking only the first", () => {
    const dir = mkdtempSync(join(tmpdir(), "icu-lint-"));
    const good = join(dir, "good.json");
    const bad = join(dir, "bad.json");
    writeFileSync(good, '{"a":"ok"}');
    writeFileSync(bad, '{"b":"broken {"}');
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      expect(main([good, bad])).toBe(2);
      expect(main([])).toBe(2);
      expect(String(err.mock.calls[0][0])).toContain("usage: icu-lint");
    } finally {
      err.mockRestore();
    }
  });

  it("reads a file that starts with a UTF-8 byte order mark", () => {
    const dir = mkdtempSync(join(tmpdir(), "icu-lint-"));
    const file = join(dir, "bom.json");
    writeFileSync(file, '\uFEFF{"a":"Hello {name}"}');
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      expect(main([file])).toBe(0);
      expect(write.mock.calls.map((c) => String(c[0])).join("")).toBe("ok\n");
    } finally {
      write.mockRestore();
    }
  });
});
