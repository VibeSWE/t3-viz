// Model -> HTML dispatcher, plus the composite kinds (text, tabs, report).
// Every renderer gets the available content width so heights stay exact.

import { renderBar, renderHbar, renderLine, renderStats, renderTable, type Rendered } from "./charts.ts";
import { renderColumns, renderHeatmap, renderHistogram, renderScatter } from "./charts2.ts";
import { renderFlow } from "./flow.ts";
import { renderImage } from "./image.ts";
import { esc, textWidth } from "./format.ts";
import type { Model, ReportModel, TabsModel, TextModel } from "./spec.ts";

export interface RCtx {
  uid: string;
  seq: number;
  /** Layout decisions the renderer made on the model's behalf. */
  warnings: string[];
}
const nextId = (ctx: RCtx) => `${ctx.uid}${ctx.seq++}`;

const BLOCK_TITLE_H = 28; // 18px line + 10px margin
const CARD_PAD = 16;
const CARD_BORDER = 1;
const GRID_GAP_X = 16;
const GRID_GAP_Y = 20;
const TAB_BAR_H = 30 + 12;

export function noteHeight(note: string, w: number): number {
  if (!note) return 0;
  const lines = Math.max(1, Math.ceil(textWidth(note, 12) / Math.max(120, w)));
  return 10 + lines * 16;
}

function renderModel(m: Model, ctx: RCtx, w: number): Rendered {
  switch (m.kind) {
    case "hbar":
      return renderHbar(m);
    case "bar":
      return m.series.length > 1 || m.stack !== "none" || m.marks.length ? renderColumns(m, w) : renderBar(m);
    case "image":
      return renderImage(m, w);
    case "histogram":
      return renderHistogram(m, w);
    case "scatter":
      return renderScatter(m, w);
    case "heatmap":
      return renderHeatmap(m, w);
    case "line":
      return renderLine(m, w);
    case "stat-row":
      return renderStats(m, w);
    case "table":
      return renderTable(m);
    case "flow":
      return renderFlow(m, nextId(ctx), w, (msg) => ctx.warnings.push(m.title ? `${m.title}: ${msg}` : msg));
    case "text":
      return renderText(m, w);
    case "tabs":
      return renderTabs(m, ctx, w);
    case "report":
      return renderReport(m, ctx, w);
  }
}

/** A model plus its note. */
export function renderBlock(m: Model, ctx: RCtx, w: number): Rendered {
  const r = renderModel(m, ctx, w);
  if (!m.note) return r;
  return { body: r.body + `<div class="tv-note">${esc(m.note)}</div>`, height: r.height + noteHeight(m.note, w) };
}

// ---------- text ----------

function inline(s: string): string {
  return esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

function renderText(m: TextModel, w: number): Rendered {
  const LH = 22;
  const lines = (s: string, width: number) =>
    Math.max(1, Math.ceil((textWidth(s.replace(/\*\*|`/g, ""), 14) * 1.04) / Math.max(120, width)));
  let h = 0;
  const parts = m.paras.map((p, i) => {
    const gap = i === m.paras.length - 1 ? 0 : 8;
    if (p.type === "h") {
      h += 20 + gap;
      return `<h4>${inline(p.lines[0])}</h4>`;
    }
    if (p.type === "ul") {
      h += p.lines.reduce((s, l) => s + lines(l, w - 20) * LH, 0) + gap;
      return `<ul>${p.lines.map((l) => `<li>${inline(l)}</li>`).join("")}</ul>`;
    }
    const joined = p.lines.join(" ");
    h += lines(joined, w) * LH + gap;
    return `<p>${inline(joined)}</p>`;
  });
  return { body: `<div class="tv-text">${parts.join("")}</div>`, height: h };
}

// ---------- tabs (CSS-only radio tabs; panels stack in one grid cell so height never jumps) ----------

function renderTabs(m: TabsModel, ctx: RCtx, w: number): Rendered {
  const name = `tv-tab-${nextId(ctx)}`;
  const radios = m.tabs
    .map((t, i) => `<input type="radio" class="tv-tr" name="${name}" id="${name}-${i}"${i === 0 ? " checked" : ""} aria-label="${esc(t.label)}">`)
    .join("");
  const labels = m.tabs.map((t, i) => `<label for="${name}-${i}">${esc(t.label)}</label>`).join("");
  let maxH = 0;
  const panels = m.tabs
    .map((t) => {
      const r = renderBlock(t.model, ctx, w);
      maxH = Math.max(maxH, r.height);
      return `<div class="tv-tp">${r.body}</div>`;
    })
    .join("");
  return {
    body: `<div class="tv-tabs">${radios}<div class="tv-tl" role="tablist">${labels}</div><div class="tv-tps">${panels}</div></div>`,
    height: TAB_BAR_H + maxH,
  };
}

// ---------- report (6-column grid, sequential packing like CSS grid auto-placement) ----------

const CARDLESS = new Set(["stat-row", "text"]);

function renderReport(m: ReportModel, ctx: RCtx, w: number): Rendered {
  const unit = (w - 5 * GRID_GAP_X) / 6;
  const spanW = (s: number) => s * unit + (s - 1) * GRID_GAP_X;
  const cells: { html: string; h: number; span: number }[] = m.blocks.map(({ model, span }) => {
    const carded = !CARDLESS.has(model.kind);
    const inset = carded ? 2 * (CARD_PAD + CARD_BORDER) : 0;
    const inner = spanW(span) - inset;
    const r = renderBlock(model, ctx, inner);
    const title = model.title ? `<h3 class="tv-bt">${esc(model.title)}</h3>` : "";
    const h = r.height + (model.title ? BLOCK_TITLE_H : 0) + inset;
    return {
      html: `<section class="tv-blk tv-sp${span}${carded ? " tv-card" : ""}">${title}${r.body}</section>`,
      h,
      span,
    };
  });
  let total = 0;
  let rowH = 0;
  let used = 0;
  let rows = 0;
  for (const c of cells) {
    if (used + c.span > 6) {
      total += rowH;
      rows++;
      used = 0;
      rowH = 0;
    }
    used += c.span;
    rowH = Math.max(rowH, c.h);
  }
  total += rowH;
  rows++;
  return {
    body: `<div class="tv-report">${cells.map((c) => c.html).join("")}</div>`,
    height: Math.ceil(total + (rows - 1) * GRID_GAP_Y),
  };
}
