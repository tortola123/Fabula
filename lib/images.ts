// Pictures for Fabula, found on the internet for free.
// 1. Unsplash (needs UNSPLASH_ACCESS_KEY; photos are hotlinked + credited, per Unsplash's API rules)
// 2. Openverse (openly licensed photos & art, no key)  3. Wikimedia Commons (backup)
// Optional: set GEMINI_IMAGES=on in .env.local to paint pictures with Gemini instead (needs billing).
// Pictures are downloaded to data/images/ so boards keep working offline (hosted: stored in Redis).
import { promises as fs } from "fs";
import path from "path";
import { cloud, redis } from "./cloud";

export const IMAGE_DIR = path.join(process.cwd(), "data", "images");
const UA = "Fabula/1.0 (personal hackathon app)";

export type ImageResult = {
  url: string; // local /api/image/... file, or a hotlinked Unsplash URL
  source: "unsplash" | "openverse" | "wikimedia" | "gemini" | "iconify";
  credit?: string;
  link?: string; // photographer / original page
  sourceLink?: string; // e.g. unsplash.com (Unsplash requires linking both)
};

const local = (file: string) => `/api/image/${file}`;

// Hosted (Vercel): pictures go to Redis, since the server's disk isn't kept. Served by /api/image/<file>.
export const imageKey = (file: string) => `fabula:img:${file}`;

async function save(id: string, ext: string, bytes: Buffer) {
  const file = `${id}.${ext}`;
  if (cloud) {
    await redis(["SET", imageKey(file), bytes.toString("base64")]);
    return file;
  }
  await fs.mkdir(IMAGE_DIR, { recursive: true });
  await fs.writeFile(path.join(IMAGE_DIR, file), bytes);
  return file;
}

async function download(id: string, url: string) {
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`download ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (!type.startsWith("image/")) throw new Error(`not an image (${type})`);
  return save(id, type.includes("png") ? "png" : "jpg", Buffer.from(await res.arrayBuffer()));
}

// ---------- Search words ----------

const STOP = new Set(
  "a an the and or but of to in on at by for with from into onto over under is are was were be been being it its this that these those he she they them his her their our we you your i me my as then than so very just also not no yes there here who whom which what when where why how all any some more most other such only own same too can will would should could may might must do does did doing have has had having up down out off again further once scene story moment picture image photo shows showing about after before while during".split(
    " "
  )
);

// Turns "Romeo sneaks into the Capulet ball and locks eyes with Juliet" into
// ["romeo sneaks capulet", "romeo sneaks", "romeo"] — shorter searches find more.
export function searchQueries(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
  const uniq = [...new Set(words)];
  return [...new Set([uniq.slice(0, 3), uniq.slice(0, 2), uniq.slice(0, 1)].map((w) => w.join(" ")).filter(Boolean))];
}

// ---------- Sources ----------

// Unsplash: hotlink the photo, ping its download endpoint, credit photographer + Unsplash.
// Demo keys get 50 requests/hour; when they run out we skip Unsplash until the hour resets.
const UTM = "utm_source=fabula&utm_medium=referral";
let unsplashBlockedUntil = 0;

async function unsplash(_id: string, q: string, used: Set<string>): Promise<ImageResult | null> {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key || Date.now() < unsplashBlockedUntil) return null;
  const headers = { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" };
  const res = await fetch(
    `https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&per_page=10&content_filter=high&orientation=landscape`,
    { headers, signal: AbortSignal.timeout(15_000) }
  );
  if (res.headers.get("x-ratelimit-remaining") === "0" || res.status === 403 || res.status === 429) {
    unsplashBlockedUntil = Date.now() + 60 * 60_000;
    console.warn("[fabula] Unsplash hourly limit reached; using free sources for the next hour.");
    if (!res.ok) return null;
  }
  if (!res.ok) return null;
  const json: any = await res.json();
  const hit = (json.results ?? []).find((r: any) => r.urls?.regular && !used.has(r.id));
  if (!hit) return null;
  used.add(hit.id);
  // Required by Unsplash: tell them the photo was used (doesn't block the picture).
  fetch(hit.links.download_location, { headers, signal: AbortSignal.timeout(15_000) }).catch(() => {});
  return {
    url: hit.urls.regular,
    source: "unsplash",
    credit: `Photo by ${hit.user?.name ?? "Unknown"} on Unsplash`,
    link: `${hit.user?.links?.html ?? "https://unsplash.com"}?${UTM}`,
    sourceLink: `https://unsplash.com/?${UTM}`,
  };
}

async function openverse(id: string, q: string, used: Set<string>): Promise<ImageResult | null> {
  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=10&mature=false`;
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return null;
  const json: any = await res.json();
  const hit = (json.results ?? []).find((r: any) => r.thumbnail && !/\.svg$/i.test(r.url ?? "") && !used.has(r.id));
  if (!hit) return null;
  used.add(hit.id);
  const file = await download(id, hit.thumbnail);
  const lic = `${String(hit.license ?? "").toUpperCase()} ${hit.license_version ?? ""}`.trim();
  return { url: local(file), source: "openverse", credit: `${hit.creator || "Unknown"} · ${lic}`, link: hit.foreign_landing_url };
}

async function wikimedia(id: string, q: string, used: Set<string>): Promise<ImageResult | null> {
  const url =
    "https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=10" +
    `&gsrsearch=${encodeURIComponent(`${q} filetype:bitmap`)}&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=800&format=json`;
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return null;
  const json: any = await res.json();
  const pages = Object.values(json?.query?.pages ?? {}).sort((a: any, b: any) => a.index - b.index) as any[];
  const hit = pages.find((p) => p.imageinfo?.[0]?.thumburl && !used.has(p.title));
  if (!hit) return null;
  used.add(hit.title);
  const ii = hit.imageinfo[0];
  const meta = ii.extmetadata ?? {};
  const artist = String(meta.Artist?.value ?? "").replace(/<[^>]+>/g, "").trim() || "Wikimedia Commons";
  const file = await download(id, ii.thumburl);
  return { url: local(file), source: "wikimedia", credit: `${artist} · ${meta.LicenseShortName?.value ?? "Commons"}`, link: ii.descriptionurl };
}

async function gemini(id: string, prompt: string): Promise<ImageResult | null> {
  const key = process.env.GEMINI_API_KEY;
  if (process.env.GEMINI_IMAGES !== "on" || !key) return null;
  const model = process.env.GEMINI_IMAGE_MODEL ?? "gemini-3.1-flash-lite-image";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `${prompt}. Warm storybook illustration, no text.` }] }],
      generationConfig: { responseModalities: ["IMAGE"] },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) return null;
  const part = ((await res.json()) as any)?.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
  if (!part) return null;
  return { url: local(await save(id, "png", Buffer.from(part.inlineData.data, "base64"))), source: "gemini", credit: "AI generated" };
}

// Avoid showing the same photo twice on one board.
const usedPerBoard = new Map<string, Set<string>>();

// `search` = short keywords to look for; `prompt` = longer description (used for Gemini).
// ---------- Iconify: free cartoon / icon / line-drawing art, no key ----------

// Cartoons = colourful emoji-style art; Icons = one-colour indigo; Sketch = black line drawings.
const ICON_SETS: Record<"cartoons" | "icons" | "sketch", { prefixes: string; color?: string }> = {
  cartoons: { prefixes: "fluent-emoji-flat,noto,twemoji,openmoji" },
  icons: { prefixes: "ph,tabler,lucide,mdi,material-symbols", color: "#3b3ae8" },
  sketch: { prefixes: "tabler,lucide,ph,iconoir,mdi,material-symbols", color: "#15171e" },
};

async function iconify(style: "cartoons" | "icons" | "sketch", q: string, used: Set<string>): Promise<ImageResult | null> {
  const set = ICON_SETS[style];
  const res = await fetch(`https://api.iconify.design/search?query=${encodeURIComponent(q)}&prefixes=${set.prefixes}&limit=32`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return null;
  const json: any = await res.json();
  const names: string[] = json.icons ?? [];
  // The icon's name must contain the word ("dog", "dog-face"), never just a lookalike
  // ("sales" must not pick "salesforce"). Prefer an exact name, then the shortest.
  const want = q.trim().replace(/\s+/g, "-");
  const fits = names.filter((n) => {
    const name = n.split(":")[1];
    if (name.startsWith("flag-") && want !== "flag") return false; // "city" must not pick a country flag
    return !used.has(n) && (name === want || name.split("-").includes(want) || name.startsWith(`${want}-`));
  });
  const hit = fits.find((n) => n.split(":")[1] === want) ?? fits.sort((a, b) => a.length - b.length)[0];
  if (!hit) return null;
  used.add(hit);
  const [prefix, name] = hit.split(":");
  const color = set.color ? `?color=${encodeURIComponent(set.color)}` : "";
  const author = json.collections?.[prefix]?.name ?? prefix;
  return { url: `https://api.iconify.design/${prefix}/${name}.svg${color}`, source: "iconify", credit: author };
}

// Words icon sets don't know, mapped to ones they do.
const ICON_WORDS: Record<string, string> = {
  sunlight: "sun", sunshine: "sun", sunny: "sun", photosynthesis: "leaf", chloroplast: "leaf", chloroplasts: "leaf",
  plants: "plant", roots: "plant", carbon: "molecule", dioxide: "molecule", co2: "molecule", h2o: "water", energy: "bolt",
  feud: "sword", fight: "sword", battle: "sword", love: "heart", romance: "heart", wedding: "ring", marriage: "ring",
  death: "skull", tomb: "grave", party: "party", ball: "mask", journey: "map", travel: "plane", idea: "bulb",
  money: "coin", cash: "cash", rent: "home", menu: "menu", snack: "cookie", afternoon: "sun", staff: "users", seating: "chair", outlets: "plug", outlet: "plug", starbucks: "coffee", cafe: "coffee", sales: "chart", revenue: "chart", profit: "chart", customers: "users", customer: "user", team: "users",
  students: "school", class: "school", launch: "rocket", deadline: "clock", phone: "phone", patients: "user", doctor: "stethoscope",
};

// Single words find icons best: "Romeo sneaks into the ball" -> "romeo", "sneaks", "ball"…
function iconQueries(text: string) {
  const qs = searchQueries(text);
  const words = (qs[0] ?? "").split(" ").filter(Boolean);
  const mapped = words.map((w) => ICON_WORDS[w]).filter(Boolean);
  const stems = words.map((w) => w.replace(/(ing|ed|es|s)$/, "")).filter((w) => w.length > 2);
  const skip = new Set(["new", "next", "down", "tight", "idle", "big", "small", "good", "bad", "only", "add", "deal", "opened", "real"]);
  // Short picture words ("dragon city night") lead with the subject; long sentences end with it.
  const nouns = (words.length <= 4 ? words : words.slice().reverse()).filter((w) => !skip.has(w));
  return [...new Set([...mapped, ...nouns, ...stems.filter((w) => !skip.has(w))])].filter(Boolean);
}

export async function findImage(input: {
  id: string;
  boardId: string;
  search: string;
  prompt: string;
  style?: "photos" | "cartoons" | "sketch" | "icons";
  mini?: boolean; // small icon for a sticky / card
}): Promise<ImageResult> {
  const used = usedPerBoard.get(input.boardId) ?? new Set<string>();
  usedPerBoard.set(input.boardId, used);
  const style = input.style ?? "photos";

  if (style !== "photos" || input.mini) {
    const s: "cartoons" | "icons" | "sketch" = input.mini || style === "photos" ? "sketch" : style;
    for (const q of iconQueries(input.search)) {
      try {
        const r = await iconify(s, q, input.mini ? new Set() : used);
        if (r) return r;
      } catch (e) {
        console.warn(`[fabula] iconify "${q}":`, (e as Error).message);
      }
    }
    if (input.mini) throw new Error(`No icon for "${input.search}"`);
    // nothing in the icon sets: fall through to photos
  }

  const g = await gemini(input.id, input.prompt).catch(() => null);
  if (g) return g;

  const queries = searchQueries(input.search);
  for (const source of [unsplash, openverse, wikimedia]) {
    for (const q of queries) {
      try {
        const r = await source(input.id, q, used);
        if (r) return r;
      } catch (e) {
        console.warn(`[fabula] ${source.name} "${q}":`, (e as Error).message);
      }
    }
  }
  throw new Error(`No picture found for "${input.search}"`);
}
