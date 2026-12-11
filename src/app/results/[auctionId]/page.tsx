import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trophy } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import { getPublicAuctionResults } from "@/lib/multiplayer/results-store";
import { FranchiseSquadCard } from "@/components/results/FranchiseSquadCard";
import { ResultsSimulatorLaunchButton } from "@/components/results/ResultsSimulatorLaunchButton";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ auctionId: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { auctionId } = await params;
  const results = getPublicAuctionResults(auctionId);
  if (!results) {
    return { title: "Auction Results Not Found • IPL 2027 Auction Simulator" };
  }
  return {
    title: `Final Auction Results (${results.roomCode}) • TATA IPL 2027`,
    description: `${results.summary.totalPlayersSold} players sold across 10 IPL franchises with ${formatCr(results.summary.totalSpendCr)} total spend.`,
    openGraph: {
      title: `Final Auction Results — TATA IPL 2027`,
      description: `All 10 IPL 2027 franchise squads • ${results.summary.totalPlayersSold} players sold.`,
      images: ["/assets/logo.png"],
    },
  };
}

export default async function PublicAuctionResultsPage({ params }: PageProps) {
  const { auctionId } = await params;
  const results = getPublicAuctionResults(auctionId);
  if (!results) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-[#060a14] text-slate-100">
      <header className="border-b border-white/[0.08] bg-[#070c18]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <img
              src="/assets/logo.png"
              alt="TATA IPL 2027"
              className="h-10 w-10 object-contain"
            />
            <div>
              <div className="text-sm font-extrabold tracking-tight text-white">
                IPL 2027 AUCTION SIMULATOR
              </div>
              <div className="text-[11px] text-slate-400">
                Public Final Results • Auction {results.roomCode}
              </div>
            </div>
          </Link>

          <div className="flex flex-wrap items-center gap-3">
            <ResultsSimulatorLaunchButton auctionId={results.auctionId} />
            <Link
              href="/mode"
              className="inline-flex items-center gap-1.5 border border-white/15 bg-[#090f1d] px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-200 hover:border-amber-400/50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Auction Simulator
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
        <div className="border border-amber-400/30 bg-[#090f1d] p-6">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.2em] text-amber-400">
            <Trophy className="h-4 w-4" />
            <span>TATA IPL 2027 • Official Final Squads</span>
          </div>
          <h1 className="mt-1.5 text-2xl font-black tracking-tight text-white sm:text-3xl">
            FINAL AUCTION RESULTS — {results.roomCode}
          </h1>
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-300">
            <span>
              Players Sold: <strong className="text-emerald-400">{results.summary.totalPlayersSold}</strong>
            </span>
            <span>
              Unsold: <strong className="text-rose-400">{results.summary.totalUnsold}</strong>
            </span>
            {results.summary.totalSkipped > 0 && (
              <span>
                Skipped: <strong className="text-amber-300">{results.summary.totalSkipped}</strong>
              </span>
            )}
            <span>
              Total Auction Spend:{" "}
              <strong className="text-amber-400">{formatCr(results.summary.totalSpendCr)}</strong>
            </span>
          </div>
        </div>

        <div className="grid gap-5 xl:grid-cols-2">
          {Object.values(results.franchises).map((fr) => (
            <FranchiseSquadCard
              key={fr.franchise.shortName}
              result={fr}
              auctionId={results.auctionId}
            />
          ))}
        </div>
      </main>
    </div>
  );
}
