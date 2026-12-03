# Issues

- [ ] Arguments inside a plural branch are checked, but the `#` placeholder is not checked against plural use.
- [ ] The argument name rule is simplified.
- [ ] Plural and select keywords are not checked against ICU's identifier rules, and duplicate selectors are not reported.
- [ ] Nested JSON locale files are not supported: an object value is reported as `message is not a string` rather than linted.
  Reproduction: `{"nested":{"a":"b"}}` prints `nested: error: message is not a string`, exit 1.
- [ ] Plural categories are not checked per locale, so a Polish plural with only `one` and `other` passes.
