"use client";

// Home (Figma: Fabula/ Home) - your boards: sidebar by type, search, Recent, All fabs, and "+" for a new one.
// Starting a new board (kind, picture style, listening) is still the existing HomeScreen: "+" opens it.

import { useMemo, useState } from "react";
import type { BoardSummary, FabulaState } from "../../lib/types";
import { act } from "./app";
import { TYPE_LABEL, TYPE_ORDER, TYPE_TONE, shortTime } from "./fbtypes";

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

export function LibraryScreen({ state, onCreate }: { state: FabulaState; onCreate: () => void }) {
  const [q, setQ] = useState("");
  const boards = state.history;

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? boards.filter((b) => `${b.title} ${b.summary ?? ""}`.toLowerCase().includes(s)) : boards;
  }, [boards, q]);

  const groups = TYPE_ORDER.map((type) => ({ type, items: boards.filter((b) => b.type === type).slice(0, 2) })).filter((g) => g.items.length > 0);

  return (
    <div className="fb-home">
      <aside className="fb-side" aria-label="Your boards by type">
        <div className="fb-brand">
          <span className="fb-tile">f</span>
          <span className="fb-brand-name">FABULA’S STORY SPACE</span>
        </div>

        <nav className="fb-groups">
          {groups.length === 0 && <p className="fb-muted">Your boards will show up here.</p>}
          {groups.map((g) => (
            <section key={g.type}>
              <span className={`fb-chip fb-tone-${TYPE_TONE[g.type]}`}>{TYPE_LABEL[g.type]}</span>
              <ul>
                {g.items.map((b) => (
                  <li key={b.id}>
                    <button type="button" className="fb-side-item" onClick={() => open(b)}>
                      <span className="fb-dot" aria-hidden />
                      <span className="fb-side-title">{b.title}</span>
                      <time>{shortTime(b.updatedAt)}</time>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>

        <a className="fb-side-link" href="/settings">⚙&nbsp;&nbsp;Settings</a>
      </aside>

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
          {matches.length === 0 && <p className="fb-muted">{q ? `No boards match “${q}”.` : "Nothing yet. Press + to start your first board."}</p>}
        </div>

        <hr className="fb-rule" />

        <h2 className="fb-section">ALL FABS</h2>
        <div className="fb-grid">
          {matches.map((b) => (
            <FabCard key={b.id} b={b} />
          ))}
          <button type="button" className="fb-card fb-card-new" onClick={onCreate} aria-label="Create a new board">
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
