import { redirect } from "next/navigation";
import { loadIplDataset } from "@/lib/data-loader";
import { FranchiseConfirmationScreen } from "@/components/screens/FranchiseConfirmationScreen";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<{ team?: string }>;
}

export default async function ConfirmFranchisePage({ searchParams }: Props) {
  const { team } = await searchParams;
  const dataset = loadIplDataset();
  const franchise = team
    ? dataset.franchises.find((f) => f.shortName === team)
    : undefined;

  if (!franchise) {
    redirect("/select-franchise");
  }

  return <FranchiseConfirmationScreen franchise={franchise} />;
}
