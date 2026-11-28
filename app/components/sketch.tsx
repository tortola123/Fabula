"use client";

// Sketchbook layer: hand-drawn outlines that draw themselves, pencil-sketch pictures,
// and a Notability-style pen / highlighter you can draw on the board with.

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { Board, InkStroke } from "../../lib/types";
import { act } from "./app";

/* ---------------- Hand-drawn outline ---------------- */

function seeded(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return () => {
    h = (h * 1103515245 + 12345) & 0x7fffffff;
    return h / 0x7fffffff;
  };
}

// A wobbly pen rectangle, drawn twice like a real sketch. Stretches to fit its parent.
function sketchPath(r: () => number, wobble: number) {
  const j = (a = wobble) => +((r() * 2 - 1) * a).toFixed(2);
  const c = [
    [j(), j()],
    [100 + j(), j()],
    [100 + j(), 100 + j()],
    [j(), 100 + j()],
  ];
  let d = `M${c[0][0]},${c[0][1]}`;
  for (let k = 1; k <= 4; k++) {
    const a = c[k - 1];
    const b = c[k % 4];
    d += ` Q${((a[0] + b[0]) / 2 + j(1.1)).toFixed(2)},${((a[1] + b[1]) / 2 + j(1.1)).toFixed(2)} ${b[0]},${b[1]}`;
  }
  // overshoot past the starting corner, like a pen that doesn't stop exactly
  d += ` L${(c[0][0] + (c[1][0] - c[0][0]) * 0.12).toFixed(2)},${(c[0][1] + j(0.8)).toFixed(2)}`;
  return d;
}

export function SketchFrame({ id }: { id: string }) {
  const r = seeded(id);
  const a = sketchPath(r, 1.4);
  const b = sketchPath(r, 1.9);
  return (
    <svg className="sketch-frame" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <path d={a} pathLength={1} />
      <path d={b} pathLength={1} className="second" />
    </svg>
  );
}

// SVG filter that turns a photo into a pencil drawing (edge detect + invert). Render once per page.
export function PencilFilter() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      <filter id="fabula-pencil" colorInterpolationFilters="sRGB">
        <feColorMatrix type="saturate" values="0" result="gray" />
        <feConvolveMatrix in="gray" order="3" kernelMatrix="-1 -1 -1 -1 8 -1 -1 -1 -1" preserveAlpha="true" result="edges" />
        <feComponentTransfer in="edges">
          <feFuncR type="linear" slope="-2.6" intercept="1" />
          <feFuncG type="linear" slope="-2.6" intercept="1" />
          <feFuncB type="linear" slope="-2.6" intercept="1" />
        </feComponentTransfer>
      </filter>
    </svg>
  );
}

/* ---------------- Pen drawing ---------------- */

export type Pen = { color: string; width: number; highlighter?: boolean; eraser?: boolean };

export const PENS: { name: string; pen: Pen; swatch: string }[] = [
  { name: "Ink", pen: { color: "#1d1d1f", width: 3 }, swatch: "#1d1d1f" },
  { name: "Blue", pen: { color: "#1f3b73", width: 3 }, swatch: "#1f3b73" },
  { name: "Red", pen: { color: "#e5372c", width: 3 }, swatch: "#e5372c" },
  { name: "Green", pen: { color: "#1f9d55", width: 3 }, swatch: "#1f9d55" },
  { name: "Highlighter", pen: { color: "#ffd60a", width: 22, highlighter: true }, swatch: "#ffd60a" },
  { name: "Eraser", pen: { color: "#000000", width: 1, eraser: true }, swatch: "" },
];

// The stroke being drawn right now lives outside React state so drawing stays smooth.
let live: { pen: Pen; points: number[] } | null = null;
const listeners = new Set<() => void>();
const setLive = (v: typeof live) => {
  live = v;
  listeners.forEach((l) => l());
};
const useLive = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => live,
    () => null
  );

// Smooth path through the points using midpoints as curve anchors.
function toPath(p: number[]) {
  if (p.length < 4) return p.length === 2 ? `M${p[0]},${p[1]} l0.01,0` : "";
  let d = `M${p[0]},${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i] + p[i + 2]) / 2;
    const my = (p[i + 1] + p[i + 3]) / 2;
    d += ` Q${p[i]},${p[i + 1]} ${mx.toFixed(1)},${my.toFixed(1)}`;
  }
  d += ` L${p[p.length - 2]},${p[p.length - 1]}`;
  return d;
}

function StrokePath({ s }: { s: Pick<InkStroke, "color" | "width" | "highlighter" | "points"> }) {
  return (
    <path
      d={toPath(s.points)}
      stroke={s.color}
      strokeWidth={s.width}
      className={s.highlighter ? "hl" : undefined}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

// Renders saved strokes + the one being drawn. Put it inside .board so it scrolls/zooms with it.
export function InkLayer({ board }: { board: Board }) {
  const cur = useLive();
  return (
    <svg className="ink-layer" aria-hidden>
      {(board.ink ?? []).map((s) => (
        <StrokePath key={s.id} s={s} />
      ))}
      {cur && !cur.pen.eraser && <StrokePath s={{ ...cur.pen, points: cur.points }} />}
    </svg>
  );
}

// Captures the pointer while the pen is on: draws, erases, and still scrolls with the wheel.
export function PenCapture({ board, pen, zoom }: { board: Board; pen: Pen; zoom: number }) {
  const strokes = useRef(board.ink ?? []);
  strokes.current = board.ink ?? [];

  const toBoard = (e: React.PointerEvent) => {
    const el = document.querySelector(".board") as HTMLElement;
    const r = el.getBoundingClientRect();
    return [+((e.clientX - r.left) / zoom).toFixed(1), +((e.clientY - r.top) / zoom).toFixed(1)];
  };

  const erased = useRef(new Set<string>());
  const eraseAt = (x: number, y: number) => {
    for (const s of strokes.current) {
      if (erased.current.has(s.id)) continue;
      for (let i = 0; i < s.points.length; i += 2) {
        if (Math.hypot(s.points[i] - x, s.points[i + 1] - y) < 10 + s.width / 2) {
          erased.current.add(s.id);
          act("remove_stroke", { id: s.id });
          break;
        }
      }
    }
  };

  useEffect(() => () => setLive(null), []);

  return (
    <div
      className={`pen-capture ${pen.eraser ? "erasing" : ""}`}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        const [x, y] = toBoard(e);
        erased.current.clear();
        if (pen.eraser) eraseAt(x, y);
        setLive({ pen, points: [x, y] });
      }}
      onPointerMove={(e) => {
        if (!live) return;
        const [x, y] = toBoard(e);
        if (pen.eraser) return eraseAt(x, y);
        const p = live.points;
        if (Math.hypot(p[p.length - 2] - x, p[p.length - 1] - y) < 1.5) return;
        setLive({ pen, points: [...p, x, y] });
      }}
      onPointerUp={() => {
        const done = live;
        if (done && !pen.eraser && done.points.length >= 2) {
          // Keep showing it until the saved version arrives from the server.
          act("add_stroke", { ...pen, points: done.points }).finally(() => setLive(null));
        } else setLive(null);
      }}
      onWheel={(e) => document.querySelector(".viewport")?.scrollBy(e.deltaX, e.deltaY)}
    />
  );
}

export function PenPalette({
  pen,
  setPen,
}: {
  pen: Pen;
  setPen: (p: Pen | null) => void;
}) {
  return (
    <div className="pen-palette glass" onClick={(e) => e.stopPropagation()}>
      {PENS.map((p) => (
        <button
          key={p.name}
          title={p.name}
          className={`swatch ${pen.color === p.pen.color && !!pen.eraser === !!p.pen.eraser && !!pen.highlighter === !!p.pen.highlighter ? "on" : ""}`}
          onClick={() => setPen(p.pen)}
        >
          {p.pen.eraser ? "⌫" : <span className={p.pen.highlighter ? "hl-dot" : "dot-ink"} style={{ background: p.swatch }} />}
        </button>
      ))}
      <div className="psep" />
      {!pen.eraser && (
        <input
          type="range"
          min={pen.highlighter ? 10 : 1}
          max={pen.highlighter ? 40 : 12}
          value={pen.width}
          title="Thickness"
          onChange={(e) => setPen({ ...pen, width: Number(e.target.value) })}
        />
      )}
      <button title="Undo last stroke" onClick={() => act("remove_stroke", { last: true })}>↶</button>
      <button title="Clear drawing" onClick={() => confirm("Erase all pen drawing on this board?") && act("clear_ink")}>🗑</button>
      <button className="done" onClick={() => setPen(null)}>Done</button>
    </div>
  );
}
