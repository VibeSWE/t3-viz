#!/usr/bin/env node
// t3-viz CLI: `t3-viz spec.json` (or `-` / stdin). Prints the same guidance
// the MCP tool returns; exits 1 on invalid specs. Useful for agents without
// MCP access and for quick local checks. `t3-viz --check` verifies an install.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build, outDir, VERSION } from "./build.ts";
import { errText, okText } from "./tool.ts";

const args = process.argv.slice(2);
if (args[0] === "mcp") {
  // `npx -y t3-viz mcp` runs the MCP stdio server
  await import("./server.ts");
} else {
  main();
}

function main(): void {
  if (args.includes("--version") || args.includes("-v")) {
    console.log(VERSION);
    process.exit(0);
  }
  if (args.includes("--help") || args.includes("-h")) {
    console.log(`t3-viz ${VERSION}
    t3-viz spec.json      build a spec (or "-" for stdin); prints the html_render call
    t3-viz spec.json --json   machine-readable result
    t3-viz --check        verify the install and print the MCP server command
    t3-viz mcp            run the MCP stdio server (tool: viz_build)
  Output folder: ${outDir()} (set T3_VIZ_OUT_DIR to change it)`);
    process.exit(0);
  }
  if (args.includes("--check")) {
    const here = dirname(fileURLToPath(import.meta.url));
    const cli = join(here, `cli${import.meta.url.endsWith(".ts") ? ".ts" : ".js"}`);
    const r = build({ kind: "bar", title: "t3-viz check", rows: [["ok", 1]] }, { write: false });
    console.log(r.ok ? `t3-viz ${VERSION} OK (node ${process.versions.node}). Sample bar built, height ${r.height}.` : "t3-viz check FAILED to build a sample chart.");
    console.log(`MCP server: node ${cli} mcp   (or: npx -y t3-viz mcp)`);
    console.log(`  Claude Code: claude mcp add t3-viz -- npx -y t3-viz mcp`);
    console.log(`Output folder: ${outDir()}`);
    process.exit(r.ok ? 0 : 1);
  }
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
}
