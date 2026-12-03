# Validation

Run from the project folder on Linux with Node.js 24.13.0 and npm 11.6.2, after `npm install` from the registry.

## Commands Run

```bash
npm test
npm run lint
npm run build
node dist/cli.js examples/messages.json      # saved to examples/expected-report.txt
npm pack; install the tarball in an empty project; run ./node_modules/.bin/icu-lint
```

## Output Produced

- `npm test`: `Tests 9 passed (9)`. *(Note: this was the first run; the current suite has 20 tests, see "Update: pre-release fixes" below.)* Covers valid plain, simple, typed, plural, and select messages; the other-branch rule for plural, selectordinal, and select; unclosed and unmatched braces; an unknown type and an invalid name; nested arguments in a branch; doubled apostrophes; a branch selector with no message; the committed report and its exit code 1; and a missing file exiting 2.
- `npm run lint` and `npm run build`: clean.
- The example report (`examples/expected-report.txt`), with four problems: `cart.missing_other` (plural has no other), `unclosed` (unclosed brace at 6), `stray` (unmatched closing brace at 4), `bad_type` (unknown type `currencyish`).
- The packed `icu-lint` bin printed the same report.

## Why the output is correct

- `Hello {name` has the opening brace at index 6 with no closing brace, so `unclosed brace (at 6)`.
- `Done}` has the closing brace at index 4 with nothing open, so `unmatched closing brace (at 4)`.
- `{count, plural, one {One item}}` has no `other` branch, so the rule fires at the start of the argument (index 0).
- `{total, currencyish, USD}` has an unknown type, so the rule fires at index 0.
- `greeting`, `cart.items`, `status`, and `nested_ok` pass, which matches each being a valid structure in the tested subset.

## Bugs found during validation

No defects were found in this project's checks. The first parse of the example produced the four problems listed above, each of which was confirmed by counting the characters.

## Not Verified

- The full MessageFormat grammar, including single-apostrophe quoting. *(Note 2026-11-24: single-apostrophe quoting was implemented and tested later; see the update below.)*
- Messages from real translation files.

## Update: apostrophe quoting

Run on Linux with Node.js 22.23.5.

```bash
npm ci
npm test         # Tests  14 passed (14)  (5 new apostrophe tests)
npm run lint     # tsc --noEmit, no errors
npm run build
node dist/cli.js examples/messages.json      # unchanged: matches examples/expected-report.txt, exit 1
node dist/cli.js <scratch>/icu-q.json        # exit 1
```

`<scratch>/icu-q.json`:

```json
{"literal":"Use '{name}' literally","open":"Hello '{name} and {other}","apos":"It's {name}"}
```

Output:

```
open: error: quoted text is not closed, so the rest of the message is literal text (at 6)
1 problem
```

Why this is correct: `'{name}'` is quoted literal text under ICU's rules, so it is not an argument and not an error; `It's` has an apostrophe that is not before a brace, so it is plain text and `{name}` is still checked; in `open` the quote that starts at index 6 never closes, so `{other}` would be printed literally, and that is reported. `lint("Don''t {name")` now reports the unclosed brace at index 7, its real position (the old code deleted `''` first and reported 5).

Not verified: behaviour against a reference ICU or formatjs parser (none was run here).

## Update: pre-release fixes (2026-12-03)

Run on Linux with Node.js 22.23.5 and npm 10.9.9, in a fresh copy of the project, with the release command:

```bash
npm ci && npm run build && npm test && npm run lint && npm pack && npm audit --omit=dev --audit-level=low
```

Output (exit 0):

```text
 ✓ tests/lint.test.ts (20 tests) 9ms

 Test Files  1 passed (1)
      Tests  20 passed (20)
```

`npm run build` and `npm run lint` (`tsc --noEmit`) printed no errors; `npm pack` wrote `icu-message-format-linter-0.1.0.tgz` (9 files, 6.5 kB); `npm audit --omit=dev --audit-level=low` printed `found 0 vulnerabilities`. (`npm ci` reports 6 vulnerabilities in the development tree: Vitest and its tooling, not shipped.) `npm test` also passed with Node.js 24.22.3 (`Tests 20 passed (20)`).

`node dist/cli.js examples/messages.json` still matches `examples/expected-report.txt` byte for byte and exits 1 (all four problems are at the top level, so their positions did not change). The packed tarball, installed in an empty project, printed the same report from `./node_modules/.bin/icu-lint`, exit 1.

Bugs fixed, each with a regression test:

- `offset:` in a plural was reported as `plural selector "offset:1" has no branch message`, a false error on valid ICU. It is now accepted before the first selector of a `plural` or `selectordinal`, and a non-numeric offset is reported.
- `=abc` was accepted as an exact-value selector. Exact values must now be numbers, and `=` selectors in `select` are reported.
- A branch message with no selector (`{n, plural, {x} other {y}}`) was accepted. It is now reported.
- Problems inside a branch were reported at the enclosing argument (`at 0`). They are now reported at their own position: `{n, plural, one {{total, currencyish}} other {x}}` reports `at 17`.
- `icu-lint a.json b.json` checked only `a.json` and could print `ok` while `b.json` was broken (for example when a shell glob expands to several files). More than one file argument now prints the usage line and exits 2.
- A file that starts with a UTF-8 byte order mark failed with `cannot read ...: Unexpected token`, exit 2. The mark is now ignored.

Trickier messages, `<scratch>/tricky.json`:

```json
{
  "offset": "{n, plural, offset:1 =0 {Nobody} one {One other} other {# others}}",
  "nested_bad": "Welcome, {name",
  "nested_unknown": "Hi {n, plural, one {{t, currencyish}} other {x}}",
  "empty": "Hi {}",
  "notstr": 5,
  "open": "Hello '{name} and {other}",
  "polish": "{n, plural, one {# plik} other {# pliki}}"
}
```

`node dist/cli.js <scratch>/tricky.json`, exit 1:

```text
nested_bad: error: unclosed brace (at 9)
nested_unknown: error: unknown argument type "currencyish" (at 20)
empty: error: argument name "" is not valid (at 3)
notstr: error: message is not a string
open: error: quoted text is not closed, so the rest of the message is literal text (at 6)
5 problems
```

`offset` passes; `polish` passes because plural categories are not checked per locale (a documented limit). Not verified: behaviour against a reference ICU or formatjs parser.
