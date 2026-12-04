import { loadIplDataset } from "@/lib/data-loader";
import { WelcomeScreen } from "@/components/screens/WelcomeScreen";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const dataset = loadIplDataset();
  return (
    <WelcomeScreen
      venue={dataset.auctionRegister.venue}
      auctionDate={dataset.auctionRegister.auctionDate}
    />
  );
}
