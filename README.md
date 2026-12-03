# icu-message-format-linter

`icu-lint` checks ICU MessageFormat messages in a flat JSON file for structural mistakes that break at run time: unbalanced braces, unknown argument types, and plural, selectordinal, or select blocks with no `other` branch. Run it in CI on your message files so a broken message is caught before translators or users see it.

## Safe Public Boundary

Reads one local JSON file and prints problems with their positions. It sends nothing. Messages are printed only with their key and error text, not the full message; the error text can quote the argument name, type, or selector that is wrong.

## Install

The package is not published to a registry yet. Build it and install the tarball:

```bash
npm install
npm run build
npm pack                                             # writes icu-message-format-linter-0.1.0.tgz
npm install ./icu-message-format-linter-0.1.0.tgz    # in the other project, or globally with -g
```

Requires Node.js 20 or later (`engines: >=20`). The tests have been run on Node.js 22.23.5 and 24.22.3; Node.js 20 itself has not been tested. The installed package has no runtime dependencies.

## Usage

```bash
icu-lint locales/en.json
```

The file is a flat JSON object of key to message string. Nested objects are not read: a value that is an object (or any other non-string) is reported as `message is not a string`. There are no options or flags; the command takes exactly one file, and more than one file argument (for example a shell glob that matches several files) is refused with exit code 2 rather than silently checking only the first. Run it once per file. A leading UTF-8 byte order mark, which some editors and translation tools write, is ignored.

Demo, from the project folder (after `npm run build`):

```bash
node dist/cli.js examples/messages.json     # examples/expected-report.txt
```

Each problem prints as `key: error: message (at position)`, then a count (`N problem(s)`), or `ok` when nothing was found. The position is the index (in UTF-16 code units, as JavaScript counts string length) in the message where the problem starts, including for problems inside a `plural`, `selectordinal`, or `select` branch (for `{n, plural, one {{total, currencyish}} other {x}}` the report says `at 17`, where `{total` starts). A selector problem is reported at the selector; a missing `other` branch is reported at the argument's opening `{`.

## What is checked

| Problem | Example |
| --- | --- |
| Unclosed brace | `Hello {name` |
| Unmatched closing brace | `Done}` |
| Unknown argument type | `{x, currencyish}` |
| Invalid argument name | `{ bad name }` |
| Plural, selectordinal, or select with no `other` | `{n, plural, one {x}}` |
| A branch selector with no message | `{n, plural, one other {x}}` |
| A branch message with no selector | `{n, plural, {x} other {y}}` |
| An exact-value selector that is not a number (or any `=` selector in `select`) | `{n, plural, =abc {x} other {y}}` |
| A plural or selectordinal `offset:` that is not a number | `{n, plural, offset:x other {#}}` |
| Nested arguments inside branches | checked the same way as top-level arguments |
| Quoted text that is never closed | `Hello '{name} and {other}` |

Argument types accepted: number, date, time, plural, selectordinal, select, and simple `{name}`. In `plural` and `selectordinal`, an `offset:N` before the first selector and exact-value selectors such as `=0` are accepted.

Apostrophes follow ICU's default quoting rules: `''` is one literal apostrophe; an apostrophe directly before `{` or `}` starts quoted literal text that ends at the next single apostrophe (so `'{name}'` is the literal text `{name}`, not an argument); any other apostrophe, as in `It's`, is plain text. Quoted text that is never closed makes the rest of the message literal, which is almost always a mistake, so it is reported.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | No problems. |
| 1 | At least one problem. |
| 2 | No file or more than one file was given, the file cannot be read, or it is not a JSON object of messages. |

## Limits

- Apostrophe quoting is checked against ICU's documented rules by the tests, not against a reference ICU parser. A quoted `'#'` in a plural branch is accepted because `#` is not checked at all.
- The check is structural. It does not compare placeholders with the base language, or check that a translation uses the same arguments.
- The grammar is a subset of the MessageFormat specification, and it has not been compared with a reference ICU or formatjs parser. Some valid but unusual messages may be reported, and some invalid ones accepted: plural keywords such as `one` or `few` and `select` keywords are not checked against ICU's identifier rules, and duplicate selectors are not reported.
- Plural forms are not checked per locale: a message with `one` and `other` passes even for a language that also needs `few` and `many`.
- Rich-text tags (`<b>...</b>`) are not checked.
- Only one flat JSON file is read per run; there is no glob, directory, or multi-locale mode, and no JSON or Markdown report format.

## Non-goals

- Formatting messages or running them. Use an ICU library for that.
- Judging translation quality.

## Development

```bash
npm install
npm test
npm run lint
npm run build
```

See [validation.md](validation.md) for the executed evidence, [issues.md](issues.md) for known defects, and [backlog.md](backlog.md) for planned work.
