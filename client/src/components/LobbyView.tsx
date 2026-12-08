import { useEffect, useState } from 'react';
import {
  Copy,
  Check,
  QrCode,
  Play,
  Shuffle,
  ArrowUp,
  ArrowDown,
  UserX,
  Crown,
  Sparkles,
  MessageSquare,
  Mic,
  Settings2,
  LogOut,
  BookOpen,
  Shield,
  Plus,
  Minus,
  Volume2,
  Bot,
  Trash2,
} from 'lucide-react';
import {
  ROLES,
  calculateBalanceScore,
  countTotalConfiguredPlayers,
  getRolesForVariant,
} from '../../../shared/src/roles';
import {
  GAME_VARIANTS,
  PRESET_STYLES,
  generateQuickSetup,
  getBalanceLabel,
} from '../../../shared/src/presets';
import { AtmosphereBackground, RoleArtwork } from './AtmosphereEffects';
import type {
  GameSettings,
  GameStateSnapshot,
  GameVariant,
  PlayMode,
  PresetStyle,
  RoleConfigMap,
  RoleId,
} from '../../../shared/src/types';

interface LobbyViewProps {
  gameState: GameStateSnapshot;
  playerId: string;
  lastError: string | null;
  onUpdateSettings: (partial: Partial<GameSettings>) => Promise<{ ok: boolean }>;
  onApplyPreset: (style: PresetStyle, targetCount?: number) => Promise<{ ok: boolean }>;
  onSetPlayMode: (mode: PlayMode) => Promise<{ ok: boolean }>;
  onSetGameVariant: (variant: GameVariant) => Promise<{ ok: boolean }>;
  onReorderSeats: (orderedIds: string[]) => Promise<{ ok: boolean }>;
  onShuffleSeats: () => Promise<{ ok: boolean }>;
  onKickPlayer: (targetId: string) => Promise<{ ok: boolean }>;
  onAddBots: (count: number) => Promise<{ ok: boolean }>;
  onRemoveAllBots: () => Promise<{ ok: boolean }>;
  onStartGame: () => Promise<{ ok: boolean }>;
  onLeaveRoom: () => void;
  onOpenGuide: () => void;
}

export function LobbyView({
  gameState,
  playerId,
  lastError,
  onUpdateSettings,
  onApplyPreset,
  onSetPlayMode,
  onSetGameVariant,
  onReorderSeats,
  onShuffleSeats,
  onKickPlayer,
  onAddBots,
  onRemoveAllBots,
  onStartGame,
  onLeaveRoom,
  onOpenGuide,
}: LobbyViewProps) {
  const me = gameState.players.find((p) => p.id === playerId);
  const isHost = Boolean(me?.isHost);

  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [previewCount, setPreviewCount] = useState<number>(Math.max(5, gameState.players.length));
  const [selectedStyle, setSelectedStyle] = useState<PresetStyle>('BALANCED');
  const [botBusy, setBotBusy] = useState(false);

  const handleBotAction = async (fn: () => Promise<{ ok: boolean }>) => {
    if (botBusy) return;
    setBotBusy(true);
    try {
      await fn();
    } finally {
      setBotBusy(false);
    }
  };

  useEffect(() => {
    if (gameState.players.length >= 4) {
      setPreviewCount(gameState.players.length);
    }
  }, [gameState.players.length]);

  useEffect(() => {
    if (!showQr) return;
    const isLocalhost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';

    const loadNetworkAndQr = async () => {
      try {
        let shareUrls: string[] = [];
        if (isLocalhost) {
          const res = await fetch('/api/network-info');
          const data = (await res.json()) as { ips?: string[]; urls?: string[] };
          const activePort = window.location.port || '3001';
          shareUrls =
            data.ips && data.ips.length > 0
              ? data.ips.map((ip) => `http://${ip}:${activePort}`)
              : (data.urls ?? []);
        } else {
          shareUrls = [window.location.origin];
        }
        setLanUrls(shareUrls);
        const target =
          shareUrls.length > 0
            ? `${shareUrls[0]}/?room=${gameState.roomCode}`
            : `${window.location.origin}/?room=${gameState.roomCode}`;
        const qrRes = await fetch(`/api/qr?url=${encodeURIComponent(target)}`);
        const qrJson = (await qrRes.json()) as { dataUrl?: string };
        setQrDataUrl(qrJson.dataUrl ?? null);
      } catch {
        // Fallback silently
      }
    };
    void loadNetworkAndQr();
  }, [showQr, gameState.roomCode]);

  const handleCopyInvite = async () => {
    const base =
      lanUrls.length > 0 && window.location.hostname === 'localhost'
        ? lanUrls[0]
        : window.location.origin;
    const url = `${base}/?room=${gameState.roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const moveSeat = (idx: number, delta: -1 | 1) => {
    if (!isHost) return;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= gameState.players.length) return;
    const ids = gameState.players.map((p) => p.id);
    [ids[idx], ids[nextIdx]] = [ids[nextIdx], ids[idx]];
    void onReorderSeats(ids);
  };

  const adjustRoleCount = (roleId: RoleId, delta: 1 | -1) => {
    if (!isHost) return;
    const current = gameState.settings.roleConfig[roleId] ?? 0;
    const max = ROLES[roleId].maxCount;
    const nextVal = Math.max(0, Math.min(max, current + delta));
    const nextConfig: RoleConfigMap = { ...gameState.settings.roleConfig };
    if (nextVal === 0) delete nextConfig[roleId];
    else nextConfig[roleId] = nextVal;
    void onUpdateSettings({ roleConfig: nextConfig });
  };

  const variant = gameState.settings.gameVariant;
  const minPlayersRequired = variant === 'ONE_NIGHT' ? 3 : 4;
  const expectedCardCount =
    variant === 'ONE_NIGHT' ? gameState.players.length + 3 : gameState.players.length;
  const configuredCount = countTotalConfiguredPlayers(gameState.settings.roleConfig);
  const balanceScore = calculateBalanceScore(gameState.settings.roleConfig);
  const balanceLabel = getBalanceLabel(balanceScore);
  const countMatches = configuredCount === expectedCardCount;
  const quickRecommendation = generateQuickSetup(previewCount, selectedStyle);
  const availableRoles = getRolesForVariant(variant);

  const clampedBalancePct = Math.max(
    4,
    Math.min(96, 50 + (balanceScore / 15) * 46),
  );

  return (
    <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-rose-950/30 via-slate-950 to-black px-3 py-5 sm:px-6">
      <AtmosphereBackground mode="LOBBY" />
      <div className="relative z-10 mx-auto max-w-6xl space-y-5">
        {/* Top Room Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 px-4 py-3.5 shadow-lg backdrop-blur">
          <div className="flex items-center gap-3">
            <div className="flex flex-col">
              <span className="text-[11px] uppercase tracking-wider text-slate-400">
                Mã Phòng Chơi
              </span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-2xl font-extrabold tracking-widest text-amber-300">
                  {gameState.roomCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:border-amber-400/50 transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" strokeWidth={1.5} />
                      Đã chép
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Copy Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowQr((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-950/60 px-2.5 py-1 text-xs text-indigo-200 hover:bg-indigo-900/60 transition-colors"
                >
                  <QrCode className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Mã QR Mời
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenGuide}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:text-amber-200 transition-colors"
            >
              <BookOpen className="h-4 w-4" strokeWidth={1.5} />
              Luật 17 Lá Bài
            </button>
            <button
              type="button"
              onClick={onLeaveRoom}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-900/60 bg-rose-950/40 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-900/50 transition-colors"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.5} />
              Rời Phòng
            </button>
          </div>
        </div>

        {/* QR Code Expandable Drawer */}
        {showQr && (
          <div className="flex flex-col sm:flex-row items-center gap-5 rounded-2xl border border-indigo-500/30 bg-indigo-950/30 p-4">
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt="QR Vào Phòng"
                className="h-36 w-36 rounded-xl border border-white/10 bg-white p-1.5"
              />
            )}
            <div className="space-y-1.5 text-center sm:text-left">
              <h3 className="font-semibold text-indigo-200">
                Quét mã QR để bạn bè vào chung phòng trên điện thoại
              </h3>
              <p className="text-xs text-slate-300">
                {window.location.hostname === 'localhost' ||
                window.location.hostname === '127.0.0.1'
                  ? 'Đảm bảo điện thoại và máy tính đang dùng chung mạng WiFi.'
                  : 'Gửi link hoặc quét mã QR này trên bất kỳ điện thoại / máy tính nào để vào thẳng phòng.'}
              </p>
              {lanUrls.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1 justify-center sm:justify-start">
                  {lanUrls.map((u) => (
                    <code
                      key={u}
                      className="rounded-md bg-slate-900 px-2.5 py-1 text-xs text-amber-300 border border-slate-700"
                    >
                      {u}/?room={gameState.roomCode}
                    </code>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {lastError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
            {lastError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* LEFT COLUMN: Players & Seat Circle + Mode Switch */}
          <div className="space-y-5 lg:col-span-5">
            {/* Play Mode Switch */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
              <h2 className="text-sm font-semibold text-slate-200 mb-3">
                Chế Độ Chơi (Quản Trò Tự Động)
              </h2>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => void onSetPlayMode('SILENT_CHAT')}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                    gameState.settings.playMode === 'SILENT_CHAT'
                      ? 'border-sky-400 bg-sky-500/15 text-sky-100 shadow-md shadow-sky-950/50'
                      : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700'
                  } ${!isHost ? 'cursor-default' : ''}`}
                >
                  <div className="flex items-center gap-1.5 font-semibold text-xs">
                    <MessageSquare className="h-4 w-4 text-sky-400" strokeWidth={1.5} />
                    Im Lặng Chơi Online
                  </div>
                  <span className="mt-1 text-[11px] opacity-80">
                    Chat chữ theo ngày/phe, khóa chat khi bị Phù Phép.
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => void onSetPlayMode('IRL_VOICE')}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                    gameState.settings.playMode === 'IRL_VOICE'
                      ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100 shadow-md shadow-emerald-950/50'
                      : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700'
                  } ${!isHost ? 'cursor-default' : ''}`}
                >
                  <div className="flex items-center gap-1.5 font-semibold text-xs">
                    <Mic className="h-4 w-4 text-emerald-400" strokeWidth={1.5} />
                    Quản Trò Thực Tế
                  </div>
                  <span className="mt-1 text-[11px] opacity-80">
                    Nói chuyện bên ngoài, máy tự đọc lời Quản Trò & báo lượt!
                  </span>
                </button>
              </div>
            </div>

            {/* Player Seat List */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-200">
                    Bàn Ngồi ({gameState.players.length} người)
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Thứ tự ghế quyết định 2 người ngồi cạnh nhau (dùng cho Sói Đầu Đàn).
                  </p>
                </div>
                {isHost && gameState.players.length > 1 && (
                  <button
                    type="button"
                    onClick={() => void onShuffleSeats()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:border-amber-400/50"
                  >
                    <Shuffle className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Xáo Ghế
                  </button>
                )}
              </div>

              {/* Bot Test Controls for Host */}
              {isHost && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-xl border border-indigo-500/25 bg-indigo-950/30 p-2 text-xs">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-200 mr-1">
                    <Bot className="h-3.5 w-3.5 text-indigo-400" strokeWidth={1.5} />
                    {botBusy ? 'Đang thêm Bot...' : 'Bot Test:'}
                  </span>
                  <button
                    type="button"
                    disabled={botBusy || gameState.players.length >= 24}
                    onClick={() => void handleBotAction(() => onAddBots(1))}
                    className="rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-2.5 py-1 text-[11px] font-semibold text-indigo-100 hover:bg-indigo-500/35 disabled:opacity-40"
                  >
                    +1 Bot
                  </button>
                  <button
                    type="button"
                    disabled={botBusy || gameState.players.length >= 24}
                    onClick={() => void handleBotAction(() => onAddBots(3))}
                    className="rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-2.5 py-1 text-[11px] font-semibold text-indigo-100 hover:bg-indigo-500/35 disabled:opacity-40"
                  >
                    +3 Bot
                  </button>
                  {gameState.players.length < 4 && (
                    <button
                      type="button"
                      disabled={botBusy}
                      onClick={() =>
                        void handleBotAction(() => onAddBots(4 - gameState.players.length))
                      }
                      className="rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/35 disabled:opacity-40"
                    >
                      Đủ 4 người
                    </button>
                  )}
                  {expectedCardCount > gameState.players.length && variant !== 'ONE_NIGHT' ? (
                    <button
                      type="button"
                      disabled={botBusy}
                      onClick={() =>
                        void handleBotAction(() =>
                          onAddBots(expectedCardCount - gameState.players.length),
                        )
                      }
                      className="rounded-lg border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/35 disabled:opacity-40"
                    >
                      +Bot cho đủ {expectedCardCount} lá
                    </button>
                  ) : gameState.players.length < 7 ? (
                    <button
                      type="button"
                      disabled={botBusy}
                      onClick={() =>
                        void handleBotAction(() => onAddBots(7 - gameState.players.length))
                      }
                      className="rounded-lg border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/35 disabled:opacity-40"
                    >
                      Lấp đủ 7 người
                    </button>
                  ) : null}
                  {gameState.players.some((p) => p.isBot) && (
                    <button
                      type="button"
                      disabled={botBusy}
                      onClick={() => void handleBotAction(() => onRemoveAllBots())}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-950/50 px-2 py-1 text-[11px] text-rose-200 hover:bg-rose-900/60 disabled:opacity-40"
                      title="Xóa toàn bộ Bot"
                    >
                      <Trash2 className="h-3 w-3" strokeWidth={1.5} />
                      Xóa Bot
                    </button>
                  )}
                </div>
              )}

              <div className="mt-3 space-y-2 max-h-80 overflow-y-auto pr-1">
                {gameState.players.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 ${
                      p.id === playerId
                        ? 'border-amber-500/40 bg-amber-500/10'
                        : 'border-slate-800 bg-slate-950/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-800 font-mono text-xs font-bold text-slate-300">
                        {idx + 1}
                      </span>
                      <span className="truncate text-sm font-medium text-slate-100">
                        {p.name}
                      </span>
                      {p.isBot && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-indigo-500/20 border border-indigo-400/30 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-200">
                          <Bot className="h-3 w-3" strokeWidth={1.5} />
                          Bot
                        </span>
                      )}
                      {p.isHost && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          <Crown className="h-3 w-3" strokeWidth={1.5} />
                          Chủ Phòng
                        </span>
                      )}
                      {!p.isConnected && (
                        <span className="text-[10px] text-rose-400">(Mất kết nối)</span>
                      )}
                    </div>

                    {isHost && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveSeat(idx, -1)}
                          disabled={idx === 0}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-25"
                          title="Đẩy lên"
                        >
                          <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSeat(idx, 1)}
                          disabled={idx === gameState.players.length - 1}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-25"
                          title="Đẩy xuống"
                        >
                          <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                        {p.id !== playerId && (
                          <button
                            type="button"
                            onClick={() => void onKickPlayer(p.id)}
                            className="rounded p-1 text-rose-400/80 hover:bg-rose-950 hover:text-rose-300"
                            title="Mời ra khỏi phòng"
                          >
                            <UserX className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Game Timers & Rules */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                <Settings2 className="h-4 w-4 text-amber-300" strokeWidth={1.5} />
                <span>Cài Đặt Thời Gian & Luật Phụ</span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <label className="flex flex-col gap-1 text-slate-400">
                  <span>Thảo luận (s)</span>
                  <input
                    type="number"
                    min={30}
                    max={600}
                    step={15}
                    disabled={!isHost}
                    value={gameState.settings.discussionSeconds}
                    onChange={(e) =>
                      void onUpdateSettings({ discussionSeconds: Number(e.target.value) })
                    }
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100 disabled:opacity-60"
                  />
                </label>
                <label className="flex flex-col gap-1 text-slate-400">
                  <span>Lượt đêm (s)</span>
                  <input
                    type="number"
                    min={15}
                    max={120}
                    step={5}
                    disabled={!isHost}
                    value={gameState.settings.nightTurnSeconds}
                    onChange={(e) =>
                      void onUpdateSettings({ nightTurnSeconds: Number(e.target.value) })
                    }
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100 disabled:opacity-60"
                  />
                </label>
                <label className="flex flex-col gap-1 text-slate-400">
                  <span>Bỏ phiếu (s)</span>
                  <input
                    type="number"
                    min={15}
                    max={180}
                    step={5}
                    disabled={!isHost}
                    value={gameState.settings.voteSeconds}
                    onChange={(e) =>
                      void onUpdateSettings({ voteSeconds: Number(e.target.value) })
                    }
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100 disabled:opacity-60"
                  />
                </label>
              </div>

              <div className="space-y-2 pt-1 text-xs">
                <label className="flex items-center justify-between rounded-lg bg-slate-950/60 px-3 py-2 cursor-pointer">
                  <span className="text-slate-300 flex items-center gap-1.5">
                    <Volume2 className="h-3.5 w-3.5 text-emerald-400" strokeWidth={1.5} />
                    Giọng đọc Quản Trò AI (trên máy chủ phòng)
                  </span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={gameState.settings.enableVoiceNarration}
                    onChange={(e) =>
                      void onUpdateSettings({ enableVoiceNarration: e.target.checked })
                    }
                    className="accent-amber-400"
                  />
                </label>

                <label className="flex items-center justify-between rounded-lg bg-slate-950/60 px-3 py-2 cursor-pointer">
                  <span className="text-slate-300">
                    Lật vai trò người chơi khi bị chết
                  </span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={gameState.settings.revealRoleOnDeath}
                    onChange={(e) =>
                      void onUpdateSettings({ revealRoleOnDeath: e.target.checked })
                    }
                    className="accent-amber-400"
                  />
                </label>

                <label
                  className={`flex items-center justify-between rounded-lg bg-slate-950/60 px-3 py-2 ${
                    gameState.settings.revealRoleOnDeath
                      ? 'cursor-pointer'
                      : 'opacity-50 cursor-not-allowed'
                  }`}
                >
                  <span className="text-slate-300">
                    Giấu vai trò khi bị Ma Sói cắn chết
                  </span>
                  <input
                    type="checkbox"
                    disabled={!isHost || !gameState.settings.revealRoleOnDeath}
                    checked={gameState.settings.hideRoleWhenBittenByWolf}
                    onChange={(e) =>
                      void onUpdateSettings({
                        hideRoleWhenBittenByWolf: e.target.checked,
                      })
                    }
                    className="accent-amber-400"
                  />
                </label>

                <label className="flex items-center justify-between rounded-lg bg-slate-950/60 px-3 py-2 cursor-pointer">
                  <span className="text-slate-300">
                    Cho phép Bảo Vệ giữ 1 người 2 đêm liên tiếp
                  </span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={gameState.settings.allowConsecutiveProtect}
                    onChange={(e) =>
                      void onUpdateSettings({ allowConsecutiveProtect: e.target.checked })
                    }
                    className="accent-amber-400"
                  />
                </label>

                <label className="flex items-center justify-between rounded-lg bg-slate-950/60 px-3 py-2 cursor-pointer">
                  <span className="text-slate-300">
                    Cho phép Sói tự cắn Sói (lừa Phù Thuỷ / Bảo Vệ cứu)
                  </span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={gameState.settings.allowWolfSelfBite}
                    onChange={(e) =>
                      void onUpdateSettings({ allowWolfSelfBite: e.target.checked })
                    }
                    className="accent-amber-400"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Game Variant Selector + Presets + Custom Deck Builder */}
          <div className="space-y-5 lg:col-span-7">
            {/* 4 Game Variants Selector */}
            <div className="rounded-2xl border border-rose-500/35 bg-gradient-to-br from-rose-950/30 via-slate-900/90 to-slate-900 p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-bold text-rose-200">
                  Chọn Thể Loại Ma Sói (Có chế độ tối ưu 4 người!)
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {GAME_VARIANTS.map((v) => {
                  const active = variant === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => void onSetGameVariant(v.id)}
                      className={`rounded-xl border p-3 text-left transition-all ${
                        active
                          ? 'border-amber-400 bg-amber-500/15 text-white shadow-md shadow-amber-950/40'
                          : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-rose-400/40'
                      } ${!isHost ? 'cursor-default' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-xs text-amber-200">{v.title}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200">
                          {v.badge}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                        {v.summary}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Setup Recommender (CLASSIC only) */}
            {variant === 'CLASSIC' && (
            <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-slate-900/80 to-slate-900 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-300" strokeWidth={1.5} />
                  <h2 className="text-sm font-bold text-amber-200">
                    Setup Nhanh & Đề Xuất Theo Số Người
                  </h2>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-400">Số người:</span>
                  <input
                    type="range"
                    min={4}
                    max={20}
                    value={previewCount}
                    onChange={(e) => setPreviewCount(Number(e.target.value))}
                    className="w-24 accent-amber-400"
                  />
                  <span className="font-mono font-bold text-amber-200 w-6 text-center">
                    {previewCount}
                  </span>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {PRESET_STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setSelectedStyle(st.id)}
                    className={`rounded-xl border px-2.5 py-2 text-left text-xs transition-all ${
                      selectedStyle === st.id
                        ? 'border-amber-400 bg-amber-500 text-slate-950 font-bold shadow-md shadow-amber-950/40'
                        : 'border-slate-800 bg-slate-900/85 text-slate-300 hover:border-amber-500/40 hover:bg-slate-800'
                    }`}
                  >
                    <div className="text-[10px] opacity-85">{st.badge}</div>
                    <div className="truncate">{st.title}</div>
                  </button>
                ))}
              </div>

              <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-300">{quickRecommendation.summary}</p>
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                    Cân bằng: {quickRecommendation.balanceScore > 0 ? `+${quickRecommendation.balanceScore}` : quickRecommendation.balanceScore} ({quickRecommendation.balanceLabel})
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {Object.entries(quickRecommendation.roleConfig).map(([rId, qty]) => {
                    const role = ROLES[rId as RoleId];
                    if (!role || !qty) return null;
                    return (
                      <span
                        key={rId}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                          role.team === 'WEREWOLF'
                            ? 'border-rose-500/40 bg-rose-950/50 text-rose-200'
                            : 'border-slate-700 bg-slate-900 text-slate-200'
                        }`}
                      >
                        {role.nameVi} ×{qty}
                      </span>
                    );
                  })}
                </div>

                {isHost && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void onApplyPreset(selectedStyle, previewCount)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/90 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors"
                    >
                      Áp Dụng Bộ {previewCount} Lá Này
                    </button>
                    {gameState.players.length >= 4 &&
                      previewCount !== gameState.players.length && (
                        <button
                          type="button"
                          onClick={() =>
                            void onApplyPreset(selectedStyle, gameState.players.length)
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-950/50 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-900/60 transition-colors"
                        >
                          Khớp Ngay {gameState.players.length} Người Trong Phòng
                        </button>
                      )}
                  </div>
                )}
              </div>
            </div>
            )}

            {/* Custom Deck Builder */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Bộ Bài ({configuredCount}/{expectedCardCount} lá
                    {variant === 'ONE_NIGHT' ? ' gồm 3 lá giữa bàn' : ''})
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Điểm cân bằng hiện tại:{' '}
                    <span
                      className={`font-bold ${
                        Math.abs(balanceScore) <= 2
                          ? 'text-emerald-400'
                          : balanceScore > 2
                            ? 'text-sky-300'
                            : 'text-rose-400'
                      }`}
                    >
                      {balanceScore > 0 ? `+${balanceScore}` : balanceScore} ({balanceLabel})
                    </span>
                  </p>
                </div>

                {isHost && (
                  <button
                    type="button"
                    onClick={() => void onStartGame()}
                    disabled={!countMatches || gameState.players.length < minPlayersRequired}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-amber-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-rose-950/40 hover:from-rose-500 hover:to-amber-500 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                  >
                    <Play className="h-4 w-4 fill-current" strokeWidth={1.5} />
                    Bắt Đầu Ván Đấu
                  </button>
                )}
              </div>

              {/* Balance Gauge */}
              <div className="mb-3 rounded-xl border border-slate-800/90 bg-slate-950/60 p-2.5">
                <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                  <span className="text-rose-300 font-semibold">🐺 Lợi Sói (-15)</span>
                  <span className="text-emerald-300 font-semibold">⚖️ Cân Bằng (0)</span>
                  <span className="text-sky-300 font-semibold">🧑‍🌾 Lợi Dân (+15)</span>
                </div>
                <div className="relative h-2 w-full rounded-full bg-gradient-to-r from-rose-600/60 via-emerald-500/60 to-sky-500/60">
                  <div className="absolute left-1/2 top-0 h-2 w-0.5 -translate-x-1/2 bg-white/50" />
                  <div
                    style={{ left: `${clampedBalancePct}%` }}
                    className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-amber-400 shadow transition-all duration-300"
                  />
                </div>
              </div>

              {!countMatches && (
                <div className="mb-3 rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
                  Số lá bài ({configuredCount}) chưa khớp yêu cầu ({expectedCardCount} lá).{' '}
                  {isHost && gameState.players.length >= minPlayersRequired && (
                    <button
                      type="button"
                      onClick={() =>
                        variant === 'CLASSIC'
                          ? void onApplyPreset(selectedStyle, gameState.players.length)
                          : void onSetGameVariant(variant)
                      }
                      className="underline font-bold hover:text-white"
                    >
                      Tự động cân chỉnh ngay
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 max-h-[460px] overflow-y-auto pr-1">
                {availableRoles.map((role) => {
                  const count = gameState.settings.roleConfig[role.id] ?? 0;
                  const isWolf = role.team === 'WEREWOLF';
                  return (
                    <div
                      key={role.id}
                      className={`flex items-center gap-2.5 rounded-xl border p-2 transition-colors ${
                        count > 0
                          ? isWolf
                            ? 'border-rose-500/50 bg-rose-950/30'
                            : 'border-sky-500/40 bg-sky-950/20'
                          : 'border-slate-800/80 bg-slate-950/50 opacity-80'
                      }`}
                    >
                      <RoleArtwork
                        imageFile={role.imageFile}
                        roleId={role.id}
                        nameVi={role.nameVi}
                        className="h-14 w-10 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`truncate text-xs font-bold ${
                              isWolf ? 'text-rose-200' : 'text-slate-100'
                            }`}
                          >
                            {role.nameVi}
                          </span>
                          <span
                            className={`inline-flex items-center gap-0.5 rounded px-1 py-0.2 text-[10px] font-bold ${
                              role.powerScore < 0
                                ? 'bg-rose-500/20 text-rose-300'
                                : role.powerScore > 0
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-slate-700 text-slate-300'
                            }`}
                          >
                            <Shield className="h-2.5 w-2.5" strokeWidth={1.5} />
                            {role.powerScore > 0 ? `+${role.powerScore}` : role.powerScore}
                          </span>
                        </div>
                        <p className="line-clamp-2 text-[10px] text-slate-400 mt-0.5">
                          {role.wakeSummaryVi}
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!isHost || count === 0}
                          onClick={() => adjustRoleCount(role.id, -1)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                        >
                          <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                        <span className="w-5 text-center font-mono text-xs font-bold text-white">
                          {count}
                        </span>
                        <button
                          type="button"
                          disabled={!isHost || count >= role.maxCount}
                          onClick={() => adjustRoleCount(role.id, 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
