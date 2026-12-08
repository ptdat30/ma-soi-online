import crypto from 'node:crypto';
import {
  ROLES,
  WOLF_ROLES,
  calculateBalanceScore,
  countConfiguredWolves,
  countTotalConfiguredPlayers,
  generateQuickSetup,
  generateVariantDefaultDeck,
  pickRandomWereword,
  type ChatMessage,
  type EndGamePlayerReveal,
  type GamePhase,
  type GameSettings,
  type GameStateSnapshot,
  type GameVariant,
  type NarrationEvent,
  type PhaseSkipVoteStatus,
  type PlayMode,
  type PresetStyle,
  type PrivatePlayerState,
  type RoleConfigMap,
  type RoleId,
  type Team,
  type WerewordsTokenEvent,
  type WerewordsTokenType,
} from '@masoi/shared';

interface InternalPlayer {
  id: string;
  sessionToken: string;
  socketId: string | null;
  name: string;
  seatIndex: number;
  isHost: boolean;
  isBot: boolean;
  isConnected: boolean;
  isAlive: boolean;
  originalRole: RoleId;
  currentRole: RoleId;
  currentTeam: Team;
  revealedRole: RoleId | null;
  deathReason: string | null;
  diedAtPhase: string | null;
  isMutedToday: boolean;
  hasActedThisPhase: boolean;
  votedTargetId: string | null;
  trialVote: 'HANG' | 'SAVE' | null;
  loverPartnerId: string | null;
  witchHealAvailable: boolean;
  witchKillAvailable: boolean;
  lastProtectedId: string | null;
  seerHistory: Array<{
    targetId: string;
    targetName: string;
    isWolf: boolean;
    night: number;
  }>;
  isCursedConverted: boolean;
  toughGuyBittenNight: number | null;
  hunterFired: boolean;
  nerfSeerUsesLeft: number;
  nerfBodyguardSavesLeft: number;
  oneNightActionInfo: string | null;
}

interface NightActions {
  cupidPair: [string, string] | null;
  bodyguardTargetId: string | null;
  wolfVotes: Record<string, { primaryId: string; secondaryId?: string | null }>;
  wolfConfirmed: boolean;
  witchHealTargetId: string | null;
  witchKillTargetId: string | null;
  witchSubmitted: boolean;
  seerDone: boolean;
  spellcasterTargetId: string | null;
  drunkPickedIndex: number | null;
}

const DEFAULT_SETTINGS: GameSettings = {
  gameVariant: 'CLASSIC',
  playMode: 'SILENT_CHAT',
  roleConfig: generateQuickSetup(7, 'BALANCED').roleConfig,
  discussionSeconds: 120,
  nightTurnSeconds: 35,
  voteSeconds: 40,
  allowConsecutiveProtect: false,
  revealRoleOnDeath: true,
  hideRoleWhenBittenByWolf: false,
  allowWolfSelfBite: true,
  enableVoiceNarration: true,
};

function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export class GameEngine {
  public readonly roomCode: string;
  private phase: GamePhase = 'LOBBY';
  private roundNumber = 0;
  private phaseDeadline: number | null = null;
  private phaseTimer: NodeJS.Timeout | null = null;
  private botTimer: NodeJS.Timeout | null = null;
  private botChatSentRound = -1;
  private settings: GameSettings;
  private players: InternalPlayer[] = [];
  private narrationLog: NarrationEvent[] = [];
  private publicMessages: ChatMessage[] = [];
  private wolfMessages: ChatMessage[] = [];
  private ghostMessages: ChatMessage[] = [];

  private initialWolvesCount = 0;
  private oldManDeathNight = 0;
  private wolvesBlockedTonight = false;
  private wolvesBlockedNextNight = false;
  private drunkPool: RoleId[] = [];
  private drunkUsed = false;
  private oneNightCenterCards: RoleId[] = [];
  private werewordsWord: string | null = null;
  private werewordsCategory: string | null = null;
  private werewordsTokens: WerewordsTokenEvent[] = [];

  private nightActions: NightActions = this.createEmptyNightActions();
  private roleRevealReadyIds = new Set<string>();
  private discussionSkipVotes = new Set<string>();
  private phaseSkipVotes = new Set<string>();
  private trialAccusedId: string | null = null;
  private hunterPendingPlayerId: string | null = null;
  private hunterReturnPhase: 'DAY_DISCUSSION' | 'NIGHT_START' | null = null;
  private winner: Team | null = null;
  private winReason: string | null = null;

  private readonly onStateChange: () => void;

  constructor(roomCode: string, onStateChange: () => void) {
    this.roomCode = roomCode;
    this.onStateChange = onStateChange;
    this.settings = structuredClone(DEFAULT_SETTINGS);
  }

  private createEmptyNightActions(): NightActions {
    return {
      cupidPair: null,
      bodyguardTargetId: null,
      wolfVotes: {},
      wolfConfirmed: false,
      witchHealTargetId: null,
      witchKillTargetId: null,
      witchSubmitted: false,
      seerDone: false,
      spellcasterTargetId: null,
      drunkPickedIndex: null,
    };
  }

  public dispose(): void {
    this.clearTimer();
  }

  private clearTimer(): void {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    this.phaseDeadline = null;
  }

  private schedulePhaseTimeout(seconds: number, callback: () => void): void {
    this.clearTimer();
    this.phaseDeadline = Date.now() + seconds * 1000;
    this.phaseTimer = setTimeout(() => {
      this.phaseTimer = null;
      this.phaseDeadline = null;
      callback();
    }, seconds * 1000);
  }

  public getPlayerCount(): number {
    return this.players.length;
  }

  public getConnectedCount(): number {
    return this.players.filter((p) => !p.isBot && p.isConnected).length;
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public findPlayerBySession(sessionToken: string): InternalPlayer | undefined {
    return this.players.find((p) => p.sessionToken === sessionToken);
  }

  public findPlayerBySocket(socketId: string): InternalPlayer | undefined {
    return this.players.find((p) => p.socketId === socketId);
  }

  public findPlayerById(playerId: string): InternalPlayer | undefined {
    return this.players.find((p) => p.id === playerId);
  }

  public joinPlayer(
    name: string,
    socketId: string,
    existingSessionToken?: string,
  ): { ok: true; playerId: string; sessionToken: string } | { ok: false; error: string } {
    const trimmedName = name.trim().slice(0, 24);
    if (!trimmedName) {
      return { ok: false, error: 'Vui lòng nhập tên người chơi.' };
    }

    if (existingSessionToken) {
      const existing = this.findPlayerBySession(existingSessionToken);
      if (existing) {
        existing.socketId = socketId;
        existing.isConnected = true;
        if (this.phase === 'LOBBY') {
          existing.name = trimmedName;
        }
        this.emitUpdate();
        return { ok: true, playerId: existing.id, sessionToken: existing.sessionToken };
      }
    }

    if (this.phase !== 'LOBBY') {
      return { ok: false, error: 'Ván đấu đang diễn ra, không thể tham gia mới.' };
    }

    if (this.players.length >= 24) {
      return { ok: false, error: 'Phòng đã đạt tối đa 24 người chơi.' };
    }

    const duplicate = this.players.some(
      (p) => p.name.toLowerCase() === trimmedName.toLowerCase(),
    );
    if (duplicate) {
      return { ok: false, error: 'Tên này đã có người dùng trong phòng.' };
    }

    const playerId = crypto.randomUUID();
    const sessionToken = crypto.randomUUID();
    const isFirst = this.players.length === 0;

    this.players.push({
      id: playerId,
      sessionToken,
      socketId,
      name: trimmedName,
      seatIndex: this.players.length,
      isHost: isFirst,
      isBot: false,
      isConnected: true,
      isAlive: true,
      originalRole: 'VILLAGER',
      currentRole: 'VILLAGER',
      currentTeam: 'VILLAGER',
      revealedRole: null,
      deathReason: null,
      diedAtPhase: null,
      isMutedToday: false,
      hasActedThisPhase: false,
      votedTargetId: null,
      trialVote: null,
      loverPartnerId: null,
      witchHealAvailable: false,
      witchKillAvailable: false,
      lastProtectedId: null,
      seerHistory: [],
      isCursedConverted: false,
      toughGuyBittenNight: null,
      hunterFired: false,
      nerfSeerUsesLeft: 1,
      nerfBodyguardSavesLeft: 1,
      oneNightActionInfo: null,
    });

    const minAutoCount = this.settings.gameVariant === 'ONE_NIGHT' ? 3 : 4;
    if (this.players.length >= minAutoCount) {
      this.settings.roleConfig = generateVariantDefaultDeck(
        this.players.length,
        this.settings.gameVariant,
      );
    }

    this.addNarration(`${trimmedName} đã vào làng.`, 'INFO');
    this.emitUpdate();
    return { ok: true, playerId, sessionToken };
  }

  public disconnectSocket(socketId: string): void {
    const player = this.findPlayerBySocket(socketId);
    if (!player) return;
    player.isConnected = false;
    player.socketId = null;

    if (player.isHost && this.phase === 'LOBBY') {
      const nextHost = this.players.find(
        (p) => !p.isBot && p.isConnected && p.id !== player.id,
      );
      if (nextHost) {
        player.isHost = false;
        nextHost.isHost = true;
      }
    }

    this.emitUpdate();
  }

  public addBots(hostId: string, rawCount = 1): { ok: boolean; error?: string } {
    if (this.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ có thể thêm Bot khi đang ở phòng chờ.' };
    }
    const host = this.findPlayerById(hostId);
    if (!host?.isHost) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền thêm Bot.' };
    }

    const availableSlots = 24 - this.players.length;
    if (availableSlots <= 0) {
      return { ok: false, error: 'Phòng đã đủ tối đa 24 người chơi.' };
    }

    const count = Math.max(1, Math.min(availableSlots, Math.round(rawCount)));
    const botNamesPool = [
      'Bot Hùng',
      'Bot Linh',
      'Bot Tuấn',
      'Bot Vy',
      'Bot Khôi',
      'Bot Trang',
      'Bot Dũng',
      'Bot Nhi',
      'Bot Nam',
      'Bot Thảo',
      'Bot Bảo',
      'Bot My',
      'Bot Phúc',
      'Bot An',
      'Bot Khánh',
      'Bot Hà',
      'Bot Long',
      'Bot Ngọc',
      'Bot Sơn',
      'Bot Yến',
      'Bot Hải',
      'Bot Chi',
      'Bot Đạt',
      'Bot Minh',
    ];

    const usedNames = new Set(this.players.map((p) => p.name.toLowerCase()));
    let added = 0;

    for (const candidate of botNamesPool) {
      if (added >= count) break;
      if (usedNames.has(candidate.toLowerCase())) continue;
      usedNames.add(candidate.toLowerCase());
      this.pushBotPlayer(candidate);
      added += 1;
    }

    let suffix = 1;
    while (added < count) {
      const fallback = `Bot #${suffix}`;
      suffix += 1;
      if (usedNames.has(fallback.toLowerCase())) continue;
      usedNames.add(fallback.toLowerCase());
      this.pushBotPlayer(fallback);
      added += 1;
    }

    const minAutoCount = this.settings.gameVariant === 'ONE_NIGHT' ? 3 : 4;
    if (this.players.length >= minAutoCount) {
      this.settings.roleConfig = generateVariantDefaultDeck(
        this.players.length,
        this.settings.gameVariant,
      );
    }

    this.addNarration(`Chủ phòng đã thêm ${added} Bot vào bàn để test game.`, 'INFO');
    this.emitUpdate();
    return { ok: true };
  }

  public removeAllBots(hostId: string): { ok: boolean; error?: string } {
    if (this.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ có thể xóa Bot khi ở phòng chờ.' };
    }
    const host = this.findPlayerById(hostId);
    if (!host?.isHost) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền.' };
    }
    const before = this.players.length;
    this.players = this.players.filter((p) => !p.isBot);
    this.reindexSeats();
    if (this.players.length !== before) {
      const minAutoCount = this.settings.gameVariant === 'ONE_NIGHT' ? 3 : 4;
      if (this.players.length >= minAutoCount) {
        this.settings.roleConfig = generateVariantDefaultDeck(
          this.players.length,
          this.settings.gameVariant,
        );
      }
      this.addNarration('Đã xóa toàn bộ Bot khỏi phòng chờ.', 'INFO');
      this.emitUpdate();
    }
    return { ok: true };
  }

  private pushBotPlayer(name: string): void {
    this.players.push({
      id: crypto.randomUUID(),
      sessionToken: crypto.randomUUID(),
      socketId: null,
      name,
      seatIndex: this.players.length,
      isHost: false,
      isBot: true,
      isConnected: true,
      isAlive: true,
      originalRole: 'VILLAGER',
      currentRole: 'VILLAGER',
      currentTeam: 'VILLAGER',
      revealedRole: null,
      deathReason: null,
      diedAtPhase: null,
      isMutedToday: false,
      hasActedThisPhase: false,
      votedTargetId: null,
      trialVote: null,
      loverPartnerId: null,
      witchHealAvailable: false,
      witchKillAvailable: false,
      lastProtectedId: null,
      seerHistory: [],
      isCursedConverted: false,
      toughGuyBittenNight: null,
      hunterFired: false,
      nerfSeerUsesLeft: 1,
      nerfBodyguardSavesLeft: 1,
      oneNightActionInfo: null,
    });
  }

  public kickPlayer(hostId: string, targetId: string): { ok: boolean; error?: string } {
    if (this.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ có thể mời ra khi đang ở phòng chờ.' };
    }
    const host = this.findPlayerById(hostId);
    if (!host?.isHost) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền này.' };
    }
    if (hostId === targetId) {
      return { ok: false, error: 'Không thể tự mời chính mình ra.' };
    }

    const idx = this.players.findIndex((p) => p.id === targetId);
    if (idx === -1) return { ok: false, error: 'Không tìm thấy người chơi.' };

    const [removed] = this.players.splice(idx, 1);
    this.reindexSeats();
    this.addNarration(`${removed.name} đã rời khỏi phòng.`, 'INFO');
    this.emitUpdate();
    return { ok: true };
  }

  public reorderSeats(
    hostId: string,
    orderedPlayerIds: string[],
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ có thể xếp chỗ ngồi trong phòng chờ.' };
    }
    const host = this.findPlayerById(hostId);
    if (!host?.isHost) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền xếp chỗ ngồi.' };
    }
    if (orderedPlayerIds.length !== this.players.length) {
      return { ok: false, error: 'Danh sách người chơi không khớp.' };
    }

    const map = new Map(this.players.map((p) => [p.id, p]));
    const reordered: InternalPlayer[] = [];
    for (const id of orderedPlayerIds) {
      const p = map.get(id);
      if (!p) return { ok: false, error: 'Người chơi không hợp lệ.' };
      reordered.push(p);
    }

    this.players = reordered;
    this.reindexSeats();
    this.emitUpdate();
    return { ok: true };
  }

  public shuffleSeats(hostId: string): { ok: boolean; error?: string } {
    if (this.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ có thể xáo trộn chỗ ngồi trong phòng chờ.' };
    }
    const host = this.findPlayerById(hostId);
    if (!host?.isHost) return { ok: false, error: 'Chỉ chủ phòng mới có quyền.' };

    this.players = shuffleArray(this.players);
    this.reindexSeats();
    this.emitUpdate();
    return { ok: true };
  }

  private reindexSeats(): void {
    this.players.forEach((p, idx) => {
      p.seatIndex = idx;
    });
  }

  public updateSettings(
    hostId: string,
    partial: Partial<GameSettings>,
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'LOBBY') {
      return { ok: false, error: 'Không thể đổi cài đặt khi ván đấu đã bắt đầu.' };
    }
    const host = this.findPlayerById(hostId);
    if (!host?.isHost) return { ok: false, error: 'Chỉ chủ phòng mới có quyền cài đặt.' };

    if (partial.roleConfig) {
      const cleaned: RoleConfigMap = {};
      for (const [key, val] of Object.entries(partial.roleConfig)) {
        const roleId = key as RoleId;
        if (ROLES[roleId] && typeof val === 'number' && val > 0) {
          cleaned[roleId] = Math.min(val, ROLES[roleId].maxCount);
        }
      }
      this.settings.roleConfig = cleaned;
    }

    if (partial.gameVariant) this.settings.gameVariant = partial.gameVariant;
    if (partial.playMode) this.settings.playMode = partial.playMode;
    if (typeof partial.discussionSeconds === 'number') {
      this.settings.discussionSeconds = Math.max(30, Math.min(600, partial.discussionSeconds));
    }
    if (typeof partial.nightTurnSeconds === 'number') {
      this.settings.nightTurnSeconds = Math.max(15, Math.min(120, partial.nightTurnSeconds));
    }
    if (typeof partial.voteSeconds === 'number') {
      this.settings.voteSeconds = Math.max(15, Math.min(180, partial.voteSeconds));
    }
    if (typeof partial.allowConsecutiveProtect === 'boolean') {
      this.settings.allowConsecutiveProtect = partial.allowConsecutiveProtect;
    }
    if (typeof partial.revealRoleOnDeath === 'boolean') {
      this.settings.revealRoleOnDeath = partial.revealRoleOnDeath;
    }
    if (typeof partial.hideRoleWhenBittenByWolf === 'boolean') {
      this.settings.hideRoleWhenBittenByWolf = partial.hideRoleWhenBittenByWolf;
    }
    if (typeof partial.allowWolfSelfBite === 'boolean') {
      this.settings.allowWolfSelfBite = partial.allowWolfSelfBite;
    }
    if (typeof partial.enableVoiceNarration === 'boolean') {
      this.settings.enableVoiceNarration = partial.enableVoiceNarration;
    }

    this.emitUpdate();
    return { ok: true };
  }

  public applyQuickPreset(
    hostId: string,
    style: PresetStyle,
    targetCount?: number,
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ áp dụng setup nhanh khi ở phòng chờ.' };
    }
    const host = this.findPlayerById(hostId);
    if (!host?.isHost) return { ok: false, error: 'Chỉ chủ phòng mới có quyền.' };

    const count = targetCount ?? Math.max(this.settings.gameVariant === 'ONE_NIGHT' ? 3 : 4, this.players.length);
    if (this.settings.gameVariant === 'CLASSIC') {
      this.settings.roleConfig = generateQuickSetup(count, style).roleConfig;
    } else {
      this.settings.roleConfig = generateVariantDefaultDeck(
        count,
        this.settings.gameVariant,
        style,
      );
    }
    this.emitUpdate();
    return { ok: true };
  }

  public setGameVariant(
    hostId: string,
    variant: GameVariant,
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'LOBBY') {
      return { ok: false, error: 'Không thể đổi thể loại khi ván đấu đang diễn ra.' };
    }
    const host = this.findPlayerById(hostId);
    if (!host?.isHost) return { ok: false, error: 'Chỉ chủ phòng mới có quyền.' };

    this.settings.gameVariant = variant;
    const targetCount = Math.max(
      variant === 'ONE_NIGHT' ? 3 : 4,
      this.players.length,
    );
    this.settings.roleConfig = generateVariantDefaultDeck(targetCount, variant);
    if (variant === 'WEREWORDS') {
      this.settings.discussionSeconds = 240;
    } else if (this.settings.discussionSeconds === 240) {
      this.settings.discussionSeconds = 120;
    }
    this.emitUpdate();
    return { ok: true };
  }

  public setPlayMode(hostId: string, playMode: PlayMode): { ok: boolean; error?: string } {
    return this.updateSettings(hostId, { playMode });
  }

  public startGame(hostId: string): { ok: boolean; error?: string } {
    if (this.phase !== 'LOBBY') {
      return { ok: false, error: 'Ván đấu đang diễn ra.' };
    }
    const host = this.findPlayerById(hostId);
    if (!host?.isHost) return { ok: false, error: 'Chỉ chủ phòng mới có thể bắt đầu.' };

    const variant = this.settings.gameVariant;
    const minPlayers = variant === 'ONE_NIGHT' ? 3 : 4;
    if (this.players.length < minPlayers) {
      return {
        ok: false,
        error: `Cần tối thiểu ${minPlayers} người chơi để bắt đầu chế độ này.`,
      };
    }

    const totalConfigured = countTotalConfiguredPlayers(this.settings.roleConfig);
    const expectedCards =
      variant === 'ONE_NIGHT' ? this.players.length + 3 : this.players.length;
    if (totalConfigured !== expectedCards) {
      return {
        ok: false,
        error:
          variant === 'ONE_NIGHT'
            ? `Ma Sói Một Đêm cần đúng ${expectedCards} lá bài (số người + 3 lá giữa bàn), hiện đang có ${totalConfigured} lá.`
            : `Số lượng vai trò (${totalConfigured}) phải bằng số người chơi (${this.players.length}). Hãy dùng Setup Nhanh hoặc điều chỉnh bộ bài!`,
      };
    }

    const wolvesCount = countConfiguredWolves(this.settings.roleConfig);
    if (wolvesCount < 1) {
      return { ok: false, error: 'Cần ít nhất 1 Ma Sói hoặc Sói Đầu Đàn trong ván đấu.' };
    }
    if (
      (variant === 'CLASSIC' || variant === 'NERF_4P') &&
      wolvesCount >= this.players.length - wolvesCount
    ) {
      return { ok: false, error: 'Số lượng Sói phải ít hơn số lượng phe Dân ban đầu.' };
    }
    if (variant === 'WEREWORDS') {
      const mayorCount = this.settings.roleConfig.MAYOR ?? 0;
      const seerCount = this.settings.roleConfig.SEER ?? 0;
      if (mayorCount !== 1 || seerCount !== 1) {
        return {
          ok: false,
          error: 'Ma Sói Đoán Từ cần đúng 1 Thị Trưởng và 1 Tiên Tri.',
        };
      }
    }

    // Build and shuffle deck
    const deck: RoleId[] = [];
    for (const [roleKey, count] of Object.entries(this.settings.roleConfig)) {
      for (let i = 0; i < (count ?? 0); i += 1) {
        deck.push(roleKey as RoleId);
      }
    }
    const shuffledDeck = shuffleArray(deck);

    this.oneNightCenterCards =
      variant === 'ONE_NIGHT' ? shuffledDeck.slice(this.players.length) : [];
    this.werewordsTokens = [];
    if (variant === 'WEREWORDS') {
      const entry = pickRandomWereword();
      this.werewordsWord = entry.word;
      this.werewordsCategory = entry.category;
    } else {
      this.werewordsWord = null;
      this.werewordsCategory = null;
    }

    // Prepare Drunk 3-card pool (1 Wolf + 1 Villager + 1 unused special villager role)
    const usedRoles = new Set(shuffledDeck);
    const candidateSpecials = shuffleArray<RoleId>([
      'SEER',
      'BODYGUARD',
      'WITCH',
      'HUNTER',
      'SPELLCASTER',
      'PRINCE',
      'DISEASED',
      'TOUGH_GUY',
    ]);
    const unusedSpecial =
      candidateSpecials.find((r) => !usedRoles.has(r)) ?? 'SEER';
    this.drunkPool = shuffleArray<RoleId>(['WEREWOLF', 'VILLAGER', unusedSpecial]);
    this.drunkUsed = false;

    this.initialWolvesCount = wolvesCount;
    this.oldManDeathNight = wolvesCount + 1;
    this.wolvesBlockedTonight = false;
    this.wolvesBlockedNextNight = false;
    this.roundNumber = 0;
    this.botChatSentRound = -1;
    this.narrationLog = [];
    this.publicMessages = [];
    this.wolfMessages = [];
    this.ghostMessages = [];
    this.roleRevealReadyIds.clear();
    this.discussionSkipVotes.clear();
    this.phaseSkipVotes.clear();
    this.trialAccusedId = null;
    this.hunterPendingPlayerId = null;
    this.hunterReturnPhase = null;
    this.winner = null;
    this.winReason = null;

    this.players.forEach((player, idx) => {
      const assignedRole = shuffledDeck[idx];
      const def = ROLES[assignedRole];
      player.isAlive = true;
      player.originalRole = assignedRole;
      player.currentRole = assignedRole;
      player.currentTeam = def.team;
      player.revealedRole =
        variant === 'WEREWORDS' && assignedRole === 'MAYOR' ? 'MAYOR' : null;
      player.deathReason = null;
      player.diedAtPhase = null;
      player.isMutedToday = false;
      player.hasActedThisPhase = false;
      player.votedTargetId = null;
      player.trialVote = null;
      player.loverPartnerId = null;
      player.witchHealAvailable = assignedRole === 'WITCH';
      player.witchKillAvailable =
        assignedRole === 'WITCH' && variant !== 'NERF_4P';
      player.lastProtectedId = null;
      player.seerHistory = [];
      player.isCursedConverted = false;
      player.toughGuyBittenNight = null;
      player.hunterFired = false;
      player.nerfSeerUsesLeft = 1;
      player.nerfBodyguardSavesLeft = 1;
      player.oneNightActionInfo = null;
    });

    this.phase = 'ROLE_REVEAL';
    const variantTitle =
      variant === 'ONE_NIGHT'
        ? 'Ma Sói Một Đêm'
        : variant === 'NERF_4P'
          ? 'Ma Sói Bản Nerf'
          : variant === 'WEREWORDS'
            ? 'Ma Sói Đoán Từ'
            : 'Ma Sói Truyền Thống';
    this.addNarration(
      `Ván ${variantTitle} bắt đầu với ${this.players.length} người chơi! Mọi người hãy xem thật kín vai trò của mình.`,
      'INFO',
    );

    this.schedulePhaseTimeout(15, () => this.proceedAfterRoleReveal());
    this.emitUpdate();
    return { ok: true };
  }

  private proceedAfterRoleReveal(): void {
    if (this.settings.gameVariant === 'WEREWORDS') {
      this.beginWerewordsPlay();
    } else {
      this.beginNight();
    }
  }

  public confirmRoleViewed(playerId: string): void {
    if (this.phase !== 'ROLE_REVEAL') return;
    const player = this.findPlayerById(playerId);
    if (!player) return;

    this.roleRevealReadyIds.add(playerId);
    player.hasActedThisPhase = true;
    if (this.roleRevealReadyIds.size >= this.players.length) {
      this.proceedAfterRoleReveal();
    } else {
      this.emitUpdate();
    }
  }

  private getPhaseSkipEligiblePlayers(): InternalPlayer[] {
    if (this.phase === 'LOBBY' || this.phase === 'GAME_OVER') return [];
    if (this.phase === 'ROLE_REVEAL') return this.players;
    return this.players.filter((p) => p.isAlive);
  }

  private getSkipStatus(
    votes: Set<string>,
    eligible: InternalPlayer[],
  ): PhaseSkipVoteStatus {
    const eligibleIds = new Set(eligible.map((p) => p.id));
    const votedPlayerIds = Array.from(votes).filter((id) => eligibleIds.has(id));
    const eligibleCount = eligible.length;
    const requiredCount =
      eligibleCount === 0 ? 0 : Math.floor(eligibleCount / 2) + 1;
    return {
      votedPlayerIds,
      requiredCount,
      eligibleCount,
    };
  }

  public voteSkipPhase(playerId: string): {
    ok: boolean;
    advanced?: boolean;
    votedCount?: number;
    requiredCount?: number;
    error?: string;
  } {
    if (this.phase === 'LOBBY' || this.phase === 'GAME_OVER') {
      return { ok: false, error: 'Không thể qua lượt ở giai đoạn hiện tại.' };
    }
    if (this.phase === 'DAY_DISCUSSION') {
      return this.voteSkipDiscussion(playerId);
    }

    const eligible = this.getPhaseSkipEligiblePlayers();
    const voter = eligible.find((p) => p.id === playerId);
    if (!voter) {
      return { ok: false, error: 'Bạn không thể bỏ phiếu qua lượt lúc này.' };
    }

    this.phaseSkipVotes.add(playerId);
    const status = this.getSkipStatus(this.phaseSkipVotes, eligible);

    if (
      status.requiredCount > 0 &&
      status.votedPlayerIds.length >= status.requiredCount
    ) {
      const advanced = this.forceAdvanceCurrentPhase();
      if (!advanced) {
        return { ok: false, error: 'Không thể bỏ qua giai đoạn hiện tại.' };
      }
      return {
        ok: true,
        advanced: true,
        votedCount: status.votedPlayerIds.length,
        requiredCount: status.requiredCount,
      };
    }

    this.emitUpdate();
    return {
      ok: true,
      advanced: false,
      votedCount: status.votedPlayerIds.length,
      requiredCount: status.requiredCount,
    };
  }

  public hostAdvancePhase(hostId: string): {
    ok: boolean;
    advanced?: boolean;
    votedCount?: number;
    requiredCount?: number;
    error?: string;
  } {
    return this.voteSkipPhase(hostId);
  }

  private forceAdvanceCurrentPhase(): boolean {
    switch (this.phase) {
      case 'ROLE_REVEAL':
        this.proceedAfterRoleReveal();
        return true;
      case 'DAWN_RESULT':
        this.proceedAfterDawn();
        return true;
      case 'DAY_DISCUSSION':
        this.beginDayVote();
        return true;
      case 'DAY_VOTE':
        this.resolveDayVote();
        return true;
      case 'ONE_NIGHT_VOTE':
        this.resolveOneNightVote();
        return true;
      case 'DAY_TRIAL':
        this.resolveDayTrial();
        return true;
      case 'WEREWORDS_PLAY':
        this.beginWerewordsVote();
        return true;
      case 'WEREWORDS_VOTE':
        this.resolveWerewordsVote();
        return true;
      case 'WEREWORDS_WOLF_GUESS':
        this.finishGame(
          'VILLAGER',
          'Hết giờ chỉ điểm! Phe Dân Làng đã đoán đúng từ khóa và bảo vệ Tiên Tri.',
        );
        return true;
      case 'NIGHT_CUPID':
      case 'NIGHT_BODYGUARD':
      case 'NIGHT_WOLF':
      case 'NIGHT_WITCH':
      case 'NIGHT_SEER':
      case 'NIGHT_ROBBER':
      case 'NIGHT_TROUBLEMAKER':
      case 'NIGHT_SPELLCASTER':
      case 'NIGHT_DRUNK':
        this.advanceNightStep();
        return true;
      default:
        return false;
    }
  }

  public returnToLobby(hostId: string): { ok: boolean; error?: string } {
    const host = this.findPlayerById(hostId);
    if (!host?.isHost) return { ok: false, error: 'Chỉ chủ phòng mới có quyền.' };

    this.clearTimer();
    this.phase = 'LOBBY';
    this.roundNumber = 0;
    this.botChatSentRound = -1;
    this.winner = null;
    this.winReason = null;
    this.roleRevealReadyIds.clear();
    this.discussionSkipVotes.clear();
    this.phaseSkipVotes.clear();
    this.trialAccusedId = null;
    this.hunterPendingPlayerId = null;
    this.hunterReturnPhase = null;
    this.oneNightCenterCards = [];
    this.werewordsWord = null;
    this.werewordsCategory = null;
    this.werewordsTokens = [];
    this.players.forEach((p) => {
      p.isAlive = true;
      p.revealedRole = null;
      p.deathReason = null;
      p.diedAtPhase = null;
      p.isMutedToday = false;
      p.hasActedThisPhase = false;
      p.votedTargetId = null;
      p.trialVote = null;
      p.loverPartnerId = null;
      p.oneNightActionInfo = null;
    });
    this.addNarration('Chủ phòng đã đưa mọi người quay lại phòng chờ.', 'INFO');
    this.emitUpdate();
    return { ok: true };
  }

  private resetPlayerPhaseFlags(): void {
    this.phaseSkipVotes.clear();
    this.players.forEach((p) => {
      p.hasActedThisPhase = false;
      p.votedTargetId = null;
      p.trialVote = null;
    });
  }

  private beginNight(): void {
    this.clearTimer();
    this.roundNumber += 1;
    this.wolvesBlockedTonight = this.wolvesBlockedNextNight;
    this.wolvesBlockedNextNight = false;
    this.nightActions = this.createEmptyNightActions();
    this.resetPlayerPhaseFlags();

    this.players.forEach((p) => {
      p.isMutedToday = false;
    });

    const sleepMsg =
      this.settings.playMode === 'IRL_VOICE'
        ? `Đêm thứ ${this.roundNumber} buông xuống. Cả làng hãy nhắm mắt lại và giữ im lặng!`
        : `Đêm thứ ${this.roundNumber} buông xuống. Cả làng chìm vào giấc ngủ...`;
    this.addNarration(sleepMsg, 'NIGHT');

    this.advanceNightStep(true);
  }

  private getNextNightPhase(current: GamePhase | null): GamePhase | 'RESOLVE_NIGHT' {
    const order: GamePhase[] =
      this.settings.gameVariant === 'ONE_NIGHT'
        ? ['NIGHT_WOLF', 'NIGHT_SEER', 'NIGHT_ROBBER', 'NIGHT_TROUBLEMAKER']
        : [
            'NIGHT_CUPID',
            'NIGHT_BODYGUARD',
            'NIGHT_WOLF',
            'NIGHT_WITCH',
            'NIGHT_SEER',
            'NIGHT_SPELLCASTER',
            'NIGHT_DRUNK',
          ];

    const startIdx = current ? order.indexOf(current) + 1 : 0;
    for (let i = startIdx; i < order.length; i += 1) {
      const candidate = order[i];
      if (this.shouldRunNightPhase(candidate)) {
        return candidate;
      }
    }
    return 'RESOLVE_NIGHT';
  }

  private shouldRunNightPhase(phase: GamePhase): boolean {
    if (this.settings.gameVariant === 'ONE_NIGHT') {
      switch (phase) {
        case 'NIGHT_WOLF':
          return this.players.some((p) => WOLF_ROLES.has(p.originalRole));
        case 'NIGHT_SEER':
          return this.players.some((p) => p.originalRole === 'SEER');
        case 'NIGHT_ROBBER':
          return this.players.some((p) => p.originalRole === 'ROBBER');
        case 'NIGHT_TROUBLEMAKER':
          return this.players.some((p) => p.originalRole === 'TROUBLEMAKER');
        default:
          return false;
      }
    }

    const isNerf = this.settings.gameVariant === 'NERF_4P';
    switch (phase) {
      case 'NIGHT_CUPID':
        return (
          this.roundNumber === 1 &&
          this.players.some((p) => p.isAlive && p.currentRole === 'CUPID')
        );
      case 'NIGHT_BODYGUARD':
        return this.players.some(
          (p) =>
            p.isAlive &&
            p.currentRole === 'BODYGUARD' &&
            (!isNerf || p.nerfBodyguardSavesLeft > 0),
        );
      case 'NIGHT_WOLF':
        return this.players.some((p) => p.isAlive && WOLF_ROLES.has(p.currentRole));
      case 'NIGHT_WITCH':
        return this.players.some(
          (p) =>
            p.isAlive &&
            p.currentRole === 'WITCH' &&
            (p.witchHealAvailable || p.witchKillAvailable),
        );
      case 'NIGHT_SEER':
        return this.players.some(
          (p) =>
            p.isAlive &&
            p.currentRole === 'SEER' &&
            (!isNerf || p.nerfSeerUsesLeft > 0),
        );
      case 'NIGHT_SPELLCASTER':
        return this.players.some((p) => p.isAlive && p.currentRole === 'SPELLCASTER');
      case 'NIGHT_DRUNK':
        return (
          this.roundNumber === 3 &&
          !this.drunkUsed &&
          this.players.some((p) => p.isAlive && p.currentRole === 'DRUNK')
        );
      default:
        return false;
    }
  }

  private advanceNightStep(fromStart = false): void {
    this.clearTimer();
    this.resetPlayerPhaseFlags();

    const next = this.getNextNightPhase(fromStart ? null : this.phase);
    if (next === 'RESOLVE_NIGHT') {
      if (this.settings.gameVariant === 'ONE_NIGHT') {
        this.beginDayDiscussion();
      } else {
        this.resolveNight();
      }
      return;
    }

    this.phase = next;
    const timeout = this.settings.nightTurnSeconds;

    switch (next) {
      case 'NIGHT_CUPID':
        this.addNarration(
          'Cupid ơi, hãy thức dậy và bắn mũi tên ghép đôi 2 người chơi!',
          'NIGHT',
        );
        break;
      case 'NIGHT_BODYGUARD':
        this.addNarration(
          this.settings.gameVariant === 'NERF_4P'
            ? 'Bảo Vệ ơi, hãy thức dậy chọn 1 người khác để che chở (không tự cứu, tối đa chặn thành công 1 lần).'
            : 'Bảo Vệ ơi, hãy thức dậy và chọn 1 người để che chở đêm nay.',
          'NIGHT',
        );
        break;
      case 'NIGHT_WOLF':
        if (this.settings.gameVariant === 'ONE_NIGHT') {
          this.addNarration(
            'Ma Sói Một Đêm thức dậy để nhận mặt nhau (nếu chỉ có 1 Sói thì được xem 1 lá bài giữa bàn)!',
            'NIGHT',
          );
          break;
        }
        if (this.settings.gameVariant === 'NERF_4P' && this.roundNumber === 1) {
          this.addNarration(
            'Đêm 1 bản Nerf: Ma Sói chỉ thức dậy làm quen, chưa được cắn ai đêm đầu!',
            'NIGHT',
          );
          break;
        }
        if (this.wolvesBlockedTonight) {
          this.addNarration(
            'Bầy Ma Sói thức dậy... nhưng bị nhiễm bệnh từ Người Bệnh nên đêm nay không thể cắn ai!',
            'NIGHT',
          );
          this.schedulePhaseTimeout(8, () => this.advanceNightStep());
          this.emitUpdate();
          return;
        }
        this.addNarration(
          this.isBigBadWolfAlive()
            ? 'Bầy Ma Sói và Sói Đầu Đàn hãy thức dậy, chọn tối đa 2 con mồi ngồi cạnh nhau!'
            : 'Bầy Ma Sói hãy thức dậy cùng nhau và chọn 1 người để săn đêm nay!',
          'NIGHT',
        );
        break;
      case 'NIGHT_WITCH':
        this.addNarration(
          'Phù Thuỷ ơi, hãy thức dậy và quyết định dùng bình thuốc.',
          'NIGHT',
        );
        break;
      case 'NIGHT_SEER':
        this.addNarration(
          this.settings.gameVariant === 'ONE_NIGHT'
            ? 'Tiên Tri ơi, hãy thức dậy để xem 1 người chơi khác HOẶC 2 lá bài giữa bàn!'
            : this.settings.gameVariant === 'NERF_4P'
              ? 'Tiên Tri ơi, hãy thức dậy (bản Nerf chỉ được soi tối đa 1 lần cả ván).'
              : 'Tiên Tri ơi, hãy thức dậy và chọn 1 người để soi phe.',
          'NIGHT',
        );
        break;
      case 'NIGHT_ROBBER':
        this.addNarration(
          'Kẻ Trộm ơi, hãy thức dậy, đổi bài của mình với 1 người chơi khác và xem bài mới!',
          'NIGHT',
        );
        break;
      case 'NIGHT_TROUBLEMAKER':
        this.addNarration(
          'Kẻ Phá Rối ơi, hãy thức dậy và bí mật tráo bài của 2 người chơi khác!',
          'NIGHT',
        );
        break;
      case 'NIGHT_SPELLCASTER':
        this.addNarration(
          'Người Phù Phép ơi, hãy thức dậy và chọn 1 người bị câm lặng vào ngày mai.',
          'NIGHT',
        );
        break;
      case 'NIGHT_DRUNK':
        this.addNarration(
          'Say Xỉn ơi, đã đến đêm thứ 3! Hãy thức dậy và bốc 1 lá bài định mệnh.',
          'NIGHT',
        );
        break;
    }

    this.schedulePhaseTimeout(timeout, () => this.advanceNightStep());
    this.emitUpdate();
  }

  public isBigBadWolfAlive(): boolean {
    return this.players.some((p) => p.isAlive && p.currentRole === 'BIG_BAD_WOLF');
  }

  public areAliveSeatsAdjacent(playerAId: string, playerBId: string): boolean {
    if (playerAId === playerBId) return false;
    const aliveRing = this.players
      .filter((p) => p.isAlive)
      .sort((a, b) => a.seatIndex - b.seatIndex);
    if (aliveRing.length < 2) return false;

    const idxA = aliveRing.findIndex((p) => p.id === playerAId);
    const idxB = aliveRing.findIndex((p) => p.id === playerBId);
    if (idxA === -1 || idxB === -1) return false;

    const diff = Math.abs(idxA - idxB);
    return diff === 1 || diff === aliveRing.length - 1;
  }

  // ==================== NIGHT ACTIONS ====================

  public submitCupidAction(
    playerId: string,
    targetAId: string,
    targetBId: string,
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'NIGHT_CUPID') return { ok: false, error: 'Chưa đến lượt Cupid.' };
    const cupid = this.findPlayerById(playerId);
    if (!cupid?.isAlive || cupid.currentRole !== 'CUPID') {
      return { ok: false, error: 'Bạn không phải Cupid.' };
    }
    if (targetAId === targetBId) {
      return { ok: false, error: 'Phải chọn 2 người khác nhau.' };
    }
    const pA = this.findPlayerById(targetAId);
    const pB = this.findPlayerById(targetBId);
    if (!pA?.isAlive || !pB?.isAlive) {
      return { ok: false, error: 'Người chơi không hợp lệ.' };
    }

    pA.loverPartnerId = pB.id;
    pB.loverPartnerId = pA.id;
    this.nightActions.cupidPair = [pA.id, pB.id];
    cupid.hasActedThisPhase = true;

    this.advanceNightStep();
    return { ok: true };
  }

  public submitBodyguardAction(
    playerId: string,
    targetId: string,
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'NIGHT_BODYGUARD') {
      return { ok: false, error: 'Chưa đến lượt Bảo Vệ.' };
    }
    const bg = this.findPlayerById(playerId);
    if (!bg?.isAlive || bg.currentRole !== 'BODYGUARD') {
      return { ok: false, error: 'Bạn không phải Bảo Vệ.' };
    }
    if (this.settings.gameVariant === 'NERF_4P') {
      if (bg.nerfBodyguardSavesLeft <= 0) {
        return { ok: false, error: 'Bản Nerf: Bảo Vệ đã dùng hết 1 lần bảo vệ thành công!' };
      }
      if (targetId === playerId) {
        return { ok: false, error: 'Bản Nerf: Bảo Vệ không được tự bảo vệ bản thân!' };
      }
    }
    const target = this.findPlayerById(targetId);
    if (!target?.isAlive) {
      return { ok: false, error: 'Mục tiêu không hợp lệ.' };
    }
    if (!this.settings.allowConsecutiveProtect && bg.lastProtectedId === targetId) {
      return {
        ok: false,
        error: 'Không được bảo vệ cùng 1 người trong 2 đêm liên tiếp.',
      };
    }

    this.nightActions.bodyguardTargetId = targetId;
    bg.lastProtectedId = targetId;
    bg.hasActedThisPhase = true;

    this.advanceNightStep();
    return { ok: true };
  }

  public submitWolfAction(
    playerId: string,
    primaryId: string,
    secondaryId?: string | null,
    confirm = true,
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'NIGHT_WOLF') {
      return { ok: false, error: 'Chưa đến lượt Ma Sói.' };
    }
    if (this.settings.gameVariant === 'ONE_NIGHT') {
      return { ok: false, error: 'Ma Sói Một Đêm không cắn người vào ban đêm.' };
    }
    if (this.settings.gameVariant === 'NERF_4P' && this.roundNumber === 1) {
      return { ok: false, error: 'Bản Nerf: Đêm 1 Ma Sói chưa được cắn ai.' };
    }
    if (this.wolvesBlockedTonight) {
      this.advanceNightStep();
      return { ok: true };
    }

    const wolf = this.findPlayerById(playerId);
    if (!wolf?.isAlive || !WOLF_ROLES.has(wolf.currentRole)) {
      return { ok: false, error: 'Bạn không thuộc bầy Ma Sói.' };
    }

    const primary = this.findPlayerById(primaryId);
    if (!primary?.isAlive) {
      return { ok: false, error: 'Mục tiêu chính không hợp lệ.' };
    }
    if (!this.settings.allowWolfSelfBite && WOLF_ROLES.has(primary.currentRole)) {
      return { ok: false, error: 'Phòng này đang tắt chế độ Sói tự cắn Sói.' };
    }

    let validSecondary: string | null = null;
    if (secondaryId) {
      if (!this.isBigBadWolfAlive()) {
        return { ok: false, error: 'Sói Đầu Đàn không còn sống để giết 2 người.' };
      }
      const sec = this.findPlayerById(secondaryId);
      if (!sec?.isAlive || !this.areAliveSeatsAdjacent(primaryId, secondaryId)) {
        return { ok: false, error: 'Người thứ 2 phải ngồi kề bên mục tiêu đầu tiên!' };
      }
      if (!this.settings.allowWolfSelfBite && WOLF_ROLES.has(sec.currentRole)) {
        return { ok: false, error: 'Phòng này đang tắt chế độ Sói tự cắn Sói.' };
      }
      validSecondary = secondaryId;
    }

    this.nightActions.wolfVotes[playerId] = {
      primaryId,
      secondaryId: validSecondary,
    };
    wolf.hasActedThisPhase = confirm;

    const aliveWolves = this.players.filter(
      (p) => p.isAlive && WOLF_ROLES.has(p.currentRole),
    );
    const allConfirmed = aliveWolves.every((w) => w.hasActedThisPhase);
    if (allConfirmed) {
      this.nightActions.wolfConfirmed = true;
      this.advanceNightStep();
    } else {
      this.emitUpdate();
    }
    return { ok: true };
  }

  public confirmOneNightWolf(playerId: string): { ok: boolean; error?: string } {
    if (this.phase !== 'NIGHT_WOLF') {
      return { ok: false, error: 'Chưa đến lượt Ma Sói.' };
    }
    const wolf = this.findPlayerById(playerId);
    if (!wolf?.isAlive || !WOLF_ROLES.has(wolf.originalRole)) {
      return { ok: false, error: 'Bạn không phải Ma Sói.' };
    }
    if (this.settings.gameVariant === 'NERF_4P' && this.roundNumber === 1) {
      wolf.hasActedThisPhase = true;
      const aliveWolves = this.players.filter(
        (p) => p.isAlive && WOLF_ROLES.has(p.currentRole),
      );
      if (aliveWolves.every((w) => w.hasActedThisPhase)) {
        this.advanceNightStep();
      } else {
        this.emitUpdate();
      }
      return { ok: true };
    }
    if (this.settings.gameVariant !== 'ONE_NIGHT') {
      return { ok: false, error: 'Chỉ áp dụng cho Ma Sói Một Đêm.' };
    }
    wolf.hasActedThisPhase = true;
    const wolves = this.players.filter((p) => WOLF_ROLES.has(p.originalRole));
    if (wolves.every((w) => w.hasActedThisPhase)) {
      this.advanceNightStep();
    } else {
      this.emitUpdate();
    }
    return { ok: true };
  }

  public submitOneNightWolfPeek(
    playerId: string,
    centerIndex: number,
  ): { ok: boolean; peekedRole?: RoleId; error?: string } {
    if (this.phase !== 'NIGHT_WOLF' || this.settings.gameVariant !== 'ONE_NIGHT') {
      return { ok: false, error: 'Không thể xem bài giữa bàn lúc này.' };
    }
    const wolf = this.findPlayerById(playerId);
    if (!wolf || !WOLF_ROLES.has(wolf.originalRole)) {
      return { ok: false, error: 'Bạn không phải Ma Sói.' };
    }
    const wolves = this.players.filter((p) => WOLF_ROLES.has(p.originalRole));
    if (wolves.length !== 1) {
      return { ok: false, error: 'Chỉ Sói đơn độc mới được xem 1 lá bài giữa bàn.' };
    }
    if (centerIndex < 0 || centerIndex >= this.oneNightCenterCards.length) {
      return { ok: false, error: 'Lá giữa bàn không hợp lệ.' };
    }
    const peekedRole = this.oneNightCenterCards[centerIndex];
    wolf.oneNightActionInfo = `Lá giữa bàn #${centerIndex + 1} là: ${ROLES[peekedRole].nameVi}!`;
    wolf.hasActedThisPhase = true;
    this.schedulePhaseTimeout(5, () => this.advanceNightStep());
    this.emitUpdate();
    return { ok: true, peekedRole };
  }

  private getPendingWolfTargets(): InternalPlayer[] {
    if (this.wolvesBlockedTonight) return [];

    const votes = Object.values(this.nightActions.wolfVotes);
    if (votes.length === 0) return [];

    // Pick most voted primary, tie-broken by latest vote
    const counts = new Map<string, number>();
    let bestKey = '';
    let bestCount = 0;

    for (const v of votes) {
      const key = `${v.primaryId}:${v.secondaryId ?? ''}`;
      const nextCount = (counts.get(key) ?? 0) + 1;
      counts.set(key, nextCount);
      if (nextCount >= bestCount) {
        bestCount = nextCount;
        bestKey = key;
      }
    }

    const [pId, sId] = bestKey.split(':');
    const result: InternalPlayer[] = [];
    const p1 = this.findPlayerById(pId);
    if (p1?.isAlive) result.push(p1);
    if (sId && this.isBigBadWolfAlive()) {
      const p2 = this.findPlayerById(sId);
      if (p2?.isAlive && this.areAliveSeatsAdjacent(pId, sId)) {
        result.push(p2);
      }
    }
    return result;
  }

  private getMortallyWoundedByWolvesTonight(): InternalPlayer[] {
    const targets = this.getPendingWolfTargets();
    return targets.filter((t) => {
      if (t.id === this.nightActions.bodyguardTargetId) return false;
      // Cursed transforms instead of dying, so Witch does not see Cursed as dying
      if (t.currentRole === 'CURSED' && !t.isCursedConverted) return false;
      return true;
    });
  }

  public submitWitchAction(
    playerId: string,
    healTargetId: string | null,
    killTargetId: string | null,
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'NIGHT_WITCH') {
      return { ok: false, error: 'Chưa đến lượt Phù Thuỷ.' };
    }
    const witch = this.findPlayerById(playerId);
    if (!witch?.isAlive || witch.currentRole !== 'WITCH') {
      return { ok: false, error: 'Bạn không phải Phù Thuỷ.' };
    }

    if (healTargetId) {
      if (!witch.witchHealAvailable) {
        return { ok: false, error: 'Bạn đã hết bình thuốc cứu.' };
      }
      if (this.settings.gameVariant === 'NERF_4P' && healTargetId === playerId) {
        return { ok: false, error: 'Bản Nerf: Phù Thuỷ không được tự cứu chính mình!' };
      }
      const wounded = this.getMortallyWoundedByWolvesTonight();
      if (!wounded.some((p) => p.id === healTargetId)) {
        return { ok: false, error: 'Chỉ có thể cứu người bị Sói tấn công đêm nay.' };
      }
      witch.witchHealAvailable = false;
      this.nightActions.witchHealTargetId = healTargetId;
    }

    if (killTargetId) {
      if (!witch.witchKillAvailable) {
        return { ok: false, error: 'Bạn đã hết bình thuốc độc.' };
      }
      const target = this.findPlayerById(killTargetId);
      if (!target?.isAlive) {
        return { ok: false, error: 'Mục tiêu dùng bình độc không hợp lệ.' };
      }
      witch.witchKillAvailable = false;
      this.nightActions.witchKillTargetId = killTargetId;
    }

    witch.hasActedThisPhase = true;
    this.nightActions.witchSubmitted = true;
    this.advanceNightStep();
    return { ok: true };
  }

  public submitSeerAction(
    playerId: string,
    targetId: string,
  ): { ok: boolean; isWolf?: boolean; targetName?: string; error?: string } {
    if (this.phase !== 'NIGHT_SEER') {
      return { ok: false, error: 'Chưa đến lượt Tiên Tri.' };
    }
    const seer = this.findPlayerById(playerId);
    const isOneNight = this.settings.gameVariant === 'ONE_NIGHT';
    const seerMatch = isOneNight
      ? seer?.originalRole === 'SEER'
      : Boolean(seer?.isAlive && seer.currentRole === 'SEER');
    if (!seer || !seerMatch) {
      return { ok: false, error: 'Bạn không phải Tiên Tri.' };
    }
    if (seer.hasActedThisPhase) {
      return { ok: false, error: 'Đêm nay bạn đã soi rồi.' };
    }
    if (this.settings.gameVariant === 'NERF_4P' && seer.nerfSeerUsesLeft <= 0) {
      return { ok: false, error: 'Bản Nerf: Tiên Tri đã dùng hết 1 lần soi duy nhất!' };
    }
    if (targetId === playerId) {
      return { ok: false, error: 'Không thể tự soi chính mình.' };
    }
    const target = this.findPlayerById(targetId);
    if (!target?.isAlive) {
      return { ok: false, error: 'Người chơi không hợp lệ.' };
    }

    if (isOneNight) {
      seer.oneNightActionInfo = `Bạn đã soi ${target.name}: lá bài hiện tại là ${ROLES[target.currentRole].nameVi}!`;
      seer.hasActedThisPhase = true;
      this.nightActions.seerDone = true;
      this.schedulePhaseTimeout(5, () => this.advanceNightStep());
      this.emitUpdate();
      return { ok: true, targetName: target.name };
    }

    // Card rules:
    // - Werewolf & Big Bad Wolf & converted Cursed & Wolf-Drunk => Wolf
    // - Lycan => Seer sees Wolf!
    // - Drunk (before Night 3 pick) => Seer sees Villager ("người")
    const isWolf =
      WOLF_ROLES.has(target.currentRole) || target.currentRole === 'LYCAN';

    seer.seerHistory.push({
      targetId: target.id,
      targetName: target.name,
      isWolf,
      night: this.roundNumber,
    });
    if (this.settings.gameVariant === 'NERF_4P') {
      seer.nerfSeerUsesLeft = Math.max(0, seer.nerfSeerUsesLeft - 1);
    }
    seer.hasActedThisPhase = true;
    this.nightActions.seerDone = true;

    // Give Seer 4 seconds to read the vision before advancing automatically (or they can click done)
    this.schedulePhaseTimeout(5, () => this.advanceNightStep());
    this.emitUpdate();

    return { ok: true, isWolf, targetName: target.name };
  }

  public skipNerfSeer(playerId: string): { ok: boolean; error?: string } {
    if (this.phase !== 'NIGHT_SEER' || this.settings.gameVariant !== 'NERF_4P') {
      return { ok: false, error: 'Không thể bỏ qua lúc này.' };
    }
    const seer = this.findPlayerById(playerId);
    if (!seer?.isAlive || seer.currentRole !== 'SEER') {
      return { ok: false, error: 'Bạn không phải Tiên Tri.' };
    }
    this.advanceNightStep();
    return { ok: true };
  }

  public submitOneNightSeerCenter(
    playerId: string,
    indexA: number,
    indexB: number,
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'NIGHT_SEER' || this.settings.gameVariant !== 'ONE_NIGHT') {
      return { ok: false, error: 'Chỉ dùng trong Ma Sói Một Đêm.' };
    }
    const seer = this.findPlayerById(playerId);
    if (!seer || seer.originalRole !== 'SEER' || seer.hasActedThisPhase) {
      return { ok: false, error: 'Không thể soi lúc này.' };
    }
    if (
      indexA === indexB ||
      indexA < 0 ||
      indexB < 0 ||
      indexA >= this.oneNightCenterCards.length ||
      indexB >= this.oneNightCenterCards.length
    ) {
      return { ok: false, error: 'Phải chọn 2 lá bài giữa bàn khác nhau.' };
    }
    const roleA = ROLES[this.oneNightCenterCards[indexA]].nameVi;
    const roleB = ROLES[this.oneNightCenterCards[indexB]].nameVi;
    seer.oneNightActionInfo = `2 lá giữa bàn bạn xem được: Lá #${indexA + 1} (${roleA}) & Lá #${indexB + 1} (${roleB}).`;
    seer.hasActedThisPhase = true;
    this.nightActions.seerDone = true;
    this.schedulePhaseTimeout(5, () => this.advanceNightStep());
    this.emitUpdate();
    return { ok: true };
  }

  public submitRobberAction(
    playerId: string,
    targetId: string,
  ): { ok: boolean; stolenRole?: RoleId; error?: string } {
    if (this.phase !== 'NIGHT_ROBBER' || this.settings.gameVariant !== 'ONE_NIGHT') {
      return { ok: false, error: 'Chưa đến lượt Kẻ Trộm.' };
    }
    const robber = this.findPlayerById(playerId);
    if (!robber || robber.originalRole !== 'ROBBER' || robber.hasActedThisPhase) {
      return { ok: false, error: 'Bạn không thể hành động lúc này.' };
    }
    if (targetId === playerId) {
      return { ok: false, error: 'Phải chọn 1 người chơi khác để trộm bài.' };
    }
    const target = this.findPlayerById(targetId);
    if (!target) {
      return { ok: false, error: 'Mục tiêu không hợp lệ.' };
    }

    const robberOldRole = robber.currentRole;
    const robberOldTeam = robber.currentTeam;
    robber.currentRole = target.currentRole;
    robber.currentTeam = target.currentTeam;
    target.currentRole = robberOldRole;
    target.currentTeam = robberOldTeam;

    robber.oneNightActionInfo = `Bạn đã tráo bài với ${target.name} và nhận được vai mới: ${ROLES[robber.currentRole].nameVi}!`;
    robber.hasActedThisPhase = true;
    this.schedulePhaseTimeout(5, () => this.advanceNightStep());
    this.emitUpdate();
    return { ok: true, stolenRole: robber.currentRole };
  }

  public submitTroublemakerAction(
    playerId: string,
    targetAId: string,
    targetBId: string,
  ): { ok: boolean; error?: string } {
    if (
      this.phase !== 'NIGHT_TROUBLEMAKER' ||
      this.settings.gameVariant !== 'ONE_NIGHT'
    ) {
      return { ok: false, error: 'Chưa đến lượt Kẻ Phá Rối.' };
    }
    const tm = this.findPlayerById(playerId);
    if (!tm || tm.originalRole !== 'TROUBLEMAKER' || tm.hasActedThisPhase) {
      return { ok: false, error: 'Bạn không thể hành động lúc này.' };
    }
    if (targetAId === targetBId || targetAId === playerId || targetBId === playerId) {
      return { ok: false, error: 'Phải chọn 2 người chơi khác (không phải chính mình).' };
    }
    const pA = this.findPlayerById(targetAId);
    const pB = this.findPlayerById(targetBId);
    if (!pA || !pB) {
      return { ok: false, error: 'Người chơi không hợp lệ.' };
    }

    const roleA = pA.currentRole;
    const teamA = pA.currentTeam;
    pA.currentRole = pB.currentRole;
    pA.currentTeam = pB.currentTeam;
    pB.currentRole = roleA;
    pB.currentTeam = teamA;

    tm.oneNightActionInfo = `Bạn đã bí mật tráo bài của ${pA.name} và ${pB.name}!`;
    tm.hasActedThisPhase = true;
    this.advanceNightStep();
    return { ok: true };
  }

  public finishSeerEarly(playerId: string): void {
    if (this.phase === 'NIGHT_ROBBER') {
      const r = this.findPlayerById(playerId);
      if (r?.originalRole === 'ROBBER' && r.hasActedThisPhase) {
        this.advanceNightStep();
      }
      return;
    }
    if (this.phase !== 'NIGHT_SEER') return;
    const seer = this.findPlayerById(playerId);
    if (
      seer &&
      (seer.currentRole === 'SEER' || seer.originalRole === 'SEER') &&
      seer.hasActedThisPhase
    ) {
      this.advanceNightStep();
    }
  }

  public submitSpellcasterAction(
    playerId: string,
    targetId: string,
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'NIGHT_SPELLCASTER') {
      return { ok: false, error: 'Chưa đến lượt Người Phù Phép.' };
    }
    const sc = this.findPlayerById(playerId);
    if (!sc?.isAlive || sc.currentRole !== 'SPELLCASTER') {
      return { ok: false, error: 'Bạn không phải Người Phù Phép.' };
    }
    const target = this.findPlayerById(targetId);
    if (!target?.isAlive) {
      return { ok: false, error: 'Mục tiêu không hợp lệ.' };
    }

    this.nightActions.spellcasterTargetId = targetId;
    sc.hasActedThisPhase = true;
    this.advanceNightStep();
    return { ok: true };
  }

  public submitDrunkPick(
    playerId: string,
    cardIndex: number,
  ): { ok: boolean; newRole?: RoleId; error?: string } {
    if (this.phase !== 'NIGHT_DRUNK') {
      return { ok: false, error: 'Chưa đến lượt Say Xỉn.' };
    }
    const drunk = this.findPlayerById(playerId);
    if (!drunk?.isAlive || drunk.currentRole !== 'DRUNK') {
      return { ok: false, error: 'Bạn không phải Say Xỉn.' };
    }
    if (drunk.hasActedThisPhase) {
      return { ok: false, error: 'Bạn đã chọn bài rồi.' };
    }
    if (cardIndex < 0 || cardIndex >= this.drunkPool.length) {
      return { ok: false, error: 'Lá bài không hợp lệ.' };
    }

    const pickedRole = this.drunkPool[cardIndex];
    drunk.currentRole = pickedRole;
    drunk.currentTeam = ROLES[pickedRole].team;
    if (pickedRole === 'WITCH') {
      drunk.witchHealAvailable = true;
      drunk.witchKillAvailable = true;
    }
    drunk.hasActedThisPhase = true;
    this.drunkUsed = true;
    this.nightActions.drunkPickedIndex = cardIndex;

    this.schedulePhaseTimeout(5, () => this.advanceNightStep());
    this.emitUpdate();
    return { ok: true, newRole: pickedRole };
  }

  // ==================== NIGHT RESOLUTION & DEATH CHAINS ====================

  private killPlayer(
    player: InternalPlayer,
    reason: string,
    diedPhaseLabel: string,
    deadList: Array<{ player: InternalPlayer; reason: string }>,
    isWolfBite = false,
  ): void {
    if (!player.isAlive) return;
    player.isAlive = false;
    player.deathReason = reason;
    player.diedAtPhase = diedPhaseLabel;
    const shouldHideByWolf = isWolfBite && this.settings.hideRoleWhenBittenByWolf;
    if (this.settings.revealRoleOnDeath && !shouldHideByWolf) {
      player.revealedRole = player.currentRole;
    }
    deadList.push({ player, reason });

    // Cupid Lovers heartbreak chain
    if (player.loverPartnerId) {
      const partner = this.findPlayerById(player.loverPartnerId);
      if (partner?.isAlive) {
        this.killPlayer(
          partner,
          `Đau lòng chết theo người yêu (${player.name})`,
          diedPhaseLabel,
          deadList,
        );
      }
    }
  }

  private resolveNight(): void {
    this.clearTimer();
    const deadTonight: Array<{ player: InternalPlayer; reason: string }> = [];
    const phaseLabel = `Đêm ${this.roundNumber}`;

    // 1. Resolve Wolf attacks
    const wolfTargets = this.getPendingWolfTargets();
    for (const target of wolfTargets) {
      if (!target.isAlive) continue;

      if (target.id === this.nightActions.bodyguardTargetId) {
        if (this.settings.gameVariant === 'NERF_4P') {
          const bg = this.players.find((p) => p.isAlive && p.currentRole === 'BODYGUARD');
          if (bg) bg.nerfBodyguardSavesLeft = Math.max(0, bg.nerfBodyguardSavesLeft - 1);
        }
        continue; // Saved by Bodyguard
      }
      if (target.id === this.nightActions.witchHealTargetId) {
        continue; // Saved by Witch heal potion
      }
      if (target.currentRole === 'CURSED' && !target.isCursedConverted) {
        // Cursed turns into Werewolf instead of dying!
        target.isCursedConverted = true;
        target.currentRole = 'WEREWOLF';
        target.currentTeam = 'WEREWOLF';
        this.wolfMessages.push({
          id: crypto.randomUUID(),
          channel: 'SYSTEM',
          senderId: null,
          senderName: 'Quản Trò',
          content: `⚡ ${target.name} (Kẻ Bị Nguyền) đã bị cắn và chính thức hóa thành Ma Sói gia nhập bầy!`,
          timestamp: Date.now(),
        });
        continue;
      }
      if (target.currentRole === 'TOUGH_GUY' && target.toughGuyBittenNight === null) {
        // Tough Guy survives the first night bitten and dies the next night!
        target.toughGuyBittenNight = this.roundNumber;
        continue;
      }

      if (target.currentRole === 'DISEASED') {
        this.wolvesBlockedNextNight = true;
      }
      this.killPlayer(target, 'Bị Ma Sói cắn', phaseLabel, deadTonight, true);
    }

    // 2. Resolve Witch poison (Bodyguard protects against night kills per card text)
    if (this.nightActions.witchKillTargetId) {
      const poisonTarget = this.findPlayerById(this.nightActions.witchKillTargetId);
      if (
        poisonTarget?.isAlive &&
        poisonTarget.id !== this.nightActions.bodyguardTargetId
      ) {
        this.killPlayer(poisonTarget, 'Bị Phù Thuỷ đầu độc', phaseLabel, deadTonight);
      }
    }

    // 3. Resolve Tough Guy delayed death from previous night
    for (const p of this.players) {
      if (
        p.isAlive &&
        p.currentRole === 'TOUGH_GUY' &&
        p.toughGuyBittenNight !== null &&
        this.roundNumber >= p.toughGuyBittenNight + 1
      ) {
        this.killPlayer(
          p,
          this.settings.hideRoleWhenBittenByWolf
            ? 'Bị Ma Sói cắn (vết thương từ đêm trước)'
            : 'Vết thương từ đêm trước bộc phát (Người Cứng Cỏi)',
          phaseLabel,
          deadTonight,
          true,
        );
      }
    }

    // 4. Resolve Old Man natural death on night X (X = initial wolves + 1)
    for (const p of this.players) {
      if (
        p.isAlive &&
        p.currentRole === 'OLD_MAN' &&
        this.roundNumber === this.oldManDeathNight
      ) {
        this.killPlayer(
          p,
          `Tuổi cao sức yếu qua đời vào đêm ${this.oldManDeathNight} (Già Làng)`,
          phaseLabel,
          deadTonight,
        );
      }
    }

    // 5. Apply Spellcaster mute for today
    let mutedPlayer: InternalPlayer | undefined;
    if (this.nightActions.spellcasterTargetId) {
      mutedPlayer = this.findPlayerById(this.nightActions.spellcasterTargetId);
      if (mutedPlayer?.isAlive) {
        mutedPlayer.isMutedToday = true;
      } else {
        mutedPlayer = undefined;
      }
    }

    // 6. Announce Dawn
    this.phase = 'DAWN_RESULT';
    this.resetPlayerPhaseFlags();

    const uniqueDeadNames = Array.from(new Set(deadTonight.map((d) => d.player.name)));
    let dawnMsg =
      uniqueDeadNames.length === 0
        ? `Trời sáng rồi! Đêm thứ ${this.roundNumber} thật bình yên — không có ai thiệt mạng.`
        : `Trời sáng rồi! Đêm qua, làng ta đau buồn phát hiện ${uniqueDeadNames.join(', ')} đã thiệt mạng!`;

    if (mutedPlayer) {
      dawnMsg += ` Ngoài ra, ${mutedPlayer.name} đã bị Người Phù Phép làm câm lặng trong ngày hôm nay!`;
    }
    this.addNarration(dawnMsg, 'DAWN');

    // Check if any dead player is an un-fired Hunter
    // In NERF_4P: Hunter can ONLY shoot when hung during the day, NOT when killed at night!
    const deadHunter =
      this.settings.gameVariant === 'NERF_4P'
        ? undefined
        : deadTonight.find(
            (d) => d.player.currentRole === 'HUNTER' && !d.player.hunterFired,
          )?.player;
    if (deadHunter) {
      this.hunterPendingPlayerId = deadHunter.id;
      this.hunterReturnPhase = 'DAY_DISCUSSION';
    }

    this.schedulePhaseTimeout(6, () => this.proceedAfterDawn());
    this.emitUpdate();
  }

  private proceedAfterDawn(): void {
    this.clearTimer();
    if (this.hunterPendingPlayerId) {
      this.triggerHunterPhase(this.hunterPendingPlayerId, 'DAY_DISCUSSION');
      return;
    }
    if (this.checkAndApplyWinCondition()) return;
    this.beginDayDiscussion();
  }

  private triggerHunterPhase(
    hunterId: string,
    returnPhase: 'DAY_DISCUSSION' | 'NIGHT_START',
  ): void {
    const hunter = this.findPlayerById(hunterId);
    if (!hunter || hunter.hunterFired) {
      if (this.checkAndApplyWinCondition()) return;
      if (returnPhase === 'DAY_DISCUSSION') this.beginDayDiscussion();
      else this.beginNight();
      return;
    }

    // Check if there are any alive targets left to shoot
    const aliveTargets = this.players.filter((p) => p.isAlive);
    if (aliveTargets.length === 0) {
      hunter.hunterFired = true;
      this.hunterPendingPlayerId = null;
      this.checkAndApplyWinCondition();
      return;
    }

    this.phase = 'HUNTER_SHOT';
    this.hunterPendingPlayerId = hunterId;
    this.hunterReturnPhase = returnPhase;
    this.addNarration(
      `Thợ Săn ${hunter.name} trước khi trút hơi thở cuối cùng được quyền bắn hạ 1 người ngay lập tức!`,
      'ALERT',
    );
    this.schedulePhaseTimeout(25, () => this.skipHunterShot(hunterId));
    this.emitUpdate();
  }

  public submitHunterShot(
    playerId: string,
    targetId: string | null,
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'HUNTER_SHOT' || this.hunterPendingPlayerId !== playerId) {
      return { ok: false, error: 'Hiện không phải lượt bắn của Thợ Săn.' };
    }
    const hunter = this.findPlayerById(playerId);
    if (!hunter) return { ok: false, error: 'Không tìm thấy Thợ Săn.' };

    this.clearTimer();
    hunter.hunterFired = true;
    this.hunterPendingPlayerId = null;

    if (targetId) {
      const target = this.findPlayerById(targetId);
      if (!target?.isAlive) {
        return { ok: false, error: 'Mục tiêu không hợp lệ.' };
      }
      const chainDead: Array<{ player: InternalPlayer; reason: string }> = [];
      this.killPlayer(
        target,
        `Bị Thợ Săn ${hunter.name} bắn hạ`,
        `Ngày ${this.roundNumber}`,
        chainDead,
      );
      const deadNames = chainDead.map((d) => d.player.name).join(', ');
      this.addNarration(
        `Đoàng! Thợ Săn ${hunter.name} đã nổ súng kéo theo ${deadNames}!`,
        'ALERT',
      );

      // Edge case: if Hunter shot another Hunter? No duplicate Hunter in deck,
      // but Lover chain could theoretically kill a 2nd Hunter if customized!
      const chainedHunter = chainDead.find(
        (d) => d.player.currentRole === 'HUNTER' && !d.player.hunterFired,
      )?.player;
      if (chainedHunter) {
        this.triggerHunterPhase(
          chainedHunter.id,
          this.hunterReturnPhase ?? 'DAY_DISCUSSION',
        );
        return { ok: true };
      }
    } else {
      this.addNarration(`Thợ Săn ${hunter.name} quyết định hạ súng, không bắn ai.`, 'INFO');
    }

    if (this.checkAndApplyWinCondition()) return { ok: true };

    const nextPhase = this.hunterReturnPhase ?? 'DAY_DISCUSSION';
    this.hunterReturnPhase = null;
    if (nextPhase === 'DAY_DISCUSSION') {
      this.beginDayDiscussion();
    } else {
      this.beginNight();
    }
    return { ok: true };
  }

  private skipHunterShot(hunterId: string): void {
    this.submitHunterShot(hunterId, null);
  }

  // ==================== DAY DISCUSSION, VOTING & TRIAL ====================

  private beginDayDiscussion(): void {
    this.clearTimer();
    this.phase = 'DAY_DISCUSSION';
    this.resetPlayerPhaseFlags();
    this.discussionSkipVotes.clear();

    const modeHint =
      this.settings.gameVariant === 'ONE_NIGHT'
        ? 'Trời sáng rồi (không ai chết đêm)! Hãy tranh luận xem ai đang giữ lá Ma Sói sau các pha tráo bài!'
        : this.settings.playMode === 'SILENT_CHAT'
          ? 'Mọi người hãy thảo luận trong khung chat để tìm ra Ma Sói!'
          : 'Mọi người hãy mở mic / trò chuyện trực tiếp để biện luận tìm ra Ma Sói!';

    this.addNarration(
      this.settings.gameVariant === 'ONE_NIGHT'
        ? modeHint
        : `Ngày thứ ${this.roundNumber} bắt đầu. ${modeHint}`,
      'DAWN',
    );
    this.schedulePhaseTimeout(this.settings.discussionSeconds, () =>
      this.beginDayVote(),
    );
    this.emitUpdate();
  }

  public voteSkipDiscussion(playerId: string): {
    ok: boolean;
    advanced?: boolean;
    votedCount?: number;
    requiredCount?: number;
    error?: string;
  } {
    if (this.phase !== 'DAY_DISCUSSION') {
      return { ok: false, error: 'Hiện không ở giai đoạn thảo luận.' };
    }
    const p = this.findPlayerById(playerId);
    if (!p?.isAlive) {
      return { ok: false, error: 'Người đã chết không thể bỏ phiếu chuyển lượt.' };
    }

    this.discussionSkipVotes.add(playerId);
    p.hasActedThisPhase = true;

    const alive = this.players.filter((pl) => pl.isAlive);
    const status = this.getSkipStatus(this.discussionSkipVotes, alive);

    if (
      status.requiredCount > 0 &&
      status.votedPlayerIds.length >= status.requiredCount
    ) {
      this.beginDayVote();
      return {
        ok: true,
        advanced: true,
        votedCount: status.votedPlayerIds.length,
        requiredCount: status.requiredCount,
      };
    }

    this.emitUpdate();
    return {
      ok: true,
      advanced: false,
      votedCount: status.votedPlayerIds.length,
      requiredCount: status.requiredCount,
    };
  }

  private beginDayVote(): void {
    this.clearTimer();
    if (this.settings.gameVariant === 'ONE_NIGHT') {
      this.phase = 'ONE_NIGHT_VOTE';
      this.resetPlayerPhaseFlags();
      this.addNarration(
        'Hết giờ thảo luận! Tất cả cùng bỏ phiếu chỉ mặt 1 người nghi là Ma Sói!',
        'INFO',
      );
      this.schedulePhaseTimeout(this.settings.voteSeconds, () =>
        this.resolveOneNightVote(),
      );
      this.emitUpdate();
      return;
    }

    this.phase = 'DAY_VOTE';
    this.resetPlayerPhaseFlags();
    this.addNarration(
      'Đã đến giờ bỏ phiếu nghi ngờ! Mỗi người hãy chọn 1 người để đưa lên giàn (hoặc bỏ qua).',
      'INFO',
    );
    this.schedulePhaseTimeout(this.settings.voteSeconds, () => this.resolveDayVote());
    this.emitUpdate();
  }

  public submitDayVote(
    playerId: string,
    targetId: string | 'SKIP',
  ): { ok: boolean; error?: string } {
    if (
      this.phase !== 'DAY_VOTE' &&
      this.phase !== 'ONE_NIGHT_VOTE' &&
      this.phase !== 'WEREWORDS_VOTE'
    ) {
      return { ok: false, error: 'Hiện chưa đến lúc bỏ phiếu.' };
    }
    const voter = this.findPlayerById(playerId);
    if (!voter?.isAlive) return { ok: false, error: 'Người đã chết không thể bỏ phiếu.' };

    if (
      (this.phase === 'ONE_NIGHT_VOTE' || this.phase === 'WEREWORDS_VOTE') &&
      targetId === 'SKIP'
    ) {
      return { ok: false, error: 'Chế độ này bắt buộc chọn 1 người chơi!' };
    }

    if (targetId !== 'SKIP') {
      const target = this.findPlayerById(targetId);
      if (!target?.isAlive) return { ok: false, error: 'Mục tiêu không hợp lệ.' };
    }

    voter.votedTargetId = targetId;
    voter.hasActedThisPhase = true;

    const alive = this.players.filter((p) => p.isAlive);
    if (alive.every((p) => p.hasActedThisPhase)) {
      if (this.phase === 'ONE_NIGHT_VOTE') this.resolveOneNightVote();
      else if (this.phase === 'WEREWORDS_VOTE') this.resolveWerewordsVote();
      else this.resolveDayVote();
    } else {
      this.emitUpdate();
    }
    return { ok: true };
  }

  private resolveOneNightVote(): void {
    this.clearTimer();
    const tally = new Map<string, number>();
    for (const p of this.players) {
      if (p.votedTargetId && p.votedTargetId !== 'SKIP') {
        tally.set(p.votedTargetId, (tally.get(p.votedTargetId) ?? 0) + 1);
      }
    }

    let maxVotes = 0;
    for (const count of tally.values()) {
      if (count > maxVotes) maxVotes = count;
    }

    const executedIds =
      maxVotes >= 2
        ? Array.from(tally.entries())
            .filter(([, count]) => count === maxVotes)
            .map(([id]) => id)
        : [];

    const executedPlayers = executedIds
      .map((id) => this.findPlayerById(id))
      .filter((p): p is InternalPlayer => Boolean(p));

    executedPlayers.forEach((p) => {
      p.isAlive = false;
      p.deathReason = 'Bị treo cổ ở cuộc bỏ phiếu Một Đêm';
    });

    const anyWolfInPlay = this.players.some((p) => WOLF_ROLES.has(p.currentRole));

    if (executedPlayers.some((p) => p.currentRole === 'TANNER')) {
      const tannerNames = executedPlayers
        .filter((p) => p.currentRole === 'TANNER')
        .map((p) => p.name)
        .join(', ');
      this.finishGame(
        'TANNER',
        `Chán Đời (${tannerNames}) đã bị dân làng treo cổ đúng như mong muốn — Chán Đời thắng độc tôn!`,
      );
      return;
    }

    if (executedPlayers.some((p) => WOLF_ROLES.has(p.currentRole))) {
      const wolfNames = executedPlayers
        .filter((p) => WOLF_ROLES.has(p.currentRole))
        .map((p) => p.name)
        .join(', ');
      this.finishGame(
        'VILLAGER',
        `Dân làng đã chỉ mặt treo cổ đúng Ma Sói (${wolfNames})! Phe Dân Làng chiến thắng!`,
      );
      return;
    }

    if (!anyWolfInPlay && executedPlayers.length === 0) {
      this.finishGame(
        'VILLAGER',
        'Cả 2 lá Ma Sói đều nằm ở giữa bàn và không ai bị treo cổ oan! Phe Dân Làng chiến thắng!',
      );
      return;
    }

    if (!anyWolfInPlay && executedPlayers.length > 0) {
      this.finishGame(
        'WEREWOLF',
        `Không có Ma Sói nào trong tay người chơi nhưng làng vẫn treo cổ nhầm ${executedPlayers.map((p) => p.name).join(', ')}!`,
      );
      return;
    }

    const realWolves = this.players
      .filter((p) => WOLF_ROLES.has(p.currentRole))
      .map((p) => p.name)
      .join(', ');
    this.finishGame(
      'WEREWOLF',
      executedPlayers.length === 0
        ? `Số phiếu hòa mỗi người 1 phiếu nên không ai bị treo cổ — Ma Sói (${realWolves}) đã thoát nạn và thắng!`
        : `Dân làng treo cổ nhầm người vô tội! Ma Sói thật sự là ${realWolves} đã chiến thắng!`,
    );
  }

  private resolveDayVote(): void {
    this.clearTimer();
    const alive = this.players.filter((p) => p.isAlive);

    const tally = new Map<string, number>();
    let skipCount = 0;

    for (const p of alive) {
      if (!p.votedTargetId || p.votedTargetId === 'SKIP') {
        skipCount += 1;
      } else {
        tally.set(p.votedTargetId, (tally.get(p.votedTargetId) ?? 0) + 1);
      }
    }

    let topTargetId: string | null = null;
    let topVotes = 0;
    let isTie = false;

    for (const [targetId, count] of tally.entries()) {
      if (count > topVotes) {
        topVotes = count;
        topTargetId = targetId;
        isTie = false;
      } else if (count === topVotes) {
        isTie = true;
      }
    }

    if (!topTargetId || isTie || topVotes === 0 || skipCount > topVotes) {
      const reason = isTie
        ? 'Số phiếu nghi ngờ hòa nhau — hôm nay không ai bị đưa lên giàn.'
        : 'Đa số dân làng chọn bỏ qua — hôm nay không ai bị treo cổ.';
      this.addNarration(reason, 'INFO');
      if (this.checkAndApplyWinCondition()) return;
      this.beginNight();
      return;
    }

    const accused = this.findPlayerById(topTargetId);
    if (!accused) {
      this.beginNight();
      return;
    }

    this.beginDayTrial(accused);
  }

  private beginDayTrial(accused: InternalPlayer): void {
    this.clearTimer();
    this.phase = 'DAY_TRIAL';
    this.trialAccusedId = accused.id;
    this.resetPlayerPhaseFlags();

    // Card rule: Pacifist (Người Tốt) always casts 'SAVE' on trial!
    for (const p of this.players) {
      if (p.isAlive && p.id !== accused.id && p.currentRole === 'PACIFIST') {
        p.trialVote = 'SAVE';
        p.hasActedThisPhase = true;
      }
    }

    this.addNarration(
      `${accused.name} đã bị đưa lên giàn! Cả làng hãy bỏ phiếu: Treo cổ hay Tha mạng?`,
      'ALERT',
    );
    this.schedulePhaseTimeout(30, () => this.resolveDayTrial());
    this.emitUpdate();
  }

  public submitTrialVote(
    playerId: string,
    vote: 'HANG' | 'SAVE',
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'DAY_TRIAL') {
      return { ok: false, error: 'Không có phiên xét xử nào đang diễn ra.' };
    }
    const voter = this.findPlayerById(playerId);
    if (!voter?.isAlive) return { ok: false, error: 'Bạn không thể bỏ phiếu.' };
    if (voter.id === this.trialAccusedId) {
      return { ok: false, error: 'Người đang bị lên giàn không tự bỏ phiếu.' };
    }

    // Pacifist's vote is ALWAYS 'SAVE' per card rule
    if (voter.currentRole === 'PACIFIST') {
      voter.trialVote = 'SAVE';
      voter.hasActedThisPhase = true;
      this.emitUpdate();
      return { ok: true };
    }

    voter.trialVote = vote;
    voter.hasActedThisPhase = true;

    const eligibleVoters = this.players.filter(
      (p) => p.isAlive && p.id !== this.trialAccusedId,
    );
    if (eligibleVoters.every((p) => p.hasActedThisPhase)) {
      this.resolveDayTrial();
    } else {
      this.emitUpdate();
    }
    return { ok: true };
  }

  private resolveDayTrial(): void {
    this.clearTimer();
    const accused = this.trialAccusedId ? this.findPlayerById(this.trialAccusedId) : null;
    this.trialAccusedId = null;

    if (!accused?.isAlive) {
      this.beginNight();
      return;
    }

    const voters = this.players.filter((p) => p.isAlive && p.id !== accused.id);
    let hangVotes = 0;
    let saveVotes = 0;
    for (const v of voters) {
      if (v.trialVote === 'HANG') hangVotes += 1;
      else saveVotes += 1; // Unvoted defaults to save (mercy)
    }

    if (hangVotes > saveVotes) {
      // Check Prince immunity!
      if (accused.currentRole === 'PRINCE' && !accused.revealedRole) {
        accused.revealedRole = 'PRINCE';
        this.addNarration(
          `Dân làng quyết định treo cổ ${accused.name} (${hangVotes}-${saveVotes})... NHƯNG ${accused.name} đã tiết lộ thân phận HOÀNG TỬ và được miễn tội chết!`,
          'ALERT',
        );
        if (this.checkAndApplyWinCondition()) return;
        this.beginNight();
        return;
      }

      const chainDead: Array<{ player: InternalPlayer; reason: string }> = [];
      this.killPlayer(
        accused,
        `Bị dân làng treo cổ (${hangVotes} - ${saveVotes})`,
        `Ngày ${this.roundNumber}`,
        chainDead,
      );
      const deadNames = chainDead.map((d) => d.player.name).join(', ');
      this.addNarration(
        `Với tỉ số ${hangVotes} Treo cổ - ${saveVotes} Tha, ${deadNames} đã bị hành quyết!`,
        'ALERT',
      );

      // Tanner (Chán Đời) wins immediately if hung!
      if (accused.currentRole === 'TANNER') {
        this.finishGame(
          'TANNER',
          `Chán Đời ${accused.name} đã đạt được tâm nguyện bị dân làng treo cổ và giành chiến thắng!`,
        );
        return;
      }

      const deadHunter = chainDead.find(
        (d) => d.player.currentRole === 'HUNTER' && !d.player.hunterFired,
      )?.player;
      if (deadHunter) {
        this.triggerHunterPhase(deadHunter.id, 'NIGHT_START');
        return;
      }
    } else {
      this.addNarration(
        `Với tỉ số ${hangVotes} Treo cổ - ${saveVotes} Tha, ${accused.name} được trả tự do!`,
        'INFO',
      );
    }

    if (this.checkAndApplyWinCondition()) return;
    this.beginNight();
  }

  // ==================== WEREWORDS (MA SÓI ĐOÁN TỪ) ====================

  private beginWerewordsPlay(): void {
    this.clearTimer();
    this.roundNumber = 1;
    this.phase = 'WEREWORDS_PLAY';
    this.resetPlayerPhaseFlags();
    const mayor = this.players.find((p) => p.currentRole === 'MAYOR');
    const seconds = Math.max(60, this.settings.discussionSeconds || 240);
    this.addNarration(
      `Bắt đầu Ma Sói Đoán Từ! Chủ đề: "${this.werewordsCategory}". Mọi người có ${Math.round(seconds / 60)} phút đặt câu hỏi Có/Không cho Thị Trưởng ${mayor?.name ?? ''}!`,
      'DAWN',
    );
    this.schedulePhaseTimeout(seconds, () => this.beginWerewordsVote());
    this.emitUpdate();
  }

  public submitWerewordsToken(
    playerId: string,
    type: WerewordsTokenType,
    questionNote?: string,
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'WEREWORDS_PLAY') {
      return { ok: false, error: 'Chưa đến giai đoạn đoán từ.' };
    }
    const mayor = this.findPlayerById(playerId);
    if (!mayor || mayor.currentRole !== 'MAYOR') {
      return { ok: false, error: 'Chỉ Thị Trưởng mới có thể trả lời thẻ.' };
    }

    const labelMap: Record<WerewordsTokenType, string> = {
      YES: '✅ Có',
      NO: '❌ Không',
      MAYBE: '🤔 Có thể / Tùy',
      SO_CLOSE: '🔥 Gần đúng rồi!',
      WRONG: '🚫 Lạc hướng rồi',
    };

    this.werewordsTokens.push({
      id: crypto.randomUUID(),
      type,
      label: labelMap[type],
      questionNote: questionNote?.trim().slice(0, 80) || undefined,
      timestamp: Date.now(),
    });
    if (this.werewordsTokens.length > 40) this.werewordsTokens.shift();
    this.emitUpdate();
    return { ok: true };
  }

  public submitWerewordsGuessed(
    playerId: string,
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'WEREWORDS_PLAY') {
      return { ok: false, error: 'Không ở giai đoạn đoán từ.' };
    }
    const mayor = this.findPlayerById(playerId);
    if (!mayor || mayor.currentRole !== 'MAYOR') {
      return { ok: false, error: 'Chỉ Thị Trưởng mới có quyền xác nhận đã đoán trúng từ khóa.' };
    }
    this.handleWerewordsWordGuessed(mayor.name);
    return { ok: true };
  }

  private handleWerewordsWordGuessed(byName: string): void {
    this.clearTimer();
    this.phase = 'WEREWORDS_WOLF_GUESS';
    this.resetPlayerPhaseFlags();
    this.addNarration(
      `CHÍNH XÁC! (${byName}) Từ khóa bí mật là "${this.werewordsWord}"! Ma Sói có 1 cơ hội cuối chỉ đúng Tiên Tri để lật kèo!`,
      'ALERT',
    );
    this.schedulePhaseTimeout(25, () =>
      this.finishGame(
        'VILLAGER',
        `Cả làng đoán đúng từ khóa "${this.werewordsWord}" và Ma Sói hết giờ chỉ điểm Tiên Tri! Phe Dân Làng chiến thắng!`,
      ),
    );
    this.emitUpdate();
  }

  public submitWerewordsWolfGuess(
    playerId: string,
    targetId: string,
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'WEREWORDS_WOLF_GUESS') {
      return { ok: false, error: 'Hiện không phải lúc Sói chỉ điểm Tiên Tri.' };
    }
    const wolf = this.findPlayerById(playerId);
    if (!wolf || !WOLF_ROLES.has(wolf.currentRole)) {
      return { ok: false, error: 'Chỉ Ma Sói mới được chỉ điểm Tiên Tri.' };
    }
    const target = this.findPlayerById(targetId);
    if (!target) return { ok: false, error: 'Mục tiêu không hợp lệ.' };

    if (target.currentRole === 'SEER') {
      this.finishGame(
        'WEREWOLF',
        `Cả làng đoán được "${this.werewordsWord}", NHƯNG Ma Sói ${wolf.name} đã chỉ đúng Tiên Tri ${target.name} và lật kèo chiến thắng!`,
      );
    } else {
      this.finishGame(
        'VILLAGER',
        `Cả làng đoán đúng "${this.werewordsWord}" và Ma Sói ${wolf.name} đoán nhầm ${target.name}! Phe Dân Làng chiến thắng!`,
      );
    }
    return { ok: true };
  }

  private beginWerewordsVote(): void {
    this.clearTimer();
    this.phase = 'WEREWORDS_VOTE';
    this.resetPlayerPhaseFlags();
    this.addNarration(
      `Hết giờ mà chưa đoán ra từ khóa "${this.werewordsWord}"! Cả làng hãy bỏ phiếu chỉ mặt Ma Sói!`,
      'ALERT',
    );
    this.schedulePhaseTimeout(this.settings.voteSeconds, () =>
      this.resolveWerewordsVote(),
    );
    this.emitUpdate();
  }

  private resolveWerewordsVote(): void {
    this.clearTimer();
    const tally = new Map<string, number>();
    for (const p of this.players) {
      if (p.votedTargetId && p.votedTargetId !== 'SKIP') {
        tally.set(p.votedTargetId, (tally.get(p.votedTargetId) ?? 0) + 1);
      }
    }

    let maxVotes = 0;
    for (const count of tally.values()) {
      if (count > maxVotes) maxVotes = count;
    }

    const topPlayers = Array.from(tally.entries())
      .filter(([, count]) => count === maxVotes && maxVotes > 0)
      .map(([id]) => this.findPlayerById(id))
      .filter((p): p is InternalPlayer => Boolean(p));

    const caughtWolf = topPlayers.find((p) => WOLF_ROLES.has(p.currentRole));
    if (caughtWolf && topPlayers.length === 1) {
      this.finishGame(
        'VILLAGER',
        `Dù không đoán ra từ khóa "${this.werewordsWord}", cả làng đã vạch mặt đúng Ma Sói ${caughtWolf.name}! Phe Dân Làng chiến thắng!`,
      );
    } else {
      const realWolves = this.players
        .filter((p) => WOLF_ROLES.has(p.currentRole))
        .map((p) => p.name)
        .join(', ');
      this.finishGame(
        'WEREWOLF',
        `Không đoán ra từ khóa "${this.werewordsWord}" và cũng không bắt đúng Ma Sói (${realWolves})! Phe Ma Sói chiến thắng!`,
      );
    }
  }

  // ==================== WIN CONDITIONS ====================

  private checkAndApplyWinCondition(): boolean {
    const alive = this.players.filter((p) => p.isAlive);
    const aliveWolves = alive.filter((p) => WOLF_ROLES.has(p.currentRole));
    const aliveVillagers = alive.filter((p) => !WOLF_ROLES.has(p.currentRole));

    // Lovers win condition: if exactly 2 alive and they are Lovers (especially mixed)
    if (
      alive.length === 2 &&
      alive[0].loverPartnerId === alive[1].id &&
      alive[1].loverPartnerId === alive[0].id
    ) {
      const hasMixedTeams = alive[0].currentTeam !== alive[1].currentTeam;
      if (hasMixedTeams) {
        this.finishGame(
          'LOVERS',
          `Cặp đôi ${alive[0].name} & ${alive[1].name} đã vượt qua mọi âm mưu để sống sót cuối cùng!`,
        );
        return true;
      }
    }

    if (aliveWolves.length === 0) {
      this.finishGame(
        'VILLAGER',
        'Tất cả Ma Sói đã bị tiêu diệt! Ngôi làng bình yên trở lại.',
      );
      return true;
    }

    // Werewolf card rule: "Phe Sói thắng khi số Sói bằng số Dân."
    if (aliveWolves.length >= aliveVillagers.length) {
      this.finishGame(
        'WEREWOLF',
        `Số lượng Sói (${aliveWolves.length}) đã ngang bằng hoặc áp đảo Dân Làng (${aliveVillagers.length})! Phe Ma Sói thống trị ngôi làng.`,
      );
      return true;
    }

    return false;
  }

  private finishGame(winner: Team, reason: string): void {
    this.clearTimer();
    this.phase = 'GAME_OVER';
    this.phaseSkipVotes.clear();
    this.discussionSkipVotes.clear();
    this.winner = winner;
    this.winReason = reason;
    this.players.forEach((p) => {
      p.revealedRole = p.currentRole;
    });
    this.addNarration(`KẾT THÚC VÁN ĐẤU! ${reason}`, 'VICTORY');
    this.emitUpdate();
  }

  // ==================== CHAT & NARRATION ====================

  public sendChatMessage(
    playerId: string,
    channel: 'PUBLIC' | 'WOLF' | 'GHOST',
    rawContent: string,
  ): { ok: boolean; error?: string } {
    const player = this.findPlayerById(playerId);
    if (!player) return { ok: false, error: 'Người chơi không tồn tại.' };

    const content = rawContent.trim().slice(0, 400);
    if (!content) return { ok: false, error: 'Tin nhắn trống.' };

    const mentionedPlayerIds = this.extractMentionedPlayerIds(content);

    if (channel === 'GHOST') {
      if (player.isAlive && this.phase !== 'GAME_OVER') {
        return { ok: false, error: 'Chỉ hồn ma mới chat trong kênh này.' };
      }
      this.ghostMessages.push({
        id: crypto.randomUUID(),
        channel: 'GHOST',
        senderId: player.id,
        senderName: player.name,
        content,
        mentionedPlayerIds,
        timestamp: Date.now(),
      });
      if (this.ghostMessages.length > 100) this.ghostMessages.shift();
      this.emitUpdate();
      return { ok: true };
    }

    if (channel === 'WOLF') {
      if (
        !player.isAlive ||
        !WOLF_ROLES.has(player.currentRole) ||
        this.phase !== 'NIGHT_WOLF'
      ) {
        return { ok: false, error: 'Chỉ Ma Sói còn sống mới chat được vào ban đêm.' };
      }
      this.wolfMessages.push({
        id: crypto.randomUUID(),
        channel: 'WOLF',
        senderId: player.id,
        senderName: player.name,
        content,
        mentionedPlayerIds,
        timestamp: Date.now(),
      });
      if (this.wolfMessages.length > 100) this.wolfMessages.shift();
      this.emitUpdate();
      return { ok: true };
    }

    // PUBLIC channel
    if (this.phase !== 'LOBBY' && this.phase !== 'GAME_OVER') {
      if (!player.isAlive) {
        return { ok: false, error: 'Bạn đã chết! Hãy dùng kênh Hồn Ma.' };
      }
      if (player.isMutedToday) {
        return {
          ok: false,
          error: 'Bạn đã bị Người Phù Phép làm câm lặng trong ngày hôm nay!',
        };
      }
      if (
        this.phase !== 'DAY_DISCUSSION' &&
        this.phase !== 'DAY_VOTE' &&
        this.phase !== 'ONE_NIGHT_VOTE' &&
        this.phase !== 'DAY_TRIAL' &&
        this.phase !== 'DAWN_RESULT' &&
        this.phase !== 'WEREWORDS_PLAY' &&
        this.phase !== 'WEREWORDS_VOTE'
      ) {
        return { ok: false, error: 'Ban đêm cả làng phải giữ im lặng!' };
      }
    }

    this.publicMessages.push({
      id: crypto.randomUUID(),
      channel: 'PUBLIC',
      senderId: player.id,
      senderName: player.name,
      content,
      mentionedPlayerIds,
      timestamp: Date.now(),
    });
    if (this.publicMessages.length > 150) this.publicMessages.shift();

    // Auto-detect exact secret word in Werewords Silent Chat (from Villager/Seer, not Mayor/Wolf)
    if (
      this.phase === 'WEREWORDS_PLAY' &&
      this.werewordsWord &&
      player.currentRole !== 'MAYOR' &&
      !WOLF_ROLES.has(player.currentRole) &&
      content.toLowerCase().includes(this.werewordsWord.toLowerCase())
    ) {
      this.handleWerewordsWordGuessed(`${player.name} đã đoán trúng`);
      return { ok: true };
    }

    this.emitUpdate();
    return { ok: true };
  }

  private extractMentionedPlayerIds(content: string): string[] {
    if (!content.includes('@')) return [];
    const lowerContent = content.toLowerCase();
    const mentioned = new Set<string>();

    // Longest names first so "@Minh Anh" takes precedence over "@Minh"
    const sortedPlayers = [...this.players].sort(
      (a, b) => b.name.length - a.name.length,
    );

    let masked = lowerContent;
    for (const p of sortedPlayers) {
      const needle = `@${p.name.toLowerCase()}`;
      let searchFrom = 0;
      while (true) {
        const idx = masked.indexOf(needle, searchFrom);
        if (idx === -1) break;
        const afterChar = masked[idx + needle.length];
        if (!afterChar || /[\s.,!?;:)\]]/.test(afterChar)) {
          mentioned.add(p.id);
          masked =
            masked.slice(0, idx) +
            ' '.repeat(needle.length) +
            masked.slice(idx + needle.length);
        }
        searchFrom = idx + needle.length;
      }
    }

    return Array.from(mentioned);
  }

  private addNarration(text: string, mood: NarrationEvent['mood']): void {
    this.narrationLog.push({
      id: crypto.randomUUID(),
      text,
      mood,
      timestamp: Date.now(),
    });
    if (this.narrationLog.length > 80) {
      this.narrationLog.shift();
    }
  }

  private emitUpdate(): void {
    this.onStateChange();
    this.scheduleBotActions();
  }

  private pickRandom<T>(items: readonly T[]): T | undefined {
    if (items.length === 0) return undefined;
    return items[Math.floor(Math.random() * items.length)];
  }

  private scheduleBotActions(): void {
    if (this.phase === 'LOBBY' || this.phase === 'GAME_OVER') return;
    if (!this.players.some((p) => p.isBot)) return;
    if (this.botTimer) return;

    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      this.executeBotStep();
    }, 800);
  }

  private executeBotStep(): void {
    if (this.phase === 'LOBBY' || this.phase === 'GAME_OVER') return;
    const alive = this.players.filter((p) => p.isAlive);

    switch (this.phase) {
      case 'ROLE_REVEAL': {
        for (const bot of this.players) {
          if (bot.isBot && !this.roleRevealReadyIds.has(bot.id)) {
            this.confirmRoleViewed(bot.id);
            if (this.phase !== 'ROLE_REVEAL') return;
          }
        }
        return;
      }

      case 'NIGHT_CUPID': {
        const cupid = alive.find((p) => p.isBot && p.currentRole === 'CUPID');
        if (!cupid || alive.length < 2) return;
        const shuffled = shuffleArray(alive);
        this.submitCupidAction(cupid.id, shuffled[0].id, shuffled[1].id);
        return;
      }

      case 'NIGHT_BODYGUARD': {
        const bg = alive.find((p) => p.isBot && p.currentRole === 'BODYGUARD');
        if (!bg) return;
        const candidates = alive.filter(
          (p) =>
            (this.settings.gameVariant !== 'NERF_4P' || p.id !== bg.id) &&
            (this.settings.allowConsecutiveProtect || p.id !== bg.lastProtectedId),
        );
        const target = this.pickRandom(candidates) ?? alive[0];
        if (target) this.submitBodyguardAction(bg.id, target.id);
        return;
      }

      case 'NIGHT_WOLF': {
        if (this.settings.gameVariant === 'ONE_NIGHT') {
          const wolfBots = this.players.filter(
            (p) => p.isBot && WOLF_ROLES.has(p.originalRole) && !p.hasActedThisPhase,
          );
          if (wolfBots.length === 0) return;
          const allWolves = this.players.filter((p) => WOLF_ROLES.has(p.originalRole));
          if (allWolves.length === 1) {
            this.submitOneNightWolfPeek(wolfBots[0].id, Math.floor(Math.random() * 3));
          } else {
            for (const w of wolfBots) {
              this.confirmOneNightWolf(w.id);
              if (this.phase !== 'NIGHT_WOLF') return;
            }
          }
          return;
        }

        const wolfBots = alive.filter(
          (p) => p.isBot && WOLF_ROLES.has(p.currentRole) && !p.hasActedThisPhase,
        );
        if (wolfBots.length === 0) return;

        if (this.settings.gameVariant === 'NERF_4P' && this.roundNumber === 1) {
          for (const w of wolfBots) {
            this.confirmOneNightWolf(w.id);
            if (this.phase !== 'NIGHT_WOLF') return;
          }
          return;
        }

        if (this.wolvesBlockedTonight) {
          const anyHumanWolf = alive.some(
            (p) => !p.isBot && WOLF_ROLES.has(p.currentRole),
          );
          if (!anyHumanWolf) {
            this.advanceNightStep();
          }
          return;
        }

        const nonWolves = alive.filter((p) => !WOLF_ROLES.has(p.currentRole));
        const primary = this.pickRandom(nonWolves) ?? this.pickRandom(alive);
        if (!primary) return;

        let secondaryId: string | null = null;
        if (this.isBigBadWolfAlive() && Math.random() < 0.7) {
          const adjNonWolves = nonWolves.filter((p) =>
            this.areAliveSeatsAdjacent(primary.id, p.id),
          );
          const sec = this.pickRandom(adjNonWolves);
          if (sec) secondaryId = sec.id;
        }

        for (const w of wolfBots) {
          this.submitWolfAction(w.id, primary.id, secondaryId, true);
          if (this.phase !== 'NIGHT_WOLF') return;
        }
        return;
      }

      case 'NIGHT_WITCH': {
        const witch = alive.find((p) => p.isBot && p.currentRole === 'WITCH');
        if (!witch) return;
        const wounded = this.getMortallyWoundedByWolvesTonight();
        let healId: string | null = null;
        if (witch.witchHealAvailable && wounded.length > 0) {
          const selfAttacked = wounded.find((w) => w.id === witch.id);
          if (selfAttacked) healId = selfAttacked.id;
          else if (Math.random() < 0.75) healId = wounded[0].id;
        }

        let killId: string | null = null;
        if (witch.witchKillAvailable && this.roundNumber >= 2 && Math.random() < 0.35) {
          const targets = alive.filter((p) => p.id !== witch.id && p.id !== healId);
          killId = this.pickRandom(targets)?.id ?? null;
        }

        this.submitWitchAction(witch.id, healId, killId);
        return;
      }

      case 'NIGHT_SEER': {
        const seer =
          this.settings.gameVariant === 'ONE_NIGHT'
            ? this.players.find((p) => p.isBot && p.originalRole === 'SEER')
            : alive.find((p) => p.isBot && p.currentRole === 'SEER');
        if (!seer) return;
        if (!seer.hasActedThisPhase) {
          if (this.settings.gameVariant === 'ONE_NIGHT' && Math.random() < 0.5) {
            this.submitOneNightSeerCenter(seer.id, 0, 1);
            return;
          }
          const checkedIds = new Set(seer.seerHistory.map((h) => h.targetId));
          const uninspected = alive.filter(
            (p) => p.id !== seer.id && !checkedIds.has(p.id),
          );
          const target =
            this.pickRandom(uninspected) ??
            this.pickRandom(alive.filter((p) => p.id !== seer.id));
          if (target) this.submitSeerAction(seer.id, target.id);
        } else {
          this.finishSeerEarly(seer.id);
        }
        return;
      }

      case 'NIGHT_ROBBER': {
        const robber = this.players.find(
          (p) => p.isBot && p.originalRole === 'ROBBER',
        );
        if (!robber) return;
        if (!robber.hasActedThisPhase) {
          const target = this.pickRandom(this.players.filter((p) => p.id !== robber.id));
          if (target) this.submitRobberAction(robber.id, target.id);
        } else {
          this.finishSeerEarly(robber.id);
        }
        return;
      }

      case 'NIGHT_TROUBLEMAKER': {
        const tm = this.players.find(
          (p) => p.isBot && p.originalRole === 'TROUBLEMAKER',
        );
        if (!tm || tm.hasActedThisPhase) return;
        const others = shuffleArray(this.players.filter((p) => p.id !== tm.id));
        if (others.length >= 2) {
          this.submitTroublemakerAction(tm.id, others[0].id, others[1].id);
        }
        return;
      }

      case 'NIGHT_SPELLCASTER': {
        const sc = alive.find((p) => p.isBot && p.currentRole === 'SPELLCASTER');
        if (!sc) return;
        const target =
          this.pickRandom(alive.filter((p) => p.id !== sc.id)) ?? alive[0];
        if (target) this.submitSpellcasterAction(sc.id, target.id);
        return;
      }

      case 'NIGHT_DRUNK': {
        const drunk = alive.find((p) => p.isBot && p.currentRole === 'DRUNK');
        if (!drunk) return;
        if (!drunk.hasActedThisPhase) {
          this.submitDrunkPick(drunk.id, Math.floor(Math.random() * 3));
        } else {
          this.advanceNightStep();
        }
        return;
      }

      case 'HUNTER_SHOT': {
        const hunterId = this.hunterPendingPlayerId;
        if (!hunterId) return;
        const hunter = this.findPlayerById(hunterId);
        if (!hunter?.isBot) return;
        const target = this.pickRandom(alive.filter((p) => p.id !== hunter.id)) ?? null;
        this.submitHunterShot(hunter.id, target?.id ?? null);
        return;
      }

      case 'DAY_DISCUSSION': {
        if (
          this.settings.playMode === 'SILENT_CHAT' &&
          this.botChatSentRound !== this.roundNumber
        ) {
          this.botChatSentRound = this.roundNumber;
          const chatBots = shuffleArray(
            alive.filter((p) => p.isBot && !p.isMutedToday),
          ).slice(0, 2);

          for (const bot of chatBots) {
            const other = this.pickRandom(alive.filter((p) => p.id !== bot.id));
            if (!other) continue;
            const knownWolf = bot.seerHistory.find(
              (h) => h.isWolf && this.findPlayerById(h.targetId)?.isAlive,
            );
            const line = knownWolf
              ? `Mọi người chú ý @${knownWolf.targetName} nhé, đêm qua tôi thấy rất khả nghi!`
              : this.pickRandom([
                  `Hôm nay @${other.name} thấy sao, chia sẻ góc nhìn đi?`,
                  `Theo mình @${other.name} đêm qua hơi im ắng đó nha.`,
                  `Mình nghĩ mọi người nên cẩn thận quan sát @${other.name}.`,
                ]) ?? `Đêm qua căng thẳng thật sự!`;
            this.sendChatMessage(bot.id, 'PUBLIC', line);
          }
        }

        // If no alive humans remain, let bots vote skip cleanly among themselves
        const aliveHumans = alive.filter((p) => !p.isBot);
        if (aliveHumans.length === 0) {
          const botVoters = alive.filter((p) => p.isBot && !p.hasActedThisPhase);
          for (const bot of botVoters) {
            this.voteSkipDiscussion(bot.id);
            if (this.phase !== 'DAY_DISCUSSION') return;
          }
        }
        return;
      }

      case 'DAY_VOTE':
      case 'ONE_NIGHT_VOTE':
      case 'WEREWORDS_VOTE': {
        const mustVote = this.phase !== 'DAY_VOTE';
        const botVoters = alive.filter((p) => p.isBot && !p.hasActedThisPhase);
        for (const bot of botVoters) {
          const knownWolf = bot.seerHistory.find(
            (h) => h.isWolf && this.findPlayerById(h.targetId)?.isAlive,
          );
          let targetId: string | 'SKIP' = mustVote ? '' : 'SKIP';

          if (knownWolf) {
            targetId = knownWolf.targetId;
          } else if (mustVote || Math.random() < 0.8) {
            const pool = WOLF_ROLES.has(bot.currentRole)
              ? alive.filter((p) => !WOLF_ROLES.has(p.currentRole))
              : alive.filter((p) => p.id !== bot.id);
            targetId =
              this.pickRandom(pool)?.id ??
              this.pickRandom(alive.filter((p) => p.id !== bot.id))?.id ??
              alive[0].id;
          }

          this.submitDayVote(bot.id, targetId);
          if (
            this.phase !== 'DAY_VOTE' &&
            this.phase !== 'ONE_NIGHT_VOTE' &&
            this.phase !== 'WEREWORDS_VOTE'
          ) {
            return;
          }
        }
        return;
      }

      case 'WEREWORDS_WOLF_GUESS': {
        const wolf = this.players.find(
          (p) => p.isBot && WOLF_ROLES.has(p.currentRole),
        );
        if (!wolf) return;
        const target =
          this.pickRandom(this.players.filter((p) => p.id !== wolf.id)) ??
          this.players[0];
        if (target) this.submitWerewordsWolfGuess(wolf.id, target.id);
        return;
      }

      case 'WEREWORDS_PLAY': {
        if (this.botChatSentRound !== 1) {
          this.botChatSentRound = 1;
          const asker = alive.find(
            (p) => p.isBot && p.currentRole !== 'MAYOR',
          );
          if (asker && this.settings.playMode === 'SILENT_CHAT') {
            this.sendChatMessage(
              asker.id,
              'PUBLIC',
              `Từ khóa chủ đề "${this.werewordsCategory}" có ăn được / cầm tay được không Thị Trưởng?`,
            );
          }
        }
        return;
      }

      case 'DAY_TRIAL': {
        const accused = this.trialAccusedId
          ? this.findPlayerById(this.trialAccusedId)
          : null;
        const botVoters = alive.filter(
          (p) => p.isBot && p.id !== this.trialAccusedId && !p.hasActedThisPhase,
        );
        for (const bot of botVoters) {
          let decision: 'HANG' | 'SAVE' = Math.random() < 0.6 ? 'HANG' : 'SAVE';
          if (WOLF_ROLES.has(bot.currentRole) && accused) {
            decision = WOLF_ROLES.has(accused.currentRole) ? 'SAVE' : 'HANG';
          }
          this.submitTrialVote(bot.id, decision);
          if (this.phase !== 'DAY_TRIAL') return;
        }
        return;
      }
    }
  }

  // ==================== PERSONALIZED SNAPSHOT ====================

  public getSnapshotForPlayer(viewerId: string | null): GameStateSnapshot {
    const viewer = viewerId ? this.findPlayerById(viewerId) : undefined;
    const isOneNight = this.settings.gameVariant === 'ONE_NIGHT';
    const isWerewords = this.settings.gameVariant === 'WEREWORDS';
    const isViewerWolf = Boolean(
      viewer &&
        (isOneNight
          ? WOLF_ROLES.has(viewer.originalRole)
          : WOLF_ROLES.has(viewer.currentRole)) &&
        this.phase !== 'LOBBY',
    );
    const isViewerDead = Boolean(viewer && !viewer.isAlive);

    const playersPublic = this.players.map((p) => {
      // Wolves know who other wolves are! (In One Night, check originalRole until GAME_OVER)
      let visibleRole = p.revealedRole;
      if (
        !visibleRole &&
        isViewerWolf &&
        WOLF_ROLES.has(isOneNight ? p.originalRole : p.currentRole) &&
        this.phase !== 'LOBBY'
      ) {
        visibleRole = isOneNight ? p.originalRole : p.currentRole;
      }

      return {
        id: p.id,
        name: p.name,
        seatIndex: p.seatIndex,
        isHost: p.isHost,
        isBot: p.isBot,
        isConnected: p.isConnected,
        isAlive: p.isAlive,
        isMutedToday: p.isMutedToday,
        revealedRole: visibleRole,
        deathReason: p.deathReason,
        diedAtPhase: p.diedAtPhase,
        hasActedThisPhase: p.hasActedThisPhase,
        votedTargetId:
          this.phase === 'DAY_VOTE' ||
          this.phase === 'ONE_NIGHT_VOTE' ||
          this.phase === 'WEREWORDS_VOTE' ||
          this.phase === 'DAY_TRIAL'
            ? p.votedTargetId
            : null,
        trialVote:
          this.phase === 'DAY_TRIAL'
            ? p.currentRole === 'PACIFIST' && p.id !== viewer?.id
              ? null // Hide Pacifist's automatic save vote until tally so role isn't leaked prematurely
              : p.trialVote
            : null,
      };
    });

    let privateState: PrivatePlayerState | null = null;
    if (viewer && this.phase !== 'LOBBY') {
      const partner = viewer.loverPartnerId
        ? this.findPlayerById(viewer.loverPartnerId)
        : undefined;
      const wounded =
        viewer.currentRole === 'WITCH' && this.phase === 'NIGHT_WITCH'
          ? this.getMortallyWoundedByWolvesTonight().map((t) => ({
              id: t.id,
              name: t.name,
            }))
          : [];

      const visibleCurrentRole =
        isOneNight && this.phase !== 'GAME_OVER'
          ? viewer.originalRole
          : viewer.currentRole;
      const visibleCurrentTeam =
        isOneNight && this.phase !== 'GAME_OVER'
          ? ROLES[viewer.originalRole].team
          : viewer.currentTeam;

      const knowsWereword =
        isWerewords &&
        (viewer.currentRole === 'MAYOR' ||
          viewer.currentRole === 'SEER' ||
          WOLF_ROLES.has(viewer.currentRole));

      privateState = {
        playerId: viewer.id,
        originalRole: viewer.originalRole,
        currentRole: visibleCurrentRole,
        currentTeam: visibleCurrentTeam,
        loverPartnerId: viewer.loverPartnerId,
        loverPartnerName: partner?.name ?? null,
        witchHealAvailable: viewer.witchHealAvailable,
        witchKillAvailable: viewer.witchKillAvailable,
        lastProtectedId: viewer.lastProtectedId,
        lastSeerCheck:
          viewer.seerHistory.length > 0
            ? viewer.seerHistory[viewer.seerHistory.length - 1]
            : null,
        seerHistory: viewer.seerHistory,
        wolfAttackedTargetsTonight: wounded,
        wolvesBlockedTonight: this.wolvesBlockedTonight,
        drunkOptionsCount: this.drunkPool.length,
        isCursedConverted: viewer.isCursedConverted,
        toughGuyBittenNight: viewer.toughGuyBittenNight,
        nerfSeerUsesLeft: viewer.nerfSeerUsesLeft,
        nerfBodyguardSavesLeft: viewer.nerfBodyguardSavesLeft,
        oneNightActionInfo: viewer.oneNightActionInfo,
        werewordsSecretWord: knowsWereword ? this.werewordsWord : null,
      };
    }

    let trial = null;
    if (this.phase === 'DAY_TRIAL' && this.trialAccusedId) {
      const accused = this.findPlayerById(this.trialAccusedId);
      if (accused) {
        const voters = this.players.filter((p) => p.isAlive && p.id !== accused.id);
        trial = {
          accusedId: accused.id,
          accusedName: accused.name,
          hangVotes: voters.filter((v) => v.trialVote === 'HANG').length,
          saveVotes: voters.filter((v) => v.trialVote === 'SAVE').length,
        };
      }
    }

    let endGameReveals: EndGamePlayerReveal[] | null = null;
    if (this.phase === 'GAME_OVER') {
      endGameReveals = this.players.map((p) => ({
        id: p.id,
        name: p.name,
        originalRole: p.originalRole,
        finalRole: p.currentRole,
        finalTeam: p.currentTeam,
        isAlive: p.isAlive,
        isLover: Boolean(p.loverPartnerId),
      }));
    }

    const alivePlayers = this.players.filter((p) => p.isAlive);
    const discussionSkip = this.getSkipStatus(
      this.discussionSkipVotes,
      this.phase === 'DAY_DISCUSSION' ? alivePlayers : [],
    );
    const phaseSkip =
      this.phase === 'DAY_DISCUSSION'
        ? discussionSkip
        : this.getSkipStatus(
            this.phaseSkipVotes,
            this.getPhaseSkipEligiblePlayers(),
          );

    return {
      roomCode: this.roomCode,
      phase: this.phase,
      roundNumber: this.roundNumber,
      phaseDeadline: this.phaseDeadline,
      settings: this.settings,
      players: playersPublic,
      narrationLog: this.narrationLog,
      latestNarration:
        this.narrationLog.length > 0
          ? this.narrationLog[this.narrationLog.length - 1]
          : null,
      wolfTargetVotes: isViewerWolf ? this.nightActions.wolfVotes : {},
      trial,
      hunterPendingPlayerId: this.hunterPendingPlayerId,
      hunterReturnPhase: this.hunterReturnPhase,
      winner: this.winner,
      winReason: this.winReason,
      endGameReveals,
      oneNightCenterCards:
        isOneNight && this.phase === 'GAME_OVER' ? this.oneNightCenterCards : null,
      werewordsCategory: isWerewords ? this.werewordsCategory : null,
      werewordsTokens: isWerewords ? this.werewordsTokens : [],
      werewordsSecretWordRevealed:
        isWerewords &&
        (this.phase === 'WEREWORDS_WOLF_GUESS' || this.phase === 'GAME_OVER')
          ? this.werewordsWord
          : null,
      discussionSkip,
      phaseSkip,
      roleRevealReadyCount: this.roleRevealReadyIds.size,
      publicMessages: this.publicMessages,
      wolfMessages: isViewerWolf || this.phase === 'GAME_OVER' ? this.wolfMessages : [],
      ghostMessages: isViewerDead || this.phase === 'GAME_OVER' ? this.ghostMessages : [],
      privateState,
    };
  }
}
