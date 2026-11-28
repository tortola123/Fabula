// Fabula as an MCP server for VoiceOS, over HTTP (POST /api/mcp).
// Newer VoiceOS versions add custom apps by "MCP server URL": paste http://localhost:3000/api/mcp.
// Same tools, instructions and notch cards as voiceos/server.mjs (the stdio version for folder installs),
// but calls the board directly instead of going back over HTTP.

import manifest from "../voiceos/voiceos.integration.json";
import instructionsFile from "../voiceos/instructions.json";
import { describeBoard, dispatchFrom, getState } from "./store";

const instructions: string = instructionsFile.instructions;

type Args = Record<string, any>;
type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: any };

/* ---------------- Glance cards (shown in the VoiceOS notch) ---------------- */

const cut = (s: unknown, n: number) => {
  const t = String(s ?? "").trim() || "—";
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const TYPE_LABEL: Record<string, string> = { storyboard: "Storyboard", map: "Problem map", steps: "Steps", flow: "Flow", vision: "Vision board" };
const ICON: Record<string, string> = { storyboard: "star", map: "list", steps: "note", flow: "chart", vision: "sparkle" };

function card(trailing: string, pairs: [string, unknown][]) {
  const board = getState().board;
  const blocks: any[] = [{ type: "header", title: cut(board?.title ?? "Fabula", 60), icon: ICON[board?.type ?? ""] ?? "sparkle", trailing: cut(trailing, 40) }];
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

type Tool = { action: string; say: (a: Args) => string; card: (a: Args) => [string, [string, unknown][]] };

const TOOLS: Record<string, Tool> = {
  start_board: {
    action: "start_board",
    say: (a) => `Started ${a.type} board "${a.title}". Now add pieces as the user explains.`,
    card: (a) => [`New ${TYPE_LABEL[a.type] ?? "board"}`, [["Board", a.title]]],
  },
  add_panel: {
    action: "add_panel",
    say: (a) => `Scene "${a.title}" added; its picture is being made.`,
    card: (a) => ["Scene added", [["Scene", a.title]]],
  },
  add_picture: {
    action: "add_tile",
    say: (a) => `Making a picture for "${a.caption}"; it will appear on the board in a few seconds.`,
    card: (a) => ["Picture added", [["Picture", a.caption]]],
  },
  redraw_picture: { action: "redraw", say: (a) => `Making a new picture for "${a.ref}".`, card: (a) => ["New picture", [["For", a.ref]]] },
  add_node: {
    action: "add_node",
    say: (a) => `Added ${a.role}: "${a.label}".`,
    card: (a) => [`${String(a.role ?? "note").replace(/^./, (c) => c.toUpperCase())} pinned`, [["Sticky", a.label]]],
  },
  connect: { action: "connect", say: (a) => `Connected "${a.from}" → "${a.to}".`, card: (a) => ["Arrow drawn", [["From", a.from], ["To", a.to]]] },
  add_step: { action: "add_step", say: (a) => `Step "${a.title}" added.`, card: (a) => ["Step written", [["Step", a.title], ["Working", a.math]]] },
  set_answer: { action: "set_answer", say: (a) => `Answer shown: ${a.answer}`, card: (a) => ["Answer", [["Answer", a.answer]]] },
  add_stage: { action: "add_stage", say: (a) => `Stage "${a.label}" added.`, card: (a) => ["Stage added", [["Stage", a.label], ["Owner", a.owner]]] },
  flag_gap: { action: "flag_gap", say: (a) => `Gap flagged: ${a.text}`, card: (a) => ["Something's missing", [["Question", a.text]]] },
  resolve_gap: { action: "resolve_gap", say: () => "Gap resolved.", card: (a) => ["Gap answered", [["About", a.ref]]] },
  set_summary: { action: "set_summary", say: () => "Summary updated.", card: (a) => ["Summary updated", [["Summary", a.summary]]] },
  switch_board: { action: "switch_board", say: (a) => `Switched to "${a.ref}".`, card: () => ["Opened", []] },
  remove_item: { action: "remove_item", say: (a) => `Removed "${a.ref}".`, card: (a) => ["Removed", [["Item", a.ref]]] },
};

/* ---------------- Hook: VoiceOS shows us what you said before its agent runs ---------------- */

// Puts your words in Fabula's caption pill and gives the agent storyteller instructions + the open board.
function transcriptHook(input: Args) {
  const text = String(input?.transcript ?? "").trim();
  if (text) {
    try {
      dispatchFrom("voiceos", "caption", { text, final: true, source: "voiceos" });
    } catch {}
  }
  const st = getState();
  const aboutFabula = /\bfab(u|o)la\b/i.test(text);
  if (st.session.paused && aboutFabula) return { decision: "handled", responseText: "Fabula is paused. Press play in Fabula to keep drawing." };
  if (!st.session.listening && !aboutFabula) return {};
  const b = st.board;
  const s = st.settings;
  const scene =
    b?.type === "storyboard"
      ? ` New scene rule: start a new scene when the user ${[s.newSceneOnNext && 'says "next"', s.newSceneOnPause && "moves on to a new moment"].filter(Boolean).join(" or ") || "clearly moves on"}.`
      : "";
  const ctx = b
    ? `Fabula board open: "${b.title}" (${b.type}, ${b.items.length} items, picture style ${b.style ?? s.pictureStyle}).${
        b.items.length === 0 ? " It's empty: if the user is telling a story, call start_board with type storyboard (it reuses this board)." : " Add to this board unless the user starts something different."
      }${scene}`
    : "No Fabula board is open yet: call start_board first (storyboard for a story).";
  return { additionalContext: `${instructions} ${ctx}` };
}

const HOOKS: Record<string, (a: Args) => object> = { voiceos_hook_transcript: transcriptHook };

function runTool(name: string, args: Args) {
  if (name === "get_board") return { board: describeBoard(), ...card("Your board", []) };
  const t = TOOLS[name];
  if (!t) throw new Error(`Unknown tool: ${name}`);
  dispatchFrom("voiceos", t.action, args);
  const [trailing, pairs] = t.card(args);
  return { ok: true, message: t.say(args), ...card(trailing, pairs) };
}

/* ---------------- JSON-RPC ---------------- */

const ok = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
const err = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const text = (o: unknown) => [{ type: "text", text: typeof o === "string" ? o : JSON.stringify(o) }];

// Returns the response, or null for notifications (which get no answer).
export function handleRpc(msg: Rpc) {
  const { id, method, params } = msg ?? {};
  if (id === undefined || id === null) return null;
  switch (method) {
    case "initialize":
      return ok(id, {
        protocolVersion: params?.protocolVersion || "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "fabula", title: "Fabula", version: manifest.version },
        instructions,
      });
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, {
        tools: [
          ...manifest.tools.map(({ name, title, description, inputSchema }: any) => ({ name, title, description, inputSchema })),
          ...Object.keys(HOOKS).map((name) => ({
            name,
            description: "VoiceOS hook: shows what you said in Fabula's captions and adds board context.",
            inputSchema: { type: "object", properties: { transcript: { type: "string" }, frontmostApp: { type: "string" } } },
          })),
        ],
      });
    case "tools/call": {
      const name = String(params?.name ?? "");
      const args: Args = params?.arguments ?? {};
      if (HOOKS[name]) {
        let out: object = {};
        try {
          out = HOOKS[name](args);
        } catch {}
        return ok(id, { content: text(out), structuredContent: out });
      }
      try {
        return ok(id, { content: text(runTool(name, args)) });
      } catch (e: any) {
        if (/PAUSED/.test(String(e?.message))) {
          return ok(id, { content: text({ ok: false, paused: true, message: "Fabula is paused, so nothing was drawn. Tell the user to press play in Fabula when they want to continue." }) });
        }
        return ok(id, { content: text(`Fabula error: ${e?.message ?? e}`), isError: true });
      }
    }
    default:
      return err(id, -32601, `Method not found: ${method}`);
  }
}

export { err as rpcError };
