import { NextResponse, after } from "next/server";
import { handleRpc, rpcError } from "../../../lib/mcp";
import { flush, settle, sync } from "../../../lib/store";

// MCP over HTTP for VoiceOS: in VoiceOS → Apps → Custom → Create, paste http://localhost:3000/api/mcp
// (or https://<your-site>.vercel.app/api/mcp for the hosted version)
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60; // pictures keep loading after the answer is sent

// One message at a time: "start a board" must finish before "add a scene" runs.
let queue: Promise<unknown> = Promise.resolve();
const serial = <T,>(fn: () => T) => {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
};

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(rpcError(null, -32700, "Parse error"), { status: 400 });
  }
  const msgs = Array.isArray(body) ? body : [body];
  const out = (
    await serial(async () => {
      await sync();
      const res = msgs.map(handleRpc);
      await flush(); // saves only if a tool changed something
      return res;
    })
  ).filter(Boolean);
  after(settle);
  // Only notifications (e.g. notifications/initialized): accepted, nothing to answer.
  if (out.length === 0) return new NextResponse(null, { status: 202 });
  return NextResponse.json(Array.isArray(body) ? out : out[0], {
    headers: { "Mcp-Session-Id": req.headers.get("mcp-session-id") ?? "fabula" },
  });
}

// No server-to-client stream: every answer comes back on the POST.
export async function GET() {
  return new NextResponse("Fabula MCP endpoint. Add this URL as a custom app in VoiceOS.", { status: 405, headers: { Allow: "POST" } });
}

export async function DELETE() {
  return new NextResponse(null, { status: 200 });
}
