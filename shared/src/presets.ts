import { calculateBalanceScore } from './roles.js';
import type { PresetStyle, RoleConfigMap, RoleId } from './types.js';

export interface QuickSetupRecommendation {
  playerCount: number;
  style: PresetStyle;
  title: string;
  summary: string;
  roleConfig: RoleConfigMap;
  balanceScore: number;
  balanceLabel: string;
}

export function getBalanceLabel(score: number): string {
  if (score >= -2 && score <= 2) return 'Cân bằng hoàn hảo';
  if (score > 2 && score <= 6) return 'Hơi nghiêng về Dân Làng';
  if (score > 6) return 'Lợi thế lớn cho Dân Làng';
  if (score < -2 && score >= -6) return 'Hơi nghiêng về Phe Sói';
  return 'Lợi thế lớn cho Phe Sói';
}

/**
 * Generates an intelligent, balanced role setup tailored to the exact player count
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

  // Step 1: Determine optimal Werewolf pack size & Big Bad Wolf inclusion
  if (playerCount <= 6) {
    addRole('WEREWOLF', 1);
  } else if (playerCount <= 11) {
    if (style === 'STRATEGIC' && playerCount >= 9) {
      addRole('BIG_BAD_WOLF', 1);
      addRole('WEREWOLF', 1);
    } else {
      addRole('WEREWOLF', 2);
    }
  } else if (playerCount <= 16) {
    if (style !== 'BALANCED' || playerCount >= 14) {
      addRole('BIG_BAD_WOLF', 1);
      addRole('WEREWOLF', 2);
    } else {
      addRole('WEREWOLF', 3);
    }
  } else {
    addRole('BIG_BAD_WOLF', 1);
    addRole('WEREWOLF', 3);
  }

  // Step 2: Core village backbone
  addRole('SEER', 1);
  if (playerCount >= 6) {
    addRole('BODYGUARD', 1);
  }

  const currentCount = () =>
    Object.values(config).reduce((sum, n) => sum + (n ?? 0), 0);

  // Step 3: Add style-specific special roles while respecting playerCount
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
      'HUNTER',
      'DISEASED',
      'PRINCE',
      'TOUGH_GUY',
      'OLD_MAN',
      'SPELLCASTER',
      'CURSED',
      'PACIFIST',
      'LYCAN',
      'CUPID',
      'DRUNK',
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
  };

  const pool = candidatePoolByStyle[style];

  // Keep a small pool of plain Villagers depending on total players so bluffing exists
  const targetMinVillagers =
    playerCount <= 5 ? 1 : playerCount <= 8 ? 2 : playerCount <= 13 ? 3 : 4;

  const maxSpecialSlots = Math.max(0, playerCount - currentCount() - targetMinVillagers);

  let addedSpecials = 0;
  for (const candidate of pool) {
    if (addedSpecials >= maxSpecialSlots) break;
    if (currentCount() >= playerCount) break;

    // Avoid stacking too many negative villager roles on small tables
    const score = calculateBalanceScore(config);
    if (playerCount <= 7 && (candidate === 'CURSED' || candidate === 'CUPID') && score < 0) {
      continue;
    }

    addRole(candidate, 1);
    addedSpecials += 1;
  }

  // Step 4: Fill remaining slots with Villagers, or fine-tune balance if needed
  const remaining = playerCount - currentCount();
  if (remaining > 0) {
    addRole('VILLAGER', remaining);
  }

  // Fine-tune: if balance score is strongly positive (> +7) and >= 8 players with >= 2 villagers,
  // consider swapping 1 Villager for Cursed or Lycan if not already used
  let finalScore = calculateBalanceScore(config);
  if (finalScore > 6 && playerCount >= 8 && (config.VILLAGER ?? 0) >= 2 && !config.CURSED) {
    config.VILLAGER = (config.VILLAGER ?? 1) - 1;
    addRole('CURSED', 1);
    finalScore = calculateBalanceScore(config);
  }

  const styleMeta: Record<PresetStyle, { title: string; summary: string }> = {
    BALANCED: {
      title: 'Cân Bằng Chuẩn',
      summary: `Đề xuất tối ưu cho ${playerCount} người: dễ làm quen, nhịp độ mượt và cân bằng phe Dân – Sói.`,
    },
    STRATEGIC: {
      title: 'Đấu Trí Chuyên Sâu',
      summary: `Phù hợp ${playerCount} người thích suy luận sâu: Bảo Vệ, Phù Thuỷ, Người Bệnh, Hoàng Tử và Sói Đầu Đàn.`,
    },
    CHAOTIC: {
      title: 'Kịch Tính & Hỗn Loạn',
      summary: `Đầy bất ngờ cho ${playerCount} người với Cupid, Kẻ Bị Nguyền, Say Xỉn, Người Hoá Sói và Người Phù Phép.`,
    },
  };

  return {
    playerCount,
    style,
    title: styleMeta[style].title,
    summary: styleMeta[style].summary,
    roleConfig: config,
    balanceScore: finalScore,
    balanceLabel: getBalanceLabel(finalScore),
  };
}
