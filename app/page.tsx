"use client";

import { useEffect, useState } from "react";
import { act } from "./components/app";
import { LibraryScreen } from "./components/library";
import { SessionScreen } from "./components/session";
import { useFabula } from "./components/useFabula";

const demo = (name: string) => fetch(`/api/demo?name=${name}`, { method: "POST" });

export default function Page() {
  const { state } = useFabula();
  const [demoMode, setDemoMode] = useState(false);
  // Backup demos (no microphone needed) only show at http://localhost:3000/?demo
  useEffect(() => setDemoMode(new URLSearchParams(location.search).has("demo")), []);

  if (!state) return <div className="loading">Loading Fabula…</div>;
  return (
    <>
      {state.board ? <SessionScreen state={state} /> : <LibraryScreen state={state} />}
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
