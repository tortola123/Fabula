"use client";

// "Timeline" list at the top of the right panel (Figma: Create) - the board's items in the order they were made.

import { shortTime } from "./fbtypes";

export type TimelineEntry = { id: string; label: string; at: number };

export function Timeline({
  entries,
  activeId,
  tone,
  onPick,
}: {
  entries: TimelineEntry[];
  activeId?: string | null;
  tone: string; // pink | mint | sky | butter | lilac
  onPick: (id: string, index: number) => void;
}) {
  if (entries.length === 0) return <p className="fb-tl-empty">Things you say will show up here, in order.</p>;
  return (
    <ol className="fb-tl-list">
      {entries.map((e, i) => (
        <li key={e.id}>
          <button type="button" className={`fb-tl-row ${activeId === e.id ? "on" : ""}`} onClick={() => onPick(e.id, i)}>
            <span className={`fb-tl-dot fb-tone-${tone}`} aria-hidden />
            <span className="fb-tl-label">{e.label || "Untitled"}</span>
            <time className="fb-tl-time">{shortTime(e.at)}</time>
          </button>
        </li>
      ))}
    </ol>
  );
}
