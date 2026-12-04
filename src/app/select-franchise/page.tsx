import { loadIplDataset } from "@/lib/data-loader";
import { FranchiseSelectionScreen } from "@/components/screens/FranchiseSelectionScreen";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<{ team?: string }>;
}

export default async function SelectFranchisePage({ searchParams }: Props) {
  const { team } = await searchParams;
  const dataset = loadIplDataset();
  return (
    <FranchiseSelectionScreen
      franchises={dataset.franchises}
      initialTeamId={team || null}
    />
  );
}
