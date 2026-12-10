import { NextResponse } from "next/server";
import { loadMegaAuctionDataset } from "@/lib/mega-auction-loader";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const dataset = loadMegaAuctionDataset();
    return NextResponse.json(dataset);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load Mega Auction dataset";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
