import { loadIplDataset } from "@/lib/data-loader";
import { AuctionApp } from "@/components/AuctionApp";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<{ team?: string; session?: string; mode?: string }>;
}

export default async function AuctionPage({ searchParams }: Props) {
  const { team, session, mode } = await searchParams;
  const dataset = loadIplDataset();
  return (
    <AuctionApp
      initialData={dataset}
      initialTeamId={team || null}
      initialSessionId={session || null}
      initialMode={mode || null}
    />
  );
}
