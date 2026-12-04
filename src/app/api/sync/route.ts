import { exec } from "child_process";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import { NextResponse } from "next/server";
import { loadIplDataset } from "@/lib/data-loader";

const execAsync = promisify(exec);
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const dataset = loadIplDataset();
    const snapDir = path.join(process.cwd(), "data", "snapshots");
    const snapshots = fs.existsSync(snapDir)
      ? fs.readdirSync(snapDir).sort().reverse()
      : [];
    return NextResponse.json({
      syncState: dataset.syncState,
      snapshots,
      manifestCount: dataset.assetManifest.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to read sync status";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST() {
  try {
    const scriptPath = path.join(process.cwd(), "scripts", "sync_ipl_data.py");
    const { stdout, stderr } = await execAsync(`python "${scriptPath}"`, {
      cwd: process.cwd(),
      timeout: 180000,
    });
    const dataset = loadIplDataset();
    return NextResponse.json({
      ok: true,
      syncState: dataset.syncState,
      log: stdout,
      warnings: stderr || null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Synchronization failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
