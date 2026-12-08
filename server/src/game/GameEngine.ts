import crypto from 'node:crypto';
import {
  ROLES,
  WOLF_ROLES,
  calculateBalanceScore,
  countConfiguredWolves,
  countTotalConfiguredPlayers,
  generateQuickSetup,
  type ChatMessage,
  type EndGamePlayerReveal,
  type GamePhase,
  type GameSettings,
  type GameStateSnapshot,
  type NarrationEvent,
  type PlayMode,
  type PresetStyle,
  type PrivatePlayerState,
  type RoleConfigMap,
  type RoleId,
  type Team,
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

  private nightActions: NightActions = this.createEmptyNightActions();
  private roleRevealReadyIds = new Set<string>();
  private discussionSkipVotes = new Set<string>();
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
    });

    if (this.players.length >= 4) {
      this.settings.roleConfig = generateQuickSetup(
        this.players.length,
        'BALANCED',
      ).roleConfig;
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

    if (this.players.length >= 4) {
      this.settings.roleConfig = generateQuickSetup(
        this.players.length,
        'BALANCED',
      ).roleConfig;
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
      if (this.players.length >= 4) {
        this.settings.roleConfig = generateQuickSetup(
          this.players.length,
          'BALANCED',
        ).roleConfig;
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

    const count = targetCount ?? Math.max(4, this.players.length);
    const preset = generateQuickSetup(count, style);
    this.settings.roleConfig = preset.roleConfig;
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

    if (this.players.length < 4) {
      return { ok: false, error: 'Cần tối thiểu 4 người chơi để bắt đầu ván Ma Sói.' };
    }

    const totalConfigured = countTotalConfiguredPlayers(this.settings.roleConfig);
    if (totalConfigured !== this.players.length) {
      return {
        ok: false,
        error: `Số lượng vai trò (${totalConfigured}) phải bằng số người chơi (${this.players.length}). Hãy dùng Setup Nhanh hoặc điều chỉnh bộ bài!`,
      };
    }

    const wolvesCount = countConfiguredWolves(this.settings.roleConfig);
    if (wolvesCount < 1) {
      return { ok: false, error: 'Cần ít nhất 1 Ma Sói hoặc Sói Đầu Đàn trong ván đấu.' };
    }
    if (wolvesCount >= this.players.length - wolvesCount) {
      return { ok: false, error: 'Số lượng Sói phải ít hơn số lượng phe Dân ban đầu.' };
    }

    // Build and shuffle deck
    const deck: RoleId[] = [];
    for (const [roleKey, count] of Object.entries(this.settings.roleConfig)) {
      for (let i = 0; i < (count ?? 0); i += 1) {
        deck.push(roleKey as RoleId);
      }
    }
    const shuffledDeck = shuffleArray(deck);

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
      player.revealedRole = null;
      player.deathReason = null;
      player.diedAtPhase = null;
      player.isMutedToday = false;
      player.hasActedThisPhase = false;
      player.votedTargetId = null;
      player.trialVote = null;
      player.loverPartnerId = null;
      player.witchHealAvailable = assignedRole === 'WITCH';
      player.witchKillAvailable = assignedRole === 'WITCH';
      player.lastProtectedId = null;
      player.seerHistory = [];
      player.isCursedConverted = false;
      player.toughGuyBittenNight = null;
      player.hunterFired = false;
    });

    this.phase = 'ROLE_REVEAL';
    const balance = calculateBalanceScore(this.settings.roleConfig);
    this.addNarration(
      `Ván đấu bắt đầu với ${this.players.length} người chơi (Điểm cân bằng: ${balance > 0 ? `+${balance}` : balance}). Mọi người hãy xem thật kín lá bài nhân vật của mình!`,
      'INFO',
    );

    this.schedulePhaseTimeout(15, () => this.beginNight());
    this.emitUpdate();
    return { ok: true };
  }

  public confirmRoleViewed(playerId: string): void {
    if (this.phase !== 'ROLE_REVEAL') return;
    const player = this.findPlayerById(playerId);
    if (!player) return;

    this.roleRevealReadyIds.add(playerId);
    player.hasActedThisPhase = true;
    if (this.roleRevealReadyIds.size >= this.players.length) {
      this.beginNight();
    } else {
      this.emitUpdate();
    }
  }

  public hostAdvancePhase(hostId: string): { ok: boolean; error?: string } {
    const host = this.findPlayerById(hostId);
    if (!host?.isHost) return { ok: false, error: 'Chỉ chủ phòng mới có quyền điều phối.' };

    switch (this.phase) {
      case 'ROLE_REVEAL':
        this.beginNight();
        return { ok: true };
      case 'DAWN_RESULT':
        this.proceedAfterDawn();
        return { ok: true };
      case 'DAY_DISCUSSION':
        this.beginDayVote();
        return { ok: true };
      case 'DAY_VOTE':
        this.resolveDayVote();
        return { ok: true };
      case 'DAY_TRIAL':
        this.resolveDayTrial();
        return { ok: true };
      case 'NIGHT_CUPID':
      case 'NIGHT_BODYGUARD':
      case 'NIGHT_WOLF':
      case 'NIGHT_WITCH':
      case 'NIGHT_SEER':
      case 'NIGHT_SPELLCASTER':
      case 'NIGHT_DRUNK':
        this.advanceNightStep();
        return { ok: true };
      default:
        return { ok: false, error: 'Không thể bỏ qua giai đoạn hiện tại.' };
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
    this.trialAccusedId = null;
    this.hunterPendingPlayerId = null;
    this.hunterReturnPhase = null;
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
    });
    this.addNarration('Chủ phòng đã đưa mọi người quay lại phòng chờ.', 'INFO');
    this.emitUpdate();
    return { ok: true };
  }

  private resetPlayerPhaseFlags(): void {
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
    const order: GamePhase[] = [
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
    switch (phase) {
      case 'NIGHT_CUPID':
        return (
          this.roundNumber === 1 &&
          this.players.some((p) => p.isAlive && p.currentRole === 'CUPID')
        );
      case 'NIGHT_BODYGUARD':
        return this.players.some((p) => p.isAlive && p.currentRole === 'BODYGUARD');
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
        return this.players.some((p) => p.isAlive && p.currentRole === 'SEER');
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
      this.resolveNight();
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
          'Bảo Vệ ơi, hãy thức dậy và chọn 1 người để che chở đêm nay.',
          'NIGHT',
        );
        break;
      case 'NIGHT_WOLF':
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
            : 'Bầy Ma Sói hãy thức dậy cùng nhau và chọn 1 dân làng để săn đêm nay!',
          'NIGHT',
        );
        break;
      case 'NIGHT_WITCH':
        this.addNarration(
          'Phù Thuỷ ơi, hãy thức dậy và quyết định dùng bình thuốc cứu hay độc.',
          'NIGHT',
        );
        break;
      case 'NIGHT_SEER':
        this.addNarration(
          'Tiên Tri ơi, hãy thức dậy và chọn 1 người để soi phe.',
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
    if (!seer?.isAlive || seer.currentRole !== 'SEER') {
      return { ok: false, error: 'Bạn không phải Tiên Tri.' };
    }
    if (seer.hasActedThisPhase) {
      return { ok: false, error: 'Đêm nay bạn đã soi rồi.' };
    }
    if (targetId === playerId) {
      return { ok: false, error: 'Không thể tự soi chính mình.' };
    }
    const target = this.findPlayerById(targetId);
    if (!target?.isAlive) {
      return { ok: false, error: 'Người chơi không hợp lệ.' };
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
    seer.hasActedThisPhase = true;
    this.nightActions.seerDone = true;

    // Give Seer 4 seconds to read the vision before advancing automatically (or they can click done)
    this.schedulePhaseTimeout(5, () => this.advanceNightStep());
    this.emitUpdate();

    return { ok: true, isWolf, targetName: target.name };
  }

  public finishSeerEarly(playerId: string): void {
    if (this.phase !== 'NIGHT_SEER') return;
    const seer = this.findPlayerById(playerId);
    if (seer?.currentRole === 'SEER' && seer.hasActedThisPhase) {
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
    const deadHunter = deadTonight.find(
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
      this.settings.playMode === 'SILENT_CHAT'
        ? 'Mọi người hãy thảo luận trong khung chat để tìm ra Ma Sói!'
        : 'Mọi người hãy mở mic / trò chuyện trực tiếp để biện luận tìm ra Ma Sói!';

    this.addNarration(`Ngày thứ ${this.roundNumber} bắt đầu. ${modeHint}`, 'DAWN');
    this.schedulePhaseTimeout(this.settings.discussionSeconds, () =>
      this.beginDayVote(),
    );
    this.emitUpdate();
  }

  public voteSkipDiscussion(playerId: string): void {
    if (this.phase !== 'DAY_DISCUSSION') return;
    const p = this.findPlayerById(playerId);
    if (!p?.isAlive) return;

    this.discussionSkipVotes.add(playerId);
    p.hasActedThisPhase = true;
    const aliveCount = this.players.filter((pl) => pl.isAlive).length;
    const aliveHumans = this.players.filter((pl) => pl.isAlive && !pl.isBot);
    const allHumansSkipped =
      aliveHumans.length > 0 && aliveHumans.every((h) => h.hasActedThisPhase);

    if (allHumansSkipped) {
      for (const bot of this.players) {
        if (bot.isAlive && bot.isBot) {
          this.discussionSkipVotes.add(bot.id);
          bot.hasActedThisPhase = true;
        }
      }
    }

    if (this.discussionSkipVotes.size > aliveCount / 2) {
      this.beginDayVote();
    } else {
      this.emitUpdate();
    }
  }

  private beginDayVote(): void {
    this.clearTimer();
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
    if (this.phase !== 'DAY_VOTE') {
      return { ok: false, error: 'Hiện chưa đến lúc bỏ phiếu.' };
    }
    const voter = this.findPlayerById(playerId);
    if (!voter?.isAlive) return { ok: false, error: 'Người đã chết không thể bỏ phiếu.' };

    if (targetId !== 'SKIP') {
      const target = this.findPlayerById(targetId);
      if (!target?.isAlive) return { ok: false, error: 'Mục tiêu không hợp lệ.' };
    }

    voter.votedTargetId = targetId;
    voter.hasActedThisPhase = true;

    const alive = this.players.filter((p) => p.isAlive);
    if (alive.every((p) => p.hasActedThisPhase)) {
      this.resolveDayVote();
    } else {
      this.emitUpdate();
    }
    return { ok: true };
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
        this.phase !== 'DAY_TRIAL' &&
        this.phase !== 'DAWN_RESULT'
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
            this.settings.allowConsecutiveProtect || p.id !== bg.lastProtectedId,
        );
        const target = this.pickRandom(candidates) ?? alive[0];
        if (target) this.submitBodyguardAction(bg.id, target.id);
        return;
      }

      case 'NIGHT_WOLF': {
        const wolfBots = alive.filter(
          (p) => p.isBot && WOLF_ROLES.has(p.currentRole) && !p.hasActedThisPhase,
        );
        if (wolfBots.length === 0) return;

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
        const seer = alive.find((p) => p.isBot && p.currentRole === 'SEER');
        if (!seer) return;
        if (!seer.hasActedThisPhase) {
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

        // If no alive humans remain, auto-skip discussion so bots finish cleanly
        const aliveHumans = alive.filter((p) => !p.isBot);
        if (aliveHumans.length === 0) {
          const firstBot = alive.find((p) => p.isBot && !p.hasActedThisPhase);
          if (firstBot) this.voteSkipDiscussion(firstBot.id);
        }
        return;
      }

      case 'DAY_VOTE': {
        const botVoters = alive.filter((p) => p.isBot && !p.hasActedThisPhase);
        for (const bot of botVoters) {
          const knownWolf = bot.seerHistory.find(
            (h) => h.isWolf && this.findPlayerById(h.targetId)?.isAlive,
          );
          let targetId: string | 'SKIP' = 'SKIP';

          if (knownWolf) {
            targetId = knownWolf.targetId;
          } else if (Math.random() < 0.8) {
            const pool = WOLF_ROLES.has(bot.currentRole)
              ? alive.filter((p) => !WOLF_ROLES.has(p.currentRole))
              : alive.filter((p) => p.id !== bot.id);
            targetId = this.pickRandom(pool)?.id ?? 'SKIP';
          }

          this.submitDayVote(bot.id, targetId);
          if (this.phase !== 'DAY_VOTE') return;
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
    const isViewerWolf = Boolean(
      viewer && WOLF_ROLES.has(viewer.currentRole) && this.phase !== 'LOBBY',
    );
    const isViewerDead = Boolean(viewer && !viewer.isAlive);

    const playersPublic = this.players.map((p) => {
      // Wolves know who other wolves are!
      let visibleRole = p.revealedRole;
      if (
        !visibleRole &&
        isViewerWolf &&
        WOLF_ROLES.has(p.currentRole) &&
        this.phase !== 'LOBBY'
      ) {
        visibleRole = p.currentRole;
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
          this.phase === 'DAY_VOTE' || this.phase === 'DAY_TRIAL'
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

      privateState = {
        playerId: viewer.id,
        originalRole: viewer.originalRole,
        currentRole: viewer.currentRole,
        currentTeam: viewer.currentTeam,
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
      publicMessages: this.publicMessages,
      wolfMessages: isViewerWolf || this.phase === 'GAME_OVER' ? this.wolfMessages : [],
      ghostMessages: isViewerDead || this.phase === 'GAME_OVER' ? this.ghostMessages : [],
      privateState,
    };
  }
}
