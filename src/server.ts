#!/usr/bin/env node
// Minimal MCP stdio server (newline-delimited JSON-RPC 2.0). Zero deps.

import { createInterface } from "node:readline";
import { build } from "./build.ts";
import { errText, INSTRUCTIONS, okText, TOOL } from "./tool.ts";

const VERSION = "0.1.0";
const SUPPORTED = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

type Msg = { jsonrpc: "2.0"; id?: string | number | null; method?: string; params?: Record<string, unknown> };

const send = (m: unknown) => process.stdout.write(JSON.stringify(m) + "\n");
const reply = (id: Msg["id"], result: unknown) => send({ jsonrpc: "2.0", id, result });
const fail = (id: Msg["id"], code: number, message: string) => send({ jsonrpc: "2.0", id, error: { code, message } });

function callTool(params: Record<string, unknown> | undefined) {
  if (params?.name !== TOOL.name) return null;
  const args = params.arguments ?? {};
  try {
    const r = build(args);
    if (r.ok) return { content: [{ type: "text", text: okText(r) }] };
    return { content: [{ type: "text", text: errText(r, args) }], isError: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { content: [{ type: "text", text: `viz_build crashed: ${msg}. Simplify the spec and retry.` }], isError: true };
  }
}

function handle(msg: Msg): void {
  const { id, method, params } = msg;
  if (id === undefined || id === null) return; // notification
  switch (method) {
    case "initialize": {
      const want = typeof params?.protocolVersion === "string" ? params.protocolVersion : SUPPORTED[0];
      return reply(id, {
        protocolVersion: SUPPORTED.includes(want) ? want : SUPPORTED[0],
        capabilities: { tools: {} },
        serverInfo: { name: "t3-viz", version: VERSION },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return reply(id, {});
    case "tools/list":
      return reply(id, { tools: [TOOL] });
    case "tools/call": {
      const res = callTool(params);
      return res ? reply(id, res) : fail(id, -32602, `Unknown tool: ${String(params?.name)}`);
    }
    case "resources/list":
      return reply(id, { resources: [] });
    case "prompts/list":
      return reply(id, { prompts: [] });
    default:
      return fail(id, -32601, `Method not found: ${method}`);
  }
}

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg: Msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return fail(null, -32700, "Parse error");
  }
  if (Array.isArray(msg)) for (const m of msg) handle(m);
  else handle(msg);
});
