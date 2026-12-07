// Build every examples/*.json into one page for visual review, and print the
// estimated height for each so it can be compared with html_preview.
// Usage: node scripts/gallery.ts [outfile]

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "../src/build.ts";
import { CSS, RUNTIME } from "../src/page.ts";

const dir = new URL("../examples/", import.meta.url).pathname;
const out = process.argv[2] ?? join(process.env.T3_VIZ_OUT_DIR ?? "/tmp/t3-viz", "gallery.html");
const parts: string[] = [];
const only = process.env.ONLY?.split(",");
for (const f of readdirSync(dir).filter((f) => f.endsWith(".json") && (!only || only.includes(f.replace(/\.json$/, "")))).sort()) {
  const r = build(JSON.parse(readFileSync(join(dir, f), "utf8")), { baseDir: dir });
  if (!r.ok) {
    console.log(`${f}: ERROR ${r.errors.join(" | ")}`);
    continue;
  }
  console.log(`${f}: ${r.kind} h=${r.height} ${r.warnings.length ? "warn: " + r.warnings.join(" | ") : ""}`);
  const inner = r.html.slice(r.html.indexOf("<body>") + 6, r.html.indexOf("</body>"));
  parts.push(
    `<section data-f="${f}" data-est="${r.height}" style="margin:0 0 28px"><div style="font:600 13px var(--font-sans);margin-bottom:10px">${r.title} <span style="font-weight:400;color:var(--muted-foreground)">· ${f} · est ${r.height}px</span></div>${inner}</section>`,
  );
}
writeFileSync(out, `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${parts.join("")}<script>${RUNTIME}</script><script>document.querySelectorAll("body>section").forEach(s=>{const t=s.querySelector(".tv");console.log(s.dataset.f, "est", s.dataset.est, "actual", t.getBoundingClientRect().height+16)})</script></body></html>`);
console.log(out);
