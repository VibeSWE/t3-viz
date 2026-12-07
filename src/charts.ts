// Chart renderers. Output is static HTML + inline SVG that uses only T3 theme
// variables, so it follows light/dark automatically and needs no JS.

import { fixedScale, legend, LEGEND_H, type LegendItem, linScale, seriesClass, tipPos, xMarkHtml, yAxis, yMarkHtml } from "./axes.ts";
import { esc, fmt, r2, trunc } from "./format.ts";
import type { ChartModel, StatModel, TableModel } from "./spec.ts";

export interface Rendered {
  body: string;
  /** Estimated content height in px at the 712px desktop content width. */
  height: number;
}

const nonNull = (v: number | null): v is number => v !== null;
// ---------- horizontal bars ----------

export function renderHbar(m: ChartModel): Rendered {
  const S = m.series.length;
  const stacked = m.stack !== "none";
  const multi = S > 1 && !stacked;
  const cls = (k: number) => seriesClass(k, S, m.other);
  const lane = multi ? 14 : 20;
  const totals = m.labels.map((_, i) => m.series.reduce<number>((a, s) => a + (s.values[i] ?? 0), 0));
  const marks = m.marks.filter((mk) => mk.value !== null) as { label: string; value: number }[];
  const vals = stacked ? totals : m.series.flatMap((s) => s.values).filter(nonNull);
  const lo = stacked ? 0 : Math.min(0, ...vals, ...marks.map((mk) => mk.value));
  let hi = m.stack === "percent" ? 100 : Math.max(0, ...vals, ...marks.map((mk) => mk.value));
  if (hi === lo) hi = lo + 1;
  const span = hi - lo;
  const pct = (v: number) => ((v - lo) / span) * 100;
  const dimMode = m.highlight !== null && (S === 1 || stacked) && m.labels.includes(m.highlight);

  const out: string[] = [];
  const legendItems: LegendItem[] = multi || stacked ? m.series.map((s, k) => ({ name: s.name, cls: cls(k) })) : [];
  for (const mk of marks) legendItems.push({ name: [mk.label, fmt(mk.value, m.unit)].filter(Boolean).join(" "), cls: "", mark: true });
  if (legendItems.length) out.push(legend(legendItems));
  out.push(`<div class="tv-hbar${multi ? " tv-multi" : ""}" style="--lane:${lane}px">`);
  const markHtml = marks.map((mk) => `<i class="tv-mkv" style="left:${r2(pct(mk.value))}%"></i>`).join("");
  m.labels.forEach((label, i) => {
    const on = m.highlight === label;
    const labelCls = on ? " tv-on" : dimMode ? " tv-off" : "";
    out.push(`<div class="tv-hl${labelCls}" title="${esc(label)}">${esc(trunc(label, 32))}</div>`);
    if (stacked) {
      out.push(`<div class="tv-ht">${markHtml}<div class="tv-lane">`);
      let acc = 0;
      const segs = m.series.map((s, k) => ({ k, v: s.values[i] ?? 0 })).filter((sg) => sg.v > 0);
      segs.forEach((sg, j) => {
        const a = pct(acc);
        acc += sg.v;
        const wd = pct(acc) - a;
        const last = j === segs.length - 1;
        const raw = m.raw?.[sg.k].values[i] ?? null;
        const tip = `${label} · ${m.series[sg.k].name}: ${m.raw ? `${fmt(raw, m.rawUnit)} (${Math.round(sg.v * 10) / 10}%)` : `${fmt(sg.v, m.unit)} of ${fmt(totals[i], m.unit)}`}`;
        const c = `${cls(sg.k)}${dimMode && !on ? " tv-fade" : ""}`;
        const xf = (a + wd / 2) / 100;
        out.push(
          `<div class="tv-bar tv-seg ${c}${last ? " tv-segl" : ""}${i === 0 ? " tv-tipdown" : ""}${xf < 0.12 ? " tv-tipr" : xf > 0.88 ? " tv-tipl" : ""}" style="left:${r2(a)}%;width:${last ? `max(2px,${r2(wd)}%)` : `max(1px,calc(${r2(wd)}% - 1px))`}" data-tip="${esc(tip)}"></div>`,
        );
      });
      out.push(`</div></div>`);
      const total = m.raw ? m.raw.reduce<number>((a, s) => a + (s.values[i] ?? 0), 0) : totals[i];
      const tv = fmt(total, m.raw ? m.rawUnit : m.unit);
      out.push(`<div class="tv-hv${labelCls}${m.raw ? " tv-muted" : ""}"><span${m.raw ? ` title="total"` : ""}>${esc(tv)}</span></div>`);
      return;
    }
    const tip = esc(`${label}: ${m.series.map((s) => (multi ? `${s.name} ` : "") + fmt(s.values[i], m.unit)).join(", ")}`);
    out.push(`<div class="tv-ht" title="${tip}">${markHtml}`);
    if (lo < 0) out.push(`<i class="tv-zero" style="left:${r2(pct(0))}%"></i>`);
    m.series.forEach((s, k) => {
      const v = s.values[i];
      if (v === null) {
        out.push(`<div class="tv-lane"></div>`);
        return;
      }
      const a = pct(Math.min(v, 0));
      const wd = pct(Math.max(v, 0)) - a;
      const c = dimMode && !on ? "tv-bar tv-dim" : `tv-bar ${cls(k)}`;
      out.push(`<div class="tv-lane"><div class="${c}" style="left:${r2(a)}%;width:max(${v === 0 ? 0 : 2}px,${r2(wd)}%)"></div></div>`);
    });
    out.push(`</div>`);
    out.push(`<div class="tv-hv${labelCls}">${m.series.map((s) => `<span>${esc(fmt(s.values[i], m.unit))}</span>`).join("")}</div>`);
  });
  out.push(`</div>`);

  const block = multi ? S * lane + (S - 1) * 2 : lane;
  const n = m.labels.length;
  const height = (legendItems.length ? LEGEND_H : 0) + n * block + (n - 1) * 8;
  return { body: out.join(""), height };
}

// ---------- vertical bars (single series, few short labels) ----------

export function renderBar(m: ChartModel): Rendered {
  const PH = 200;
  const BAR_MAX = PH - 22;
  const s = m.series[0];
  const max = Math.max(0, ...s.values.filter(nonNull)) || 1;
  const n = m.labels.length;
  const dimMode = m.highlight !== null && m.labels.includes(m.highlight);
  const cols = `grid-template-columns:repeat(${n},minmax(0,1fr))`;
  const out: string[] = [];
  out.push(`<div class="tv-vbar" style="height:${PH}px;${cols}">`);
  m.labels.forEach((label, i) => {
    const v = s.values[i];
    const h = v === null ? 0 : Math.max(v > 0 ? 2 : 0, Math.round((v / max) * BAR_MAX));
    const on = m.highlight === label;
    const cls = dimMode && !on ? "tv-vb tv-dim" : "tv-vb tv-c1";
    out.push(
      `<div class="tv-vcol" title="${esc(`${label}: ${fmt(v, m.unit)}`)}"><span class="tv-vval${dimMode && !on ? " tv-off" : ""}">${esc(fmt(v, m.unit))}</span><div class="${cls}" style="height:${h}px"></div></div>`,
    );
  });
  out.push(`</div><div class="tv-vx" style="${cols}">`);
  m.labels.forEach((label) => out.push(`<span title="${esc(label)}"${m.highlight === label ? ` class="tv-on"` : ""}>${esc(label)}</span>`));
  out.push(`</div>`);
  return { body: out.join(""), height: PH + 6 + 16 };
}

// ---------- line ----------

export function renderLine(m: ChartModel, w = 712): Rendered {
  const PH = 220;
  const n = m.labels.length;
  const S = m.series.length;
  const stacked = m.stack !== "none";
  const cls = (k: number) => seriesClass(k, S, m.other);
  // stacked: cumulative tops per series
  const acc = new Array<number>(n).fill(0);
  const tops: (number | null)[][] = stacked
    ? m.series.map((s) => s.values.map((v, i) => (acc[i] += v ?? 0)))
    : m.series.map((s) => s.values);
  const yMarks = m.marks.filter((mk) => mk.value !== null) as { label: string; value: number }[];
  const scale =
    m.stack === "percent"
      ? fixedScale([0, 25, 50, 75, 100])
      : linScale([...tops.flat().filter(nonNull), ...yMarks.map((mk) => mk.value)], stacked ? "always" : "auto");
  const { lo, hi } = scale;
  const Y = (v: number) => 1 - scale.f(v); // 0 = top
  const X = (i: number) => (n === 1 ? 0.5 : i / (n - 1));
  const hiSeries = m.highlight !== null ? m.series.findIndex((s) => s.name === m.highlight) : -1;
  const fade = (k: number) => hiSeries >= 0 && k !== hiSeries;
  const multi = S > 1;

  // plot svg in a 1000x1000 box stretched to the plot area
  const svg: string[] = [`<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">`];
  for (const t of scale.ticks) {
    const y = r2(Y(t) * 1000);
    svg.push(`<line class="tv-grid${t === 0 && lo < 0 ? " tv-grid0" : ""}" x1="0" x2="1000" y1="${y}" y2="${y}"/>`);
  }
  if (stacked) {
    tops.forEach((top, k) => {
      const upper = top.map((v, i) => `${r2(X(i) * 1000)},${r2(Y(v ?? 0) * 1000)}`);
      const lower = (k > 0 ? tops[k - 1] : top.map(() => 0)).map((v, i) => `${r2(X(i) * 1000)},${r2(Y(v ?? 0) * 1000)}`).reverse();
      svg.push(`<path class="tv-sarea ${cls(k)} tv-sr${k + 1}" d="M${upper.join("L")}L${lower.join("L")}Z"/>`);
      svg.push(`<path class="tv-ln tv-lnthin ${cls(k)} tv-sr${k + 1}" d="M${upper.join("L")}"/>`);
    });
  } else {
    m.series.forEach((s, k) => {
      const segs: string[][] = [];
      let cur: string[] = [];
      s.values.forEach((v, i) => {
        if (v === null) {
          if (cur.length) segs.push(cur);
          cur = [];
          return;
        }
        cur.push(`${r2(X(i) * 1000)},${r2(Y(v) * 1000)}`);
      });
      if (cur.length) segs.push(cur);
      const c = `${cls(k)} tv-sr${k + 1}${fade(k) ? " tv-fade" : ""}${k === hiSeries ? " tv-bold" : ""}`;
      if (!multi && segs.length === 1 && segs[0].length > 1) {
        const pts = segs[0];
        const base = r2(Y(Math.max(lo, Math.min(0, hi))) * 1000);
        const first = pts[0].split(",")[0];
        const last = pts[pts.length - 1].split(",")[0];
        svg.push(`<path class="tv-area ${c}" d="M${first},${base}L${pts.join("L")}L${last},${base}Z"/>`);
      }
      const d = segs.map((p) => `M${p.join("L")}`).join("");
      svg.push(`<path class="tv-ln ${c}" d="${d}"/>`);
    });
  }
  svg.push(`</svg>`);

  // hover targets with tooltips; visible dots only when sparse
  const dots: string[] = [];
  if (n * S <= 400) {
    const quiet = n > 24 || S > 3 || stacked ? " tv-quiet" : "";
    m.series.forEach((s, k) =>
      s.values.forEach((v, i) => {
        if (v === null) return;
        const x = X(i);
        const yv = tops[k][i] ?? v;
        const y = Y(yv);
        const own = m.raw ? `${fmt(m.raw[k].values[i] ?? null, m.rawUnit)} (${Math.round(v * 10) / 10}%)` : fmt(v, m.unit);
        const tip = `${m.labels[i]} · ${multi ? s.name + " " : ""}${own}${stacked && !m.raw ? ` · total ${fmt(acc[i], m.unit)}` : ""}`;
        dots.push(
          `<i class="tv-dot ${cls(k)} tv-sr${k + 1}${fade(k) ? " tv-fade" : ""}${quiet}${tipPos(x, y * PH)}" style="left:${r2(x * 100)}%;top:${r2(y * PH)}px" data-tip="${esc(tip)}"></i>`,
        );
      }),
    );
  }

  const y = yAxis(scale, PH, m.stack === "percent" ? "%" : "");

  // end labels with simple collision avoidance
  const ends = m.series
    .map((s, k) => {
      let li = s.values.length - 1;
      while (li >= 0 && s.values[li] === null) li--;
      const v = li >= 0 ? (s.values[li] as number) : null;
      const name = trunc(s.name, 18);
      const val = m.raw && v !== null ? `${Math.round(v)}%` : fmt(v, m.unit);
      let yy = v === null ? PH / 2 : Y(v) * PH;
      if (stacked && li >= 0) {
        const top = tops[k][li] ?? 0;
        const bot = k > 0 ? (tops[k - 1][li] ?? 0) : 0;
        yy = ((Y(top) + Y(bot)) / 2) * PH;
      }
      return { k, y: yy, name, val, chars: multi ? name.length + 1 + val.length : val.length };
    })
    .sort((a, b) => a.y - b.y);
  const GAP = 16;
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + GAP);
  const overflow = ends.length ? ends[ends.length - 1].y - PH : 0;
  if (overflow > 0) for (const e of ends) e.y -= overflow;
  for (let i = ends.length - 2; i >= 0; i--) ends[i].y = Math.min(ends[i].y, ends[i + 1].y - GAP);
  const ew = Math.max(...ends.map((e) => e.chars)) + 1;
  const endHtml = ends
    .map(
      (e) =>
        `<span class="${cls(e.k)} tv-sr${e.k + 1}${fade(e.k) ? " tv-fade" : ""}" style="top:${r2(e.y)}px">${multi ? `${esc(e.name)} ` : ""}<b>${esc(e.val)}</b></span>`,
    )
    .join("");

  // x axis: evenly spaced subset of labels
  const maxLen = Math.min(14, Math.max(...m.labels.map((l) => l.length)));
  const maxTicks = Math.max(2, Math.min(8, Math.floor((w - 110) / (maxLen * 7 + 24))));
  const xstep = Math.max(1, Math.ceil((n - 1) / (maxTicks - 1)));
  const idx: number[] = [];
  for (let i = 0; i < n; i += xstep) idx.push(i);
  if (idx[idx.length - 1] !== n - 1) {
    if (n - 1 - idx[idx.length - 1] < xstep / 2 && idx.length > 1) idx.pop();
    idx.push(n - 1);
  }
  const xa = idx
    .map((i) => {
      const x = X(i);
      const tf = n > 1 && i === 0 ? "translateX(0)" : n > 1 && i === n - 1 ? "translateX(-100%)" : "translateX(-50%)";
      return `<span style="left:${r2(x * 100)}%;transform:${tf}" title="${esc(m.labels[i])}">${esc(trunc(m.labels[i], 14))}</span>`;
    })
    .join("");

  // reference marks
  const plotPx = Math.min(330, Math.max(120, w - (y.ch + ew) * 7 - 20)); // phone-safe label layout
  const xm = xMarkHtml(
    m.marks
      .filter((mk) => mk.at !== null)
      .map((mk) => ({ label: mk.label, at: X(mk.at as number), to: mk.to === null ? null : X(mk.to) })),
    plotPx,
  );
  const ym = yMarkHtml(yMarks, scale, PH, m.unit);

  // series toggles: CSS-only checkboxes (see .tv-lc:has() rules); static legend for stacks
  const toggles = !multi
    ? ""
    : stacked
      ? legend(m.series.map((s, k) => ({ name: s.name, cls: cls(k) })))
      : `<div class="tv-legend tv-toggles">` +
        m.series
          .map(
            (s, k) =>
              `<label class="${cls(k)}${fade(k) ? " tv-fade" : ""}"><input type="checkbox" class="tv-tg${k + 1}" checked aria-label="Show ${esc(s.name)}"><i class="tv-sw"></i>${esc(trunc(s.name, 24))}</label>`,
          )
          .join("") +
        `</div>`;
  const head = xm.headH ? `<div></div><div class="tv-mkh" style="height:${xm.headH}px">${xm.head}</div><div></div>` : "";
  const body =
    `<div class="tv-lc">${toggles}<div class="tv-line">${head}` +
    `<div class="tv-ya" style="width:${y.ch}ch;height:${PH}px">${y.html}</div>` +
    `<div class="tv-plot" style="height:${PH}px">${svg.join("")}${xm.plot}${ym}${dots.join("")}</div>` +
    `<div class="tv-ends" style="width:${ew}ch;height:${PH}px">${endHtml}</div>` +
    `<div></div><div class="tv-xa">${xa}</div><div></div>` +
    `</div></div>`;
  return { body, height: PH + 6 + 16 + 6 + (multi ? LEGEND_H : 0) + xm.headH };
}

// ---------- stat tiles ----------

export function renderStats(m: StatModel, w = 712): Rendered {
  const anyDelta = m.stats.some((s) => s.deltaText);
  const tiles = m.stats.map((s) => {
    let delta = "";
    if (s.deltaText) {
      if (s.delta === null) delta = `<div class="tv-sd">${esc(s.deltaText)}</div>`;
      else {
        const arrow = s.delta > 0 ? "▲" : s.delta < 0 ? "▼" : "■";
        const tone =
          s.good === null || s.delta === 0
            ? ""
            : (s.delta > 0) === (s.good === "up")
              ? " tv-good"
              : " tv-bad";
        delta = `<div class="tv-sd${tone}">${arrow} ${esc(s.deltaText)}</div>`;
      }
    } else if (anyDelta) delta = `<div class="tv-sd">&nbsp;</div>`;
    return `<div class="tv-stat"><div class="tv-sl" title="${esc(s.label)}">${esc(s.label)}</div><div class="tv-sv" title="${esc(s.value)}">${esc(s.value)}</div>${delta}</div>`;
  });
  const perRow = Math.max(1, Math.min(m.stats.length, Math.floor((w + 12) / (150 + 12))));
  const rows = Math.ceil(m.stats.length / perRow);
  const tileH = 32 + 2 + 16 + 4 + 30 + (anyDelta ? 18 : 0);
  return { body: `<div class="tv-stats">${tiles.join("")}</div>`, height: rows * tileH + (rows - 1) * 12 };
}

// ---------- table ----------

export function renderTable(m: TableModel): Rendered {
  const out: string[] = [];
  if (m.search) {
    out.push(
      `<div class="tv-qbar"><input class="tv-q" type="search" placeholder="Filter ${m.rows.length} rows…" aria-label="Filter rows"><span class="tv-qn"></span></div>`,
    );
  }
  out.push(`<div class="tv-tw"><table class="tv-t"${m.sortable ? " data-sort" : ""}>`);
  if (m.columns) {
    out.push(
      `<thead><tr>${m.columns
        .map((h, j) => {
          const cls = [m.numeric[j] ? "tv-num" : "", m.sortable ? "tv-sortable" : ""].filter(Boolean).join(" ");
          return `<th${cls ? ` class="${cls}"` : ""}${m.sortable ? ` tabindex="0" title="Sort by ${esc(h)}"` : ""}>${esc(h)}</th>`;
        })
        .join("")}</tr></thead>`,
    );
  }
  out.push(`<tbody>`);
  for (const row of m.rows) {
    const on = m.highlight !== null && row[0]?.text === m.highlight;
    out.push(
      `<tr${on ? ` class="tv-on"` : ""}>${row
        .map(
          (c, j) =>
            `<td${m.numeric[j] ? ` class="tv-num"` : ""}${c.num !== null ? ` data-n="${c.num}"` : ""} title="${esc(c.text)}">${esc(c.text)}</td>`,
        )
        .join("")}</tr>`,
    );
  }
  out.push(`</tbody></table></div>`);
  return { body: out.join(""), height: (m.search ? 40 : 0) + (m.columns ? 31 : 0) + m.rows.length * 31 };
}
