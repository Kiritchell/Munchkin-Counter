import {
  MAX_MONSTERS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  WIN_LEVEL,
  type AppState,
  type BattleMonster,
  type BattleState,
  type DeathUndo,
  type FinishedGame,
  type GameState,
  type Player,
  type Theme,
} from "./types";

export function uid(): string {
  return crypto.randomUUID();
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function asNumber(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function tempStrengthMod(player: Pick<Player, "combatMod"> | { combatMod?: unknown }): number {
  return clamp(Math.round(asNumber(player.combatMod, 0)), -99, 99);
}

export function strengthOf(player: Pick<Player, "level" | "gear" | "combatMod"> | {
  level?: unknown;
  gear?: unknown;
  combatMod?: unknown;
}): number {
  const level = Math.max(1, Math.round(asNumber(player.level, 1)));
  const gear = clamp(Math.round(asNumber(player.gear, 0)), -99, 99);
  return level + gear + tempStrengthMod(player);
}

export function finishedStrengthOf(player: {
  level?: unknown;
  gear?: unknown;
  combatMod?: unknown;
  strength?: unknown;
}): number {
  if (player.combatMod !== undefined && player.combatMod !== null) {
    return strengthOf(player);
  }
  const stored = asNumber(player.strength, Number.NaN);
  if (Number.isFinite(stored)) return stored;
  return strengthOf(player);
}

export function normalizePlayer(raw: Partial<Player> | Record<string, unknown>, index = 0): Player {
  const source = raw && typeof raw === "object" ? raw : {};
  const fallback = createPlayer(index);
  const name = typeof source.name === "string" && source.name.trim() ? source.name.trim().slice(0, 24) : fallback.name;
  const player: Player = {
    id: typeof source.id === "string" && source.id ? source.id : fallback.id,
    name,
    level: Math.max(1, Math.round(asNumber(source.level, 1))),
    gear: clamp(Math.round(asNumber(source.gear, 0)), -99, 99),
    combatMod: tempStrengthMod(source),
    strength: 0,
    races: Array.isArray(source.races) ? source.races.map((value) => String(value)) : fallback.races,
    classes: Array.isArray(source.classes) ? source.classes.map((value) => String(value)) : fallback.classes,
    gender: typeof source.gender === "string" && source.gender.trim() ? source.gender : fallback.gender,
    deaths: Math.max(0, Math.round(asNumber(source.deaths, 0))),
  };
  player.strength = strengthOf(player);
  return player;
}

export function hasTrait(values: string[], trait: string): boolean {
  const needle = trait.trim().toLowerCase();
  return values.some((value) => value.trim().toLowerCase() === needle);
}

export function isWarrior(player: Player): boolean {
  return hasTrait(player.classes, "Warrior");
}

export function isElf(player: Player): boolean {
  return hasTrait(player.races, "Elf");
}

export function createPlayer(index: number, name?: string): Player {
  const player: Player = {
    id: uid(),
    name: name ?? `Player ${index + 1}`,
    level: 1,
    gear: 0,
    combatMod: 0,
    strength: 1,
    races: ["Human"],
    classes: ["None"],
    gender: index % 2 === 0 ? "Male" : "Female",
    deaths: 0,
  };
  player.strength = strengthOf(player);
  return player;
}

export function createGame(playerCount = 4): GameState {
  const count = clamp(playerCount, MIN_PLAYERS, MAX_PLAYERS);
  return {
    id: uid(),
    startedAt: Date.now(),
    players: Array.from({ length: count }, (_, i) => createPlayer(i)),
    lastDie: null,
    lastDieAt: null,
    dieMod: 0,
  };
}

export function createAppState(theme: Theme = "dark"): AppState {
  return {
    version: 1,
    updatedAt: Date.now(),
    theme,
    tableId: uid(),
    game: createGame(4),
    history: [],
    battle: null,
  };
}

export function touch(state: AppState): AppState {
  return { ...state, updatedAt: Date.now() };
}

export function playerColor(index: number): string {
  return PLAYER_COLORS[index % PLAYER_COLORS.length] ?? PLAYER_COLORS[0];
}

export function formatTraits(values: string[]): string {
  const cleaned = values.map((v) => v.trim()).filter(Boolean);
  return cleaned.length ? cleaned.join(" / ") : "None";
}

function mapPlayer(state: AppState, playerId: string, fn: (player: Player) => Player): AppState {
  return normalizeAppState(
    touch({
      ...state,
      game: {
        ...state.game,
        players: state.game.players.map((player, index) =>
          player.id === playerId ? normalizePlayer(fn(normalizePlayer(player, index)), index) : player,
        ),
      },
    }),
  );
}

export function adjustLevel(state: AppState, playerId: string, delta: number): AppState {
  return mapPlayer(state, playerId, (player) => ({
    ...player,
    level: Math.max(1, player.level + delta),
  }));
}

export function adjustGear(state: AppState, playerId: string, delta: number): AppState {
  return mapPlayer(state, playerId, (player) => ({
    ...player,
    gear: clamp(player.gear + delta, -99, 99),
  }));
}

export function adjustCombat(state: AppState, playerId: string, delta: number): AppState {
  return mapPlayer(state, playerId, (player) => ({
    ...player,
    combatMod: clamp(player.combatMod + delta, -99, 99),
  }));
}

export function resetCombat(state: AppState, playerId: string): AppState {
  return mapPlayer(state, playerId, (player) => ({ ...player, combatMod: 0 }));
}

export function clearAllCombat(state: AppState): AppState {
  return normalizeAppState(
    touch({
      ...state,
      game: {
        ...state.game,
        players: state.game.players.map((player) => ({ ...player, combatMod: 0 })),
      },
    }),
  );
}

export function renamePlayer(state: AppState, playerId: string, name: string): AppState {
  const trimmed = name.trim().slice(0, 24);
  if (!trimmed) return state;
  return mapPlayer(state, playerId, (player) => ({ ...player, name: trimmed }));
}

export function setTraits(
  state: AppState,
  playerId: string,
  field: "races" | "classes",
  values: string[],
): AppState {
  const cleaned = values.map((v) => v.trim()).filter(Boolean).slice(0, 2);
  return mapPlayer(state, playerId, (player) => ({
    ...player,
    [field]: cleaned.length ? cleaned : field === "races" ? ["Human"] : ["None"],
  }));
}

export function setGender(state: AppState, playerId: string, gender: string): AppState {
  const trimmed = gender.trim().slice(0, 16) || "Other";
  return mapPlayer(state, playerId, (player) => ({ ...player, gender: trimmed }));
}

export function cycleGender(state: AppState, playerId: string): AppState {
  const order = ["Male", "Female", "Other"];
  return mapPlayer(state, playerId, (player) => {
    const idx = order.indexOf(player.gender);
    const next = order[(idx + 1) % order.length] ?? "Male";
    return { ...player, gender: next };
  });
}

export function addPlayer(state: AppState): AppState {
  if (state.game.players.length >= MAX_PLAYERS) return state;
  return normalizeAppState(
    touch({
      ...state,
      game: {
        ...state.game,
        players: [...state.game.players, createPlayer(state.game.players.length)],
      },
    }),
  );
}

export function removePlayer(state: AppState, playerId?: string): AppState {
  if (state.game.players.length <= MIN_PLAYERS) return state;
  const players = playerId
    ? state.game.players.filter((player) => player.id !== playerId)
    : state.game.players.slice(0, -1);
  if (players.length === state.game.players.length) return state;
  return normalizeAppState(
    touch({
      ...state,
      game: { ...state.game, players },
    }),
  );
}

export function applyDeath(state: AppState, playerId: string): { state: AppState; undo: DeathUndo | null } {
  const player = state.game.players.find((p) => p.id === playerId);
  if (!player) return { state, undo: null };
  const undo: DeathUndo = {
    playerId: player.id,
    playerName: player.name,
    gear: player.gear,
    combatMod: player.combatMod,
    deaths: player.deaths,
  };
  return {
    undo,
    state: mapPlayer(state, playerId, (p) => ({
      ...p,
      gear: 0,
      combatMod: 0,
      deaths: p.deaths + 1,
    })),
  };
}

export function undoDeath(state: AppState, undo: DeathUndo): AppState {
  return mapPlayer(state, undo.playerId, (player) => ({
    ...player,
    gear: undo.gear,
    combatMod: undo.combatMod,
    deaths: undo.deaths,
  }));
}

export function dieModOf(state: AppState): number {
  return clamp(Math.round(state.game.dieMod ?? 0), -20, 20);
}

export function modifiedDie(face: number, mod: number): number {
  return face + mod;
}

export function runawayNeed(mod: number): number {
  return 5 - mod;
}

export function runawayEscaped(face: number, mod: number): boolean {
  return face + mod >= 5;
}

export function runawayNeedLabel(mod: number): string {
  const need = runawayNeed(mod);
  if (need <= 1) return "Need 1+";
  if (need > 6) return "Can't escape";
  return `Need ${need}+`;
}

export function formatDieResult(face: number | null, mod: number): string {
  if (face == null) return "Tap the die";
  const total = modifiedDie(face, mod);
  const rolled = mod === 0 ? `Rolled ${face}` : `Rolled ${face} (${mod > 0 ? "+" : ""}${mod}) = ${total}`;
  return `${rolled} — ${runawayEscaped(face, mod) ? "Escaped!" : "Caught"}`;
}

export function adjustDieMod(state: AppState, delta: number): AppState {
  return touch({
    ...state,
    game: { ...state.game, dieMod: clamp(dieModOf(state) + delta, -20, 20) },
  });
}

export function resetDieMod(state: AppState): AppState {
  if (dieModOf(state) === 0) return state;
  return touch({
    ...state,
    game: { ...state.game, dieMod: 0 },
  });
}

export function rollDie(state: AppState, value: number): AppState {
  const face = clamp(Math.round(value), 1, 6);
  return touch({
    ...state,
    game: { ...state.game, lastDie: face, lastDieAt: Date.now(), dieMod: dieModOf(state) },
  });
}

export function winnersOf(game: GameState): Player[] {
  const atWin = game.players.filter((player) => player.level >= WIN_LEVEL);
  if (atWin.length) {
    const top = Math.max(...atWin.map((player) => player.level));
    return atWin.filter((player) => player.level === top);
  }
  const top = Math.max(...game.players.map((player) => player.level));
  return game.players.filter((player) => player.level === top);
}

export function finishGame(state: AppState, winnerIds?: string[]): AppState {
  const winners = winnerIds?.length
    ? state.game.players.filter((player) => winnerIds.includes(player.id))
    : winnersOf(state.game);
  const record: FinishedGame = {
    id: state.game.id,
    startedAt: state.game.startedAt,
    finishedAt: Date.now(),
    winnerIds: winners.map((player) => player.id),
    winnerNames: winners.map((player) => player.name),
    players: state.game.players.map((player, index) => {
      const normalized = normalizePlayer(player, index);
      return {
        name: normalized.name,
        level: normalized.level,
        gear: normalized.gear,
        combatMod: normalized.combatMod,
        strength: strengthOf(normalized),
        races: [...normalized.races],
        classes: [...normalized.classes],
        gender: normalized.gender,
        deaths: normalized.deaths,
      };
    }),
  };
  return touch({
    ...state,
    history: [record, ...state.history].slice(0, 200),
    game: resetGameKeepingRoster(state.game),
    battle: null,
  });
}

export function resetGameKeepingRoster(game: GameState): GameState {
  return {
    id: uid(),
    startedAt: Date.now(),
    lastDie: null,
    lastDieAt: null,
    dieMod: 0,
    players: game.players.map((player, index) =>
      normalizePlayer(
        {
          ...player,
          id: uid(),
          level: 1,
          gear: 0,
          combatMod: 0,
          deaths: 0,
        },
        index,
      ),
    ),
  };
}

export function newGameSamePlayers(state: AppState): AppState {
  return touch({
    ...state,
    game: resetGameKeepingRoster(state.game),
    battle: null,
  });
}

export function restoreRosterFromHistory(state: AppState, gameId: string): AppState {
  const record = state.history.find((game) => game.id === gameId);
  if (!record) return newGameSamePlayers(state);
  return touch({
    ...state,
    game: {
      id: uid(),
      startedAt: Date.now(),
      lastDie: null,
      lastDieAt: null,
      dieMod: 0,
      players: record.players.map((player, index) => ({
        ...createPlayer(index, player.name),
        races: [...player.races],
        classes: [...player.classes],
        gender: player.gender,
      })),
    },
    battle: null,
  });
}

export function setTheme(state: AppState, theme: Theme): AppState {
  return touch({ ...state, theme });
}

export function randomDie(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return (buf[0]! % 6) + 1;
}

export interface LeaderboardRow {
  name: string;
  wins: number;
  games: number;
  deaths: number;
  bestLevel: number;
  avgLevel: number;
}

export function leaderboard(history: FinishedGame[]): LeaderboardRow[] {
  const rows = new Map<string, LeaderboardRow & { levelSum: number }>();
  for (const game of history) {
    const winners = new Set(game.winnerNames.map((name) => name.toLowerCase()));
    for (const player of game.players) {
      const key = player.name.trim().toLowerCase();
      const row = rows.get(key) ?? {
        name: player.name,
        wins: 0,
        games: 0,
        deaths: 0,
        bestLevel: 0,
        avgLevel: 0,
        levelSum: 0,
      };
      row.games += 1;
      row.deaths += player.deaths;
      row.bestLevel = Math.max(row.bestLevel, player.level);
      row.levelSum += player.level;
      if (winners.has(key)) row.wins += 1;
      row.name = player.name;
      rows.set(key, row);
    }
  }
  return [...rows.values()]
    .map(({ levelSum, ...row }) => ({
      ...row,
      avgLevel: row.games ? Math.round((levelSum / row.games) * 10) / 10 : 0,
    }))
    .sort((a, b) => b.wins - a.wins || b.bestLevel - a.bestLevel || a.name.localeCompare(b.name));
}

export function groupHistoryByDay(history: FinishedGame[]): { day: string; games: FinishedGame[] }[] {
  const groups = new Map<string, FinishedGame[]>();
  for (const game of history) {
    const day = new Date(game.finishedAt).toLocaleDateString(undefined, {
      weekday: "short",
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    const list = groups.get(day) ?? [];
    list.push(game);
    groups.set(day, list);
  }
  return [...groups.entries()].map(([day, games]) => ({ day, games }));
}

export function isAppState(value: unknown): value is AppState {
  if (!value || typeof value !== "object") return false;
  const state = value as AppState;
  return (
    state.version === 1 &&
    typeof state.updatedAt === "number" &&
    typeof state.tableId === "string" &&
    !!state.game &&
    Array.isArray(state.game.players) &&
    Array.isArray(state.history) &&
    (state.battle === undefined || state.battle === null || typeof state.battle === "object")
  );
}

function createMonster(level = 1): BattleMonster {
  return { id: uid(), level: clamp(level, 1, 99) };
}

export function createBattle(fighterId: string): BattleState {
  return {
    fighterId,
    helperId: null,
    munchkinBonus: 0,
    monsters: [createMonster(1)],
    monsterMod: 0,
    warriorTies: null,
    levelsToAward: 1,
    runawayDie: null,
    runawayAt: null,
  };
}

export function normalizeBattle(state: AppState): BattleState | null {
  const battle = state.battle;
  if (!battle || typeof battle !== "object") return null;
  const fighter = state.game.players.find((player) => player.id === battle.fighterId);
  if (!fighter) return null;
  const helperId =
    battle.helperId &&
    battle.helperId !== battle.fighterId &&
    state.game.players.some((player) => player.id === battle.helperId)
      ? battle.helperId
      : null;
  const monsters = Array.isArray(battle.monsters)
    ? battle.monsters
        .filter((monster) => monster && typeof monster.level === "number")
        .slice(0, MAX_MONSTERS)
        .map((monster) => ({
          id: typeof monster.id === "string" && monster.id ? monster.id : uid(),
          level: clamp(Math.round(monster.level), 1, 99),
        }))
    : [];
  return {
    fighterId: fighter.id,
    helperId,
    munchkinBonus: clamp(Math.round(battle.munchkinBonus ?? 0), -99, 99),
    monsters: monsters.length ? monsters : [createMonster(1)],
    monsterMod: clamp(Math.round(battle.monsterMod ?? 0), -99, 99),
    warriorTies: battle.warriorTies === true || battle.warriorTies === false ? battle.warriorTies : null,
    levelsToAward: clamp(Math.round(battle.levelsToAward ?? (monsters.length || 1)), 1, 10),
    runawayDie:
      typeof battle.runawayDie === "number" ? clamp(Math.round(battle.runawayDie), 1, 6) : null,
    runawayAt: typeof battle.runawayAt === "number" ? battle.runawayAt : null,
  };
}

export function normalizeAppState(state: AppState): AppState {
  const players = Array.isArray(state.game?.players)
    ? state.game.players.map((player, index) => normalizePlayer(player, index))
    : [];
  const normalized: AppState = {
    ...state,
    game: {
      ...state.game,
      dieMod: clamp(Math.round(asNumber(state.game?.dieMod, 0)), -20, 20),
      players,
    },
    history: Array.isArray(state.history)
      ? state.history.map((game) => ({
          ...game,
          players: Array.isArray(game.players)
            ? game.players.map((player) => ({
                ...player,
                level: Math.max(1, Math.round(asNumber(player.level, 1))),
                gear: clamp(Math.round(asNumber(player.gear, 0)), -99, 99),
                combatMod:
                  player.combatMod === undefined || player.combatMod === null
                    ? undefined
                    : tempStrengthMod(player),
                strength: finishedStrengthOf(player),
              }))
            : [],
        }))
      : [],
    battle: state.battle ?? null,
  };
  normalized.battle = normalizeBattle(normalized);
  return normalized;
}

function withBattle(state: AppState, battle: BattleState | null): AppState {
  return touch({ ...state, battle });
}

function mapBattle(state: AppState, fn: (battle: BattleState) => BattleState): AppState {
  const battle = normalizeBattle(state);
  if (!battle) return state;
  return withBattle(state, fn(battle));
}

export function startBattle(state: AppState, fighterId?: string): AppState {
  const fighter =
    state.game.players.find((player) => player.id === fighterId) ?? state.game.players[0];
  if (!fighter) return state;
  return withBattle(state, createBattle(fighter.id));
}

export function closeBattle(state: AppState): AppState {
  if (!state.battle) return state;
  return withBattle(state, null);
}

export function setBattleFighter(state: AppState, fighterId: string): AppState {
  return mapBattle(state, (battle) => {
    if (!state.game.players.some((player) => player.id === fighterId)) return battle;
    return {
      ...battle,
      fighterId,
      helperId: battle.helperId === fighterId ? null : battle.helperId,
    };
  });
}

export function setBattleHelper(state: AppState, helperId: string | null): AppState {
  return mapBattle(state, (battle) => {
    if (!helperId) return { ...battle, helperId: null };
    if (helperId === battle.fighterId) return battle;
    if (!state.game.players.some((player) => player.id === helperId)) return battle;
    return { ...battle, helperId };
  });
}

export function adjustMunchkinBonus(state: AppState, delta: number): AppState {
  return mapBattle(state, (battle) => ({
    ...battle,
    munchkinBonus: clamp(battle.munchkinBonus + delta, -99, 99),
  }));
}

export function adjustMonsterLevel(state: AppState, monsterId: string, delta: number): AppState {
  return mapBattle(state, (battle) => ({
    ...battle,
    monsters: battle.monsters.map((monster) =>
      monster.id === monsterId ? { ...monster, level: clamp(monster.level + delta, 1, 99) } : monster,
    ),
  }));
}

export function adjustPrimaryMonster(state: AppState, delta: number): AppState {
  const battle = normalizeBattle(state);
  const monsterId = battle?.monsters[0]?.id;
  if (!monsterId) return state;
  return adjustMonsterLevel(state, monsterId, delta);
}

export function addWanderingMonster(state: AppState): AppState {
  return mapBattle(state, (battle) => {
    if (battle.monsters.length >= MAX_MONSTERS) return battle;
    const monsters = [...battle.monsters, createMonster(1)];
    const previousDefault = battle.monsters.length;
    return {
      ...battle,
      monsters,
      levelsToAward: battle.levelsToAward === previousDefault ? monsters.length : battle.levelsToAward,
    };
  });
}

export function removeBattleMonster(state: AppState, monsterId: string): AppState {
  return mapBattle(state, (battle) => {
    if (battle.monsters.length <= 1) return battle;
    const monsters = battle.monsters.filter((monster) => monster.id !== monsterId);
    if (monsters.length === battle.monsters.length) return battle;
    return {
      ...battle,
      monsters,
      levelsToAward: Math.min(battle.levelsToAward, monsters.length),
    };
  });
}

export function adjustMonsterMod(state: AppState, delta: number): AppState {
  return mapBattle(state, (battle) => ({
    ...battle,
    monsterMod: clamp(battle.monsterMod + delta, -99, 99),
  }));
}

export function cycleWarriorTies(state: AppState): AppState {
  return mapBattle(state, (battle) => {
    if (battle.warriorTies === null) return { ...battle, warriorTies: true };
    if (battle.warriorTies === true) return { ...battle, warriorTies: false };
    return { ...battle, warriorTies: null };
  });
}

export function resetWarriorTies(state: AppState): AppState {
  return mapBattle(state, (battle) => ({ ...battle, warriorTies: null }));
}

export function adjustLevelsToAward(state: AppState, delta: number): AppState {
  return mapBattle(state, (battle) => ({
    ...battle,
    levelsToAward: clamp(battle.levelsToAward + delta, 1, 10),
  }));
}

export function rollBattleDie(state: AppState, value: number): AppState {
  const face = clamp(Math.round(value), 1, 6);
  const next = mapBattle(state, (battle) => ({
    ...battle,
    runawayDie: face,
    runawayAt: Date.now(),
  }));
  return rollDie(next, face);
}

function autoWarriorTies(state: AppState, battle: BattleState): boolean {
  const fighter = state.game.players.find((player) => player.id === battle.fighterId);
  const helper = battle.helperId
    ? state.game.players.find((player) => player.id === battle.helperId)
    : undefined;
  return Boolean((fighter && isWarrior(fighter)) || (helper && isWarrior(helper)));
}

export interface BattleReadout {
  fighter: Player;
  helper: Player | null;
  fighterStrength: number;
  helperStrength: number;
  munchkinTotal: number;
  monsterTotal: number;
  warriorTies: boolean;
  warriorAuto: boolean;
  winning: boolean;
  tied: boolean;
  margin: number;
  needed: number;
}

export function battleReadout(state: AppState): BattleReadout | null {
  const battle = normalizeBattle(state);
  if (!battle) return null;
  const fighter = state.game.players.find((player) => player.id === battle.fighterId);
  if (!fighter) return null;
  const helper = battle.helperId
    ? state.game.players.find((player) => player.id === battle.helperId) ?? null
    : null;
  const fighterStrength = strengthOf(fighter);
  const helperStrength = helper ? strengthOf(helper) : 0;
  const munchkinTotal = fighterStrength + helperStrength + battle.munchkinBonus;
  const monsterTotal =
    battle.monsters.reduce((sum, monster) => sum + monster.level, 0) + battle.monsterMod;
  const warriorAuto = autoWarriorTies(state, battle);
  const warriorTies = battle.warriorTies ?? warriorAuto;
  const winning = warriorTies ? munchkinTotal >= monsterTotal : munchkinTotal > monsterTotal;
  const tied = munchkinTotal === monsterTotal;
  const margin = munchkinTotal - monsterTotal;
  const needed = winning ? 0 : warriorTies ? monsterTotal - munchkinTotal : monsterTotal - munchkinTotal + 1;
  return {
    fighter,
    helper,
    fighterStrength,
    helperStrength,
    munchkinTotal,
    monsterTotal,
    warriorTies,
    warriorAuto,
    winning,
    tied,
    margin,
    needed,
  };
}

export function winBattle(state: AppState): AppState {
  const battle = normalizeBattle(state);
  const readout = battleReadout(state);
  if (!battle || !readout) return state;
  const award = clamp(battle.levelsToAward, 1, 10);
  let next = mapPlayer(state, readout.fighter.id, (player) => ({
    ...player,
    level: player.level + award,
    combatMod: 0,
  }));
  if (readout.helper && isElf(readout.helper)) {
    next = mapPlayer(next, readout.helper.id, (player) => ({
      ...player,
      level: player.level + 1,
      combatMod: 0,
    }));
  }
  next = clearAllCombat(next);
  return withBattle(next, null);
}
