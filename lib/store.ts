import { EventEmitter } from "events";
import { readFileSync, promises as fs } from "fs";
import path from "path";
import { cloud, redis } from "./cloud";
import { findImage } from "./images";
import type {
  Board,
  BoardType,
  BrainStatus,
  Caption,
  EquationMode,
  FabulaState,
  Picture,
  PictureStyle,
  Presentation,
  SceneLayout,
  ScenePoint,
  Session,
  Settings,
  Gap,
  Item,
  MapNode,
  NodeRole,
  Panel,
  Stage,
  Step,
  Tile,
} from "./types";

type Store = {
  boards: Map<string, Board>;
  activeId: string | null;
  settings: Settings;
  session: Session;
  captions: Caption[];
  present: Presentation;
  voiceosSeenAt?: number;
  brain: BrainStatus;
  lastEvent?: FabulaState["lastEvent"];
  emitter: EventEmitter;
  version: number; // bumps on every saved change (cloud mode: newest copy in Redis wins)
};

export const DEFAULT_SETTINGS: Settings = {
  engine: "builtin",
  pictureStyle: "cartoons",
  equations: "drawn",
  autoConnect: true,
  newSceneOnPause: true,
  newSceneOnNext: true,
  appLanguage: "en",
  speakLanguage: "auto",
  interpret: false,
  targets: ["en", "fr", "pt", "zh"],
  captionsOnBoard: true,
  spokenVoice: false,
  translatePictures: false,
  showOriginal: true,
  saveTranscripts: false,
  askOtherSpeakers: true,
  reduceMotion: false,
  largeCaptions: false,
};

// Boards are saved to one JSON file so they survive restarts. No database needed.
const DATA_FILE = path.join(process.cwd(), "data", "boards.json");

function load(): Pick<Store, "boards" | "activeId" | "settings"> {
  try {
    const raw = JSON.parse(readFileSync(DATA_FILE, "utf8")) as { boards: Board[]; activeId: string | null; settings?: Partial<Settings> };
    const boards = new Map(raw.boards.map((b) => [b.id, b]));
    // Pictures that were still generating when the server stopped will never finish.
    for (const b of boards.values())
      for (const i of b.items)
        if ((i.kind === "panel" || i.kind === "tile") && i.image?.status === "pending") i.image.status = "failed";
    return {
      boards,
      activeId: raw.activeId && boards.has(raw.activeId) ? raw.activeId : null,
      settings: { ...DEFAULT_SETTINGS, ...(raw.settings ?? {}) },
    };
  } catch {
    return { boards: new Map(), activeId: null, settings: { ...DEFAULT_SETTINGS } };
  }
}

let saveTimer: NodeJS.Timeout | null = null;
function scheduleSave() {
  if (cloud) return; // hosted: saved to Redis by flush()
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    try {
      await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
      const tmp = `${DATA_FILE}.tmp`;
      await fs.writeFile(
        tmp,
        JSON.stringify({ boards: [...store.boards.values()], activeId: store.activeId, settings: store.settings }, null, 2)
      );
      await fs.rename(tmp, DATA_FILE);
    } catch (e) {
      console.error("[fabula] Could not save boards:", e);
    }
  }, 300);
}

// Survive Next.js hot reloads and share one store across route handlers.
const g = globalThis as unknown as { __fabula?: Store };
if (!g.__fabula) {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(100);
  g.__fabula = {
    ...load(),
    session: { listening: false, paused: false, elapsedMs: 0 },
    captions: [],
    present: { index: 0, black: false, frozen: false, durationMin: 10 },
    brain: { configured: false, busy: false },
    emitter,
    version: 0,
  };
}
const store = g.__fabula;
// Older in-memory stores (hot reload) may miss newer fields.
store.settings ??= { ...DEFAULT_SETTINGS };
store.session ??= { listening: false, paused: false, elapsedMs: 0 };
store.captions ??= [];
store.present ??= { index: 0, black: false, frozen: false, durationMin: 10 };
store.brain ??= { configured: false, busy: false };
store.version ??= 0;

/* ---------- Cloud sync (hosted on Vercel: every request may run on a fresh server) ---------- */

const STATE_KEY = "fabula:state";
let dirty = false;

// Pull the newest saved copy from Redis before reading or changing anything. No-op locally.
export async function sync() {
  if (!cloud) return;
  let raw: string | null = null;
  try {
    raw = await redis<string>(["GET", STATE_KEY]);
  } catch (e) {
    console.error("[fabula] Could not load boards:", e);
    return;
  }
  if (!raw) return;
  const d = JSON.parse(raw);
  if (typeof d.version !== "number" || d.version <= store.version) return;
  store.boards = new Map((d.boards as Board[]).map((b) => [b.id, b]));
  store.activeId = d.activeId && store.boards.has(d.activeId) ? d.activeId : null;
  store.settings = { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) };
  store.session = d.session ?? store.session;
  store.captions = d.captions ?? [];
  store.present = d.present ?? store.present;
  store.voiceosSeenAt = d.voiceosSeenAt;
  store.lastEvent = d.lastEvent;
  store.version = d.version;
  for (const b of store.boards.values()) fitKind(b);
}

// Save to Redis if anything changed since the last save. No-op locally (disk saves on its own).
export async function flush() {
  if (!cloud || !dirty) return;
  dirty = false;
  store.version += 1;
  const snapshot = {
    version: store.version,
    boards: [...store.boards.values()],
    activeId: store.activeId,
    settings: store.settings,
    session: store.session,
    captions: store.captions.slice(-40),
    present: store.present,
    voiceosSeenAt: store.voiceosSeenAt,
    lastEvent: store.lastEvent,
  };
  try {
    await redis(["SET", STATE_KEY, JSON.stringify(snapshot)]);
  } catch (e) {
    dirty = true;
    console.error("[fabula] Could not save boards:", e);
  }
}

// Mark as changed and save (used by routes after an action).
export async function commit() {
  dirty = true;
  await flush();
}

// Changes since the page last got the state (the live stream sends again when this moves).
export const stateVersion = () => store.version;

// Background work (pictures, Fabula's own AI) that must finish after the response is sent.
// Routes hand settle() to Next's after(), so the hosted function stays alive until it's done.
const pending = new Set<Promise<unknown>>();
export function track(p: Promise<unknown>) {
  pending.add(p);
  p.finally(() => pending.delete(p)).catch(() => {});
}
export async function settle() {
  while (pending.size) await Promise.allSettled([...pending]);
}

const uid = () => Math.random().toString(36).slice(2, 10);
const norm = (s: string) => s.trim().toLowerCase();

export function getState(): FabulaState {
  const board = store.activeId ? store.boards.get(store.activeId) ?? null : null;
  return {
    board,
    history: [...store.boards.values()]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((b) => ({
        id: b.id,
        title: b.title,
        type: b.type,
        summary: b.summary,
        updatedAt: b.updatedAt,
        count: b.items.length,
        cover: b.items
          .map((i) => (i.kind === "panel" || i.kind === "tile" ? i.image : undefined))
          .find((img) => img?.status === "ready")?.url,
        folder: b.folder,
      })),
    settings: store.settings,
    session: store.session,
    captions: store.captions,
    present: store.present,
    voiceosSeenAt: store.voiceosSeenAt,
    brain: store.brain,
    lastEvent: store.lastEvent,
  };
}

export function subscribe(fn: (s: FabulaState) => void) {
  store.emitter.on("change", fn);
  return () => store.emitter.off("change", fn);
}

function touch(action: string, label?: string) {
  const b = active();
  if (b) b.updatedAt = Date.now();
  store.lastEvent = { action, at: Date.now(), label };
  dirty = true;
  store.emitter.emit("change", getState());
  scheduleSave();
}

const styleOf = (b: Board): PictureStyle => b.style ?? store.settings.pictureStyle;

// Find a picture in the background (style decides where: photos, cartoons, sketch, icons);
// the board updates live when it's ready. `mini` = small line icon for stickies and cards.
type Loc = { itemId: string; point?: number };
// Where a picture goes, by ids, so it can be found again after a reload from Redis.
function locate(b: Board, t: object): Loc | null {
  for (const i of b.items) {
    if (i === t) return { itemId: i.id };
    if (i.kind === "panel" && i.points) {
      const k = i.points.indexOf(t as ScenePoint);
      if (k >= 0) return { itemId: i.id, point: k };
    }
  }
  return null;
}
function resolve(b: Board, loc: Loc): { image?: Picture } | undefined {
  const item = b.items.find((i) => i.id === loc.itemId);
  if (!item) return undefined;
  if (loc.point === undefined) return item as { image?: Picture };
  return item.kind === "panel" ? item.points?.[loc.point] : undefined;
}

function paint(board: Board, target: { image?: Picture }, search: string, prompt = search, mini = false) {
  const style: PictureStyle = mini ? "sketch" : styleOf(board);
  target.image = { status: "pending", prompt, search, style };
  const loc = locate(board, target);
  const boardId = board.id;
  track(
    findImage({ id: `${uid()}${Date.now().toString(36)}`, boardId, search, prompt, style, mini })
      .then((r) => ({ ok: true as const, r }))
      .catch((e) => {
        console.warn("[fabula] Picture failed:", e?.message ?? e);
        return { ok: false as const };
      })
      .then(async (res) => {
        await sync();
        const b = store.boards.get(boardId);
        if (!b) return;
        const t = loc ? resolve(b, loc) : target;
        // Skip if the picture was swapped or the item removed meanwhile.
        if (!t || t.image?.status !== "pending" || t.image.prompt !== prompt || t.image.search !== search) return;
        t.image = res.ok ? { status: "ready", prompt, search, style, ...res.r } : { status: "failed", prompt, search, style };
        touch("picture_ready", search);
        await flush();
      })
  );
}

function active(): Board | null {
  return store.activeId ? store.boards.get(store.activeId) ?? null : null;
}

function requireBoard(): Board {
  const b = active();
  if (!b) throw new Error("No board yet. Call start_board first.");
  return b;
}

// Each board kind only draws its own items (a problem map shows notes, not maths steps).
const KIND_OF_ITEM: Record<string, BoardType> = { panel: "storyboard", node: "map", step: "steps", stage: "flow", tile: "vision" };
const ownItems = (b: Board) => b.items.filter((i) => KIND_OF_ITEM[i.kind] === b.type).length;

// If nothing on the board would be hidden, switch it to the kind it actually holds.
function fitKind(b: Board) {
  const kinds = new Set(b.items.map((i) => KIND_OF_ITEM[i.kind]).filter(Boolean));
  if (kinds.size === 1 && !kinds.has(b.type)) b.type = [...kinds][0];
  else if (kinds.size === 0 && b.answer && b.type !== "steps") b.type = "steps";
}

// Board for a new item of `kind`: the open one (switched to that kind if it holds nothing of its own yet),
// or, if it already holds other things, a new board of the right kind so the item isn't hidden.
function boardFor(kind: BoardType, title: string): Board {
  const b = requireBoard();
  if (b.type === kind) return b;
  if (ownItems(b) === 0) {
    b.type = kind;
    return b;
  }
  return startBoard({ title: title || b.title, type: kind });
}

// For the built-in AI: update its status (shown on screen) and look things up on the board.
export function setBrainStatus(patch: Partial<BrainStatus>) {
  store.brain = { ...store.brain, ...patch };
  store.emitter.emit("change", getState());
}
export const activeBoard = () => active();
export const findOnBoard = (ref: string) => {
  const b = active();
  return b ? findItem(b, ref) : undefined;
};

export function labelOf(item: Item): string {
  if (item.kind === "panel" || item.kind === "step") return item.title;
  if (item.kind === "tile") return item.caption;
  return item.label;
}

function findItem(b: Board, ref: string): Item | undefined {
  const r = norm(ref);
  return (
    b.items.find((i) => i.id === ref) ??
    b.items.find((i) => norm(labelOf(i)) === r) ??
    b.items.find((i) => norm(labelOf(i)).includes(r) || r.includes(norm(labelOf(i))))
  );
}

// ---------- Actions ----------

export function startBoard(input: { title: string; type: BoardType; summary?: string }) {
  // A board made from the home screen ("Start listening") is still empty: VoiceOS names it
  // and fills it instead of making another one, and keeps the board kind the user picked.
  const cur = active();
  if (cur && cur.items.length === 0 && cur.pickedByUser) {
    // It's empty, so take the kind VoiceOS picked for what you're explaining (a story -> storyboard, maths -> steps).
    if (input.type) cur.type = input.type;
    cur.autoKind = false;
    cur.title = input.title || cur.title;
    if (input.summary) cur.summary = input.summary;
    touch("start_board", cur.title);
    return cur;
  }
  const board: Board = {
    id: uid(),
    title: input.title,
    type: input.type,
    summary: input.summary,
    items: [],
    links: [],
    gaps: [],
    style: store.settings.pictureStyle,
    equations: store.settings.equations,
    updatedAt: Date.now(),
  };
  store.boards.set(board.id, board);
  store.activeId = board.id;
  store.present.index = 0;
  touch("start_board", input.title);
  return board;
}

// Top bar: change the open board's kind. Only while it holds nothing that kind can't show; otherwise
// a fresh board of that kind is started (never another existing board).
export function setType(input: { type: BoardType }) {
  const b = requireBoard();
  if (b.type === input.type) return b;
  if (b.items.length === 0) {
    b.type = input.type;
    b.autoKind = false;
    store.present.index = 0;
    touch("set_type", b.title);
    return b;
  }
  const wasListening = store.session.listening;
  const made = newBoard({ type: input.type, style: b.style, equations: b.equations, folder: b.folder });
  if (!wasListening) listen({ cmd: "stop" });
  return made;
}

export function switchBoard(ref: string) {
  const r = norm(ref);
  const b =
    store.boards.get(ref) ??
    [...store.boards.values()].find((x) => norm(x.title).includes(r) || r.includes(norm(x.title)));
  if (!b) throw new Error(`No board matching "${ref}".`);
  store.activeId = b.id;
  touch("switch_board", b.title);
  return b;
}

export function addPanel(
  input: Omit<Panel, "id" | "kind" | "createdAt" | "points"> & { picture?: string; points?: (string | { text: string; picture?: string })[] }
) {
  const b = boardFor("storyboard", input.title);
  const { image: _ignored, picture, points, notes: _n, ...rest } = input as typeof input & { image?: unknown; notes?: unknown };
  const pts: ScenePoint[] = (points ?? []).slice(0, 3).map((p) => (typeof p === "string" ? { text: p } : { text: p.text }));
  const panel: Panel = { id: uid(), kind: "panel", createdAt: Date.now(), ...rest, points: pts.length ? pts : undefined };
  if (!panel.layout) panel.layout = pts.length ? "steps" : "picture";
  b.items.push(panel);
  (points ?? []).slice(0, 3).forEach((p, k) => {
    const words = typeof p === "string" ? p : p.picture || p.text;
    paint(b, pts[k], words, words);
  });
  store.present.index = b.items.filter((i) => i.kind === "panel").length - 1;
  const who = panel.characters?.length ? ` Characters: ${panel.characters.join(", ")}.` : "";
  const mood = panel.mood ? ` Mood: ${panel.mood}.` : "";
  paint(b, panel, picture?.trim() || `${panel.title} ${panel.caption}`, `Scene from "${b.title}": ${panel.title}. ${panel.caption}${who}${mood}`);
  touch("add_panel", panel.title);
  return panel;
}

export function addNode(input: { label: string; role: NodeRole; detail?: string }) {
  const b = boardFor("map", input.label);
  const existing = findItem(b, input.label);
  if (existing && existing.kind === "node") {
    existing.role = input.role;
    if (input.detail) existing.detail = input.detail;
    touch("update_node", existing.label);
    return existing;
  }
  const node: MapNode = { id: uid(), kind: "node", createdAt: Date.now(), ...input };
  b.items.push(node);
  paint(b, node, node.label, node.label, true);
  touch("add_node", node.label);
  return node;
}

export function addStage(input: { label: string; detail?: string; owner?: string }) {
  const b = boardFor("flow", input.label);
  const prev = [...b.items].reverse().find((i) => i.kind === "stage");
  const stage: Stage = { id: uid(), kind: "stage", createdAt: Date.now(), ...input };
  b.items.push(stage);
  paint(b, stage, stage.label, stage.label, true);
  if (prev) b.links.push({ id: uid(), from: prev.id, to: stage.id });
  touch("add_stage", stage.label);
  return stage;
}

export function addStep(input: { title: string; math?: string; explanation?: string }) {
  const b = boardFor("steps", input.title);
  const step: Step = { id: uid(), kind: "step", createdAt: Date.now(), ...input };
  b.items.push(step);
  touch("add_step", step.title);
  return step;
}

export function addTile(input: { caption: string; search?: string; prompt?: string }) {
  const b = boardFor("vision", input.caption);
  const tile: Tile = {
    id: uid(),
    kind: "tile",
    caption: input.caption,
    image: { status: "pending", prompt: "" },
    createdAt: Date.now(),
  };
  b.items.push(tile);
  paint(b, tile, input.search?.trim() || input.prompt?.trim() || input.caption, input.prompt?.trim() || input.caption);
  touch("add_tile", tile.caption);
  return tile;
}

// Find a different picture for a panel or tile, optionally with new search words.
export function redraw(input: { ref: string; prompt?: string; search?: string }) {
  const b = requireBoard();
  const item = findItem(b, input.ref);
  if (!item || (item.kind !== "panel" && item.kind !== "tile")) throw new Error(`No picture matching "${input.ref}".`);
  const words = input.search?.trim() || input.prompt?.trim();
  paint(b, item, words || item.image?.search || labelOf(item), words || item.image?.prompt || labelOf(item));
  touch("redraw", labelOf(item));
  return item;
}

export function connect(input: { from: string; to: string; label?: string }) {
  const b = requireBoard();
  const ensure = (ref: string) =>
    findItem(b, ref) ?? addNode({ label: ref, role: b.type === "map" ? "idea" : "idea" });
  const from = ensure(input.from);
  const to = ensure(input.to);
  const link = { id: uid(), from: from.id, to: to.id, label: input.label };
  b.links.push(link);
  touch("connect", `${labelOf(from)} → ${labelOf(to)}`);
  return link;
}

export function setAnswer(answer: string) {
  const b = boardFor("steps", "Worked answer");
  b.answer = answer;
  touch("set_answer", answer);
  return b;
}

export function flagGap(text: string) {
  const b = requireBoard();
  const gap: Gap = { id: uid(), text, resolved: false, createdAt: Date.now() };
  b.gaps.push(gap);
  touch("flag_gap", text);
  return gap;
}

export function resolveGap(ref: string) {
  const b = requireBoard();
  const r = norm(ref);
  const gap =
    b.gaps.find((g) => g.id === ref) ??
    b.gaps.find((g) => !g.resolved && (norm(g.text).includes(r) || r.includes(norm(g.text))));
  if (!gap) throw new Error(`No open gap matching "${ref}".`);
  gap.resolved = true;
  touch("resolve_gap", gap.text);
  return gap;
}

export function setSummary(summary: string) {
  const b = requireBoard();
  b.summary = summary;
  touch("set_summary", summary);
  return b;
}

export function removeItem(ref: string) {
  const b = requireBoard();
  const item = findItem(b, ref);
  if (!item) throw new Error(`Nothing on the board matches "${ref}".`);
  b.items = b.items.filter((i) => i.id !== item.id);
  b.links = b.links.filter((l) => l.from !== item.id && l.to !== item.id);
  touch("remove_item", labelOf(item));
  return item;
}

export function undo() {
  const b = requireBoard();
  const last = [...b.items].sort((a, c) => c.createdAt - a.createdAt)[0];
  if (!last) throw new Error("Board is empty.");
  return removeItem(last.id);
}

// ---------- Board management (home screen) ----------

function boardById(id: string): Board {
  const b = store.boards.get(id);
  if (!b) throw new Error("That board no longer exists.");
  return b;
}

export function closeBoard() {
  store.activeId = null;
  touch("close_board");
}

export function renameBoard(input: { id: string; title: string }) {
  const b = boardById(input.id);
  const title = input.title.trim();
  if (!title) throw new Error("Title can't be empty.");
  b.title = title;
  b.updatedAt = Date.now();
  touch("rename_board", title);
  return b;
}

export function deleteBoard(input: { id: string }) {
  const b = boardById(input.id);
  store.boards.delete(b.id);
  if (store.activeId === b.id) store.activeId = null;
  touch("delete_board", b.title);
  // Remove its pictures from disk (best effort).
  for (const i of b.items) {
    const url = i.kind === "panel" || i.kind === "tile" ? i.image?.url : undefined;
    if (url?.startsWith("/api/image/")) fs.unlink(path.join(process.cwd(), "data", "images", path.basename(url))).catch(() => {});
  }
  return { id: b.id };
}

export function duplicateBoard(input: { id: string }) {
  const src = boardById(input.id);
  const copy: Board = JSON.parse(JSON.stringify(src));
  const idMap = new Map<string, string>();
  copy.id = uid();
  copy.title = `${src.title} (copy)`;
  for (const i of copy.items) {
    const n = uid();
    idMap.set(i.id, n);
    i.id = n;
  }
  copy.links = copy.links.map((l) => ({ ...l, id: uid(), from: idMap.get(l.from) ?? l.from, to: idMap.get(l.to) ?? l.to }));
  copy.gaps = copy.gaps.map((g) => ({ ...g, id: uid() }));
  copy.updatedAt = Date.now();
  store.boards.set(copy.id, copy);
  store.activeId = copy.id;
  touch("duplicate_board", copy.title);
  return copy;
}

// ---------- Editing by hand ----------

const EDITABLE: Record<Item["kind"], string[]> = {
  panel: ["title", "caption", "emoji", "characters", "mood"],
  node: ["label", "role", "detail"],
  step: ["title", "math", "explanation"],
  stage: ["label", "detail", "owner"],
  tile: ["caption"],
};

export function updateItem(input: { id: string; patch: Record<string, unknown> }) {
  const b = requireBoard();
  const item = b.items.find((i) => i.id === input.id);
  if (!item) throw new Error("That item no longer exists.");
  for (const [k, v] of Object.entries(input.patch ?? {})) {
    if (!EDITABLE[item.kind].includes(k)) continue;
    const empty = v === "" || v === null || (Array.isArray(v) && v.length === 0);
    if (empty && (k === "title" || k === "label" || k === "caption" || k === "role")) continue; // required
    (item as any)[k] = empty ? undefined : v;
  }
  touch("update_item", labelOf(item));
  return item;
}

// Move an item so it sits right before `beforeId` (or at the end when beforeId is missing).
export function moveItem(input: { id: string; beforeId?: string | null }) {
  const b = requireBoard();
  const from = b.items.findIndex((i) => i.id === input.id);
  if (from < 0) throw new Error("That item no longer exists.");
  const [item] = b.items.splice(from, 1);
  const to = input.beforeId ? b.items.findIndex((i) => i.id === input.beforeId) : -1;
  if (to < 0) b.items.push(item);
  else b.items.splice(to, 0, item);
  // Flow stages are linked in order, so rebuild those arrows to match.
  if (b.type === "flow") {
    const stages = b.items.filter((i) => i.kind === "stage");
    b.links = stages.slice(1).map((s, k) => ({ id: uid(), from: stages[k].id, to: s.id }));
  }
  touch("move_item", labelOf(item));
  return item;
}

export function removeLink(input: { id: string }) {
  const b = requireBoard();
  b.links = b.links.filter((l) => l.id !== input.id);
  touch("remove_link");
}

export function setGap(input: { id: string; resolved?: boolean; remove?: boolean; text?: string }) {
  const b = requireBoard();
  const gap = b.gaps.find((g) => g.id === input.id);
  if (!gap) throw new Error("That note no longer exists.");
  if (input.remove) b.gaps = b.gaps.filter((g) => g.id !== gap.id);
  else {
    if (typeof input.resolved === "boolean") gap.resolved = input.resolved;
    if (input.text?.trim()) gap.text = input.text.trim();
  }
  touch("update_gap", gap.text);
  return gap;
}

// ---------- Pen drawing ----------

export function addStroke(input: { color: string; width: number; highlighter?: boolean; points: number[] }) {
  const b = requireBoard();
  const pts = (Array.isArray(input.points) ? input.points : []).slice(0, 8000).map((n) => Math.round(Number(n) * 10) / 10);
  if (pts.length < 2 || pts.some((n) => !Number.isFinite(n))) throw new Error("Empty stroke.");
  const stroke = {
    id: uid(),
    color: /^#[0-9a-f]{3,8}$/i.test(input.color) ? input.color : "#1d1d1f",
    width: Math.min(40, Math.max(1, Number(input.width) || 3)),
    highlighter: !!input.highlighter,
    points: pts,
  };
  (b.ink ??= []).push(stroke);
  touch("ink");
  return { id: stroke.id };
}

export function removeStroke(input: { id?: string; last?: boolean }) {
  const b = requireBoard();
  if (!b.ink?.length) return;
  if (input.last) b.ink.pop();
  else b.ink = b.ink.filter((s) => s.id !== input.id);
  touch("ink");
}

export function clearInk() {
  const b = requireBoard();
  b.ink = [];
  touch("ink");
}

// ---------- Settings, listening session, captions, presenting ----------

export function setSettings(input: { patch: Partial<Settings> }) {
  const p = input.patch ?? {};
  for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    if (k in p && typeof (p as any)[k] === typeof DEFAULT_SETTINGS[k]) (store.settings as any)[k] = (p as any)[k];
  }
  touch("settings");
  return store.settings;
}

// A new board from the home screen: user's kind + style, and listening starts right away.
export function newBoard(input: { type: BoardType; title?: string; style?: PictureStyle; equations?: EquationMode; folder?: string; auto?: boolean }) {
  const style = input.style ?? store.settings.pictureStyle;
  const equations = input.equations ?? store.settings.equations;
  store.settings.pictureStyle = style;
  store.settings.equations = equations;
  const board: Board = {
    id: uid(),
    title: input.title?.trim() || "Untitled board",
    type: input.type,
    items: [],
    links: [],
    gaps: [],
    style,
    equations,
    folder: input.folder,
    pickedByUser: true,
    autoKind: input.auto || undefined,
    updatedAt: Date.now(),
  };
  store.boards.set(board.id, board);
  store.activeId = board.id;
  store.present.index = 0;
  listen({ cmd: "start" });
  touch("new_board", board.title);
  return board;
}

export function listen(input: { cmd: "start" | "pause" | "resume" | "stop" }) {
  const s = store.session;
  const now = Date.now();
  const bank = () => {
    if (s.runningSince) s.elapsedMs += now - s.runningSince;
    s.runningSince = undefined;
  };
  if (input.cmd === "start") {
    Object.assign(s, { listening: true, paused: false, elapsedMs: 0, runningSince: now });
    store.captions = [];
  } else if (input.cmd === "pause" && s.listening && !s.paused) {
    bank();
    s.paused = true;
  } else if (input.cmd === "resume" && s.listening && s.paused) {
    s.paused = false;
    s.runningSince = now;
  } else if (input.cmd === "stop") {
    bank();
    s.listening = false;
    s.paused = false;
    if (!store.settings.saveTranscripts) store.captions = [];
  }
  touch(`listen_${input.cmd}`);
  return s;
}

let lastBrowserCaption = 0;

// A line of what the speaker said (from VoiceOS or the browser's speech recognition).
export function addCaption(input: { text: string; final?: boolean; source?: "voiceos" | "browser" }) {
  const text = String(input.text ?? "").trim().slice(0, 600);
  if (!text) return;
  const source = input.source ?? "browser";
  const final = input.final !== false;
  // The browser's live captions win; VoiceOS transcripts fill in when the browser isn't captioning.
  if (source === "browser") lastBrowserCaption = Date.now();
  else if (Date.now() - lastBrowserCaption < 10_000) return;
  // Replace the previous interim line from the same source instead of stacking them.
  const last = store.captions[store.captions.length - 1];
  if (last && !last.final && last.source === source) store.captions.pop();
  store.captions.push({ id: uid(), text, at: Date.now(), source, final });
  store.captions = store.captions.slice(-30);
  // Speaker notes: what was said while a storyboard scene was being built.
  const b = active();
  if (final && b?.type === "storyboard") {
    const panels = b.items.filter((i): i is Panel => i.kind === "panel");
    const cur = panels[Math.min(store.present.index, panels.length - 1)];
    if (cur) cur.notes = [...(cur.notes ?? []), text].slice(-6);
  }
  touch("caption");
}

export function setPresent(input: Partial<Presentation> & { step?: number }) {
  const b = active();
  const count = b ? Math.max(1, b.items.filter((i) => i.kind === "panel" || i.kind === "tile").length) : 1;
  const p = store.present;
  if (typeof input.step === "number") p.index += input.step;
  if (typeof input.index === "number") p.index = input.index;
  p.index = Math.max(0, Math.min(count - 1, p.index));
  if (typeof input.black === "boolean") p.black = input.black;
  if (typeof input.frozen === "boolean") p.frozen = input.frozen;
  if (typeof input.durationMin === "number") p.durationMin = Math.max(1, Math.min(120, input.durationMin));
  if (typeof input.startedAt === "number") p.startedAt = input.startedAt;
  touch("present");
  return p;
}

// Switch the picture style of the open board; every picture is found again in the new style.
export function setBoardStyle(input: { style: PictureStyle }) {
  const b = requireBoard();
  if (!["photos", "cartoons", "sketch", "icons"].includes(input.style)) throw new Error("Unknown style.");
  b.style = input.style;
  store.settings.pictureStyle = input.style;
  for (const i of b.items) {
    if (i.kind === "panel" || i.kind === "tile") {
      const words = i.image?.search || labelOf(i);
      paint(b, i, words, i.image?.prompt || words);
    }
    if (i.kind === "panel") for (const pt of i.points ?? []) paint(b, pt, pt.image?.search || pt.text, pt.text);
  }
  touch("set_style", input.style);
  return b;
}

export function setBoardOptions(input: { equations?: EquationMode; folder?: string | null; layout?: { id: string; value: SceneLayout } }) {
  const b = requireBoard();
  if (input.equations && ["drawn", "typed", "pen"].includes(input.equations)) {
    b.equations = input.equations;
    store.settings.equations = input.equations;
  }
  if (input.folder !== undefined) b.folder = input.folder || undefined;
  if (input.layout) {
    const panel = b.items.find((i) => i.id === input.layout!.id);
    if (panel?.kind === "panel" && ["title", "steps", "picture"].includes(input.layout.value)) panel.layout = input.layout.value;
  }
  touch("board_options");
  return b;
}

export function setFolder(input: { id: string; folder: string | null }) {
  const b = boardById(input.id);
  b.folder = input.folder || undefined;
  touch("set_folder", b.title);
  return b;
}

// Actions VoiceOS uses to draw. They're refused while the user has paused Fabula.
const DRAWING = new Set(["start_board", "add_panel", "add_tile", "redraw", "add_node", "connect", "add_step", "set_answer", "add_stage", "flag_gap", "resolve_gap", "set_summary", "remove_item", "switch_board"]);

export function dispatchFrom(source: string | null, action: string, args: Record<string, any> = {}) {
  if (source === "voiceos") {
    store.voiceosSeenAt = Date.now();
    if (DRAWING.has(action)) {
      // VoiceOS is drawing: turn off Fabula's own AI so the same speech isn't drawn twice.
      if (store.settings.engine !== "voiceos") store.settings.engine = "voiceos";
      if (store.session.paused) throw new Error("PAUSED");
      if (!store.session.listening) listen({ cmd: "start" });
    }
  }
  return dispatch(action, args);
}

export function resetAll() {
  store.boards.clear();
  store.activeId = null;
  touch("reset");
}

// Plain-text description so the voice agent can summarize / reason about the board.
export function describeBoard(): string {
  const b = active();
  if (!b) return "No board yet.";
  const name = (id: string) => {
    const i = b.items.find((x) => x.id === id);
    return i ? labelOf(i) : "?";
  };
  const lines: string[] = [`Board: "${b.title}" (type: ${b.type})`];
  if (b.summary) lines.push(`Summary: ${b.summary}`);
  b.items.forEach((i, idx) => {
    if (i.kind === "panel")
      lines.push(`Panel ${idx + 1}: ${i.title} — ${i.caption}${i.characters?.length ? ` [${i.characters.join(", ")}]` : ""}`);
    if (i.kind === "node") lines.push(`${i.role.toUpperCase()}: ${i.label}${i.detail ? ` — ${i.detail}` : ""}`);
    if (i.kind === "step") lines.push(`Step ${idx + 1}: ${i.title}${i.math ? ` | ${i.math}` : ""}${i.explanation ? ` — ${i.explanation}` : ""}`);
    if (i.kind === "tile") lines.push(`Picture ${idx + 1}: ${i.caption}`);
    if (i.kind === "stage") lines.push(`Stage ${idx + 1}: ${i.label}${i.owner ? ` (owner: ${i.owner})` : ""}${i.detail ? ` — ${i.detail}` : ""}`);
  });
  b.links.forEach((l) => lines.push(`LINK: ${name(l.from)} → ${name(l.to)}${l.label ? ` (${l.label})` : ""}`));
  if (b.answer) lines.push(`ANSWER: ${b.answer}`);
  const open = b.gaps.filter((g) => !g.resolved);
  if (open.length) lines.push(`OPEN GAPS: ${open.map((g) => g.text).join("; ")}`);
  return lines.join("\n");
}

// Dispatcher used by the HTTP API (and therefore by the MCP server).
export function dispatch(action: string, args: Record<string, any> = {}) {
  switch (action) {
    case "start_board":
      return startBoard(args as any);
    case "switch_board":
      return switchBoard(args.ref);
    case "add_panel":
      return addPanel(args as any);
    case "add_node":
      return addNode(args as any);
    case "add_stage":
      return addStage(args as any);
    case "add_tile":
      return addTile(args as any);
    case "redraw":
      return redraw(args as any);
    case "add_step":
      return addStep(args as any);
    case "connect":
      return connect(args as any);
    case "set_answer":
      return setAnswer(args.answer);
    case "flag_gap":
      return flagGap(args.text);
    case "resolve_gap":
      return resolveGap(args.ref);
    case "set_summary":
      return setSummary(args.summary);
    case "remove_item":
      return removeItem(args.ref);
    case "undo":
      return undo();
    case "close_board":
      return closeBoard();
    case "rename_board":
      return renameBoard(args as any);
    case "delete_board":
      return deleteBoard(args as any);
    case "duplicate_board":
      return duplicateBoard(args as any);
    case "update_item":
      return updateItem(args as any);
    case "move_item":
      return moveItem(args as any);
    case "remove_link":
      return removeLink(args as any);
    case "set_gap":
      return setGap(args as any);
    case "set_settings":
      return setSettings(args as any);
    case "new_board":
      return newBoard(args as any);
    case "set_type":
      return setType(args as any);
    case "listen":
      return listen(args as any);
    case "caption":
      return addCaption(args as any);
    case "present":
      return setPresent(args as any);
    case "set_style":
      return setBoardStyle(args as any);
    case "board_options":
      return setBoardOptions(args as any);
    case "set_folder":
      return setFolder(args as any);
    case "add_stroke":
      return addStroke(args as any);
    case "remove_stroke":
      return removeStroke(args as any);
    case "clear_ink":
      return clearInk();
    case "reset":
      return resetAll();
    case "describe":
      return describeBoard();
    default:
      throw new Error(`Unknown action: ${action}`);
  }
}

// Boards saved before kinds were matched (e.g. maths steps on a problem map): show what they hold.
for (const b of store.boards.values()) fitKind(b);
