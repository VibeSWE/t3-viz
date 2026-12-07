// Axis-frame charts: grouped/stacked columns, histogram, scatter, heatmap.
// Bars and points are absolutely positioned HTML (so CSS tooltips work);
// gridlines are a stretched SVG. Theme variables only.

import {
  type LegendItem,
  type Scale,
  fixedScale,
  frame,
  legend,
  LEGEND_H,
  linScale,
  pickTicks,
  plotWidth,
  seriesClass,
  colorClass,
  tipPos,
  xLabel,
  xMarkHtml,
  yAxis,
  yGrid,
} from "./axes.ts";
import type { Rendered } from "./charts.ts";
import { esc, fmt, fmtNum, r2, textWidth, tickLabel, trunc } from "./format.ts";
import type { ChartModel, HeatModel, HistModel, ScatterModel } from "./spec.ts";

const PREFIX = new Set(["$", "€", "£"]);
const pctTip = (v: number) => `${Math.round(v * 10) / 10}%`;

// ---------- columns: grouped, stacked, percent, or single with marks ----------

export function renderColumns(m: ChartModel, w = 712): Rendered {
  const PH = 200;
  const n = m.labels.length;
  const S = m.series.length;
  const stacked = m.stack !== "none";
  const cls = (k: number) => seriesClass(k, S, m.other);
  const totals = m.labels.map((_, i) => m.series.reduce<number>((a, s) => a + (s.values[i] ?? 0), 0));
  const markVals = m.marks.map((mk) => mk.value ?? 0);
  const scale: Scale =
    m.stack === "percent"
      ? fixedScale([0, 25, 50, 75, 100])
      : linScale(stacked ? [...totals, ...markVals] : [...m.series.flatMap((s) => s.values.filter((v): v is number => v !== null)), ...markVals], "always");
  const y = yAxis(scale, PH, m.stack === "percent" ? "%" : "");
  const pw = plotWidth(w, y.ch);
  const bandPx = pw / n;
  const Y = (v: number) => (1 - scale.f(v)) * PH; // px from top
  const zero = Y(Math.max(scale.lo, Math.min(0, scale.hi)));
  const hlIdx = m.highlight !== null ? m.labels.indexOf(m.highlight) : -1;

  const parts: string[] = [yGrid(scale)];
  const valueLabels: string[] = [];
  const showTotals = m.stack !== "percent" && (stacked || S === 1);
  let groupedLabels = false;
  let padTop = 6;
  m.labels.forEach((label, i) => {
    const center = (i + 0.5) / n;
    const dim = hlIdx >= 0 && hlIdx !== i;
    if (stacked || S === 1) {
      const barPx = Math.min(0.68 * bandPx, 64);
      const left = center - barPx / pw / 2;
      let acc = 0;
      const segs = m.series.map((s, k) => ({ k, v: s.values[i] ?? 0 })).filter((sg) => sg.v > 0 || S === 1);
      segs.forEach((sg, j) => {
        const v0 = acc;
        acc += sg.v;
        const top = Y(Math.max(v0, acc));
        const bot = Y(Math.min(v0, acc));
        const gap = j > 0 && bot - top > 2 ? 1 : 0;
        const h = Math.max(sg.v === 0 ? 0 : 1, bot - top - gap);
        const isTop = j === segs.length - 1;
        const raw = m.raw?.[sg.k].values[i];
        const tip =
          S === 1
            ? `${label}: ${fmt(sg.v, m.unit)}`
            : `${label} · ${m.series[sg.k].name}: ${m.raw ? `${fmt(raw ?? null, m.rawUnit)} (${pctTip(sg.v)})` : `${fmt(sg.v, m.unit)} of ${fmt(totals[i], m.unit)}`}`;
        const c = dim && !stacked ? "tv-dim" : `${cls(sg.k)}${dim ? " tv-fade" : ""}`;
        parts.push(
          `<div class="tv-col ${c}${isTop ? " tv-top" : ""}${tipPos(center, top)}" style="left:${r2(left * 100)}%;width:${r2((barPx / pw) * 100)}%;top:${r2(top)}px;height:${r2(h)}px" data-tip="${esc(tip)}"></div>`,
        );
      });
      if (showTotals) {
        const text = fmt(totals[i], m.unit);
        if (textWidth(text, 12) + 4 <= bandPx && n <= 24) {
          const top = Y(Math.max(0, totals[i])) - 17;
          if (top < 0) padTop = Math.max(padTop, Math.ceil(-top) + 4);
          valueLabels.push(
            `<span class="tv-cv${dim ? " tv-off" : ""}${hlIdx === i ? " tv-on" : ""}" style="left:${r2(center * 100)}%;top:${r2(top)}px">${esc(text)}</span>`,
          );
        }
      }
    } else {
      const gapPx = 2;
      const barPx = Math.min((0.8 * bandPx - gapPx * (S - 1)) / S, 40);
      const groupPx = barPx * S + gapPx * (S - 1);
      m.series.forEach((s, k) => {
        const v = s.values[i];
        if (v === null) return;
        const leftPx = center * pw - groupPx / 2 + k * (barPx + gapPx);
        const top = Math.min(Y(v), zero);
        const h = Math.max(v === 0 ? 0 : 1, Math.abs(Y(v) - zero));
        const tip = `${label} · ${s.name}: ${fmt(v, m.unit)}`;
        parts.push(
          `<div class="tv-col ${dim ? "tv-dim" : cls(k)}${v >= 0 ? " tv-top" : " tv-neg"}${tipPos(center, top)}" style="left:${r2((leftPx / pw) * 100)}%;width:${r2((barPx / pw) * 100)}%;top:${r2(top)}px;height:${r2(h)}px" data-tip="${esc(tip)}"></div>`,
        );
        // unit moves to the axis title so per-bar labels stay short
        const text = fmt(v, PREFIX.has(m.unit) ? m.unit : "");
        if (textWidth(text, 11) <= barPx + gapPx + 4 && n * S <= 24) {
          groupedLabels = true;
          const t = v >= 0 ? Y(v) - 16 : Y(v) + 2;
          if (t < 0) padTop = Math.max(padTop, Math.ceil(-t) + 4);
          valueLabels.push(`<span class="tv-cv tv-cvs" style="left:${r2(((leftPx + barPx / 2) / pw) * 100)}%;top:${r2(t)}px">${esc(text)}</span>`);
        }
      });
    }
  });
  parts.push(valueLabels.join(""));
  const ymarks = m.marks.filter((mk) => mk.value !== null) as { label: string; value: number }[];
  // lines only; their labels go in the legend so they never collide with bar totals
  parts.push(ymarks.map((mk) => `<div class="tv-mky" style="top:${r2(Y(mk.value))}px"></div>`).join(""));

  const maxLab = Math.min(14, Math.max(...m.labels.map((l) => l.length)));
  const idx = pickTicks(n, bandPx, textWidth("x".repeat(maxLab), 11));
  const x = idx.map((i) => xLabel((i + 0.5) / n, trunc(m.labels[i], 14), m.labels[i], "center")).join("");
  const unitTitle = groupedLabels && m.unit && !PREFIX.has(m.unit) ? m.unit : "";
  const f = frame({
    PH,
    y,
    plot: parts.join(""),
    x,
    padTop,
    head: unitTitle ? `<span class="tv-yt">${esc(unitTitle)}</span>` : "",
    headH: unitTitle ? 16 : 0,
  });
  const items: LegendItem[] = S > 1 ? m.series.map((s, k) => ({ name: s.name, cls: cls(k) })) : [];
  for (const mk of ymarks) items.push({ name: [mk.label, fmt(mk.value, m.unit)].filter(Boolean).join(" "), cls: "", mark: true });
  return { body: (items.length ? legend(items) : "") + f.html, height: (items.length ? LEGEND_H : 0) + f.height };
}

// ---------- histogram ----------

export function renderHistogram(m: HistModel, w = 712): Rendered {
  const PH = 200;
  const nb = m.bins.length;
  const scale = linScale(
    m.bins.map((b) => b.count),
    "always",
  );
  const y = yAxis(scale, PH);
  const pw = plotWidth(w, y.ch);
  const slot = pw / nb;
  const Y = (v: number) => (1 - scale.f(v)) * PH;
  const parts: string[] = [yGrid(scale)];
  m.bins.forEach((b, j) => {
    const top = Y(b.count);
    const share = m.n ? (b.count / m.n) * 100 : 0;
    const what = m.numeric ? `${b.label} ${m.unit}`.trim() : b.label;
    const tip = `${what}: ${fmtNum(b.count)}${m.n ? ` (${share < 1 && share > 0 ? share.toFixed(1) : Math.round(share)}%)` : ""}`;
    const x0 = j / nb;
    parts.push(
      `<div class="tv-col tv-c1 tv-hb${b.over ? " tv-over" : ""}${tipPos(x0 + 0.5 / nb, top)}" style="left:${r2(x0 * 100)}%;width:${r2((1 / nb) * 100)}%;top:${r2(top)}px;height:${r2(Math.max(b.count ? 1 : 0, PH - top))}px" data-tip="${esc(tip)}"></div>`,
    );
  });
  // x axis
  let x: string;
  if (m.numeric) {
    const regular = m.bins.filter((b) => !b.over);
    const edges = [...regular.map((b) => b.lo as number), regular[regular.length - 1].hi as number];
    const texts = edges.map((e) => tickLabel(e, m.step));
    const lw = Math.max(...texts.map((t) => textWidth(t, 11)));
    const idx = pickTicks(edges.length, slot, lw);
    x = idx.map((j) => xLabel(j / nb, texts[j], texts[j])).join("");
  } else {
    const lw = Math.min(14, Math.max(...m.bins.map((b) => b.label.length)));
    const idx = pickTicks(nb, slot, textWidth("x".repeat(lw), 11));
    x = idx.map((j) => xLabel((j + 0.5) / nb, trunc(m.bins[j].label, 14), m.bins[j].label, "center")).join("");
  }
  // marks: value -> x fraction
  let head = "";
  let headH = 0;
  if (m.marks.length && m.numeric) {
    const regular = m.bins.filter((b) => !b.over);
    const lo = regular[0].lo as number;
    const hi = regular[regular.length - 1].hi as number;
    const frac = (v: number) => (v > hi ? (nb - 0.5) / nb : ((v - lo) / (hi - lo)) * (regular.length / nb));
    const xm = xMarkHtml(
      m.marks.map((mk) => ({ label: [mk.label, fmt(mk.value, m.unit)].filter(Boolean).join(" "), at: Math.max(0, Math.min(1, frac(mk.value))), to: null })),
      Math.min(pw, 330), // lay labels out for phone width so they never collide
    );
    parts.push(xm.plot);
    head = xm.head;
    headH = xm.headH;
  }
  const xTitle = [m.xName, m.unit && !m.xName.includes(m.unit) ? `(${m.unit})` : ""].filter(Boolean).join(" ");
  const over = m.bins.find((b) => b.over);
  const tail = over ? ` · last bar: ${fmtNum(over.count)} above ${fmt(over.lo, m.unit)}` : "";
  const f = frame({ PH, y, plot: parts.join(""), x, head, headH, xTitle: m.numeric ? `${xTitle || "value"} · ${fmtNum(m.n)} values${tail}` : xTitle || undefined });
  return { body: f.html, height: f.height };
}

// ---------- scatter ----------

export function renderScatter(m: ScatterModel, w = 712): Rendered {
  const PH = 240;
  const ys = linScale(
    m.points.map((p) => p.y),
    "auto",
  );
  const y = yAxis(ys, PH);
  const pw = plotWidth(w, y.ch);
  const xs = linScale(
    m.points.map((p) => p.x),
    "auto",
    Math.max(3, Math.min(8, Math.floor(pw / 90))),
  );
  const many = m.points.length > 150;
  const parts: string[] = [yGrid(ys)];
  // vertical gridlines
  parts.push(
    `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">` +
      xs.ticks.map((t) => `<line class="tv-grid" x1="${r2(xs.f(t) * 1000)}" x2="${r2(xs.f(t) * 1000)}" y1="0" y2="1000"/>`).join("") +
      `</svg>`,
  );
  const multi = m.groups.length > 1;
  const showAll = m.points.length <= 15 && m.points.some((p) => p.label);
  // too many to label: label the 3 points farthest from the x→y trend (what "which ones look off" asks)
  const callouts = new Set<number>();
  if (!showAll && m.points.length <= 400 && m.points.some((p) => p.label)) {
    const n = m.points.length;
    const mx = m.points.reduce((a, p) => a + p.x, 0) / n;
    const my = m.points.reduce((a, p) => a + p.y, 0) / n;
    const sxx = m.points.reduce((a, p) => a + (p.x - mx) ** 2, 0);
    const b = sxx ? m.points.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx : 0;
    const res = m.points.map((p) => p.y - (my + b * (p.x - mx)));
    const sd = Math.sqrt(res.reduce((a, r) => a + r * r, 0) / n) || 1;
    res
      .map((r, i) => ({ i, z: Math.abs(r) / sd }))
      .filter((o) => o.z > 1.5)
      .sort((a, b) => b.z - a.z)
      .slice(0, 3)
      .forEach((o) => callouts.add(o.i));
  }
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const labels: string[] = [];
  const order = m.points.map((p, i) => ({ p, i })).sort((a, b) => Number(b.p.label === m.highlight) - Number(a.p.label === m.highlight));
  for (const { p, i } of order) {
    const fx = xs.f(p.x);
    const top = (1 - ys.f(p.y)) * PH;
    const on = m.highlight !== null && p.label === m.highlight;
    const fade = m.highlight !== null && !on && !multi;
    const tip = `${p.label ? p.label + " · " : ""}${m.xName || "x"} ${fmt(p.x, m.xUnit)}, ${m.yName || "y"} ${fmt(p.y, m.yUnit)}${multi ? ` · ${m.groups[p.g]}` : ""}`;
    parts.push(
      `<i class="tv-pt ${colorClass(p.g)}${many ? " tv-ptsm" : ""}${on ? " tv-pton" : ""}${fade ? " tv-fade" : ""}${tipPos(fx, top)}" style="left:${r2(fx * 100)}%;top:${r2(top)}px" data-tip="${esc(tip)}"></i>`,
    );
    if ((showAll || on || callouts.has(i)) && p.label) {
      const tw = textWidth(trunc(p.label, 20), 11);
      const right = fx * pw + 7 + tw < pw;
      const x0 = right ? fx * pw + 7 : fx * pw - 7 - tw;
      const box = { x0, x1: x0 + tw, y0: top - 7, y1: top + 7 };
      if (placed.some((b) => b.x0 < box.x1 && box.x0 < b.x1 && b.y0 < box.y1 && box.y0 < b.y1)) continue;
      placed.push(box);
      labels.push(
        `<span class="tv-ptl${on ? " tv-on" : ""}${right ? "" : " tv-ptl-l"}" style="left:${r2(fx * 100)}%;top:${r2(top)}px">${esc(trunc(p.label, 20))}</span>`,
      );
    }
  }
  parts.push(labels.join(""));
  const texts = xs.ticks.map((t) => tickLabel(t, xs.step));
  const x = xs.ticks.map((t, i) => xLabel(xs.f(t), texts[i])).join("");
  const yTitle = [m.yName, m.yUnit ? `(${m.yUnit})` : ""].filter(Boolean).join(" ");
  const xTitle = [m.xName, m.xUnit ? `(${m.xUnit})` : ""].filter(Boolean).join(" ");
  const f = frame({
    PH,
    y,
    plot: parts.join(""),
    x,
    head: yTitle ? `<span class="tv-yt">↑ ${esc(yTitle)}</span>` : "",
    headH: yTitle ? 18 : 0,
    xTitle: xTitle ? `${xTitle} →` : undefined,
  });
  const lg = multi ? legend(m.groups.map((g, k) => ({ name: g, cls: colorClass(k) }))) : "";
  return { body: lg + f.html, height: (multi ? LEGEND_H : 0) + f.height };
}

// ---------- heatmap ----------

export function renderHeatmap(m: HeatModel, w = 712): Rendered {
  const R = m.rows.length;
  const C = m.cols.length;
  const flat = m.values.flat().filter((v): v is number => v !== null);
  const min = Math.min(...flat);
  const max = Math.max(...flat);
  const diverging = min < 0 && max > 0;
  const lo = diverging ? -Math.max(-min, max) : min >= 0 && min < 0.5 * max ? 0 : min;
  const hi = diverging ? Math.max(-min, max) : max;
  const t = (v: number) => (diverging ? Math.abs(v) / hi : hi === lo ? 1 : (v - lo) / (hi - lo));
  const labelW = Math.min(0.3 * w, Math.max(...m.rows.map((r) => textWidth(trunc(r, 24), 12))) + 10);
  const colW = (w - labelW - 2 * C) / C;
  const cellH = R <= 12 ? 26 : R <= 24 ? 20 : 14;
  const vals = flat.map((v) => fmt(v, ""));
  const showVals = cellH >= 20 && colW >= Math.max(...vals.map((s) => textWidth(s, 11))) + 6;
  const colLabW = Math.max(...m.cols.map((c) => textWidth(trunc(c, 10), 11)));
  const every = Math.max(1, Math.ceil((colLabW + 6) / (colW + 2)));
  // narrow screens: keep cells legible and scroll sideways (like tables) instead of overlapping
  const minCol = Math.max(showVals ? Math.max(...vals.map((s) => textWidth(s, 11))) + 6 : 10, (colLabW + 6) / every - 2);
  const minW = Math.ceil(labelW + C * (minCol + 2));
  const out: string[] = [
    `<div class="tv-tw"><div class="tv-hm" style="grid-template-columns:${r2(labelW)}px repeat(${C},minmax(0,1fr));--ch:${cellH}px;min-width:${minW}px">`,
  ];
  out.push(`<div class="tv-hmc">${esc(trunc(m.rowName, 14))}</div>`);
  m.cols.forEach((c, j) => out.push(`<div class="tv-hmh" title="${esc(c)}">${j % every === 0 ? esc(trunc(c, 10)) : ""}</div>`));
  m.rows.forEach((r, i) => {
    out.push(`<div class="tv-hml" title="${esc(r)}">${esc(trunc(r, 24))}</div>`);
    m.values[i].forEach((v, j) => {
      const xf = (j + 0.5) / C;
      const pos = `${i === 0 ? " tv-tipdown" : ""}${xf < 0.15 ? " tv-tipr" : xf > 0.85 ? " tv-tipl" : ""}`;
      const tip = `${r} · ${m.cols[j]}: ${fmt(v, m.unit)}`;
      if (v === null) {
        out.push(`<i class="tv-hc tv-hnull${pos}" data-tip="${esc(tip)}"></i>`);
        return;
      }
      const k = t(v);
      const pct = Math.round(8 + Math.round(k * 8) * (84 / 8));
      out.push(
        `<i class="tv-hc${diverging && v < 0 ? " tv-hneg" : ""}${pct > 55 ? " tv-hhi" : ""}${pos}" style="--t:${pct}%" data-tip="${esc(tip)}">${showVals ? esc(fmt(v, "")) : ""}</i>`,
      );
    });
  });
  out.push(`</div></div>`);
  const loText = fmt(diverging ? -hi : lo, m.unit);
  const hiText = fmt(hi, m.unit);
  out.push(
    `<div class="tv-hk"><span>${esc(loText)}</span><i class="${diverging ? "tv-hkd" : "tv-hks"}"></i><span>${esc(hiText)}</span></div>`,
  );
  const height = 18 + 2 + R * (cellH + 2) + 10 + 16;
  return { body: out.join(""), height };
}
