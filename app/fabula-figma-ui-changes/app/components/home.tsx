"use client";

// 01 · Home — pick a board & style, then Start listening.

import { useState } from "react";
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

function Sidebar({ boards, folder, setFolder, onNew, onBack }: { boards: BoardSummary[]; folder: string | null; setFolder: (f: string | null) => void; onNew: () => void; onBack?: () => void }) {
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
      <a className="folder settings-link" href="/settings">⚙&nbsp;&nbsp;Settings</a>
    </aside>
  );
}

/* ---------------- Board kind previews ---------------- */

function Preview({ type }: { type: BoardType }) {
  if (type === "map")
    return (
      <div className="pv pv-map">
        <img className="connectors" src="/figma/connectors.svg" width={480} height={190} alt="" />
        <div className="mini yellow" style={{ left: 40, top: 28, width: 150, height: 80, transform: "rotate(-3deg)" }}>Photosynthesis</div>
        <div className="mini mint" style={{ left: 245, top: 20, width: 130, height: 84, transform: "rotate(2deg)" }}>sunlight + CO₂ + H₂O</div>
        <div className="mini sky" style={{ left: 240, top: 136, width: 170, height: 40, transform: "rotate(-2deg)" }}>→ glucose + O₂</div>
      </div>
    );
  if (type === "storyboard")
    return (
      <div className="pv pv-story">
        <div className="frame"><div className="fill indigo" /><div className="bar" /></div>
        <img src="/figma/arrow.svg" width={18} height={18} alt="" />
        <div className="frame"><div className="fill mint" /><div className="bar" /></div>
        <img src="/figma/arrow.svg" width={18} height={18} alt="" />
        <div className="frame dashed"><img src="/figma/mic.svg" width={22} height={22} alt="" /></div>
      </div>
    );
  if (type === "steps")
    return (
      <div className="pv pv-steps">
        <div className="hand">2x + 6 = 14</div>
        <div className="hand dim">2x = 8</div>
        <div className="hand"><span className="hl">x = 4</span></div>
      </div>
    );
  if (type === "flow")
    return (
      <div className="pv pv-flow">
        {["Plan", "Build", "Launch"].map((s, i) => (
          <div key={s} className="fcard"><i style={{ background: ["#3b3ae8", "#ffd64a", "#7bc96f"][i] }} />{s}</div>
        ))}
      </div>
    );
  return (
    <div className="pv pv-vision">
      {["var(--yellow)", "var(--sky)", "var(--pink)", "var(--mint)"].map((c, i) => (
        <div key={i} className="vt" style={{ background: c, transform: `rotate(${[-3, 2, -1, 3][i]}deg)` }} />
      ))}
    </div>
  );
}

const KINDS: { type: BoardType; desc: string; chips: string[] }[] = [
  { type: "map", desc: "Brainstorm and explain simple things. Each idea becomes a note, and related notes join up with arrows.", chips: ["Study concepts", "Problems", "Event planning", "Ideation"] },
  { type: "storyboard", desc: "A polished, frame-by-frame board for presenting. Fabula builds each scene in order as you speak.", chips: ["Pitches", "Stories", "Class presentations", "Team explainers"] },
  { type: "steps", desc: "Say a problem out loud. Fabula writes each step and highlights the answer.", chips: ["Maths", "Physics", "Homework"] },
  { type: "flow", desc: "A plan as stages in order, with owners and timing.", chips: ["Launches", "Projects", "Events"] },
  { type: "vision", desc: "A collage of pictures for goals, dreams or a story.", chips: ["Goals", "Moodboards", "Stories"] },
];

function KindCard({ k, on, compact, onPick }: { k: (typeof KINDS)[number]; on: boolean; compact?: boolean; onPick: () => void }) {
  return (
    <button className={`kind ${on ? "on" : ""} ${compact ? "compact" : ""}`} onClick={onPick}>
      <Preview type={k.type} />
      <div className="krow">
        <span className="kname">{KIND[k.type].name}{on ? " · Selected" : ""}</span>
        <img src={on ? "/figma/selected.svg" : "/figma/unselected.svg"} width={28} height={28} alt="" />
      </div>
      <p className="kdesc">{k.desc}</p>
      <div className="chips">{k.chips.map((c) => <span key={c} className="chip">{c}</span>)}</div>
    </button>
  );
}

/* ---------------- Screen ---------------- */

export function HomeScreen({ state, onBack }: { state: FabulaState; onBack?: () => void }) {
  const [type, setType] = useState<BoardType>("map");
  const [style, setStyle] = useState<PictureStyle>(state.settings.pictureStyle);
  const [eq, setEq] = useState<EquationMode>(state.settings.equations);
  const [folder, setFolder] = useState<string | null>(null);
  const voiceos = !!state.voiceosSeenAt;
  const builtin = state.settings.engine === "builtin";
  const ready = builtin ? state.brain.configured : voiceos;
  const status = builtin
    ? ready ? `Fabula AI ready (${state.brain.provider})` : "Add a free AI key to draw by voice"
    : voiceos ? "VoiceOS connected" : "Connect VoiceOS to draw by voice";
  const styleName = STYLES.find((s) => s.key === style)!.name.toLowerCase();
  const eqLine = { drawn: "words drawn live", typed: "words typed out", pen: "room for your pen" }[eq];

  return (
    <div className="home-screen">
      <Sidebar boards={state.history} folder={folder} setFolder={setFolder} onBack={onBack} onNew={() => document.querySelector(".main")?.scrollTo({ top: 0, behavior: "smooth" })} />
      <main className="main">
        <div className="hero">
          <div>
            <div className="eyebrow indigo">{state.history.length ? "NEW BOARD" : "WELCOME"}</div>
            <h1 className="sayit">
              <span>Say it.</span> <em>See it.</em>
            </h1>
            <p className="lead">Fabula listens while you talk and draws the pictures as you go — so the people you&apos;re explaining to can follow along.</p>
          </div>
          <a className="mic-status" href="/settings#microphone" title="Microphone & drawing engine settings">
            <img src="/figma/mic.svg" width={22} height={22} alt="" />
            {status} · captions {state.settings.captionsOnBoard ? "on" : "off"}
          </a>
        </div>

        <section className="step">
          <h3><span className="n">1</span>What kind of story?</h3>
          <div className="kinds big">
            {KINDS.slice(0, 2).map((k) => <KindCard key={k.type} k={k} on={type === k.type} onPick={() => setType(k.type)} />)}
          </div>
          <div className="kinds small">
            {KINDS.slice(2).map((k) => <KindCard key={k.type} k={k} compact on={type === k.type} onPick={() => setType(k.type)} />)}
          </div>
        </section>

        <div className="two">
          <section className="step">
            <h3><span className="n">2</span>Picture style</h3>
            <div className="styles">
              {STYLES.map((s) => (
                <button key={s.key} className={`style ${style === s.key ? "on" : ""}`} onClick={() => setStyle(s.key)}>
                  <span className="swatch" style={{ background: s.swatch }} />
                  <b>{s.name}{style === s.key ? " · Selected" : ""}</b>
                  <span className="muted">{s.sub}</span>
                </button>
              ))}
            </div>
          </section>
          <section className="step">
            <h3><span className="n">3</span>Words &amp; equations</h3>
            <div className="radios">
              {EQUATIONS.map((o) => (
                <button key={o.key} className={`radio ${eq === o.key ? "on" : ""}`} onClick={() => setEq(o.key)}>
                  <img src={eq === o.key ? "/figma/radio-on.svg" : "/figma/radio-off.svg"} width={18} height={18} alt="" />
                  <span className="rtext">
                    <b>{o.name}{eq === o.key ? " · Selected" : ""}</b>
                    <span className="muted">{o.sub}</span>
                  </span>
                  {o.key === "drawn" && <span className="xsq">x² + 2x</span>}
                </button>
              ))}
            </div>
          </section>
        </div>

        <div className="startbar">
          <p>{KIND[type].name} with {styleName}, {eqLine}. You can change any of this mid-session.</p>
          <button className="listen-btn" onClick={() => act("new_board", { type, style, equations: eq, folder: folder ?? undefined })}>
            <img src="/figma/mic-dark.svg" width={22} height={22} alt="" />
            Start listening
          </button>
        </div>
      </main>
    </div>
  );
}
