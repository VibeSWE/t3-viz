# t3-viz

Lets small models make good [T3 Code](https://github.com/pingdotgg/t3code) visualizations.
The model sends the data and a `kind`; `t3-viz` makes every design decision
(chart choice fixes, binning, stacking, sorting, units, theme colors, layout)
and returns the exact `html_render` height.

```
model ──viz_build({kind, title, rows…})──▶ t3-viz ──▶ $TMPDIR/t3-viz/<title>-<hash>.html
model ──html_render({path, height, title})──▶ T3 thread
```

Zero dependencies. Requires Node ≥ 23.6, which runs `.ts` directly.

## Setup

Requires Node 20+. No install step: `npx` fetches the package on first use.

Check it works:

```sh
npx -y t3-viz --check
```

Add the MCP server (one tool, `viz_build`) to your agent:

- **Claude Code**

  ```sh
  claude mcp add t3-viz -- npx -y t3-viz mcp
  ```

- **Codex** (`~/.codex/config.toml`)

  ```toml
  [mcp_servers.t3-viz]
  command = "npx"
  args = ["-y", "t3-viz", "mcp"]
  ```

- **OpenCode** (`opencode.json`)

  ```json
  { "mcp": { "t3-viz": { "type": "local", "command": ["npx", "-y", "t3-viz", "mcp"] } } }
  ```

- **Any other MCP client**: command `npx`, args `["-y", "t3-viz", "mcp"]`, stdio transport.

Restart the agent after adding it. Agents without MCP can use the CLI, which
prints the same guidance:

```sh
npx -y t3-viz spec.json          # "Built line. Now call html_render with {...}"
```

Charts are written to `$TMPDIR/t3-viz` (set `T3_VIZ_OUT_DIR` to change it).

## Kinds

| kind | for | data |
|---|---|---|
| `hbar` | ranking or comparing categories | `rows: [[label, v], …]`, multi-series via `columns` |
| `bar` | 2–12 short categories; 2–3 series are grouped | `rows: [[label, v], …]` |
| `line` | values over time or ordered steps | `columns: [x, s1, s2]`, `rows: [[x, v1, v2], …]` |
| `histogram` | distribution of raw values (the tool bins them) | `values: [41, 38, …]` or `file` + `column` |
| `scatter` | relationship between two numbers | `rows: [[label, x, y, group?], …]` |
| `heatmap` | a grid (day × hour, endpoint × region) or many series | `columns: [row, c1, c2…]`, `rows`, or `[row, col, v]` triples |
| `image` | a local photo, avatar, logo or screenshot; `photo`, `duotone` (theme-tinted) or `pixel` style | `file: "avatar.png"`, `style`, `shape: circle`, `size`, `focus: "face"`, `zoom`, `ring` |
| `stat-row` | 1–6 headline numbers | `rows: [[label, value, change?], …]` |
| `table` | exact values; sortable, filterable | `columns`, `rows` |
| `flow` | architecture or pipeline diagrams | `edges: ["a -> b", "b -> c: label"]` |
| `text` | a paragraph or bullets | `text` |
| `tabs` | 2–6 switchable views | `tabs: [{label, kind, …}, …]` |
| `report` | a page of blocks in a grid | `blocks: [spec or "text", …]` |

Options on `hbar` / `bar` / `line`:

- `"stack": true` (parts of a total; more than 6 series merge into "Other") or
  `"stack": "percent"` (100% mix). A stacked line is a stacked area.
- `"marks"`: `{"label":"SLO","value":250}` reference lines; on lines also
  `{"label":"deploy","at":"12h"}` events and `{"label":"outage","from":"30h","to":"33h"}`
  bands. Histograms take percentiles: `["p50","p90","p99"]`.
- `"avg": 7` adds a moving average to a one-series line.
- `"file": "/abs/data.csv"` (or `.json`) reads rows from disk, so large data
  never passes through the model's context.

Options on `image`: `"focus": [0.5, 0.3]` (or `"face"`, `"top"`) keeps that
point in frame, `"zoom": 1.5` crops closer around it, and `"ring": true` draws a
thin theme-colored border. The picture is embedded as a data URI; remote URLs
are refused with a download hint.

The full tool description the model sees is in
[`eval/tool-description.txt`](eval/tool-description.txt).

## Guardrails for small models

- **Lenient input:** accepts `"1,204"`, `"12ms"`, `"3m32s"`, `"45%"`, mixed
  duration units, object maps, object rows, Chart.js `labels`/`datasets`, and
  kind aliases (`"stacked bar"`, `"timeseries"`, `"kpi"`, `"pie"` → sorted hbar).
- **Overrides bad choices, with a warning:** long or many bar labels become
  `hbar`; wide multi-series bars become `line` or `hbar`; stacked areas over
  unordered labels become stacked bars; histogram outliers go into a tail bin.
- **Repair-oriented errors**, capped at 8, each with a valid example:
  `rows[1]: has 1 value(s), expected 2. Make it [label, a, b].` Too many
  series suggests `"stack": true` or `heatmap`.
- **Follows the `html_render` contract:** theme variables only (light and dark
  for free), no page background, no `vh` units, fluid width. The only script
  is a fixed, tested table sort/filter runtime. Heights are computed, so no
  `html_preview` round trip is needed.

## Develop

Source is TypeScript run directly by Node 23.6+ (no build step while
developing). `npm run build` strips types into `dist/` for the published
package; `prepack` runs it automatically.

```sh
npm test                               # unit + contract lint + MCP stdio round-trip
node scripts/gallery.ts out.html       # every example on one page
ONLY=histogram,scatter node scripts/gallery.ts out.html
```

`src/spec.ts` normalizes specs, `src/charts.ts` / `src/charts2.ts` /
`src/flow.ts` render them, `src/axes.ts` holds the shared scales and frames,
and `src/page.ts` the stylesheet. Output goes to `$T3_VIZ_OUT_DIR` (default
`$TMPDIR/t3-viz`).

## Releasing

Bump `version` in `package.json` and `VERSION` in `src/build.ts` (the build
refuses a mismatch), merge, then push a matching tag:

```sh
git tag v0.2.0 && git push origin v0.2.0
```

`.github/workflows/publish.yml` tests and publishes it with provenance. It
authenticates with the `NPM_TOKEN` repo secret, or with npm trusted publishing
once that is set up for this workflow on npmjs.com (then the secret can go).
Publishing by hand also works: `npm login && npm publish`.

## Evals

`eval/` holds the task sets used to test two small models (SubQ Savant 1.4
and Hy4 Flash via OpenCode). Each model got only the tool description and the
CLI, with fresh context:

| round | tasks | first-try builds |
|---|---|---|
| 1 | 8 basic (`tasks.json`) | 16/16 |
| 2 | 11 held-out (`tasks-v2.json`) | 22/22 |
| 3 | 12 complex (`tasks-v3.json`), before histogram/scatter/heatmap/stack/marks | 21/24 |
| 4 | the same 12 complex tasks + 12 new (`tasks-v4.json`), after | 48/48 |
| 5 | the 12 new tasks + 4 image tasks, incl. a "draw a diagram" trap (`tasks-v5.json`) | 32/32 |

On the same tasks, round 4 used 46% fewer total tokens than the old tool,
mostly because models stopped binning, pivoting and computing percentages
themselves.

Round 5 added the `image` kind. No data task was misrouted to it, and the
trap ("draw a picture of our request path") still became a `flow`. Asked to
draw a profile picture from a photo, models had earlier faked it with a
heatmap pixel grid (5-6 attempts, up to 9.9M tokens); with `image` they built
it in 1-3 attempts and 0.2-0.3M tokens. All of them asked for crop framing,
which became `focus`, `zoom` and `ring`.

## License

MIT
