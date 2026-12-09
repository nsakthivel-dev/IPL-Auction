import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { Pool } from "pg";

let pool: Pool | null = null;

function getPool(): Pool | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (!pool) {
    pool = new Pool({
      connectionString: url,
      max: 5,
      ssl: url.includes("localhost") || url.includes("127.0.0.1") ? false : { rejectUnauthorized: false },
    });
  }
  return pool;
}

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".gif": "image/gif",
};

export async function GET(
  _req: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await context.params;
  if (!segments || segments.length === 0 || segments.some((s) => s.includes(".."))) {
    return NextResponse.json({ error: "Invalid asset path" }, { status: 400 });
  }

  const assetPath = `/assets/${segments.join("/")}`;

  // 1. Try PostgreSQL app_assets table when DATABASE_URL is configured
  const pgPool = getPool();
  if (pgPool) {
    try {
      const result = await pgPool.query<{ content_type: string; data: Buffer }>(
        "SELECT content_type, data FROM app_assets WHERE path = $1 LIMIT 1",
        [assetPath]
      );
      if (result.rows[0]) {
        return new NextResponse(new Uint8Array(result.rows[0].data), {
          status: 200,
          headers: {
            "Content-Type": result.rows[0].content_type,
            "Cache-Control": "public, max-age=31536000, immutable",
          },
        });
      }
    } catch {
      // Fall back to local disk
    }
  }

  // 2. Fallback to local public/assets on disk
  const publicRoot = path.resolve(process.cwd(), "public", "assets");
  const diskPath = path.resolve(publicRoot, ...segments);
  if (!diskPath.startsWith(publicRoot) || !fs.existsSync(diskPath)) {
    return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  }

  const ext = path.extname(diskPath).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || "application/octet-stream";
  const fileBuffer = fs.readFileSync(diskPath);

  return new NextResponse(new Uint8Array(fileBuffer), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
