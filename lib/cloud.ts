// Cloud storage for the hosted (Vercel) version: one Upstash Redis database keeps the boards and
// the pictures, because Vercel forgets memory and files between requests.
// Locally (no Redis settings) Fabula keeps using memory + data/ files exactly as before.
//
// Vercel → Storage → Upstash for Redis adds these for you:
//   KV_REST_API_URL + KV_REST_API_TOKEN   (or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)

const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";

export const cloud = Boolean(URL_ && TOKEN);

// One Redis command over Upstash's REST API, e.g. redis(["GET", "key"]).
export async function redis<T = unknown>(command: (string | number)[]): Promise<T | null> {
  const res = await fetch(URL_, {
    method: "POST",
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json().catch(() => ({}))) as { result?: T; error?: string };
  if (!res.ok || json.error) throw new Error(`Redis ${command[0]} failed: ${json.error ?? res.status}`);
  return json.result ?? null;
}
