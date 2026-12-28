import { describe, expect, it } from "vitest";
import {
  addPlayer,
  adjustCombat,
  adjustGear,
  adjustLevel,
  applyDeath,
  clearAllCombat,
  createAppState,
  addWanderingMonster,
  adjustLevelsToAward,
  adjustMonsterMod,
  adjustMunchkinBonus,
  adjustPrimaryMonster,
  battleReadout,
  adjustDieMod,
  closeBattle,
  finishGame,
  finishedStrengthOf,
  formatDieResult,
  resetDieMod,
  runawayEscaped,
  runawayNeedLabel,
  newGameSamePlayers,
  normalizeAppState,
  removePlayer,
  setBattleHelper,
  setTraits,
  startBattle,
  strengthOf,
  undoDeath,
  winBattle,
  winnersOf,
} from "./game";

describe("munchkin game rules", () => {
  it("starts players at level 1 and gear 0", () => {
    const state = createAppState();
    expect(state.game.players).toHaveLength(4);
    for (const player of state.game.players) {
      expect(player.level).toBe(1);
      expect(player.gear).toBe(0);
      expect(strengthOf(player)).toBe(1);
    }
  });

  it("does not drop level below 1 and allows negative gear", () => {
    let state = createAppState();
    const id = state.game.players[0]!.id;
    state = adjustLevel(state, id, -4);
    state = adjustGear(state, id, -3);
    const player = state.game.players[0]!;
    expect(player.level).toBe(1);
    expect(player.gear).toBe(-3);
    expect(strengthOf(player)).toBe(-2);
  });

  it("strength arrows change the combat modifier", () => {
    let state = createAppState();
    const id = state.game.players[0]!.id;
    state = adjustLevel(state, id, 2);
    state = adjustGear(state, id, 4);
    state = adjustCombat(state, id, 3);
    expect(strengthOf(state.game.players[0]!)).toBe(10);
    state = clearAllCombat(state);
    expect(state.game.players[0]!.combatMod).toBe(0);
    expect(strengthOf(state.game.players[0]!)).toBe(7);
  });

  it("keeps strength equal to level + gear + temp modifier", () => {
    let state = createAppState();
    const id = state.game.players[0]!.id;
    state = adjustLevel(state, id, 2);
    state = adjustGear(state, id, 5);
    let player = state.game.players[0]!;
    expect(player.level).toBe(3);
    expect(player.gear).toBe(5);
    expect(player.combatMod).toBe(0);
    expect(strengthOf(player)).toBe(8);
    expect(player.strength).toBe(8);

    state = adjustLevel(state, id, 1);
    expect(strengthOf(state.game.players[0]!)).toBe(9);
    state = adjustLevel(state, id, -1);
    expect(strengthOf(state.game.players[0]!)).toBe(8);

    state = adjustGear(state, id, 1);
    expect(strengthOf(state.game.players[0]!)).toBe(9);
    state = adjustGear(state, id, -1);
    expect(strengthOf(state.game.players[0]!)).toBe(8);

    state = adjustCombat(state, id, 2);
    player = state.game.players[0]!;
    expect(player.combatMod).toBe(2);
    expect(strengthOf(player)).toBe(10);
    expect(player.strength).toBe(10);

    state = startBattle(state, id);
    state = normalizeAppState(state);
    expect(state.battle?.fighterId).toBe(id);
    expect(battleReadout(state)?.fighterStrength).toBe(10);

    state = finishGame(state);
    const saved = state.history[0]!.players[0]!;
    expect(saved.level).toBe(3);
    expect(saved.gear).toBe(5);
    expect(saved.combatMod).toBe(2);
    expect(saved.strength).toBe(10);
    expect(finishedStrengthOf(saved)).toBe(10);
  });

  it("rebuilds strength from saved level, gear, and modifier", () => {
    const state = createAppState();
    const broken = {
      ...state,
      game: {
        ...state.game,
        players: state.game.players.map((player, index) =>
          index === 0
            ? {
                ...player,
                level: "3" as unknown as number,
                gear: "5" as unknown as number,
                combatMod: undefined as unknown as number,
                strength: 1,
              }
            : player,
        ),
      },
    };
    const restored = normalizeAppState(broken);
    const player = restored.game.players[0]!;
    expect(player.level).toBe(3);
    expect(player.gear).toBe(5);
    expect(player.combatMod).toBe(0);
    expect(player.strength).toBe(8);
    expect(strengthOf(player)).toBe(8);
  });

  it("death resets gear and combat, keeps identity, and can be undone", () => {
    let state = createAppState();
    const id = state.game.players[0]!.id;
    state = adjustLevel(state, id, 4);
    state = adjustGear(state, id, 6);
    state = adjustCombat(state, id, 2);
    const died = applyDeath(state, id);
    state = died.state;
    const after = state.game.players[0]!;
    expect(after.level).toBe(5);
    expect(after.gear).toBe(0);
    expect(after.combatMod).toBe(0);
    expect(after.deaths).toBe(1);
    expect(after.races).toEqual(["Human"]);
    state = undoDeath(state, died.undo!);
    const restored = state.game.players[0]!;
    expect(restored.gear).toBe(6);
    expect(restored.combatMod).toBe(2);
    expect(restored.deaths).toBe(0);
  });

  it("records a finished game and can restart with the same players", () => {
    let state = createAppState();
    const id = state.game.players[1]!.id;
    state = adjustLevel(state, id, 9);
    expect(winnersOf(state.game).map((p) => p.id)).toEqual([id]);
    state = finishGame(state);
    expect(state.history).toHaveLength(1);
    expect(state.history[0]!.winnerNames).toEqual(["Player 2"]);
    expect(state.history[0]!.players[1]!.level).toBe(10);
    expect(state.game.players[1]!.level).toBe(1);
    state = addPlayer(state);
    expect(state.game.players).toHaveLength(5);
    state = removePlayer(state);
    expect(state.game.players).toHaveLength(4);
    state = newGameSamePlayers(state);
    expect(state.game.players.map((p) => p.name)).toEqual([
      "Player 1",
      "Player 2",
      "Player 3",
      "Player 4",
    ]);
  });

  it("battle mode sums helper strength, applies warrior ties, and awards levels", () => {
    let state = createAppState();
    const fighter = state.game.players[0]!;
    const helper = state.game.players[1]!;
    state = adjustLevel(state, fighter.id, 4);
    state = adjustGear(state, fighter.id, 3);
    state = adjustLevel(state, helper.id, 2);
    state = setTraits(state, helper.id, "races", ["Elf"]);
    state = setTraits(state, fighter.id, "classes", ["Warrior"]);
    state = startBattle(state, fighter.id);
    state = setBattleHelper(state, helper.id);
    state = adjustMunchkinBonus(state, 2);
    state = adjustPrimaryMonster(state, 9);
    state = adjustMonsterMod(state, 1);
    let readout = battleReadout(state)!;
    expect(readout.fighterStrength).toBe(8);
    expect(readout.helperStrength).toBe(3);
    expect(readout.munchkinTotal).toBe(13);
    expect(readout.monsterTotal).toBe(11);
    expect(readout.warriorTies).toBe(true);
    expect(readout.winning).toBe(true);

    state = adjustPrimaryMonster(state, 2);
    readout = battleReadout(state)!;
    expect(readout.monsterTotal).toBe(13);
    expect(readout.tied).toBe(true);
    expect(readout.winning).toBe(true);
    expect(readout.needed).toBe(0);

    state = addWanderingMonster(state);
    state = adjustLevelsToAward(state, 0);
    expect(state.battle?.levelsToAward).toBe(2);
    state = winBattle(state);
    expect(state.battle).toBeNull();
    expect(state.game.players[0]!.level).toBe(7);
    expect(state.game.players[1]!.level).toBe(4);
    expect(state.game.players[0]!.combatMod).toBe(0);
  });

  it("non-warriors must beat monsters by 1 and close leaves stats alone", () => {
    let state = createAppState();
    const fighter = state.game.players[0]!;
    state = startBattle(state, fighter.id);
    state = adjustPrimaryMonster(state, 0);
    let readout = battleReadout(state)!;
    expect(readout.munchkinTotal).toBe(1);
    expect(readout.monsterTotal).toBe(1);
    expect(readout.warriorTies).toBe(false);
    expect(readout.winning).toBe(false);
    expect(readout.needed).toBe(1);
    state = closeBattle(state);
    expect(state.battle).toBeNull();
    expect(state.game.players[0]!.level).toBe(1);
    expect(state.game.players[0]!.gear).toBe(0);
  });

  it("applies a dice modifier to Run Away and can reset it", () => {
    let state = createAppState();
    expect(state.game.dieMod).toBe(0);
    expect(runawayNeedLabel(2)).toBe("Need 3+");
    expect(runawayNeedLabel(-1)).toBe("Need 6+");
    expect(runawayEscaped(3, 2)).toBe(true);
    expect(runawayEscaped(5, -1)).toBe(false);
    expect(runawayEscaped(6, -1)).toBe(true);
    state = adjustDieMod(state, 2);
    expect(state.game.dieMod).toBe(2);
    expect(formatDieResult(3, state.game.dieMod)).toBe("Rolled 3 (+2) = 5 — Escaped!");
    state = resetDieMod(state);
    expect(state.game.dieMod).toBe(0);
  });
});
