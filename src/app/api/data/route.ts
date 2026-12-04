import { NextResponse } from "next/server";
import { loadIplDataset } from "@/lib/data-loader";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const dataset = loadIplDataset();
    return NextResponse.json(dataset);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load IPL 2027 dataset";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
