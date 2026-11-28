"use client";

// 05b · Audience view — the projected screen, and what listeners open on their phones.

import { useEffect, useMemo, useRef, useState } from "react";
import { langInfo } from "../../lib/languages";
import { BoardBody, LabelCtx, SceneView, labelOf, scenesOf } from "../components/boards";
import { Logo } from "../components/home";
import { speak, useFabula, useTranslated } from "../components/useFabula";

export default function Audience() {
  const { state } = useFabula();
  const [lang, setLang] = useState<string | null>(null);
  const [voice, setVoice] = useState(false);
  const [shownIdx, setShownIdx] = useState(0);
  useEffect(() => setLang(new URLSearchParams(location.search).get("lang")), []);

  const p = state?.present;
  // Freeze keeps the audience on the current scene while the presenter looks around.
  useEffect(() => {
    if (p && !p.frozen) setShownIdx(p.index);
  }, [p?.index, p?.frozen]); // eslint-disable-line react-hooks/exhaustive-deps

  const settings = state?.settings;
  const board = state?.board ?? null;
  const target = settings?.interpret && lang ? lang : null;
  const from = settings?.speakLanguage ?? "auto";

  const finals = (state?.captions ?? []).filter((c) => c.final);
  const lastCaption = state?.captions.slice(-1)[0]?.text ?? "";
  const [caption] = useTranslated([lastCaption], target, from);

  // Read each new sentence aloud in the listener's language.
  const lastFinal = finals.slice(-1)[0];
  const [spokenText] = useTranslated([lastFinal?.text ?? ""], target, from);
  const said = useRef<string | null>(null);
  useEffect(() => {
    if (!voice || !lastFinal || said.current === lastFinal.id || spokenText === lastFinal.text && target) return;
    said.current = lastFinal.id;
    speak(spokenText, target ?? (from === "auto" ? "en" : from));
  }, [voice, lastFinal, spokenText, target, from]);

  const labels = useMemo(() => {
    if (!board) return [];
    const out: string[] = [];
    for (const i of board.items) {
      out.push(labelOf(i));
      if (i.kind === "panel") out.push(i.caption, ...(i.points ?? []).map((x) => x.text));
    }
    return out;
  }, [board]);
  const tr = useTranslated(labels, settings?.translatePictures ? target : null, from);
  const T = useMemo(() => {
    const m = new Map(labels.map((l, i) => [l, tr[i]]));
    return (s: string) => m.get(s) ?? s;
  }, [labels, tr]);

  if (!state || !settings) return <div className="loading">Loading…</div>;
  if (p?.black) return <div className="blackscreen" />;

  const scenes = board ? scenesOf(board) : [];
  const idx = Math.min(shownIdx, Math.max(0, scenes.length - 1));
  const scene = scenes[idx];
  const langs = [from === "auto" ? null : from, ...settings.targets].filter((c, i, a): c is string => !!c && a.indexOf(c) === i);

  return (
    <LabelCtx.Provider value={T}>
      <div className={`audience-screen ${settings.largeCaptions ? "large" : ""} ${settings.reduceMotion ? "reduce-motion" : ""}`}>
        <div className="atop">
          <span />
          <div className="row gap">
            {settings.interpret && (
              <select className="select small" value={lang ?? ""} onChange={(e) => setLang(e.target.value || null)} aria-label="Your language">
                <option value="">Original language</option>
                {langs.map((c) => <option key={c} value={c}>{langInfo(c).native}</option>)}
              </select>
            )}
            {settings.interpret && settings.spokenVoice && (
              <button className={`btn ${voice ? "primary" : ""}`} onClick={() => setVoice(!voice)}>{voice ? "🔊 Reading aloud" : "🔈 Read aloud"}</button>
            )}
            <Logo />
          </div>
        </div>
        <div className="abody">
          {!board ? (
            <div className="await">
              <h1>Waiting for the speaker…</h1>
              <p className="muted">The board appears here as soon as they start.</p>
            </div>
          ) : scene && (board.type === "storyboard" || board.type === "vision") ? (
            <SceneView scene={scene} index={idx} total={scenes.length} audience />
          ) : (
            <>
              <h1 className="aboard-title">{T(board.title)}</h1>
              <BoardBody board={board} />
            </>
          )}
        </div>
        {settings.captionsOnBoard && (
          <div className="abottom">
            <div className="cc">
              <span className="cctag">CC</span>
              <span>{caption || "…"}</span>
              {target && settings.showOriginal && lastCaption && caption !== lastCaption && <small className="orig">{lastCaption}</small>}
            </div>
            {scenes.length > 1 && (
              <div className="dots light">{scenes.map((_, i) => <i key={i} className={i === idx ? "on" : ""} />)}</div>
            )}
          </div>
        )}
      </div>
    </LabelCtx.Provider>
  );
}
