"use client";

// 06 · Settings — Language & interpretation (and the other settings sections).

import { useEffect, useRef, useState } from "react";
import type { Settings } from "../../lib/types";
import { LANGUAGES, langInfo } from "../../lib/languages";
import { act } from "../components/app";
import { EQUATIONS, STYLES } from "../components/home";
import { useFabula } from "../components/useFabula";

// Line icons (24×24 strokes) matching the Figma settings menu.
const ICON: Record<string, string> = {
  account: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0",
  language: "M4 5h9M8.5 3v2M6 5c1 4 4 7 7 8M11 5c-1 4-4 7-7 8M13 21l4-9 4 9M14.5 18h5",
  accessibility: "M12 6a2 2 0 100-4 2 2 0 000 4zM5 8l7 1 7-1M12 9v5l-3 7M12 14l3 7",
  pictures: "M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4M15 9h.01",
  microphone: "M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4",
  privacy: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
};
const SECTIONS = [
  { id: "account", name: "Account" },
  { id: "language", name: "Language & interpretation" },
  { id: "accessibility", name: "Accessibility" },
  { id: "pictures", name: "Pictures & drawing" },
  { id: "microphone", name: "Microphone & audio" },
  { id: "privacy", name: "Privacy" },
];

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} className={`toggle ${on ? "on" : ""}`} onClick={() => onChange(!on)}>
      <i />
    </button>
  );
}

function Row({ title, sub, on, set }: { title: string; sub: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <div className="srow">
      <div>
        <b>{title}{on ? " · On" : ""}</b>
        <p className="muted">{sub}</p>
      </div>
      <Toggle label={title} on={on} onChange={set} />
    </div>
  );
}

// Quick microphone check with the browser's free speech recognition (nothing is saved).
function VoiceTest({ lang }: { lang: string }) {
  const [text, setText] = useState("");
  const [on, setOn] = useState(false);
  const rec = useRef<any>(null);
  const start = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return setText("This browser can't do live captions. Use Chrome for captions; VoiceOS still works.");
    const r = new SR();
    r.lang = lang === "auto" ? navigator.language : langInfo(lang).tts;
    r.interimResults = true;
    r.onresult = (e: any) => setText(Array.from(e.results).map((x: any) => x[0].transcript).join(" "));
    r.onend = () => setOn(false);
    r.onerror = (e: any) => setText(`Microphone problem: ${e.error}`);
    r.start();
    rec.current = r;
    setOn(true);
    setText("Listening… say something.");
    setTimeout(() => r.stop(), 8000);
  };
  return (
    <>
      <button className="btn" onClick={start} disabled={on}>{on ? "Listening…" : "Test with my voice"}</button>
      {text && <p className="testout">{text}</p>}
    </>
  );
}

export default function SettingsPage() {
  const { state } = useFabula();
  const [section, setSection] = useState("language");
  const [q, setQ] = useState("");
  useEffect(() => {
    const h = location.hash.slice(1);
    if (SECTIONS.some((s) => s.id === h)) setSection(h);
  }, []);
  if (!state) return <div className="loading">Loading…</div>;
  const s = state.settings;
  const set = (patch: Partial<Settings>) => act("set_settings", { patch });
  const voiceos = state.voiceosSeenAt;
  const matches = q.trim()
    ? LANGUAGES.filter((l) => !s.targets.includes(l.code) && `${l.name} ${l.native} ${l.code}`.toLowerCase().includes(q.toLowerCase()))
    : [];

  return (
    <div className="settings">
      <nav className="snav">
        <a className="backlink" href="/">‹&nbsp;&nbsp;Back to boards</a>
        <h2>Settings</h2>
        {SECTIONS.map((x) => (
          <button key={x.id} className={section === x.id ? "on" : ""} onClick={() => { setSection(x.id); history.replaceState(null, "", `#${x.id}`); }}>
            <span className="sicon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d={ICON[x.id]} />
              </svg>
            </span>
            {x.name}
          </button>
        ))}
      </nav>

      <main className="scontent">
        {section === "language" && (
          <>
            <h1>Language &amp; interpretation</h1>
            <p className="lead">Talk in your own language. Fabula draws the pictures for everyone and interprets your words into the languages your listeners choose.</p>

            <section className="scard">
              <h3>Your languages</h3>
              <div className="two">
                <label className="sfield">
                  <b>App language</b>
                  <select className="select" value={s.appLanguage} onChange={(e) => set({ appLanguage: e.target.value })}>
                    <option value="en">English</option>
                  </select>
                  <span className="muted">Menus, buttons and help text. (English for now.)</span>
                </label>
                <label className="sfield">
                  <b>I speak</b>
                  <select className="select" value={s.speakLanguage} onChange={(e) => set({ speakLanguage: e.target.value })}>
                    <option value="auto">Auto-detect</option>
                    {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native} ({l.name})</option>)}
                  </select>
                  <span className="muted">Used for live captions and as the source for interpretation. Auto-detect works best for translation; captions use your browser language.</span>
                </label>
              </div>
            </section>

            <section className="scard">
              <h3>Live interpretation</h3>
              <p className="muted">Your listeners read — or hear — your words in their own language while the pictures stay the same for everyone.</p>
              <Row title="Interpret while I talk" sub="Shows the live interpretation panel on every board. You can switch it off any time." on={s.interpret} set={(v) => set({ interpret: v })} />
              <div className="srow top">
                <b>Interpret into</b>
                <span className="muted">{s.targets.length} languages selected</span>
              </div>
              <div className="langchips">
                {s.targets.map((c) => (
                  <span key={c} className="lchip">
                    <span className="code">{c.toUpperCase()}</span>
                    {langInfo(c).native}
                    <button aria-label={`Remove ${langInfo(c).name}`} onClick={() => set({ targets: s.targets.filter((t) => t !== c) })}>✕</button>
                  </span>
                ))}
              </div>
              <input className="input search" placeholder="Search languages — e.g. Punjabi, Tagalog, Arabic" value={q} onChange={(e) => setQ(e.target.value)} />
              {matches.length > 0 && (
                <div className="langresults">
                  {matches.slice(0, 8).map((l) => (
                    <button key={l.code} className="lchip add" onClick={() => { set({ targets: [...s.targets, l.code] }); setQ(""); }}>
                      + {l.native} <span className="muted">{l.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="scard">
              <h3>How listeners get the interpretation</h3>
              <div className="three">
                {([
                  ["captionsOnBoard", "Captions on the board", "Each listener picks their language on the shared board or their phone."],
                  ["spokenVoice", "Spoken voice", "Listeners can have it read aloud on their own phone or headphones."],
                  ["translatePictures", "Translate words in pictures", "Labels inside pictures and notes switch language too."],
                ] as const).map(([k, t, d]) => (
                  <button key={k} className={`checkcard ${s[k] ? "on" : ""}`} onClick={() => set({ [k]: !s[k] } as Partial<Settings>)}>
                    <span className="cbox">{s[k] ? "✓" : ""}</span>
                    <b>{t}</b>
                    <span className="muted">{d}</span>
                  </button>
                ))}
              </div>
              <Row title="Show my original words too" sub="Keeps your own language visible under each translation." on={s.showOriginal} set={(v) => set({ showOriginal: v })} />
            </section>

            <div className="two">
              <section className="scard">
                <div className="vrow">
                  <div className="vlogo">||</div>
                  <div>
                    <b>Interpretation by VoiceOS</b>
                    <p className="muted">{voiceos ? `Connected · last heard ${new Date(voiceos).toLocaleTimeString()}` : "Not connected yet: install the Fabula integration in VoiceOS."}</p>
                  </div>
                  <span className={`badge ${voiceos ? "good" : ""}`}>{voiceos ? "Connected" : "Not connected"}</span>
                </div>
                <div className="row gap">
                  <button className="btn" onClick={() => setSection("microphone")}>Manage connection</button>
                  <VoiceTest lang={s.speakLanguage} />
                </div>
              </section>
              <section className="scard">
                <h3>Privacy</h3>
                <Row title="Save transcripts after a session" sub={s.saveTranscripts ? "On: captions are kept after you stop." : "Off: Fabula keeps the pictures, not your words."} on={s.saveTranscripts} set={(v) => set({ saveTranscripts: v })} />
                <Row title="Ask before interpreting other speakers" sub="Shows a notice when someone new starts talking." on={s.askOtherSpeakers} set={(v) => set({ askOtherSpeakers: v })} />
              </section>
            </div>
          </>
        )}

        {section === "pictures" && (
          <>
            <h1>Pictures &amp; drawing</h1>
            <p className="lead">Defaults for new boards. You can change both on any board mid-session.</p>
            <section className="scard">
              <h3>Picture style</h3>
              <div className="styles">
                {STYLES.map((st) => (
                  <button key={st.key} className={`style ${s.pictureStyle === st.key ? "on" : ""}`} onClick={() => set({ pictureStyle: st.key })}>
                    <span className="swatch" style={{ background: st.swatch }} />
                    <b>{st.name}</b>
                    <span className="muted">{st.sub}</span>
                  </button>
                ))}
              </div>
              <p className="muted small">Photos come from Unsplash (credited) or openly licensed libraries. Cartoons, sketches and icons come from free icon sets via Iconify.</p>
            </section>
            <section className="scard">
              <h3>Words &amp; equations</h3>
              <div className="radios">
                {EQUATIONS.map((o) => (
                  <button key={o.key} className={`radio ${s.equations === o.key ? "on" : ""}`} onClick={() => set({ equations: o.key })}>
                    <img src={s.equations === o.key ? "/figma/radio-on.svg" : "/figma/radio-off.svg"} width={18} height={18} alt="" />
                    <span className="rtext"><b>{o.name}</b><span className="muted">{o.sub}</span></span>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}

        {section === "microphone" && (
          <>
            <h1>Microphone &amp; audio</h1>
            <p className="lead">Choose who understands what you say and draws it on the board.</p>
            <section className="scard">
              <h3>Drawing engine</h3>
              <div className="radios">
                {([
                  ["builtin", "Fabula’s own AI (recommended)", "Chrome hears you; a free AI (Groq) turns each sentence into scenes, notes and steps. No extra app."],
                  ["voiceos", "VoiceOS", "Talk to the VoiceOS app with its Agent shortcut; it draws through the Fabula integration."],
                ] as const).map(([k, t, d]) => (
                  <button key={k} className={`radio ${s.engine === k ? "on" : ""}`} onClick={() => set({ engine: k })}>
                    <img src={s.engine === k ? "/figma/radio-on.svg" : "/figma/radio-off.svg"} width={18} height={18} alt="" />
                    <span className="rtext"><b>{t}</b><span className="muted">{d}</span></span>
                  </button>
                ))}
              </div>
            </section>
            {s.engine === "builtin" && (
              <section className="scard">
                <h3>Fabula’s AI</h3>
                <p>
                  {state.brain.configured
                    ? `✅ Ready — using ${state.brain.provider} (${state.brain.model}).`
                    : "Not set up yet. It’s free and takes a minute:"}
                </p>
                {state.brain.error && <p className="testout">Last problem: {state.brain.error}</p>}
                {!state.brain.configured && (
                  <ol className="steps">
                    <li>Go to <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer">console.groq.com/keys</a>, sign in (free, no card) and create an API key.</li>
                    <li>Add it to the file <code>.env.local</code> in the Fabula folder as <code>GROQ_API_KEY=your-key</code>.</li>
                    <li>Restart Fabula (<code>npm start</code>).</li>
                  </ol>
                )}
                <p className="muted small">Your key stays on this computer in .env.local and is never shown in the browser. Alternatives: OPENROUTER_API_KEY, GEMINI_API_KEY (free project), or BRAIN_PROVIDER=ollama for fully offline.</p>
              </section>
            )}
            <section className="scard">
              <h3>VoiceOS</h3>
              <p>{voiceos ? `✅ Connected — last heard ${new Date(voiceos).toLocaleString()}.` : "Not connected yet."}</p>
              <ol className="steps">
                <li>In VoiceOS open <b>Apps → Custom → Create</b> and paste <code>http://localhost:3000/api/mcp</code>, then turn the Fabula app on.</li>
                <li>(Older VoiceOS: <b>Settings → Agent Mode → Integrations → Install from folder</b> and pick the <code>voiceos</code> folder.)</li>
                <li>Hold your VoiceOS Agent shortcut and say “Fabula, let me tell you a story…”, then tell it scene by scene.</li>
              </ol>
            </section>
            <section className="scard">
              <h3>Captions</h3>
              <Row title="Live captions" sub="Your browser (Chrome) turns your voice into captions while Fabula is listening." on={s.captionsOnBoard} set={(v) => set({ captionsOnBoard: v })} />
              <VoiceTest lang={s.speakLanguage} />
            </section>
          </>
        )}

        {section === "accessibility" && (
          <>
            <h1>Accessibility</h1>
            <section className="scard">
              <Row title="Large captions" sub="Bigger caption text on the board and the audience screen." on={s.largeCaptions} set={(v) => set({ largeCaptions: v })} />
              <Row title="Reduce motion" sub="Stops drawing and sliding animations." on={s.reduceMotion} set={(v) => set({ reduceMotion: v })} />
            </section>
          </>
        )}

        {section === "privacy" && (
          <>
            <h1>Privacy</h1>
            <section className="scard">
              <Row title="Save transcripts after a session" sub="Off: captions are deleted when you stop listening." on={s.saveTranscripts} set={(v) => set({ saveTranscripts: v })} />
              <Row title="Ask before interpreting other speakers" sub="Shows a notice when someone new starts talking." on={s.askOtherSpeakers} set={(v) => set({ askOtherSpeakers: v })} />
              <p className="muted">Boards are stored on this computer in <code>data/boards.json</code>. Translation sends caption text to MyMemory; live captions use your browser&apos;s speech service.</p>
            </section>
          </>
        )}

        {section === "account" && (
          <>
            <h1>Account</h1>
            <section className="scard">
              <p>Fabula runs on this computer, so there&apos;s no account. Your boards and settings live in the project&apos;s <code>data</code> folder.</p>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
