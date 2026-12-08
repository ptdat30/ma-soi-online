import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  GameSettings,
  GameStateSnapshot,
  GameVariant,
  PlayMode,
  PresetStyle,
  WerewordsTokenType,
} from '../../../shared/src/types';

interface AckResponse {
  ok: boolean;
  error?: string;
}

interface RoomAuthAck extends AckResponse {
  roomCode?: string;
  playerId?: string;
  sessionToken?: string;
}

const SESSION_KEY_PREFIX = 'masoi_session_';

export function useSocket() {
  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [gameState, setGameState] = useState<GameStateSnapshot | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  useEffect(() => {
    const socket = io({
      transports: ['polling', 'websocket'],
      reconnection: true,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      setLastError(null);
      // Auto-rejoin if URL or session exists
      const activeRoom = sessionStorage.getItem('masoi_active_room');
      const activeName = sessionStorage.getItem('masoi_active_name');
      if (activeRoom && activeName) {
        const token = localStorage.getItem(`${SESSION_KEY_PREFIX}${activeRoom}`) ?? undefined;
        socket.emit(
          'room:join',
          { roomCode: activeRoom, playerName: activeName, sessionToken: token },
          (res: RoomAuthAck) => {
            if (res.ok && res.playerId && res.roomCode && res.sessionToken) {
              setPlayerId(res.playerId);
              localStorage.setItem(`${SESSION_KEY_PREFIX}${res.roomCode}`, res.sessionToken);
            } else {
              sessionStorage.removeItem('masoi_active_room');
              sessionStorage.removeItem('masoi_active_name');
              setGameState(null);
              setPlayerId(null);
              setLastError(
                'Phòng trước đó không còn tồn tại (máy chủ vừa cập nhật). Hãy tạo phòng mới!',
              );
            }
          },
        );
      }
    });

    socket.on('connect_error', () => {
      setConnected(false);
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('game:state', (snapshot: GameStateSnapshot) => {
      setGameState(snapshot);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  const clearError = useCallback(() => setLastError(null), []);

  const createRoom = useCallback(
    (playerName: string): Promise<RoomAuthAck> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket || !socket.connected) {
          const msg = 'Chưa kết nối được tới máy chủ. Hãy kiểm tra server đang chạy ở cổng 3001.';
          setLastError(msg);
          resolve({ ok: false, error: msg });
          return;
        }
        socket.timeout(6000).emit('room:create', { playerName }, (err: Error | null, res: RoomAuthAck) => {
          if (err) {
            const msg = 'Máy chủ không phản hồi kịp thời. Vui lòng thử lại.';
            setLastError(msg);
            resolve({ ok: false, error: msg });
            return;
          }
          if (res?.ok && res.roomCode && res.playerId && res.sessionToken) {
            setPlayerId(res.playerId);
            sessionStorage.setItem('masoi_active_room', res.roomCode);
            sessionStorage.setItem('masoi_active_name', playerName);
            localStorage.setItem(`${SESSION_KEY_PREFIX}${res.roomCode}`, res.sessionToken);
            setLastError(null);
          } else {
            setLastError(res?.error ?? 'Không thể tạo phòng.');
          }
          resolve(res ?? { ok: false, error: 'Không thể tạo phòng.' });
        });
      }),
    [],
  );

  const joinRoom = useCallback(
    (roomCode: string, playerName: string): Promise<RoomAuthAck> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket || !socket.connected) {
          const msg = 'Chưa kết nối được tới máy chủ. Hãy kiểm tra server đang chạy ở cổng 3001.';
          setLastError(msg);
          resolve({ ok: false, error: msg });
          return;
        }
        const normalizedCode = roomCode.trim().toUpperCase();
        const existingToken =
          localStorage.getItem(`${SESSION_KEY_PREFIX}${normalizedCode}`) ?? undefined;

        socket.timeout(6000).emit(
          'room:join',
          {
            roomCode: normalizedCode,
            playerName,
            sessionToken: existingToken,
          },
          (err: Error | null, res: RoomAuthAck) => {
            if (err) {
              const msg = 'Máy chủ không phản hồi kịp thời. Vui lòng thử lại.';
              setLastError(msg);
              resolve({ ok: false, error: msg });
              return;
            }
            if (res?.ok && res.roomCode && res.playerId && res.sessionToken) {
              setPlayerId(res.playerId);
              sessionStorage.setItem('masoi_active_room', res.roomCode);
              sessionStorage.setItem('masoi_active_name', playerName);
              localStorage.setItem(`${SESSION_KEY_PREFIX}${res.roomCode}`, res.sessionToken);
              setLastError(null);
            } else {
              setLastError(res?.error ?? 'Không thể vào phòng.');
            }
            resolve(res ?? { ok: false, error: 'Không thể vào phòng.' });
          },
        );
      }),
    [],
  );

  const leaveRoom = useCallback(() => {
    sessionStorage.removeItem('masoi_active_room');
    sessionStorage.removeItem('masoi_active_name');
    setGameState(null);
    setPlayerId(null);
    // Reconnect fresh socket to drop server room binding
    socketRef.current?.disconnect();
    socketRef.current?.connect();
  }, []);

  const emitWithAck = useCallback(
    <T,>(event: string, payload?: T): Promise<AckResponse> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket || !socket.connected) {
          const msg = 'Đang mất kết nối tới máy chủ. Vui lòng thử lại sau giây lát.';
          setLastError(msg);
          resolve({ ok: false, error: msg });
          return;
        }
        const handleAck = (err: Error | null, res?: AckResponse) => {
          if (err) {
            const msg = 'Máy chủ không phản hồi kịp thời. Vui lòng thử lại.';
            setLastError(msg);
            resolve({ ok: false, error: msg });
            return;
          }
          const safeRes = res ?? { ok: false, error: 'Phản hồi không hợp lệ.' };
          if (!safeRes.ok && safeRes.error) {
            if (safeRes.error === 'Chưa vào phòng.') {
              sessionStorage.removeItem('masoi_active_room');
              sessionStorage.removeItem('masoi_active_name');
              setGameState(null);
              setPlayerId(null);
              setLastError('Phiên phòng cũ đã hết hạn do máy chủ khởi động lại. Hãy tạo phòng mới!');
            } else {
              setLastError(safeRes.error);
            }
          } else {
            setLastError(null);
          }
          resolve(safeRes);
        };
        if (payload === undefined) {
          socket.timeout(6000).emit(event, handleAck);
        } else {
          socket.timeout(6000).emit(event, payload, handleAck);
        }
      }),
    [],
  );

  const emitFireAndForget = useCallback((event: string, payload?: unknown) => {
    if (!socketRef.current) return;
    if (payload === undefined) socketRef.current.emit(event);
    else socketRef.current.emit(event, payload);
  }, []);

  return {
    connected,
    gameState,
    playerId,
    lastError,
    clearError,
    createRoom,
    joinRoom,
    leaveRoom,
    updateSettings: (partial: Partial<GameSettings>) =>
      emitWithAck('lobby:updateSettings', partial),
    applyPreset: (style: PresetStyle, targetCount?: number) =>
      emitWithAck('lobby:applyPreset', { style, targetCount }),
    setPlayMode: (playMode: PlayMode) => emitWithAck('lobby:setPlayMode', playMode),
    setGameVariant: (variant: GameVariant) => emitWithAck('lobby:setGameVariant', variant),
    reorderSeats: (orderedPlayerIds: string[]) =>
      emitWithAck('lobby:reorderSeats', orderedPlayerIds),
    shuffleSeats: () => emitWithAck('lobby:shuffleSeats'),
    kickPlayer: (targetId: string) => emitWithAck('lobby:kick', targetId),
    addBots: (count = 1) => emitWithAck('lobby:addBots', { count }),
    removeAllBots: () => emitWithAck('lobby:removeAllBots'),
    startGame: () => emitWithAck('game:start'),
    confirmRoleViewed: () => emitFireAndForget('game:confirmRole'),
    hostAdvancePhase: () => emitWithAck('game:hostAdvance'),
    returnToLobby: () => emitWithAck('game:returnToLobby'),
    submitCupid: (targetAId: string, targetBId: string) =>
      emitWithAck('action:cupid', { targetAId, targetBId }),
    submitBodyguard: (targetId: string) =>
      emitWithAck('action:bodyguard', { targetId }),
    submitWolf: (primaryId: string, secondaryId?: string | null, confirm = true) =>
      emitWithAck('action:wolf', { primaryId, secondaryId, confirm }),
    submitWitch: (healTargetId: string | null, killTargetId: string | null) =>
      emitWithAck('action:witch', { healTargetId, killTargetId }),
    submitSeer: (targetId: string) =>
      emitWithAck< { targetId: string } >('action:seer', { targetId }),
    finishSeerEarly: () => emitFireAndForget('action:seerDone'),
    confirmOneNightWolf: () => emitWithAck('action:oneNightWolfConfirm'),
    submitOneNightWolfPeek: (centerIndex: number) =>
      emitWithAck('action:oneNightWolfPeek', { centerIndex }),
    submitOneNightSeerCenter: (indexA: number, indexB: number) =>
      emitWithAck('action:oneNightSeerCenter', { indexA, indexB }),
    skipNerfSeer: () => emitWithAck('action:skipNerfSeer'),
    submitRobber: (targetId: string) => emitWithAck('action:robber', { targetId }),
    submitTroublemaker: (targetAId: string, targetBId: string) =>
      emitWithAck('action:troublemaker', { targetAId, targetBId }),
    submitWerewordsToken: (type: WerewordsTokenType, questionNote?: string) =>
      emitWithAck('action:werewordsToken', { type, questionNote }),
    submitWerewordsGuessed: () => emitWithAck('action:werewordsGuessed'),
    submitWerewordsWolfGuess: (targetId: string) =>
      emitWithAck('action:werewordsWolfGuess', { targetId }),
    submitSpellcaster: (targetId: string) =>
      emitWithAck('action:spellcaster', { targetId }),
    submitDrunkPick: (cardIndex: number) =>
      emitWithAck('action:drunk', { cardIndex }),
    submitHunterShot: (targetId: string | null) =>
      emitWithAck('action:hunter', { targetId }),
    voteSkipDiscussion: () => emitFireAndForget('action:skipDiscussion'),
    submitDayVote: (targetId: string | 'SKIP') =>
      emitWithAck('action:dayVote', { targetId }),
    submitTrialVote: (vote: 'HANG' | 'SAVE') =>
      emitWithAck('action:trialVote', { vote }),
    sendChat: (channel: 'PUBLIC' | 'WOLF' | 'GHOST', content: string) =>
      emitWithAck('chat:send', { channel, content }),
  };
}
