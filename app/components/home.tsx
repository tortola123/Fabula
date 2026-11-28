"use client";

// Shared board constants + the left bar used on Home (logo, New board, Recent, Folders, Settings).

import type { BoardSummary, BoardType, EquationMode, FabulaState, PictureStyle } from "../../lib/types";
import { act } from "./app";

export const KIND: Record<BoardType, { name: string; thumb: string }> = {
  map: { name: "Sticky Board", thumb: "var(--yellow)" },
  storyboard: { name: "Storyboard", thumb: "var(--indigosoft)" },
  steps: { name: "Maths steps", thumb: "var(--sky)" },
  flow: { name: "Plan flow", thumb: "var(--mint)" },
  vision: { name: "Vision board", thumb: "var(--pink)" },
};

export const FOLDERS = ["Study", "Work & pitches", "Planning", "Personal"];

export const STYLES: { key: PictureStyle; name: string; sub: string; swatch: string }[] = [
  { key: "photos", name: "Photos", sub: "Real photographs", swatch: "var(--sky)" },
  { key: "cartoons", name: "Cartoons", sub: "Bright & friendly", swatch: "var(--yellow)" },
  { key: "sketch", name: "Sketch", sub: "Hand-drawn lines", swatch: "var(--surface)" },
  { key: "icons", name: "Icons", sub: "Simple & clear", swatch: "var(--indigosoft)" },
];

export const EQUATIONS: { key: EquationMode; name: string; sub: string }[] = [
  { key: "drawn", name: "Draw it live", sub: "Handwritten, stroke by stroke as you speak" },
  { key: "typed", name: "Type it out", sub: "Clean typed text and equations" },
  { key: "pen", name: "I’ll draw too", sub: "Use a pen or finger alongside Fabula" },
];

export function when(t: number) {
  const d = new Date(t);
  const today = new Date();
  const y = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function Logo() {
  return (
    <div className="logo">
      <img src="/figma/mark.svg" width={34} height={34} alt="" />
      <span>fabula</span>
    </div>
  );
}

/* ---------------- Sidebar ---------------- */

export function Sidebar({
  boards,
  folder,
  setFolder,
  onNew,
  onBack,
  voiceosSeenAt,
}: {
  boards: BoardSummary[];
  folder: string | null;
  setFolder: (f: string | null) => void;
  onNew: () => void;
  onBack?: () => void;
  voiceosSeenAt?: number;
}) {
  const shown = boards.filter((b) => !folder || b.folder === folder).slice(0, 8);
  return (
    <aside className="side">
      <Logo />
      {onBack && <button className="btn block" onClick={onBack}>←&nbsp;&nbsp;All boards</button>}
      <button className="btn primary block" onClick={onNew}>+&nbsp;&nbsp;New board</button>
      <section>
        <h4 className="eyebrow">{folder ? folder.toUpperCase() : "RECENT"}</h4>
        {shown.length === 0 && <p className="muted small">{folder ? "No boards in this folder yet." : "Your boards will show up here."}</p>}
        {shown.map((b) => (
          <div key={b.id} className="recent" onClick={() => act("switch_board", { ref: b.id })}>
            <div className="rthumb" style={{ background: KIND[b.type].thumb }}>
              {b.cover && <img src={b.cover} alt="" />}
            </div>
            <div className="rtext">
              <div className="rt">{b.title}</div>
              <div className="rs">{KIND[b.type].name} · {when(b.updatedAt)}</div>
            </div>
            <div className="racts" onClick={(e) => e.stopPropagation()}>
              <select title="Move to folder" value={b.folder ?? ""} onChange={(e) => act("set_folder", { id: b.id, folder: e.target.value || null })}>
                <option value="">No folder</option>
                {FOLDERS.map((f) => <option key={f}>{f}</option>)}
              </select>
              <button title="Duplicate" onClick={() => act("duplicate_board", { id: b.id })}>⧉</button>
              <button title="Delete" onClick={() => confirm(`Delete "${b.title}"? This can't be undone.`) && act("delete_board", { id: b.id })}>✕</button>
            </div>
          </div>
        ))}
      </section>
      <section>
        <h4 className="eyebrow">FOLDERS</h4>
        {FOLDERS.map((f) => (
          <button key={f} className={`folder ${folder === f ? "on" : ""}`} onClick={() => setFolder(folder === f ? null : f)}>
            <img src="/figma/folder.svg" width={18} height={18} alt="" />
            {f}
          </button>
        ))}
      </section>
      <a className={`voiceos-status ${voiceosSeenAt ? "on" : ""}`} href="/settings" title={voiceosSeenAt ? `Last heard ${new Date(voiceosSeenAt).toLocaleString()}` : "Set up VoiceOS in Settings"}>
        <img src="/figma/mic.svg" width={18} height={18} alt="" />
        <span>
          <b>{voiceosSeenAt ? "VoiceOS connected" : "VoiceOS not connected yet"}</b>
          <small>{voiceosSeenAt ? "Say “Fabula, let me tell you a story…”" : "Install the Fabula integration to tell stories by voice"}</small>
        </span>
      </a>
      <a className="folder settings-link" href="/settings">⚙&nbsp;&nbsp;Settings</a>
    </aside>
  );
}
