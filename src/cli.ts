#!/usr/bin/env node
// t3-viz CLI: `node src/cli.ts spec.json` (or `-` / stdin). Prints the same
// guidance the MCP tool returns; exits 1 on invalid specs. Useful for agents
// without MCP access and for quick local checks.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { build } from "./build.ts";
import { errText, okText } from "./tool.ts";

const args = process.argv.slice(2);
const json = args.includes("--json");
const file = args.find((a) => !a.startsWith("--"));
const text = file && file !== "-" ? readFileSync(file, "utf8") : readFileSync(0, "utf8");

let input: unknown = text;
try {
  input = JSON.parse(text);
} catch {
  /* normalize() reports the JSON error */
}
// relative "file" paths in a spec resolve against the spec file's folder
const r = build(input, { baseDir: file && file !== "-" ? dirname(resolve(file)) : process.cwd() });
if (json) {
  const { ...rest } = r as Record<string, unknown>;
  delete rest.html;
  console.log(JSON.stringify(rest, null, 2));
} else console.log(r.ok ? okText(r) : errText(r, input));
process.exit(r.ok ? 0 : 1);
