"use client";

// App features on top of the board designs: home screen, editing by hand, drag to reorder, export.
// Kept separate from page.tsx so design changes and feature changes don't collide.

import { createContext, useContext, useEffect, useState } from "react";
import type { Board, BoardSummary, BoardType, Item, MapNode } from "../../lib/types";

/* ---------------- Shared ---------------- */

export const TYPES: { key: BoardType; label: string; ic: string; tint: string }[] = [
  { key: "storyboard", label: "Storyboard", ic: "🎬", tint: "var(--s-peach)" },
  { key: "map", label: "Problem map", ic: "🧩", tint: "var(--s-pink)" },
  { key: "steps", label: "Steps", ic: "✏️", tint: "var(--s-blue)" },
  { key: "flow", label: "Flow", ic: "🧭", tint: "var(--s-mint)" },
  { key: "vision", label: "Vision board", ic: "🖼️", tint: "var(--s-lav)" },
];
export const typeInfo = (t: BoardType) => TYPES.find((x) => x.key === t) ?? TYPES[0];

// Calls a board action. Errors are shown to the user instead of failing silently.
export async function act<T = any>(action: string, args: Record<string, unknown> = {}): Promise<T | undefined> {
  const res = await fetch("/api/board", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, args }),
  });
  const json = await res.json().catch(() => ({ ok: false, error: "Server did not answer" }));
  if (!json.ok) {
    alert(json.error ?? "Something went wrong");
    return undefined;
  }
  return json.result as T;
}

const labelOf = (i: Item) => (i.kind === "panel" || i.kind === "step" ? i.title : i.kind === "tile" ? i.caption : i.label);

const ago = (t: number) => {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString();
};

/* ---------------- Inline text (click to edit) ---------------- */

export function InlineText({
  value,
  placeholder,
  onSave,
  className,
  as: Tag = "span",
}: {
  value?: string;
  placeholder: string;
  onSave: (v: string) => void;
  className?: string;
  as?: "span" | "h1" | "div";
}) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  if (editing)
    return (
      <input
        autoFocus
        className={`inline-input ${className ?? ""}`}
        value={v}
        placeholder={placeholder}
        onChange={(e) => setV(e.target.value)}
        onClick={(e) => e.stopPropagation()}
        onBlur={() => {
          setEditing(false);
          if (v.trim() !== (value ?? "")) onSave(v.trim());
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setV(value ?? "");
            setEditing(false);
          }
        }}
      />
    );
  return (
    <Tag
      className={`${className ?? ""} editable ${value ? "" : "placeholder"}`}
      title="Click to edit"
      onClick={(e) => {
        e.stopPropagation();
        setEditing(true);
      }}
    >
      {value || placeholder}
    </Tag>
  );
}

/* ---------------- Select + drag to reorder ---------------- */

type EditApi = { selected: string | null; select: (id: string | null) => void; board: Board | null };
export const EditCtx = createContext<EditApi>({ selected: null, select: () => {}, board: null });

let dragging: string | null = null;

// Spread onto any item's root element: click selects it, drag drops it before another item.
export function useItemProps() {
  const { selected, select, board } = useContext(EditCtx);
  return (item: Item) => ({
    "data-selected": selected === item.id ? "true" : undefined,
    draggable: true,
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      select(item.id);
    },
    onDragStart: (e: React.DragEvent) => {
      dragging = item.id;
      e.dataTransfer.effectAllowed = "move";
    },
    onDragOver: (e: React.DragEvent) => {
      if (dragging && dragging !== item.id) {
        e.preventDefault();
        (e.currentTarget as HTMLElement).dataset.dropTarget = "true";
      }
    },
    onDragLeave: (e: React.DragEvent) => {
      delete (e.currentTarget as HTMLElement).dataset.dropTarget;
    },
    onDrop: async (e: React.DragEvent) => {
      e.preventDefault();
      delete (e.currentTarget as HTMLElement).dataset.dropTarget;
      const id = dragging;
      dragging = null;
      if (!id || id === item.id) return;
      // On a problem map, dropping into another column also changes the sticky's role.
      const moved = board?.items.find((i) => i.id === id);
      if (moved?.kind === "node" && item.kind === "node" && moved.role !== item.role) {
        await act("update_item", { id, patch: { role: (item as MapNode).role } });
      }
      act("move_item", { id, beforeId: item.id });
    },
    onDragEnd: () => {
      dragging = null;
    },
  });
}

/* ---------------- Home screen ---------------- */

export function Home({ boards }: { boards: BoardSummary[] }) {
  const [q, setQ] = useState("");
  const shown = boards.filter((b) => `${b.title} ${b.summary ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="home">
      <NewBoard />
      {boards.length > 0 && (
        <>
          <div className="home-head">
            <h2>Your boards</h2>
            <input className="search" placeholder="Search boards…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="home-grid">
            {shown.map((b) => (
              <div key={b.id} className="bcard" onClick={() => act("switch_board", { ref: b.id })}>
                <div className="cover" style={{ background: typeInfo(b.type).tint }}>
                  {b.cover ? <img src={b.cover} alt="" /> : <span>{typeInfo(b.type).ic}</span>}
                </div>
                <div className="meta">
                  <InlineText className="t" value={b.title} placeholder="Untitled" onSave={(title) => title && act("rename_board", { id: b.id, title })} />
                  <small>
                    {typeInfo(b.type).label} · {b.count} item{b.count === 1 ? "" : "s"} · {ago(b.updatedAt)}
                  </small>
                </div>
                <div className="acts" onClick={(e) => e.stopPropagation()}>
                  <button title="Duplicate" onClick={() => act("duplicate_board", { id: b.id })}>⧉</button>
                  <button
                    title="Delete"
                    onClick={() => confirm(`Delete "${b.title}"? This can't be undone.`) && act("delete_board", { id: b.id })}
                  >
                    🗑
                  </button>
                </div>
              </div>
            ))}
            {shown.length === 0 && <div className="hint">No boards match “{q}”.</div>}
          </div>
        </>
      )}
    </div>
  );
}

function NewBoard() {
  const [title, setTitle] = useState("");
  const [type, setType] = useState<BoardType>("storyboard");
  const create = () => title.trim() && act("start_board", { title: title.trim(), type });
  return (
    <div className="newboard">
      <div className="nb-label">Start a board by voice (“Fabula, let me explain…”) or by hand:</div>
      <div className="nb-row">
        <input placeholder="Board title, e.g. My 2027" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} />
        <div className="nb-types">
          {TYPES.map((t) => (
            <button key={t.key} className={type === t.key ? "on" : ""} onClick={() => setType(t.key)}>
              {t.ic} {t.label}
            </button>
          ))}
        </div>
        <button className="primary" disabled={!title.trim()} onClick={create}>Create</button>
      </div>
    </div>
  );
}

/* ---------------- Item editor (inspector) ---------------- */

type Field = { key: string; label: string; type?: "area" | "select" | "list"; options?: string[]; hint?: string };

const FIELDS: Record<Item["kind"], Field[]> = {
  panel: [
    { key: "title", label: "Scene title" },
    { key: "caption", label: "What happens", type: "area" },
    { key: "characters", label: "Characters", type: "list", hint: "Comma separated" },
    { key: "mood", label: "Mood", type: "select", options: ["", "calm", "tense", "happy", "sad", "dark", "epic"] },
    { key: "emoji", label: "Emoji" },
  ],
  node: [
    { key: "label", label: "Label" },
    { key: "role", label: "Type", type: "select", options: ["problem", "cause", "effect", "fix", "actor", "idea"] },
    { key: "detail", label: "Detail", type: "area" },
  ],
  step: [
    { key: "title", label: "Step" },
    { key: "math", label: "Working" },
    { key: "explanation", label: "Why", type: "area" },
  ],
  stage: [
    { key: "label", label: "Stage" },
    { key: "detail", label: "Timing / detail" },
    { key: "owner", label: "Owner" },
  ],
  tile: [{ key: "caption", label: "Caption" }],
};

const KIND_FOR: Record<BoardType, Item["kind"]> = { storyboard: "panel", map: "node", steps: "step", flow: "stage", vision: "tile" };
const ADD_ACTION: Record<Item["kind"], string> = { panel: "add_panel", node: "add_node", step: "add_step", stage: "add_stage", tile: "add_tile" };
const NOUN: Record<Item["kind"], string> = { panel: "scene", node: "sticky", step: "step", stage: "stage", tile: "picture" };

function toForm(item: Item | undefined, fields: Field[]) {
  const f: Record<string, string> = {};
  for (const x of fields) {
    const v = item ? (item as any)[x.key] : undefined;
    f[x.key] = Array.isArray(v) ? v.join(", ") : v ?? (x.type === "select" && x.key === "role" ? "cause" : "");
  }
  return f;
}

function fromForm(form: Record<string, string>, fields: Field[]) {
  const out: Record<string, unknown> = {};
  for (const x of fields) {
    const v = (form[x.key] ?? "").trim();
    out[x.key] = x.type === "list" ? v.split(",").map((s) => s.trim()).filter(Boolean) : v;
  }
  return out;
}

// sel is an item id, "new" (add an item) or "answer" (steps board answer).
export function Editor({ board, sel, onClose }: { board: Board; sel: string; onClose: () => void }) {
  const item = board.items.find((i) => i.id === sel);
  const kind = item?.kind ?? KIND_FOR[board.type];
  const fields = FIELDS[kind];
  const [form, setForm] = useState(() => toForm(item, fields));
  const [extra, setExtra] = useState(""); // new picture description / arrow target
  const [busy, setBusy] = useState(false);

  // The item was deleted (by voice or another tab): close the editor.
  useEffect(() => {
    if (sel !== "new" && sel !== "answer" && !item) onClose();
  }, [sel, item, onClose]);

  if (sel === "answer") {
    return (
      <AnswerEditor
        value={board.answer}
        onSave={async (answer) => {
          await act("set_answer", { answer });
          onClose();
        }}
        onClose={onClose}
      />
    );
  }
  if (sel !== "new" && !item) return null;

  const save = async () => {
    setBusy(true);
    const values = fromForm(form, fields);
    if (!item) {
      if (kind === "tile" && extra.trim()) values.search = extra.trim();
      const created = await act<Item>(ADD_ACTION[kind], values);
      if (created && kind === "node" && extra) await act("connect", { from: created.id, to: extra });
    } else {
      await act("update_item", { id: item.id, patch: values });
    }
    setBusy(false);
    onClose();
  };

  const links = item ? board.links.filter((l) => l.from === item.id || l.to === item.id) : [];
  const nameOf = (id: string) => {
    const i = board.items.find((x) => x.id === id);
    return i ? labelOf(i) : "?";
  };
  const others = board.items.filter((i) => i.kind === "node" && i.id !== item?.id);
  const picture = item && (item.kind === "panel" || item.kind === "tile") ? item.image : undefined;

  return (
    <section className="editor" onClick={(e) => e.stopPropagation()}>
      <div className="ed-head">
        <h3>{item ? `Edit ${NOUN[kind]}` : `Add a ${NOUN[kind]}`}</h3>
        <button className="x" onClick={onClose} title="Close (Esc)">✕</button>
      </div>

      {fields.map((f) => (
        <label key={f.key} className="field">
          <span>{f.label}</span>
          {f.type === "area" ? (
            <textarea rows={3} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
          ) : f.type === "select" ? (
            <select value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}>
              {f.options!.map((o) => (
                <option key={o} value={o}>{o || "—"}</option>
              ))}
            </select>
          ) : (
            <input value={form[f.key]} placeholder={f.hint} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} onKeyDown={(e) => e.key === "Enter" && save()} />
          )}
        </label>
      ))}

      {!item && kind === "tile" && (
        <label className="field">
          <span>Picture search words (optional)</span>
          <input placeholder="e.g. marathon runners city" value={extra} onChange={(e) => setExtra(e.target.value)} />
        </label>
      )}
      {!item && kind === "node" && others.length > 0 && (
        <label className="field">
          <span>Arrow to (optional)</span>
          <select value={extra} onChange={(e) => setExtra(e.target.value)}>
            <option value="">—</option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>{labelOf(o)}</option>
            ))}
          </select>
        </label>
      )}

      <div className="ed-actions">
        <button className="primary" disabled={busy || !String(Object.values(form)[0] ?? "").trim()} onClick={save}>
          {item ? "Save" : "Add"}
        </button>
        {item && (
          <button className="danger" onClick={() => act("remove_item", { ref: item.id }).then(onClose)}>Delete</button>
        )}
      </div>

      {item && (item.kind === "panel" || item.kind === "tile") && (
        <div className="ed-sub">
          <h4>Picture {picture?.status === "pending" ? "· searching…" : picture?.status === "failed" ? "· none found" : ""}</h4>
          {picture?.credit && (
            <small className="credit-line">
              {picture.link ? <a href={picture.link} target="_blank" rel="noreferrer">{picture.credit}</a> : picture.credit}
            </small>
          )}
          <input placeholder={`Search words (now: ${picture?.search ?? "—"})`} value={extra} onChange={(e) => setExtra(e.target.value)} />
          <button onClick={() => act("redraw", { ref: item.id, search: extra }).then(() => setExtra(""))}>
            {extra.trim() ? "Search this" : "Find a different picture"}
          </button>
        </div>
      )}

      {item?.kind === "node" && (
        <div className="ed-sub">
          <h4>Arrows</h4>
          {links.map((l) => (
            <div key={l.id} className="arrow-row">
              <span>{nameOf(l.from)} → {nameOf(l.to)}</span>
              <button title="Remove arrow" onClick={() => act("remove_link", { id: l.id })}>✕</button>
            </div>
          ))}
          {others.length > 0 && (
            <select
              value=""
              onChange={(e) => e.target.value && act("connect", { from: item.id, to: e.target.value })}
            >
              <option value="">+ Arrow to…</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>{labelOf(o)}</option>
              ))}
            </select>
          )}
        </div>
      )}
    </section>
  );
}

function AnswerEditor({ value, onSave, onClose }: { value?: string; onSave: (v: string) => void; onClose: () => void }) {
  const [v, setV] = useState(value ?? "");
  return (
    <section className="editor" onClick={(e) => e.stopPropagation()}>
      <div className="ed-head">
        <h3>Final answer</h3>
        <button className="x" onClick={onClose}>✕</button>
      </div>
      <label className="field">
        <span>Answer</span>
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onSave(v.trim())} />
      </label>
      <div className="ed-actions">
        <button className="primary" onClick={() => onSave(v.trim())}>Save</button>
        {value && <button className="danger" onClick={() => onSave("")}>Remove</button>}
      </div>
    </section>
  );
}

/* ---------------- Export ---------------- */

export async function exportPng(title: string) {
  const node = document.querySelector(".board") as HTMLElement | null;
  if (!node) return;
  const { toPng } = await import("html-to-image");
  try {
    const url = await toPng(node, {
      pixelRatio: 2,
      backgroundColor: "#fbfaf6",
      style: { transform: "none", padding: "40px" },
      filter: (el) => !(el instanceof HTMLElement && el.classList.contains("no-export")),
    });
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.replace(/[^\w\- ]+/g, "").trim() || "fabula-board"}.png`;
    a.click();
  } catch (e) {
    alert(`Couldn't export the image: ${(e as Error).message}`);
  }
}

// The browser's print dialog has "Save as PDF"; print CSS hides everything except the board.
export function exportPdf() {
  window.print();
}

