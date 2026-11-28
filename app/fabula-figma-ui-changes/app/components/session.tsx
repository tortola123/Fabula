"use client";

// 02 · Sticky Board / 03 · Storyboard / 07 · Live interpretation — the live session screen.

import { useEffect, useMemo, useState } from "react";
import type { Board, BoardType, FabulaState, Item, Panel, PictureStyle, SceneLayout } from "../../lib/types";
import { LANGUAGES, langInfo } from "../../lib/languages";
import { EditCtx, Editor, InlineText, act, exportPdf, exportPng } from "./app";
import { BoardBody, LabelCtx, SceneStrip, SceneView, labelOf, scenesOf } from "./boards";
import { EQUATIONS, FOLDERS, STYLES } from "./home";
import { InkLayer, PENS, PenCapture, PenPalette, PencilFilter, type Pen } from "./sketch";
import { clock, listenedMs, speak, useNow, useSpeechCaptions, useTranslated } from "./useFabula";
import { BAR_TYPES, TYPE_LABEL, TYPE_TONE } from "./fbtypes";
import { Timeline } from "./timeline";
import { ViewSwitcher } from "./viewswitcher";

/* ---------------- Small UI pieces ---------------- */

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} className={`toggle ${on ? "on" : ""}`} onClick={() => onChange(!on)}>
      <i />
    </button>
  );
}

const Icon = {
  back: <path d="M15 18l-6-6 6-6" />,
  select: <path d="M5 3l14 8-6.5 1.5L11 19z" />,
  pen: <path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" />,
  note: <path d="M5 4h14v10l-6 6H5zM13 20v-6h6" />,
  arrow: <path d="M6 18L18 6M9 6h9v9" />,
  text: <path d="M5 6V4h14v2M12 4v16M9 20h6" />,
  eraser: <path d="M4 15l8-8 7 7-6 6H8zM13 20h7" />,
  pause: <path d="M8 5v14M16 5v14" />,
  play: <path d="M7 5l12 7-12 7z" />,
  mic: <path d="M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4" />,
  speaker: <path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6" />,
  translate: <path d="M4 5h9M8.5 3v2M6 5c1 4 4 7 7 8M11 5c-1 4-4 7-7 8M13 21l4-9 4 9M14.5 18h5" />,
};
const Svg = ({ d, size = 20 }: { d: React.ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

function Wave({ on }: { on: boolean }) {
  return <div className={`wave ${on ? "on" : ""}`}>{Array.from({ length: 7 }).map((_, i) => <i key={i} />)}</div>;
}

/* ---------------- Share / invite listeners ---------------- */

function ShareModal({ board, onClose }: { board: Board; onClose: () => void }) {
  const [share, setShare] = useState<{ url: string; qr: string } | null>(null);
  useEffect(() => {
    fetch("/api/share?path=/audience").then((r) => r.json()).then(setShare).catch(() => {});
  }, []);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="mhead">
          <h3>Share “{board.title}”</h3>
          <button className="x" onClick={onClose}>✕</button>
        </div>
        <p className="muted">People on the same Wi-Fi scan this to follow along live, in their own language.</p>
        <div className="qrrow">
          <div className="qr" dangerouslySetInnerHTML={{ __html: share?.qr ?? "" }} />
          <div>
            <div className="eyebrow">AUDIENCE LINK</div>
            <code className="url">{share?.url ?? "…"}</code>
            <div className="row gap">
              <button className="btn" onClick={() => share && navigator.clipboard?.writeText(share.url)}>Copy link</button>
              <a className="btn" href="/audience" target="_blank" rel="noreferrer">Open audience view</a>
            </div>
          </div>
        </div>
        <div className="row gap">
          <button className="btn" onClick={() => exportPng(board.title)}>Download PNG</button>
          <button className="btn" onClick={exportPdf}>Save as PDF</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Live interpretation panel (07) ---------------- */

function LangCard({ code, text, from }: { code: string; text: string; from: string }) {
  const [tr] = useTranslated([text], code, from);
  const info = langInfo(code);
  return (
    <div className="lang">
      <div className="lhead">
        <span className="code">{code.toUpperCase()}</span>
        <b>{info.native}</b>
        <button className="speak" title={`Read aloud in ${info.name}`} onClick={() => speak(tr, code)}><Svg d={Icon.speaker} size={16} /></button>
      </div>
      <p>{text ? tr : "…"}</p>
    </div>
  );
}

function Interpretation({ state, latest }: { state: FabulaState; latest: string }) {
  const s = state.settings;
  const from = s.speakLanguage;
  const spoken = from === "auto" ? null : from;
  return (
    <section className="panel interp">
      <div className="phead">
        <h4>Live interpretation</h4>
        <span className="muted small">by VoiceOS + MyMemory</span>
      </div>
      <div className="lang speaker">
        <div className="lhead">
          <span className="code y">{(spoken ?? "··").toUpperCase()}</span>
          <b>{spoken ? langInfo(spoken).native : "Speaker"}</b>
          <span className="muted small">{spoken ? "Speaker" : "Speaker · auto-detected"}</span>
        </div>
        <p>{latest || "Waiting for you to speak…"}</p>
      </div>
      {s.targets.filter((c) => c !== spoken).map((c) => <LangCard key={c} code={c} text={latest} from={from} />)}
      <a className="add-lang" href="/settings#language">+ Add another language</a>
    </section>
  );
}

/* ---------------- Right panel ---------------- */

function StylePicker({ board }: { board: Board }) {
  const cur = board.style ?? "cartoons";
  return (
    <section className="panel">
      <h4>Picture style</h4>
      <div className="seg2">
        {STYLES.map((s) => (
          <button key={s.key} className={cur === s.key ? "on" : ""} onClick={() => cur !== s.key && act("set_style", { style: s.key })}>{s.name}</button>
        ))}
      </div>
    </section>
  );
}

function Panels({ state, board, scene }: { state: FabulaState; board: Board; scene?: Panel }) {
  const s = state.settings;
  const set = (patch: Partial<typeof s>) => act("set_settings", { patch });
  const eq = board.equations ?? "drawn";
  const layoutWhy: Record<SceneLayout, string> = {
    steps: "Steps: you described a sequence (first… then… finally).",
    picture: "Big picture: one moment, shown large.",
    title: "Title: an opening or section card.",
  };
  return (
    <>
      {board.type === "storyboard" && scene && (
        <section className="panel">
          <h4>Scene layout</h4>
          <div className="seg2">
            {(["title", "steps", "picture"] as SceneLayout[]).map((l) => (
              <button key={l} className={(scene.layout ?? "picture") === l ? "on" : ""} onClick={() => act("board_options", { layout: { id: scene.id, value: l } })}>
                {{ title: "Title", steps: "Steps", picture: "Big picture" }[l]}
              </button>
            ))}
          </div>
          <p className="muted small">{layoutWhy[scene.layout ?? "picture"]}</p>
        </section>
      )}
      {board.type === "storyboard" ? (
        <section className="panel">
          <h4>Picture style</h4>
          <p className="muted small">Applies to the whole board</p>
          <select className="select" value={board.style ?? "cartoons"} onChange={(e) => act("set_style", { style: e.target.value as PictureStyle })}>
            {STYLES.map((st) => <option key={st.key} value={st.key}>{st.name}</option>)}
          </select>
        </section>
      ) : (
        <StylePicker board={board} />
      )}
      {board.type === "storyboard" && scene && (
        <section className="panel">
          <h4>Speaker notes</h4>
          <p className="notes">{scene.notes?.length ? `Saved from what you said: ${scene.notes.join(" ")}` : "What you say during this scene is saved here for when you present."}</p>
        </section>
      )}
      {board.type === "storyboard" ? (
        <section className="panel">
          <h4>New scene when I…</h4>
          <div className="trow"><span>Pause for 3 seconds</span><Toggle label="New scene on pause" on={s.newSceneOnPause} onChange={(v) => set({ newSceneOnPause: v })} /></div>
          <div className="trow"><span>Say “next”</span><Toggle label="New scene on next" on={s.newSceneOnNext} onChange={(v) => set({ newSceneOnNext: v })} /></div>
        </section>
      ) : (
        <section className="panel">
          <h4>Words &amp; equations</h4>
          <div className="seg">
            {EQUATIONS.map((o) => (
              <button key={o.key} className={`${eq === o.key ? "on" : ""} ${o.key === "drawn" ? "hand" : ""}`} onClick={() => act("board_options", { equations: o.key })}>
                {{ drawn: "Drawn", typed: "Typed", pen: "My pen" }[o.key]}
              </button>
            ))}
          </div>
        </section>
      )}
      {board.type === "map" && (
        <section className="panel">
          <h4>Auto-connect notes</h4>
          <p className="muted small">Fabula links notes when you say things like “because”, “leads to” or “so”.</p>
          <div className="trow"><span>Draw arrows for me</span><Toggle label="Draw arrows" on={s.autoConnect} onChange={(v) => set({ autoConnect: v })} /></div>
        </section>
      )}
      <section className="panel">
        <h4>Folder</h4>
        <select className="select" value={board.folder ?? ""} onChange={(e) => act("board_options", { folder: e.target.value || null })}>
          <option value="">No folder</option>
          {FOLDERS.map((f) => <option key={f}>{f}</option>)}
        </select>
      </section>
    </>
  );
}

function Gaps({ board }: { board: Board }) {
  const [draft, setDraft] = useState("");
  return (
    <section className="panel">
      <h4>What’s missing</h4>
      {board.gaps.length === 0 && <p className="muted small">Fabula pins questions here when your explanation skips something.</p>}
      {board.gaps.map((g) => (
        <div key={g.id} className={`gapnote ${g.resolved ? "done" : ""}`} onClick={() => act("set_gap", { id: g.id, resolved: !g.resolved })} title={g.resolved ? "Reopen" : "Mark answered"}>
          {g.text}
          <button onClick={(e) => { e.stopPropagation(); act("set_gap", { id: g.id, remove: true }); }}>✕</button>
        </div>
      ))}
      <input
        className="input"
        placeholder="+ Add your own question…"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && draft.trim()) {
            act("flag_gap", { text: draft.trim() });
            setDraft("");
          }
        }}
      />
    </section>
  );
}

/* ---------------- Caption bar ---------------- */

// What Fabula's own AI is doing right now (built-in engine only).
function BrainLine({ state }: { state: FabulaState }) {
  const { brain, settings, session } = state;
  if (settings.engine !== "builtin" || !session.listening) return null;
  if (!brain.configured)
    return <div className="brainline warn">No AI key yet: <a href="/settings#microphone">add a free Groq key</a> so Fabula can draw what you say.</div>;
  if (brain.error) return <div className="brainline warn">{brain.error}</div>;
  if (brain.busy) return <div className="brainline">✎ Fabula is drawing…</div>;
  if (brain.lastActions?.length && brain.lastAt && Date.now() - brain.lastAt < 8000)
    return <div className="brainline">✓ {brain.lastActions.join(" · ")}</div>;
  return null;
}

function CaptionBar({ state, board, latest, onNext }: { state: FabulaState; board: Board; latest: string; onNext?: () => void }) {
  const { session, settings } = state;
  const live = session.listening && !session.paused;
  // Underline words that became notes / scenes.
  const words = useMemo(() => {
    const set = new Set<string>();
    for (const i of board.items) for (const w of labelOf(i).toLowerCase().split(/[^a-z0-9₀-₉]+/)) if (w.length > 3) set.add(w);
    return set;
  }, [board.items]);
  const shown = latest.length > 220 ? `…${latest.slice(-220)}` : latest;
  const toggle = () => act("listen", { cmd: !session.listening ? "start" : session.paused ? "resume" : "pause" });
  const [qr, setQr] = useState("");
  useEffect(() => {
    if (settings.interpret) fetch("/api/share?path=/audience").then((r) => r.json()).then((j) => setQr(j.qr)).catch(() => {});
  }, [settings.interpret]);
  return (
    <div className={`capbar ${settings.largeCaptions ? "large" : ""}`}>
      <button className="fb-listen" onClick={toggle} title={live ? "Pause listening" : "Start listening"} aria-label={live ? "Pause listening" : "Start listening"}>
        <span className={`fb-mic ${live ? "live" : ""}`}>
          <img src="/figma/mic-dark.svg" width={25} height={25} alt="" />
        </span>
        <span>{!session.listening ? "Start listening" : session.paused ? "Resume" : "Listening"}</span>
      </button>
      <Wave on={live} />
      <div className="captext">
        <BrainLine state={state} />
        {settings.interpret && <div className="speaking">Speaking {settings.speakLanguage === "auto" ? "· auto-detected" : langInfo(settings.speakLanguage).native}</div>}
        {!session.listening ? (
          <span className="dim">{settings.engine === "builtin" ? "Tap Start listening and just start explaining. Fabula listens and draws." : "Tap Start listening, then talk to VoiceOS: “Fabula, let me explain…”"}</span>
        ) : session.paused ? (
          <span className="dim">Paused. Fabula won’t draw anything until you tap Resume.</span>
        ) : shown ? (
          shown.split(/(\s+)/).map((w, i) => (words.has(w.toLowerCase().replace(/[^a-z0-9₀-₉]/g, "")) ? <u key={i}>{w}</u> : <span key={i}>{w}</span>))
        ) : (
          <span className="dim">Listening… start explaining.</span>
        )}
      </div>
      {settings.interpret ? (
        <div className="scan">
          <div className="qrmini" dangerouslySetInnerHTML={{ __html: qr }} />
          <div><b>Listeners scan to join</b><span>and pick their language</span></div>
        </div>
      ) : onNext ? (
        <button className="btn ghost-dark" onClick={onNext}>Next scene</button>
      ) : (
        <span className="hint-dark">Underlined words became notes</span>
      )}
    </div>
  );
}

/* ---------------- Screen ---------------- */

export function SessionScreen({ state }: { state: FabulaState }) {
  const board = state.board!;
  const { session, settings } = state;
  const now = useNow(1000);
  const [sel, setSel] = useState<string | null>(null);
  const [pen, setPen] = useState<Pen | null>(null);
  const [sharing, setSharing] = useState(false);
  const [viewLang, setViewLang] = useState<string | null>(null);

  // Live captions from this browser while listening (VoiceOS still does the drawing).
  // The browser microphone feeds the captions and, with the built-in engine, Fabula's AI.
  const mic = useSpeechCaptions(session.listening && !session.paused && (settings.captionsOnBoard || settings.engine === "builtin"), settings.speakLanguage);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSel(null);
        setPen(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    setSel(null);
    setPen(board.equations === "pen" ? PENS[1].pen : null);
  }, [board.id, board.equations]);

  const scenes = scenesOf(board);
  const isStory = board.type === "storyboard";
  const sceneIdx = Math.min(state.present.index, Math.max(0, scenes.length - 1));
  const scene = isStory ? (scenes[sceneIdx] as Panel | undefined) : undefined;
  const latest = state.captions.slice(-4).map((c) => c.text).join(" ");

  // Top bar: open your latest board of that kind, or start one. Starting one begins listening
  // (that's what new_board does), so put listening back the way it was. An empty board we leave is removed.
  const pickType = async (type: BoardType) => {
    if (type === board.type) return;
    const wasListening = session.listening;
    const leavingEmpty = board.items.length === 0 && !board.ink?.length && board.gaps.length === 0;
    const existing = state.history.find((b) => b.type === type && b.id !== board.id); // history is newest first
    if (existing) {
      await act("switch_board", { ref: existing.id });
    } else {
      const made = await act("new_board", { type, style: board.style ?? settings.pictureStyle, equations: board.equations ?? settings.equations, folder: board.folder });
      if (!made) return;
      if (!wasListening) await act("listen", { cmd: "stop" });
    }
    if (leavingEmpty) await act("delete_board", { id: board.id });
  };
  const barTypes: BoardType[] = board.type === "vision" ? [...BAR_TYPES, "vision"] : BAR_TYPES;
  const barHint = (t: BoardType) =>
    t === board.type ? "Current board" : state.history.some((b) => b.type === t && b.id !== board.id) ? `Open your latest ${TYPE_LABEL[t]} board` : `Start a new ${TYPE_LABEL[t]} board`;

  // Translate labels on the board when viewing in another language (07).
  const labels = useMemo(() => {
    const out: string[] = [];
    for (const i of board.items) {
      out.push(labelOf(i));
      if (i.kind === "panel") out.push(i.caption, ...(i.points ?? []).map((p) => p.text));
      if ((i.kind === "node" || i.kind === "stage" || i.kind === "step") && "detail" in i && i.detail) out.push(i.detail);
      if (i.kind === "step" && i.explanation) out.push(i.explanation);
    }
    return out;
  }, [board.items]);
  const translating = settings.interpret && settings.translatePictures && viewLang;
  const tr = useTranslated(labels, translating ? viewLang : null, settings.speakLanguage);
  const T = useMemo(() => {
    const m = new Map(labels.map((l, i) => [l, tr[i]]));
    return (s: string) => m.get(s) ?? s;
  }, [labels, tr]);

  // Idle: the "Start listening" button in the bar at the bottom is the control.
  const pill = !session.listening ? null : (
    <span className={`pill ${session.paused ? "paused" : "live"}`}>
      ● {session.paused ? "Paused" : "Listening"} · {isStory && !session.paused ? `Scene ${Math.max(1, scenes.length)}` : clock(listenedMs(session, now))}
    </span>
  );

  return (
    <EditCtx.Provider value={{ selected: sel, select: setSel, board }}>
      <LabelCtx.Provider value={T}>
        <PencilFilter />
        <div className={`session fb ${settings.reduceMotion ? "reduce-motion" : ""}`}>
          <header className="shead">
            <div className="fb-brand">
              <button className="fb-tile" onClick={() => act("close_board")} title="All boards" aria-label="Back to all boards">f</button>
              <span className="fb-brand-prefix">FAB/</span>
              <InlineText className="fb-brand-name" value={board.title} placeholder="Untitled board" onSave={(title) => title && act("rename_board", { id: board.id, title })} />
            </div>
            <ViewSwitcher className="fb-dock" value={board.type} options={barTypes} hint={barHint} onChange={pickType} />
            <div className="sacts">
              {settings.interpret && (
                <span className="pill interp-pill"><Svg d={Icon.translate} size={16} /> Interpreting {settings.speakLanguage === "auto" ? "" : `${settings.speakLanguage.toUpperCase()} `}→ {settings.targets.length} languages</span>
              )}
              {pill}
              {settings.interpret ? (
                <>
                  <a className="btn" href="/settings#language">Language settings</a>
                  <button className="btn primary" onClick={() => setSharing(true)}>Invite listeners</button>
                </>
              ) : isStory ? (
                <>
                  <a className="btn" href="/present?rehearse=1">Rehearse</a>
                  <button className="btn" onClick={exportPdf}>Export PDF</button>
                  <button
                    className="btn primary"
                    onClick={() => {
                      act("present", { startedAt: Date.now(), index: 0 });
                      window.open("/audience", "fabula-audience");
                      location.href = "/present";
                    }}
                  >
                    Present
                  </button>
                </>
              ) : (
                <>
                  <button className="btn" onClick={() => act("undo")}>Undo last note</button>
                  <button className="btn primary" onClick={() => setSharing(true)}>Share board</button>
                </>
              )}
            </div>
          </header>

          <div className={`sbody ${isStory ? "story" : ""}`}>
            {!isStory && (
              <nav className="rail">
                <button className={!pen ? "on" : ""} title="Select" onClick={() => setPen(null)}><Svg d={Icon.select} /></button>
                <button className={pen && !pen.eraser ? "on" : ""} title="Pen" onClick={() => setPen(PENS[1].pen)}><Svg d={Icon.pen} /></button>
                <button title="Add a note" onClick={() => setSel("new")}><Svg d={Icon.note} /></button>
                <button title="Draw an arrow: select a note, then pick “Arrow to…”" onClick={() => !sel && alert("Click a note first, then choose “Arrow to…” in the right panel.")}><Svg d={Icon.arrow} /></button>
                <button title="Edit the title" onClick={() => (document.querySelector(".stitle .name") as HTMLElement)?.click()}><Svg d={Icon.text} /></button>
                <button className={pen?.eraser ? "on" : ""} title="Eraser" onClick={() => setPen(PENS[5].pen)}><Svg d={Icon.eraser} /></button>
              </nav>
            )}

            <div className="stage">
              <main className="canvas-card" onClick={() => setSel(null)}>
                {settings.interpret && (
                  <div className="viewbar">
                    <span className="eyebrow">PICTURES ARE THE SAME FOR EVERYONE</span>
                    <div className="langseg">
                      {[settings.speakLanguage === "auto" ? null : settings.speakLanguage, ...settings.targets]
                        .filter((c, i, a): c is string => !!c && a.indexOf(c) === i)
                        .map((c) => (
                          <button key={c} className={(viewLang ?? "") === c ? "on" : ""} onClick={() => setViewLang(viewLang === c ? null : c)}>
                            {c.toUpperCase()}{(viewLang ?? "") === c ? " ✓" : ""}
                          </button>
                        ))}
                    </div>
                  </div>
                )}
                {translating && <div className="viewing">Viewing in {langInfo(viewLang!).name}</div>}
                <div className="board">
                  {board.items.length === 0 ? (
                    <div className="empty">
                      <div className="hand big">just talk.</div>
                      <p>
                        {session.listening
                          ? settings.engine === "builtin"
                            ? "Just start explaining out loud. Each time you pause, Fabula draws what you said."
                            : "Talk to VoiceOS (your Agent shortcut) and start with “Fabula, …”. Notes and pictures appear here as you speak."
                          : "Tap Start listening below, then start explaining."}
                      </p>
                      <button className="btn" onClick={(e) => { e.stopPropagation(); setSel("new"); }}>Or add something by hand</button>
                    </div>
                  ) : isStory && scene ? (
                    <>
                      <SceneView scene={scene} index={sceneIdx} total={scenes.length} building={session.listening && !session.paused && sceneIdx === scenes.length - 1} />
                      <div className="fixrow" onClick={(e) => e.stopPropagation()}>
                        <span className="muted">Not quite right?</span>
                        <button className="btn" onClick={() => act("redraw", { ref: scene.id })}>Swap picture</button>
                        <button className="btn" onClick={() => act("set_style", { style: board.style === "cartoons" ? "photos" : "cartoons" })}>
                          {board.style === "cartoons" ? "Try a photo" : "Try a cartoon"}
                        </button>
                        <button className="btn" onClick={() => setPen(PENS[1].pen)}>Draw it myself</button>
                        <button className="btn" onClick={() => setSel(scene.id)}>Edit headline</button>
                      </div>
                    </>
                  ) : (
                    <BoardBody board={board} listening={session.listening} />
                  )}
                  <InkLayer board={board} />
                </div>
              </main>
              {isStory && (
                <>
                  <h4 className="strip-h">Scenes</h4>
                  <SceneStrip board={board} current={sceneIdx} listening={session.listening && !session.paused} onPick={(i) => act("present", { index: i })} />
                </>
              )}
            </div>

            <aside className="rpanel fb-timeline">
              <header className="fb-tl-head">
                <p className="fb-eyebrow">{TYPE_LABEL[board.type].toUpperCase()}</p>
                <h2>Timeline</h2>
                <p>Follow the evolution of your shot.</p>
              </header>
              <hr className="fb-tl-rule" />
              <Timeline
                entries={((isStory ? scenes : board.items) as Item[]).map((i) => ({ id: i.id, label: T(labelOf(i)), at: i.createdAt }))}
                activeId={isStory ? scene?.id : sel}
                tone={TYPE_TONE[board.type]}
                onPick={(id, idx) => (isStory ? act("present", { index: idx }) : setSel(id))}
              />
              <hr className="fb-tl-rule" />
              {sel && <Editor key={sel} board={board} sel={sel} onClose={() => setSel(null)} />}
              {mic.error && <section className="panel warn">{mic.error}</section>}
              {settings.interpret && <Interpretation state={state} latest={latest} />}
              {!settings.interpret && <Panels state={state} board={board} scene={scene} />}
              <Gaps board={board} />
              {board.type === "steps" && (
                <section className="panel">
                  <button className="btn block" onClick={() => setSel("answer")}>{board.answer ? "Edit answer" : "+ Set final answer"}</button>
                </section>
              )}
            </aside>
          </div>

          <CaptionBar state={state} board={board} latest={latest} onNext={isStory ? () => act("present", { step: 1 }) : undefined} />
        </div>
        {pen && <PenCapture board={board} pen={pen} zoom={1} />}
        {pen && <PenPalette pen={pen} setPen={setPen} />}
        {sharing && <ShareModal board={board} onClose={() => setSharing(false)} />}
      </LabelCtx.Provider>
    </EditCtx.Provider>
  );
}

export { LANGUAGES };
