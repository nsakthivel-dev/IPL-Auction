import { loadIplDataset } from "@/lib/data-loader";
import { loadMegaAuctionDataset } from "@/lib/mega-auction-loader";
import { AuctionApp } from "@/components/AuctionApp";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<{ team?: string; session?: string; mode?: string; auctionType?: string }>;
}

export default async function AuctionPage({ searchParams }: Props) {
  const { team, session, mode, auctionType } = await searchParams;
  const baseDataset = loadIplDataset();
  const isMega = auctionType === "mega";
  const initialData = isMega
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
      initialTeamId={team || null}
      initialSessionId={session || null}
      initialMode={mode || null}
      auctionType={isMega ? "mega" : "normal"}
    />
  );
}
