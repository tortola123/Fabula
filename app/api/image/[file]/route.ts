import { promises as fs } from "fs";
import path from "path";
import { cloud, redis } from "../../../../lib/cloud";
import { IMAGE_DIR, imageKey } from "../../../../lib/images";

export const runtime = "nodejs";

// GET /api/image/<id>.png|jpg -> a picture Fabula saved (data/images/ locally, Redis when hosted)
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!/^[a-z0-9]+\.(png|jpg)$/.test(file)) return new Response("Not found", { status: 404 });
  try {
    const bytes = cloud
      ? Buffer.from((await redis<string>(["GET", imageKey(file)])) ?? "", "base64")
      : await fs.readFile(path.join(IMAGE_DIR, file));
    if (!bytes.length) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": file.endsWith(".png") ? "image/png" : "image/jpeg",
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
