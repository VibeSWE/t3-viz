// Spec normalization: accept what small models actually write, reject with
// repair-oriented messages, and make the design decisions (chart kind
// switches, sorting, unit inference) here instead of in the model.

import { readFileSync, statSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { fmt, fmtNum, tickLabel, withUnit } from "./format.ts";
import { type ImageModel, normImage } from "./image.ts";

export const KINDS = [
  "hbar",
  "bar",
  "line",
  "histogram",
  "scatter",
  "heatmap",
  "image",
  "stat-row",
  "table",
  "flow",
  "text",
  "tabs",
  "report",
] as const;
export type Kind = (typeof KINDS)[number];
export const TONES = ["default", "primary", "success", "warning", "destructive", "muted"] as const;
export type Tone = (typeof TONES)[number];

export interface Series {
  name: string;
  values: (number | null)[];
}
interface Base {
  title: string;
  note: string;
}
export type StackMode = "none" | "stack" | "percent";
/** A reference mark. value: a y-value line (x-value on histogram). at/to: x positions (label index) for an event line or band. */
export interface Mark {
  label: string;
  value: number | null;
  at: number | null;
  to: number | null;
}
export interface ChartModel extends Base {
  kind: "hbar" | "bar" | "line";
  unit: string;
  xName: string;
  labels: string[];
  series: Series[];
  highlight: string | null;
  stack: StackMode;
  /** Last series is a merged "Other" bucket. */
  other: boolean;
  /** Raw values before percent normalization (percent stacks only). */
  raw: Series[] | null;
  rawUnit: string;
  marks: Mark[];
}
export interface Bin {
  label: string;
  lo: number | null;
  hi: number | null;
  count: number;
  /** Overflow tail bin ("> x"). */
  over?: boolean;
}
export interface HistModel extends Base {
  kind: "histogram";
  unit: string;
  xName: string;
  bins: Bin[];
  /** Bins have numeric edges (raw values were binned by the tool). */
  numeric: boolean;
  marks: { label: string; value: number }[];
  n: number;
  step: number;
}
export interface Point {
  label: string;
  x: number;
  y: number;
  g: number;
}
export interface ScatterModel extends Base {
  kind: "scatter";
  points: Point[];
  groups: string[];
  xName: string;
  yName: string;
  xUnit: string;
  yUnit: string;
  highlight: string | null;
}
export interface HeatModel extends Base {
  kind: "heatmap";
  rowName: string;
  rows: string[];
  cols: string[];
  values: (number | null)[][];
  unit: string;
}
export interface Stat {
  label: string;
  value: string;
  delta: number | null;
  deltaText: string;
  /** Which direction of change is good for this tile; null = neutral. */
  good: "up" | "down" | null;
}
export interface StatModel extends Base {
  kind: "stat-row";
  stats: Stat[];
}
export interface Cell {
  text: string;
  num: number | null;
}
export interface TableModel extends Base {
  kind: "table";
  columns: string[] | null;
  rows: Cell[][];
  numeric: boolean[];
  highlight: string | null;
  /** Click-to-sort headers (tool-provided runtime, no model JS). */
  sortable: boolean;
  /** Filter box above the table. */
  search: boolean;
}
export interface FlowNode {
  id: string;
  label: string;
  tone: Tone;
}
export interface FlowEdge {
  from: number;
  to: number;
  label: string;
}
export interface FlowModel extends Base {
  kind: "flow";
  direction: "auto" | "right" | "down";
  nodes: FlowNode[];
  edges: FlowEdge[];
}
export interface TextPara {
  type: "p" | "ul" | "h";
  lines: string[];
}
export interface TextModel extends Base {
  kind: "text";
  paras: TextPara[];
}
export interface TabsModel extends Base {
  kind: "tabs";
  tabs: { label: string; model: Model }[];
}
export interface ReportModel extends Base {
  kind: "report";
  /** span is out of 6 grid columns. */
  blocks: { model: Model; span: number }[];
}
export type Model =
  | ImageModel
  | ChartModel
  | HistModel
  | ScatterModel
  | HeatModel
  | StatModel
  | TableModel
  | FlowModel
  | TextModel
  | TabsModel
  | ReportModel;
export type Normalized = { ok: true; model: Model; warnings: string[] } | { ok: false; errors: string[] };

type Raw = Record<string, unknown>;

const KIND_ALIASES: Record<string, Kind> = {
  barh: "hbar",
  "horizontal-bar": "hbar",
  "bar-horizontal": "hbar",
  "hbar-chart": "hbar",
  ranking: "hbar",
  column: "bar",
  columns: "bar",
  "bar-chart": "bar",
  vbar: "bar",
  "line-chart": "line",
  timeseries: "line",
  "time-series": "line",
  trend: "line",
  area: "line",
  "stacked-bar": "bar",
  "stacked-bars": "bar",
  "stacked-column": "bar",
  "stacked-columns": "bar",
  "grouped-bar": "bar",
  "grouped-bars": "bar",
  "stacked-hbar": "hbar",
  "stacked-barh": "hbar",
  "stacked-horizontal-bar": "hbar",
  "stacked-area": "line",
  "area-stacked": "line",
  "percent-bar": "bar",
  "100%-bar": "bar",
  "100-bar": "bar",
  "percent-hbar": "hbar",
  "percent-area": "line",
  hist: "histogram",
  distribution: "histogram",
  "frequency": "histogram",
  "scatter-plot": "scatter",
  scatterplot: "scatter",
  xy: "scatter",
  bubble: "scatter",
  correlation: "scatter",
  picture: "image",
  photo: "image",
  img: "image",
  avatar: "image",
  logo: "image",
  screenshot: "image",
  "pixel-art": "image",
  pixelart: "image",
  "heat-map": "heatmap",
  matrix: "heatmap",
  "calendar-heatmap": "heatmap",
  stat: "stat-row",
  stats: "stat-row",
  kpi: "stat-row",
  kpis: "stat-row",
  "stat-tiles": "stat-row",
  tiles: "stat-row",
  metrics: "stat-row",
  grid: "table",
  flowchart: "flow",
  diagram: "flow",
  graph: "flow",
  dag: "flow",
  architecture: "flow",
  pipeline: "flow",
  markdown: "text",
  md: "text",
  prose: "text",
  paragraph: "text",
  tab: "tabs",
  tabbed: "tabs",
  views: "tabs",
  dashboard: "report",
  page: "report",
  layout: "report",
  sections: "report",
  pie: "hbar",
  "pie-chart": "hbar",
  donut: "hbar",
  doughnut: "hbar",
};

/** Alias kinds that also imply a stack mode. */
const STACK_ALIASES: Record<string, StackMode> = {
  "stacked-bar": "stack",
  "stacked-bars": "stack",
  "stacked-column": "stack",
  "stacked-columns": "stack",
  "stacked-hbar": "stack",
  "stacked-barh": "stack",
  "stacked-horizontal-bar": "stack",
  "stacked-area": "stack",
  "area-stacked": "stack",
  "percent-bar": "percent",
  "100%-bar": "percent",
  "100-bar": "percent",
  "percent-hbar": "percent",
  "percent-area": "percent",
};

const UNSUPPORTED: Record<string, string> = {
  map: "table or hbar by region",
  radar: "hbar or table",
  treemap: "hbar",
  sankey: "flow (edges with labels)",
  gantt: "table (task, start, end)",
  candlestick: "line or table",
  "3d": "line or table",
  surface: "table",
};

const MAX_ERRORS = 8;

class Ctx {
  errors: string[] = [];
  warnings: string[] = [];
  err(m: string): void {
    this.errors.push(m);
  }
  warn(m: string): void {
    this.warnings.push(m);
  }
}

// ---------- value coercion ----------

export type Coerced = { ok: true; num: number | null; unit: string } | { ok: false };

const MISSING = new Set(["", "-", "–", "—", "n/a", "na", "null", "none", "?"]);
const NUM_RE = /^([$€£]?)\s*([+-]?(?:\d[\d,]*)?\.?\d+(?:[eE][+-]?\d+)?)\s*(\S*)$/;
const UNIT_RE = /^(?:%|×|[A-Za-zµ°]+(?:\/[A-Za-z]+)?)$/;

const DUR_RE = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+(?:\.\d+)?)\s*m(?!s))?\s*(?:(\d+(?:\.\d+)?)\s*s)?\s*(?:(\d+(?:\.\d+)?)\s*ms)?$/i;
/** Seconds per duration unit, for normalizing mixed units like "810ms" vs "1.2s". */
export const DURATION_SECONDS: Record<string, number> = { ms: 0.001, s: 1, sec: 1, min: 60, h: 3600, hr: 3600 };

export function coerceNum(x: unknown): Coerced {
  if (x === null || x === undefined) return { ok: true, num: null, unit: "" };
  if (typeof x === "number") return { ok: true, num: Number.isFinite(x) ? x : null, unit: "" };
  if (typeof x !== "string") return { ok: false };
  const s = x.trim();
  if (MISSING.has(s.toLowerCase())) return { ok: true, num: null, unit: "" };
  // compound durations: "3m32s", "1h 5m", "2m 3s 250ms" -> seconds
  const dm = DUR_RE.exec(s);
  if (dm && dm.slice(1).filter(Boolean).length >= 2) {
    const [h, mi, se, ms] = dm.slice(1).map((v) => Number(v ?? 0));
    return { ok: true, num: h * 3600 + mi * 60 + se + ms / 1000, unit: "s" };
  }
  const m = NUM_RE.exec(s);
  if (!m) return { ok: false };
  let num = Number(m[2].replace(/,/g, ""));
  if (!Number.isFinite(num)) return { ok: false };
  let suffix = m[3];
  if (suffix === "k" || suffix === "K") {
    num *= 1e3;
    suffix = "";
  } else if (suffix === "M") {
    num *= 1e6;
    suffix = "";
  }
  if (suffix && !UNIT_RE.test(suffix)) return { ok: false };
  return { ok: true, num, unit: m[1] || suffix };
}

// ---------- helpers ----------

const ORDERED_RE =
  /^(?:\d{4}-\d{2}(?:-\d{2})?(?:[T ]\d{1,2}:\d{2}.*)?|\d{1,2}:\d{2}(?::\d{2})?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s+\d{1,4})?|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|q[1-4](?:\s*\d{2,4})?|[+-]?\d+(?:\.\d+)?\s*(?:ms|s|sec|m|min|h|hr|d|w|wk|y)?|(?:t|day|week|wk|w|h|hour|month|wave|sprint|phase|stage|release|fy|run|v|step|iter|epoch|build|round|r|rev)\s*[-#]?\s*\d+(?:\.\d+)*)$/i;

export function looksOrdered(labels: string[]): boolean {
  if (labels.length < 2) return false;
  const hits = labels.filter((l) => ORDERED_RE.test(l.trim())).length;
  return hits / labels.length >= 0.8;
}

function str(x: unknown): string | null {
  return typeof x === "string" && x.trim() ? x.trim() : null;
}

function getRows(raw: Raw, c: Ctx): { columns: string[] | null; rows: unknown[][] } | null {
  let columns: string[] | null = null;
  if (Array.isArray(raw.columns)) columns = raw.columns.map((x) => String(x ?? ""));
  else if (raw.columns !== undefined) c.err(`columns: must be an array of names like ["resource", "p99"]`);

  let rows: unknown = raw.rows ?? raw.data;
  // Chart.js habit: { labels: [...], series|datasets: [{ name|label, values|data }] }
  const sets = raw.series ?? raw.datasets;
  if (rows === undefined && Array.isArray(raw.labels) && Array.isArray(sets)) {
    const labels = raw.labels;
    const ss = sets.map((s, k) => {
      const o = (s && typeof s === "object" ? s : {}) as Raw;
      const vals = Array.isArray(o.values) ? o.values : Array.isArray(o.data) ? o.data : Array.isArray(s) ? s : [];
      return { name: str(o.name) ?? str(o.label) ?? `Series ${k + 1}`, vals };
    });
    columns ??= ["", ...ss.map((s) => s.name)];
    rows = labels.map((l, i) => [l, ...ss.map((s) => s.vals[i] ?? null)]);
  } else if (rows === undefined && Array.isArray(raw.labels) && Array.isArray(raw.values)) {
    const vals = raw.values;
    rows = raw.labels.map((l, i) => [l, vals[i] ?? null]);
  }
  // { "pods": 41, "leases": 3 }
  if (rows && typeof rows === "object" && !Array.isArray(rows)) {
    rows = Object.entries(rows as Raw).map(([k, v]) => (Array.isArray(v) ? [k, ...v] : [k, v]));
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    c.err(`rows: required, a non-empty array like [["pods", 41], ["leases", 3]]`);
    return null;
  }
  const out: unknown[][] = [];
  rows.forEach((r, i) => {
    if (Array.isArray(r)) out.push(r);
    else if (r && typeof r === "object") {
      const o = r as Raw;
      columns ??= Object.keys(o);
      const mapped = columns.map((k) => o[k]);
      out.push(mapped.every((v) => v === undefined) ? Object.values(o) : mapped);
    } else c.err(`rows[${i}]: must be an array like ["pods", 41], got ${JSON.stringify(r)}`);
  });
  return { columns, rows: out };
}

// ---------- per-kind normalization ----------

/** One display unit for parsed values; converts mixed duration units. Mutates vals in place. */
function unifyUnits(vals: (number | null)[][], units: string[][], rawUnit: string | null, c: Ctx): string {
  const set = new Set(units.flat().filter(Boolean));
  let unit = rawUnit ?? "";
  if (!unit && set.size === 1) unit = [...set][0];
  const list = [...set];
  if (set.size > 1 && list.every((u) => u in DURATION_SECONDS)) {
    const fallback = DURATION_SECONDS[rawUnit ?? ""] ?? 1;
    let maxSec = 0;
    vals.forEach((vs, j) =>
      vs.forEach((v, i) => {
        if (v === null) return;
        const sec = v * (DURATION_SECONDS[units[j]?.[i] ?? ""] ?? fallback);
        vs[i] = sec;
        maxSec = Math.max(maxSec, Math.abs(sec));
      }),
    );
    const toMs = maxSec < 10;
    if (toMs) for (const vs of vals) vs.forEach((v, i) => (vs[i] = v === null ? null : Math.round(v * 1e6) / 1e3));
    unit = toMs ? "ms" : "s";
    c.warn(`mixed time units (${list.join(", ")}) converted to ${unit}.`);
  } else if (set.size > 1) {
    c.warn(`values had mixed units (${list.join(", ")}); plotted the numbers as-is. Use plain numbers and one "unit".`);
  }
  return unit;
}

function parseStack(raw: Raw, c: Ctx): StackMode {
  const v = raw.stack ?? raw.stacked ?? raw.mode;
  if (v === undefined || v === null || v === false) return "none";
  if (v === true) return "stack";
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (/^(none|no|false|grouped?|side-by-side|off)$/.test(s)) return "none";
    if (/^(stack|stacked|true|normal|sum|yes|on)$/.test(s)) return "stack";
    if (/^(percent|percentage|pct|100%?|normali[sz]ed?|share|shares|mix|expand|relative)$/.test(s)) return "percent";
  }
  c.warn(`stack: ${JSON.stringify(v)} not understood; use true or "percent". Drew it unstacked.`);
  return "none";
}

const MARK_KEYS = ["marks", "annotations", "markers", "events", "reference", "references", "refs"];

/** Raw mark list from any of the accepted keys; undefined when absent. */
function rawMarks(raw: Raw): unknown[] | undefined {
  for (const k of MARK_KEYS) {
    const v = raw[k];
    if (Array.isArray(v)) return v;
    if (v && typeof v === "object") return [v];
  }
  return undefined;
}

/** Resolve an x position given as a label (or index) to a label index. */
function labelIndex(x: unknown, labels: string[]): number | null {
  if (typeof x === "number" && Number.isInteger(x) && labels.length && !labels.includes(String(x))) {
    return x >= 0 && x < labels.length ? x : null;
  }
  const s = String(x ?? "").trim();
  if (!s) return null;
  let i = labels.indexOf(s);
  if (i < 0) i = labels.findIndex((l) => l.toLowerCase() === s.toLowerCase());
  if (i < 0) i = labels.findIndex((l) => l.toLowerCase().startsWith(s.toLowerCase()) || s.toLowerCase().startsWith(l.toLowerCase()));
  return i < 0 ? null : i;
}

/** Chart marks: {"label","value"} lines, {"label","at"} events, {"label","from","to"} bands; arrays work too. */
function parseChartMarks(list: unknown[] | undefined, labels: string[], c: Ctx): Mark[] {
  if (!list) return [];
  const out: Mark[] = [];
  list.slice(0, 8).forEach((it, i) => {
    let label = "";
    let value: unknown;
    let at: unknown;
    let to: unknown;
    if (Array.isArray(it)) {
      label = String(it[0] ?? "");
      if (it.length >= 3) [at, to] = [it[1], it[2]];
      else if (typeof it[1] === "number" || (typeof it[1] === "string" && coerceNum(it[1]).ok && labelIndex(it[1], labels) === null)) value = it[1];
      else at = it[1];
    } else if (typeof it === "number") value = it;
    else if (it && typeof it === "object") {
      const o = it as Raw;
      label = str(o.label) ?? str(o.name) ?? str(o.text) ?? str(o.title) ?? "";
      value = o.value ?? o.y ?? o.threshold ?? o.target;
      at = o.at ?? o.x ?? o.from ?? o.start;
      to = o.to ?? o.end ?? o.until;
    } else if (typeof it === "string") {
      at = it;
      label = it;
    }
    if (value !== undefined) {
      const cv = coerceNum(value);
      if (!cv.ok || cv.num === null) c.warn(`marks[${i}]: value ${JSON.stringify(value)} is not a number; skipped.`);
      else out.push({ label, value: cv.num, at: null, to: null });
      return;
    }
    if (at !== undefined) {
      const a = labelIndex(at, labels);
      const b = to !== undefined ? labelIndex(to, labels) : null;
      if (a === null || (to !== undefined && b === null)) {
        c.warn(`marks[${i}]: ${JSON.stringify(a === null ? at : to)} matches no x label; skipped. Use a label from the rows.`);
        return;
      }
      out.push({ label, value: null, at: Math.min(a, b ?? a), to: b === null ? null : Math.max(a, b) });
      return;
    }
    c.warn(`marks[${i}]: needs "value" (a line) or "at"/"from"+"to" (an x position); skipped.`);
  });
  if (list.length > 8) c.warn(`kept the first 8 of ${list.length} marks.`);
  return out;
}

function movingAvg(raw: Raw): number | null {
  const v = raw.avg ?? raw.movingAverage ?? raw.moving_average ?? raw["moving-average"] ?? raw.rolling ?? raw.smooth ?? raw.ma;
  if (v === undefined || v === null || v === false) return null;
  const n = typeof v === "number" ? v : parseInt(String(v), 10);
  return Number.isFinite(n) && n >= 2 ? Math.round(n) : null;
}

function normChart(kind: "hbar" | "bar" | "line", raw: Raw, c: Ctx, base: Base): ChartModel | null {
  const got = getRows(raw, c);
  if (!got || c.errors.length) return null;
  const { columns, rows } = got;
  if (columns && columns.length > 2 && columns.slice(1).every((h) => h.trim() !== "" && coerceNum(h).ok && coerceNum(h).num !== null)) {
    c.err(
      `columns: ${JSON.stringify(columns)} looks like a data row, not header names. Put names like ["month", "compute", "storage"] in "columns" and move this row into "rows".`,
    );
    return null;
  }
  const nSeries = columns ? columns.length - 1 : rows[0].length - 1;
  if (nSeries < 1) {
    c.err(
      columns
        ? `columns: needs a label column plus at least one series, like ["resource", "p99"]`
        : `rows[0]: needs a label then a value, like ["pods", 41]`,
    );
    return null;
  }
  let stack = parseStack(raw, c);
  if (nSeries > 6 && stack === "none") {
    c.err(
      `${nSeries} series is too many (max 6). If they add up to a total, set "stack": true and extra series merge into "Other". To compare many series' shapes, use kind "heatmap" (one row per series). Otherwise split into two charts.`,
    );
    return null;
  }
  if (nSeries > 40) {
    c.err(`${nSeries} series is too many even stacked (max 40). Group them before charting.`);
    return null;
  }
  let series: Series[] = Array.from({ length: nSeries }, (_, k) => ({
    name: (columns?.[k + 1] ?? "").trim() || (nSeries === 1 ? base.title || "value" : `Series ${k + 1}`),
    values: [],
  }));
  let labels: string[] = [];
  const valueUnits: string[][] = Array.from({ length: nSeries }, () => []);
  rows.forEach((r, i) => {
    if (r.length - 1 !== nSeries) {
      const want = columns ? `[label, ${columns.slice(1).join(", ")}]` : `[label, ${nSeries} value(s)] like rows[0]`;
      c.err(`rows[${i}]: has ${r.length - 1} value(s), expected ${nSeries}. Make it ${want}.`);
      return;
    }
    const lab = r[0];
    if (lab === null || lab === undefined || typeof lab === "object") {
      c.err(`rows[${i}][0]: the first item must be a label like "pods", got ${JSON.stringify(lab)}`);
      return;
    }
    labels.push(String(lab));
    r.slice(1).forEach((v, j) => {
      const cv = coerceNum(v);
      if (!cv.ok) {
        c.err(`rows[${i}][${j + 1}]: ${JSON.stringify(v)} is not a number. Use a plain number like 41 and put the unit in "unit".`);
        series[j].values.push(null);
        valueUnits[j].push("");
        return;
      }
      valueUnits[j].push(cv.unit);
      series[j].values.push(cv.num);
    });
  });
  if (c.errors.length) return null;
  for (const s of series) {
    if (s.values.every((v) => v === null)) c.err(`series "${s.name}" has no numbers.`);
  }
  if (c.errors.length) return null;
  const unit = unifyUnits(
    series.map((s) => s.values),
    valueUnits,
    str(raw.unit),
    c,
  );

  let k = kind;
  const ordered = looksOrdered(labels);
  const maxLab = Math.max(...labels.map((l) => l.length));
  const hasNeg = series.some((s) => s.values.some((v) => v !== null && v < 0));

  if (stack !== "none" && nSeries === 1) {
    c.warn(`stack needs 2+ series (columns); drew a plain chart.`);
    stack = "none";
  }
  if (stack !== "none" && hasNeg) {
    if (nSeries > 6) {
      c.err(`stacking needs values >= 0 (found negatives), and ${nSeries} series is too many unstacked (max 6).`);
      return null;
    }
    c.warn(`stacking needs values >= 0; drew the series side by side instead.`);
    stack = "none";
  }

  // "Other" bucket: keep the 5 largest series, merge the rest.
  let other = false;
  if (stack !== "none" && nSeries > 6) {
    const total = (s: Series) => s.values.reduce<number>((a, v) => a + (v ?? 0), 0);
    const byTotal = series.map((s, j) => ({ j, t: total(s) })).sort((a, b) => b.t - a.t);
    const keep = new Set(byTotal.slice(0, 5).map((x) => x.j));
    const rest = series.filter((_, j) => !keep.has(j));
    const merged: Series = {
      name: "Other",
      values: labels.map((_, i) => rest.reduce<number>((a, s) => a + (s.values[i] ?? 0), 0)),
    };
    series = series.filter((_, j) => keep.has(j)).concat(merged);
    other = true;
    const names = rest.map((s) => s.name);
    c.warn(
      `${nSeries} series: kept the 5 largest and merged ${rest.length} into "Other" (${names.slice(0, 6).join(", ")}${names.length > 6 ? ", …" : ""}).`,
    );
  }

  if (k === "line" && labels.length < 3) {
    k = "bar";
    c.warn(`line needs 3+ points; drew bars instead.`);
  }
  if (stack !== "none") {
    if (k === "line" && !ordered) {
      k = labels.length > 16 || maxLab > 10 ? "hbar" : "bar";
      c.warn(`stacked area needs an ordered x (dates, hours, steps); drew stacked ${k === "hbar" ? "horizontal bars" : "columns"}.`);
    } else if (k === "bar") {
      if (ordered && labels.length > 24) {
        k = "line";
        c.warn(`${labels.length} ordered points stacked as an area chart instead of columns.`);
      } else if (labels.length > 16 || maxLab > 10) {
        k = "hbar";
        c.warn(`stacked columns with long or many labels drawn horizontally so labels stay readable.`);
      }
    }
  } else if (k === "bar") {
    if (series.length > 1) {
      if (series.length <= 3 && labels.length <= 8 && maxLab <= 10) {
        // grouped columns: fine at this size
      } else {
        k = ordered && labels.length >= 3 ? "line" : "hbar";
        c.warn(
          `bar with ${series.length} series and ${labels.length} labels drawn as ${k} (grouped columns get unreadable past 3 series or 8 labels). For parts of a total, set "stack": true.`,
        );
      }
    } else if (hasNeg) {
      k = "hbar";
      c.warn(`bar with negative values drawn as hbar.`);
    } else if (labels.length > 12 && ordered) {
      k = "line";
      c.warn(`${labels.length} ordered points drawn as line instead of bar.`);
    } else if (labels.length > 12 || maxLab > 10) {
      k = "hbar";
      c.warn(`bar labels are long or many; drew hbar so they stay readable.`);
    }
  }
  if (k === "hbar") {
    const order = raw.order ?? raw.sort;
    const keep = order === "data" || order === "none" || order === false || ordered;
    if ((series.length === 1 || stack !== "none") && !keep) {
      const tot = labels.map((_, i) => series.reduce<number>((a, s) => a + (s.values[i] ?? (series.length === 1 ? -Infinity : 0)), 0));
      const idx = labels.map((_, i) => i).sort((a, b) => tot[b] - tot[a]);
      labels = idx.map((i) => labels[i]);
      for (const s of series) s.values = idx.map((i) => s.values[i]);
    }
    if (labels.length > 40) {
      c.warn(`showing the first 40 of ${labels.length} rows.`);
      labels = labels.slice(0, 40);
      for (const s of series) s.values = s.values.slice(0, 40);
    }
  }
  if (k === "line" && labels.length > 500) c.warn(`${labels.length} points is a lot; consider aggregating.`);

  // moving average overlay (single-series lines)
  let highlightRaw = str(raw.highlight);
  const avgN = movingAvg(raw);
  if (avgN !== null) {
    if (k !== "line" || series.length !== 1 || stack !== "none") {
      c.warn(`moving average applies to single-series line charts only; ignored.`);
    } else if (avgN >= labels.length) {
      c.warn(`moving average window ${avgN} is not shorter than the ${labels.length} points; ignored.`);
    } else {
      const vs = series[0].values;
      const avg = vs.map((_, i) => {
        if (i < avgN - 1) return null;
        const win = vs.slice(i - avgN + 1, i + 1).filter((v): v is number => v !== null);
        return win.length ? Math.round((win.reduce((a, v) => a + v, 0) / win.length) * 1000) / 1000 : null;
      });
      const name = `${avgN}-point average`;
      if (series[0].name === base.title || series[0].name === "value") series[0].name = "Value";
      series.push({ name, values: avg });
      highlightRaw ??= name;
    }
  }

  // percent stacks: normalize each label to 100
  let raws: Series[] | null = null;
  let outUnit = unit;
  if (stack === "percent") {
    raws = series.map((s) => ({ name: s.name, values: [...s.values] }));
    const tot = labels.map((_, i) => series.reduce<number>((a, s) => a + (s.values[i] ?? 0), 0));
    if (tot.some((t) => t === 0)) c.warn(`some labels total 0; their bars are empty.`);
    for (const s of series) s.values = s.values.map((v, i) => (v === null || tot[i] === 0 ? null : Math.round((v / tot[i]) * 1e5) / 1e3));
    outUnit = "%";
  }

  const marks = parseChartMarks(rawMarks(raw), labels, c);
  if (k === "hbar" && marks.some((mk) => mk.value === null)) {
    c.warn(`hbar draws value marks only (a vertical line at a value); x/event marks skipped.`);
  }
  if (k === "bar" && marks.some((mk) => mk.value === null)) {
    c.warn(`bar draws value marks only; event marks ("at") work on line charts.`);
  }
  const keptMarks = k === "line" ? marks : marks.filter((mk) => mk.value !== null);

  const hl = highlightRaw;
  const hlOk = hl !== null && (labels.includes(hl) || series.some((s) => s.name === hl));
  if (hl && !hlOk) c.warn(`highlight "${hl}" matches no label or series; ignored.`);
  return {
    ...base,
    kind: k,
    unit: outUnit,
    xName: columns?.[0] ?? "",
    labels,
    series,
    highlight: hlOk ? hl : null,
    stack,
    other,
    raw: raws,
    rawUnit: unit,
    marks: keptMarks,
  };
}

// ---------- data files ----------

let BASE_DIR = process.cwd();
const MAX_FILE_BYTES = 8 * 1024 * 1024;

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

/** Load {columns, rows} from a .csv/.tsv/.json file referenced by "file". */
function loadFile(spec: unknown, c: Ctx): { columns: string[] | null; rows: unknown[] } | null {
  const path = String(spec);
  const full = isAbsolute(path) ? path : resolve(BASE_DIR, path);
  let text: string;
  try {
    if (statSync(full).size > MAX_FILE_BYTES) {
      c.err(`file: ${path} is over 8 MB; aggregate it first.`);
      return null;
    }
    text = readFileSync(full, "utf8");
  } catch {
    c.err(`file: cannot read ${JSON.stringify(path)} (resolved to ${full}). Use an absolute path to a .csv or .json file.`);
    return null;
  }
  if (/\.json$/i.test(full) || /^\s*[[{]/.test(text)) {
    try {
      const j = JSON.parse(text);
      if (Array.isArray(j)) return { columns: null, rows: j.map((r) => (Array.isArray(r) || (r && typeof r === "object") ? r : [r])) };
      if (j && typeof j === "object") {
        const o = j as Raw;
        if (Array.isArray(o.rows)) return { columns: Array.isArray(o.columns) ? o.columns.map(String) : null, rows: o.rows };
        return { columns: null, rows: Object.entries(o).map(([k, v]) => (Array.isArray(v) ? [k, ...v] : [k, v])) };
      }
    } catch {
      c.err(`file: ${path} is not valid JSON.`);
      return null;
    }
  }
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
  if (!lines.length) {
    c.err(`file: ${path} is empty.`);
    return null;
  }
  const sep = lines[0].includes("\t") ? "\t" : lines[0].includes(",") ? "," : lines[0].includes(";") ? ";" : ",";
  const grid = lines.map((l) => splitCsvLine(l, sep));
  const head = grid[0];
  const headerish = head.some((h) => h !== "" && !coerceNum(h).ok);
  return headerish ? { columns: head, rows: grid.slice(1) } : { columns: null, rows: grid };
}

/** If the spec references a file, return a copy with rows/columns filled in (selecting "columns" by name when given). */
function withFile(raw: Raw, c: Ctx): Raw {
  const f = raw.file ?? raw.path ?? raw.csv ?? raw.src;
  if (typeof f !== "string" || raw.rows !== undefined || raw.values !== undefined) return raw;
  const got = loadFile(f, c);
  if (!got) return raw;
  let { columns, rows } = got;
  const want = Array.isArray(raw.columns) ? raw.columns.map(String) : null;
  if (want && columns) {
    const idx = want.map((w) => columns!.findIndex((h) => h.toLowerCase() === w.toLowerCase()));
    const missing = want.filter((_, i) => idx[i] < 0);
    if (missing.length) {
      c.err(`columns: ${missing.map((m) => JSON.stringify(m)).join(", ")} not in ${f}. Available: ${columns.join(", ")}.`);
      return raw;
    }
    rows = rows.map((r) => (Array.isArray(r) ? idx.map((i) => r[i]) : r));
    columns = idx.map((i) => columns![i]);
  }
  c.warn(`read ${rows.length} rows from ${f}.`);
  return { ...raw, columns: columns ?? raw.columns, rows };
}

// ---------- histogram ----------

function quantile(sorted: number[], p: number): number {
  if (sorted.length === 1) return sorted[0];
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}

function niceStep(x: number): number {
  if (!(x > 0)) return 1;
  const mag = 10 ** Math.floor(Math.log10(x));
  const n = x / mag;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return Number((m * mag).toPrecision(12));
}

const STAT_MARKS: Record<string, { label: string; p: number | "mean" }> = {
  median: { label: "median", p: 0.5 },
  p50: { label: "p50", p: 0.5 },
  mean: { label: "mean", p: "mean" },
  avg: { label: "mean", p: "mean" },
  average: { label: "mean", p: "mean" },
  min: { label: "min", p: 0 },
  max: { label: "max", p: 1 },
};

function statMark(name: string, sorted: number[]): { label: string; value: number } | null {
  const k = name.trim().toLowerCase();
  const pm = /^p(\d{1,2}(?:\.\d+)?)$/.exec(k);
  if (pm) return { label: k, value: quantile(sorted, Number(pm[1]) / 100) };
  const s = STAT_MARKS[k];
  if (!s) return null;
  if (s.p === "mean") return { label: s.label, value: sorted.reduce((a, v) => a + v, 0) / sorted.length };
  return { label: s.label, value: quantile(sorted, s.p) };
}

function binValues(sorted: number[], want: number | null, c: Ctx): { bins: Bin[]; step: number } {
  const n = sorted.length;
  const lo = sorted[0];
  const hi = sorted[n - 1];
  if (hi === lo) return { bins: [{ label: fmtNum(lo), lo, hi, count: n }], step: 1 };
  let cap = hi;
  if (n >= 30 && want === null) {
    // Tukey-style far fence: a few extreme values must not squash the body of the distribution.
    const q1 = quantile(sorted, 0.25);
    const q3 = quantile(sorted, 0.75);
    const fence = q3 + 3 * Math.max(q3 - q1, (hi - lo) / 100);
    const beyond = sorted.filter((v) => v > fence).length;
    if (fence < hi && beyond <= 0.02 * n && hi - fence > 0.25 * (fence - lo)) cap = fence;
  }
  let k: number;
  if (want !== null) k = Math.max(2, Math.min(60, Math.round(want)));
  else {
    const iqr = quantile(sorted, 0.75) - quantile(sorted, 0.25);
    const h = iqr > 0 ? (2 * iqr) / Math.cbrt(n) : (cap - lo) / Math.sqrt(n);
    k = Math.ceil((cap - lo) / h);
    k = Math.max(6, Math.min(30, k, Math.max(5, Math.ceil(2 * Math.sqrt(n)))));
  }
  let step = niceStep((cap - lo) / k);
  const integer = sorted.every(Number.isInteger);
  if (integer && step < 1) step = 1;
  const start = Math.floor(lo / step + 1e-9) * step;
  let m = Math.max(1, Math.ceil((cap - start) / step - 1e-9));
  if (start + m * step <= cap && cap === hi) m++; // max lands on an edge: include it in a final bin
  while (m > 60) {
    step = niceStep(step * 2);
    m = Math.max(1, Math.ceil((cap - start) / step - 1e-9));
  }
  const end = Number((start + m * step).toPrecision(12));
  const bins: Bin[] = Array.from({ length: m }, (_, j) => {
    const a = Number((start + j * step).toPrecision(12));
    const b = Number((start + (j + 1) * step).toPrecision(12));
    return { label: integer && step === 1 ? fmtNum(a) : `${tickLabel(a, step)}–${tickLabel(b, step)}`, lo: a, hi: b, count: 0 };
  });
  let over = 0;
  for (const v of sorted) {
    if (v > end) {
      over++;
      continue;
    }
    const j = Math.min(m - 1, Math.floor((v - start) / step + 1e-9));
    bins[j].count++;
  }
  if (over) {
    bins.push({ label: `> ${tickLabel(end, step)}`, lo: end, hi: null, count: over, over: true });
    c.warn(`${over} outlier(s) above ${fmtNum(end)} grouped into a "> ${fmtNum(end)}" bin so the rest stays readable (max ${fmtNum(hi)}).`);
  }
  return { bins, step };
}

function prebinned(rows: unknown[], c: Ctx, base: Base, unit: string, xName: string): HistModel | null {
  const bins: Bin[] = [];
  rows.forEach((r, i) => {
    const a = Array.isArray(r) ? r : r && typeof r === "object" ? Object.values(r as Raw) : null;
    if (!a || a.length < 2) {
      c.err(`bins[${i}]: must be [label, count] like ["0-10", 4]`);
      return;
    }
    const cv = coerceNum(a[a.length - 1]);
    if (!cv.ok || cv.num === null) {
      c.err(`bins[${i}]: count ${JSON.stringify(a[a.length - 1])} is not a number.`);
      return;
    }
    bins.push({ label: String(a[0]), lo: null, hi: null, count: cv.num });
  });
  if (c.errors.length) return null;
  return { ...base, kind: "histogram", unit, xName, bins, numeric: false, marks: [], n: bins.reduce((a, b) => a + b.count, 0), step: 1 };
}

const RANGE_LIKE = /\d\s*(?:-|–|—|to|\.\.)\s*-?\d|^\s*[<>≤≥]|\+\s*$/;

function normHist(raw: Raw, c: Ctx, base: Base): HistModel | null {
  const rawUnit = str(raw.unit);
  let xName = str(raw.xName) ?? str(raw.xLabel) ?? str(raw.label) ?? "";
  const binsRaw = raw.bins ?? raw.buckets;
  if (Array.isArray(binsRaw)) return prebinned(binsRaw, c, base, rawUnit ?? "", xName);

  let vals: unknown[] | null = null;
  if (Array.isArray(raw.values)) vals = raw.values.flat();
  else if (Array.isArray(raw.data) && raw.data.every((v) => !Array.isArray(v) && (v === null || typeof v !== "object"))) vals = raw.data;
  else {
    const got = getRows(raw, c);
    if (!got || c.errors.length) return null;
    const { columns, rows } = got;
    if (rows.length <= 60 && rows.every((r) => r.length === 2 && typeof r[0] === "string" && RANGE_LIKE.test(r[0]))) {
      return prebinned(rows, c, base, rawUnit ?? "", xName || columns?.[0] || "");
    }
    const want = str(raw.column) ?? str(raw.value) ?? str(raw.field);
    const width = Math.max(...rows.map((r) => r.length));
    let j = -1;
    if (want && columns) {
      j = columns.findIndex((h) => h.toLowerCase() === want.toLowerCase());
      if (j < 0) {
        c.err(`column: ${JSON.stringify(want)} not found. Columns: ${columns.join(", ")}.`);
        return null;
      }
    } else {
      for (let k = width - 1; k >= 0 && j < 0; k--) {
        const ok = rows.filter((r) => {
          const cv = coerceNum(r[k]);
          return cv.ok && cv.num !== null;
        }).length;
        if (ok >= rows.length * 0.8) j = k;
      }
      if (j < 0) {
        c.err(`rows: no numeric column found. Pass "values": [12, 15, 9, ...] with the raw numbers.`);
        return null;
      }
    }
    vals = rows.map((r) => r[j]);
    xName ||= columns?.[j] ?? "";
  }
  const nums: number[] = [];
  const units: string[] = [];
  let bad = 0;
  vals.forEach((v, i) => {
    const cv = coerceNum(v);
    if (!cv.ok) {
      if (bad++ < 3) c.err(`values[${i}]: ${JSON.stringify(v)} is not a number. Use plain numbers and put the unit in "unit".`);
      return;
    }
    if (cv.num === null) return;
    nums.push(cv.num);
    units.push(cv.unit);
  });
  if (bad > 3) c.err(`…${bad - 3} more non-numeric values.`);
  if (c.errors.length) return null;
  if (nums.length < 2) {
    c.err(`values: need at least 2 numbers to show a distribution, got ${nums.length}.`);
    return null;
  }
  const holder = [nums as (number | null)[]];
  const unit = unifyUnits(holder, [units], rawUnit, c);
  const sorted = (holder[0] as number[]).slice().sort((a, b) => a - b);
  if (sorted.length < 20) c.warn(`only ${sorted.length} values; a histogram this small can mislead. Consider a table or hbar.`);
  const wantBins = typeof binsRaw === "number" ? binsRaw : typeof raw.binCount === "number" ? raw.binCount : null;
  const { bins, step } = binValues(sorted, wantBins, c);

  const list = rawMarks(raw);
  const marks: { label: string; value: number }[] = [];
  if (list === undefined) {
    if (sorted.length >= 30) {
      marks.push(statMark("median", sorted)!, statMark("p95", sorted)!);
      c.warn(`added median and p95 marks; pass "marks": [] to hide or e.g. ["p50","p99"] to choose.`);
    }
  } else {
    list.slice(0, 6).forEach((it, i) => {
      if (typeof it === "string") {
        const sm = statMark(it, sorted);
        if (sm) marks.push(sm);
        else c.warn(`marks[${i}]: "${it}" unknown; use median, mean, min, max or a percentile like p95.`);
        return;
      }
      const pair = Array.isArray(it) ? { label: it[0], value: it[1] } : it && typeof it === "object" ? (it as Raw) : { label: "", value: it };
      const cv = coerceNum(pair.value ?? (pair as Raw).x ?? (pair as Raw).at);
      if (!cv.ok || cv.num === null) c.warn(`marks[${i}]: needs a number value; skipped.`);
      else marks.push({ label: String(pair.label ?? pair.name ?? ""), value: cv.num });
    });
  }
  return { ...base, kind: "histogram", unit, xName, bins, numeric: true, marks, n: sorted.length, step };
}

// ---------- scatter ----------

function normScatter(raw: Raw, c: Ctx, base: Base): ScatterModel | null {
  let src = raw;
  // {"points": [...]} or {"x": [..], "y": [..]}
  if (raw.rows === undefined && Array.isArray(raw.points)) src = { ...raw, rows: raw.points };
  else if (raw.rows === undefined && Array.isArray(raw.x) && Array.isArray(raw.y)) {
    const xs = raw.x;
    const ys = raw.y;
    const ls = Array.isArray(raw.labels) ? raw.labels : null;
    src = { ...raw, rows: xs.map((x, i) => (ls ? [ls[i], x, ys[i]] : [x, ys[i]])), x: undefined, y: undefined };
  }
  const got = getRows(src, c);
  if (!got || c.errors.length) return null;
  const { columns, rows } = got;
  const width = Math.max(...rows.map((r) => r.length));
  const numericCol = (k: number) =>
    rows.filter((r) => {
      const cv = coerceNum(r[k]);
      return cv.ok && cv.num !== null;
    }).length >=
    rows.length * 0.8;
  const isNum = Array.from({ length: width }, (_, k) => numericCol(k));
  const named = (v: unknown) => {
    const s = str(v);
    if (!s || !columns) return -1;
    return columns.findIndex((h) => h.toLowerCase() === s.toLowerCase());
  };
  let xi = named(raw.x);
  let yi = named(raw.y);
  const nums = isNum.map((b, k) => (b ? k : -1)).filter((k) => k >= 0);
  if (xi < 0) xi = nums.find((k) => k !== yi) ?? -1;
  if (yi < 0) yi = nums.find((k) => k !== xi) ?? -1;
  if (xi < 0 || yi < 0) {
    c.err(`scatter rows need two numbers: [label, x, y] like ["node-a", 41, 120] (optional 4th item: group name).`);
    return null;
  }
  const texts = isNum.map((b, k) => (!b ? k : -1)).filter((k) => k >= 0);
  let gi = named(raw.group ?? raw.color ?? raw.series);
  const li = texts.find((k) => k !== gi) ?? -1;
  if (gi < 0) gi = texts.find((k) => k !== li) ?? -1;
  if (raw.size !== undefined || width > 4) c.warn(`point size is not encoded; drew a plain scatter.`);

  const xs: (number | null)[] = [];
  const ys: (number | null)[] = [];
  const xu: string[] = [];
  const yu: string[] = [];
  const labels: string[] = [];
  const gnames: string[] = [];
  rows.forEach((r, i) => {
    const cx = coerceNum(r[xi]);
    const cy = coerceNum(r[yi]);
    if (!cx.ok || !cy.ok) {
      c.err(`rows[${i}]: x and y must be numbers, got ${JSON.stringify(r[xi])}, ${JSON.stringify(r[yi])}.`);
      return;
    }
    if (cx.num === null || cy.num === null) return;
    xs.push(cx.num);
    ys.push(cy.num);
    xu.push(cx.unit);
    yu.push(cy.unit);
    labels.push(li >= 0 ? String(r[li] ?? "") : "");
    gnames.push(gi >= 0 ? String(r[gi] ?? "") : "");
  });
  if (c.errors.length) return null;
  if (xs.length < 2) {
    c.err(`scatter needs at least 2 points with numbers.`);
    return null;
  }
  const xUnit = unifyUnits([xs], [xu], str(raw.xUnit) ?? str(raw.x_unit), c);
  const yUnit = unifyUnits([ys], [yu], str(raw.yUnit) ?? str(raw.y_unit) ?? str(raw.unit), c);
  const groups = [...new Set(gnames.filter(Boolean))];
  if (groups.length > 6) {
    c.err(`${groups.length} groups is too many to color (max 6). Merge small groups or drop the group column.`);
    return null;
  }
  let points: Point[] = xs.map((x, i) => ({ label: labels[i], x: x as number, y: ys[i] as number, g: Math.max(0, groups.indexOf(gnames[i])) }));
  if (points.length > 3000) {
    c.warn(`showing the first 3000 of ${points.length} points.`);
    points = points.slice(0, 3000);
  }
  const title = (v: unknown, k: number) => (typeof v === "string" && named(v) < 0 ? v : (columns?.[k] ?? ""));
  const hl = str(raw.highlight);
  if (hl && !labels.includes(hl)) c.warn(`highlight "${hl}" matches no point label; ignored.`);
  return {
    ...base,
    kind: "scatter",
    points,
    groups,
    xName: str(raw.xName) ?? str(raw.xLabel) ?? title(raw.x, xi),
    yName: str(raw.yName) ?? str(raw.yLabel) ?? title(raw.y, yi),
    xUnit,
    yUnit,
    highlight: hl && labels.includes(hl) ? hl : null,
  };
}

// ---------- heatmap ----------

function normHeat(raw: Raw, c: Ctx, base: Base): HeatModel | null {
  const got = getRows(raw, c);
  if (!got || c.errors.length) return null;
  let { columns, rows } = got;
  // long format [[row, col, value], ...] -> pivot
  const firsts = rows.map((r) => String(r[0]));
  if (rows.length > 3 && rows.every((r) => r.length === 3) && new Set(firsts).size < rows.length) {
    const rl: string[] = [];
    const cl: string[] = [];
    for (const r of rows) {
      if (!rl.includes(String(r[0]))) rl.push(String(r[0]));
      if (!cl.includes(String(r[1]))) cl.push(String(r[1]));
    }
    const grid: unknown[][] = rl.map((l) => [l, ...cl.map(() => null)]);
    for (const r of rows) grid[rl.indexOf(String(r[0]))][cl.indexOf(String(r[1])) + 1] = r[2];
    c.warn(`pivoted ${rows.length} [row, column, value] triples into a ${rl.length}×${cl.length} grid.`);
    columns = [columns?.[0] ?? "", ...cl];
    rows = grid;
  }
  const nCols = Math.max(...rows.map((r) => r.length)) - 1;
  if (nCols < 1) {
    c.err(`rows: each row needs a label then values, like ["Mon", 4, 2, 1]`);
    return null;
  }
  const extra = raw.cols ?? raw.xLabels ?? raw.columnLabels ?? raw.x;
  let cols: string[];
  if (columns && columns.length - 1 === nCols) cols = columns.slice(1).map(String);
  else if (Array.isArray(extra) && extra.length === nCols) cols = extra.map(String);
  else cols = Array.from({ length: nCols }, (_, j) => String(j));
  const rowLabels: string[] = [];
  const values: (number | null)[][] = [];
  const units: string[][] = [];
  rows.forEach((r, i) => {
    if (r.length - 1 !== nCols) {
      c.err(`rows[${i}]: has ${r.length - 1} value(s), expected ${nCols} (one per column).`);
      return;
    }
    rowLabels.push(String(r[0] ?? ""));
    const vs: (number | null)[] = [];
    const us: string[] = [];
    r.slice(1).forEach((v, j) => {
      const cv = coerceNum(v);
      if (!cv.ok) {
        c.err(`rows[${i}][${j + 1}]: ${JSON.stringify(v)} is not a number.`);
        vs.push(null);
        us.push("");
        return;
      }
      vs.push(cv.num);
      us.push(cv.unit);
    });
    values.push(vs);
    units.push(us);
  });
  if (c.errors.length) return null;
  const unit = unifyUnits(values, units, str(raw.unit), c);
  let rl = rowLabels;
  let vals = values;
  if (rl.length > 50) {
    c.warn(`showing the first 50 of ${rl.length} rows.`);
    rl = rl.slice(0, 50);
    vals = vals.slice(0, 50);
  }
  if (cols.length > 60) {
    c.warn(`showing the first 60 of ${cols.length} columns.`);
    cols = cols.slice(0, 60);
    vals = vals.map((v) => v.slice(0, 60));
  }
  return { ...base, kind: "heatmap", rowName: columns?.[0] ?? "", rows: rl, cols, values: vals, unit };
}

const LOWER_BETTER =
  /mtt[rdaf]|pages|alerts|tickets|toil|latenc|\bp\d{2,3}\b|error|fail|restart|crash|\brss\b|memory|\bmem\b|\bcpu\b|cost|spend|duration|\btime\b|pace|\blag\b|delay|drop|loss|churn|debt|bug|incident|downtime|queue|backlog|wait|bounce|p\d{2}/i;
const HIGHER_BETTER =
  /pass|success|uptime|availab|throughput|\brps\b|\bqps\b|coverage|conformance|revenue|users|\bdau\b|\bmau\b|score|hit rate|speed|\bnps\b|growth|profit|sales|conversion|retention|signups/i;

function parseGood(x: unknown): "up" | "down" | null | undefined {
  const g = String(x ?? "").toLowerCase();
  if (g === "up" || g === "higher") return "up";
  if (g === "down" || g === "lower") return "down";
  if (g === "neutral" || g === "none") return null;
  return undefined;
}

/** Direction of "good" guessed from the tile label, so models don't have to. */
export function inferGood(label: string): "up" | "down" | null {
  if (LOWER_BETTER.test(label)) return "down";
  if (HIGHER_BETTER.test(label)) return "up";
  return null;
}

function normStats(raw: Raw, c: Ctx, base: Base): StatModel | null {
  const unit = str(raw.unit) ?? "";
  const specGood = parseGood(raw.good);
  // object rows keep their field names: {label, value, unit?, change?, good?}
  let list: unknown[] | null = null;
  const rawRows = raw.rows ?? raw.data ?? raw.stats;
  if (Array.isArray(rawRows) && rawRows.some((r) => r && typeof r === "object" && !Array.isArray(r))) list = rawRows;
  else {
    const got = getRows(raw, c);
    if (!got || c.errors.length) return null;
    list = got.rows;
  }
  if (list.length > 8) {
    c.warn(`showing the first 8 of ${list.length} stats; use a table for more.`);
    list = list.slice(0, 8);
  }
  const stats: Stat[] = [];
  list.forEach((r, i) => {
    let lab: unknown, val: unknown, d: unknown, rowUnit: string | null = null, rowGood: "up" | "down" | null | undefined;
    if (Array.isArray(r)) {
      if (r.length < 2) {
        c.err(`rows[${i}]: needs [label, value] or [label, value, change], like ["p99", "41 ms", "-12%"]`);
        return;
      }
      [lab, val, d] = r;
    } else if (r && typeof r === "object") {
      const o = r as Raw;
      lab = o.label ?? o.name ?? o.title;
      val = o.value ?? o.val;
      d = o.change ?? o.delta ?? o.diff;
      rowUnit = str(o.unit);
      rowGood = parseGood(o.good);
      if (lab === undefined || val === undefined) {
        c.err(`rows[${i}]: needs label and value, like {"label": "p99", "value": 41, "unit": "ms", "change": "-12%"}`);
        return;
      }
    } else {
      c.err(`rows[${i}]: must be [label, value, change?] like ["p99", "41 ms", "-12%"]`);
      return;
    }
    const label = String(lab ?? "");
    const u = rowUnit ?? unit;
    const value =
      typeof val === "number" ? fmt(Number.isFinite(val) ? val : null, u) : val === null || val === undefined ? "–" : String(val);
    let delta: number | null = null;
    let deltaText = "";
    if (d !== undefined && d !== null && d !== "") {
      const cd = coerceNum(d);
      if (cd.ok && cd.num !== null) {
        delta = cd.num;
        deltaText = withUnit(fmtNum(Math.abs(cd.num)), cd.unit);
      } else {
        // "-19s vs 12w ago": use the leading signed number for the arrow, keep the words
        const lead = typeof d === "string" ? /^\s*([+-−]?\d[\d,.]*)\s*([A-Za-z%µ°/]*)\s*(.*)$/.exec(d) : null;
        const n = lead ? Number(lead[1].replace("−", "-").replace(/,/g, "")) : NaN;
        if (lead && Number.isFinite(n) && /^[+-−]/.test(lead[1].trim())) {
          delta = n;
          deltaText = `${withUnit(fmtNum(Math.abs(n)), lead[2])}${lead[3] ? " " + lead[3] : ""}`;
        } else deltaText = String(d);
      }
    }
    const good = rowGood !== undefined ? rowGood : specGood !== undefined ? specGood : inferGood(label);
    stats.push({ label, value, delta, deltaText, good });
  });
  if (c.errors.length) return null;
  return { ...base, kind: "stat-row", stats };
}

function normTable(raw: Raw, c: Ctx, base: Base): TableModel | null {
  const got = getRows(raw, c);
  if (!got || c.errors.length) return null;
  const { columns } = got;
  let rows = got.rows;
  if (rows.length > 60) {
    c.warn(`showing the first 60 of ${rows.length} rows.`);
    rows = rows.slice(0, 60);
  }
  const ncols = Math.max(columns?.length ?? 0, ...rows.map((r) => r.length));
  if (rows.some((r) => r.length !== ncols)) c.warn(`some rows had fewer cells than ${ncols}; padded with blanks.`);
  const cells: Cell[][] = rows.map((r) =>
    Array.from({ length: ncols }, (_, j) => {
      const v = r[j];
      if (v === null || v === undefined || v === "") return { text: "–", num: null };
      if (typeof v === "number") return { text: Number.isFinite(v) ? fmtNum(v) : "–", num: Number.isFinite(v) ? v : null };
      const cv = coerceNum(v);
      const text = typeof v === "object" ? JSON.stringify(v) : String(v);
      return { text, num: cv.ok ? cv.num : null };
    }),
  );
  const numeric = Array.from({ length: ncols }, (_, j) => {
    if (j === 0) return false;
    const col = rows.map((r) => r[j]).filter((v) => !(v === null || v === undefined || v === ""));
    return col.length > 0 && col.every((v) => {
      const cv = coerceNum(v);
      return cv.ok && cv.num !== null;
    });
  });
  const highlight = str(raw.highlight);
  return {
    ...base,
    kind: "table",
    columns: columns ? [...columns, ...Array(Math.max(0, ncols - columns.length)).fill("")] : null,
    rows: cells,
    numeric,
    highlight,
    sortable: raw.sortable !== false && columns !== null && cells.length > 1,
    search: typeof raw.search === "boolean" ? raw.search : cells.length > 10,
  };
}

const EDGE_SPLIT = /\s*(?:-->|->|=>|→)\s*/;

function normFlow(raw: Raw, c: Ctx, base: Base): FlowModel | null {
  const nodes: FlowNode[] = [];
  const byKey = new Map<string, number>();
  const add = (id: string, label: string, tone: Tone): number => {
    const i = nodes.push({ id, label, tone }) - 1;
    for (const k of [id, id.toLowerCase(), label, label.toLowerCase()]) if (!byKey.has(k)) byKey.set(k, i);
    return i;
  };
  if (raw.nodes !== undefined && !Array.isArray(raw.nodes)) c.err(`nodes: must be an array like ["client", "apiserver"]`);
  (Array.isArray(raw.nodes) ? raw.nodes : []).forEach((n, i) => {
    if (typeof n === "string" || typeof n === "number") {
      const s = String(n).trim();
      if (byKey.has(s)) c.warn(`nodes[${i}]: duplicate "${s}" skipped.`);
      else add(s, s, "default");
      return;
    }
    if (n && typeof n === "object") {
      const o = n as Raw;
      const id = str(o.id) ?? str(o.name) ?? str(o.label);
      if (!id) {
        c.err(`nodes[${i}]: needs an id, like {"id": "etcd", "label": "etcd (raft)"}`);
        return;
      }
      let tone: Tone = "default";
      const t = str(o.tone) ?? str(o.color) ?? str(o.status);
      if (t) {
        const tl = t.toLowerCase();
        const mapped = (TONES as readonly string[]).includes(tl)
          ? (tl as Tone)
          : ({ error: "destructive", danger: "destructive", red: "destructive", bad: "destructive", warn: "warning", yellow: "warning", ok: "success", green: "success", good: "success", accent: "primary", highlight: "primary", blue: "primary", gray: "muted", grey: "muted", dim: "muted" } as Record<string, Tone>)[tl];
        if (mapped) tone = mapped;
        else c.warn(`nodes[${i}]: tone "${t}" unknown; use ${TONES.join("|")}.`);
      }
      if (byKey.has(id)) c.warn(`nodes[${i}]: duplicate "${id}" skipped.`);
      else add(id, str(o.label) ?? str(o.name) ?? id, tone);
      return;
    }
    c.err(`nodes[${i}]: must be a name or {"id": ..., "label": ..., "tone": ...}`);
  });

  const resolve = (name: string): number => {
    const s = name.trim();
    const hit = byKey.get(s) ?? byKey.get(s.toLowerCase());
    if (hit !== undefined) return hit;
    return add(s, s, "default");
  };

  const edges: FlowEdge[] = [];
  const seen = new Set<string>();
  const push = (a: string, b: string, label: string, where: string) => {
    if (!a.trim() || !b.trim()) {
      c.err(`${where}: empty endpoint. Write edges like "client -> apiserver".`);
      return;
    }
    const from = resolve(a);
    const to = resolve(b);
    if (from === to) {
      c.warn(`${where}: self-loop on "${a.trim()}" dropped.`);
      return;
    }
    const key = `${from}>${to}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ from, to, label: label.trim() });
  };
  const edgesRaw = raw.edges ?? raw.links ?? raw.connections;
  if (edgesRaw !== undefined && !Array.isArray(edgesRaw)) c.err(`edges: must be an array like ["client -> apiserver"]`);
  (Array.isArray(edgesRaw) ? edgesRaw : []).forEach((e, i) => {
    const where = `edges[${i}]`;
    if (typeof e === "string") {
      const parts = e.split(EDGE_SPLIT);
      if (parts.length < 2) {
        c.err(`${where}: ${JSON.stringify(e)} has no arrow. Write "a -> b" or "a -> b: label".`);
        return;
      }
      const last = parts[parts.length - 1];
      const colon = last.indexOf(":");
      let label = "";
      if (colon >= 0) {
        label = last.slice(colon + 1);
        parts[parts.length - 1] = last.slice(0, colon);
      }
      for (let k = 0; k + 1 < parts.length; k++) push(parts[k], parts[k + 1], k + 2 === parts.length ? label : "", where);
    } else if (Array.isArray(e) && e.length >= 2) {
      push(String(e[0]), String(e[1]), e[2] === undefined || e[2] === null ? "" : String(e[2]), where);
    } else if (e && typeof e === "object") {
      const o = e as Raw;
      const a = str(o.from) ?? str(o.source) ?? str(o.src);
      const b = str(o.to) ?? str(o.target) ?? str(o.dst);
      if (!a || !b) c.err(`${where}: needs from and to, like {"from": "a", "to": "b"}`);
      else push(a, b, str(o.label) ?? str(o.text) ?? "", where);
    } else c.err(`${where}: write edges like "client -> apiserver" or "a -> b: label".`);
  });
  if (c.errors.length) return null;
  if (nodes.length === 0) {
    c.err(`flow needs edges like ["client -> apiserver", "apiserver -> etcd: txn"].`);
    return null;
  }
  if (nodes.length > 40) {
    c.err(`${nodes.length} nodes is too many (max 40). Group related nodes or split the diagram.`);
    return null;
  }
  const d = String(raw.direction ?? "auto").toLowerCase();
  const direction = ["right", "lr", "horizontal", "left-right"].includes(d)
    ? "right"
    : ["down", "tb", "td", "vertical", "top-down"].includes(d)
      ? "down"
      : "auto";
  return { ...base, kind: "flow", direction, nodes, edges };
}

// ---------- text, tabs, report ----------

function normText(raw: Raw, c: Ctx, base: Base): TextModel | null {
  const t = raw.text ?? raw.body ?? raw.markdown ?? raw.content;
  const src = Array.isArray(t) ? t.map((x) => String(x ?? "")).join("\n") : typeof t === "string" ? t : null;
  if (!src || !src.trim()) {
    c.err(`text: required, a short string. Supports **bold**, \`code\`, "- " bullets and "## " headings.`);
    return null;
  }
  let s = src;
  if (s.length > 4000) {
    c.warn(`text trimmed to 4000 characters.`);
    s = s.slice(0, 4000);
  }
  const paras: TextPara[] = [];
  let cur: TextPara | null = null;
  for (const line of s.split(/\r?\n/)) {
    const l = line.trim();
    if (!l) {
      cur = null;
      continue;
    }
    const bullet = /^[-*•]\s+(.*)$/.exec(l);
    const head = /^#{1,6}\s+(.*)$/.exec(l);
    if (head) {
      paras.push({ type: "h", lines: [head[1]] });
      cur = null;
    } else if (bullet) {
      if (cur?.type !== "ul") paras.push((cur = { type: "ul", lines: [] }));
      cur.lines.push(bullet[1]);
    } else {
      if (cur?.type !== "p") paras.push((cur = { type: "p", lines: [] }));
      cur.lines.push(l);
    }
  }
  return { ...base, kind: "text", paras };
}

function normTabs(raw: Raw, c: Ctx, base: Base, depth: number): TabsModel | null {
  const list = raw.tabs ?? raw.views ?? raw.panels;
  if (!Array.isArray(list) || list.length < 2) {
    c.err(`tabs: needs 2-6 specs, each with a "label", like [{"label": "p99", "kind": "hbar", "rows": [...]}, {...}]`);
    return null;
  }
  if (list.length > 6) c.warn(`showing the first 6 of ${list.length} tabs.`);
  const tabs: TabsModel["tabs"] = [];
  list.slice(0, 6).forEach((t, i) => {
    const o = (t && typeof t === "object" ? t : {}) as Raw;
    const label = str(o.label) ?? str(o.tab) ?? str(o.title) ?? `Tab ${i + 1}`;
    const m = child(t, `tabs[${i}]`, depth, c);
    if (m) tabs.push({ label, model: m });
  });
  if (c.errors.length) return null;
  return { ...base, kind: "tabs", tabs };
}

const SPANS: Record<string, number> = {
  full: 6,
  wide: 6,
  "1": 6,
  "100%": 6,
  "two-thirds": 4,
  "2/3": 4,
  "66%": 4,
  half: 3,
  "1/2": 3,
  "50%": 3,
  third: 2,
  "1/3": 2,
  "33%": 2,
};

function normReport(raw: Raw, c: Ctx, base: Base, depth: number): ReportModel | null {
  const list = raw.blocks ?? raw.sections ?? raw.items ?? raw.children;
  if (!Array.isArray(list) || list.length === 0) {
    c.err(`blocks: required, an array of specs like [{"kind": "stat-row", ...}, {"kind": "line", ...}]`);
    return null;
  }
  if (list.length > 12) c.warn(`showing the first 12 of ${list.length} blocks.`);
  const blocks: { model: Model; span: number | null }[] = [];
  list.slice(0, 12).forEach((b, i) => {
    const spec = typeof b === "string" ? { kind: "text", text: b } : b;
    const m = child(spec, `blocks[${i}]`, depth, c);
    if (!m) return;
    const w = spec && typeof spec === "object" ? (spec as Raw).width ?? (spec as Raw).span : undefined;
    let span: number | null = null;
    if (typeof w === "number" && w >= 1 && w <= 6) span = Math.round(w);
    else if (typeof w === "string") {
      span = SPANS[w.trim().toLowerCase()] ?? null;
      if (span === null) c.warn(`blocks[${i}]: width "${w}" unknown; use full, two-thirds, half or third.`);
    }
    blocks.push({ model: m, span });
  });
  if (c.errors.length) return null;
  // Auto layout: pair adjacent compact charts side by side; everything else full width.
  const pairable = (m: Model) =>
    m.kind === "hbar" ||
    m.kind === "bar" ||
    m.kind === "line" ||
    m.kind === "histogram" ||
    m.kind === "scatter" ||
    (m.kind === "table" && (m.rows[0]?.length ?? 0) <= 3);
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.span !== null) continue;
    const nx = blocks[i + 1];
    if (pairable(b.model) && nx && nx.span === null && pairable(nx.model)) {
      b.span = 3;
      nx.span = 3;
      i++;
    } else b.span = 6;
  }
  return { ...base, kind: "report", blocks: blocks.map((b) => ({ model: b.model, span: b.span as number })) };
}

// ---------- entry ----------

function prefixed(path: string, msg: string): string {
  return /^[A-Za-z]+[[.:]/.test(msg) ? `${path}.${msg}` : `${path}: ${msg}`;
}

/** Normalize a nested spec (report block or tab) and merge its messages into the parent. */
function child(spec: unknown, path: string, depth: number, parent: Ctx): Model | null {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    parent.err(`${path}: must be a spec object like {"kind": "hbar", "rows": [...]}`);
    return null;
  }
  const { model, c } = normAny(spec as Raw, depth + 1);
  for (const e of c.errors) parent.err(prefixed(path, e));
  for (const w of c.warnings) parent.warn(prefixed(path, w));
  return c.errors.length ? null : model;
}

function normAny(r0: Raw, depth: number): { model: Model | null; c: Ctx } {
  const c = new Ctx();
  let r = r0;
  const kindRaw = r.kind ?? r.type ?? r.chart;
  let kind: Kind | null = null;
  if (typeof kindRaw === "string") {
    const k = kindRaw.trim().toLowerCase().replace(/[\s_]+/g, "-");
    kind = (KINDS as readonly string[]).includes(k) ? (k as Kind) : (KIND_ALIASES[k] ?? null);
    if (kind === "image" && k === "avatar" && r.shape === undefined) r = { ...r, shape: "circle" };
    if (kind === "image" && (k === "pixel-art" || k === "pixelart") && r.style === undefined) r = { ...r, style: "pixel" };
    if (kind && STACK_ALIASES[k] && r.stack === undefined && r.stacked === undefined) {
      r = { ...r, stack: STACK_ALIASES[k] };
    }
    if (kind && kind !== k) {
      c.warn(
        /^(pie|pie-chart|donut|doughnut)$/.test(k)
          ? `pie charts aren't supported; drew a sorted hbar, which compares shares more accurately. For shares across several groups use "stack": "percent".`
          : k === "bubble"
            ? `bubble size isn't encoded; drew a scatter.`
            : `kind "${kindRaw}" read as "${kind}"${STACK_ALIASES[k] ? ` with "stack": ${JSON.stringify(STACK_ALIASES[k] === "stack" ? true : "percent")}` : ""}.`,
      );
    }
    if (!kind && UNSUPPORTED[k]) {
      c.err(`kind: "${kindRaw}" isn't supported. Nearest option: ${UNSUPPORTED[k]}.`);
      return { model: null, c };
    }
  } else if (kindRaw === undefined) {
    const f = r.file ?? r.image ?? r.src ?? r.path;
    if (typeof f === "string" && /\.(png|jpe?g|gif|webp|svg)$/i.test(f.trim())) kind = "image";
    else if (r.edges || r.links) kind = "flow";
    else if (r.blocks || r.sections) kind = "report";
    else if (r.tabs) kind = "tabs";
    else if (typeof r.text === "string") kind = "text";
  }
  if (!kind) {
    c.err(`kind: must be one of ${KINDS.join(", ")} (got ${JSON.stringify(kindRaw)}).`);
    return { model: null, c };
  }
  if (depth > 0 && (kind === "report" || (kind === "tabs" && depth > 1))) {
    c.err(`kind: "${kind}" cannot be nested here. Put its blocks directly in the parent.`);
    return { model: null, c };
  }

  let title = str(r.title) ?? str(r.name) ?? "";
  if (!title && depth === 0) {
    title = { image: "Image", flow: "Diagram", "stat-row": "Summary", table: "Table", report: "Report", text: "Notes" }[kind as string] ?? "Chart";
    c.warn(`no "title"; used "${title}". Add a short title.`);
  }
  const base: Base = { title, note: str(r.note) ?? str(r.subtitle) ?? str(r.caption) ?? "" };

  if (kind !== "tabs" && kind !== "report" && kind !== "flow" && kind !== "text" && kind !== "image") r = withFile(r, c);
  if (c.errors.length) return { model: null, c };
  let model: Model | null;
  switch (kind) {
    case "hbar":
    case "bar":
    case "line":
      model = normChart(kind, r, c, base);
      break;
    case "image":
      model = normImage(r, c, base, BASE_DIR);
      break;
    case "histogram":
      model = normHist(r, c, base);
      break;
    case "scatter":
      model = normScatter(r, c, base);
      break;
    case "heatmap":
      model = normHeat(r, c, base);
      break;
    case "stat-row":
      model = normStats(r, c, base);
      break;
    case "table":
      model = normTable(r, c, base);
      break;
    case "flow":
      model = normFlow(r, c, base);
      break;
    case "text":
      model = normText(r, c, base);
      break;
    case "tabs":
      model = normTabs(r, c, base, depth);
      break;
    case "report":
      model = normReport(r, c, base, depth);
      break;
  }
  return { model: c.errors.length ? null : model, c };
}

export function normalize(input: unknown, opts: { baseDir?: string } = {}): Normalized {
  BASE_DIR = opts.baseDir ?? process.cwd();
  let raw = input;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return { ok: false, errors: [`spec: not valid JSON. Pass an object like {"kind": "hbar", "rows": [["pods", 41]]}.`] };
    }
  }
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const w = raw as Raw;
    if (w.spec && typeof w.spec === "object" && w.kind === undefined) raw = w.spec;
    else if (typeof w.spec === "string" && w.kind === undefined) return normalize(w.spec, opts);
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, errors: [`spec: must be an object like {"kind": "hbar", "rows": [["pods", 41]]}.`] };
  }
  const { model, c } = normAny(raw as Raw, 0);
  if (!model || c.errors.length) {
    const errs = c.errors.slice(0, MAX_ERRORS);
    if (c.errors.length > MAX_ERRORS) errs.push(`…and ${c.errors.length - MAX_ERRORS} more of the same kind.`);
    return { ok: false, errors: errs.length ? errs : ["spec could not be read."] };
  }
  return { ok: true, model, warnings: c.warnings };
}
