// Builds dist/*.js from src/*.ts with Node's built-in type stripper, so the
// published package runs on plain Node (type stripping is refused inside
// node_modules). Zero dependencies. Run by `npm run build` and `prepack`.

import { chmodSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "src");
const dist = join(root, "dist");

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const ver = /export const VERSION = "([^"]+)"/.exec(readFileSync(join(src, "build.ts"), "utf8"))?.[1];
if (ver !== pkg.version) {
  console.error(`VERSION in src/build.ts (${ver}) does not match package.json (${pkg.version}).`);
  process.exit(1);
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
for (const f of readdirSync(src).filter((f) => f.endsWith(".ts"))) {
  const code = readFileSync(join(src, f), "utf8");
  const js = stripTypeScriptTypes(code, { mode: "strip" })
    // relative imports point at the emitted .js files
    .replace(/(from\s+["']\.\/[\w./-]+)\.ts(["'])/g, "$1.js$2")
    .replace(/(import\(\s*["']\.\/[\w./-]+)\.ts(["']\s*\))/g, "$1.js$2");
  const out = join(dist, f.replace(/\.ts$/, ".js"));
  writeFileSync(out, js);
  if (js.startsWith("#!")) chmodSync(out, 0o755);
}
console.log(`built ${readdirSync(dist).length} files into dist/ (v${pkg.version})`);
