import { NextResponse } from "next/server";

export const runtime = "nodejs";

// Free translation through MyMemory (no key). Results are cached in memory, so each
// sentence is only translated once per language however many people are listening.
const cache = new Map<string, string>();
const MM_CODE: Record<string, string> = { zh: "zh-CN", tl: "fil" };

async function translate(text: string, from: string, to: string): Promise<string> {
  if (!text.trim() || from === to) return text;
  const key = `${from}|${to}|${text}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const pair = `${from === "auto" ? "autodetect" : MM_CODE[from] ?? from}|${MM_CODE[to] ?? to}`;
  const res = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 480))}&langpair=${pair}`, {
    signal: AbortSignal.timeout(8000),
  });
  const json: any = await res.json();
  const out = json?.responseData?.translatedText;
  if (!out || json?.quotaFinished || json?.responseStatus !== 200) throw new Error(json?.responseDetails || "translation failed");
  if (cache.size > 5000) cache.clear();
  cache.set(key, out);
  return out;
}

// POST { texts: string[], to: "fr", from?: "auto" | "en" } -> { translations: string[] }
export async function POST(req: Request) {
  try {
    const { texts, to, from = "auto" } = await req.json();
    if (!Array.isArray(texts) || typeof to !== "string") throw new Error("Need texts[] and to");
    const translations = await Promise.all(
      texts.slice(0, 40).map((t: string) => translate(String(t ?? ""), from, to).catch(() => String(t ?? "")))
    );
    return NextResponse.json({ translations });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? String(e) }, { status: 400 });
  }
}
