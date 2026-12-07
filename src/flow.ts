// Layered (Sugiyama-style) flow diagram: cycle breaking, longest-path
// layering, dummy nodes for long edges, barycenter ordering, then static SVG.

import { esc, r2, textWidth } from "./format.ts";
import type { FlowModel } from "./spec.ts";
import type { Rendered } from "./charts.ts";

const FRAME_W = 712;
const PAD_X = 14;
const LINE_H = 17;
const MIN_W = 64;
const MAX_W = 220;
const CROSS_GAP = 16;
const DUMMY = 8;
const PAD = 8;

function wrapLabel(label: string): string[] {
  const limit = MAX_W - 2 * PAD_X;
  if (textWidth(label) <= limit) return [label];
  const fit = (s: string) => {
    let t = s;
    while (t.length > 1 && textWidth(t + "…") > limit) t = t.slice(0, -1);
    return t.trimEnd() + "…";
  };
  const words = label.split(/\s+/);
  let a = "";
  let i = 0;
  for (; i < words.length; i++) {
    const t = a ? `${a} ${words[i]}` : words[i];
    if (textWidth(t) > limit && a) break;
    a = t;
  }
  if (textWidth(a) > limit) a = fit(a);
  let b = words.slice(i).join(" ");
  if (!b) return [a];
  if (textWidth(b) > limit) b = fit(b);
  return [a, b];
}

interface Vert {
  real: boolean;
  layer: number;
  w: number;
  h: number;
  lines: string[];
  /** Dummy that carries its edge's label: reserve room for the text. */
  labelW: number;
}

export function renderFlow(m: FlowModel, uid: string, frameW = FRAME_W, warn: (msg: string) => void = () => {}): Rendered {
  const n = m.nodes.length;
  const E = m.edges;
  const out: number[][] = Array.from({ length: n }, () => []);
  E.forEach((e, i) => out[e.from].push(i));

  // 1. break cycles with a DFS in declaration order
  const back = new Set<number>();
  const state = new Uint8Array(n);
  const dfs = (v: number): void => {
    state[v] = 1;
    for (const ei of out[v]) {
      const w = E[ei].to;
      if (state[w] === 1) back.add(ei);
      else if (state[w] === 0) dfs(w);
    }
    state[v] = 2;
  };
  // DFS roots: true sources first, then nodes in the order they first appear in edges,
  // so cycles break at the edge that points "backwards" in the author's story.
  const firstSeen = new Array<number>(n).fill(Infinity);
  E.forEach((e, i) => {
    firstSeen[e.from] = Math.min(firstSeen[e.from], 2 * i);
    firstSeen[e.to] = Math.min(firstSeen[e.to], 2 * i + 1);
  });
  const hasIn = new Array<boolean>(n).fill(false);
  E.forEach((e) => (hasIn[e.to] = true));
  const roots = [...Array(n).keys()].sort((a, b) => Number(hasIn[a]) - Number(hasIn[b]) || firstSeen[a] - firstSeen[b]);
  for (const v of roots) if (!state[v]) dfs(v);
  // Lay out back edges reversed (graph becomes acyclic), draw them with the arrow flipped.
  const D = E.map((e, i) => (back.has(i) ? { ...e, from: e.to, to: e.from } : e));
  for (const o of out) o.length = 0;
  D.forEach((e, i) => out[e.from].push(i));

  // 2. longest-path layering, then pull pure sources next to their targets
  const indeg = new Array<number>(n).fill(0);
  D.forEach((e) => indeg[e.to]++);
  const isSource = indeg.map((d) => d === 0);
  const layer = new Array<number>(n).fill(0);
  const queue: number[] = [];
  for (let v = 0; v < n; v++) if (indeg[v] === 0) queue.push(v);
  while (queue.length) {
    const v = queue.shift() as number;
    for (const ei of out[v]) {
      const w = D[ei].to;
      layer[w] = Math.max(layer[w], layer[v] + 1);
      if (--indeg[w] === 0) queue.push(w);
    }
  }
  for (let v = 0; v < n; v++) {
    if (!isSource[v]) continue;
    const targets = out[v].map((ei) => layer[D[ei].to]);
    if (targets.length) layer[v] = Math.max(layer[v], Math.min(...targets) - 1);
  }

  // 3. expanded graph with dummy vertices on long edges
  const verts: Vert[] = m.nodes.map((nd, v) => {
    const lines = wrapLabel(nd.label);
    const w = Math.min(MAX_W, Math.max(MIN_W, Math.ceil(Math.max(...lines.map((l) => textWidth(l))) + 2 * PAD_X)));
    return { real: true, layer: layer[v], w, h: lines.length === 1 ? 36 : 36 + LINE_H, lines, labelW: 0 };
  });
  const succ: number[][] = Array.from({ length: n }, () => []);
  const pred: number[][] = Array.from({ length: n }, () => []);
  const link = (a: number, b: number) => {
    succ[a].push(b);
    pred[b].push(a);
  };
  const chains = new Map<number, number[]>();
  D.forEach((e, i) => {
    const chain = [e.from];
    let prev = e.from;
    const midLayer = layer[e.from] + 1 + Math.floor((layer[e.to] - layer[e.from] - 2) / 2);
    for (let l = layer[e.from] + 1; l < layer[e.to]; l++) {
      const labelW = e.label && l === midLayer ? Math.ceil(textWidth(e.label, 11)) + 8 : 0;
      const d = verts.push({ real: false, layer: l, w: 0, h: 0, lines: [], labelW }) - 1;
      succ.push([]);
      pred.push([]);
      link(prev, d);
      chain.push(d);
      prev = d;
    }
    link(prev, e.to);
    chain.push(e.to);
    chains.set(i, chain);
  });

  // 4. order within layers by barycenter sweeps
  const L = Math.max(...verts.map((v) => v.layer)) + 1;
  const layers: number[][] = Array.from({ length: L }, () => []);
  verts.forEach((v, i) => layers[v.layer].push(i));
  const pos = new Array<number>(verts.length).fill(0);
  const setPos = (ls: number[]) => ls.forEach((v, i) => (pos[v] = i));
  layers.forEach(setPos);
  const bary = (ns: number[]) => (ns.length ? ns.reduce((s, x) => s + pos[x], 0) / ns.length : null);
  for (let it = 0; it < 4; it++) {
    for (let l = 1; l < L; l++) {
      const key = new Map(layers[l].map((v) => [v, bary(pred[v]) ?? pos[v]]));
      layers[l].sort((a, b) => (key.get(a) as number) - (key.get(b) as number));
      setPos(layers[l]);
    }
    for (let l = L - 2; l >= 0; l--) {
      const key = new Map(layers[l].map((v) => [v, bary(succ[v]) ?? pos[v]]));
      layers[l].sort((a, b) => (key.get(a) as number) - (key.get(b) as number));
      setPos(layers[l]);
    }
  }

  const labelW = Math.max(0, ...E.map((e) => (e.label ? textWidth(e.label, 11) : 0)));
  // horizontal gap after each layer only grows for labels that actually sit in that gap
  const gapLabel = new Array<number>(Math.max(...layer) + 1).fill(0);
  D.forEach((e) => {
    if (e.label && layer[e.to] === layer[e.from] + 1) {
      gapLabel[layer[e.from]] = Math.max(gapLabel[layer[e.from]], textWidth(e.label, 11));
    }
  });

  // 5. coordinates for a direction
  const place = (dir: "right" | "down") => {
    const xs = new Array<number>(verts.length).fill(0);
    const ys = new Array<number>(verts.length).fill(0);
    const ww = (v: number) =>
      verts[v].real ? verts[v].w : dir === "down" ? Math.max(DUMMY, verts[v].labelW) : verts[v].labelW;
    const hh = (v: number) => (verts[v].real ? verts[v].h : dir === "right" ? (verts[v].labelW ? 16 : DUMMY) : 0);
    const layerLo: number[] = [];
    const layerHi: number[] = [];
    let W: number;
    let H: number;
    if (dir === "right") {
      const gapAt = (l: number) => Math.max(56, (gapLabel[l] ?? 0) + 28);
      const lw = layers.map((ls) => Math.max(0, ...ls.map(ww)));
      const lh = layers.map((ls) => ls.reduce((s, v) => s + hh(v), 0) + CROSS_GAP * (ls.length - 1));
      const inner = Math.max(...lh);
      let x = PAD;
      layers.forEach((ls, l) => {
        let y = PAD + (inner - lh[l]) / 2;
        for (const v of ls) {
          xs[v] = x + (lw[l] - ww(v)) / 2;
          ys[v] = y;
          y += hh(v) + CROSS_GAP;
        }
        layerLo.push(x);
        layerHi.push(x + lw[l]);
        x += lw[l] + (l < layers.length - 1 ? gapAt(l) : 0);
      });
      W = x + PAD;
      H = inner + 2 * PAD;
    } else {
      const gap = Math.max(44, labelW ? 48 : 0);
      const lh = layers.map((ls) => Math.max(0, ...ls.map(hh)));
      const lw = layers.map((ls) => ls.reduce((s, v) => s + ww(v), 0) + 20 * (ls.length - 1));
      const inner = Math.max(...lw);
      let y = PAD;
      layers.forEach((ls, l) => {
        let x = PAD + (inner - lw[l]) / 2;
        for (const v of ls) {
          ys[v] = y + (lh[l] - hh(v)) / 2;
          xs[v] = x;
          x += ww(v) + 20;
        }
        layerLo.push(y);
        layerHi.push(y + lh[l]);
        y += lh[l] + gap;
      });
      H = y - gap + PAD;
      W = inner + 2 * PAD;
    }
    return { xs, ys, ww, hh, W, H, layerLo, layerHi, dir };
  };

  const R = place("right");
  const Dn = place("down");
  const sR = Math.min(1, frameW / R.W);
  const sD = Math.min(1, frameW / Dn.W);
  let P = sD > sR + 0.05 ? Dn : R;
  if (m.direction !== "auto") {
    // honour the requested direction unless it would shrink text well below readable size
    const want = m.direction === "down" ? Dn : R;
    const sWant = m.direction === "down" ? sD : sR;
    const sOther = m.direction === "down" ? sR : sD;
    P = want;
    if (sWant < 0.8 && sOther > sWant + 0.15) {
      P = m.direction === "down" ? R : Dn;
      warn(
        `direction "${m.direction}" would shrink the diagram to ${Math.round(sWant * 100)}%; laid it out ${P.dir} instead (${Math.round(sOther * 100)}%).`,
      );
    }
  }
  const { xs, ys, ww, hh, W, H, layerLo, layerHi, dir } = P;
  const right = dir === "right";
  const cx = (v: number) => xs[v] + ww(v) / 2;
  const cy = (v: number) => ys[v] + hh(v) / 2;

  // 6. port offsets so fan-in/fan-out edges don't stack on one point
  const srcOff = new Map<number, number>();
  const dstOff = new Map<number, number>();
  const cross = (v: number) => (right ? cy(v) : cx(v));
  for (let v = 0; v < n; v++) {
    const outs = [...chains.entries()].filter(([i]) => D[i].from === v).map(([i, ch]) => ({ i, next: ch[1] }));
    const ins = [...chains.entries()].filter(([i]) => D[i].to === v).map(([i, ch]) => ({ i, next: ch[ch.length - 2] }));
    for (const [list, map] of [
      [outs, srcOff],
      [ins, dstOff],
    ] as const) {
      list.sort((a, b) => cross(a.next) - cross(b.next));
      const side = (right ? hh(v) : ww(v)) * 0.6;
      const spacing = list.length > 1 ? Math.min(12, side / (list.length - 1)) : 0;
      list.forEach((e, k) => map.set(e.i, (k - (list.length - 1) / 2) * spacing));
    }
  }

  // 7. edge paths
  const curve = (ax: number, ay: number, bx: number, by: number) => {
    if (right) {
      const c = Math.max(16, (bx - ax) / 2);
      return `C${r2(ax + c)},${r2(ay)} ${r2(bx - c)},${r2(by)} ${r2(bx)},${r2(by)}`;
    }
    const c = Math.max(16, (by - ay) / 2);
    return `C${r2(ax)},${r2(ay + c)} ${r2(bx)},${r2(by - c)} ${r2(bx)},${r2(by)}`;
  };
  const paths: string[] = [];
  const labels: string[] = [];
  D.forEach((e, i) => {
    const chain = chains.get(i) as number[];
    const so = srcOff.get(i) ?? 0;
    const doff = dstOff.get(i) ?? 0;
    let ax = right ? xs[e.from] + ww(e.from) : cx(e.from) + so;
    let ay = right ? cy(e.from) + so : ys[e.from] + hh(e.from);
    const start = [ax, ay];
    let d = `M${r2(ax)},${r2(ay)}`;
    let mid: [number, number] | null = null;
    const dummies = chain.slice(1, -1);
    // long edges: label sits on the middle dummy's reserved slot, away from fan-outs
    if (dummies.length) {
      const md = dummies[Math.floor((dummies.length - 1) / 2)];
      mid = [cx(md), cy(md)];
    }
    for (const dv of dummies) {
      const l = verts[dv].layer;
      const [bx, by] = right ? [layerLo[l], cy(dv)] : [cx(dv), layerLo[l]];
      d += curve(ax, ay, bx, by);
      [ax, ay] = right ? [layerHi[l], cy(dv)] : [cx(dv), layerHi[l]];
      d += `L${r2(ax)},${r2(ay)}`;
    }
    const bx = right ? xs[e.to] - 1 : cx(e.to) + doff;
    const by = right ? cy(e.to) + doff : ys[e.to] - 1;
    d += curve(ax, ay, bx, by);
    mid ??= [(start[0] + bx) / 2, (start[1] + by) / 2];
    // back edges were laid out reversed: dash them and put the arrow at the path start
    const isBack = back.has(i);
    paths.push(
      `<path class="tv-e${isBack ? " tv-back" : ""}" d="${d}" ${isBack ? "marker-start" : "marker-end"}="url(#tv-ah-${uid})"/>`,
    );
    if (e.label) {
      // two labeled edges between the same pair (a <-> b): push labels apart to either side
      const twin = D.findIndex((o, j) => j !== i && o.label && o.from === e.from && o.to === e.to);
      if (twin >= 0) {
        const side = (srcOff.get(i) ?? 0) >= (srcOff.get(twin) ?? 0) ? 1 : -1;
        const shift = textWidth(e.label, 11) / 2 + 8;
        mid = right ? [mid[0], mid[1] + side * 9] : [mid[0] + side * shift, mid[1]];
      }
      labels.push(`<text class="tv-el" x="${r2(mid[0])}" y="${r2(mid[1])}">${esc(e.label)}</text>`);
    }
  });

  // 8. nodes
  const nodes = m.nodes.map((nd, v) => {
    const x = xs[v];
    const y = ys[v];
    const { w, h, lines } = verts[v];
    const t = lines
      .map((ln, i) => `<tspan x="${r2(x + w / 2)}" y="${r2(y + h / 2 + (i - (lines.length - 1) / 2) * LINE_H)}">${esc(ln)}</tspan>`)
      .join("");
    return `<g class="tv-n tv-n-${nd.tone}"><title>${esc(nd.label)}</title><rect x="${r2(x)}" y="${r2(y)}" width="${w}" height="${h}" rx="8"/><text>${t}</text></g>`;
  });

  const Wc = Math.ceil(W);
  const Hc = Math.ceil(H);
  const body =
    `<svg class="tv-flow" viewBox="0 0 ${Wc} ${Hc}" width="${Wc}" height="${Hc}" role="img" aria-label="${esc(m.title)}">` +
    `<defs><marker id="tv-ah-${uid}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="tv-ah" d="M0,1L9,5L0,9z"/></marker></defs>` +
    paths.join("") +
    nodes.join("") +
    labels.join("") +
    `</svg>`;
  const scale = Math.min(1, frameW / Wc);
  return { body, height: Math.ceil(Hc * scale) };
}
