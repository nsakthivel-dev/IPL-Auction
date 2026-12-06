import React, { Suspense } from "react";
import { MultiplayerAutoJoin } from "@/components/multiplayer/MultiplayerAutoJoin";

export const dynamic = "force-dynamic";

export default async function MultiplayerJoinPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const params = await searchParams;
  const code = (params.code || "").trim().toUpperCase();
  return (
    <Suspense fallback={null}>
      <MultiplayerAutoJoin initialCode={code} />
    </Suspense>
  );
}
