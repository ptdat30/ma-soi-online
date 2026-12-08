import { useMemo, useState } from 'react';
import {
  Heart,
  Shield,
  Skull,
  Eye,
  FlaskConical,
  VolumeX,
  Crosshair,
  Beer,
  Moon,
  Sun,
  Vote,
  Trophy,
  RotateCcw,
  CheckCircle2,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { ROLES, WOLF_ROLES } from '../../../shared/src/roles';
import type { GameStateSnapshot } from '../../../shared/src/types';
import { FlipRoleCard } from './AtmosphereEffects';

interface ActionPanelProps {
  gameState: GameStateSnapshot;
  playerId: string;
  onConfirmRoleViewed: () => void;
  onSubmitCupid: (a: string, b: string) => Promise<{ ok: boolean }>;
  onSubmitBodyguard: (t: string) => Promise<{ ok: boolean }>;
  onSubmitWolf: (p: string, s?: string | null, confirm?: boolean) => Promise<{ ok: boolean }>;
  onSubmitWitch: (healId: string | null, killId: string | null) => Promise<{ ok: boolean }>;
  onSubmitSeer: (t: string) => Promise<{ ok: boolean }>;
  onFinishSeerEarly: () => void;
  onSubmitSpellcaster: (t: string) => Promise<{ ok: boolean }>;
  onSubmitDrunkPick: (idx: number) => Promise<{ ok: boolean }>;
  onSubmitHunterShot: (t: string | null) => Promise<{ ok: boolean }>;
  onVoteSkipDiscussion: () => void;
  onSubmitDayVote: (t: string | 'SKIP') => Promise<{ ok: boolean }>;
  onSubmitTrialVote: (v: 'HANG' | 'SAVE') => Promise<{ ok: boolean }>;
  onReturnToLobby: () => Promise<{ ok: boolean }>;
}

export function ActionPanel({
  gameState,
  playerId,
  onConfirmRoleViewed,
  onSubmitCupid,
  onSubmitBodyguard,
  onSubmitWolf,
  onSubmitWitch,
  onSubmitSeer,
  onFinishSeerEarly,
  onSubmitSpellcaster,
  onSubmitDrunkPick,
  onSubmitHunterShot,
  onVoteSkipDiscussion,
  onSubmitDayVote,
  onSubmitTrialVote,
  onReturnToLobby,
}: ActionPanelProps) {
  const me = gameState.players.find((p) => p.id === playerId);
  const priv = gameState.privateState;
  const alivePlayers = useMemo(
    () => gameState.players.filter((p) => p.isAlive).sort((a, b) => a.seatIndex - b.seatIndex),
    [gameState.players],
  );

  const [cupidPair, setCupidPair] = useState<string[]>([]);
  const [wolfPrimary, setWolfPrimary] = useState<string | null>(null);
  const [wolfSecondary, setWolfSecondary] = useState<string | null>(null);
  const [witchHealId, setWitchHealId] = useState<string | null>(null);
  const [witchKillId, setWitchKillId] = useState<string | null>(null);
  const [drunkJustPicked, setDrunkJustPicked] = useState<number | null>(null);
  const [revealCardOpen, setRevealCardOpen] = useState(true);

  const isBigBadWolfAlive = useMemo(
    () =>
      gameState.players.some(
        (p) => p.isAlive && p.revealedRole === 'BIG_BAD_WOLF',
      ),
    [gameState.players],
  );

  const adjacentToPrimary = useMemo(() => {
    if (!wolfPrimary || !isBigBadWolfAlive || alivePlayers.length < 2) {
      return new Set<string>();
    }
    const idx = alivePlayers.findIndex((p) => p.id === wolfPrimary);
    if (idx === -1) return new Set<string>();
    const prevIdx = (idx - 1 + alivePlayers.length) % alivePlayers.length;
    const nextIdx = (idx + 1) % alivePlayers.length;
    const set = new Set<string>();
    if (alivePlayers[prevIdx].id !== wolfPrimary) set.add(alivePlayers[prevIdx].id);
    if (alivePlayers[nextIdx].id !== wolfPrimary) set.add(alivePlayers[nextIdx].id);
    return set;
  }, [wolfPrimary, isBigBadWolfAlive, alivePlayers]);

  const roleDef = priv ? ROLES[priv.currentRole] : null;
  const isWolf = Boolean(priv && WOLF_ROLES.has(priv.currentRole));

  // Sleeping / Waiting placeholder for Night phases when not active
  const renderNightWait = (roleTitle: string) => (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-indigo-900/50 bg-indigo-950/25 p-6 text-center">
      <Moon className="h-9 w-9 text-indigo-300 animate-pulse mb-2" strokeWidth={1.5} />
      <h3 className="font-semibold text-indigo-100">Đêm thứ {gameState.roundNumber}</h3>
      <p className="mt-1 text-xs text-slate-400">
        {gameState.settings.playMode === 'IRL_VOICE'
          ? `Hãy nhắm mắt giữ trật tự... Quản Trò đang gọi ${roleTitle}.`
          : `Cả làng đang say giấc... Đang chờ ${roleTitle} hành động.`}
      </p>
    </div>
  );

  if (gameState.phase === 'ROLE_REVEAL' && roleDef && priv) {
    return (
      <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-b from-amber-950/30 to-slate-900/90 p-5 text-center">
        <p className="text-xs uppercase tracking-widest text-amber-300 font-semibold">
          Vai Trò Bí Mật Của Bạn
        </p>
        <div className="mx-auto mt-3 flex flex-col items-center gap-4 sm:flex-row sm:text-left max-w-lg">
          <FlipRoleCard
            imageFile={roleDef.imageFile}
            nameVi={roleDef.nameVi}
            isFlipped={revealCardOpen}
            onToggle={() => setRevealCardOpen((v) => !v)}
          />
          <div className="space-y-2 flex-1">
            <h3 className="font-display text-2xl font-bold text-white">
              {roleDef.nameVi}
            </h3>
            <span
              className={`inline-block rounded-md px-2 py-0.5 text-xs font-bold ${
                priv.currentTeam === 'WEREWOLF'
                  ? 'bg-rose-500/25 text-rose-200 border border-rose-500/40'
                  : 'bg-sky-500/25 text-sky-200 border border-sky-500/40'
              }`}
            >
              {priv.currentTeam === 'WEREWOLF' ? 'Phe Ma Sói' : 'Phe Dân Làng'}
            </span>
            <p className="text-xs leading-relaxed text-slate-200">
              {roleDef.descriptionVi}
            </p>
            <p className="text-[11px] text-slate-400">
              Mẹo: Chạm vào lá bài để úp lại nếu có người ngồi cạnh!
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={me?.hasActedThisPhase}
          onClick={onConfirmRoleViewed}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors"
        >
          <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
          {me?.hasActedThisPhase ? 'Đã sẵn sàng — Chờ mọi người...' : 'Đã Xem Bài & Sẵn Sàng'}
        </button>
      </div>
    );
  }

  // NIGHT: CUPID
  if (gameState.phase === 'NIGHT_CUPID') {
    if (!me?.isAlive || priv?.currentRole !== 'CUPID') {
      return renderNightWait('Cupid');
    }
    const toggleCupid = (id: string) => {
      setCupidPair((prev) => {
        if (prev.includes(id)) return prev.filter((x) => x !== id);
        if (prev.length >= 2) return [prev[1], id];
        return [...prev, id];
      });
    };
    return (
      <div className="rounded-2xl border border-pink-500/40 bg-pink-950/20 p-4 space-y-3">
        <div className="flex items-center gap-2 text-pink-200 font-semibold">
          <Heart className="h-5 w-5 text-pink-400" strokeWidth={1.5} />
          <span>Cupid Thức Dậy — Chọn 2 Người Ghép Đôi</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {alivePlayers.map((p) => {
            const selected = cupidPair.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => toggleCupid(p.id)}
                className={`rounded-xl border px-3 py-2 text-xs font-medium transition-all ${
                  selected
                    ? 'border-pink-400 bg-pink-500/25 text-white'
                    : 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-pink-400/50'
                }`}
              >
                {p.name}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          disabled={cupidPair.length !== 2}
          onClick={() => void onSubmitCupid(cupidPair[0], cupidPair[1])}
          className="w-full rounded-xl bg-pink-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-pink-400 disabled:opacity-40"
        >
          Bắn Mũi Tên Tình Yêu ({cupidPair.length}/2)
        </button>
      </div>
    );
  }

  // NIGHT: BODYGUARD
  if (gameState.phase === 'NIGHT_BODYGUARD') {
    if (!me?.isAlive || priv?.currentRole !== 'BODYGUARD') {
      return renderNightWait('Bảo Vệ');
    }
    return (
      <div className="rounded-2xl border border-sky-500/40 bg-sky-950/20 p-4 space-y-3">
        <div className="flex items-center gap-2 text-sky-200 font-semibold">
          <Shield className="h-5 w-5 text-sky-400" strokeWidth={1.5} />
          <span>Bảo Vệ Thức Dậy — Chọn 1 Người Để Che Chở Đêm Nay</span>
        </div>
        {!gameState.settings.allowConsecutiveProtect && priv.lastProtectedId && (
          <p className="text-[11px] text-slate-400">
            Lưu ý: Không thể bảo vệ lại người đêm qua vừa bảo vệ.
          </p>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {alivePlayers.map((p) => {
            const blocked =
              !gameState.settings.allowConsecutiveProtect &&
              priv.lastProtectedId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                disabled={blocked}
                onClick={() => void onSubmitBodyguard(p.id)}
                className="rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2.5 text-xs font-semibold text-slate-100 hover:border-sky-400 hover:bg-sky-500/20 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
              >
                {p.name} {p.id === playerId ? '(Bạn)' : ''}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // NIGHT: WEREWOLF
  if (gameState.phase === 'NIGHT_WOLF') {
    if (!me?.isAlive || !isWolf) {
      return renderNightWait('Bầy Ma Sói');
    }
    if (priv?.wolvesBlockedTonight) {
      return (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-5 text-center space-y-2">
          <Skull className="mx-auto h-8 w-8 text-rose-400" strokeWidth={1.5} />
          <h3 className="font-semibold text-rose-200">
            Bầy Sói Bị Nhiễm Bệnh!
          </h3>
          <p className="text-xs text-slate-300">
            Đêm trước các bạn đã cắn trúng Người Bệnh, nên đêm nay không thể giết ai.
          </p>
        </div>
      );
    }

    const handleSelectPrimary = (id: string) => {
      setWolfPrimary(id);
      setWolfSecondary(null);
      void onSubmitWolf(id, null, false);
    };

    const handleSelectSecondary = (id: string) => {
      const nextSec = wolfSecondary === id ? null : id;
      setWolfSecondary(nextSec);
      if (wolfPrimary) {
        void onSubmitWolf(wolfPrimary, nextSec, false);
      }
    };

    return (
      <div className="rounded-2xl border border-rose-500/50 bg-rose-950/25 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-rose-200 font-semibold">
            <Skull className="h-5 w-5 text-rose-400" strokeWidth={1.5} />
            <span>
              {isBigBadWolfAlive
                ? 'Sói Đầu Đàn & Bầy Sói — Chọn 1 hoặc 2 Người Kề Nhau'
                : 'Bầy Ma Sói — Chọn Con Mồi Đêm Nay'}
            </span>
          </div>
        </div>

        <p className="rounded-lg border border-rose-500/25 bg-rose-950/40 px-3 py-1.5 text-[11px] text-rose-200/90">
          {gameState.settings.allowWolfSelfBite
            ? '🎭 Mẹo chiến thuật: Bầy Sói có thể tự cắn chính mình hoặc đồng đội 🐺 để lừa Phù Thuỷ / Bảo Vệ dùng quyền cứu!'
            : 'Phòng này chỉ cho phép cắn phe Dân (đang tắt tự cắn Sói).'}
        </p>

        {/* Live Pack Votes */}
        {Object.keys(gameState.wolfTargetVotes).length > 0 && (
          <div className="rounded-xl bg-slate-950/70 px-3 py-2 text-[11px] text-rose-200 space-y-1">
            {Object.entries(gameState.wolfTargetVotes).map(([wId, v]) => {
              const wName = gameState.players.find((p) => p.id === wId)?.name ?? 'Sói';
              const p1 = gameState.players.find((p) => p.id === v.primaryId)?.name ?? '?';
              const p2 = v.secondaryId
                ? gameState.players.find((p) => p.id === v.secondaryId)?.name
                : null;
              return (
                <div key={wId}>
                  🐺 <span className="font-semibold">{wName}</span> nhắm:{' '}
                  <span className="text-amber-300 font-semibold">
                    {p1}
                    {p2 ? ` + ${p2}` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {alivePlayers.map((p) => {
            const isPrimary = wolfPrimary === p.id;
            const isSecondary = wolfSecondary === p.id;
            const isFellowWolf = WOLF_ROLES.has(p.revealedRole ?? 'VILLAGER');
            const blockedSelfBite = !gameState.settings.allowWolfSelfBite && isFellowWolf;
            const canPickAsSecondary =
              !blockedSelfBite &&
              isBigBadWolfAlive &&
              wolfPrimary !== null &&
              adjacentToPrimary.has(p.id);

            return (
              <div key={p.id} className="flex flex-col gap-1">
                <button
                  type="button"
                  disabled={blockedSelfBite}
                  onClick={() => handleSelectPrimary(p.id)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all disabled:opacity-35 disabled:cursor-not-allowed ${
                    isPrimary
                      ? 'border-rose-400 bg-rose-600/40 text-white'
                      : isSecondary
                        ? 'border-amber-400 bg-amber-600/30 text-amber-100'
                        : isFellowWolf
                          ? 'border-rose-900/70 bg-rose-950/40 text-rose-200 hover:border-rose-400/70'
                          : 'border-slate-700 bg-slate-900/80 text-slate-200 hover:border-rose-400/60'
                  }`}
                >
                  {p.seatIndex + 1}. {p.name}{' '}
                  {p.id === playerId ? '(Bạn 🐺)' : isFellowWolf ? '(Sói 🐺)' : ''}
                </button>
                {canPickAsSecondary && (
                  <button
                    type="button"
                    onClick={() => handleSelectSecondary(p.id)}
                    className={`rounded-lg px-2 py-1 text-[10px] font-bold transition-colors ${
                      isSecondary
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/35'
                    }`}
                  >
                    {isSecondary ? '✓ Đã chọn kèm' : '+ Cắn kèm (kề bên)'}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          disabled={!wolfPrimary || me.hasActedThisPhase}
          onClick={() =>
            wolfPrimary && void onSubmitWolf(wolfPrimary, wolfSecondary, true)
          }
          className="w-full rounded-xl bg-rose-600 py-2.5 text-sm font-bold text-white hover:bg-rose-500 disabled:opacity-40 transition-colors"
        >
          {me.hasActedThisPhase
            ? 'Đã chốt mục tiêu — Chờ các Sói khác...'
            : 'Chốt Con Mồi Đêm Nay'}
        </button>
      </div>
    );
  }

  // NIGHT: WITCH
  if (gameState.phase === 'NIGHT_WITCH') {
    if (!me?.isAlive || priv?.currentRole !== 'WITCH') {
      return renderNightWait('Phù Thuỷ');
    }
    const attacked = priv.wolfAttackedTargetsTonight;
    return (
      <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/20 p-4 space-y-4">
        <div className="flex items-center gap-2 text-emerald-200 font-semibold">
          <FlaskConical className="h-5 w-5 text-emerald-400" strokeWidth={1.5} />
          <span>Phù Thuỷ Thức Dậy</span>
        </div>

        {/* Heal Potion */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
          <p className="text-xs font-semibold text-emerald-300">
            1. Bình Thuốc Cứu ({priv.witchHealAvailable ? 'Còn 1 bình' : 'Đã hết'})
          </p>
          {!priv.witchHealAvailable ? (
            <p className="text-xs text-slate-500">Bạn đã sử dụng bình cứu trước đó.</p>
          ) : attacked.length === 0 ? (
            <p className="text-xs text-slate-400">
              Đêm nay chưa có ai bị Ma Sói giết chết (hoặc đã được Bảo Vệ cứu).
            </p>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-rose-200">
                Đêm nay bị Sói cắn:{' '}
                <span className="font-bold">
                  {attacked.map((a) => a.name).join(', ')}
                </span>
              </p>
              <div className="flex flex-wrap gap-2">
                {attacked.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setWitchHealId((prev) => (prev === t.id ? null : t.id))
                    }
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                      witchHealId === t.id
                        ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    {witchHealId === t.id ? `✓ Cứu ${t.name}` : `Cứu ${t.name}`}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Poison Potion */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
          <p className="text-xs font-semibold text-purple-300">
            2. Bình Thuốc Độc ({priv.witchKillAvailable ? 'Còn 1 bình' : 'Đã hết'})
          </p>
          {!priv.witchKillAvailable ? (
            <p className="text-xs text-slate-500">Bạn đã sử dụng bình độc trước đó.</p>
          ) : (
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {alivePlayers.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    setWitchKillId((prev) => (prev === p.id ? null : p.id))
                  }
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                    witchKillId === p.id
                      ? 'border-purple-400 bg-purple-500/30 text-purple-100'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-purple-400/50'
                  }`}
                >
                  {witchKillId === p.id ? `☠ Độc ${p.name}` : p.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => void onSubmitWitch(witchHealId, witchKillId)}
          className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400"
        >
          {witchHealId || witchKillId ? 'Xác Nhận Dùng Thuốc' : 'Không Dùng Gì & Nhắm Mắt'}
        </button>
      </div>
    );
  }

  // NIGHT: SEER
  if (gameState.phase === 'NIGHT_SEER') {
    if (!me?.isAlive || priv?.currentRole !== 'SEER') {
      return renderNightWait('Tiên Tri');
    }
    const latestCheck =
      priv.lastSeerCheck && priv.lastSeerCheck.night === gameState.roundNumber
        ? priv.lastSeerCheck
        : null;

    return (
      <div className="rounded-2xl border border-cyan-500/40 bg-cyan-950/20 p-4 space-y-3">
        <div className="flex items-center gap-2 text-cyan-200 font-semibold">
          <Eye className="h-5 w-5 text-cyan-400" strokeWidth={1.5} />
          <span>Tiên Tri Thức Dậy — Chọn 1 Người Để Soi Phe</span>
        </div>

        {latestCheck ? (
          <div className="rounded-xl border border-cyan-400/50 bg-slate-950/80 p-4 text-center space-y-2">
            <p className="text-xs text-slate-400">Kết quả soi của đêm nay:</p>
            <p className="text-lg font-bold text-white">{latestCheck.targetName}</p>
            <p
              className={`text-xl font-extrabold ${
                latestCheck.isWolf ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {latestCheck.isWolf ? '🐺 LÀ SÓI!' : '🧑‍🌾 LÀ NGƯỜI!'}
            </p>
            <button
              type="button"
              onClick={onFinishSeerEarly}
              className="mt-2 rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
            >
              Đã Ghi Nhớ & Nhắm Mắt
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {alivePlayers
              .filter((p) => p.id !== playerId)
              .map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void onSubmitSeer(p.id)}
                  className="rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2.5 text-xs font-semibold text-slate-100 hover:border-cyan-400 hover:bg-cyan-500/20 transition-colors"
                >
                  Soi {p.name}
                </button>
              ))}
          </div>
        )}
      </div>
    );
  }

  // NIGHT: SPELLCASTER
  if (gameState.phase === 'NIGHT_SPELLCASTER') {
    if (!me?.isAlive || priv?.currentRole !== 'SPELLCASTER') {
      return renderNightWait('Người Phù Phép');
    }
    return (
      <div className="rounded-2xl border border-violet-500/40 bg-violet-950/20 p-4 space-y-3">
        <div className="flex items-center gap-2 text-violet-200 font-semibold">
          <VolumeX className="h-5 w-5 text-violet-400" strokeWidth={1.5} />
          <span>Người Phù Phép — Chọn 1 Người Bị Câm Ngày Mai</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {alivePlayers.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => void onSubmitSpellcaster(p.id)}
              className="rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2.5 text-xs font-semibold text-slate-100 hover:border-violet-400 hover:bg-violet-500/20 transition-colors"
            >
              Khóa Miệng {p.name}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // NIGHT: DRUNK (NIGHT 3)
  if (gameState.phase === 'NIGHT_DRUNK') {
    if (!me?.isAlive || (priv?.originalRole !== 'DRUNK' && priv?.currentRole !== 'DRUNK')) {
      return renderNightWait('Say Xỉn');
    }
    const revealedRole = priv && priv.currentRole !== 'DRUNK' ? ROLES[priv.currentRole] : null;
    return (
      <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-3 text-center">
        <div className="flex items-center justify-center gap-2 text-amber-200 font-semibold">
          <Beer className="h-5 w-5 text-amber-400" strokeWidth={1.5} />
          <span>Say Xỉn Đã Tỉnh Rượu — Chọn 1 Trong 3 Lá Bài Bí Ẩn!</span>
        </div>
        <p className="text-xs text-slate-300">
          Trong 3 lá úp này có: 1 Ma Sói, 1 Dân Làng và 1 Chức Năng ngẫu nhiên.
        </p>

        {revealedRole ? (
          <motion.div
            initial={{ rotateY: 90, scale: 0.9, opacity: 0 }}
            animate={{ rotateY: 0, scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 200 }}
            className="mx-auto max-w-xs rounded-xl border border-amber-400 bg-slate-950/90 p-4 space-y-2 shadow-2xl"
          >
            <img
              src={`/cards/${revealedRole.imageFile}`}
              alt={revealedRole.nameVi}
              className="mx-auto h-36 w-24 rounded-lg object-cover border border-amber-400/50"
            />
            <p className="text-sm font-bold text-amber-200">
              Bạn đã bốc trúng: {revealedRole.nameVi}!
            </p>
            <p className="text-xs text-slate-300">{revealedRole.descriptionVi}</p>
          </motion.div>
        ) : (
          <div className="grid grid-cols-3 gap-3 max-w-md mx-auto pt-2">
            {[0, 1, 2].map((idx) => (
              <motion.button
                key={idx}
                type="button"
                whileHover={{ y: -6, scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                disabled={drunkJustPicked !== null}
                onClick={() => {
                  setDrunkJustPicked(idx);
                  void onSubmitDrunkPick(idx);
                }}
                className="flex h-36 flex-col items-center justify-center rounded-xl border-2 border-amber-500/50 bg-[radial-gradient(circle_at_center,_#3b0764_0%,_#0f172a_80%)] text-amber-200 shadow-xl hover:border-amber-300 transition-colors"
              >
                <span className="font-display text-3xl font-bold text-rose-400">?</span>
                <span className="mt-1.5 font-display text-[11px] tracking-widest">
                  LÁ #{idx + 1}
                </span>
              </motion.button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // HUNTER SHOT
  if (gameState.phase === 'HUNTER_SHOT') {
    const isMyShot = gameState.hunterPendingPlayerId === playerId;
    const hunterName =
      gameState.players.find((p) => p.id === gameState.hunterPendingPlayerId)?.name ??
      'Thợ Săn';

    if (!isMyShot) {
      return (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-5 text-center">
          <Crosshair className="mx-auto h-8 w-8 text-rose-400 animate-spin" strokeWidth={1.5} />
          <h3 className="mt-2 font-semibold text-rose-200">
            Thợ Săn {hunterName} Đang Nhắm Bắn!
          </h3>
          <p className="text-xs text-slate-400">
            Trước khi chết, Thợ Săn được kéo theo 1 người chơi khác...
          </p>
        </div>
      );
    }

    return (
      <div className="rounded-2xl border border-rose-500 bg-rose-950/40 p-4 space-y-3">
        <div className="flex items-center gap-2 text-rose-200 font-bold">
          <Crosshair className="h-5 w-5 text-rose-400" strokeWidth={1.75} />
          <span>Bạn Đã Chết! Chọn 1 Người Để Bắn Hạ Ngay Lập Tức</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {alivePlayers.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => void onSubmitHunterShot(p.id)}
              className="rounded-xl border border-rose-500/50 bg-slate-900 px-3 py-2.5 text-xs font-bold text-rose-100 hover:bg-rose-600 hover:text-white transition-colors"
            >
              🔫 Bắn {p.name}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void onSubmitHunterShot(null)}
          className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2 text-xs text-slate-300 hover:bg-slate-800"
        >
          Hạ Súng (Không Bắn Ai)
        </button>
      </div>
    );
  }

  // DAWN RESULT
  if (gameState.phase === 'DAWN_RESULT') {
    return (
      <div className="rounded-2xl border border-amber-500/40 bg-amber-950/25 p-5 text-center space-y-2">
        <Sun className="mx-auto h-9 w-9 text-amber-300" strokeWidth={1.5} />
        <h3 className="font-display text-lg font-bold text-amber-100">
          Bình Minh Ngày {gameState.roundNumber}
        </h3>
        <p className="text-sm text-slate-200">
          {gameState.latestNarration?.text}
        </p>
      </div>
    );
  }

  // DAY DISCUSSION
  if (gameState.phase === 'DAY_DISCUSSION') {
    return (
      <div className="rounded-2xl border border-amber-500/35 bg-amber-950/20 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-amber-200 font-semibold text-sm">
            <Sun className="h-4 w-4 text-amber-300" strokeWidth={1.5} />
            <span>Thảo Luận Ban Ngày (Ngày {gameState.roundNumber})</span>
          </div>
          <p className="mt-0.5 text-xs text-slate-300">
            {me?.isMutedToday
              ? 'Bạn bị câm lặng hôm nay — chỉ có thể lắng nghe và bỏ phiếu.'
              : gameState.settings.playMode === 'IRL_VOICE'
                ? 'Thảo luận trực tiếp bên ngoài để tìm ra Ma Sói!'
                : 'Dùng khung Chat Làng để tranh luận và vạch mặt Sói!'}
          </p>
        </div>

        {me?.isAlive && (
          <button
            type="button"
            disabled={me.hasActedThisPhase}
            onClick={onVoteSkipDiscussion}
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {me.hasActedThisPhase
              ? 'Đã sẵn sàng bỏ phiếu'
              : 'Chuyển Sang Bỏ Phiếu'}
          </button>
        )}
      </div>
    );
  }

  // DAY VOTE
  if (gameState.phase === 'DAY_VOTE') {
    if (!me?.isAlive) {
      return (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-center text-xs text-slate-400">
          Dân làng đang bỏ phiếu chọn người lên giàn... (Người đã chết không thể bỏ phiếu)
        </div>
      );
    }

    return (
      <div className="rounded-2xl border border-amber-500/40 bg-slate-900/85 p-4 space-y-3">
        <div className="flex items-center gap-2 text-amber-200 font-semibold text-sm">
          <Vote className="h-4 w-4 text-amber-400" strokeWidth={1.5} />
          <span>Bỏ Phiếu Nghi Ngờ — Chọn 1 Người Lên Giàn</span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {alivePlayers.map((p) => {
            const selected = me.votedTargetId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => void onSubmitDayVote(p.id)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                  selected
                    ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                    : 'border-slate-700 bg-slate-950/70 text-slate-200 hover:border-amber-400/50'
                }`}
              >
                {p.name}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void onSubmitDayVote('SKIP')}
          className={`w-full rounded-xl border py-2 text-xs font-semibold ${
            me.votedTargetId === 'SKIP'
              ? 'border-sky-400 bg-sky-500/20 text-sky-100'
              : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
          }`}
        >
          Bỏ Qua (Không Treo Ai Hôm Nay)
        </button>
      </div>
    );
  }

  // DAY TRIAL
  if (gameState.phase === 'DAY_TRIAL' && gameState.trial) {
    const isAccused = gameState.trial.accusedId === playerId;
    const isPacifist = priv?.currentRole === 'PACIFIST';

    return (
      <div className="rounded-2xl border border-rose-500/50 bg-rose-950/25 p-4 space-y-3 text-center">
        <h3 className="font-display text-lg font-bold text-rose-200">
          Phiên Xét Xử: {gameState.trial.accusedName} Lên Giàn!
        </h3>

        {!me?.isAlive ? (
          <p className="text-xs text-slate-400">
            Cả làng đang phán quyết Sống hay Chết...
          </p>
        ) : isAccused ? (
          <p className="text-xs text-amber-200">
            Bạn đang đứng trên giàn treo! Hãy biện hộ cho sự vô tội của mình.
          </p>
        ) : isPacifist ? (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-3 text-xs text-emerald-200">
            🕊️ Là <span className="font-bold">Người Tốt</span>, phiếu bầu của bạn tự động luôn là <span className="font-bold">Sống (Tha)</span>!
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => void onSubmitTrialVote('HANG')}
              className={`rounded-xl border py-3 text-sm font-bold transition-all ${
                me.trialVote === 'HANG'
                  ? 'border-rose-400 bg-rose-600 text-white'
                  : 'border-rose-500/40 bg-rose-950/50 text-rose-200 hover:bg-rose-600/40'
              }`}
            >
              💀 Treo Cổ
            </button>
            <button
              type="button"
              onClick={() => void onSubmitTrialVote('SAVE')}
              className={`rounded-xl border py-3 text-sm font-bold transition-all ${
                me.trialVote === 'SAVE'
                  ? 'border-emerald-400 bg-emerald-600 text-white'
                  : 'border-emerald-500/40 bg-emerald-950/50 text-emerald-200 hover:bg-emerald-600/40'
              }`}
            >
              💚 Tha (Sống)
            </button>
          </div>
        )}
      </div>
    );
  }

  // GAME OVER
  if (gameState.phase === 'GAME_OVER') {
    const winTitle =
      gameState.winner === 'VILLAGER'
        ? 'PHE DÂN LÀNG CHIẾN THẮNG!'
        : gameState.winner === 'WEREWOLF'
          ? 'PHE MA SÓI CHIẾN THẮNG!'
          : 'CẶP ĐÔI CHIẾN THẮNG!';

    return (
      <div className="rounded-2xl border border-amber-400/50 bg-gradient-to-b from-amber-950/40 to-slate-900 p-5 space-y-4">
        <div className="text-center">
          <Trophy className="mx-auto h-10 w-10 text-amber-300" strokeWidth={1.5} />
          <h2 className="mt-2 font-display text-2xl font-extrabold text-amber-200">
            {winTitle}
          </h2>
          <p className="mt-1 text-sm text-slate-200">{gameState.winReason}</p>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {gameState.endGameReveals?.map((r) => {
            const role = ROLES[r.finalRole];
            return (
              <div
                key={r.id}
                className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/75 p-2"
              >
                <img
                  src={`/cards/${role.imageFile}`}
                  alt={role.nameVi}
                  className="h-12 w-9 rounded object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-white">
                    {r.name} {r.isLover ? '💘' : ''} {!r.isAlive ? '💀' : '✨'}
                  </p>
                  <p className="text-[11px] text-amber-300">
                    {role.nameVi}
                    {r.originalRole !== r.finalRole
                      ? ` (ban đầu: ${ROLES[r.originalRole].nameVi})`
                      : ''}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {me?.isHost && (
          <button
            type="button"
            onClick={() => void onReturnToLobby()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            Chơi Ván Mới (Về Phòng Chờ)
          </button>
        )}
      </div>
    );
  }

  return null;
}
