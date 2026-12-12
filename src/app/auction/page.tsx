import { loadIplDataset } from "@/lib/data-loader";
import { loadMegaAuctionDataset } from "@/lib/mega-auction-loader";
import { getSoloSessionDb } from "@/lib/solo-session-db";
import { AuctionApp } from "@/components/AuctionApp";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<{ team?: string; session?: string; mode?: string; auctionType?: string }>;
}

export default async function AuctionPage({ searchParams }: Props) {
  const { team, session, mode, auctionType } = await searchParams;
  const baseDataset = loadIplDataset();

  const persisted =
    session && mode !== "new" ? getSoloSessionDb().getSession(session) : null;

  // Authoritative mode: persisted DB record always wins over URL fallback
  const resolvedMode: "normal" | "mega" = persisted
    ? persisted.auctionMode
    : auctionType === "mega"
      ? "mega"
      : "normal";

  const initialData =
    resolvedMode === "mega"
      ? (() => {
          const mega = loadMegaAuctionDataset();
          return {
            ...baseDataset,
            franchises: mega.franchises,
            retainedPlayers: mega.retainedPlayers,
            finalAuctionList: mega.finalAuctionList,
          };
        })()
      : baseDataset;

  return (
    <AuctionApp
      initialData={initialData}
      initialTeamId={persisted?.teamId || team || null}
      initialSessionId={session || null}
      initialMode={mode || null}
      auctionType={resolvedMode}
      initialPersistedSession={persisted?.state ?? null}
    />
  );
}
