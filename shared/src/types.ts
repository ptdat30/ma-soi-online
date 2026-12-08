/**
 * Shared TypeScript interfaces and enums for Ma Sói (Werewolf) Multiplayer.
 * Supports 4 variants: CLASSIC (17 THEKAS cards), ONE_NIGHT, NERF_4P, and WEREWORDS.
 */

export type GameVariant = 'CLASSIC' | 'ONE_NIGHT' | 'NERF_4P' | 'WEREWORDS';

export type RoleId =
  | 'WEREWOLF'
  | 'BIG_BAD_WOLF'
  | 'VILLAGER'
  | 'SEER'
  | 'BODYGUARD'
  | 'WITCH'
  | 'HUNTER'
  | 'CUPID'
  | 'CURSED'
  | 'DISEASED'
  | 'DRUNK'
  | 'LYCAN'
  | 'OLD_MAN'
  | 'PACIFIST'
  | 'PRINCE'
  | 'SPELLCASTER'
  | 'TOUGH_GUY'
  | 'ROBBER'
  | 'TROUBLEMAKER'
  | 'TANNER'
  | 'MAYOR';

export type Team = 'VILLAGER' | 'WEREWOLF' | 'LOVERS' | 'TANNER';

export type PlayMode = 'SILENT_CHAT' | 'IRL_VOICE';

export type PresetStyle =
  | 'BALANCED'
  | 'STRATEGIC'
  | 'CHAOTIC'
  | 'BLOOD_MOON'
  | 'MYSTERY_VILLAGE'
  | 'FAST_BLITZ';

export type GamePhase =
  | 'LOBBY'
  | 'ROLE_REVEAL'
  | 'NIGHT_CUPID'
  | 'NIGHT_BODYGUARD'
  | 'NIGHT_WOLF'
  | 'NIGHT_WITCH'
  | 'NIGHT_SEER'
  | 'NIGHT_ROBBER'
  | 'NIGHT_TROUBLEMAKER'
  | 'NIGHT_SPELLCASTER'
  | 'NIGHT_DRUNK'
  | 'DAWN_RESULT'
  | 'HUNTER_SHOT'
  | 'DAY_DISCUSSION'
  | 'DAY_VOTE'
  | 'DAY_TRIAL'
  | 'ONE_NIGHT_VOTE'
  | 'WEREWORDS_PLAY'
  | 'WEREWORDS_WOLF_GUESS'
  | 'WEREWORDS_VOTE'
  | 'GAME_OVER';

export interface RoleDefinition {
  id: RoleId;
  nameVi: string;
  nameEn: string;
  imageFile: string | null;
  team: 'VILLAGER' | 'WEREWOLF' | 'TANNER';
  powerScore: number;
  maxCount: number;
  descriptionVi: string;
  nightOrder: number | null;
  wakeSummaryVi: string;
  variants: GameVariant[];
}

export type RoleConfigMap = Partial<Record<RoleId, number>>;

export interface GameSettings {
  gameVariant: GameVariant;
  playMode: PlayMode;
  roleConfig: RoleConfigMap;
  discussionSeconds: number;
  nightTurnSeconds: number;
  voteSeconds: number;
  allowConsecutiveProtect: boolean;
  revealRoleOnDeath: boolean;
  hideRoleWhenBittenByWolf: boolean;
  allowWolfSelfBite: boolean;
  enableVoiceNarration: boolean;
}

export interface PlayerPublicView {
  id: string;
  name: string;
  seatIndex: number;
  isHost: boolean;
  isBot: boolean;
  isConnected: boolean;
  isAlive: boolean;
  isMutedToday: boolean;
  revealedRole: RoleId | null;
  deathReason: string | null;
  diedAtPhase: string | null;
  hasActedThisPhase: boolean;
  votedTargetId: string | null;
  trialVote: 'HANG' | 'SAVE' | null;
}

export interface DrunkCardChoice {
  cardIndex: number;
  revealedRoleId?: RoleId;
}

export interface PrivatePlayerState {
  playerId: string;
  originalRole: RoleId;
  currentRole: RoleId;
  currentTeam: Team;
  loverPartnerId: string | null;
  loverPartnerName: string | null;
  witchHealAvailable: boolean;
  witchKillAvailable: boolean;
  lastProtectedId: string | null;
  lastSeerCheck: {
    targetId: string;
    targetName: string;
    isWolf: boolean;
    night: number;
  } | null;
  seerHistory: Array<{
    targetId: string;
    targetName: string;
    isWolf: boolean;
    night: number;
  }>;
  wolfAttackedTargetsTonight: Array<{ id: string; name: string }>;
  wolvesBlockedTonight: boolean;
  drunkOptionsCount: number;
  isCursedConverted: boolean;
  toughGuyBittenNight: number | null;
  nerfSeerUsesLeft: number;
  nerfBodyguardSavesLeft: number;
  oneNightActionInfo: string | null;
  werewordsSecretWord: string | null;
}

export interface ChatMessage {
  id: string;
  channel: 'PUBLIC' | 'WOLF' | 'GHOST' | 'SYSTEM';
  senderId: string | null;
  senderName: string;
  content: string;
  mentionedPlayerIds?: string[];
  timestamp: number;
}

export interface NarrationEvent {
  id: string;
  text: string;
  mood: 'NIGHT' | 'DAWN' | 'ALERT' | 'VICTORY' | 'INFO';
  timestamp: number;
}

export interface TrialState {
  accusedId: string;
  accusedName: string;
  hangVotes: number;
  saveVotes: number;
}

export interface EndGamePlayerReveal {
  id: string;
  name: string;
  originalRole: RoleId;
  finalRole: RoleId;
  finalTeam: Team;
  isAlive: boolean;
  isLover: boolean;
}

export type WerewordsTokenType = 'YES' | 'NO' | 'MAYBE' | 'SO_CLOSE' | 'WRONG';

export interface WerewordsTokenEvent {
  id: string;
  type: WerewordsTokenType;
  label: string;
  questionNote?: string;
  timestamp: number;
}

export interface PhaseSkipVoteStatus {
  votedPlayerIds: string[];
  requiredCount: number;
  eligibleCount: number;
}

export interface GameStateSnapshot {
  roomCode: string;
  phase: GamePhase;
  roundNumber: number;
  phaseDeadline: number | null;
  settings: GameSettings;
  players: PlayerPublicView[];
  narrationLog: NarrationEvent[];
  latestNarration: NarrationEvent | null;
  wolfTargetVotes: Record<string, { primaryId: string; secondaryId?: string | null }>;
  trial: TrialState | null;
  hunterPendingPlayerId: string | null;
  hunterReturnPhase: 'DAY_DISCUSSION' | 'NIGHT_START' | null;
  winner: Team | null;
  winReason: string | null;
  endGameReveals: EndGamePlayerReveal[] | null;
  oneNightCenterCards: RoleId[] | null;
  werewordsCategory: string | null;
  werewordsTokens: WerewordsTokenEvent[];
  werewordsSecretWordRevealed: string | null;
  discussionSkip: PhaseSkipVoteStatus;
  phaseSkip: PhaseSkipVoteStatus;
  roleRevealReadyCount: number;
  publicMessages: ChatMessage[];
  wolfMessages: ChatMessage[];
  ghostMessages: ChatMessage[];
  privateState: PrivatePlayerState | null;
}
