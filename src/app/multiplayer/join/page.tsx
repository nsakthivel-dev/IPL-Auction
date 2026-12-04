import React from "react";
import { MultiplayerEntry } from "@/components/multiplayer/MultiplayerEntry";

export const dynamic = "force-dynamic";

export default async function MultiplayerJoinPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const params = await searchParams;
  return <MultiplayerEntry initialCode={params.code || ""} />;
}
