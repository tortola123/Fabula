#!/usr/bin/env node
// Checks the Fabula VoiceOS integration the way VoiceOS would:
// manifest rules from docs.voiceos.com/integrations/reference/manifest, then a real
// MCP session over stdio (handshake, tools/list, a read-only tools/call) with an empty
// environment, like a Mac app launching it.   Run:  node voiceos/verify.mjs

import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const m = JSON.parse(readFileSync(path.join(dir, "voiceos.integration.json"), "utf8"));
let failed = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "✓" : "✗"} ${msg}`);
  if (!cond) failed++;
};

/* ---- manifest ---- */
ok(m.schemaVersion === 1, "manifest schema version is v1");
ok(/^[a-z0-9]+(\.[a-z0-9-]+)+$/.test(m.id), `id is reverse-DNS (${m.id})`);
ok(/^\d+\.\d+\.\d+$/.test(m.version), "version is semver");
ok(!!m.name?.trim(), "name is set");
ok(m.summary?.length >= 1 && m.summary.length <= 140 && !m.summary.includes("\n"), `summary is one line ≤140 chars (${m.summary.length})`);
ok(!!m.publisher?.id && !!m.publisher?.name, "publisher has id and name");
ok(m.runtime?.kind === "local-mcp" && !!m.runtime.command, "runtime is local-mcp with a command");
ok(Array.isArray(m.tools) && m.tools.length > 0, `${m.tools.length} tools declared`);
const names = new Set();
for (const t of m.tools) {
  ok(/^[a-z][a-z0-9_]*$/.test(t.name) && !names.has(t.name), `tool ${t.name}: unique snake_case name`);
  names.add(t.name);
  ok(t.description?.length > 20, `tool ${t.name}: has a model-facing description`);
  ok(t.inputSchema?.type === "object", `tool ${t.name}: inputSchema is an object schema`);
  const undescribed = Object.entries(t.inputSchema?.properties ?? {}).filter(([, v]) => !v.description).map(([k]) => k);
  ok(undescribed.length === 0, `tool ${t.name}: every property described${undescribed.length ? ` (missing: ${undescribed})` : ""}`);
}
for (const p of m.preferences ?? []) ok(/^[a-zA-Z][a-zA-Z0-9_]*$/.test(p.name) && !!p.title && !!p.type, `preference ${p.name} is valid`);
for (const i of m.intents ?? []) {
  ok(/^[a-z][a-z0-9_]{0,63}$/.test(i.name) && names.has(i.tool), `intent ${i.name} → declared tool ${i.tool}`);
  ok(Object.values(i.utterances).every((u) => u.length >= 1 && u.length <= 20) && Object.keys(i.response).length >= 1, `intent ${i.name}: utterances + response`);
}
if (m.hooks) ok((m.permissions ?? []).some((p) => p.kind === "transcript"), "hooks declare the transcript permission");
const vocab = m.asr?.vocabulary ?? [];
ok(vocab.length <= 50 && vocab.every((v) => v.trim().length >= 1 && v.length <= 80 && !v.includes(",")), `asr vocabulary valid (${vocab.join(", ")})`);

/* ---- live MCP session, empty environment ---- */
const child = spawn(m.runtime.command, m.runtime.args, { cwd: dir, env: {}, stdio: ["pipe", "pipe", "pipe"] });
let buf = "";
const waiting = new Map();
child.stdout.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    const msg = JSON.parse(line);
    waiting.get(msg.id)?.(msg);
  }
});
let next = 1;
const rpc = (method, params) =>
  new Promise((resolve, reject) => {
    const id = next++;
    const t = setTimeout(() => reject(new Error(`${method} timed out`)), 15000);
    waiting.set(id, (msg) => (clearTimeout(t), resolve(msg)));
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });

try {
  const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "verify", version: "1" } });
  ok(init.result?.serverInfo?.name === "fabula", `initialize handshake (launched as: ${m.runtime.command} ${m.runtime.args.join(" ")}, empty env)`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
  const list = await rpc("tools/list", {});
  const served = list.result.tools.map((t) => t.name).filter((n) => !n.startsWith("voiceos_hook_")).sort().join(",");
  ok(served === [...names].sort().join(","), "tools match voiceos.integration.json");
  const res = await rpc("tools/call", { name: "get_board", arguments: {} });
  const text = res.result?.content?.[0]?.text ?? "";
  if (res.result?.isError) {
    ok(/isn't running/.test(text), "get_board reports clearly when the Fabula app is not running");
    console.log("  (start the app with `npm start` to also test a live call)");
  } else {
    const data = JSON.parse(text);
    ok(typeof data.board === "string", "get_board returns board text for the model");
    const blocks = data._voiceos_glance?.blocks ?? [];
    ok(blocks.length >= 1 && blocks.length <= 3, `get_board returns ${blocks.length} glance block(s) (1–3 allowed)`);
  }
} catch (e) {
  ok(false, `MCP session: ${e.message}`);
} finally {
  child.kill();
}

console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
