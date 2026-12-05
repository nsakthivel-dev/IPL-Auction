import React from "react";
import { loadIplDataset } from "@/lib/data-loader";
import { MultiplayerRoomClient } from "@/components/multiplayer/MultiplayerRoomClient";

export const dynamic = "force-dynamic";

export default async function MultiplayerRoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const dataset = loadIplDataset();
  return (
    <MultiplayerRoomClient
      roomId={roomId}
      playerStatistics={dataset.playerStatistics}
      finalAuctionList={dataset.finalAuctionList}
      retainedPlayers={dataset.retainedPlayers}
      releasedPlayers={dataset.releasedPlayers}
      tradedPlayers={dataset.tradedPlayers}
    />
  );
}
