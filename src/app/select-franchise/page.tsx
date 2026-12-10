import { loadIplDataset } from "@/lib/data-loader";
import { loadMegaAuctionDataset } from "@/lib/mega-auction-loader";
import { FranchiseSelectionScreen } from "@/components/screens/FranchiseSelectionScreen";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<{ team?: string; auctionType?: string }>;
}

export default async function SelectFranchisePage({ searchParams }: Props) {
  const { team, auctionType } = await searchParams;
  const isMega = auctionType === "mega";
  const franchises = isMega
    ? loadMegaAuctionDataset().franchises
    : loadIplDataset().franchises;
  return (
    <FranchiseSelectionScreen
      franchises={franchises}
      initialTeamId={team || null}
      auctionType={isMega ? "mega" : "normal"}
    />
  );
}
