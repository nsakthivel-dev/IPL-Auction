import http from "http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { getRoomManager } from "./src/lib/multiplayer/room-manager";
import { emitCricketGameInviteToUser } from "./src/lib/multiplayer/cricket-game-bridge";
import type { SimulationPace } from "./src/lib/ai/state-machine";

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || (dev ? "localhost" : "0.0.0.0");
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const httpServer = http.createServer((req, res) => {
    handle(req, res);
  });

  const io = new SocketIOServer(httpServer, {
    path: "/socket.io",
    cors: {
      origin: process.env.CORS_ORIGIN || "*",
      methods: ["GET", "POST"],
    },
  });
  (globalThis as any).__iplAuctionSocketIo = io;

  const manager = getRoomManager();

  manager.onBroadcast((roomId, snapshot) => {
    io.to(roomId).emit("room:state", snapshot);
  });

  io.on("connection", (socket) => {
    let boundRoomId: string | null = null;
    let boundUserId: string | null = null;

    const requireAuth = () => {
      if (!boundRoomId || !boundUserId) {
        return null;
      }
      return { roomId: boundRoomId, userId: boundUserId };
    };

    socket.on(
      "room:create",
      (payload: { displayName: string; auctionType?: "normal" | "mega" }, ack?: (res: unknown) => void) => {
        const res = manager.createRoom(
          payload?.displayName || "",
          payload?.auctionType === "mega" ? "mega" : "normal"
        );
        if (res.ok) {
          boundRoomId = res.credentials.roomId;
          boundUserId = res.credentials.userId;
          socket.join(res.credentials.roomId);
          socket.join(`user:${res.credentials.roomId}:${res.credentials.userId}`);
        }
        ack?.(res);
      }
    );

    socket.on(
      "room:validate",
      (
        payload: {
          roomCode: string;
          userId?: string;
          sessionToken?: string;
        },
        ack?: (res: unknown) => void
      ) => {
        ack?.(
          manager.validateInvite(payload?.roomCode || "", {
            userId: payload?.userId,
            sessionToken: payload?.sessionToken,
          })
        );
      }
    );

    socket.on(
      "room:join",
      (
        payload: {
          roomCode: string;
          displayName?: string;
          userId?: string;
          sessionToken?: string;
        },
        ack?: (res: unknown) => void
      ) => {
        const res = manager.joinRoom(
          payload?.roomCode || "",
          payload?.displayName || "",
          {
            userId: payload?.userId,
            sessionToken: payload?.sessionToken,
          }
        );
        if (res.ok) {
          boundRoomId = res.credentials.roomId;
          boundUserId = res.credentials.userId;
          socket.join(res.credentials.roomId);
          socket.join(`user:${res.credentials.roomId}:${res.credentials.userId}`);
        }
        ack?.(res);
      }
    );

    socket.on(
      "room:reconnect",
      (
        payload: { roomId: string; userId: string; sessionToken: string },
        ack?: (res: unknown) => void
      ) => {
        const participant = manager.authenticateSession(
          payload?.roomId || "",
          payload?.userId || "",
          payload?.sessionToken || ""
        );
        if (!participant) {
          ack?.({ ok: false, error: "Invalid or expired room session." });
          return;
        }
        boundRoomId = payload.roomId;
        boundUserId = payload.userId;
        socket.join(payload.roomId);
        socket.join(`user:${payload.roomId}:${payload.userId}`);
        manager.markConnected(payload.roomId, payload.userId, true);
        const snapshot = manager.getRoomByCodeOrId(payload.roomId);
        ack?.({ ok: true, snapshot });
        if (snapshot?.status === "COMPLETED") {
          emitCricketGameInviteToUser(payload.roomId, payload.userId);
        }
      }
    );

    socket.on("room:leave", (ack?: (res: unknown) => void) => {
      const auth = requireAuth();
      if (!auth) {
        ack?.({ ok: false, error: "Not in a room." });
        return;
      }
      const res = manager.leaveRoom(auth.roomId, auth.userId);
      socket.leave(auth.roomId);
      boundRoomId = null;
      boundUserId = null;
      ack?.(res);
    });

    socket.on(
      "room:select_franchise",
      (payload: { franchiseId: string | null }, ack?: (res: unknown) => void) => {
        const auth = requireAuth();
        if (!auth) {
          ack?.({ ok: false, error: "Unauthorized." });
          return;
        }
        ack?.(manager.selectFranchise(auth.roomId, auth.userId, payload?.franchiseId ?? null));
      }
    );

    socket.on(
      "room:set_ready",
      (payload: { ready: boolean }, ack?: (res: unknown) => void) => {
        const auth = requireAuth();
        if (!auth) {
          ack?.({ ok: false, error: "Unauthorized." });
          return;
        }
        ack?.(manager.setReady(auth.roomId, auth.userId, Boolean(payload?.ready)));
      }
    );

    socket.on(
      "room:add_bot",
      (payload: { franchiseId: string }, ack?: (res: unknown) => void) => {
        const auth = requireAuth();
        if (!auth) {
          ack?.({ ok: false, error: "Unauthorized." });
          return;
        }
        ack?.(manager.addBot(auth.roomId, auth.userId, payload?.franchiseId || ""));
      }
    );

    socket.on(
      "room:remove_bot",
      (payload: { franchiseId: string }, ack?: (res: unknown) => void) => {
        const auth = requireAuth();
        if (!auth) {
          ack?.({ ok: false, error: "Unauthorized." });
          return;
        }
        ack?.(manager.removeBot(auth.roomId, auth.userId, payload?.franchiseId || ""));
      }
    );

    socket.on("room:autofill_bots", (ack?: (res: unknown) => void) => {
      const auth = requireAuth();
      if (!auth) {
        ack?.({ ok: false, error: "Unauthorized." });
        return;
      }
      ack?.(manager.autoFillBots(auth.roomId, auth.userId));
    });

    socket.on(
      "room:kick",
      (payload: { targetUserId: string }, ack?: (res: unknown) => void) => {
        const auth = requireAuth();
        if (!auth) {
          ack?.({ ok: false, error: "Unauthorized." });
          return;
        }
        ack?.(manager.kickParticipant(auth.roomId, auth.userId, payload?.targetUserId || ""));
      }
    );

    socket.on("room:enter_floor", (ack?: (res: unknown) => void) => {
      const auth = requireAuth();
      if (!auth) {
        ack?.({ ok: false, error: "Unauthorized." });
        return;
      }
      ack?.(manager.enterAuctionFloor(auth.roomId, auth.userId));
    });

    socket.on("room:start", (ack?: (res: unknown) => void) => {
      const auth = requireAuth();
      if (!auth) {
        ack?.({ ok: false, error: "Unauthorized." });
        return;
      }
      ack?.(manager.startAuction(auth.roomId, auth.userId));
    });

    socket.on("room:pause", (ack?: (res: unknown) => void) => {
      const auth = requireAuth();
      if (!auth) {
        ack?.({ ok: false, error: "Unauthorized." });
        return;
      }
      ack?.(manager.pauseAuction(auth.roomId, auth.userId));
    });

    socket.on("room:resume", (ack?: (res: unknown) => void) => {
      const auth = requireAuth();
      if (!auth) {
        ack?.({ ok: false, error: "Unauthorized." });
        return;
      }
      ack?.(manager.resumeAuction(auth.roomId, auth.userId));
    });

    socket.on("room:end_auction", (ack?: (res: unknown) => void) => {
      const auth = requireAuth();
      if (!auth) {
        ack?.({ ok: false, error: "Unauthorized." });
        return;
      }
      ack?.(manager.endAuction(auth.roomId, auth.userId));
    });

    socket.on("room:end_poll_request", (ack?: (res: unknown) => void) => {
      const auth = requireAuth();
      if (!auth) {
        ack?.({ ok: false, error: "Unauthorized." });
        return;
      }
      ack?.(manager.requestEndAuction(auth.roomId, auth.userId));
    });

    socket.on(
      "room:end_poll_vote",
      (payload: { pollId: string; vote: "END" | "CONTINUE" }, ack?: (res: unknown) => void) => {
        const auth = requireAuth();
        if (!auth) {
          ack?.({ ok: false, error: "Unauthorized." });
          return;
        }
        ack?.(
          manager.castEndVote(auth.roomId, auth.userId, payload?.pollId || "", payload?.vote)
        );
      }
    );

    socket.on("room:skip_poll_request", (ack?: (res: unknown) => void) => {
      const auth = requireAuth();
      if (!auth) {
        ack?.({ ok: false, error: "Unauthorized." });
        return;
      }
      ack?.(manager.requestSkipSet(auth.roomId, auth.userId));
    });

    socket.on("room:skip_set", (ack?: (res: unknown) => void) => {
      const auth = requireAuth();
      if (!auth) {
        ack?.({ ok: false, error: "Unauthorized." });
        return;
      }
      ack?.(manager.requestSkipSet(auth.roomId, auth.userId));
    });

    socket.on(
      "room:skip_poll_vote",
      (payload: { pollId: string; vote: "SKIP" | "CONTINUE" }, ack?: (res: unknown) => void) => {
        const auth = requireAuth();
        if (!auth) {
          ack?.({ ok: false, error: "Unauthorized." });
          return;
        }
        ack?.(
          manager.castSkipVote(auth.roomId, auth.userId, payload?.pollId || "", payload?.vote)
        );
      }
    );

    socket.on(
      "room:bid",
      (payload: { requestId?: string }, ack?: (res: unknown) => void) => {
        const auth = requireAuth();
        if (!auth) {
          ack?.({ ok: false, error: "Unauthorized." });
          return;
        }
        ack?.(manager.placeBid(auth.roomId, auth.userId, payload?.requestId));
      }
    );

    socket.on("room:withdraw", (ack?: (res: unknown) => void) => {
      const auth = requireAuth();
      if (!auth) {
        ack?.({ ok: false, error: "Unauthorized." });
        return;
      }
      ack?.(manager.withdrawFromLot(auth.roomId, auth.userId));
    });

    socket.on("room:skip_player", (ack?: (res: unknown) => void) => {
      const auth = requireAuth();
      if (!auth) {
        ack?.({ ok: false, error: "Unauthorized." });
        return;
      }
      ack?.(manager.skipCurrentPlayer(auth.roomId, auth.userId));
    });

    socket.on(
      "room:chat",
      (
        payload: {
          message: string;
          mentions?: Array<{ playerId: string; playerName: string; role?: string; photoPath?: string }>;
        },
        ack?: (res: unknown) => void
      ) => {
        const auth = requireAuth();
        if (!auth) {
          ack?.({ ok: false, error: "Unauthorized." });
          return;
        }
        ack?.(
          manager.sendChat(auth.roomId, auth.userId, payload?.message || "", payload?.mentions)
        );
      }
    );

    socket.on("disconnect", () => {
      if (boundRoomId && boundUserId) {
        manager.markConnected(boundRoomId, boundUserId, false);
      }
    });
  });

  httpServer.listen(port, () => {
    console.log(`> TATA IPL 2027 Auction Server ready on http://${hostname}:${port}`);
  });
});
