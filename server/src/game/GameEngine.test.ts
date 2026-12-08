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

function advancePhaseByMajority(engine: GameEngine, ids: string[]): void {
  const startPhase = engine.getSnapshotForPlayer(ids[0]).phase;
  for (const id of ids) {
    const player = engine.findPlayerById(id);
    if (startPhase !== 'ROLE_REVEAL' && !player?.isAlive) continue;
    const res = engine.voteSkipPhase(id);
    if (res.advanced || engine.getSnapshotForPlayer(ids[0]).phase !== startPhase) {
      return;
    }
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

  advancePhaseByMajority(engine, ids);
  assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'DAY_DISCUSSION');

  // Muted Prince cannot chat in SILENT_CHAT mode
  const chatMuted = engine.sendChatMessage(princeId, 'PUBLIC', 'Hello');
  assert.equal(chatMuted.ok, false);

  // Move to Day Vote and vote Prince onto the trial stand
  advancePhaseByMajority(engine, ids);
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
  advancePhaseByMajority(engine, ids);
  advancePhaseByMajority(engine, ids);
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
  advancePhaseByMajority(engine, ids);
  advancePhaseByMajority(engine, ids);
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
  advancePhaseByMajority(engine, ids);
  advancePhaseByMajority(engine, ids);
  for (const id of ids) engine.submitDayVote(id, 'SKIP');

  // Night 2: Wolf bites Villager; at Dawn 2: Villager dies, Tough Guy dies (delayed), Old Man dies (night 2 = 1 + 1)
  engine.submitWolfAction(wolfId, villagerId, null, true);
  engine.submitSeerAction(seerId, wolfId);
  engine.finishSeerEarly(seerId);

  assert.equal(engine.findPlayerById(villagerId)?.isAlive, false);
  assert.equal(engine.findPlayerById(toughGuyId)?.isAlive, false);
  assert.equal(engine.findPlayerById(oldManId)?.isAlive, false);

  // Day 2 -> skip vote -> Night 3 (with Seer, Drunk, Wolf alive: 1 wolf vs 2 villagers)
  advancePhaseByMajority(engine, ids);
  advancePhaseByMajority(engine, ids);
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
  advancePhaseByMajority(engine, ids);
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
    advancePhaseByMajority(engine, ids);
    advancePhaseByMajority(engine, ids);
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

test('ONE_NIGHT mode: 4 players get 7 cards, night swaps work, and single vote reveals center cards', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { engine, ids } = createJoinedEngine(['N1', 'N2', 'N3', 'N4'], {
    WEREWOLF: 1,
    VILLAGER: 3,
  });
  try {
    engine.returnToLobby(ids[0]);
    assert.equal(engine.setGameVariant(ids[0], 'ONE_NIGHT').ok, true);
    assert.equal(engine.startGame(ids[0]).ok, true);
    confirmAllRoles(engine, ids);

    const initialRoleMap = getPlayersByRole(engine, ids);
    let guard = 0;
    while (guard++ < 15) {
      const snap = engine.getSnapshotForPlayer(ids[0]);
      if (snap.phase === 'DAY_DISCUSSION' || snap.phase === 'ONE_NIGHT_VOTE' || snap.phase === 'GAME_OVER') {
        break;
      }

      if (snap.phase === 'NIGHT_WOLF') {
        const wolves = initialRoleMap.get('WEREWOLF') ?? [];
        if (wolves.length === 1) {
          assert.equal(engine.submitOneNightWolfPeek(wolves[0], 0).ok, true);
          t.mock.timers.tick(5100);
        } else {
          for (const wId of wolves) {
            assert.equal(engine.confirmOneNightWolf(wId).ok, true);
          }
        }
      } else if (snap.phase === 'NIGHT_SEER') {
        const seerId = initialRoleMap.get('SEER')![0];
        assert.equal(engine.submitOneNightSeerCenter(seerId, 0, 1).ok, true);
        t.mock.timers.tick(5100);
      } else if (snap.phase === 'NIGHT_ROBBER') {
        const robberId = initialRoleMap.get('ROBBER')![0];
        const targetId = ids.find((id) => id !== robberId)!;
        assert.equal(engine.submitRobberAction(robberId, targetId).ok, true);
        const robberSnap = engine.getSnapshotForPlayer(robberId);
        assert.ok(robberSnap.privateState?.oneNightActionInfo);
        t.mock.timers.tick(5100);
      } else if (snap.phase === 'NIGHT_TROUBLEMAKER') {
        const tmId = initialRoleMap.get('TROUBLEMAKER')![0];
        const others = ids.filter((id) => id !== tmId);
        assert.equal(engine.submitTroublemakerAction(tmId, others[0], others[1]).ok, true);
        t.mock.timers.tick(5100);
      } else {
        throw new Error(`Unexpected ONE_NIGHT phase: ${snap.phase}`);
      }
    }

    if (engine.getSnapshotForPlayer(ids[0]).phase === 'DAY_DISCUSSION') {
      advancePhaseByMajority(engine, ids);
      assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'ONE_NIGHT_VOTE');
    }

    const voteSnap = engine.getSnapshotForPlayer(ids[0]);
    assert.equal(voteSnap.phase, 'ONE_NIGHT_VOTE');
    assert.equal(voteSnap.oneNightCenterCards, null);

    // Majority vote against ids[1]
    assert.equal(engine.submitDayVote(ids[0], ids[1]).ok, true);
    assert.equal(engine.submitDayVote(ids[1], ids[0]).ok, true);
    assert.equal(engine.submitDayVote(ids[2], ids[1]).ok, true);
    assert.equal(engine.submitDayVote(ids[3], ids[1]).ok, true);

    const endSnap = engine.getSnapshotForPlayer(ids[0]);
    assert.equal(endSnap.phase, 'GAME_OVER');
    assert.equal(endSnap.oneNightCenterCards?.length, 3);
    assert.ok(endSnap.winner);
  } finally {
    engine.dispose();
    t.mock.timers.reset();
  }
});

test('NERF_4P mode: Night 1 wolf cannot kill, Bodyguard no self-protect, Seer 1 use with skip', () => {
  const { engine, ids } = createJoinedEngine(['R1', 'R2', 'R3', 'R4'], {
    WEREWOLF: 1,
    VILLAGER: 3,
  });
  try {
    engine.returnToLobby(ids[0]);
    assert.equal(engine.setGameVariant(ids[0], 'NERF_4P').ok, true);
    assert.equal(engine.startGame(ids[0]).ok, true);
    confirmAllRoles(engine, ids);

    const roleMap = getPlayersByRole(engine, ids);
    const wolfId = roleMap.get('WEREWOLF')![0];
    const seerId = roleMap.get('SEER')![0];
    const bgId = roleMap.get('BODYGUARD')![0];
    const otherId = ids.find((id) => id !== bgId && id !== wolfId)!;

    let guard = 0;
    while (guard++ < 10) {
      const phase = engine.getSnapshotForPlayer(ids[0]).phase;
      if (phase === 'DAY_DISCUSSION' || phase === 'DAWN_RESULT') break;

      if (phase === 'NIGHT_BODYGUARD') {
        assert.equal(engine.submitBodyguardAction(bgId, bgId).ok, false);
        assert.equal(engine.submitBodyguardAction(bgId, otherId).ok, true);
      } else if (phase === 'NIGHT_WOLF') {
        assert.equal(engine.confirmOneNightWolf(wolfId).ok, true);
      } else if (phase === 'NIGHT_SEER') {
        assert.equal(engine.getSnapshotForPlayer(seerId).privateState?.nerfSeerUsesLeft, 1);
        assert.equal(engine.skipNerfSeer(seerId).ok, true);
        assert.equal(engine.getSnapshotForPlayer(seerId).privateState?.nerfSeerUsesLeft, 1);
      } else {
        throw new Error(`Unexpected NERF_4P Night 1 phase: ${phase}`);
      }
    }

    if (engine.getSnapshotForPlayer(ids[0]).phase === 'DAWN_RESULT') {
      advancePhaseByMajority(engine, ids);
    }

    // Day 1 starts with all 4 players alive
    const daySnap = engine.getSnapshotForPlayer(ids[0]);
    assert.equal(daySnap.phase, 'DAY_DISCUSSION');
    assert.equal(daySnap.players.filter((p) => p.isAlive).length, 4);
  } finally {
    engine.dispose();
  }
});

test('WEREWORDS mode: Mayor revealed, secret word gated, chat guess triggers Wolf Seer guess', () => {
  const { engine, ids } = createJoinedEngine(['W1', 'W2', 'W3', 'W4'], {
    WEREWOLF: 1,
    VILLAGER: 3,
  });
  try {
    engine.returnToLobby(ids[0]);
    assert.equal(engine.setGameVariant(ids[0], 'WEREWORDS').ok, true);
    assert.equal(engine.startGame(ids[0]).ok, true);
    confirmAllRoles(engine, ids);

    const roleMap = getPlayersByRole(engine, ids);
    const mayorId = roleMap.get('MAYOR')![0];
    const seerId = roleMap.get('SEER')![0];
    const wolfId = roleMap.get('WEREWOLF')![0];
    const villagerId = roleMap.get('VILLAGER')![0];

    const mayorSnap = engine.getSnapshotForPlayer(mayorId);
    assert.equal(mayorSnap.phase, 'WEREWORDS_PLAY');
    assert.ok(mayorSnap.werewordsCategory);
    const secretWord = mayorSnap.privateState?.werewordsSecretWord;
    assert.ok(secretWord);

    // Seer & Wolf know the secret word; Villager does not
    assert.equal(engine.getSnapshotForPlayer(seerId).privateState?.werewordsSecretWord, secretWord);
    assert.equal(engine.getSnapshotForPlayer(wolfId).privateState?.werewordsSecretWord, secretWord);
    assert.equal(engine.getSnapshotForPlayer(villagerId).privateState?.werewordsSecretWord, null);

    // Mayor's role is publicly revealed
    const mayorPublic = mayorSnap.players.find((p) => p.id === mayorId);
    assert.equal(mayorPublic?.revealedRole, 'MAYOR');

    // Mayor places a token
    assert.equal(engine.submitWerewordsToken(mayorId, 'YES', 'Có phải đồ vật?').ok, true);
    assert.equal(engine.getSnapshotForPlayer(villagerId).werewordsTokens.length, 1);

    // Non-Mayor cannot place token
    assert.equal(engine.submitWerewordsToken(villagerId, 'NO').ok, false);

    // Villager guesses the exact secret word in public chat -> moves to WEREWORDS_WOLF_GUESS
    assert.equal(engine.sendChatMessage(villagerId, 'PUBLIC', secretWord!).ok, true);
    assert.equal(engine.getSnapshotForPlayer(wolfId).phase, 'WEREWORDS_WOLF_GUESS');

    // Wolf correctly identifies Seer -> WEREWOLF team wins
    assert.equal(engine.submitWerewordsWolfGuess(wolfId, seerId).ok, true);
    const endSnap = engine.getSnapshotForPlayer(ids[0]);
    assert.equal(endSnap.phase, 'GAME_OVER');
    assert.equal(endSnap.winner, 'WEREWOLF');
    assert.equal(endSnap.werewordsSecretWordRevealed, secretWord);
  } finally {
    engine.dispose();
  }
});

test('Majority (>50%) is strictly required for voteSkipDiscussion and hostAdvancePhase/voteSkipPhase, even with bots', () => {
  const { engine, ids } = createJoinedEngine(['M1', 'M2', 'M3', 'M4'], {
    WEREWOLF: 1,
    VILLAGER: 3,
  });
  try {
    confirmAllRoles(engine, ids);
    const wolfId = getPlayersByRole(engine, ids).get('WEREWOLF')![0];
    const targetId = ids.find((id) => id !== wolfId)!;
    assert.equal(engine.submitWolfAction(wolfId, targetId, null, true).ok, true);
    assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'DAWN_RESULT');

    // Host alone clicking hostAdvancePhase in DAWN_RESULT must NOT skip!
    const hostAdvance1 = engine.hostAdvancePhase(ids[0]);
    assert.equal(hostAdvance1.ok, true);
    assert.equal(hostAdvance1.advanced, false);
    assert.equal(hostAdvance1.votedCount, 1);
    assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'DAWN_RESULT');

    // 2nd alive player voting (out of 3 alive -> majority is 2) advances DAWN_RESULT -> DAY_DISCUSSION
    const aliveAfterNight = ids.filter((id) => engine.findPlayerById(id)?.isAlive);
    assert.equal(aliveAfterNight.length, 3);
    const secondVoter = aliveAfterNight.find((id) => id !== ids[0])!;
    const hostAdvance2 = engine.voteSkipPhase(secondVoter);
    assert.equal(hostAdvance2.ok, true);
    assert.equal(hostAdvance2.advanced, true);
    assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'DAY_DISCUSSION');

    // In DAY_DISCUSSION with 3 alive: 1st vote stays in DAY_DISCUSSION (1/2)
    const skip1 = engine.voteSkipDiscussion(aliveAfterNight[0]);
    assert.equal(skip1.ok, true);
    assert.equal(skip1.advanced, false);
    assert.equal(skip1.votedCount, 1);
    assert.equal(skip1.requiredCount, 2);
    assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'DAY_DISCUSSION');

    // 2nd vote reaches majority (2/2) -> DAY_VOTE
    const skip2 = engine.voteSkipDiscussion(aliveAfterNight[1]);
    assert.equal(skip2.ok, true);
    assert.equal(skip2.advanced, true);
    assert.equal(engine.getSnapshotForPlayer(ids[0]).phase, 'DAY_VOTE');
  } finally {
    engine.dispose();
  }

  // Verify 1 human + 3 bots in ONE_NIGHT DAY_DISCUSSION does NOT instant-skip on 1 human click
  const botEngine = new GameEngine('BOTSKIP', () => {});
  try {
    const host = botEngine.joinPlayer('SoloHuman', 'sock-h');
    assert.equal(host.ok, true);
    if (!host.ok) return;
    assert.equal(botEngine.addBots(host.playerId, 3).ok, true);
    assert.equal(botEngine.setGameVariant(host.playerId, 'ONE_NIGHT').ok, true);
    assert.equal(botEngine.startGame(host.playerId).ok, true);
    const snap0 = botEngine.getSnapshotForPlayer(host.playerId);
    const allIds = snap0.players.map((p) => p.id);
    // 1 human clicking hostAdvancePhase in ROLE_REVEAL must NOT skip (1/3)
    const r1 = botEngine.hostAdvancePhase(host.playerId);
    assert.equal(r1.advanced, false);
    assert.equal(botEngine.getSnapshotForPlayer(host.playerId).phase, 'ROLE_REVEAL');

    // Confirm majority in ROLE_REVEAL -> advances to NIGHT_WOLF (or first active night phase)
    const r2 = botEngine.voteSkipPhase(allIds[1]);
    assert.equal(r2.advanced, false);
    const r3 = botEngine.voteSkipPhase(allIds[2]);
    assert.equal(r3.advanced, true);

    // Advance night steps by majority until DAY_DISCUSSION
    let guard = 0;
    while (
      guard++ < 10 &&
      botEngine.getSnapshotForPlayer(host.playerId).phase.startsWith('NIGHT_')
    ) {
      advancePhaseByMajority(botEngine, allIds);
    }
    assert.equal(botEngine.getSnapshotForPlayer(host.playerId).phase, 'DAY_DISCUSSION');

    // Solo human clicking voteSkipDiscussion must NOT instant-skip with 3 bots (1/3)!
    const botSkip1 = botEngine.voteSkipDiscussion(host.playerId);
    assert.equal(botSkip1.ok, true);
    assert.equal(botSkip1.advanced, false);
    assert.equal(botSkip1.votedCount, 1);
    assert.equal(botSkip1.requiredCount, 3);
    assert.equal(botEngine.getSnapshotForPlayer(host.playerId).phase, 'DAY_DISCUSSION');
  } finally {
    botEngine.dispose();
  }
});
