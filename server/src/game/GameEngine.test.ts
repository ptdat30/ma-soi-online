import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PRESET_STYLES,
  ROLES,
  countTotalConfiguredPlayers,
  generateQuickSetup,
  type RoleConfigMap,
  type RoleId,
} from '@masoi/shared';
import { GameEngine } from './GameEngine.js';

function createJoinedEngine(names: string[], roleConfig: RoleConfigMap): {
  engine: GameEngine;
  ids: string[];
} {
  const engine = new GameEngine('TEST', () => {});
  const ids: string[] = [];
  for (let i = 0; i < names.length; i += 1) {
    const res = engine.joinPlayer(names[i], `sock-${i}`);
    assert.equal(res.ok, true);
    if (res.ok) ids.push(res.playerId);
  }
  const setRes = engine.updateSettings(ids[0], {
    roleConfig,
    playMode: 'SILENT_CHAT',
  });
  assert.equal(setRes.ok, true);
  const startRes = engine.startGame(ids[0]);
  assert.equal(startRes.ok, true);
  return { engine, ids };
}

function getPlayersByRole(engine: GameEngine, ids: string[]): Map<RoleId, string[]> {
  const map = new Map<RoleId, string[]>();
  for (const id of ids) {
    const snap = engine.getSnapshotForPlayer(id);
    const role = snap.privateState?.currentRole;
    assert.ok(role);
    const list = map.get(role) ?? [];
    list.push(id);
    map.set(role, list);
  }
  return map;
}

function confirmAllRoles(engine: GameEngine, ids: string[]): void {
  for (const id of ids) {
    engine.confirmRoleViewed(id);
  }
}

test('Quick setup generates exact player count and balanced scores across 4..20 for all 6 styles', () => {
  for (const styleObj of PRESET_STYLES) {
    for (let count = 4; count <= 20; count += 1) {
      const preset = generateQuickSetup(count, styleObj.id);
      assert.equal(
        countTotalConfiguredPlayers(preset.roleConfig),
        count,
        `Count mismatch for ${styleObj.id} with ${count} players`,
      );
      const wolves =
        (preset.roleConfig.WEREWOLF ?? 0) + (preset.roleConfig.BIG_BAD_WOLF ?? 0);
      assert.ok(wolves >= 1 && wolves < count - wolves);
      assert.ok(
        preset.balanceScore >= -5 && preset.balanceScore <= 5,
        `Unbalanced score ${preset.balanceScore} for ${styleObj.id} (${count} players)`,
      );
    }
  }
});

test('Big Bad Wolf adjacent kill, Bodyguard save, Seer on Lycan, Spellcaster mute, and Prince survival', () => {
  const { engine, ids } = createJoinedEngine(
    ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'],
    {
      BIG_BAD_WOLF: 1,
      BODYGUARD: 1,
      SEER: 1,
      SPELLCASTER: 1,
      LYCAN: 1,
      PRINCE: 1,
      VILLAGER: 1,
    },
  );
  const roleMap = getPlayersByRole(engine, ids);
  const wolfId = roleMap.get('BIG_BAD_WOLF')![0];
  const bgId = roleMap.get('BODYGUARD')![0];
  const seerId = roleMap.get('SEER')![0];
  const scId = roleMap.get('SPELLCASTER')![0];
  const lycanId = roleMap.get('LYCAN')![0];
  const princeId = roleMap.get('PRINCE')![0];
  const villagerId = roleMap.get('VILLAGER')![0];

  confirmAllRoles(engine, ids);
  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'NIGHT_BODYGUARD');

  // Bodyguard protects Prince
  assert.equal(engine.submitBodyguardAction(bgId, princeId).ok, true);
  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'NIGHT_WOLF');

  // Find adjacent alive seat to Prince vs non-adjacent
  const seatSorted = [...ids];
  const princeSeat = seatSorted.indexOf(princeId);
  const adjacentId = seatSorted[(princeSeat + 1) % seatSorted.length];
  const nonAdjacentId = seatSorted[(princeSeat + 3) % seatSorted.length];

  // Non-adjacent 2nd target must fail
  assert.equal(engine.submitWolfAction(wolfId, princeId, nonAdjacentId, true).ok, false);
  // Adjacent 2nd target succeeds
  assert.equal(engine.submitWolfAction(wolfId, princeId, adjacentId, true).ok, true);

  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'NIGHT_SEER');
  const seerRes = engine.submitSeerAction(seerId, lycanId);
  assert.equal(seerRes.ok, true);
  // Lycan must appear as Wolf to Seer!
  assert.equal(seerRes.isWolf, true);
  engine.finishSeerEarly(seerId);

  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'NIGHT_SPELLCASTER');
  // Mute the Villager (or anyone alive; if adjacentId died, pick Prince who was protected)
  const muteTarget = princeId;
  assert.equal(engine.submitSpellcasterAction(scId, muteTarget).ok, true);

  // Dawn result -> advance to Day Discussion
  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'DAWN_RESULT');
  assert.equal(engine.findPlayerById(princeId)?.isAlive, true);
  assert.equal(engine.findPlayerById(adjacentId)?.isAlive, false);

  engine.hostAdvancePhase(ids[0]);
  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'DAY_DISCUSSION');

  // Muted Prince cannot chat in SILENT_CHAT mode
  const chatMuted = engine.sendChatMessage(princeId, 'PUBLIC', 'Hello');
  assert.equal(chatMuted.ok, false);

  // Move to Day Vote and vote Prince onto the trial stand
  engine.hostAdvancePhase(ids[0]);
  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'DAY_VOTE');
  const aliveNow = ids.filter((id) => engine.findPlayerById(id)?.isAlive);
  for (const voterId of aliveNow) {
    engine.submitDayVote(voterId, princeId);
  }

  // Day Trial: everyone votes HANG on Prince -> Prince reveals and survives!
  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'DAY_TRIAL');
  for (const voterId of aliveNow) {
    if (voterId !== princeId) {
      engine.submitTrialVote(voterId, 'HANG');
    }
  }
  assert.equal(engine.findPlayerById(princeId)?.isAlive, true);
  assert.equal(engine.findPlayerById(princeId)?.revealedRole, 'PRINCE');
  // Unused villagerId reference silence
  assert.ok(ROLES[engine.findPlayerById(villagerId)!.currentRole]);

  engine.dispose();
});

test('Cursed converts on wolf bite, Diseased blocks next night, Pacifist auto-saves', () => {
  const { engine, ids } = createJoinedEngine(
    ['A', 'B', 'C', 'D', 'E', 'F'],
    {
      WEREWOLF: 1,
      CURSED: 1,
      DISEASED: 1,
      PACIFIST: 1,
      VILLAGER: 2,
    },
  );
  const roleMap = getPlayersByRole(engine, ids);
  const wolfId = roleMap.get('WEREWOLF')![0];
  const cursedId = roleMap.get('CURSED')![0];
  const diseasedId = roleMap.get('DISEASED')![0];
  const pacifistId = roleMap.get('PACIFIST')![0];
  const villagers = roleMap.get('VILLAGER')!;

  confirmAllRoles(engine, ids);
  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'NIGHT_WOLF');

  // Night 1: Wolf bites Cursed -> Cursed converts instead of dying!
  assert.equal(engine.submitWolfAction(wolfId, cursedId, null, true).ok, true);
  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'DAWN_RESULT');
  assert.equal(engine.findPlayerById(cursedId)?.isAlive, true);
  assert.equal(engine.findPlayerById(cursedId)?.currentRole, 'WEREWOLF');

  // Day 1: Skip discussion, vote Villager[0] onto trial, test Pacifist auto-SAVE
  engine.hostAdvancePhase(ids[0]);
  engine.hostAdvancePhase(ids[0]);
  for (const id of ids) {
    engine.submitDayVote(id, villagers[0]);
  }
  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'DAY_TRIAL');
  // Pacifist vote should already be 'SAVE'
  assert.equal(engine.findPlayerById(pacifistId)?.trialVote, 'SAVE');
  // Everyone else votes SAVE too -> Villager spared -> Night 2
  for (const id of ids) {
    if (id !== villagers[0] && id !== pacifistId) {
      engine.submitTrialVote(id, 'SAVE');
    }
  }

  // Night 2: Both Wolf and converted Cursed wake up and kill Diseased
  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'NIGHT_WOLF');
  assert.equal(engine.submitWolfAction(wolfId, diseasedId, null, true).ok, true);
  assert.equal(engine.submitWolfAction(cursedId, diseasedId, null, true).ok, true);

  assert.equal(engine.findPlayerById(diseasedId)?.isAlive, false);
  // Advance Dawn -> Day -> Night 3 -> Wolves must be blocked on Night 3!
  engine.hostAdvancePhase(ids[0]);
  engine.hostAdvancePhase(ids[0]);
  const aliveIds = ids.filter((id) => engine.findPlayerById(id)?.isAlive);
  for (const id of aliveIds) {
    engine.submitDayVote(id, 'SKIP');
  }

  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'NIGHT_WOLF');
  assert.equal(engine.getSnapshotForPlayer(wolfId).privateState?.wolvesBlockedTonight, true);

  engine.dispose();
});

test('Old Man dies on night (initialWolves + 1), Tough Guy dies 1 night after bite, Drunk picks on Night 3', () => {
  const { engine, ids } = createJoinedEngine(
    ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'],
    {
      WEREWOLF: 1, // Old Man dies on Night 2 (1 + 1)
      OLD_MAN: 1,
      TOUGH_GUY: 1,
      DRUNK: 1,
      SEER: 1,
      VILLAGER: 1,
    },
  );
  const roleMap = getPlayersByRole(engine, ids);
  const wolfId = roleMap.get('WEREWOLF')![0];
  const oldManId = roleMap.get('OLD_MAN')![0];
  const toughGuyId = roleMap.get('TOUGH_GUY')![0];
  const drunkId = roleMap.get('DRUNK')![0];
  const seerId = roleMap.get('SEER')![0];
  const villagerId = roleMap.get('VILLAGER')![0];

  confirmAllRoles(engine, ids);

  // Night 1: Wolf bites Tough Guy (survives Night 1!), Seer checks Drunk -> sees Villager ("false")
  engine.submitWolfAction(wolfId, toughGuyId, null, true);
  const seerCheck = engine.submitSeerAction(seerId, drunkId);
  assert.equal(seerCheck.isWolf, false);
  engine.finishSeerEarly(seerId);

  assert.equal(engine.findPlayerById(toughGuyId)?.isAlive, true);
  assert.equal(engine.findPlayerById(oldManId)?.isAlive, true);

  // Day 1 -> skip vote -> Night 2
  engine.hostAdvancePhase(ids[0]);
  engine.hostAdvancePhase(ids[0]);
  for (const id of ids) engine.submitDayVote(id, 'SKIP');

  // Night 2: Wolf bites Villager; at Dawn 2: Villager dies, Tough Guy dies (delayed), Old Man dies (night 2 = 1 + 1)
  engine.submitWolfAction(wolfId, villagerId, null, true);
  engine.submitSeerAction(seerId, wolfId);
  engine.finishSeerEarly(seerId);

  assert.equal(engine.findPlayerById(villagerId)?.isAlive, false);
  assert.equal(engine.findPlayerById(toughGuyId)?.isAlive, false);
  assert.equal(engine.findPlayerById(oldManId)?.isAlive, false);

  // Day 2 -> skip vote -> Night 3 (with Seer, Drunk, Wolf alive: 1 wolf vs 2 villagers)
  engine.hostAdvancePhase(ids[0]);
  engine.hostAdvancePhase(ids[0]);
  for (const id of [wolfId, seerId, drunkId]) engine.submitDayVote(id, 'SKIP');

  // Night 3: Drunk should wake up after Wolf & Seer if game continues!
  // Let Wolf bite Seer? Wait: if Seer dies on Night 3, 1 wolf vs 1 villager (Drunk) ends game after Dawn,
  // so let's verify NIGHT_DRUNK runs BEFORE Dawn on Night 3!
  engine.submitWolfAction(wolfId, seerId, null, true);
  engine.submitSeerAction(seerId, drunkId);
  engine.finishSeerEarly(seerId);

  assert.equal(engine.getSnapshotForPlayer(drunkId).phase, 'NIGHT_DRUNK');
  const pickRes = engine.submitDrunkPick(drunkId, 0);
  assert.equal(pickRes.ok, true);
  assert.ok(pickRes.newRole);
  assert.notEqual(engine.findPlayerById(drunkId)?.currentRole, 'DRUNK');

  engine.dispose();
});

test('Cupid Lovers heartbreak chain & Hunter revenge shot', () => {
  const { engine, ids } = createJoinedEngine(
    ['L1', 'L2', 'L3', 'L4', 'L5'],
    {
      WEREWOLF: 1,
      CUPID: 1,
      HUNTER: 1,
      VILLAGER: 2,
    },
  );
  const roleMap = getPlayersByRole(engine, ids);
  const wolfId = roleMap.get('WEREWOLF')![0];
  const cupidId = roleMap.get('CUPID')![0];
  const hunterId = roleMap.get('HUNTER')![0];
  const villagers = roleMap.get('VILLAGER')!;

  confirmAllRoles(engine, ids);
  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'NIGHT_CUPID');

  // Cupid pairs Hunter and Villager[0]
  assert.equal(engine.submitCupidAction(cupidId, hunterId, villagers[0]).ok, true);
  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'NIGHT_WOLF');

  // Wolf kills Villager[0] -> Heartbreak kills Hunter -> Hunter gets HUNTER_SHOT!
  assert.equal(engine.submitWolfAction(wolfId, villagers[0], null, true).ok, true);
  assert.equal(engine.findPlayerById(villagers[0])?.isAlive, false);
  assert.equal(engine.findPlayerById(hunterId)?.isAlive, false);

  // Advance Dawn -> enters HUNTER_SHOT
  engine.hostAdvancePhase(ids[0]);
  assert.equal(engine.getSnapshotForPlayer(hunterId).phase, 'HUNTER_SHOT');

  // Hunter shoots Wolf -> Villagers win!
  assert.equal(engine.submitHunterShot(hunterId, wolfId).ok, true);
  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'GAME_OVER');
  assert.equal(engine.getSnapshotForPlayer(ids[0]).winner, 'VILLAGER');

  engine.dispose();
});

test('Chat @mention extraction matches longest Vietnamese names accurately', () => {
  const engine = new GameEngine('MENT', () => {});
  const p1 = engine.joinPlayer('Minh', 's1');
  const p2 = engine.joinPlayer('Minh Anh', 's2');
  const p3 = engine.joinPlayer('Lan', 's3');
  assert.equal(p1.ok && p2.ok && p3.ok, true);
  if (!p1.ok || !p2.ok || !p3.ok) return;

  const res = engine.sendChatMessage(
    p3.playerId,
    'PUBLIC',
    'Nghi @Minh Anh lắm nha, còn @Minh thì sao?',
  );
  assert.equal(res.ok, true);

  const snap = engine.getSnapshotForPlayer(p2.playerId);
  const msg = snap.publicMessages[0];
  assert.ok(msg);
  assert.deepEqual(
    new Set(msg.mentionedPlayerIds),
    new Set([p2.playerId, p1.playerId]),
  );

  // Test prefix disambiguation when only "@Minh Anh" is mentioned
  engine.sendChatMessage(p3.playerId, 'PUBLIC', 'Chỉ hỏi @Minh Anh thôi');
  const msg2 = engine.getSnapshotForPlayer(p2.playerId).publicMessages[1];
  assert.deepEqual(msg2.mentionedPlayerIds, [p2.playerId]);

  engine.dispose();
});

test('Host can add bots, remove bots, and start a full bot-assisted game', () => {
  const engine = new GameEngine('BOTS', () => {});
  const host = engine.joinPlayer('Chủ Phòng', 'host-sock');
  assert.equal(host.ok, true);
  if (!host.ok) return;

  assert.equal(engine.addBots(host.playerId, 6).ok, true);
  assert.equal(engine.getPlayerCount(), 7);
  assert.equal(engine.getConnectedCount(), 1); // Bots do not inflate human connection count

  const snapLobby = engine.getSnapshotForPlayer(host.playerId);
  assert.equal(snapLobby.players.filter((p) => p.isBot).length, 6);
  assert.equal(snapLobby.players[0].isBot, false);

  assert.equal(engine.removeAllBots(host.playerId).ok, true);
  assert.equal(engine.getPlayerCount(), 1);

  assert.equal(engine.addBots(host.playerId, 4).ok, true);
  assert.equal(engine.getPlayerCount(), 5);
  assert.equal(engine.startGame(host.playerId).ok, true);
  assert.equal(engine.getSnapshotForPlayer(host.playerId).phase, 'ROLE_REVEAL');

  engine.dispose();
});

test('hideRoleWhenBittenByWolf hides role on wolf bite while still revealing on day lynch', () => {
  const { engine, ids } = createJoinedEngine(
    ['H1', 'H2', 'H3', 'H4', 'H5'],
    {
      WEREWOLF: 1,
      SEER: 1,
      VILLAGER: 3,
    },
  );
  try {
    // Return to lobby to enable hideRoleWhenBittenByWolf and restart cleanly
    engine.returnToLobby(ids[0]);
    assert.equal(
      engine.updateSettings(ids[0], {
        revealRoleOnDeath: true,
        hideRoleWhenBittenByWolf: true,
      }).ok,
      true,
    );
    assert.equal(engine.startGame(ids[0]).ok, true);

    const roleMap = getPlayersByRole(engine, ids);
    const wolfId = roleMap.get('WEREWOLF')![0];
    const seerId = roleMap.get('SEER')![0];
    const villagers = roleMap.get('VILLAGER')!;

    confirmAllRoles(engine, ids);

    // Night 1: Wolf bites Seer, then Seer finishes night action -> Dawn resolves
    engine.submitWolfAction(wolfId, seerId, null, true);
    engine.submitSeerAction(seerId, wolfId);
    engine.finishSeerEarly(seerId);

    const seerPublic = engine
      .getSnapshotForPlayer(villagers[0])
      .players.find((p) => p.id === seerId);
    assert.equal(seerPublic?.isAlive, false);
    assert.equal(seerPublic?.revealedRole, null);

    // Day 1: Skip discussion and lynch Villagers[0] -> role MUST be revealed!
    engine.hostAdvancePhase(ids[0]);
    engine.hostAdvancePhase(ids[0]);
    for (const id of [wolfId, ...villagers]) {
      engine.submitDayVote(id, villagers[0]);
    }
    for (const id of [wolfId, villagers[1], villagers[2]]) {
      engine.submitTrialVote(id, 'HANG');
    }
    const lynchedPublic = engine
      .getSnapshotForPlayer(villagers[1])
      .players.find((p) => p.id === villagers[0]);
    assert.equal(lynchedPublic?.isAlive, false);
    assert.equal(lynchedPublic?.revealedRole, 'VILLAGER');
  } finally {
    engine.dispose();
  }
});

test('Wolf self-bite bluffs Witch into healing Wolf, and allowWolfSelfBite=false blocks it', () => {
  const { engine, ids } = createJoinedEngine(
    ['W1', 'W2', 'W3', 'W4', 'W5'],
    {
      WEREWOLF: 1,
      WITCH: 1,
      VILLAGER: 3,
    },
  );
  try {
    const roleMap = getPlayersByRole(engine, ids);
    const wolfId = roleMap.get('WEREWOLF')![0];
    const witchId = roleMap.get('WITCH')![0];

    confirmAllRoles(engine, ids);
    assert.equal(engine.getSnapshotForPlayer(wolfId).phase, 'NIGHT_WOLF');

    // Wolf bites itself to bait Witch heal!
    assert.equal(engine.submitWolfAction(wolfId, wolfId, null, true).ok, true);
    assert.equal(engine.getSnapshotForPlayer(witchId).phase, 'NIGHT_WITCH');

    const witchSnap = engine.getSnapshotForPlayer(witchId);
    assert.equal(witchSnap.privateState?.wolfAttackedTargetsTonight.length, 1);
    assert.equal(witchSnap.privateState?.wolfAttackedTargetsTonight[0].id, wolfId);

    // Witch falls for the bluff and heals the Wolf
    assert.equal(engine.submitWitchAction(witchId, wolfId, null).ok, true);
    assert.equal(engine.findPlayerById(wolfId)?.isAlive, true);
    assert.equal(engine.getSnapshotForPlayer(witchId).privateState?.witchHealAvailable, false);

    // Now test allowWolfSelfBite: false
    engine.returnToLobby(ids[0]);
    engine.updateSettings(ids[0], { allowWolfSelfBite: false });
    engine.startGame(ids[0]);
    confirmAllRoles(engine, ids);
    const wolf2 = getPlayersByRole(engine, ids).get('WEREWOLF')![0];
    assert.equal(engine.submitWolfAction(wolf2, wolf2, null, true).ok, false);
  } finally {
    engine.dispose();
  }
});
