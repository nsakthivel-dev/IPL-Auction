import { redirect } from "next/navigation";
import { loadIplDataset } from "@/lib/data-loader";
import { loadMegaAuctionDataset } from "@/lib/mega-auction-loader";
import { FranchiseConfirmationScreen } from "@/components/screens/FranchiseConfirmationScreen";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<{ team?: string; auctionType?: string }>;
}

export default async function ConfirmFranchisePage({ searchParams }: Props) {
  const { team, auctionType } = await searchParams;
  const isMega = auctionType === "mega";
  const franchises = isMega
    ? loadMegaAuctionDataset().franchises
    : loadIplDataset().franchises;
  const franchise = team
    ? franchises.find((f) => f.shortName === team)
    : undefined;

  if (!franchise) {
    redirect(isMega ? "/select-franchise?auctionType=mega" : "/select-franchise");
  }

  return <FranchiseConfirmationScreen franchise={franchise} auctionType={isMega ? "mega" : "normal"} />;
}
