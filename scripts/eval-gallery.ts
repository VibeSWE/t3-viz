// Side-by-side review page for model evals.
// Usage: node scripts/eval-gallery.ts <evalRoot> <out.html> <model> [<model>...]
// Expects <evalRoot>/<model>/T*.json (final specs) and optional results.json.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "../src/build.ts";
import { CSS, RUNTIME } from "../src/page.ts";
import { esc } from "../src/format.ts";

const [root, out, ...models] = process.argv.slice(2);
const tasks: { id: string; ask: string }[] = JSON.parse(
  readFileSync(process.env.TASKS ?? new URL("../eval/tasks.json", import.meta.url), "utf8"),
);

const rows: string[] = [];
const summary: Record<string, { built: number; firstTry: number; attempts: number }> = {};
for (const m of models) summary[m] = { built: 0, firstTry: 0, attempts: 0 };

for (const t of tasks) {
  const cells = models.map((m) => {
    const dir = join(root, m);
    const specPath = join(dir, `${t.id}.json`);
    const results = existsSync(join(dir, "results.json")) ? JSON.parse(readFileSync(join(dir, "results.json"), "utf8")) : [];
    const rep = (Array.isArray(results) ? results : []).find((r: { id: string }) => r.id === t.id) ?? {};
    if (typeof rep.attempts === "number") {
      summary[m].attempts += rep.attempts;
      if (rep.attempts === 1 && rep.built) summary[m].firstTry++;
    }
    if (!existsSync(specPath)) return `<div class="ev-cell"><b>${esc(m)}</b><p class="ev-bad">no spec</p></div>`;
    let spec: unknown;
    try {
      spec = JSON.parse(readFileSync(specPath, "utf8"));
    } catch {
      return `<div class="ev-cell"><b>${esc(m)}</b><p class="ev-bad">invalid JSON</p></div>`;
    }
    const r = build(spec, { dir: join(root, "_review", m) });
    const meta = `attempts ${rep.attempts ?? "?"} · ${r.ok ? `${r.kind} · est ${r.height}px` : "NOT BUILT"}`;
    if (r.ok) summary[m].built++;
    const inner = r.ok ? r.html.slice(r.html.indexOf("<body>") + 6, r.html.indexOf("</body>")).replace(/<script>[\s\S]*?<\/script>/g, "") : `<pre>${esc(r.errors.join("\n"))}</pre>`;
    const warn = r.ok && r.warnings.length ? `<div class="ev-warn">auto-fixed: ${esc(r.warnings.join(" · "))}</div>` : "";
    return `<div class="ev-cell"><div class="ev-meta"><b>${esc(m)}</b> · ${esc(meta)}</div>${warn}${inner}</div>`;
  });
  rows.push(
    `<section class="ev-task"><div class="ev-ask"><b>${t.id}</b> ${esc(t.ask.split("\n")[0].slice(0, 180))}</div><div class="ev-row">${cells.join("")}</div></section>`,
  );
}

const evCss = `.ev-task{margin:0 0 28px}.ev-ask{font-size:12px;color:var(--muted-foreground);margin-bottom:8px}.ev-row{display:grid;grid-template-columns:repeat(${models.length},minmax(0,1fr));gap:16px}.ev-cell{min-width:0;border:1px solid var(--border);border-radius:var(--radius);padding:12px}.ev-meta{font-size:12px;margin-bottom:8px}.ev-warn{font-size:11px;color:var(--warning);margin-bottom:6px}.ev-bad{color:var(--destructive)}`;
writeFileSync(
  out,
  `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}${evCss}</style></head><body><div class="tv">${rows.join("")}</div><script>${RUNTIME}</script></body></html>`,
);
console.log(JSON.stringify(summary));
console.log(out);
