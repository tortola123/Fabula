import { brainInfo } from "../../../lib/brain";
import { cloud } from "../../../lib/cloud";
import { getState, setBrainStatus, stateVersion, subscribe, sync } from "../../../lib/store";

setBrainStatus(brainInfo());

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

// Server-Sent Events: pushes the full board state on every change.
// Hosted (Vercel), changes may happen on other servers, so this also checks Redis every second,
// and ends after ~50 s; the browser's EventSource reconnects on its own.
export async function GET(req: Request) {
  await sync();
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let sent = stateVersion();
      const send = (data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch {
          cleanup();
        }
      };
      send(getState());
      const unsub = subscribe((s) => {
        sent = stateVersion();
        send(s);
      });
      const ping = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          cleanup();
        }
      }, 15000);
      const poll = cloud
        ? setInterval(async () => {
            await sync();
            if (!closed && stateVersion() !== sent) {
              sent = stateVersion();
              send(getState());
            }
          }, 1000)
        : null;
      const end = cloud ? setTimeout(() => finish(), 50_000) : null;
      const finish = () => {
        cleanup();
        try {
          controller.close();
        } catch {}
      };
      cleanup = () => {
        closed = true;
        clearInterval(ping);
        if (poll) clearInterval(poll);
        if (end) clearTimeout(end);
        unsub();
      };
      req.signal.addEventListener("abort", finish);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
