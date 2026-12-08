/**
 * Shared TypeScript interfaces and enums for Ma Sói (Werewolf) Multiplayer.
 * All 17 characters map directly to the user's THEKAS deck in NhanVat/.
 */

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
  | 'TOUGH_GUY';

export type Team = 'VILLAGER' | 'WEREWOLF' | 'LOVERS';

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
  | 'NIGHT_SPELLCASTER'
  | 'NIGHT_DRUNK'
  | 'DAWN_RESULT'
  | 'HUNTER_SHOT'
  | 'DAY_DISCUSSION'
  | 'DAY_VOTE'
  | 'DAY_TRIAL'
  | 'GAME_OVER';

export interface RoleDefinition {
  id: RoleId;
  nameVi: string;
  nameEn: string;
  imageFile: string;
  team: 'VILLAGER' | 'WEREWOLF';
  powerScore: number;
  maxCount: number;
  descriptionVi: string;
  nightOrder: number | null;
  wakeSummaryVi: string;
}

export type RoleConfigMap = Partial<Record<RoleId, number>>;

export interface GameSettings {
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
  publicMessages: ChatMessage[];
  wolfMessages: ChatMessage[];
  ghostMessages: ChatMessage[];
  privateState: PrivatePlayerState | null;
}
