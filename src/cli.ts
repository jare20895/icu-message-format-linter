#!/usr/bin/env node
// icu-lint MESSAGES.json: lint each message in a flat JSON object. Exits 1 when any message has a problem.
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lint } from "./parse.js";

export function main(argv: string[]): number {
  const file = argv[0];
  if (argv.length !== 1 || !file) {
    process.stderr.write("usage: icu-lint MESSAGES.json (exactly one file per run)\n");
    return 2;
  }
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")); // a leading byte order mark is not JSON
  } catch (error) {
    process.stderr.write(`icu-lint: cannot read ${file}: ${(error as Error).message}\n`);
    return 2;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    process.stderr.write("icu-lint: expected a JSON object of messages\n");
    return 2;
  }
  let problems = 0;
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (typeof value !== "string") {
      process.stdout.write(`${key}: error: message is not a string\n`);
      problems += 1;
      continue;
    }
    for (const p of lint(value)) {
      process.stdout.write(`${key}: error: ${p.message} (at ${p.index})\n`);
      problems += 1;
    }
  }
  process.stdout.write(problems === 0 ? "ok\n" : `${problems} problem${problems === 1 ? "" : "s"}\n`);
  return problems === 0 ? 0 : 1;
}

const isEntry = process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) process.exitCode = main(process.argv.slice(2));
