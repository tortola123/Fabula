// Fabula's built-in drawing AI: turns what the speaker says into board actions.
// Works with any free OpenAI-compatible provider. Set ONE of these in .env.local:
//   GROQ_API_KEY=...        (recommended: free, fast — console.groq.com)
//   OPENROUTER_API_KEY=...  (free models — openrouter.ai)
//   GEMINI_API_KEY=...      (Google AI Studio free tier, project without billing)
//   BRAIN_PROVIDER=ollama   (fully offline, needs Ollama installed)
// Optional: BRAIN_PROVIDER to force one, BRAIN_MODEL to pick a model.

import type { Board, BoardType, Item } from "./types";
import { activeBoard, describeBoard, dispatch, findOnBoard, getState, labelOf, setBrainStatus } from "./store";

type Provider = { name: string; base: string; key: string; models: string[] };

function provider(): Provider | null {
  const env = process.env;
  const all: Record<string, () => Provider | null> = {
    groq: () =>
      env.GROQ_API_KEY
        ? { name: "groq", base: "https://api.groq.com/openai/v1", key: env.GROQ_API_KEY, models: ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"] }
        : null,
    openrouter: () =>
      env.OPENROUTER_API_KEY
        ? { name: "openrouter", base: "https://openrouter.ai/api/v1", key: env.OPENROUTER_API_KEY, models: ["meta-llama/llama-3.3-70b-instruct:free", "openrouter/free"] }
        : null,
    gemini: () =>
      env.GEMINI_API_KEY
        ? { name: "gemini", base: "https://generativelanguage.googleapis.com/v1beta/openai", key: env.GEMINI_API_KEY, models: ["gemini-2.5-flash", "gemini-2.5-flash-lite"] }
        : null,
    ollama: () => ({ name: "ollama", base: env.OLLAMA_URL || "http://localhost:11434/v1", key: "ollama", models: ["llama3.1", "qwen2.5"] }),
  };
  const forced = env.BRAIN_PROVIDER?.toLowerCase();
  const p = forced && all[forced] ? all[forced]() : all.groq() ?? all.openrouter() ?? all.gemini();
  if (p && env.BRAIN_MODEL) p.models = [env.BRAIN_MODEL, ...p.models.filter((m) => m !== env.BRAIN_MODEL)];
  return p;
}

export function brainInfo() {
  const p = provider();
  return { configured: !!p, provider: p?.name, model: p?.models[0] };
}

/* ---------------- Tools the AI can use (kept small to stay within free limits) ---------------- */

type Tool = { name: string; description: string; parameters: Record<string, unknown> };
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required });
const str = (description: string) => ({ type: "string", description });

const COMMON: Tool[] = [
  { name: "flag_gap", description: "Pin a short question about something missing, unclear or assumed in the explanation.", parameters: obj({ text: str("Short question") }, ["text"]) },
  { name: "resolve_gap", description: "Mark a flagged question as answered once the speaker explains it.", parameters: obj({ ref: str("Words from the question") }, ["ref"]) },
  { name: "edit_item", description: "Change something already on the board when the speaker asks (rename, reword, fix).", parameters: obj({ ref: str("Current title/label of the item"), title: str("New title/label"), text: str("New caption/detail/explanation"), math: str("New working, for maths steps") }, ["ref"]) },
  { name: "remove_item", description: "Remove an item when the speaker asks.", parameters: obj({ ref: str("Title/label of the item") }, ["ref"]) },
  { name: "rename_board", description: "Rename the board.", parameters: obj({ title: str("New board title") }, ["title"]) },
  { name: "set_summary", description: "Set the one-line summary under the title.", parameters: obj({ summary: str("One sentence") }, ["summary"]) },
  { name: "set_style", description: "Change the picture style when the speaker asks.", parameters: obj({ style: { type: "string", enum: ["photos", "cartoons", "sketch", "icons"] } }, ["style"]) },
];

const BY_TYPE: Record<BoardType, Tool[]> = {
  storyboard: [
    {
      name: "add_scene",
      description: "Add the next scene in story order. caption = a clear, vivid narration line (retell it well).",
      parameters: obj(
        {
          title: str("2-5 word scene title"),
          caption: str("One narration sentence the audience reads"),
          picture: str("2-4 concrete words to find a picture, e.g. 'ship storm sea'"),
          points: { type: "array", items: { type: "string" }, description: "Up to 3 short steps, only when the scene is a sequence (first/then/finally)" },
          layout: { type: "string", enum: ["title", "steps", "picture"], description: "title = opening/section card, steps = sequence, picture = one moment" },
        },
        ["title", "caption", "picture"]
      ),
    },
    { name: "go_to_scene", description: "Show a scene when the speaker says 'go back', 'next' or names a scene number.", parameters: obj({ number: { type: "integer", description: "1-based scene number" } }, ["number"]) },
  ],
  map: [
    { name: "add_note", description: "Add a sticky note. The core idea/problem uses role 'problem' (main idea in the middle).", parameters: obj({ label: str("2-6 words"), role: { type: "string", enum: ["problem", "cause", "effect", "fix", "actor", "idea"] }, detail: str("Optional short detail") }, ["label", "role"]) },
    { name: "connect", description: "Draw an arrow between two notes (by label), e.g. when the speaker says because / leads to / so.", parameters: obj({ from: str("Label of the start note"), to: str("Label of the end note"), label: str("Optional 1-3 word arrow label") }, ["from", "to"]) },
  ],
  steps: [
    { name: "add_step", description: "Add the next step of a worked problem.", parameters: obj({ title: str("What this step does"), math: str("Working in plain notation: x^2, CO_2, 300 / 150, ->"), explanation: str("One plain sentence why") }, ["title"]) },
    { name: "set_answer", description: "Show the final answer, highlighted.", parameters: obj({ answer: str("Final answer") }, ["answer"]) },
  ],
  flow: [{ name: "add_stage", description: "Add the next stage of a plan or process (auto-connected in order).", parameters: obj({ label: str("2-5 word stage"), detail: str("Timing or detail"), owner: str("Who is responsible") }, ["label"]) }],
  vision: [{ name: "add_picture", description: "Add one picture for a goal, dream, feeling or moment.", parameters: obj({ caption: str("2-6 word caption"), search: str("2-4 concrete words to find the picture") }, ["caption"]) }],
};

const START: Tool = {
  name: "start_board",
  description: "Start a board (only when none is open). storyboard = story/movie/pitch; map = explain a concept or problem; steps = maths/worked problem; flow = plan/process; vision = goals/dreams.",
  parameters: obj({ title: str("Short title"), type: { type: "string", enum: ["storyboard", "map", "steps", "flow", "vision"] } }, ["title", "type"]),
};

/* ---------------- Running tool calls against the board ---------------- */

function run(name: string, a: Record<string, any>): string {
  const b = activeBoard();
  switch (name) {
    case "start_board":
      dispatch("start_board", a);
      return `start_board: ${a.title}`;
    case "add_scene":
      dispatch("add_panel", { title: a.title, caption: a.caption, picture: a.picture, points: a.points, layout: a.layout });
      return `scene: ${a.title}`;
    case "go_to_scene":
      dispatch("present", { index: Math.max(0, Number(a.number) - 1) });
      return `scene ${a.number}`;
    case "add_note":
      dispatch("add_node", { label: a.label, role: a.role, detail: a.detail });
      return `note: ${a.label}`;
    case "edit_item": {
      const item = findOnBoard(String(a.ref ?? ""));
      if (!item) return `no item "${a.ref}"`;
      dispatch("update_item", { id: item.id, patch: patchFor(item, a) });
      return `edited: ${labelOf(item)}`;
    }
    case "rename_board":
      if (b) dispatch("rename_board", { id: b.id, title: a.title });
      return `renamed: ${a.title}`;
    case "set_style":
      dispatch("set_style", { style: a.style });
      return `style: ${a.style}`;
    case "add_picture":
      dispatch("add_tile", a);
      return `picture: ${a.caption}`;
    default:
      dispatch(name, a); // flag_gap, resolve_gap, remove_item, set_summary, connect, add_step, set_answer, add_stage
      return `${name}: ${a.title ?? a.label ?? a.text ?? a.answer ?? a.ref ?? a.from ?? ""}`;
  }
}

// Map the AI's generic fields onto each item kind's real fields.
function patchFor(item: Item, a: Record<string, any>) {
  const p: Record<string, unknown> = {};
  const t = a.title, x = a.text;
  if (item.kind === "panel") Object.assign(p, t && { title: t }, x && { caption: x });
  if (item.kind === "node") Object.assign(p, t && { label: t }, x && { detail: x });
  if (item.kind === "step") Object.assign(p, t && { title: t }, x && { explanation: x }, a.math && { math: a.math });
  if (item.kind === "stage") Object.assign(p, t && { label: t }, x && { detail: x });
  if (item.kind === "tile") Object.assign(p, (t || x) && { caption: t || x });
  return p;
}

// "Draw arrows for me": any sticky the AI left unconnected gets an arrow to/from the main idea.
function autoConnect() {
  const b = activeBoard();
  if (!b || b.type !== "map" || !getState().settings.autoConnect) return;
  const main = b.items.find((i) => i.kind === "node" && i.role === "problem");
  if (!main) return;
  const linked = new Set(b.links.flatMap((l) => [l.from, l.to]));
  for (const n of b.items) {
    if (n.kind !== "node" || n.id === main.id || linked.has(n.id)) continue;
    if (n.role === "effect") dispatch("connect", { from: main.id, to: n.id });
    else dispatch("connect", { from: n.id, to: main.id, label: n.role === "fix" ? "fixes" : undefined });
  }
}

/* ---------------- The prompt ---------------- */

function systemPrompt(b: Board | null) {
  const s = getState().settings;
  const kind = b ? b.type : null;
  const rules = [
    "You are Fabula, a visual storyteller. A person is talking out loud; you turn what they say into a live visual board by calling tools.",
    "They may explain messily, out of order, or with filler words. Retell it clearly and well: good order, vivid short wording, obvious missing steps filled in.",
    "Only call tools. Never answer with prose. If the new speech has nothing new to draw (filler, repetition, small talk), call no tools.",
    "Make ALL the tool calls this speech needs in ONE reply (several calls at once), including arrows between related notes. When everything is drawn, reply with no tool calls.",
    "Don't repeat things already on the board. Labels 2-6 words. Several tool calls per turn are fine.",
    "If they ask to change something (rename, remove, reword, go back, switch style), do exactly that with the edit tools.",
    "When something important is missing, unclear or assumed, call flag_gap with a short question (at most one per turn).",
  ];
  if (kind === "storyboard")
    rules.push(
      `Storyboard: one add_scene per new moment. Start a new scene when ${[s.newSceneOnNext && 'they say "next"', s.newSceneOnPause && "they move on to a new moment"].filter(Boolean).join(" or ") || "they clearly move on"}. Caption = narration line; picture = concrete words.`
    );
  if (kind === "map") rules.push("Sticky Board: the core idea is one note with role 'problem' (the main idea in the middle); add causes/ideas/effects/fixes around it and connect related notes with arrows.");
  if (kind === "steps") rules.push("Maths: one add_step per step with the working in plain notation, then set_answer when solved.");
  if (!b) rules.push("No board is open: call start_board first with the best type, then add the first pieces.");
  if (b && /^untitled/i.test(b.title)) rules.push("The board has no real title yet: also call rename_board with a short, catchy title for what they're explaining.");
  rules.push("For picture words, put the main subject first (e.g. 'dragon night sky', not 'night sky dragon').");
  return rules.join("\n");
}

/* ---------------- Queue: one request at a time; speech that arrives meanwhile is batched ---------------- */

let pending: string[] = [];
let running = false;
const history: string[] = []; // recent speech on the current board, for continuity
let historyBoard: string | null = null;

// Returns the work started, so a hosted server can keep running until it's done.
export function hear(text: string): Promise<void> | undefined {
  const t = text.trim();
  if (!t) return;
  pending.push(t);
  if (!running) return loop();
}

export function forget() {
  pending = [];
}

async function loop() {
  running = true;
  try {
    while (pending.length) {
      const st = getState();
      if (!st.session.listening || st.session.paused || st.settings.engine !== "builtin") {
        pending = [];
        break;
      }
      const speech = pending.join(" ");
      pending = [];
      // Memory belongs to one board: a new board starts fresh.
      const bid = activeBoard()?.id ?? null;
      if (bid !== historyBoard) {
        history.length = 0;
        historyBoard = bid;
      }
      await think(speech);
      autoConnect();
      history.push(speech);
      while (history.length > 6) history.shift();
    }
  } finally {
    running = false;
    setBrainStatus({ busy: false });
  }
}

async function think(speech: string) {
  const p = provider();
  if (!p) {
    setBrainStatus({ ...brainInfo(), busy: false, error: "No AI key yet: add GROQ_API_KEY to .env.local (free at console.groq.com)." });
    return;
  }
  const b = activeBoard();
  const tools = (b ? [...BY_TYPE[b.type], ...COMMON] : [START, ...BY_TYPE.storyboard, ...BY_TYPE.map, ...BY_TYPE.steps, ...COMMON]).map((t) => ({
    type: "function",
    function: t,
  }));
  const user = [
    `Board now:\n${b ? describeBoard() : "(no board open)"}`,
    history.length ? `Earlier they said: ${history.join(" ").slice(-1200)}` : "",
    `New speech: "${speech}"`,
  ]
    .filter(Boolean)
    .join("\n\n");

  setBrainStatus({ ...brainInfo(), busy: true, error: undefined });
  const messages: any[] = [
    { role: "system", content: systemPrompt(b) },
    { role: "user", content: user },
  ];
  const done: string[] = [];
  let model = p.models[0];

  // Agent loop: the AI calls an action, hears the result, and continues until it has
  // drawn everything for this bit of speech (some models do one action per reply).
  for (let round = 0; round < 8; round++) {
    const r = await chat(p, model, tools, messages);
    if (!r.ok) {
      setBrainStatus({ ...brainInfo(), busy: false, error: r.error, lastActions: done.slice(-6) });
      return;
    }
    model = r.model;
    // Paused while the AI was thinking: draw nothing more.
    if (getState().session.paused || !getState().session.listening) break;
    const msg = r.message;
    const calls: any[] = msg?.tool_calls ?? [];
    if (!calls.length) break;
    // A new board must exist before anything is added to it.
    calls.sort((x, y) => (x.function?.name === "start_board" ? -1 : y.function?.name === "start_board" ? 1 : 0));
    messages.push({ role: "assistant", content: msg.content ?? "", tool_calls: calls });
    for (const c of calls) {
      let result: string;
      try {
        result = run(c.function.name, JSON.parse(c.function.arguments || "{}"));
        done.push(result);
      } catch (e: any) {
        result = `failed: ${e?.message ?? e}`;
      }
      messages.push({ role: "tool", tool_call_id: c.id, content: `ok: ${result}` });
    }
    setBrainStatus({ busy: true, lastActions: done.slice(-6), lastAt: Date.now() });
  }
  setBrainStatus({ ...brainInfo(), model, busy: false, error: undefined, lastAt: Date.now(), lastActions: done.slice(-6) });
}

// One request, with retries on rate limits and fallback to the next model if one is unavailable.
async function chat(p: Provider, preferred: string, tools: unknown[], messages: unknown[]): Promise<{ ok: true; message: any; model: string } | { ok: false; error: string }> {
  let lastErr = "";
  const models = [preferred, ...p.models.filter((m) => m !== preferred)];
  const limited = new Map<string, number>(); // model -> seconds to wait
  for (let pass = 0; pass < 2; pass++) {
   for (const model of models) {
    // Second pass: every model was rate-limited; wait for the soonest one, once.
    if (pass === 1) {
      if (!limited.has(model)) continue;
      const wait = Math.min(...limited.values());
      setBrainStatus({ busy: true, error: `Free limit reached, waiting ${Math.ceil(wait)}s…` });
      await new Promise((r) => setTimeout(r, Math.min(wait, 20) * 1000));
      limited.clear();
    }
    for (let attempt = 0; attempt < 1; attempt++) {
      const res = await fetch(`${p.base}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${p.key}` },
        body: JSON.stringify({ model, temperature: 0.3, max_tokens: 1200, tool_choice: "auto", parallel_tool_calls: true, tools, messages }),
        signal: AbortSignal.timeout(25_000),
      }).catch((e) => ({ ok: false, status: 0, text: async () => String(e?.message ?? e), headers: new Headers() }) as unknown as Response);
      if (res.ok) {
        const json: any = await res.json();
        return { ok: true, message: json?.choices?.[0]?.message, model };
      }
      const body = (await res.text()).slice(0, 300);
      lastErr = `${p.name} ${res.status}: ${body}`;
      console.warn("[fabula brain]", lastErr);
      if (res.status === 429) {
        limited.set(model, Number(res.headers.get("retry-after")) || 4);
        break; // try the next model now; each has its own free allowance
      }
      if (res.status === 401 || res.status === 402 || res.status === 403) return { ok: false, error: `${p.name} rejected the key (${res.status}). Check the key in .env.local.` };
      break; // 400/404/5xx: try the next model
    }
   }
   if (!limited.size) break;
  }
  return { ok: false, error: `Couldn't reach the AI. ${lastErr.slice(0, 160)}` };
}

