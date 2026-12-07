// The MCP tool definition and the text we hand back to the model. Kept short
// on purpose: small models copy examples, they do not read essays.

import type { BuildErr, BuildOk } from "./build.ts";

export const INSTRUCTIONS =
  "To show data or a diagram in T3 Code, call viz_build with just the data, then call html_render with the path, height and title it returns. Do not write chart HTML yourself.";

const cell = { anyOf: [{ type: "string" }, { type: "number" }, { type: "null" }] };

export const TOOL = {
  name: "viz_build",
  title: "Build a T3 chart or diagram",
  description: `Turn data into a polished, theme-aware chart or diagram. Describe only the data; colors, layout, sizing and light/dark are automatic. On success, call html_render with the returned path, height and title (no html_preview needed).

Pick kind:
- hbar: compare or rank categories (default for most comparisons)
- bar: 2–12 short categories as columns (2–3 series are grouped)
- line: values over time or ordered steps (3+ points)
- histogram: distribution of raw values. Pass the raw numbers; the tool bins them and marks median and p95
- scatter: relationship between two numbers per item; rows [label, x, y] (+ optional group name)
- heatmap: a grid of values, rows × columns (day × hour, node × metric), or many series whose shapes you want to compare
- image: show a picture from a local file (png, jpg, gif, webp, svg). "style": photo (default), duotone (tinted in the theme color, reads well in light and dark), pixel (pixel-art look, "pixels": 32 = cells across), pixel-duotone. "shape": rounded | circle | square. "size": small | medium | large | full | px. "focus": [x, y] point to keep in frame (0-1, [0,0] = top left) or "face"; "zoom": 1.5 crops closer; "ring": true draws a thin border. Not for data; remote URLs must be downloaded first
- stat-row: 1–6 headline numbers
- table: exact values, many columns (sortable; filter box when >10 rows)
- flow: architecture / pipeline / dependency diagram
- text: a short paragraph or bullets (**bold**, \`code\`, "- " bullets)
- tabs: 2–6 specs as switchable views, each with a "label"
- report: a page of blocks laid out in a grid; charts pair up side by side automatically. Optional block "width": full | two-thirds | half | third
Not supported: pie (drawn as hbar), dual-axis, gantt, sankey, map, 3D. Pick the nearest kind above.

Options (hbar, bar, line):
- "stack": true when series are parts of a total (more than 6 series merge into "Other"); "stack": "percent" for each label's mix as 100%. Stacked line = stacked area.
- "marks": reference lines. {"label":"SLO","value":250} on any chart; on line also {"label":"deploy","at":"12h"} (an x label) and {"label":"outage","from":"30h","to":"33h"} (a shaded band). histogram: any percentile ("p50","p90","p99.9"), "median", "mean", or {"label":"SLO","value":250}.
- "avg": 7 on a one-series line adds a 7-point moving average.
- "file": "/abs/path/data.csv" (or .json) reads the rows from a file instead of pasting them; "columns" then picks columns by header name, histogram "column" picks one.
Let the tool do binning, stacking, percentages, moving averages and outlier handling; do not precompute them.

Rules:
- Values: plain numbers plus one "unit" per chart. Durations like "3m32s", "810ms", "1.2s" are also accepted, and mixed units are converted for you (no need to normalize by hand).
- stat-row: give each tile its own unit, e.g. ["p99 latency", "41 ms", "-12%"] or {"label":"p99","value":41,"unit":"ms","change":"-12%"}. Whether up or down is good is guessed from the label; override per tile with "good":"up"|"down"|"neutral".
- tabs and report blocks are full specs with their own "kind" (tabs also need "label"). They cannot contain a report.
- flow: nodes are created from edge names. Use "nodes" only to set a label or tone; each node "id" must match the name used in edges exactly.

Examples:
{"kind":"hbar","title":"p99 LIST latency","unit":"ms","rows":[["pods",41],["configmaps",12],["leases",3]]}
{"kind":"line","title":"Memory during soak","unit":"MiB","columns":["hour","apiserver","etcd"],"rows":[["0h",210,180],["6h",232,184],["12h",240,190]]}
{"kind":"bar","title":"Spend by service","unit":"$","stack":true,"columns":["month","compute","storage","network"],"rows":[["Jan",4147,2100,1500],["Feb",4425,2190,1540]],"marks":[{"label":"budget","value":9000}]}
{"kind":"histogram","title":"Request latency","unit":"ms","values":[41,38,52,47,120,44,39,61]}
{"kind":"scatter","title":"CPU vs p99","xUnit":"%","yUnit":"ms","columns":["node","cpu","p99"],"rows":[["mini-01",41,120],["mini-02",12,64]]}
{"kind":"heatmap","title":"Errors by hour","columns":["day","00h","01h","02h"],"rows":[["Mon",4,2,1],["Tue",3,2,1]]}
{"kind":"image","title":"Team avatar","file":"/tmp/avatar.jpg","shape":"circle","focus":"face","zoom":1.4,"ring":true}
{"kind":"stat-row","title":"Release gate","rows":[["Conformance","462/462"],["p99 latency","41 ms","-12%"],["Restarts",0]]}
{"kind":"table","title":"Nodes","columns":["node","cpu %","pods"],"rows":[["mini-01",41,22],["mini-02",12,9]]}
{"kind":"flow","title":"Write path","edges":["kubectl -> apiserver","apiserver -> etcd: txn","apiserver -> watch cache"]}
{"kind":"tabs","title":"Latency","tabs":[{"label":"p99","kind":"hbar","unit":"ms","rows":[["pods",41]]},{"label":"Requests","kind":"table","columns":["verb","ms"],"rows":[["LIST",412]]}]}
{"kind":"report","title":"Soak report","blocks":["24h soak, **all gates green**.",{"kind":"stat-row","rows":[["p99","41 ms","-12%"]]},{"kind":"line","title":"RSS","unit":"MiB","rows":[["0h",210],["12h",240],["24h",248]]},{"kind":"hbar","title":"Errors","rows":[["apiserver",4],["kubelet",1]]}]}`,
  inputSchema: {
    type: "object",
    properties: {
      kind: {
        type: "string",
        enum: ["hbar", "bar", "line", "histogram", "scatter", "heatmap", "image", "stat-row", "table", "flow", "text", "tabs", "report"],
      },
      title: { type: "string", description: "Short title. Also pass it to html_render." },
      unit: { type: "string", description: "Unit for all values, e.g. ms, %, MiB, $. Keep numbers plain." },
      columns: {
        type: "array",
        items: { type: "string" },
        description: "Header names. First names the label column, the rest name each series. Optional for one series.",
      },
      rows: {
        type: "array",
        items: { type: "array", items: cell },
        description: "Charts: [label, value, ...]. stat-row: [label, value, change?]. table: one array per row.",
      },
      highlight: { type: "string", description: "Optional label, series or point name to emphasize." },
      stack: { anyOf: [{ type: "boolean" }, { type: "string", enum: ["percent"] }], description: "hbar/bar/line: true = stacked parts of a total; \"percent\" = 100% mix." },
      marks: {
        type: "array",
        description: 'Reference marks: {"label","value"} lines; line also {"label","at"} events and {"label","from","to"} bands; histogram also "p50","p95","median".',
      },
      avg: { type: "number", description: "line (one series): moving-average window, e.g. 7." },
      values: { type: "array", description: "histogram: the raw numbers to bin." },
      file: { type: "string", description: "Absolute path: a .csv/.json file to read rows from, or the picture for kind image." },
      style: { type: "string", enum: ["photo", "duotone", "pixel", "pixel-duotone"], description: "image: how to draw the picture." },
      shape: { type: "string", enum: ["rounded", "circle", "square"], description: "image: crop shape (circle for avatars)." },
      size: { anyOf: [{ type: "string", enum: ["small", "medium", "large", "full"] }, { type: "number" }], description: "image: display width." },
      pixels: { type: "number", description: "image with style pixel: cells across, 8-160 (default 48)." },
      alt: { type: "string", description: "image: alt text." },
      focus: { anyOf: [{ type: "array", items: { type: "number" } }, { type: "string" }], description: "image: [x, y] fractions to keep centered (0-1), or face | top | bottom | left | right." },
      zoom: { type: "number", description: "image: 1-4, crops in around focus (default 1)." },
      ring: { anyOf: [{ type: "boolean" }, { type: "string", enum: ["border", "accent"] }], description: "image: thin border inside the edge." },
      column: { type: "string", description: "histogram with file: which column holds the values." },
      xUnit: { type: "string", description: "scatter: unit of x." },
      yUnit: { type: "string", description: "scatter: unit of y." },
      note: { type: "string", description: "Optional one line under the chart: source, conditions, caveats." },
      good: { type: "string", enum: ["up", "down", "neutral"], description: "stat-row: override for all tiles (normally guessed per tile from its label)." },
      order: { type: "string", enum: ["desc", "data"], description: "hbar: desc (default) sorts by value; data keeps row order." },
      edges: {
        type: "array",
        items: { type: "string" },
        description: 'flow: "from -> to" or "from -> to: label". Nodes are created from edges.',
      },
      nodes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            label: { type: "string" },
            tone: { type: "string", enum: ["default", "primary", "success", "warning", "destructive", "muted"] },
          },
          required: ["id"],
        },
        description: "flow, optional: only to set a display label or tone on a node.",
      },
      direction: { type: "string", enum: ["auto", "right", "down"], description: "flow: layout direction (auto by default)." },
      text: { type: "string", description: "text: the paragraph(s)." },
      search: { type: "boolean", description: "table: force the filter box on/off." },
      tabs: { type: "array", items: { type: "object" }, description: 'tabs: specs, each with a "label", e.g. [{"label":"p99","kind":"hbar","rows":[...]}]' },
      blocks: { type: "array", items: { type: "object" }, description: "report: specs (or plain strings for text), each may set width." },
    },
    required: ["kind"],
  },
};

const EXAMPLE: Record<string, string> = {
  hbar: `{"kind":"hbar","title":"p99 LIST latency","unit":"ms","rows":[["pods",41],["leases",3]]}`,
  bar: `{"kind":"bar","title":"Spend","unit":"$","stack":true,"columns":["month","compute","storage"],"rows":[["Jan",4147,2100],["Feb",4425,2190]]}`,
  histogram: `{"kind":"histogram","title":"Latency","unit":"ms","values":[41,38,52,47,120,44],"marks":["p50","p95"]}`,
  scatter: `{"kind":"scatter","title":"CPU vs p99","xUnit":"%","yUnit":"ms","columns":["node","cpu","p99"],"rows":[["mini-01",41,120],["mini-02",12,64]]}`,
  image: `{"kind":"image","title":"Avatar","file":"/tmp/avatar.jpg","shape":"circle","style":"pixel","pixels":32}`,
  heatmap: `{"kind":"heatmap","title":"Errors by hour","columns":["day","00h","01h"],"rows":[["Mon",4,2],["Tue",3,2]]}`,
  line: `{"kind":"line","title":"RSS","unit":"MiB","columns":["hour","apiserver","etcd"],"rows":[["0h",210,180],["6h",232,184],["12h",240,190]]}`,
  "stat-row": `{"kind":"stat-row","title":"Gate","rows":[["Conformance","462/462"],["p99",41,"-12%"]]}`,
  table: `{"kind":"table","title":"Nodes","columns":["node","cpu %"],"rows":[["mini-01",41],["mini-02",12]]}`,
  flow: `{"kind":"flow","title":"Write path","edges":["kubectl -> apiserver","apiserver -> etcd: txn"]}`,
  text: `{"kind":"text","text":"24h soak, **all gates green**.\\n- no restarts"}`,
  tabs: `{"kind":"tabs","title":"Latency","tabs":[{"label":"p99","kind":"hbar","rows":[["pods",41]]},{"label":"p50","kind":"hbar","rows":[["pods",8]]}]}`,
  report: `{"kind":"report","title":"Soak","blocks":["Summary text",{"kind":"hbar","title":"Errors","rows":[["apiserver",4]]}]}`,
};

export function okText(r: BuildOk): string {
  const call = JSON.stringify({ path: r.path, height: r.height, title: r.title });
  const lines = [`Built ${r.kind}. Now call html_render with ${call}`];
  if (r.warnings.length) lines.push(`Auto-fixed (no action needed unless wrong):\n- ${r.warnings.join("\n- ")}`);
  return lines.join("\n");
}

export function errText(r: BuildErr, args: unknown): string {
  const kind = args && typeof args === "object" ? String((args as Record<string, unknown>).kind ?? "") : "";
  const ex = EXAMPLE[kind] ?? EXAMPLE.hbar;
  return `Not built. Fix these and call viz_build again:\n- ${r.errors.join("\n- ")}\nValid example: ${ex}`;
}
