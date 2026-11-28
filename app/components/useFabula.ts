"use client";

// Shared client helpers: live state from the server, clock, translation, speech.

import { useEffect, useRef, useState } from "react";
import type { FabulaState, Session } from "../../lib/types";
import { langInfo } from "../../lib/languages";
import { act } from "./app";

// Live board state over Server-Sent Events. `role`/`lang` let the server count listeners.
export function useFabula(params = "") {
  const [state, setState] = useState<FabulaState | null>(null);
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    const es = new EventSource(`/api/stream${params}`);
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.onmessage = (e) => setState(JSON.parse(e.data));
    return () => es.close();
  }, [params]);
  return { state, connected };
}

export function useNow(every = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

export const listenedMs = (s: Session, now: number) => s.elapsedMs + (s.runningSince && !s.paused ? now - s.runningSince : 0);
export const clock = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

/* ---------------- Translation (free, cached) ---------------- */

const tcache = new Map<string, string>();

// Returns `texts` translated into `to` (or unchanged when `to` is empty/same). Re-renders when ready.
export function useTranslated(texts: string[], to: string | null | undefined, from = "auto") {
  const [, bump] = useState(0);
  const key = (t: string) => `${to}|${t}`;
  const want = to && to !== from ? texts.filter((t) => t && !tcache.has(key(t))) : [];
  const sig = want.join("\u0001");
  useEffect(() => {
    if (!to || !want.length) return;
    let alive = true;
    fetch("/api/translate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ texts: want, to, from }),
    })
      .then((r) => r.json())
      .then((j) => {
        (j.translations ?? []).forEach((tr: string, i: number) => tcache.set(key(want[i]), tr));
        if (alive) bump((n) => n + 1);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, to, from]);
  return texts.map((t) => (to && to !== from ? tcache.get(key(t)) ?? t : t));
}

/* ---------------- Speech out (free, built into the browser) ---------------- */

export function speak(text: string, lang: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = langInfo(lang).tts;
  const voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang.toLowerCase()));
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
}

/* ---------------- Live captions from the browser microphone (free in Chrome) ---------------- */

// While `on`, Chrome's built-in speech recognition turns the speaker's voice into captions.
// VoiceOS still does the understanding and drawing; this only fills the caption bar.
export function useSpeechCaptions(on: boolean, lang: string) {
  const [supported, setSupported] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<any>(null);
  const lastInterim = useRef(0);

  useEffect(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setSupported(false);
      return;
    }
    if (!on) return;
    let stopped = false;
    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.lang = lang === "auto" ? navigator.language || "en-US" : langInfo(lang).tts;
    r.onresult = (e: any) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const text = res[0]?.transcript ?? "";
        if (res.isFinal) act("caption", { text, final: true, source: "browser" });
        else if (Date.now() - lastInterim.current > 350) {
          lastInterim.current = Date.now();
          act("caption", { text, final: false, source: "browser" });
        }
      }
    };
    r.onerror = (e: any) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        setError("Microphone blocked: allow it in the browser to see live captions.");
        stopped = true;
      }
    };
    // Chrome stops after silence; keep listening until the session ends.
    r.onend = () => {
      if (!stopped) setTimeout(() => !stopped && r.start(), 250);
    };
    try {
      r.start();
      setError(null);
    } catch {}
    rec.current = r;
    return () => {
      stopped = true;
      try {
        r.stop();
      } catch {}
    };
  }, [on, lang]);

  return { supported, error };
}
