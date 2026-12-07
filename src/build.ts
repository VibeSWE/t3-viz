// spec -> normalized model -> HTML file on disk, plus the html_render height.

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { page } from "./page.ts";
import { renderBlock } from "./render.ts";
import { normalize, type Model } from "./spec.ts";

/** html_render adds an 8px gutter on each side; frame height must include it. */
const GUTTER = 16;
/** html_render desktop frame is 728px wide; content is 712px inside the gutter. */
const CONTENT_W = 712;

export interface BuildOk {
  ok: true;
  kind: Model["kind"];
  title: string;
  path: string;
  height: number;
  warnings: string[];
  html: string;
}
export interface BuildErr {
  ok: false;
  errors: string[];
}

/** Kept in sync with package.json by scripts/build-dist.ts. */
export const VERSION = "0.2.0";

export function outDir(): string {
  return process.env.T3_VIZ_OUT_DIR || join(tmpdir(), "t3-viz");
}

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "viz"
  );
}

export function build(input: unknown, opts: { dir?: string; write?: boolean; baseDir?: string } = {}): BuildOk | BuildErr {
  const norm = normalize(input, { baseDir: opts.baseDir });
  if (!norm.ok) return norm;
  const { model, warnings } = norm;
  const uid = createHash("sha1").update(JSON.stringify(model)).digest("hex").slice(0, 8);
  const ctx = { uid, seq: 0, warnings: [] as string[] };
  const r = renderBlock(model, ctx, CONTENT_W);
  warnings.push(...ctx.warnings);
  const html = page(model.title, r.body);
  const height = Math.min(2000, Math.max(80, Math.ceil(r.height + GUTTER)));
  const dir = opts.dir ?? outDir();
  const path = join(dir, `${slug(model.title)}-${uid}.html`);
  if (opts.write !== false) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path, html);
  }
  return { ok: true, kind: model.kind, title: model.title, path, height, warnings, html };
}
