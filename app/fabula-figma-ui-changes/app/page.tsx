"use client";

import { useEffect, useState } from "react";
import { act } from "./components/app";
import { HomeScreen } from "./components/home";
import { LibraryScreen } from "./components/library";
import { SessionScreen } from "./components/session";
import { useFabula } from "./components/useFabula";

const demo = (name: string) => fetch(`/api/demo?name=${name}`, { method: "POST" });

export default function Page() {
  const { state } = useFabula();
  const [demoMode, setDemoMode] = useState(false);
  // "+" on the library opens the new-board setup (kind, picture style, Start listening).
  const [creating, setCreating] = useState(false);
  // Backup demos (no microphone needed) only show at http://localhost:3000/?demo
  useEffect(() => setDemoMode(new URLSearchParams(location.search).has("demo")), []);
  // Once a board is open, the next time we're back on the home side show the library again.
  useEffect(() => {
    if (state?.board) setCreating(false);
  }, [state?.board]);

  if (!state) return <div className="loading">Loading Fabula…</div>;
  const hasBoards = state.history.length > 0;
  return (
    <>
      {state.board ? (
        <SessionScreen state={state} />
      ) : creating || !hasBoards ? (
        // First run (no boards yet) goes straight to the setup screen.
        <HomeScreen state={state} onBack={hasBoards ? () => setCreating(false) : undefined} />
      ) : (
        <LibraryScreen state={state} onCreate={() => setCreating(true)} />
      )}
      {demoMode && (
        <div className="demodeck">
          <b>Backup demos</b>
          {[["story", "Story"], ["business", "Sticky"], ["math", "Maths"], ["flow", "Plan"], ["vision", "Vision"]].map(([k, l]) => (
            <button key={k} onClick={() => demo(k)}>{l}</button>
          ))}
          <button onClick={() => confirm("Delete ALL boards?") && act("reset")}>Clear all</button>
        </div>
      )}
    </>
  );
}
