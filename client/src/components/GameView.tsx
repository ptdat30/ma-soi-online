import { useEffect, useState } from 'react';
import {
  Moon,
  Sun,
  Clock,
  Eye,
  EyeOff,
  Skull,
  VolumeX,
  Volume2,
  Heart,
  Crown,
  SkipForward,
  BookOpen,
  RotateCcw,
} from 'lucide-react';
import { ROLES, WOLF_ROLES } from '../../../shared/src/roles';
import type { GameStateSnapshot, WerewordsTokenType } from '../../../shared/src/types';
import { useNarratorVoice } from '../hooks/useNarratorVoice';
import { ActionPanel } from './ActionPanel';
import { ChatPanel } from './ChatPanel';
import {
  AtmosphereBackground,
  FlipRoleCard,
  PhaseTransitionSplash,
} from './AtmosphereEffects';

interface GameViewProps {
  gameState: GameStateSnapshot;
  playerId: string;
  lastError: string | null;
  onConfirmRoleViewed: () => void;
  onHostAdvancePhase: () => Promise<{ ok: boolean }>;
  onReturnToLobby: () => Promise<{ ok: boolean }>;
  onSubmitCupid: (a: string, b: string) => Promise<{ ok: boolean }>;
  onSubmitBodyguard: (t: string) => Promise<{ ok: boolean }>;
  onSubmitWolf: (p: string, s?: string | null, confirm?: boolean) => Promise<{ ok: boolean }>;
  onSubmitWitch: (healId: string | null, killId: string | null) => Promise<{ ok: boolean }>;
  onSubmitSeer: (t: string) => Promise<{ ok: boolean }>;
  onFinishSeerEarly: () => void;
  onConfirmOneNightWolf: () => Promise<{ ok: boolean }>;
  onSubmitOneNightWolfPeek: (centerIndex: number) => Promise<{ ok: boolean }>;
  onSubmitOneNightSeerCenter: (indexA: number, indexB: number) => Promise<{ ok: boolean }>;
  onSkipNerfSeer: () => Promise<{ ok: boolean }>;
  onSubmitRobber: (targetId: string) => Promise<{ ok: boolean }>;
  onSubmitTroublemaker: (targetAId: string, targetBId: string) => Promise<{ ok: boolean }>;
  onSubmitWerewordsToken: (type: WerewordsTokenType, note?: string) => Promise<{ ok: boolean }>;
  onSubmitWerewordsGuessed: () => Promise<{ ok: boolean }>;
  onSubmitWerewordsWolfGuess: (targetId: string) => Promise<{ ok: boolean }>;
  onSubmitSpellcaster: (t: string) => Promise<{ ok: boolean }>;
  onSubmitDrunkPick: (idx: number) => Promise<{ ok: boolean }>;
  onSubmitHunterShot: (t: string | null) => Promise<{ ok: boolean }>;
  onVoteSkipDiscussion: () => void;
  onSubmitDayVote: (t: string | 'SKIP') => Promise<{ ok: boolean }>;
  onSubmitTrialVote: (v: 'HANG' | 'SAVE') => Promise<{ ok: boolean }>;
  onSendChat: (ch: 'PUBLIC' | 'WOLF' | 'GHOST', content: string) => Promise<{ ok: boolean }>;
  onOpenGuide: () => void;
}

export function GameView(props: GameViewProps) {
  const { gameState, playerId, lastError } = props;
  const me = gameState.players.find((p) => p.id === playerId);
  const priv = gameState.privateState;
  const isHost = Boolean(me?.isHost);
  const canVotePhaseSkip =
    gameState.phase !== 'GAME_OVER' &&
    gameState.phase !== 'LOBBY' &&
    (gameState.phase === 'ROLE_REVEAL' || Boolean(me?.isAlive));
  const phaseSkip = gameState.phaseSkip;
  const hasVotedPhaseSkip = phaseSkip.votedPlayerIds.includes(playerId);

  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [peekCard, setPeekCard] = useState(false);
  const [localVoiceOn, setLocalVoiceOn] = useState(
    gameState.settings.enableVoiceNarration,
  );

  useNarratorVoice(
    gameState.latestNarration,
    localVoiceOn,
    isHost,
  );

  useEffect(() => {
    const updateClock = () => {
      if (!gameState.phaseDeadline) {
        setSecondsLeft(0);
        return;
      }
      const diff = Math.max(
        0,
        Math.ceil((gameState.phaseDeadline - Date.now()) / 1000),
      );
      setSecondsLeft(diff);
    };
    updateClock();
    const id = setInterval(updateClock, 500);
    return () => clearInterval(id);
  }, [gameState.phaseDeadline]);

  const isNight = gameState.phase.startsWith('NIGHT_');
  const myRoleDef = priv ? ROLES[priv.currentRole] : null;

  const phaseTitle = (() => {
    switch (gameState.phase) {
      case 'ROLE_REVEAL':
        return 'Phát Bài Nhân Vật';
      case 'NIGHT_CUPID':
        return `Đêm ${gameState.roundNumber} • Cupid`;
      case 'NIGHT_BODYGUARD':
        return `Đêm ${gameState.roundNumber} • Bảo Vệ`;
      case 'NIGHT_WOLF':
        return `Đêm ${gameState.roundNumber} • Ma Sói`;
      case 'NIGHT_WITCH':
        return `Đêm ${gameState.roundNumber} • Phù Thuỷ`;
      case 'NIGHT_SEER':
        return `Đêm ${gameState.roundNumber} • Tiên Tri`;
      case 'NIGHT_ROBBER':
        return 'Một Đêm • Kẻ Trộm';
      case 'NIGHT_TROUBLEMAKER':
        return 'Một Đêm • Kẻ Phá Rối';
      case 'NIGHT_SPELLCASTER':
        return `Đêm ${gameState.roundNumber} • Người Phù Phép`;
      case 'NIGHT_DRUNK':
        return `Đêm ${gameState.roundNumber} • Say Xỉn`;
      case 'DAWN_RESULT':
        return `Bình Minh Ngày ${gameState.roundNumber}`;
      case 'HUNTER_SHOT':
        return 'Thợ Săn Nổ Súng';
      case 'DAY_DISCUSSION':
        return gameState.settings.gameVariant === 'ONE_NIGHT'
          ? 'Một Đêm • Tranh Luận'
          : `Thảo Luận • Ngày ${gameState.roundNumber}`;
      case 'DAY_VOTE':
        return `Bỏ Phiếu • Ngày ${gameState.roundNumber}`;
      case 'ONE_NIGHT_VOTE':
        return 'Một Đêm • Bỏ Phiếu Quyết Định';
      case 'DAY_TRIAL':
        return `Xét Xử • Ngày ${gameState.roundNumber}`;
      case 'WEREWORDS_PLAY':
        return 'Ma Sói Đoán Từ • Hỏi Đáp';
      case 'WEREWORDS_WOLF_GUESS':
        return 'Ma Sói Đoán Từ • Chỉ Điểm Tiên Tri';
      case 'WEREWORDS_VOTE':
        return 'Ma Sói Đoán Từ • Truy Tìm Sói';
      case 'GAME_OVER':
        return 'Kết Thúc Ván Đấu';
      default:
        return 'Ma Sói';
    }
  })();

  return (
    <div
      className={`relative min-h-screen overflow-hidden transition-colors duration-700 px-3 py-4 sm:px-6 ${
        isNight
          ? 'bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-rose-950/35 via-indigo-950/80 to-black'
          : gameState.phase === 'GAME_OVER'
            ? 'bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-amber-950/60 via-slate-950 to-black'
            : 'bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-amber-900/30 via-slate-950 to-black'
      }`}
    >
      <AtmosphereBackground
        mode={
          isNight
            ? 'NIGHT'
            : gameState.phase === 'GAME_OVER'
              ? 'BLOOD'
              : 'DAY'
        }
      />
      <PhaseTransitionSplash
        phase={gameState.phase}
        roundNumber={gameState.roundNumber}
        narrationText={gameState.latestNarration?.text}
      />
      <div className="relative z-10 mx-auto max-w-6xl space-y-4">
        {/* Top Phase & Moderator Controls */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/90 bg-slate-900/80 px-4 py-3 backdrop-blur">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                isNight
                  ? 'border-indigo-500/40 bg-indigo-950 text-indigo-300'
                  : 'border-amber-500/40 bg-amber-950 text-amber-300'
              }`}
            >
              {isNight ? (
                <Moon className="h-5 w-5" strokeWidth={1.5} />
              ) : (
                <Sun className="h-5 w-5" strokeWidth={1.5} />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-base sm:text-lg font-bold text-white">
                  {phaseTitle}
                </h1>
                <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                  #{gameState.roomCode}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {gameState.settings.playMode === 'IRL_VOICE'
                  ? 'Chế độ Quản Trò Thực Tế'
                  : 'Chế độ Im Lặng Chơi Online'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {gameState.phaseDeadline && (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-sm font-bold text-amber-300">
                <Clock className="h-4 w-4" strokeWidth={1.5} />
                {secondsLeft}s
              </div>
            )}

            <button
              type="button"
              onClick={() => setLocalVoiceOn((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                localVoiceOn
                  ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-200'
                  : 'border-slate-700 bg-slate-800 text-slate-400'
              }`}
              title="Bật/tắt âm thanh Quản Trò"
            >
              {localVoiceOn ? (
                <Volume2 className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <VolumeX className="h-4 w-4" strokeWidth={1.5} />
              )}
              <span className="hidden sm:inline">Âm Thanh</span>
            </button>

            <button
              type="button"
              onClick={props.onOpenGuide}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:text-amber-200"
            >
              <BookOpen className="h-4 w-4" strokeWidth={1.5} />
              <span className="hidden sm:inline">Luật</span>
            </button>

            {canVotePhaseSkip && (
              <button
                type="button"
                disabled={hasVotedPhaseSkip}
                onClick={() => void props.onHostAdvancePhase()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-60"
                title={`Cần đa số (>50%: ${phaseSkip.requiredCount}/${phaseSkip.eligibleCount} người) đồng ý mới qua lượt`}
              >
                <SkipForward className="h-3.5 w-3.5" strokeWidth={1.75} />
                {hasVotedPhaseSkip
                  ? `Đã Bỏ Phiếu Qua (${phaseSkip.votedPlayerIds.length}/${phaseSkip.requiredCount})`
                  : `Qua Lượt (${phaseSkip.votedPlayerIds.length}/${phaseSkip.requiredCount})`}
              </button>
            )}

            {isHost && (
              <button
                type="button"
                onClick={() => void props.onReturnToLobby()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-1.5 text-xs text-rose-200 hover:bg-rose-900/50"
                title="Kết thúc và quay về phòng chờ"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            )}
          </div>
        </header>

        {/* Latest Moderator Narration Banner */}
        {gameState.latestNarration && (
          <div className="rounded-xl border border-indigo-500/30 bg-slate-900/85 px-4 py-2.5 text-center text-xs sm:text-sm font-medium text-amber-100 shadow-md">
            🎙️ <span className="text-amber-300 font-bold">Quản Trò:</span>{' '}
            {gameState.latestNarration.text}
          </div>
        )}

        {lastError && (
          <div className="rounded-xl border border-rose-500/50 bg-rose-950/60 px-4 py-2.5 text-xs text-rose-200">
            {lastError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* LEFT: Secret Identity Card + Players Ring */}
          <div className="space-y-4 lg:col-span-5">
            {/* Secret Card Peek Widget */}
            {myRoleDef && priv && (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-300">
                      Bài Bí Mật Của Bạn
                    </span>
                    {!me?.isAlive && (
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                        Đã Chết
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPeekCard((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-amber-200 hover:border-amber-400/50"
                  >
                    {peekCard ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" strokeWidth={1.5} />
                        Ẩn Bài
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
                        Soi Bài
                      </>
                    )}
                  </button>
                </div>

                {peekCard ? (
                  <div className="mt-3 flex flex-col sm:flex-row items-center sm:items-start gap-3 rounded-xl border border-amber-500/30 bg-slate-950/85 p-3">
                    <FlipRoleCard
                      imageFile={myRoleDef.imageFile}
                      roleId={myRoleDef.id}
                      nameVi={myRoleDef.nameVi}
                      isFlipped={peekCard}
                      onToggle={() => setPeekCard((v) => !v)}
                    />
                    <div className="space-y-1 text-xs flex-1">
                      <p className="font-display font-bold text-base text-amber-200">
                        {myRoleDef.nameVi}
                      </p>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {myRoleDef.descriptionVi}
                      </p>
                      {priv.werewordsSecretWord && (
                        <p className="pt-1 font-bold text-amber-300">
                          🔑 Từ khóa bí mật: <span className="underline">{priv.werewordsSecretWord}</span>
                        </p>
                      )}
                      {priv.oneNightActionInfo && (
                        <p className="pt-1 text-[11px] font-semibold text-emerald-300">
                          🌙 {priv.oneNightActionInfo}
                        </p>
                      )}
                      {priv.loverPartnerName && (
                        <p className="pt-1 font-semibold text-pink-300 flex items-center gap-1">
                          <Heart className="h-3.5 w-3.5 fill-pink-400" strokeWidth={1.5} />
                          Người yêu của bạn: {priv.loverPartnerName}
                        </p>
                      )}
                      {priv.isCursedConverted && (
                        <p className="text-[11px] font-semibold text-rose-300">
                          ⚡ Bạn đã bị cắn và biến thành Ma Sói!
                        </p>
                      )}
                      {priv.seerHistory.length > 0 && (
                        <div className="pt-1 text-[11px] text-cyan-300">
                          Đã soi:{' '}
                          {priv.seerHistory
                            .map((h) => `${h.targetName} (${h.isWolf ? 'Sói' : 'Người'})`)
                            .join(', ')}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setPeekCard(true)}
                      className="h-14 w-10 shrink-0 rounded-lg border border-amber-500/40 bg-[radial-gradient(circle_at_center,_#3b0764_0%,_#0f172a_80%)] flex items-center justify-center hover:border-amber-300 transition-colors"
                      title="Bấm để lật bài"
                    >
                      <Moon className="h-4 w-4 text-rose-400" strokeWidth={1.5} />
                    </button>
                    <p className="text-[11px] text-slate-400">
                      Đang úp bài để tránh người ngồi cạnh nhìn trộm. Bấm lá bài hoặc &quot;Soi Bài&quot; để lật xem.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Players Table Grid */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5">
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Ngôi Làng ({gameState.players.filter((p) => p.isAlive).length}/
                  {gameState.players.length} còn sống)
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {gameState.players.map((p) => {
                  const isMe = p.id === playerId;
                  const revealedDef = p.revealedRole ? ROLES[p.revealedRole] : null;
                  const isKnownWolf = Boolean(
                    p.revealedRole && WOLF_ROLES.has(p.revealedRole),
                  );

                  return (
                    <div
                      key={p.id}
                      className={`relative rounded-xl border p-2.5 transition-all ${
                        !p.isAlive
                          ? 'border-slate-800/60 bg-slate-950/50 opacity-50 grayscale-[40%]'
                          : p.isMutedToday
                            ? 'border-violet-500/60 bg-violet-950/30 shadow-md shadow-violet-950/40'
                            : isKnownWolf
                              ? 'border-rose-500/60 bg-rose-950/30 shadow-md shadow-rose-950/40'
                              : isMe
                                ? 'border-amber-500/55 bg-amber-500/10 shadow-md shadow-amber-950/30'
                                : 'border-slate-800 bg-slate-950/75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-xs font-bold text-slate-100">
                          {p.seatIndex + 1}. {p.name} {isMe ? '(Bạn)' : ''}
                        </span>
                        {!p.isAlive ? (
                          <Skull className="h-3.5 w-3.5 shrink-0 text-rose-400" strokeWidth={1.5} />
                        ) : p.isMutedToday ? (
                          <span
                            title="Bị Người Phù Phép làm câm hôm nay"
                            className="inline-flex items-center rounded bg-violet-500/25 px-1 py-0.5 text-[10px] text-violet-200"
                          >
                            <VolumeX className="h-3 w-3" strokeWidth={1.5} />
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
                        {revealedDef && (
                          <span
                            className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-semibold ${
                              isKnownWolf
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-amber-500/20 text-amber-200'
                            }`}
                          >
                            {p.revealedRole === 'PRINCE' && (
                              <Crown className="h-2.5 w-2.5" strokeWidth={1.5} />
                            )}
                            {revealedDef.nameVi}
                          </span>
                        )}
                        {priv?.loverPartnerId === p.id && (
                          <span className="rounded bg-pink-500/20 px-1.5 py-0.5 text-pink-300">
                            💘 Cặp Đôi
                          </span>
                        )}
                        {p.votedTargetId && (
                          <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-sky-200">
                            Phiếu:{' '}
                            {p.votedTargetId === 'SKIP'
                              ? 'Bỏ qua'
                              : gameState.players.find((x) => x.id === p.votedTargetId)
                                  ?.name ?? '?'}
                          </span>
                        )}
                        {p.deathReason && (
                          <span className="text-slate-400 line-clamp-1">
                            {p.deathReason}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* RIGHT: Interactive Action Panel + Chat / Moderator Log */}
          <div className="space-y-4 lg:col-span-7">
            <ActionPanel
              gameState={gameState}
              playerId={playerId}
              onConfirmRoleViewed={props.onConfirmRoleViewed}
              onSubmitCupid={props.onSubmitCupid}
              onSubmitBodyguard={props.onSubmitBodyguard}
              onSubmitWolf={props.onSubmitWolf}
              onSubmitWitch={props.onSubmitWitch}
              onSubmitSeer={props.onSubmitSeer}
              onFinishSeerEarly={props.onFinishSeerEarly}
              onConfirmOneNightWolf={props.onConfirmOneNightWolf}
              onSubmitOneNightWolfPeek={props.onSubmitOneNightWolfPeek}
              onSubmitOneNightSeerCenter={props.onSubmitOneNightSeerCenter}
              onSkipNerfSeer={props.onSkipNerfSeer}
              onSubmitRobber={props.onSubmitRobber}
              onSubmitTroublemaker={props.onSubmitTroublemaker}
              onSubmitWerewordsToken={props.onSubmitWerewordsToken}
              onSubmitWerewordsGuessed={props.onSubmitWerewordsGuessed}
              onSubmitWerewordsWolfGuess={props.onSubmitWerewordsWolfGuess}
              onSubmitSpellcaster={props.onSubmitSpellcaster}
              onSubmitDrunkPick={props.onSubmitDrunkPick}
              onSubmitHunterShot={props.onSubmitHunterShot}
              onVoteSkipDiscussion={props.onVoteSkipDiscussion}
              onVoteSkipPhase={() => void props.onHostAdvancePhase()}
              onSubmitDayVote={props.onSubmitDayVote}
              onSubmitTrialVote={props.onSubmitTrialVote}
              onReturnToLobby={props.onReturnToLobby}
            />

            <ChatPanel
              gameState={gameState}
              playerId={playerId}
              onSendChat={props.onSendChat}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
