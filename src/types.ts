export type Theme = "dark" | "light";

export interface Player {
  id: string;
  name: string;
  level: number;
  gear: number;
  /** Temporary combat modifier. Strength is always level + gear + combatMod. */
  combatMod: number;
  /** Derived and rewritten on every save: level + gear + combatMod. */
  strength: number;
  races: string[];
  classes: string[];
  gender: string;
  deaths: number;
}

export interface GameState {
  id: string;
  startedAt: number;
  players: Player[];
  lastDie: number | null;
  lastDieAt: number | null;
  dieMod: number;
}

export interface BattleMonster {
  id: string;
  level: number;
}

export interface BattleState {
  fighterId: string;
  helperId: string | null;
  munchkinBonus: number;
  monsters: BattleMonster[];
  monsterMod: number;
  warriorTies: boolean | null;
  levelsToAward: number;
  runawayDie: number | null;
  runawayAt: number | null;
}

export interface FinishedPlayer {
  name: string;
  level: number;
  gear: number;
  combatMod?: number;
  strength: number;
  races: string[];
  classes: string[];
  gender: string;
  deaths: number;
}

export interface FinishedGame {
  id: string;
  startedAt: number;
  finishedAt: number;
  winnerIds: string[];
  winnerNames: string[];
  players: FinishedPlayer[];
}

export interface DeathUndo {
  playerId: string;
  playerName: string;
  gear: number;
  combatMod: number;
  deaths: number;
}

export interface AppState {
  version: 1;
  updatedAt: number;
  theme: Theme;
  tableId: string;
  game: GameState;
  history: FinishedGame[];
  battle: BattleState | null;
}

export const STANDARD_RACES = [
  "Human",
  "Elf",
  "Dwarf",
  "Halfling",
  "Gnome",
  "Orc",
] as const;

export const STANDARD_CLASSES = [
  "None",
  "Warrior",
  "Wizard",
  "Thief",
  "Cleric",
  "Bard",
  "Ranger",
] as const;

export const STANDARD_GENDERS = ["Male", "Female", "Other"] as const;

export const PLAYER_COLORS = [
  "#f4a261",
  "#2a9d8f",
  "#e9c46a",
  "#c77dff",
  "#4cc9f0",
  "#f72585",
  "#80b918",
  "#ef476f",
] as const;

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const WIN_LEVEL = 10;
export const MAX_MONSTERS = 6;
