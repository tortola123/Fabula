"use client";

// 05a · Presenter view — only the speaker sees this. The audience view follows along.

import { useEffect, useState } from "react";
import type { Panel, Tile } from "../../lib/types";
import { act } from "../components/app";
import { BoardBody, SceneView, scenesOf } from "../components/boards";
import { clock, listenedMs, useFabula, useNow, useSpeechCaptions } from "../components/useFabula";

const CUES = [
  { say: "“next”", match: /\bnext\b/i },
  { say: "“first… then…”", match: /\bfirst\b.*\bthen\b|\bthen\b/i },
  { say: "“for example”", match: /for example/i },
  { say: "“go back”", match: /go back/i },
];

export default function Present() {
  const { state } = useFabula();
  const now = useNow(500);
  const [overview, setOverview] = useState(false);
  const [rehearse, setRehearse] = useState(false);
  useEffect(() => setRehearse(new URLSearchParams(location.search).has("rehearse")), []);
  const s = state?.session;
  useSpeechCaptions(!!s?.listening && !s?.paused && (!!state?.settings.captionsOnBoard || state?.settings.engine === "builtin"), state?.settings.speakLanguage ?? "auto");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " ") act("present", { step: 1 });
      if (e.key === "ArrowLeft") act("present", { step: -1 });
      if (e.key.toLowerCase() === "b") act("present", { black: !state?.present.black });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state?.present.black]);

  if (!state) return <div className="loading dark">Loading…</div>;
  const board = state.board;
  if (!board)
    return (
      <div className="present-empty">
        <p>No board is open.</p>
        <a className="btn" href="/">Back to boards</a>
      </div>
    );

  const p = state.present;
  const scenes = scenesOf(board);
  const total = Math.max(1, scenes.length);
  const idx = Math.min(p.index, total - 1);
  const scene = scenes[idx] as Panel | Tile | undefined;
  const next = scenes[idx + 1] as Panel | Tile | undefined;
  const spent = p.startedAt ? now - p.startedAt : listenedMs(state.session, now);
  const limit = p.durationMin * 60000;
  const latestCaptions = state.captions.slice(-3).map((c) => c.text).join(" ");
  const lastFinal = state.captions.filter((c) => c.final).slice(-1)[0]?.text ?? "";
  const notes = scene?.kind === "panel" ? scene.notes ?? [] : [];
  const live = state.session.listening && !state.session.paused;

  return (
    <div className="presenter">
      <header className="ptop">
        <div>
          <div className="psub">{rehearse ? "Rehearsal · nothing is shown to the audience" : "Presenter view · only you can see this"}</div>
          <h1>{board.title}</h1>
        </div>
        <div className="pright">
          <div className="timer">
            <b>{clock(spent)}</b> <span>of {clock(limit)}</span>
            <div className="tbar"><i style={{ width: `${Math.min(100, (spent / limit) * 100)}%` }} /></div>
          </div>
          <span className={`pill ${live ? "live" : "paused"}`}>● {live ? "Listening" : state.session.listening ? "Paused" : "Not listening"}</span>
          {!rehearse && (
            <a className="btn dark" href="/audience" target="fabula-audience">▭ Audience sees Scene {idx + 1}</a>
          )}
          <a className="btn light" href="/">End</a>
        </div>
      </header>

      <div className="pmain">
        <div className="pleft">
          <div className="prow">
            <span className="eyebrow t-yellow">NOW ON SCREEN · SCENE {idx + 1} OF {total}</span>
            <span className="muted small">{board.style ?? "cartoons"} style</span>
          </div>
          <div className="pscene">
            {overview ? (
              <div className="overview">
                {scenes.map((sc, i) => (
                  <button key={sc.id} className={i === idx ? "on" : ""} onClick={() => act("present", { index: i })}>
                    <small>Scene {i + 1}</small>
                    {sc.kind === "panel" ? sc.title : sc.caption}
                  </button>
                ))}
              </div>
            ) : scene && (board.type === "storyboard" || board.type === "vision") ? (
              <SceneView scene={scene} index={idx} total={total} audience />
            ) : (
              <BoardBody board={board} />
            )}
          </div>
          <div className="pcaps">
            <span className="eyebrow">LIVE CAPTIONS · ALSO SHOWN TO AUDIENCE</span>
            <p>{latestCaptions ? <>{latestCaptions.slice(0, latestCaptions.length - lastFinal.length)}<b>{lastFinal}</b></> : <span className="dim">Captions appear here while you talk.</span>}</p>
          </div>
        </div>
        <aside className="pside">
          <span className="eyebrow">UP NEXT · SCENE {idx + 2}</span>
          <div className="upnext">
            {next ? (
              <>
                <h3>{next.kind === "panel" ? next.title : next.caption}</h3>
                <p>{next.kind === "panel" ? next.caption : ""}</p>
              </>
            ) : (
              <>
                <h3>Next scene</h3>
                <p>Builds as you keep talking.</p>
              </>
            )}
            <span className="t-yellow small">✦ Builds when you say “next” or pause</span>
          </div>
          <span className="eyebrow">SPEAKER NOTES</span>
          <div className="pnotes">
            {notes.length ? <ul>{notes.map((n, i) => <li key={i}>{n}</li>)}</ul> : <p className="dim">What you say during this scene is saved here.</p>}
          </div>
          <span className="eyebrow">CUE WORDS FABULA IS LISTENING FOR</span>
          <div className="cues">
            {CUES.map((c) => <span key={c.say} className={c.match.test(lastFinal) ? "on" : ""}>{c.say}</span>)}
          </div>
        </aside>
      </div>

      <footer className="pcontrols">
        <div className="row gap">
          <button className={`btn dark ${p.frozen ? "on" : ""}`} onClick={() => act("present", { frozen: !p.frozen })}>❚❚ {p.frozen ? "Unfreeze" : "Freeze drawing"}</button>
          <button className={`btn dark ${p.black ? "on" : ""}`} onClick={() => act("present", { black: !p.black })}>▭ {p.black ? "Show screen" : "Black screen"}</button>
          <button className={`btn dark ${overview ? "on" : ""}`} onClick={() => setOverview(!overview)}>▦ {overview ? "Hide overview" : "Show board overview"}</button>
        </div>
        <div className="row gap center">
          <button className="round dark" onClick={() => act("present", { step: -1 })} aria-label="Previous scene">‹</button>
          <button className="listen-btn" onClick={() => act("listen", { cmd: !state.session.listening ? "start" : state.session.paused ? "resume" : "pause" })}>
            {live ? "❚❚ Pause listening" : "● Start listening"}
          </button>
          <button className="round light" onClick={() => act("present", { step: 1 })} aria-label="Next scene">›</button>
        </div>
        <div className="dots">
          {Array.from({ length: total }).map((_, i) => <i key={i} className={i === idx ? "on" : ""} />)}
          <span>{idx + 1} / {total}</span>
        </div>
      </footer>
    </div>
  );
}
