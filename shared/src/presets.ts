import { ROLES, calculateBalanceScore } from './roles.js';
import type { PresetStyle, RoleConfigMap, RoleId } from './types.js';

export interface QuickSetupRecommendation {
  playerCount: number;
  style: PresetStyle;
  title: string;
  badge: string;
  summary: string;
  roleConfig: RoleConfigMap;
  balanceScore: number;
  balanceLabel: string;
}

export const PRESET_STYLES: ReadonlyArray<{
  id: PresetStyle;
  title: string;
  badge: string;
}> = [
  { id: 'BALANCED', title: 'Cân Bằng Chuẩn', badge: '⚖️ Chuẩn' },
  { id: 'STRATEGIC', title: 'Đấu Trí Siêu Cấp', badge: '🧠 Căng Não' },
  { id: 'CHAOTIC', title: 'Hỗn Loạn Đêm Trăng', badge: '🌀 Biến Số' },
  { id: 'BLOOD_MOON', title: 'Trăng Máu Sát Phạt', badge: '🩸 Đẫm Máu' },
  { id: 'MYSTERY_VILLAGE', title: 'Ngôi Làng Bí Ẩn', badge: '🌫️ Ẩn Danh' },
  { id: 'FAST_BLITZ', title: 'Tốc Chiến Nhanh', badge: '⚡ Tốc Độ' },
];

export function getBalanceLabel(score: number): string {
  if (score >= -2 && score <= 2) return 'Cân bằng hoàn hảo';
  if (score > 2 && score <= 5) return 'Hơi nghiêng về Dân Làng';
  if (score > 5) return 'Lợi thế cho Dân Làng';
  if (score < -2 && score >= -5) return 'Hơi nghiêng về Phe Sói';
  return 'Lợi thế cho Phe Sói';
}

/**
 * Generates an intelligent, tightly balanced role setup tailored to the exact player count
 * and preferred playstyle using the THEKAS card power scores.
 */
export function generateQuickSetup(
  rawCount: number,
  style: PresetStyle = 'BALANCED',
): QuickSetupRecommendation {
  const playerCount = Math.max(4, Math.min(24, Math.round(rawCount)));
  const config: RoleConfigMap = {};

  const addRole = (roleId: RoleId, count = 1) => {
    if (count <= 0) return;
    config[roleId] = (config[roleId] ?? 0) + count;
  };

  const removeOne = (roleId: RoleId): boolean => {
    const cur = config[roleId] ?? 0;
    if (cur <= 0) return false;
    if (cur === 1) delete config[roleId];
    else config[roleId] = cur - 1;
    return true;
  };

  // Step 1: Determine optimal Werewolf pack size & Big Bad Wolf inclusion
  if (playerCount <= 6) {
    addRole('WEREWOLF', 1);
  } else if (playerCount <= 11) {
    if ((style === 'BLOOD_MOON' || style === 'STRATEGIC') && playerCount >= 9) {
      addRole('BIG_BAD_WOLF', 1);
      addRole('WEREWOLF', 1);
    } else {
      addRole('WEREWOLF', 2);
    }
  } else if (playerCount <= 16) {
    if (style !== 'FAST_BLITZ' && (style !== 'BALANCED' || playerCount >= 14)) {
      addRole('BIG_BAD_WOLF', 1);
      addRole('WEREWOLF', 2);
    } else {
      addRole('WEREWOLF', 3);
    }
  } else {
    addRole('BIG_BAD_WOLF', 1);
    addRole('WEREWOLF', 3);
  }

  // Step 2: Core village investigator
  addRole('SEER', 1);
  if (playerCount >= 6 && style !== 'FAST_BLITZ') {
    addRole('BODYGUARD', 1);
  }

  const currentCount = () =>
    Object.values(config).reduce((sum, n) => sum + (n ?? 0), 0);

  // Step 3: Style-specific special roles pool
  const candidatePoolByStyle: Record<PresetStyle, RoleId[]> = {
    BALANCED: [
      'WITCH',
      'HUNTER',
      'TOUGH_GUY',
      'DISEASED',
      'CURSED',
      'PRINCE',
      'CUPID',
      'LYCAN',
      'SPELLCASTER',
      'OLD_MAN',
      'PACIFIST',
      'DRUNK',
    ],
    STRATEGIC: [
      'WITCH',
      'DISEASED',
      'PRINCE',
      'HUNTER',
      'OLD_MAN',
      'SPELLCASTER',
      'TOUGH_GUY',
      'CURSED',
      'PACIFIST',
      'LYCAN',
      'DRUNK',
      'CUPID',
    ],
    CHAOTIC: [
      'CUPID',
      'CURSED',
      'DRUNK',
      'LYCAN',
      'SPELLCASTER',
      'WITCH',
      'HUNTER',
      'PACIFIST',
      'TOUGH_GUY',
      'PRINCE',
      'DISEASED',
      'OLD_MAN',
    ],
    BLOOD_MOON: [
      'HUNTER',
      'WITCH',
      'TOUGH_GUY',
      'CURSED',
      'CUPID',
      'DISEASED',
      'OLD_MAN',
      'SPELLCASTER',
      'LYCAN',
      'PRINCE',
      'DRUNK',
      'PACIFIST',
    ],
    MYSTERY_VILLAGE: [
      'LYCAN',
      'DRUNK',
      'CURSED',
      'SPELLCASTER',
      'PRINCE',
      'PACIFIST',
      'WITCH',
      'OLD_MAN',
      'TOUGH_GUY',
      'HUNTER',
      'DISEASED',
      'CUPID',
    ],
    FAST_BLITZ: [
      'HUNTER',
      'LYCAN',
      'SPELLCASTER',
      'PACIFIST',
      'CURSED',
      'OLD_MAN',
      'PRINCE',
      'TOUGH_GUY',
      'CUPID',
      'BODYGUARD',
      'WITCH',
      'DISEASED',
    ],
  };

  const pool = candidatePoolByStyle[style];
  const targetMinVillagers =
    playerCount <= 4 ? 1 : playerCount <= 6 ? 2 : playerCount <= 8 ? 2 : playerCount <= 13 ? 3 : 4;
  const maxSpecialSlots = Math.max(0, playerCount - currentCount() - targetMinVillagers);

  let addedSpecials = 0;
  for (const candidate of pool) {
    if (addedSpecials >= maxSpecialSlots) break;
    if (currentCount() >= playerCount) break;
    if (config[candidate]) continue;

    const score = calculateBalanceScore(config);
    if (playerCount <= 7 && (candidate === 'CURSED' || candidate === 'CUPID') && score < 0) {
      continue;
    }

    addRole(candidate, 1);
    addedSpecials += 1;
  }

  // Step 4: Fill remaining slots with Villagers
  const remaining = playerCount - currentCount();
  if (remaining > 0) {
    addRole('VILLAGER', remaining);
  }

  // Step 5: Smart balance tuner — gently pull score toward [-3, +3] while keeping style flavor
  for (let step = 0; step < 6; step += 1) {
    const score = calculateBalanceScore(config);
    if (score >= -3 && score <= 3) break;

    if (score > 3) {
      // Too favorable for Villagers -> strengthen Wolves or swap 1 Villager for negative/neutral role
      if (playerCount >= 8 && !config.BIG_BAD_WOLF && (config.WEREWOLF ?? 0) >= 1 && score >= 5) {
        removeOne('WEREWOLF');
        addRole('BIG_BAD_WOLF', 1);
        continue;
      }
      if ((config.VILLAGER ?? 0) >= 1 && !config.CURSED && score >= 5) {
        removeOne('VILLAGER');
        addRole('CURSED', 1);
        continue;
      }
      if ((config.VILLAGER ?? 0) >= 1 && !config.LYCAN) {
        removeOne('VILLAGER');
        addRole('LYCAN', 1);
        continue;
      }
      if ((config.VILLAGER ?? 0) >= 1 && !config.PACIFIST) {
        removeOne('VILLAGER');
        addRole('PACIFIST', 1);
        continue;
      }
      if ((config.VILLAGER ?? 0) >= 1 && !config.OLD_MAN && score >= 4) {
        removeOne('VILLAGER');
        addRole('OLD_MAN', 1);
        continue;
      }
      if ((config.VILLAGER ?? 0) >= 1 && !config.CUPID && score >= 5) {
        removeOne('VILLAGER');
        addRole('CUPID', 1);
        continue;
      }
      break;
    } else {
      // Too favorable for Wolves -> soften Wolves or swap negative/weak villager for helpful role
      if (config.BIG_BAD_WOLF && score <= -5) {
        removeOne('BIG_BAD_WOLF');
        addRole('WEREWOLF', 1);
        continue;
      }
      if (config.CUPID && removeOne('CUPID')) {
        addRole(!config.BODYGUARD ? 'BODYGUARD' : 'VILLAGER', 1);
        continue;
      }
      if (config.CURSED && removeOne('CURSED')) {
        addRole(!config.HUNTER ? 'HUNTER' : 'VILLAGER', 1);
        continue;
      }
      if ((config.VILLAGER ?? 0) >= 2) {
        const helper: RoleId | undefined = (
          ['BODYGUARD', 'WITCH', 'HUNTER', 'PRINCE', 'TOUGH_GUY', 'DISEASED', 'DRUNK'] as RoleId[]
        ).find((r) => !config[r]);
        if (helper && ROLES[helper].powerScore > 1) {
          removeOne('VILLAGER');
          addRole(helper, 1);
          continue;
        }
      }
      break;
    }
  }

  const finalScore = calculateBalanceScore(config);

  const styleMeta: Record<PresetStyle, { title: string; badge: string; summary: string }> = {
    BALANCED: {
      title: 'Cân Bằng Chuẩn',
      badge: '⚖️ Chuẩn',
      summary: `Bộ bài chuẩn mực cho ${playerCount} người: nhịp độ mượt mà, dễ làm quen và cân bằng hai phe.`,
    },
    STRATEGIC: {
      title: 'Đấu Trí Siêu Cấp',
      badge: '🧠 Căng Não',
      summary: `Đấu trí cực sâu cho ${playerCount} người: Bảo Vệ, Phù Thuỷ, Người Bệnh, Hoàng Tử, Già Làng và Sói Đầu Đàn.`,
    },
    CHAOTIC: {
      title: 'Hỗn Loạn Đêm Trăng',
      badge: '🌀 Biến Số',
      summary: `Đầy bất ngờ cho ${playerCount} người: Cupid, Kẻ Bị Nguyền, Say Xỉn, Người Hoá Sói và Người Phù Phép.`,
    },
    BLOOD_MOON: {
      title: 'Trăng Máu Sát Phạt',
      badge: '🩸 Đẫm Máu',
      summary: `Kịch tính cao độ cho ${playerCount} người với Sói Đầu Đàn, Thợ Săn bắn trả, Phù Thuỷ và Người Cứng Cỏi.`,
    },
    MYSTERY_VILLAGE: {
      title: 'Ngôi Làng Bí Ẩn',
      badge: '🌫️ Ẩn Danh',
      summary: `Nhiễu loạn thông tin cho ${playerCount} người: Tiên Tri dễ nhầm với Người Hoá Sói, Say Xỉn và Kẻ Bị Nguyền.`,
    },
    FAST_BLITZ: {
      title: 'Tốc Chiến Nhanh',
      badge: '⚡ Tốc Độ',
      summary: `Gọn nhẹ, ít bảo kê cho ${playerCount} người để kết thúc nhanh và dồn dập suy luận.`,
    },
  };

  return {
    playerCount,
    style,
    title: styleMeta[style].title,
    badge: styleMeta[style].badge,
    summary: styleMeta[style].summary,
    roleConfig: config,
    balanceScore: finalScore,
    balanceLabel: getBalanceLabel(finalScore),
  };
}
