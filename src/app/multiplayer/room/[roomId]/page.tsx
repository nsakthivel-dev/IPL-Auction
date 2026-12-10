import React from "react";
import { loadIplDataset } from "@/lib/data-loader";
import { loadMegaAuctionDataset } from "@/lib/mega-auction-loader";
import { getRoomManager } from "@/lib/multiplayer/room-manager";
import { MultiplayerRoomClient } from "@/components/multiplayer/MultiplayerRoomClient";

export const dynamic = "force-dynamic";

export default async function MultiplayerRoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const auctionType = getRoomManager().getRoomAuctionType(roomId);
  const baseDataset = loadIplDataset();

  if (auctionType === "mega") {
    const megaDataset = loadMegaAuctionDataset();
    return (
      <MultiplayerRoomClient
        roomId={roomId}
        initialAuctionType="mega"
        playerStatistics={baseDataset.playerStatistics}
        finalAuctionList={megaDataset.finalAuctionList}
        retainedPlayers={megaDataset.retainedPlayers}
        releasedPlayers={[]}
        tradedPlayers={[]}
      />
    );
  }

  return (
    <MultiplayerRoomClient
      roomId={roomId}
      initialAuctionType="normal"
      playerStatistics={baseDataset.playerStatistics}
      finalAuctionList={baseDataset.finalAuctionList}
      retainedPlayers={baseDataset.retainedPlayers}
      releasedPlayers={baseDataset.releasedPlayers}
      tradedPlayers={baseDataset.tradedPlayers}
    />
  );
}
