// Number/text formatting shared by all renderers. Pure functions, no DOM.

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const grouped = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });

export function esc(s: unknown): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function trunc(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, Math.max(1, max - 1)).trimEnd() + "…";
}

function trimFixed(v: number, d: number): string {
  return String(Number(v.toFixed(d)));
}

/** Human number: 1,204 · 12.3 · 4.56 · 0.0012 · 3.4M */
export function fmtNum(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e6) return compact.format(v);
  if (a >= 100) return grouped.format(v);
  if (a >= 10) return trimFixed(v, 1);
  if (a >= 1) return trimFixed(v, 2);
  if (a === 0) return "0";
  return String(Number(v.toPrecision(2)));
}

const PREFIX_UNITS = new Set(["$", "€", "£"]);
const TIGHT_UNITS = new Set(["%", "×", "x"]);

export function withUnit(num: string, unit: string): string {
  if (!unit) return num;
  if (PREFIX_UNITS.has(unit)) return num.startsWith("-") ? "-" + unit + num.slice(1) : unit + num;
  if (TIGHT_UNITS.has(unit)) return num + unit;
  return num + " " + unit;
}

/** 212 -> "3m 32s", 3725 -> "1h 2m". */
export function fmtSeconds(v: number): string {
  const sign = v < 0 ? "-" : "";
  let t = Math.round(Math.abs(v));
  const h = Math.floor(t / 3600);
  t -= h * 3600;
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return sign + (h ? `${h}h ${m}m` : `${m}m ${s}s`);
}

const money = new Intl.NumberFormat("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function fmt(v: number | null, unit: string): string {
  if (v === null) return "–";
  if (unit === "s" && Math.abs(v) >= 60) return fmtSeconds(v);
  // currency keeps cents when the value has them: $120.50, $1,204, $3.4M
  if (PREFIX_UNITS.has(unit) && Math.abs(v) < 1e6 && !Number.isInteger(v)) return withUnit(money.format(v), unit);
  return withUnit(fmtNum(v), unit);
}

/** "Nice" axis ticks covering [lo, hi] with about `target` intervals. */
export function niceTicks(lo: number, hi: number, target = 4): number[] {
  if (!(hi > lo)) hi = lo + (Math.abs(lo) || 1);
  const raw = (hi - lo) / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const start = Math.floor(lo / step + 1e-9) * step;
  const end = Math.ceil(hi / step - 1e-9) * step;
  const out: number[] = [];
  for (let i = 0; start + i * step <= end + step * 1e-9; i++) {
    out.push(Number((start + i * step).toPrecision(12)));
  }
  return out;
}

export function tickLabel(v: number, step: number): string {
  if (Math.abs(v) >= 1e6 || Math.abs(step) >= 1e6) return compact.format(v);
  const d = Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9)));
  return new Intl.NumberFormat("en", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
}

/** Rough rendered width of `s` in px for a system sans font. Used for SVG layout only. */
export function textWidth(s: string, px = 13): number {
  let w = 0;
  for (const ch of s) {
    if ("iljtf.,:;|!'()[] ".includes(ch)) w += 0.3;
    else if ("mwMW@%".includes(ch)) w += 0.86;
    else if (ch >= "A" && ch <= "Z") w += 0.67;
    else if (ch >= "0" && ch <= "9") w += 0.57;
    else w += 0.55;
  }
  return w * px;
}

export function r2(v: number): number {
  return Math.round(v * 100) / 100;
}
