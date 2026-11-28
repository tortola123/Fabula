"use client";

// Top bar (Figma: Create). Collapsed: only the current view (outlined) + divider + hamburger.
// Hamburger opens every view; picking one collapses the bar back to that view.

import { useEffect, useRef, useState } from "react";
import type { BoardType } from "../../lib/types";
import { TYPE_LABEL, TYPE_TONE } from "./fbtypes";

export function ViewSwitcher({
  value,
  options,
  hint,
  onChange,
  className = "",
}: {
  value: BoardType;
  options: BoardType[];
  hint?: (t: BoardType) => string | undefined; // tooltip per view
  onChange: (t: BoardType) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Collapse on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} role="group" aria-label="Board view" className={`fb-vs ${open ? "open" : ""} ${className}`}>
      {options.map((t) => {
        const active = t === value;
        const hidden = !open && !active;
        return (
          <button
            key={t}
            type="button"
            title={hint?.(t)}
            className={`fb-vs-chip fb-tone-${TYPE_TONE[t]} ${active && !open ? "current" : ""} ${hidden ? "hidden" : ""}`}
            aria-pressed={active}
            aria-hidden={hidden || undefined}
            tabIndex={hidden ? -1 : 0}
            onClick={() => {
              setOpen(false);
              if (!active) onChange(t);
            }}
          >
            {TYPE_LABEL[t]}
          </button>
        );
      })}

      <span className="fb-vs-menugroup" aria-hidden={open || undefined}>
        <span className="fb-vs-divider" aria-hidden />
        <button type="button" className="fb-vs-menu" aria-label="Show all views" aria-expanded={open} tabIndex={open ? -1 : 0} onClick={() => setOpen(true)}>
          <span />
          <span />
          <span />
        </button>
      </span>
    </div>
  );
}
