"use client";

// Home (Figma: Fabula/ Home) - left bar (New board, Recent, Folders, Settings), search, Recent, All fabs, and "+" for a new one.
// "New board" / "+" open a blank board on the Create screen; the kind is picked from its top bar.

import { useMemo, useState } from "react";
import type { BoardSummary, FabulaState } from "../../lib/types";
import { act } from "./app";
import { TYPE_LABEL, TYPE_TONE, shortTime } from "./fbtypes";
import { Sidebar } from "./home";

const open = (b: BoardSummary) => act("switch_board", { ref: b.id });

function FabCard({ b }: { b: BoardSummary }) {
  return (
    <div className="fb-card">
      <button type="button" className="fb-card-open" onClick={() => open(b)} aria-label={`Open ${b.title}`} />
      <div className={`fb-card-head fb-tone-${TYPE_TONE[b.type]}`}>
        <span className="fb-card-title">{b.title}</span>
        <span className="fb-card-acts">
          <button type="button" title="Duplicate" aria-label={`Duplicate ${b.title}`} onClick={() => act("duplicate_board", { id: b.id })}>⧉</button>
          <button
            type="button"
            title="Delete"
            aria-label={`Delete ${b.title}`}
            onClick={() => confirm(`Delete "${b.title}"? This can't be undone.`) && act("delete_board", { id: b.id })}
          >
            ✕
          </button>
        </span>
      </div>
      <div className="fb-card-body">
        {b.cover ? <img src={b.cover} alt="" /> : <span className="fb-card-kind">{TYPE_LABEL[b.type]}</span>}
        <small>
          {b.count} item{b.count === 1 ? "" : "s"} · {shortTime(b.updatedAt)}
        </small>
      </div>
    </div>
  );
}

export function LibraryScreen({ state }: { state: FabulaState }) {
  const [q, setQ] = useState("");
  const [folder, setFolder] = useState<string | null>(null);
  const boards = state.history;

  // Blank board of the kind you used last; new_board starts listening, so stop it: the Create screen shows "Start listening".
  const create = async () => {
    const made = await act("new_board", {
      type: boards[0]?.type ?? "map",
      style: state.settings.pictureStyle,
      equations: state.settings.equations,
      folder: folder ?? undefined,
      auto: true, // kind not chosen yet: if you tell VoiceOS a story, it becomes a storyboard
    });
    if (made) await act("listen", { cmd: "stop" });
  };

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    const inFolder = folder ? boards.filter((b) => b.folder === folder) : boards;
    return s ? inFolder.filter((b) => `${b.title} ${b.summary ?? ""}`.toLowerCase().includes(s)) : inFolder;
  }, [boards, q, folder]);

  return (
    <div className="fb-home">
      <Sidebar boards={boards} folder={folder} setFolder={setFolder} onNew={create} voiceosSeenAt={state.voiceosSeenAt} />

      <main className="fb-main">
        <label className="fb-search">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
            <circle cx="10" cy="10" r="6" />
            <path d="M15 15l5 5" />
          </svg>
          <input type="search" placeholder="Search" aria-label="Search boards" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>

        <h2 className="fb-section">RECENT</h2>
        <div className="fb-grid">
          {matches.slice(0, 3).map((b) => (
            <FabCard key={`r-${b.id}`} b={b} />
          ))}
          {matches.length === 0 && <p className="fb-muted">{q ? `No boards match “${q}”.` : folder ? `No boards in ${folder} yet.` : "Nothing yet. Press + to start your first board."}</p>}
        </div>

        <hr className="fb-rule" />

        <h2 className="fb-section">ALL FABS</h2>
        <div className="fb-grid">
          {matches.map((b) => (
            <FabCard key={b.id} b={b} />
          ))}
          <button type="button" className="fb-card fb-card-new" onClick={create} aria-label="Create a new board">
            <div className="fb-card-head fb-tone-gray" />
            <div className="fb-card-body">
              <svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
                <path d="M12 4v16M4 12h16" />
              </svg>
            </div>
          </button>
        </div>
      </main>
    </div>
  );
}
