import { networkInterfaces } from "os";
import QRCode from "qrcode";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The laptop's Wi-Fi address, so phones on the same network can open the audience view.
function lanAddress() {
  for (const list of Object.values(networkInterfaces()))
    for (const a of list ?? []) if (a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254")) return a.address;
  return "localhost";
}

// GET /api/share?path=/audience -> { url, qr: "<svg…>" }
export async function GET(req: Request) {
  const u = new URL(req.url);
  const p = u.searchParams.get("path") || "/audience";
  const rest = p.startsWith("/") ? p : `/${p}`;
  // Hosted: the public address works for everyone. Local: the laptop's Wi-Fi address.
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  const url = local ? `http://${lanAddress()}:${u.port || "3000"}${rest}` : `${u.origin}${rest}`;
  const qr = await QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#15171e", light: "#ffffff" } });
  return NextResponse.json({ url, qr });
}
