import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import QRCode from 'qrcode';
import { Server } from 'socket.io';
import type {
  GameSettings,
  GameVariant,
  PlayMode,
  PresetStyle,
  WerewordsTokenType,
} from '@masoi/shared';
import { RoomManager } from './game/RoomManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..', '..');
const CARDS_DIR = path.join(ROOT_DIR, 'NhanVat');
const CLIENT_DIST_DIR = path.join(ROOT_DIR, 'client', 'dist');

const PORT = Number(process.env.PORT) || 3001;

const app = express();
app.use(cors());
app.use(express.json());

// Serve character card PNGs directly from NhanVat/
app.use('/cards', express.static(CARDS_DIR));

function getLanAddresses(): string[] {
  const interfaces = os.networkInterfaces();
  const addresses: string[] = [];
  for (const list of Object.values(interfaces)) {
    if (!list) continue;
    for (const iface of list) {
      if (iface.family === 'IPv4' && !iface.internal) {
        addresses.push(iface.address);
      }
    }
  }
  return addresses;
}

const roomManager = new RoomManager();

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    activeRooms: roomManager.getActiveRoomCount(),
  });
});

app.get('/api/network-info', (_req, res) => {
  const ips = getLanAddresses();
  const clientPort = fs.existsSync(CLIENT_DIST_DIR) ? PORT : 5173;
  res.json({
    ips,
    serverPort: PORT,
    clientPort,
    urls: ips.map((ip) => `http://${ip}:${clientPort}`),
  });
});

app.get('/api/qr', async (req, res) => {
  const targetUrl = typeof req.query.url === 'string' ? req.query.url : '';
  if (!targetUrl) {
    res.status(400).json({ error: 'Missing url parameter' });
    return;
  }
  try {
    const dataUrl = await QRCode.toDataURL(targetUrl, {
      margin: 1,
      width: 240,
      color: { dark: '#0f172a', light: '#ffffff' },
    });
    res.json({ dataUrl });
  } catch {
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});

// Serve built React app if available (production single-server mode)
if (fs.existsSync(CLIENT_DIST_DIR)) {
  app.use(express.static(CLIENT_DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/cards') || req.path.startsWith('/socket.io')) {
      next();
      return;
    }
    res.sendFile(path.join(CLIENT_DIST_DIR, 'index.html'));
  });
}

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

roomManager.attachIo(io);

io.on('connection', (socket) => {
  socket.on(
    'room:create',
    (
      payload: { playerName: string },
      ack?: (res: { ok: boolean; roomCode?: string; playerId?: string; sessionToken?: string; error?: string }) => void,
    ) => {
      const engine = roomManager.createRoom();
      const result = engine.joinPlayer(payload?.playerName ?? '', socket.id);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      roomManager.registerSocket(socket, engine.roomCode, result.playerId);
      roomManager.broadcastRoomState(engine.roomCode);
      ack?.({
        ok: true,
        roomCode: engine.roomCode,
        playerId: result.playerId,
        sessionToken: result.sessionToken,
      });
    },
  );

  socket.on(
    'room:join',
    (
      payload: { roomCode: string; playerName: string; sessionToken?: string },
      ack?: (res: { ok: boolean; roomCode?: string; playerId?: string; sessionToken?: string; error?: string }) => void,
    ) => {
      const engine = roomManager.getRoom(payload?.roomCode ?? '');
      if (!engine) {
        ack?.({ ok: false, error: 'Không tìm thấy mã phòng này.' });
        return;
      }
      const result = engine.joinPlayer(
        payload?.playerName ?? '',
        socket.id,
        payload?.sessionToken,
      );
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      roomManager.registerSocket(socket, engine.roomCode, result.playerId);
      roomManager.broadcastRoomState(engine.roomCode);
      ack?.({
        ok: true,
        roomCode: engine.roomCode,
        playerId: result.playerId,
        sessionToken: result.sessionToken,
      });
    },
  );

  socket.on('lobby:updateSettings', (partial: Partial<GameSettings>, ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.updateSettings(sess.playerId, partial));
  });

  socket.on(
    'lobby:applyPreset',
    (payload: { style: PresetStyle; targetCount?: number }, ack) => {
      const sess = roomManager.getSocketSession(socket.id);
      if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
      ack?.(sess.engine.applyQuickPreset(sess.playerId, payload.style, payload.targetCount));
    },
  );

  socket.on('lobby:setPlayMode', (playMode: PlayMode, ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.setPlayMode(sess.playerId, playMode));
  });

  socket.on('lobby:setGameVariant', (variant: GameVariant, ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.setGameVariant(sess.playerId, variant));
  });

  socket.on('lobby:reorderSeats', (orderedPlayerIds: string[], ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.reorderSeats(sess.playerId, orderedPlayerIds));
  });

  socket.on('lobby:shuffleSeats', (ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.shuffleSeats(sess.playerId));
  });

  socket.on('lobby:kick', (targetId: string, ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.kickPlayer(sess.playerId, targetId));
  });

  socket.on('lobby:addBots', (payload: { count?: number }, ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.addBots(sess.playerId, payload?.count ?? 1));
  });

  socket.on('lobby:removeAllBots', (ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.removeAllBots(sess.playerId));
  });

  socket.on('game:start', (ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.startGame(sess.playerId));
  });

  socket.on('game:confirmRole', () => {
    const sess = roomManager.getSocketSession(socket.id);
    sess?.engine.confirmRoleViewed(sess.playerId);
  });

  socket.on('game:hostAdvance', (ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.hostAdvancePhase(sess.playerId));
  });

  socket.on('game:returnToLobby', (ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.returnToLobby(sess.playerId));
  });

  socket.on(
    'action:cupid',
    (payload: { targetAId: string; targetBId: string }, ack) => {
      const sess = roomManager.getSocketSession(socket.id);
      if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
      ack?.(sess.engine.submitCupidAction(sess.playerId, payload.targetAId, payload.targetBId));
    },
  );

  socket.on('action:bodyguard', (payload: { targetId: string }, ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.submitBodyguardAction(sess.playerId, payload.targetId));
  });

  socket.on(
    'action:wolf',
    (payload: { primaryId: string; secondaryId?: string | null; confirm?: boolean }, ack) => {
      const sess = roomManager.getSocketSession(socket.id);
      if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
      ack?.(
        sess.engine.submitWolfAction(
          sess.playerId,
          payload.primaryId,
          payload.secondaryId,
          payload.confirm ?? true,
        ),
      );
    },
  );

  socket.on(
    'action:witch',
    (payload: { healTargetId: string | null; killTargetId: string | null }, ack) => {
      const sess = roomManager.getSocketSession(socket.id);
      if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
      ack?.(
        sess.engine.submitWitchAction(
          sess.playerId,
          payload.healTargetId,
          payload.killTargetId,
        ),
      );
    },
  );

  socket.on('action:seer', (payload: { targetId: string }, ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.submitSeerAction(sess.playerId, payload.targetId));
  });

  socket.on('action:seerDone', () => {
    const sess = roomManager.getSocketSession(socket.id);
    sess?.engine.finishSeerEarly(sess.playerId);
  });

  socket.on('action:oneNightWolfConfirm', (ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.confirmOneNightWolf(sess.playerId));
  });

  socket.on(
    'action:oneNightWolfPeek',
    (payload: { centerIndex: number }, ack) => {
      const sess = roomManager.getSocketSession(socket.id);
      if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
      ack?.(sess.engine.submitOneNightWolfPeek(sess.playerId, payload.centerIndex));
    },
  );

  socket.on(
    'action:oneNightSeerCenter',
    (payload: { indexA: number; indexB: number }, ack) => {
      const sess = roomManager.getSocketSession(socket.id);
      if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
      ack?.(
        sess.engine.submitOneNightSeerCenter(
          sess.playerId,
          payload.indexA,
          payload.indexB,
        ),
      );
    },
  );

  socket.on('action:skipNerfSeer', (ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.skipNerfSeer(sess.playerId));
  });

  socket.on('action:robber', (payload: { targetId: string }, ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.submitRobberAction(sess.playerId, payload.targetId));
  });

  socket.on(
    'action:troublemaker',
    (payload: { targetAId: string; targetBId: string }, ack) => {
      const sess = roomManager.getSocketSession(socket.id);
      if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
      ack?.(
        sess.engine.submitTroublemakerAction(
          sess.playerId,
          payload.targetAId,
          payload.targetBId,
        ),
      );
    },
  );

  socket.on(
    'action:werewordsToken',
    (payload: { type: WerewordsTokenType; questionNote?: string }, ack) => {
      const sess = roomManager.getSocketSession(socket.id);
      if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
      ack?.(
        sess.engine.submitWerewordsToken(
          sess.playerId,
          payload.type,
          payload.questionNote,
        ),
      );
    },
  );

  socket.on('action:werewordsGuessed', (ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.submitWerewordsGuessed(sess.playerId));
  });

  socket.on(
    'action:werewordsWolfGuess',
    (payload: { targetId: string }, ack) => {
      const sess = roomManager.getSocketSession(socket.id);
      if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
      ack?.(sess.engine.submitWerewordsWolfGuess(sess.playerId, payload.targetId));
    },
  );

  socket.on('action:spellcaster', (payload: { targetId: string }, ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.submitSpellcasterAction(sess.playerId, payload.targetId));
  });

  socket.on('action:drunk', (payload: { cardIndex: number }, ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.submitDrunkPick(sess.playerId, payload.cardIndex));
  });

  socket.on('action:hunter', (payload: { targetId: string | null }, ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.submitHunterShot(sess.playerId, payload.targetId));
  });

  socket.on('action:skipDiscussion', (ack?: (res: unknown) => void) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Chưa vào phòng.' });
      return;
    }
    const res = sess.engine.voteSkipDiscussion(sess.playerId);
    if (typeof ack === 'function') ack(res);
  });

  socket.on('action:dayVote', (payload: { targetId: string | 'SKIP' }, ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.submitDayVote(sess.playerId, payload.targetId));
  });

  socket.on('action:trialVote', (payload: { vote: 'HANG' | 'SAVE' }, ack) => {
    const sess = roomManager.getSocketSession(socket.id);
    if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
    ack?.(sess.engine.submitTrialVote(sess.playerId, payload.vote));
  });

  socket.on(
    'chat:send',
    (payload: { channel: 'PUBLIC' | 'WOLF' | 'GHOST'; content: string }, ack) => {
      const sess = roomManager.getSocketSession(socket.id);
      if (!sess) return ack?.({ ok: false, error: 'Chưa vào phòng.' });
      ack?.(sess.engine.sendChatMessage(sess.playerId, payload.channel, payload.content));
    },
  );

  socket.on('disconnect', () => {
    roomManager.handleDisconnect(socket.id);
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  const ips = getLanAddresses();
  console.log(`\n🐺 Ma Sói Server đang chạy tại port ${PORT}`);
  console.log(`   - Local: http://localhost:${PORT}`);
  for (const ip of ips) {
    console.log(`   - LAN:   http://${ip}:${PORT}`);
  }
});
