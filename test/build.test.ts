import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { build } from "../src/build.ts";
import { RUNTIME } from "../src/page.ts";
import { coerceNum, normalize } from "../src/spec.ts";

const EX = new URL("../examples/", import.meta.url).pathname;
const examples = readdirSync(EX).filter((f) => f.endsWith(".json"));
const quiet = { write: false } as const;

// ---------- T3 html_render contract lint ----------

test("every example builds and obeys the html_render contract", () => {
  for (const f of examples) {
    const r = build(JSON.parse(readFileSync(join(EX, f), "utf8")), { ...quiet, baseDir: EX });
    assert.ok(r.ok, `${f}: ${!r.ok && r.errors.join("; ")}`);
    if (!r.ok) continue;
    const { html } = r;
    assert.doesNotMatch(html, /#[0-9a-f]{3,8}\b(?![-\w])/i, `${f}: hardcoded hex color`);
    assert.doesNotMatch(html, /\brgba?\(/i, `${f}: hardcoded rgb color`);
    assert.doesNotMatch(html, /\d+vh\b/, `${f}: vh units`);
    assert.doesNotMatch(html, /(?:^|[{};])\s*(?:html|body)[^{]*\{[^}]*background/i, `${f}: page background`);
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    assert.ok(scripts.every((sc) => sc === RUNTIME), `${f}: only the fixed runtime may be scripted`);
    assert.ok(r.height >= 80 && r.height <= 2000, `${f}: height ${r.height} out of range`);
  }
});

test("user text is escaped", () => {
  const r = build({ kind: "hbar", title: "<script>x</script>", rows: [["<b>pods</b>", 1]] }, quiet);
  assert.ok(r.ok);
  assert.doesNotMatch(r.html, /<script>x|<b>pods/);
});

// ---------- coercion ----------

test("coerces the number strings small models write", () => {
  assert.deepEqual(coerceNum("1,204"), { ok: true, num: 1204, unit: "" });
  assert.deepEqual(coerceNum("12ms"), { ok: true, num: 12, unit: "ms" });
  assert.deepEqual(coerceNum("45%"), { ok: true, num: 45, unit: "%" });
  assert.deepEqual(coerceNum("$3.50"), { ok: true, num: 3.5, unit: "$" });
  assert.deepEqual(coerceNum("2.5k"), { ok: true, num: 2500, unit: "" });
  assert.deepEqual(coerceNum("n/a"), { ok: true, num: null, unit: "" });
  assert.equal(coerceNum("462/462").ok, false);
  assert.equal(coerceNum("fast").ok, false);
});

test("infers a shared unit from suffixed values", () => {
  const n = normalize({ kind: "hbar", title: "t", rows: [["a", "12ms"], ["b", "3 ms"]] });
  assert.ok(n.ok && n.model.kind === "hbar" && n.model.unit === "ms");
});

// ---------- repair-oriented errors ----------

test("row length mismatch names the row and the fix", () => {
  const n = normalize({ kind: "line", title: "t", columns: ["x", "a", "b"], rows: [["1", 1, 2], ["2", 3]] });
  assert.ok(!n.ok);
  assert.match(n.errors[0], /rows\[1\]: has 1 value\(s\), expected 2\. Make it \[label, a, b\]/);
});

test("non-numeric value tells the model where the unit goes", () => {
  const n = normalize({ kind: "hbar", title: "t", rows: [["a", "fast"]] });
  assert.ok(!n.ok);
  assert.match(n.errors[0], /rows\[0\]\[1\].*put the unit in "unit"/);
});

test("unknown kind lists valid kinds", () => {
  const n = normalize({ kind: "spiral", rows: [["a", 1]] });
  assert.ok(!n.ok);
  assert.match(n.errors[0], /hbar, bar, line, histogram, scatter, heatmap, image, stat-row, table, flow/);
});

test("error list is capped", () => {
  const rows = Array.from({ length: 30 }, (_, i) => [`r${i}`, "x"]);
  const n = normalize({ kind: "hbar", title: "t", rows });
  assert.ok(!n.ok);
  assert.equal(n.errors.length, 9);
});

// ---------- design decisions made for the model ----------

test("bar with long labels becomes hbar, sorted desc", () => {
  const n = normalize({ kind: "bar", title: "t", rows: [["short", 1], ["a-much-longer-label", 5], ["mid", 3]] });
  assert.ok(n.ok && n.model.kind === "hbar");
  assert.deepEqual(n.ok && n.model.kind === "hbar" && n.model.labels, ["a-much-longer-label", "mid", "short"]);
});

test("hbar keeps time-like order", () => {
  const n = normalize({ kind: "hbar", title: "t", rows: [["Mon", 1], ["Tue", 5], ["Wed", 3]] });
  assert.ok(n.ok && n.model.kind === "hbar");
  assert.deepEqual(n.ok && n.model.kind === "hbar" && n.model.labels, ["Mon", "Tue", "Wed"]);
});

test("small multi-series bar stays grouped; long ordered one becomes line", () => {
  const g = normalize({ kind: "bar", title: "t", columns: ["day", "a", "b"], rows: [["Mon", 1, 2], ["Tue", 2, 3], ["Wed", 3, 1]] });
  assert.ok(g.ok && g.model.kind === "bar" && g.model.series.length === 2);
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "Mon2", "Tue2"].map((d, i) => [`day ${i + 1}`, i, i + 1]);
  const n = normalize({ kind: "bar", title: "t", columns: ["day", "a", "b"], rows: days });
  assert.ok(n.ok && n.model.kind === "line");
});

test("line with 2 points becomes bar", () => {
  const n = normalize({ kind: "line", title: "t", rows: [["a", 1], ["b", 2]] });
  assert.ok(n.ok && n.model.kind === "bar");
});

test("accepts object maps, object rows and chart.js shapes", () => {
  assert.ok(normalize({ kind: "hbar", title: "t", data: { a: 1, b: 2 } }).ok);
  assert.ok(normalize({ kind: "hbar", title: "t", rows: [{ k: "a", v: 1 }, { k: "b", v: 2 }] }).ok);
  const cj = normalize({ kind: "line", title: "t", labels: ["1", "2", "3"], datasets: [{ label: "x", data: [1, 2, 3] }] });
  assert.ok(cj.ok && cj.model.kind === "line" && cj.model.series[0].name === "x");
});

// ---------- flow ----------

test("flow parses chained arrows and labels, breaks cycles", () => {
  const n = normalize({ kind: "flow", title: "t", edges: ["a -> b -> c: go", "c -> a"] });
  assert.ok(n.ok && n.model.kind === "flow");
  if (!n.ok || n.model.kind !== "flow") return;
  assert.equal(n.model.nodes.length, 3);
  assert.deepEqual(n.model.edges.map((e) => e.label), ["", "go", ""]);
  const r = build({ kind: "flow", title: "t", edges: ["a -> b -> c", "c -> a"] }, quiet);
  assert.ok(r.ok && r.html.includes("tv-back"));
});

test("flow kind is inferred from edges", () => {
  assert.ok(normalize({ title: "t", edges: ["a -> b"] }).ok);
});

// ---------- round-2 fixes ----------

test("compound durations parse to seconds and display as m/s", () => {
  assert.deepEqual(coerceNum("3m32s"), { ok: true, num: 212, unit: "s" });
  assert.deepEqual(coerceNum("1h 5m"), { ok: true, num: 3900, unit: "s" });
  const r = build({ kind: "hbar", title: "t", rows: [["a", "3m32s"], ["b", "14s"]] }, quiet);
  assert.ok(r.ok && r.html.includes("3m 32s") && r.html.includes("14"));
});

test("mixed ms/s values are normalized to one unit", () => {
  const n = normalize({ kind: "hbar", title: "t", rows: [["p50", "120ms"], ["p99", "1.2s"]] });
  assert.ok(n.ok && n.model.kind === "hbar");
  if (!n.ok || n.model.kind !== "hbar") return;
  assert.equal(n.model.unit, "ms");
  assert.deepEqual(n.model.series[0].values, [1200, 120]);
});

test("stat tiles: per-row unit and good, inferred direction from label", () => {
  const n = normalize({
    kind: "stat-row",
    title: "t",
    rows: [
      { label: "p99 latency", value: 41, unit: "ms", change: "-12%" },
      ["Throughput", "1.2k rps", "+8%"],
      { label: "Budget", value: 10, change: "+5%", good: "down" },
      ["Deploys", 14, "+2"],
    ],
  });
  assert.ok(n.ok && n.model.kind === "stat-row");
  if (!n.ok || n.model.kind !== "stat-row") return;
  assert.deepEqual(n.model.stats.map((s) => s.good), ["down", "up", "down", null]);
  assert.equal(n.model.stats[0].value, "41\u202fms");
});

test("pie becomes hbar with an explanation; scatter gets a nearest option", () => {
  const p = normalize({ kind: "pie", title: "t", rows: [["a", 1], ["b", 2]] });
  assert.ok(p.ok && p.model.kind === "hbar" && p.warnings.some((w) => /pie charts aren't supported/.test(w)));
  const s = normalize({ kind: "radar", title: "t", rows: [["a", 1]] });
  assert.ok(!s.ok && /isn't supported\. Nearest option: hbar/.test(s.errors[0]));
});

// ---------- composite kinds ----------

test("report auto-pairs adjacent charts and keeps others full width", () => {
  const n = normalize({
    kind: "report",
    title: "r",
    blocks: [
      "Intro **text**",
      { kind: "stat-row", rows: [["a", 1]] },
      { kind: "hbar", rows: [["a", 1]] },
      { kind: "line", rows: [["1", 1], ["2", 2], ["3", 3]] },
      { kind: "hbar", rows: [["a", 1]] },
    ],
  });
  assert.ok(n.ok && n.model.kind === "report");
  if (!n.ok || n.model.kind !== "report") return;
  assert.deepEqual(n.model.blocks.map((b) => b.span), [6, 6, 3, 3, 6]);
});

test("nested errors carry the block path", () => {
  const n = normalize({ kind: "report", title: "r", blocks: [{ kind: "hbar", rows: [["a", 1]] }, { kind: "line", rows: [["a", "x"]] }] });
  assert.ok(!n.ok);
  assert.match(n.errors[0], /^blocks\[1\]\.rows\[0\]\[1\]/);
});

test("reports cannot nest", () => {
  const n = normalize({ kind: "report", title: "r", blocks: [{ kind: "report", blocks: ["x"] }] });
  assert.ok(!n.ok);
  assert.match(n.errors[0], /cannot be nested/);
});

test("tabs need 2+ specs and render CSS-only radios", () => {
  assert.ok(!normalize({ kind: "tabs", title: "t", tabs: [{ kind: "hbar", rows: [["a", 1]] }] }).ok);
  const r = build(
    { kind: "tabs", title: "t", tabs: [{ label: "A", kind: "hbar", rows: [["a", 1]] }, { label: "B", kind: "text", text: "hi" }] },
    quiet,
  );
  assert.ok(r.ok);
  assert.equal((r.html.match(/type="radio"/g) ?? []).length, 2);
  assert.doesNotMatch(r.html, /<script/);
});

test("tables get the sort/filter runtime only when needed", () => {
  const small = build({ kind: "table", title: "t", sortable: false, rows: [["a", 1]] }, quiet);
  assert.ok(small.ok && !small.html.includes("<script"));
  const big = build({ kind: "table", title: "t", columns: ["k", "v"], rows: Array.from({ length: 12 }, (_, i) => [`r${i}`, i]) }, quiet);
  assert.ok(big.ok && big.html.includes("data-sort") && big.html.includes('class="tv-q"'));
});

// ---------- MCP stdio server ----------

test("MCP server: initialize, tools/list, tools/call", async () => {
  const srv = spawn(process.execPath, [new URL("../src/server.ts", import.meta.url).pathname], {
    env: { ...process.env, T3_VIZ_OUT_DIR: join(process.env.TMPDIR ?? "/tmp", "t3-viz-test") },
  });
  const lines: Record<string, unknown>[] = [];
  let buf = "";
  const waitFor = (n: number) =>
    new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error("timeout")), 5000);
      const check = () => {
        if (lines.length >= n) {
          clearTimeout(t);
          res();
        }
      };
      srv.stdout.on("data", (d: Buffer) => {
        buf += d.toString();
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          lines.push(JSON.parse(buf.slice(0, i)));
          buf = buf.slice(i + 1);
        }
        check();
      });
      check();
    });
  const send = (m: unknown) => srv.stdin.write(JSON.stringify(m) + "\n");
  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {} } });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "viz_build", arguments: { kind: "hbar", title: "t", rows: [["a", 1]] } } });
  send({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "viz_build", arguments: { kind: "hbar", title: "t", rows: [["a", "x"]] } } });
  await waitFor(4);
  srv.kill();
  const byId = Object.fromEntries(lines.map((l) => [l.id as number, l])) as Record<number, any>;
  assert.equal(byId[1].result.protocolVersion, "2025-06-18");
  assert.equal(byId[2].result.tools[0].name, "viz_build");
  assert.match(byId[3].result.content[0].text, /Now call html_render with \{"path":"[^"]+\.html","height":\d+,"title":"t"\}/);
  assert.equal(byId[4].result.isError, true);
  assert.match(byId[4].result.content[0].text, /Valid example/);
});

test("explicit flow direction is overridden when it would make text unreadable", () => {
  const edges = ["a -> b", "b -> c", "c -> d", "d -> e", "e -> f", "f -> g", "g -> h: a long edge label"];
  const r = build({ kind: "flow", title: "t", direction: "right", edges }, quiet);
  assert.ok(r.ok && r.warnings.some((w) => /laid it out down instead/.test(w)));
});

test("currency keeps cents; durations >= 1 min use m/s", () => {
  const r = build({ kind: "hbar", title: "t", unit: "$", rows: [["a", -45.2], ["b", 120.5], ["c", 0]] }, quiet);
  assert.ok(r.ok && r.html.includes("-$45.20") && r.html.includes("$120.50"));
  const d = build({ kind: "hbar", title: "t", rows: [["deploy", "1m5s"], ["lint", "45s"], ["e2e", "22m40s"]] }, quiet);
  assert.ok(d.ok && d.html.includes("1m 5s") && d.html.includes("22m 40s"));
});

test("stat deltas with trailing words still get arrows; ops metrics infer direction", () => {
  const n = normalize({ kind: "stat-row", title: "t", rows: [["Average pace", "5:12 /km", "-19s vs 12w ago"], ["MTTR", "38 min", "-23 min"]] });
  assert.ok(n.ok && n.model.kind === "stat-row");
  if (!n.ok || n.model.kind !== "stat-row") return;
  assert.equal(n.model.stats[0].delta, -19);
  assert.match(n.model.stats[0].deltaText, /19 s vs 12w ago/);
  assert.equal(n.model.stats[1].good, "down");
});

test("flow cycles break at the edge that points backwards in edge order", () => {
  const r = build(
    {
      kind: "flow",
      title: "t",
      nodes: [{ id: "failed", tone: "warning" }],
      edges: ["created -> paid", "created -> failed: fails", "failed -> created: retry"],
    },
    quiet,
  );
  assert.ok(r.ok);
  // the retry edge (failed -> created) is the one drawn dashed with the arrow at its start
  assert.equal((r.html.match(/class="tv-e tv-back"/g) ?? []).length, 1);
});

// ---------- round 4: stacked, histogram, scatter, heatmap, marks ----------

const months = ["Jan", "Feb", "Mar", "Apr"];

test("stack: true keeps columns, totals labelled; stacked-bar alias sets it", () => {
  const n = normalize({ kind: "stacked-bar", title: "t", columns: ["m", "a", "b"], rows: months.map((m, i) => [m, i + 1, 2]) });
  assert.ok(n.ok && n.model.kind === "bar" && n.model.stack === "stack");
  const r = build({ kind: "bar", stack: true, title: "t", columns: ["m", "a", "b"], rows: months.map((m, i) => [m, i + 1, 2]) }, quiet);
  assert.ok(r.ok);
  assert.match(r.html, /class="tv-cv[^"]*"[^>]*>6</); // Apr total 4+2
});

test("stack with more than 6 series merges the smallest into Other", () => {
  const cols = ["m", ...Array.from({ length: 9 }, (_, k) => `s${k}`)];
  const rows = months.map((m) => [m, ...Array.from({ length: 9 }, (_, k) => 10 - k)]);
  const n = normalize({ kind: "bar", stack: true, title: "t", columns: cols, rows });
  assert.ok(n.ok && n.model.kind === "bar");
  if (!n.ok || n.model.kind !== "bar") return;
  assert.equal(n.model.series.length, 6);
  assert.equal(n.model.series[5].name, "Other");
  assert.deepEqual(n.model.series[5].values, [14, 14, 14, 14]);
  assert.ok(n.warnings.some((w) => /merged 4 into "Other"/.test(w)));
  const un = normalize({ kind: "line", title: "t", columns: cols, rows });
  assert.ok(!un.ok && /"stack": true/.test(un.errors[0]) && /heatmap/.test(un.errors[0]));
});

test("percent stack normalizes each label to 100 and keeps raw for tooltips", () => {
  const n = normalize({ kind: "hbar", stack: "100%", title: "t", columns: ["team", "a", "b"], rows: [["x", 1, 3], ["y", 2, 2]] });
  assert.ok(n.ok && n.model.kind === "hbar" && n.model.stack === "percent");
  if (!n.ok || n.model.kind !== "hbar") return;
  assert.deepEqual(n.model.series[0].values, [25, 50]);
  assert.equal(n.model.unit, "%");
  assert.deepEqual(n.model.raw?.[0].values, [1, 2]);
});

test("stacked area needs ordered x; stacking refuses negatives", () => {
  const a = normalize({ kind: "stacked-area", title: "t", columns: ["svc", "a", "b"], rows: [["api", 1, 2], ["etcd", 2, 3], ["dns", 1, 1]] });
  assert.ok(a.ok && a.model.kind === "bar");
  const neg = normalize({ kind: "bar", stack: true, title: "t", columns: ["m", "a", "b"], rows: [["Jan", 1, -2], ["Feb", 2, 3]] });
  assert.ok(neg.ok && neg.model.kind === "bar" && neg.model.stack === "none");
});

test("histogram bins raw values, adds median/p95 and an outlier bin", () => {
  const vals = Array.from({ length: 200 }, (_, i) => 50 + (i % 40) * 2.5);
  vals.push(5000, 6000);
  const n = normalize({ kind: "histogram", title: "latency", unit: "ms", values: vals });
  assert.ok(n.ok && n.model.kind === "histogram");
  if (!n.ok || n.model.kind !== "histogram") return;
  assert.equal(n.model.n, 202);
  assert.equal(n.model.bins.reduce((a, b) => a + b.count, 0), 202);
  const last = n.model.bins[n.model.bins.length - 1];
  assert.ok(last.over && last.count === 2);
  assert.deepEqual(n.model.marks.map((m) => m.label), ["median", "p95"]);
  assert.ok(n.model.bins.length >= 6 && n.model.bins.length <= 31);
});

test("histogram accepts percentile marks, durations and pre-binned rows", () => {
  const n = normalize({ kind: "histogram", title: "t", values: ["1.2s", "800ms", "950ms", "1s", "1.1s"], marks: ["p50", "p99"] });
  assert.ok(n.ok && n.model.kind === "histogram" && n.model.unit === "ms");
  if (n.ok && n.model.kind === "histogram") assert.deepEqual(n.model.marks.map((m) => m.label), ["p50", "p99"]);
  const p = normalize({ kind: "histogram", title: "t", rows: [["0-10", 4], ["10-20", 9], ["20+", 2]] });
  assert.ok(p.ok && p.model.kind === "histogram" && !p.model.numeric && p.model.bins.length === 3);
});

test("integer histograms use whole-number bins", () => {
  const n = normalize({ kind: "histogram", title: "t", values: [0, 1, 1, 2, 2, 2, 3, 3, 4, 5, 1, 2, 0, 3, 2, 1, 2, 3, 2, 1, 2] });
  assert.ok(n.ok && n.model.kind === "histogram");
  if (n.ok && n.model.kind === "histogram") assert.equal(n.model.bins[0].label, "0");
});

test("scatter finds label, x, y and group columns", () => {
  const n = normalize({
    kind: "scatter",
    title: "t",
    columns: ["node", "cpu %", "p99 ms", "zone"],
    rows: [["a", 40, 120, "z1"], ["b", 60, 180, "z2"], ["c", 20, 90, "z1"]],
  });
  assert.ok(n.ok && n.model.kind === "scatter");
  if (!n.ok || n.model.kind !== "scatter") return;
  assert.equal(n.model.xName, "cpu %");
  assert.equal(n.model.yName, "p99 ms");
  assert.deepEqual(n.model.groups, ["z1", "z2"]);
  assert.equal(n.model.points[1].label, "b");
});

test("heatmap pivots long triples and renders a scale", () => {
  const rows = ["Mon", "Tue"].flatMap((d) => ["00h", "01h", "02h"].map((h, j) => [d, h, j]));
  const n = normalize({ kind: "heatmap", title: "t", rows });
  assert.ok(n.ok && n.model.kind === "heatmap");
  if (!n.ok || n.model.kind !== "heatmap") return;
  assert.deepEqual(n.model.cols, ["00h", "01h", "02h"]);
  assert.deepEqual(n.model.rows, ["Mon", "Tue"]);
  const r = build({ kind: "heatmap", title: "t", rows }, quiet);
  assert.ok(r.ok && /tv-hks/.test(r.html));
});

test("line marks: value lines, events at labels, bands; unknown labels warn", () => {
  const rows = ["0h", "1h", "2h", "3h", "4h"].map((h, i) => [h, 100 + i]);
  const n = normalize({
    kind: "line",
    title: "t",
    rows,
    marks: [{ label: "SLO", value: 120 }, { label: "deploy", at: "2h" }, { label: "incident", from: "3h", to: "4h" }, { label: "x", at: "9h" }],
  });
  assert.ok(n.ok && n.model.kind === "line");
  if (!n.ok || n.model.kind !== "line") return;
  assert.equal(n.model.marks.length, 3);
  assert.ok(n.warnings.some((w) => /9h/.test(w)));
  const r = build({ kind: "line", title: "t", rows, marks: [["SLO", 120], ["deploy", "2h"]] }, quiet);
  assert.ok(r.ok && /tv-mky/.test(r.html) && /tv-mkx/.test(r.html));
});

test("moving average adds a highlighted overlay series", () => {
  const rows = Array.from({ length: 20 }, (_, i) => [`d${i + 1}`, i % 5]);
  const n = normalize({ kind: "line", title: "t", rows, avg: 7 });
  assert.ok(n.ok && n.model.kind === "line" && n.model.series.length === 2 && n.model.highlight === "7-point average");
});

test("file input: csv with column selection, relative to baseDir", () => {
  const n = normalize({ kind: "histogram", title: "t", file: "data/latency.csv", column: "ms" }, { baseDir: EX });
  assert.ok(n.ok && n.model.kind === "histogram" && n.model.n > 100, !n.ok ? n.errors.join(";") : "");
  const bad = normalize({ kind: "hbar", title: "t", file: "nope.csv" }, { baseDir: EX });
  assert.ok(!bad.ok && /cannot read/.test(bad.errors[0]));
});

// ---------- round-4 eval fixes ----------

test("a numeric header row is rejected as data", () => {
  const n = normalize({ kind: "bar", title: "t", columns: ["Jan", "4147", "2100"], rows: [["Feb", 1, 2], ["Mar", 2, 3]] });
  assert.ok(!n.ok && /looks like a data row/.test(n.errors[0]));
});

test("week, half and sprint labels count as ordered", () => {
  for (const ls of [["W1", "W2", "W3"], ["H1", "H2", "H3"], ["Sprint 1", "Sprint 2", "Sprint 3"], ["FY24", "FY25", "FY26"]]) {
    const n = normalize({ kind: "stacked-area", title: "t", columns: ["x", "a", "b"], rows: ls.map((l) => [l, 1, 2]) });
    assert.ok(n.ok && n.model.kind === "line", ls.join(","));
  }
});

test("stacked highlight fades other stacks instead of greying them", () => {
  const r = build({ kind: "bar", stack: "percent", highlight: "b", title: "t", columns: ["x", "p", "q"], rows: [["a", 1, 2], ["b", 2, 1]] }, quiet);
  assert.ok(r.ok && !/tv-col tv-dim/.test(r.html) && /tv-fade/.test(r.html));
});

test("large scatters label the points that sit off the trend", () => {
  const rows = Array.from({ length: 30 }, (_, i) => [`p${i}`, i, i * 2 + (i % 3)]);
  rows[7][2] = 200;
  const r = build({ kind: "scatter", title: "t", rows }, quiet);
  assert.ok(r.ok && /tv-ptl[^>]*>p7</.test(r.html));
});

// ---------- image kind ----------

const SAMPLE = join(EX, "data/sample.png");

test("image: reads png size from the header and embeds a data URI", () => {
  const n = normalize({ kind: "image", title: "t", file: SAMPLE });
  assert.ok(n.ok && n.model.kind === "image");
  if (!n.ok || n.model.kind !== "image") return;
  assert.equal(n.model.natW, 192);
  assert.equal(n.model.natH, 192);
  assert.match(n.model.src, /^data:image\/png;base64,/);
  const r = build({ kind: "image", title: "t", file: SAMPLE }, quiet);
  assert.ok(r.ok && r.height === 192 + 16 && !/<script>/.test(r.html));
});

test("image: jpeg SOF size, EXIF rotation swaps axes", async () => {
  const { sniffImage } = await import("../src/image.ts");
  const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x01, 0x90]; // h=300 w=400
  const plain = Buffer.from([0xff, 0xd8, ...sof, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(sniffImage(plain), { mime: "image/jpeg", w: 400, h: 300 });
  // APP1 Exif, big-endian TIFF, IFD0 with orientation 6
  const tiff = [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0, 0, 0];
  const app1 = [0xff, 0xe1, 0, 2 + 6 + tiff.length, ...Buffer.from("Exif\0\0"), ...tiff];
  const rot = Buffer.from([0xff, 0xd8, ...app1, ...sof, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(sniffImage(rot), { mime: "image/jpeg", w: 300, h: 400 });
});

test("image: styles, shapes and aliases", () => {
  const a = normalize({ kind: "avatar", title: "t", file: SAMPLE });
  assert.ok(a.ok && a.model.kind === "image" && a.model.shape === "circle");
  const p = normalize({ kind: "pixel-art", title: "t", file: SAMPLE, pixels: 500 });
  assert.ok(p.ok && p.model.kind === "image" && p.model.style === "pixel" && p.model.pixels === 160);
  const d = normalize({ kind: "image", title: "t", file: SAMPLE, style: "tinted", size: "small" });
  assert.ok(d.ok && d.model.kind === "image" && d.model.style === "duotone" && d.model.width === 160);
  const inferred = normalize({ title: "t", file: SAMPLE });
  assert.ok(inferred.ok && inferred.model.kind === "image");
});

test("image: pixel style ships the fixed runtime; remote URLs and non-images are refused", () => {
  const r = build({ kind: "image", title: "t", file: SAMPLE, style: "pixel" }, quiet);
  assert.ok(r.ok && r.html.includes(`<script>${RUNTIME}</script>`) && /data-px="48"/.test(r.html));
  const u = normalize({ kind: "image", title: "t", file: "https://example.com/a.png" });
  assert.ok(!u.ok && /curl -sL -o/.test(u.errors[0]));
  const bad = normalize({ kind: "image", title: "t", file: join(EX, "hbar.json") });
  assert.ok(!bad.ok && /not a png, jpg/.test(bad.errors[0]));
});

test("image: focus and zoom frame the crop; ring draws an inset border", async () => {
  const { cropBox } = await import("../src/image.ts");
  // square picture, square frame, 2x around the top-left quarter: the img is 200% and pinned at 0,0
  assert.deepEqual(cropBox(100, 100, 1, [0.25, 0.25], 2), { W: 200, H: 200, L: 0, T: 0, src: [0, 0, 0.5, 0.5] });
  // wide 2:1 picture in a circle: cover makes it 200% wide; focus right edge clamps so no gap shows
  assert.deepEqual(cropBox(200, 100, 1, [1, 0.5], 1).L, -100);
  const n = normalize({ kind: "avatar", title: "t", file: SAMPLE, focus: "face", zoom: 1.5, ring: true });
  assert.ok(n.ok && n.model.kind === "image");
  if (!n.ok || n.model.kind !== "image") return;
  assert.deepEqual(n.model.focus, [0.5, 0.4]);
  assert.equal(n.model.zoom, 1.5);
  assert.equal(n.model.ring, "var(--border)");
  assert.deepEqual((normalize({ kind: "image", title: "t", file: SAMPLE, focus: [50, 30] }) as any).model.focus, [0.5, 0.3]);
  assert.deepEqual((normalize({ kind: "image", title: "t", file: SAMPLE, focus: "top left" }) as any).model.focus, [0, 0]);
  const r = build({ kind: "image", title: "t", file: SAMPLE, shape: "circle", focus: [0.5, 0.3], zoom: 2, ring: "accent", style: "pixel" }, quiet);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.match(r.html, /class="tv-imf" style="width:200%;height:200%;left:-50%;top:-10%"/);
  assert.match(r.html, /data-crop="0.25,0.05,0.5,0.5"/);
  assert.match(r.html, /tv-ring/);
  assert.match(r.html, /--rc:var\(--chart-1\)/);
  // unframed images keep the plain cover markup; bad values warn and fall back
  const plain = build({ kind: "image", title: "t", file: SAMPLE }, quiet);
  assert.ok(plain.ok && !plain.html.includes(`class="tv-imf"`) && !plain.html.includes("data-crop="));
  const w = build({ kind: "image", title: "t", file: SAMPLE, focus: "nose", zoom: 9 }, quiet);
  assert.ok(w.ok && w.warnings.some((m) => /focus/.test(m)) && w.warnings.some((m) => /zoom 9/.test(m)));
});
