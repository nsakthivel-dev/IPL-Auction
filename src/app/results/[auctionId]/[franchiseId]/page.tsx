import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, LayoutGrid } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import { getPublicAuctionResults } from "@/lib/multiplayer/results-store";
import { FranchiseSquadCard } from "@/components/results/FranchiseSquadCard";
import { ResultsSimulatorLaunchButton } from "@/components/results/ResultsSimulatorLaunchButton";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ auctionId: string; franchiseId: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { auctionId, franchiseId } = await params;
  const results = getPublicAuctionResults(auctionId);
  const team = results?.franchises[franchiseId.toUpperCase()];
  if (!results || !team) {
    return { title: "Squad Results Not Found • IPL 2027 Auction Simulator" };
  }
  const logo = team.franchise.logoPath || "/assets/logo.png";
  const title = `OUR IPL 2027 SQUAD — ${team.franchise.name}`;
  const description = `${team.squadSize}/25 players (${team.overseasCount}/8 overseas) • Spent ${formatCr(team.purseSpentCr)} • Remaining ${formatCr(team.purseRemainingCr)}.`;
  return {
    title: `${title} • IPL 2027 Auction Simulator`,
    description,
    openGraph: {
      title,
      description,
      images: [logo],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [logo],
    },
  };
}

export default async function PublicFranchiseSquadPage({ params }: PageProps) {
  const { auctionId, franchiseId } = await params;
  const results = getPublicAuctionResults(auctionId);
  const teamKey = franchiseId.toUpperCase();
  const team = results?.franchises[teamKey];
  if (!results || !team) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-[#060a14] text-slate-100">
      <header className="border-b border-white/[0.08] bg-[#070c18]">
        <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <Link href={`/results/${results.auctionId}`} className="flex items-center gap-3">
            <img
              src="/assets/logo.png"
              alt="TATA IPL 2027"
              className="h-9 w-9 object-contain"
            />
            <div>
              <div className="text-sm font-extrabold tracking-tight text-white">
                IPL 2027 AUCTION SIMULATOR
              </div>
              <div className="text-[11px] text-slate-400">
                {team.franchise.name} • Final Auction Squad
              </div>
            </div>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <ResultsSimulatorLaunchButton
              auctionId={results.auctionId}
              humanFranchiseCode={teamKey}
            />
            <Link
              href={`/results/${results.auctionId}`}
              className="inline-flex items-center gap-1.5 border border-amber-400/50 bg-amber-400/15 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-amber-300 hover:bg-amber-400/25"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              All 10 Franchises
            </Link>
            <Link
              href="/mode"
              className="inline-flex items-center gap-1.5 border border-white/15 bg-[#090f1d] px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-200 hover:border-white/30"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              New Auction
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1100px] space-y-5 px-4 py-6 sm:px-6">
        <FranchiseSquadCard
          result={team}
          auctionId={results.auctionId}
          isHighlighted
          showPublicLink={false}
          expandedList
        />
      </main>
    </div>
  );
}
