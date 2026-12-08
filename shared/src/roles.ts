import type { GameVariant, RoleDefinition, RoleId } from './types.js';

/**
 * Full catalog: 17 physical THEKAS cards + 4 special mode roles (Robber, Troublemaker, Tanner, Mayor).
 */
export const ROLES: Record<RoleId, RoleDefinition> = {
  WEREWOLF: {
    id: 'WEREWOLF',
    nameVi: 'Ma Sói',
    nameEn: 'Werewolf',
    imageFile: 'WereWoft.png',
    team: 'WEREWOLF',
    powerScore: -6,
    maxCount: 8,
    descriptionVi:
      'Hằng đêm, Ma Sói thức dậy cùng nhau và chọn ra 1 dân làng để giết. Phe Sói thắng khi số Sói bằng số Dân.',
    nightOrder: 3,
    wakeSummaryVi: 'Ma Sói thức dậy và chọn con mồi đêm nay.',
    variants: ['CLASSIC', 'ONE_NIGHT', 'NERF_4P', 'WEREWORDS'],
  },
  BIG_BAD_WOLF: {
    id: 'BIG_BAD_WOLF',
    nameVi: 'Sói Đầu Đàn',
    nameEn: 'Big Bad Wolf',
    imageFile: 'BigBagWoft.png',
    team: 'WEREWOLF',
    powerScore: -9,
    maxCount: 1,
    descriptionVi:
      'Mỗi đêm thức dậy cùng các Ma Sói khác. Nếu Sói Đầu Đàn còn sống, mỗi đêm Ma Sói được giết 2 người kề bên nhau.',
    nightOrder: 3,
    wakeSummaryVi: 'Sói Đầu Đàn còn sống: bầy Sói có thể chọn 2 người ngồi cạnh nhau!',
    variants: ['CLASSIC'],
  },
  VILLAGER: {
    id: 'VILLAGER',
    nameVi: 'Dân Làng',
    nameEn: 'Villager',
    imageFile: 'Village.png',
    team: 'VILLAGER',
    powerScore: 1,
    maxCount: 16,
    descriptionVi:
      'Dân Làng không có chức năng đặc biệt. Dân Làng không thức dậy vào ban đêm, và ban ngày biểu quyết giết Sói.',
    nightOrder: null,
    wakeSummaryVi: 'Ngủ ngon suốt đêm, suy luận vào ban ngày.',
    variants: ['CLASSIC', 'ONE_NIGHT', 'NERF_4P', 'WEREWORDS'],
  },
  SEER: {
    id: 'SEER',
    nameVi: 'Tiên Tri',
    nameEn: 'Seer',
    imageFile: 'Seer.png',
    team: 'VILLAGER',
    powerScore: 7,
    maxCount: 1,
    descriptionVi:
      'Mỗi đêm Tiên Tri chọn 1 người và được Quản Trò thông báo là người đó là người hay là Sói.',
    nightOrder: 5,
    wakeSummaryVi: 'Chọn 1 người chơi (hoặc 2 lá giữa ở Một Đêm) để soi.',
    variants: ['CLASSIC', 'ONE_NIGHT', 'NERF_4P', 'WEREWORDS'],
  },
  BODYGUARD: {
    id: 'BODYGUARD',
    nameVi: 'Bảo Vệ',
    nameEn: 'Bodyguard',
    imageFile: 'BodyGuard.png',
    team: 'VILLAGER',
    powerScore: 3,
    maxCount: 1,
    descriptionVi:
      'Mỗi đêm, Bảo Vệ chọn 1 người để bảo vệ. Người chơi đó sẽ không bị giết trong đêm.',
    nightOrder: 2,
    wakeSummaryVi: 'Chọn 1 người chơi để che chở trong đêm nay.',
    variants: ['CLASSIC', 'NERF_4P'],
  },
  WITCH: {
    id: 'WITCH',
    nameVi: 'Phù Thuỷ',
    nameEn: 'Witch',
    imageFile: 'Witch.png',
    team: 'VILLAGER',
    powerScore: 4,
    maxCount: 1,
    descriptionVi:
      'Phù Thuỷ có 1 bình thuốc giết người và 1 bình thuốc cứu người. Mỗi đêm Quản Trò sẽ hỏi xem Phù Thuỷ có muốn cứu người bị giết hoặc giết 1 người khác không.',
    nightOrder: 4,
    wakeSummaryVi: 'Quyết định dùng bình cứu hoặc bình độc.',
    variants: ['CLASSIC', 'NERF_4P'],
  },
  HUNTER: {
    id: 'HUNTER',
    nameVi: 'Thợ Săn',
    nameEn: 'Hunter',
    imageFile: 'Hunter.png',
    team: 'VILLAGER',
    powerScore: 3,
    maxCount: 1,
    descriptionVi:
      'Nếu Thợ Săn chết, Thợ Săn có thể giết 1 người khác ngay lập tức.',
    nightOrder: null,
    wakeSummaryVi: 'Khi gục ngã, được kéo theo 1 người khác ngay lập tức.',
    variants: ['CLASSIC', 'NERF_4P'],
  },
  CUPID: {
    id: 'CUPID',
    nameVi: 'Cupid',
    nameEn: 'Cupid',
    imageFile: 'Cupid.png',
    team: 'VILLAGER',
    powerScore: -3,
    maxCount: 1,
    descriptionVi:
      'Đêm đầu tiên, Cupid ghép đôi 2 người chơi. Nếu 1 người chết, người còn lại sẽ đau lòng mà chết theo.',
    nightOrder: 1,
    wakeSummaryVi: 'Chỉ đêm đầu tiên: chọn 2 người để ghép đôi.',
    variants: ['CLASSIC'],
  },
  CURSED: {
    id: 'CURSED',
    nameVi: 'Kẻ Bị Nguyền',
    nameEn: 'Cursed',
    imageFile: 'Cursed.png',
    team: 'VILLAGER',
    powerScore: -3,
    maxCount: 1,
    descriptionVi:
      'Kẻ Bị Nguyền ban đầu thuộc phe Dân Làng. Khi bị Sói cắn, Kẻ Bị Nguyền biến thành Sói và thức dậy cùng Sói mỗi đêm.',
    nightOrder: null,
    wakeSummaryVi: 'Nếu bị Sói cắn (không được bảo vệ), sẽ hóa thành Ma Sói.',
    variants: ['CLASSIC'],
  },
  DISEASED: {
    id: 'DISEASED',
    nameVi: 'Người Bệnh',
    nameEn: 'Diseased',
    imageFile: 'Diseased.png',
    team: 'VILLAGER',
    powerScore: 3,
    maxCount: 1,
    descriptionVi:
      'Nếu Người Bệnh bị Sói cắn chết. Sói sẽ không cắn được ai vào đêm sau.',
    nightOrder: null,
    wakeSummaryVi: 'Nếu bị Sói ăn thịt, bầy Sói mất quyền cắn vào đêm kế tiếp.',
    variants: ['CLASSIC'],
  },
  DRUNK: {
    id: 'DRUNK',
    nameVi: 'Say Xỉn',
    nameEn: 'Drunk',
    imageFile: 'Drunk.png',
    team: 'VILLAGER',
    powerScore: 4,
    maxCount: 1,
    descriptionVi:
      'Say xỉn là dân làng bình thường trong 2 đêm đầu. Đêm thứ 3 sẽ được Quản Trò gọi dậy và chọn 1 lá chức năng trong 3 lá bài đã được Quản Trò chuẩn bị (Sói+Dân+Chức năng mỗi loại 1 lá). Tiên tri soi Say Xỉn là người.',
    nightOrder: 7,
    wakeSummaryVi: 'Đêm thứ 3 thức dậy chọn 1 trong 3 lá bài ẩn để nhận vai trò mới.',
    variants: ['CLASSIC'],
  },
  LYCAN: {
    id: 'LYCAN',
    nameVi: 'Người Hoá Sói',
    nameEn: 'Lycan',
    imageFile: 'Lycan.png',
    team: 'VILLAGER',
    powerScore: -1,
    maxCount: 1,
    descriptionVi:
      'Người Hoá Sói thuộc phe Dân làng, nhưng Tiên Tri sẽ soi ra là Sói.',
    nightOrder: null,
    wakeSummaryVi: 'Thuộc phe Dân nhưng Tiên Tri soi ra là Sói.',
    variants: ['CLASSIC'],
  },
  OLD_MAN: {
    id: 'OLD_MAN',
    nameVi: 'Già Làng',
    nameEn: 'Old Man',
    imageFile: 'OldMan.png',
    team: 'VILLAGER',
    powerScore: 0,
    maxCount: 1,
    descriptionVi:
      'Già Làng sẽ chết vào đêm X. (X = Số lượng Sói ban đầu + 1)',
    nightOrder: null,
    wakeSummaryVi: 'Tự qua đời vào đêm (Số Sói ban đầu + 1).',
    variants: ['CLASSIC'],
  },
  PACIFIST: {
    id: 'PACIFIST',
    nameVi: 'Người Tốt',
    nameEn: 'Pacifist',
    imageFile: 'Paifist.png',
    team: 'VILLAGER',
    powerScore: -1,
    maxCount: 1,
    descriptionVi:
      'Khi 1 người bị lên giàn, phiếu bầu Người Tốt đưa ra luôn là "Sống".',
    nightOrder: null,
    wakeSummaryVi: 'Trong phiên xét xử, luôn bỏ phiếu Tha (Sống).',
    variants: ['CLASSIC'],
  },
  PRINCE: {
    id: 'PRINCE',
    nameVi: 'Hoàng Tử',
    nameEn: 'Prince',
    imageFile: 'Prince.png',
    team: 'VILLAGER',
    powerScore: 3,
    maxCount: 1,
    descriptionVi:
      'Nếu Hoàng Tử bị treo cổ, Hoàng Tử sẽ tiết lộ vai trò của mình và được sống tiếp.',
    nightOrder: null,
    wakeSummaryVi: 'Miễn nhiễm 1 lần bị dân làng treo cổ bằng cách lộ thân phận.',
    variants: ['CLASSIC'],
  },
  SPELLCASTER: {
    id: 'SPELLCASTER',
    nameVi: 'Người Phù Phép',
    nameEn: 'Spellcaster',
    imageFile: 'Spell_ter.png',
    team: 'VILLAGER',
    powerScore: 1,
    maxCount: 1,
    descriptionVi:
      'Mỗi đêm, Người Phù Phép chọn ra 1 người chơi. Người chơi này sẽ không được phép nói gì trong ngày hôm sau.',
    nightOrder: 6,
    wakeSummaryVi: 'Chọn 1 người bị câm lặng trong ngày hôm sau.',
    variants: ['CLASSIC'],
  },
  TOUGH_GUY: {
    id: 'TOUGH_GUY',
    nameVi: 'Người Cứng Cỏi',
    nameEn: 'Tough Guy',
    imageFile: 'ToughGuy.png',
    team: 'VILLAGER',
    powerScore: 3,
    maxCount: 1,
    descriptionVi:
      'Người Cứng Cỏi không bị chết ngay khi bị Sói cắn mà còn sống thêm 1 ngày và chết vào đêm sau đó.',
    nightOrder: null,
    wakeSummaryVi: 'Bị Sói cắn vẫn sống qua 1 ngày rồi mới chết ở đêm tiếp theo.',
    variants: ['CLASSIC'],
  },
  ROBBER: {
    id: 'ROBBER',
    nameVi: 'Kẻ Trộm',
    nameEn: 'Robber',
    imageFile: null,
    team: 'VILLAGER',
    powerScore: 2,
    maxCount: 1,
    descriptionVi:
      'Trong Ma Sói Một Đêm, Kẻ Trộm chọn 1 người chơi khác, tráo lá bài của mình lấy bài của họ rồi xem vai trò mới nhận được.',
    nightOrder: 6,
    wakeSummaryVi: 'Tráo bài của mình với 1 người chơi khác rồi xem bài mới.',
    variants: ['ONE_NIGHT'],
  },
  TROUBLEMAKER: {
    id: 'TROUBLEMAKER',
    nameVi: 'Kẻ Phá Rối',
    nameEn: 'Troublemaker',
    imageFile: null,
    team: 'VILLAGER',
    powerScore: 2,
    maxCount: 1,
    descriptionVi:
      'Trong Ma Sói Một Đêm, Kẻ Phá Rối bí mật tráo đổi lá bài của 2 người chơi khác mà không xem.',
    nightOrder: 7,
    wakeSummaryVi: 'Tráo bài 2 người chơi khác nhau mà không được nhìn.',
    variants: ['ONE_NIGHT'],
  },
  TANNER: {
    id: 'TANNER',
    nameVi: 'Chán Đời',
    nameEn: 'Tanner',
    imageFile: null,
    team: 'TANNER',
    powerScore: -1,
    maxCount: 1,
    descriptionVi:
      'Chán Đời không thuộc phe Dân hay Sói. Chán Đời chỉ thắng nếu chính mình bị dân làng bỏ phiếu treo cổ!',
    nightOrder: null,
    wakeSummaryVi: 'Tìm cách khiến dân làng treo cổ chính mình để thắng.',
    variants: ['ONE_NIGHT', 'NERF_4P'],
  },
  MAYOR: {
    id: 'MAYOR',
    nameVi: 'Thị Trưởng',
    nameEn: 'Mayor',
    imageFile: null,
    team: 'VILLAGER',
    powerScore: 2,
    maxCount: 1,
    descriptionVi:
      'Trong Ma Sói Đoán Từ, Thị Trưởng biết từ khóa bí mật và trả lời các câu hỏi Có/Không của cả làng trong 4 phút.',
    nightOrder: null,
    wakeSummaryVi: 'Biết từ khóa bí mật và trả lời Có / Không giúp dân đoán từ.',
    variants: ['WEREWORDS'],
  },
};

export const CLASSIC_ROLE_LIST: RoleDefinition[] = Object.values(ROLES).filter((r) =>
  r.variants.includes('CLASSIC'),
);

export const ROLE_LIST: RoleDefinition[] = CLASSIC_ROLE_LIST;

export function getRolesForVariant(variant: GameVariant): RoleDefinition[] {
  return Object.values(ROLES).filter((r) => r.variants.includes(variant));
}

export const WOLF_ROLES: ReadonlySet<RoleId> = new Set(['WEREWOLF', 'BIG_BAD_WOLF']);

export function calculateBalanceScore(config: Partial<Record<RoleId, number>>): number {
  return Object.entries(config).reduce((sum, [roleId, count]) => {
    const role = ROLES[roleId as RoleId];
    if (!role || !count) return sum;
    return sum + role.powerScore * count;
  }, 0);
}

export function countTotalConfiguredPlayers(config: Partial<Record<RoleId, number>>): number {
  return Object.values(config).reduce((sum, count) => sum + (count ?? 0), 0);
}

export function countConfiguredWolves(config: Partial<Record<RoleId, number>>): number {
  return (config.WEREWOLF ?? 0) + (config.BIG_BAD_WOLF ?? 0);
}
