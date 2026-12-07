// Shared chart scaffolding: color classes, legends, linear scales, y/x axes,
// reference marks and the axis frame every cartesian chart sits in.
// All geometry is in % (x) and px (y, fixed plot heights) so charts stay
// fluid horizontally and their heights stay exact for html_render.

import { esc, fmt, niceTicks, r2, textWidth, tickLabel, trunc } from "./format.ts";

export const colorClass = (k: number) => `tv-c${(k % 6) + 1}`;
/** Series color; a trailing "Other" bucket gets the muted color. */
export const seriesClass = (k: number, n: number, other = false) => (other && k === n - 1 ? "tv-cx" : colorClass(k));

export interface LegendItem {
  name: string;
  cls: string;
  fade?: boolean;
  mark?: boolean;
}
export const LEGEND_H = 16 + 10;

export function legend(items: LegendItem[]): string {
  return (
    `<div class="tv-legend">` +
    items
      .map((it) =>
        it.mark
          ? `<span class="tv-lmk"><i class="tv-swm"></i>${esc(trunc(it.name, 36))}</span>`
          : `<span class="${it.cls}${it.fade ? " tv-fade" : ""}"><i class="tv-sw"></i>${esc(trunc(it.name, 28))}</span>`,
      )
      .join("") +
    `</div>`
  );
}

// ---------- scales ----------

export interface Scale {
  lo: number;
  hi: number;
  ticks: number[];
  step: number;
  /** 0 at lo, 1 at hi. */
  f: (v: number) => number;
}

/** Nice linear scale. zero: "always" pins the baseline (bars); "auto" only when close (lines, scatter). */
export function linScale(vals: number[], zero: "always" | "auto", target = 4): Scale {
  const v = vals.filter((x) => Number.isFinite(x));
  let lo = v.length ? Math.min(...v) : 0;
  let hi = v.length ? Math.max(...v) : 1;
  if (zero === "always") {
    lo = Math.min(0, lo);
    hi = Math.max(0, hi);
  } else {
    if (lo >= 0 && lo < 0.4 * hi) lo = 0;
    if (hi <= 0 && hi > 0.4 * lo) hi = 0;
  }
  const ticks = niceTicks(lo, hi, target);
  lo = ticks[0];
  hi = ticks[ticks.length - 1];
  if (hi === lo) hi = lo + 1;
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
  return { lo, hi, ticks, step, f: (x: number) => (x - lo) / (hi - lo) };
}

export function fixedScale(ticks: number[]): Scale {
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  return { lo, hi, ticks, step: ticks[1] - ticks[0], f: (x: number) => (x - lo) / (hi - lo) };
}

/** Y axis labels (HTML) + their width in ch. */
export function yAxis(s: Scale, PH: number, unit = ""): { html: string; ch: number } {
  const texts = s.ticks.map((t) => (unit === "%" ? tickLabel(t, s.step) + "%" : tickLabel(t, s.step)));
  const ch = Math.max(...texts.map((t) => t.length)) + 0.5;
  const html = s.ticks.map((t, i) => `<span style="top:${r2((1 - s.f(t)) * PH)}px">${esc(texts[i])}</span>`).join("");
  return { html, ch };
}

/** Horizontal gridlines in a stretched SVG. */
export function yGrid(s: Scale): string {
  return (
    `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">` +
    s.ticks
      .map((t) => {
        const y = r2((1 - s.f(t)) * 1000);
        return `<line class="tv-grid${t === 0 && s.lo < 0 ? " tv-grid0" : ""}" x1="0" x2="1000" y1="${y}" y2="${y}"/>`;
      })
      .join("") +
    `</svg>`
  );
}

/** Pick label indices that fit: about one label per `minPx` of plot width. Always keeps the last. */
export function pickTicks(n: number, slotPx: number, labelPx: number): number[] {
  const every = Math.max(1, Math.ceil((labelPx + 8) / Math.max(1, slotPx)));
  const idx: number[] = [];
  for (let i = 0; i < n; i += every) idx.push(i);
  if (idx[idx.length - 1] !== n - 1) {
    if (n - 1 - idx[idx.length - 1] < every / 2 && idx.length > 1) idx.pop();
    idx.push(n - 1);
  }
  return idx;
}

/** One positioned x-axis label. frac in [0,1]; edges are anchored inward so they never clip. */
export function xLabel(frac: number, text: string, title = text, anchor: "auto" | "center" = "auto"): string {
  const tf =
    anchor === "center"
      ? "translateX(-50%)"
      : frac <= 0.02
        ? "translateX(0)"
        : frac >= 0.98
          ? "translateX(-100%)"
          : "translateX(-50%)";
  return `<span style="left:${r2(frac * 100)}%;transform:${tf}" title="${esc(title)}">${esc(text)}</span>`;
}

/** Tooltip placement classes from a point's position in the plot. */
export function tipPos(xFrac: number, topPx: number): string {
  return `${topPx < 30 ? " tv-tipdown" : ""}${xFrac < 0.12 ? " tv-tipr" : xFrac > 0.88 ? " tv-tipl" : ""}`;
}

// ---------- reference marks ----------

export interface YMark {
  label: string;
  value: number;
}
export interface XMark {
  label: string;
  /** 0..1 position across the plot. */
  at: number;
  /** End of a shaded band, 0..1; null for a line. */
  to: number | null;
}

export function yMarkHtml(marks: YMark[], s: Scale, PH: number, unit: string): string {
  return marks
    .map((mk) => {
      const top = r2((1 - s.f(mk.value)) * PH);
      const text = [mk.label, fmt(mk.value, unit)].filter(Boolean).join(" ");
      return `<div class="tv-mky" style="top:${top}px"><span>${esc(text)}</span></div>`;
    })
    .join("");
}

/** X marks: dashed lines / shaded bands in the plot plus a label strip above it. */
export function xMarkHtml(marks: XMark[], plotPx: number): { plot: string; head: string; headH: number } {
  if (!marks.length) return { plot: "", head: "", headH: 0 };
  const sorted = marks.map((m, i) => ({ ...m, i })).sort((a, b) => a.at - b.at);
  const rows: number[] = [];
  const ends: number[] = []; // right edge in px per row
  for (const mk of sorted) {
    const w = textWidth(mk.label, 11) + 10;
    const leftPx = mk.at * plotPx - (mk.at > 0.8 ? w : 0);
    let row = 0;
    while (row < ends.length && ends[row] > leftPx - 4) row++;
    if (row > 2) row = 2;
    ends[row] = leftPx + w;
    rows[mk.i] = row;
  }
  const nRows = Math.max(...rows) + 1;
  const ROW = 16;
  const plot = marks
    .map((mk) =>
      mk.to !== null
        ? `<div class="tv-band" style="left:${r2(mk.at * 100)}%;width:${r2(Math.max(0.4, (mk.to - mk.at) * 100))}%"></div>`
        : `<div class="tv-mkx" style="left:${r2(mk.at * 100)}%"></div>`,
    )
    .join("");
  const head = marks
    .map((mk, i) => {
      const right = mk.at > 0.8;
      const pos = right ? `right:${r2((1 - (mk.to ?? mk.at)) * 100)}%` : `left:${r2(mk.at * 100)}%`;
      return `<span class="${right ? "tv-mkr" : ""}" style="${pos};top:${rows[i] * ROW}px">${esc(trunc(mk.label, 40))}</span>`;
    })
    .join("");
  return { plot, head, headH: nRows * ROW + 2 };
}

// ---------- frame ----------

export interface FrameParts {
  PH: number;
  y: { html: string; ch: number };
  plot: string;
  /** Label strip above the plot (x marks, axis title). */
  head?: string;
  headH?: number;
  /** Extra top padding inside the plot row (room for value labels). */
  padTop?: number;
  x: string;
  xTitle?: string;
}

/** Axis frame: [ y-axis | plot ] with optional head strip, x labels and x title. Returns html + height. */
export function frame(p: FrameParts): { html: string; height: number } {
  const headH = p.headH ?? 0;
  const pad = p.padTop ?? 6;
  const parts: string[] = [`<div class="tv-fr">`];
  if (headH) parts.push(`<div></div><div class="tv-mkh" style="height:${headH}px">${p.head ?? ""}</div>`);
  parts.push(
    `<div class="tv-ya" style="width:${p.y.ch}ch;height:${p.PH}px;margin-top:${pad}px">${p.y.html}</div>`,
    `<div class="tv-plot" style="height:${p.PH}px;margin-top:${pad}px">${p.plot}</div>`,
    `<div></div><div class="tv-xa">${p.x}</div>`,
  );
  if (p.xTitle) parts.push(`<div></div><div class="tv-xt">${esc(p.xTitle)}</div>`);
  parts.push(`</div>`);
  return { html: parts.join(""), height: headH + pad + p.PH + 6 + 16 + (p.xTitle ? 18 : 0) };
}

/** Approximate plot width in px given the frame content width and y-axis width in ch. */
export function plotWidth(w: number, ych: number): number {
  return Math.max(120, w - ych * 7 - 10);
}
