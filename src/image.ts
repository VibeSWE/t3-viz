// The image kind: embed a local picture as a data URI, optionally restyled in
// theme colors (duotone) or as pixel art. Dimensions are read from the file
// header (no decoder, no dependencies) so the html_render height stays exact.

import { readFileSync, statSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { esc, r2 } from "./format.ts";

export type ImageStyle = "photo" | "duotone" | "pixel" | "pixel-duotone";
export type ImageShape = "rounded" | "circle" | "square";

export interface ImageModel {
  kind: "image";
  title: string;
  note: string;
  src: string;
  natW: number;
  natH: number;
  /** Requested display width in px (shrinks to fit the frame). */
  width: number;
  style: ImageStyle;
  shape: ImageShape;
  /** Pixel style: cells across the width. */
  pixels: number;
  alt: string;
  /** Point to keep centered in the crop, 0-1 fractions of the picture. */
  focus: [number, number];
  /** 1 = cover crop; 2 = twice as close. */
  zoom: number;
  /** Border color (CSS var) drawn inside the edge, or "" for none. */
  ring: string;
}

interface Msgs {
  err(m: string): void;
  warn(m: string): void;
}

const MAX_BYTES = 4 * 1024 * 1024;
const WARN_BYTES = 1.5 * 1024 * 1024;
const SIZES: Record<string, number> = { small: 160, medium: 320, large: 480, full: 712, avatar: 160, thumb: 120, thumbnail: 120 };
const MAX_H = 640;

// ---------- header parsing ----------

type Sniff = { mime: string; w: number; h: number } | null;

function jpegSize(b: Buffer): { w: number; h: number } | null {
  let i = 2;
  let orient = 1;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const m = b[i + 1];
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01 || m === 0xff) {
      i += m === 0xff ? 1 : 2;
      continue;
    }
    const len = b.readUInt16BE(i + 2);
    if (m === 0xe1 && b.toString("latin1", i + 4, i + 8) === "Exif") orient = exifOrientation(b, i + 10) ?? 1;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      const h = b.readUInt16BE(i + 5);
      const w = b.readUInt16BE(i + 7);
      // browsers apply EXIF rotation; 5-8 swap the axes
      return orient >= 5 && orient <= 8 ? { w: h, h: w } : { w, h };
    }
    i += 2 + len;
  }
  return null;
}

function exifOrientation(b: Buffer, tiff: number): number | null {
  if (tiff + 8 > b.length) return null;
  const le = b.toString("latin1", tiff, tiff + 2) === "II";
  const u16 = (o: number) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o));
  const u32 = (o: number) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
  const ifd = tiff + u32(tiff + 4);
  if (ifd + 2 > b.length) return null;
  const n = u16(ifd);
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > b.length) return null;
    if (u16(e) === 0x0112) return u16(e + 8);
  }
  return null;
}

function svgSize(text: string): { w: number; h: number } | null {
  const tag = /<svg\b[^>]*>/i.exec(text)?.[0];
  if (!tag) return null;
  const num = (name: string) => {
    const m = new RegExp(`\\b${name}\\s*=\\s*["']\\s*([\\d.]+)\\s*(?:px)?\\s*["']`, "i").exec(tag);
    return m ? Number(m[1]) : null;
  };
  const w = num("width");
  const h = num("height");
  if (w && h) return { w, h };
  const vb = /\bviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag);
  if (vb) {
    const vw = Number(vb[1]);
    const vh = Number(vb[2]);
    if (w) return { w, h: (w * vh) / vw };
    if (h) return { w: (h * vw) / vh, h };
    return { w: vw, h: vh };
  }
  return null;
}

export function sniffImage(b: Buffer): Sniff {
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47) return { mime: "image/png", w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length >= 10 && b.toString("latin1", 0, 3) === "GIF") return { mime: "image/gif", w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    const s = jpegSize(b);
    return s ? { mime: "image/jpeg", ...s } : null;
  }
  if (b.length >= 30 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") {
    const chunk = b.toString("latin1", 12, 16);
    if (chunk === "VP8X") return { mime: "image/webp", w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (chunk === "VP8 ") return { mime: "image/webp", w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (chunk === "VP8L") {
      const bits = b.readUInt32LE(21);
      return { mime: "image/webp", w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
    }
    return null;
  }
  const head = b.toString("utf8", 0, Math.min(b.length, 4096));
  if (/<svg\b/i.test(head)) {
    const s = svgSize(b.toString("utf8"));
    return s ? { mime: "image/svg+xml", ...s } : { mime: "image/svg+xml", w: 300, h: 150 };
  }
  return null;
}

// ---------- normalize ----------

const STYLE_ALIASES: Record<string, ImageStyle> = {
  photo: "photo",
  original: "photo",
  normal: "photo",
  plain: "photo",
  color: "photo",
  duotone: "duotone",
  tint: "duotone",
  tinted: "duotone",
  theme: "duotone",
  themed: "duotone",
  mono: "duotone",
  monochrome: "duotone",
  grayscale: "duotone",
  pixel: "pixel",
  pixels: "pixel",
  pixelated: "pixel",
  "pixel-art": "pixel",
  pixelart: "pixel",
  "8bit": "pixel",
  "8-bit": "pixel",
  retro: "pixel",
  mosaic: "pixel",
  "pixel-duotone": "pixel-duotone",
  "duotone-pixel": "pixel-duotone",
};

export function normImage(raw: Record<string, unknown>, c: Msgs, base: { title: string; note: string }, baseDir: string): ImageModel | null {
  const pick = (...keys: string[]) => {
    for (const k of keys) if (typeof raw[k] === "string" && (raw[k] as string).trim()) return (raw[k] as string).trim();
    return null;
  };
  const ref = pick("file", "path", "src", "image", "url");
  if (!ref) {
    c.err(`file: required, an absolute path to a local image like "/tmp/avatar.jpg" (png, jpg, gif, webp or svg).`);
    return null;
  }
  if (/^https?:\/\//i.test(ref)) {
    c.err(`file: remote URLs aren't fetched. Download it first, e.g. curl -sL -o /tmp/image.jpg "${ref}", then pass "file": "/tmp/image.jpg".`);
    return null;
  }
  let buf: Buffer;
  const dataUri = /^data:image\/[\w.+-]+;base64,(.+)$/i.exec(ref);
  if (dataUri) buf = Buffer.from(dataUri[1], "base64");
  else {
    const full = isAbsolute(ref) ? ref : resolve(baseDir, ref);
    try {
      if (statSync(full).size > MAX_BYTES) {
        c.err(`file: ${ref} is over 4 MB. Shrink it first, e.g. magick "${full}" -resize 800x800 /tmp/small.jpg.`);
        return null;
      }
      buf = readFileSync(full);
    } catch {
      c.err(`file: cannot read ${JSON.stringify(ref)} (resolved to ${full}). Use an absolute path to a local image.`);
      return null;
    }
  }
  const s = sniffImage(buf);
  if (!s || !(s.w > 0 && s.h > 0)) {
    c.err(`file: ${ref} is not a png, jpg, gif, webp or svg image (or its size could not be read).`);
    return null;
  }
  if (buf.length > WARN_BYTES) c.warn(`image is ${(buf.length / 1048576).toFixed(1)} MB; the page will be heavy. Consider resizing it.`);

  let style: ImageStyle = "photo";
  const st = pick("style", "effect", "filter", "look", "mode");
  if (st) {
    const k = st.toLowerCase().replace(/[\s_]+/g, "-");
    if (STYLE_ALIASES[k]) style = STYLE_ALIASES[k];
    else c.warn(`style "${st}" unknown; use photo, duotone or pixel. Showed the photo.`);
  }
  if (raw.pixelate === true || raw.pixel === true) style = style === "duotone" ? "pixel-duotone" : "pixel";
  if ((raw.tint === true || raw.duotone === true) && style === "pixel") style = "pixel-duotone";
  else if ((raw.tint === true || raw.duotone === true) && style === "photo") style = "duotone";

  let shape: ImageShape = "rounded";
  const sh = pick("shape", "crop", "mask");
  if (sh) {
    const k = sh.toLowerCase();
    if (/^(circle|round|circular|avatar)$/.test(k)) shape = "circle";
    else if (/^(square|none|sharp|rect)$/.test(k)) shape = "square";
    else if (!/^(rounded|default)$/.test(k)) c.warn(`shape "${sh}" unknown; use rounded, circle or square.`);
  }
  if (raw.avatar === true || raw.circle === true) shape = "circle";

  let width = Math.min(s.w, 712);
  const sz = raw.size ?? (typeof raw.width === "number" && raw.width > 6 ? raw.width : undefined);
  if (typeof sz === "number" && sz > 0) width = Math.min(712, Math.max(24, Math.round(sz)));
  else if (typeof sz === "string") {
    const k = sz.trim().toLowerCase();
    if (SIZES[k]) width = SIZES[k];
    else if (/^\d+(px)?$/.test(k)) width = Math.min(712, Math.max(24, parseInt(k, 10)));
    else c.warn(`size "${sz}" unknown; use small, medium, large, full or a px number.`);
  } else {
    const tall = shape === "circle" ? width : (width * s.h) / s.w;
    if (tall > MAX_H) width = Math.round((MAX_H * (shape === "circle" ? 1 : s.w / s.h)));
    if (shape === "circle" && sz === undefined) width = Math.min(width, 240);
  }

  let pixels = 48;
  const px = raw.pixels ?? raw.grid ?? raw.resolution ?? raw.cells;
  if (px !== undefined) {
    const n = typeof px === "number" ? px : parseInt(String(px), 10);
    if (Number.isFinite(n)) pixels = Math.max(8, Math.min(160, Math.round(n)));
    if (!style.startsWith("pixel")) c.warn(`"pixels" only applies to style "pixel"; ignored.`);
  }
  const alt = pick("alt", "description", "caption") ?? base.title ?? "image";
  const focus = parseFocus(raw.focus ?? raw.focal ?? raw.center ?? raw.anchor ?? raw.position, c);
  const zoom = parseZoom(raw.zoom ?? raw.scale ?? raw.magnify, c);
  const ring = parseRing(raw.ring ?? raw.border ?? raw.outline, c);
  return {
    kind: "image",
    title: base.title,
    note: base.note,
    src: dataUri ? ref : `data:${s.mime};base64,${buf.toString("base64")}`,
    natW: s.w,
    natH: s.h,
    width,
    style,
    shape,
    pixels,
    alt,
    focus,
    zoom,
    ring,
  };
}

const FOCUS_WORDS: Record<string, [number, number]> = {
  center: [0.5, 0.5],
  centre: [0.5, 0.5],
  middle: [0.5, 0.5],
  top: [0.5, 0],
  bottom: [0.5, 1],
  left: [0, 0.5],
  right: [1, 0.5],
  // headshots: eyes sit around 40% down the frame
  face: [0.5, 0.4],
  head: [0.5, 0.35],
  eyes: [0.5, 0.4],
};

function frac(v: unknown): number | null {
  let n = typeof v === "number" ? v : typeof v === "string" ? parseFloat(v) : NaN;
  if (!Number.isFinite(n)) return null;
  if (typeof v === "string" && v.trim().endsWith("%")) n /= 100;
  else if (n > 1) n /= 100; // 0-100 percentages
  return Math.max(0, Math.min(1, n));
}

function parseFocus(v: unknown, c: Msgs): [number, number] {
  if (v === undefined || v === null) return [0.5, 0.5];
  if (Array.isArray(v) && v.length === 2) {
    const x = frac(v[0]);
    const y = frac(v[1]);
    if (x !== null && y !== null) return [x, y];
  } else if (typeof v === "object" && v && "x" in v && "y" in v) {
    const x = frac((v as Record<string, unknown>).x);
    const y = frac((v as Record<string, unknown>).y);
    if (x !== null && y !== null) return [x, y];
  } else if (typeof v === "string") {
    const words = v.toLowerCase().replace(/[-_,]/g, " ").split(/\s+/).filter(Boolean);
    if (words.length === 2 && words.every((w) => /^[\d.]+%?$/.test(w))) return parseFocus(words, c);
    let x = 0.5;
    let y = 0.5;
    let ok = words.length > 0;
    for (const w of words) {
      const f = FOCUS_WORDS[w];
      if (!f) ok = false;
      else if (w === "left" || w === "right") x = f[0];
      else if (w === "top" || w === "bottom") y = f[1];
      else [x, y] = f;
    }
    if (ok) return [x, y];
  }
  c.warn(`focus ${JSON.stringify(v)} unknown; use [x, y] fractions like [0.5, 0.3] (0,0 = top left) or "face", "top", "left". Centered it.`);
  return [0.5, 0.5];
}

function parseZoom(v: unknown, c: Msgs): number {
  if (v === undefined || v === null) return 1;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  if (!Number.isFinite(n) || n <= 0) {
    c.warn(`zoom ${JSON.stringify(v)} unknown; use a number like 1.5. Used 1.`);
    return 1;
  }
  if (n < 1) c.warn(`zoom below 1 would leave gaps; used 1 (zoom only crops in).`);
  if (n > 4) c.warn(`zoom ${n} is past 4; used 4 so the picture stays sharp enough to read.`);
  return Math.max(1, Math.min(4, Math.round(n * 100) / 100));
}

const RING_COLORS: Record<string, string> = {
  true: "var(--border)",
  border: "var(--border)",
  subtle: "var(--border)",
  muted: "var(--border)",
  default: "var(--border)",
  accent: "var(--chart-1)",
  primary: "var(--chart-1)",
  color: "var(--chart-1)",
  theme: "var(--chart-1)",
};

function parseRing(v: unknown, c: Msgs): string {
  if (v === undefined || v === null || v === false || v === "none") return "";
  const k = String(v).trim().toLowerCase();
  if (RING_COLORS[k]) return RING_COLORS[k];
  const m = /^(?:chart-?)?([1-6])$/.exec(k);
  if (m) return `var(--chart-${m[1]})`;
  c.warn(`ring ${JSON.stringify(v)} unknown; use true (subtle border) or "accent". Drew a subtle ring.`);
  return "var(--border)";
}

/** Visible window of the picture, as fractions [x, y, w, h], plus the img box in % of the frame. */
export function cropBox(natW: number, natH: number, ar: number, focus: [number, number], zoom: number) {
  const k = natW / natH / ar; // >1: picture is wider than the frame
  const W = (k >= 1 ? k : 1) * zoom * 100;
  const H = (k >= 1 ? 1 : 1 / k) * zoom * 100;
  const clamp = (v: number, lo: number) => Math.max(lo, Math.min(0, v));
  const L = clamp(50 - focus[0] * W, 100 - W);
  const T = clamp(50 - focus[1] * H, 100 - H);
  return { W, H, L, T, src: [-L / W + 0, -T / H + 0, 100 / W, 100 / H] };
}

// ---------- render ----------

export function renderImage(m: ImageModel, w: number): { body: string; height: number } {
  const dw = Math.min(m.width, w);
  const ar = m.shape === "circle" ? 1 : m.natW / m.natH;
  const dh = Math.round(dw / ar);
  const cls = ["tv-img", m.shape === "circle" ? "tv-circ" : m.shape === "square" ? "tv-sq" : "", m.style.includes("duotone") ? "tv-duo" : "", m.style.startsWith("pixel") ? "tv-px" : ""]
    .filter(Boolean)
    .join(" ");
  const framed = m.zoom !== 1 || Math.abs(m.focus[0] - 0.5) > 0.001 || Math.abs(m.focus[1] - 0.5) > 0.001;
  const box = cropBox(m.natW, m.natH, ar, m.focus, m.zoom);
  const f4 = (v: number) => String(Math.round(v * 10000) / 10000);
  const crop = framed ? ` data-crop="${box.src.map(f4).join(",")}"` : "";
  const px = m.style.startsWith("pixel") ? ` data-px="${m.pixels}" data-ar="${r2(ar)}"${crop}` : "";
  const canvas = m.style.startsWith("pixel") ? `<canvas aria-hidden="true"></canvas>` : "";
  const imgStyle = framed ? ` class="tv-imf" style="width:${r2(box.W)}%;height:${r2(box.H)}%;left:${r2(box.L)}%;top:${r2(box.T)}%"` : "";
  const ringCls = m.ring ? " tv-ring" : "";
  const ringVar = m.ring ? `;--rc:${m.ring}` : "";
  const body =
    `<figure class="${cls}${ringCls}" style="width:${dw}px;aspect-ratio:${m.shape === "circle" ? "1 / 1" : `${m.natW} / ${m.natH}`}${ringVar}"${px}>` +
    `<img src="${m.src}" alt="${esc(m.alt)}" width="${m.natW}" height="${m.natH}"${imgStyle}>${canvas}</figure>`;
  return { body, height: dh };
}
