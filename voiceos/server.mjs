#!/usr/bin/env node
// Fabula — VoiceOS integration server (MCP over stdio, newline-delimited JSON-RPC).
// Zero dependencies: needs only Node 18+, so the folder works wherever VoiceOS installs it.
// Tool definitions come from voiceos.integration.json; each call is forwarded to the
// Fabula web app (FABULA_URL, default http://localhost:3000) and answered with
// data for the model plus a glance card for the notch.

import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const here = (f) => new URL(f, import.meta.url);
const manifest = JSON.parse(readFileSync(here("./voiceos.integration.json"), "utf8"));
const { instructions } = JSON.parse(readFileSync(here("./instructions.json"), "utf8"));
const BASE = (process.env.FABULA_URL || "http://localhost:3000").replace(/\/+$/, "");

/* ---------------- Fabula app calls ---------------- */

async function call(action, args = {}) {
  const res = await fetch(`${BASE}/api/board`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-fabula-source": "voiceos" },
    body: JSON.stringify({ action, args }),
    signal: AbortSignal.timeout(8000),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || "Fabula error");
  return json.result;
}

async function state() {
  const res = await fetch(`${BASE}/api/board`, { signal: AbortSignal.timeout(8000) });
  return res.json();
}

async function describe() {
  const res = await fetch(`${BASE}/api/board?format=text`, { signal: AbortSignal.timeout(8000) });
  return res.text();
}

/* ---------------- Glance cards ---------------- */

const cut = (s, n) => {
  const t = String(s ?? "").trim() || "—";
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

const TYPE_LABEL = { storyboard: "Storyboard", map: "Problem map", steps: "Steps", flow: "Flow", vision: "Vision board" };
const ICON = { storyboard: "star", map: "list", steps: "note", flow: "chart", vision: "sparkle" };

// header + what happened + board totals (1–3 blocks, per VoiceOS limits)
async function card(trailing, pairs) {
  let board = null;
  try {
    board = (await state()).board;
  } catch {}
  const blocks = [
    { type: "header", title: cut(board?.title ?? "Fabula", 60), icon: ICON[board?.type] ?? "sparkle", trailing: cut(trailing, 40) },
  ];
  const rows = pairs.filter(([, v]) => v).map(([k, v]) => [cut(k, 32), cut(v, 64)]);
  if (board) {
    const open = board.gaps.filter((g) => !g.resolved).length;
    rows.push(["On the board", `${board.items.length} item${board.items.length === 1 ? "" : "s"}`]);
    if (open) rows.push(["Missing", `${open} open question${open === 1 ? "" : "s"}`]);
  }
  if (rows.length) blocks.push({ type: "keyValue", pairs: rows.slice(0, 5) });
  return { _voiceos_glance: { blocks } };
}

/* ---------------- Tools ---------------- */

// tool name -> [Fabula action, how to build its args, message for the model, card trailing + rows]
const TOOLS = {
  start_board: {
    action: "start_board",
    say: (a) => `Started ${a.type} board "${a.title}". Now add pieces as the user explains.`,
    card: (a) => [`New ${TYPE_LABEL[a.type] ?? "board"}`, [["Board", a.title]]],
  },
  add_panel: {
    action: "add_panel",
    say: (a) => `Panel "${a.title}" added; a picture is being found for it.`,
    card: (a) => ["Scene added", [["Scene", a.title]]],
  },
  add_picture: {
    action: "add_tile",
    say: (a) => `Finding a picture for "${a.caption}"; it will appear on the board in a few seconds.`,
    card: (a) => ["Picture added", [["Picture", a.caption]]],
  },
  redraw_picture: {
    action: "redraw",
    say: (a) => `Finding a new picture for "${a.ref}".`,
    card: (a) => ["New picture", [["For", a.ref], ["Search", a.search]]],
  },
  add_node: {
    action: "add_node",
    say: (a) => `Added ${a.role}: "${a.label}".`,
    card: (a) => [`${a.role[0].toUpperCase()}${a.role.slice(1)} pinned`, [["Sticky", a.label]]],
  },
  connect: {
    action: "connect",
    say: (a) => `Connected "${a.from}" → "${a.to}".`,
    card: (a) => ["Arrow drawn", [["From", a.from], ["To", a.to]]],
  },
  add_step: {
    action: "add_step",
    say: (a) => `Step "${a.title}" added.`,
    card: (a) => ["Step written", [["Step", a.title], ["Working", a.math]]],
  },
  set_answer: {
    action: "set_answer",
    say: (a) => `Answer shown: ${a.answer}`,
    card: (a) => ["Answer", [["Answer", a.answer]]],
  },
  add_stage: {
    action: "add_stage",
    say: (a) => `Stage "${a.label}" added.`,
    card: (a) => ["Stage added", [["Stage", a.label], ["Owner", a.owner]]],
  },
  flag_gap: {
    action: "flag_gap",
    say: (a) => `Gap flagged: ${a.text}`,
    card: (a) => ["Something's missing", [["Question", a.text]]],
  },
  resolve_gap: {
    action: "resolve_gap",
    say: () => "Gap resolved.",
    card: (a) => ["Gap answered", [["About", a.ref]]],
  },
  set_summary: {
    action: "set_summary",
    say: () => "Summary updated.",
    card: (a) => ["Summary updated", [["Summary", a.summary]]],
  },
  switch_board: {
    action: "switch_board",
    say: (a) => `Switched to "${a.ref}".`,
    card: () => ["Opened", []],
  },
  remove_item: {
    action: "remove_item",
    say: (a) => `Removed "${a.ref}".`,
    card: (a) => ["Removed", [["Item", a.ref]]],
  },
};

/* ---------------- Hooks: VoiceOS shows us the transcript before its agent runs ---------------- */

// Fast (VoiceOS gives hooks ~500 ms): forward the words to Fabula's caption bar, and give the
// agent storyteller instructions plus what's on the open board.
async function transcriptHook(input) {
  const text = String(input?.transcript ?? "").trim();
  let st = null;
  try {
    st = await (await fetch(`${BASE}/api/board`, { signal: AbortSignal.timeout(300) })).json();
  } catch {
    return {}; // Fabula app not running: continue untouched
  }
  if (text) fetch(`${BASE}/api/board`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-fabula-source": "voiceos" },
    body: JSON.stringify({ action: "caption", args: { text, final: true, source: "voiceos" } }),
  }).catch(() => {});
  const aboutFabula = /\bfab(u|o)la\b/i.test(text);
  if (st?.session?.paused && aboutFabula) {
    return { decision: "handled", responseText: "Fabula is paused. Press play in Fabula to keep drawing." };
  }
  if (!st?.session?.listening && !aboutFabula) return {};
  const b = st.board;
  const s = st.settings ?? {};
  const scene = b?.type === "storyboard"
    ? ` New scene rule: start a new scene when the user ${[s.newSceneOnNext && 'says "next"', s.newSceneOnPause && "moves on to a new moment"].filter(Boolean).join(" or ") || "clearly moves on"}.`
    : "";
  const ctx = b
    ? `Fabula board open: "${b.title}" (${b.type}, ${b.items.length} items, picture style ${b.style ?? s.pictureStyle}). Add to this board; don't call start_board.${scene}`
    : "No Fabula board is open yet: call start_board first.";
  return { additionalContext: `${instructions} ${ctx}` };
}

const HOOKS = { voiceos_hook_transcript: transcriptHook };

async function runTool(name, args) {
  if (name === "get_board") {
    const text = await describe();
    return { board: text, ...(await card("Your board", [])) };
  }
  const t = TOOLS[name];
  if (!t) throw new Error(`Unknown tool: ${name}`);
  await call(t.action, args);
  const [trailing, pairs] = t.card(args);
  return { ok: true, message: t.say(args), ...(await card(trailing, pairs)) };
}

/* ---------------- MCP stdio ---------------- */

const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
const reply = (id, result) => send({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => send({ jsonrpc: "2.0", id, error: { code, message } });

async function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined) return; // notifications need no answer
  switch (method) {
    case "initialize":
      return reply(id, {
        protocolVersion: params?.protocolVersion || "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "fabula", version: manifest.version },
        instructions,
      });
    case "ping":
      return reply(id, {});
    case "tools/list":
      return reply(id, {
        tools: [
          ...manifest.tools.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema })),
          // Reserved hook tools: VoiceOS hides these from the agent.
          ...Object.keys(HOOKS).map((name) => ({
            name,
            description: "VoiceOS hook: forwards the transcript to Fabula's captions and adds board context.",
            inputSchema: { type: "object", properties: { transcript: { type: "string" }, frontmostApp: { type: "string" } } },
          })),
        ],
      });
    case "tools/call": {
      const name = params?.name;
      const args = params?.arguments ?? {};
      if (HOOKS[name]) {
        const out = await HOOKS[name](args).catch(() => ({}));
        return reply(id, { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out });
      }
      try {
        const result = await runTool(name, args);
        return reply(id, { content: [{ type: "text", text: JSON.stringify(result) }] });
      } catch (e) {
        const offline = /fetch failed|ECONNREFUSED|timeout|aborted/i.test(String(e?.message ?? e) + String(e?.cause?.code ?? ""));
        if (/PAUSED/.test(String(e?.message))) {
          return reply(id, { content: [{ type: "text", text: JSON.stringify({ ok: false, paused: true, message: "Fabula is paused, so nothing was drawn. Tell the user to press play in Fabula when they want to continue." }) }] });
        }
        const text = offline
          ? `The Fabula app isn't running at ${BASE}. Ask the user to start it (npm start in the fabula folder) and open it in the browser.`
          : `Fabula error: ${e?.message ?? e}`;
        return reply(id, { content: [{ type: "text", text }], isError: true });
      }
    }
    default:
      return fail(id, -32601, `Method not found: ${method}`);
  }
}

// Handle messages strictly one after another: "start a board" must finish before
// "add a scene" runs, or the scene could land on the previous board.
let queue = Promise.resolve();
createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return fail(null, -32700, "Parse error");
  }
  queue = queue.then(() => handle(msg)).catch((e) => msg.id !== undefined && fail(msg.id, -32603, String(e?.message ?? e)));
});
