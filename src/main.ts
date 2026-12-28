import "./styles.css";
import {
  addPlayer,
  addWanderingMonster,
  adjustCombat,
  adjustDieMod,
  adjustGear,
  adjustLevel,
  adjustLevelsToAward,
  adjustMonsterLevel,
  adjustMonsterMod,
  adjustMunchkinBonus,
  adjustPrimaryMonster,
  applyDeath,
  battleReadout,
  clearAllCombat,
  closeBattle,
  createAppState,
  cycleWarriorTies,
  dieModOf,
  finishGame,
  finishedStrengthOf,
  formatDieResult,
  formatTraits,
  groupHistoryByDay,
  isElf,
  leaderboard,
  newGameSamePlayers,
  normalizeAppState,
  playerColor,
  randomDie,
  removeBattleMonster,
  removePlayer,
  renamePlayer,
  resetCombat,
  resetDieMod,
  resetWarriorTies,
  restoreRosterFromHistory,
  rollBattleDie,
  rollDie,
  runawayEscaped,
  runawayNeedLabel,
  setBattleFighter,
  setBattleHelper,
  setGender,
  setTheme,
  setTraits,
  startBattle,
  strengthOf,
  undoDeath,
  winBattle,
  winnersOf,
} from "./game";
import { fetchRemote, loadLocal, pickNewer, pushRemote, saveLocal } from "./storage";
import {
  STANDARD_CLASSES,
  STANDARD_GENDERS,
  STANDARD_RACES,
  WIN_LEVEL,
  type AppState,
  type DeathUndo,
  type Player,
} from "./types";

const app = document.querySelector<HTMLDivElement>("#app")!;

let state: AppState = normalizeAppState(loadLocal() ?? createAppState());
let undo: DeathUndo | null = null;
let undoTimer = 0;
let saveTimer = 0;
let overlay: "history" | "finish" | null = null;
let popover: { playerId: string; field: "races" | "classes" | "gender" } | null = null;
let celebrating: string | null = null;
let rolling = false;
let helperPicker = false;
let syncStatus: "local" | "synced" | "offline" = "local";

function persistSoon(): void {
  saveLocal(state);
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    void pushRemote(state).then((ok) => {
      syncStatus = ok ? "synced" : "offline";
      const el = document.querySelector("[data-sync]");
      if (el) el.textContent = syncLabel();
    });
  }, 1200);
}

function syncLabel(): string {
  if (syncStatus === "synced") return "Saved online";
  if (syncStatus === "offline") return "Saved on device";
  return "Saving…";
}

function syncChrome(): void {
  document.documentElement.dataset.theme = state.theme;
  const themeColor = state.theme === "light" ? "#f4ead2" : "#14261c";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeColor);
}

function setState(next: AppState, renderAll = true): void {
  state = normalizeAppState(next);
  syncChrome();
  persistSoon();
  if (renderAll) render();
}

function buzz(ms = 12): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* ignore */
  }
}

function playerById(id: string): Player | undefined {
  return state.game.players.find((player) => player.id === id);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function pips(): string {
  return Array.from({ length: 9 }, (_, i) => `<i class="pip p${i + 1}"></i>`).join("");
}

function dieModHtml(): string {
  const mod = dieModOf(state);
  return `
    <div class="die-mod">
      <button class="icon-btn" data-die-mod="-1" aria-label="Decrease dice modifier">−</button>
      <button class="die-mod-val" data-die-mod-reset title="Reset dice modifier">${mod > 0 ? "+" : ""}${mod}</button>
      <button class="icon-btn" data-die-mod="1" aria-label="Increase dice modifier">+</button>
    </div>
  `;
}

function signedMod(mod: number): string {
  return `${mod > 0 ? "+" : ""}${mod}`;
}

function statSlot(player: Player, kind: "level" | "gear" | "str"): string {
  if (!player.combatMod) return `<div class="stat-slot"></div>`;
  if (kind !== "str") return `<div class="stat-slot" aria-hidden="true"></div>`;
  const signed = signedMod(player.combatMod);
  return `
    <div class="stat-slot active">
      <span class="mod-badge ${player.combatMod < 0 ? "neg" : "pos"}" aria-label="Strength modifier ${signed}">${signed}</span>
      <button class="reset-mod" data-reset-mod="${player.id}" aria-label="Reset strength to level plus gear">Reset</button>
    </div>`;
}

function cardHtml(player: Player, index: number): string {
  const strength = strengthOf(player);
  const win = player.level >= WIN_LEVEL;
  return `
    <article class="card ${win ? "winner" : ""} ${player.combatMod ? "has-mod" : ""}" data-player="${player.id}" style="--accent:${playerColor(index)}">
      <div class="card-head">
        <input class="name" data-rename="${player.id}" value="${escapeHtml(player.name)}" maxlength="24" aria-label="Player name" />
        <span class="deaths">☠ ${player.deaths}</span>
      </div>
      <div class="traits">
        <button class="chip" data-pick="${player.id}" data-field="races">${escapeHtml(formatTraits(player.races))}</button>
        <button class="chip" data-pick="${player.id}" data-field="classes">${escapeHtml(formatTraits(player.classes))}</button>
        <button class="chip" data-pick="${player.id}" data-field="gender">${escapeHtml(player.gender)}</button>
      </div>
      <div class="stats">
        <div class="stat level">
          <button class="arrow" data-level="${player.id}" data-delta="1" aria-label="Increase level">▲</button>
          <div class="label">LEVEL</div>
          <div class="value">${player.level}</div>
          ${statSlot(player, "level")}
          <button class="arrow" data-level="${player.id}" data-delta="-1" aria-label="Decrease level">▼</button>
        </div>
        <div class="stat gear">
          <button class="arrow" data-gear="${player.id}" data-delta="1" aria-label="Increase gear">▲</button>
          <div class="label">GEAR</div>
          <div class="value">${player.gear}</div>
          ${statSlot(player, "gear")}
          <button class="arrow" data-gear="${player.id}" data-delta="-1" aria-label="Decrease gear">▼</button>
        </div>
        <div class="stat str">
          <button class="arrow" data-combat="${player.id}" data-delta="1" aria-label="Increase combat strength">▲</button>
          <div class="label">STRENGTH</div>
          <div class="value" data-strength="${player.id}">${strength}</div>
          ${statSlot(player, "str")}
          <button class="arrow" data-combat="${player.id}" data-delta="-1" aria-label="Decrease combat strength">▼</button>
        </div>
      </div>
      <div class="card-foot">
        <button class="fight" data-start-battle="${player.id}">BATTLE</button>
        <button class="died" data-died="${player.id}">DIED</button>
      </div>
    </article>
  `;
}

function historyHtml(): string {
  const groups = groupHistoryByDay(state.history);
  const board = leaderboard(state.history);
  return `
    <div class="overlay" data-overlay>
      <div class="sheet" data-sheet>
        <div class="row" style="justify-content:space-between">
          <h2>History & Leaderboard</h2>
          <button class="icon-btn" data-close-overlay>✕</button>
        </div>
        <p class="muted">Table code <strong>${escapeHtml(state.tableId)}</strong> · ${syncLabel()}</p>
        <div class="row">
          <button class="btn gold" data-new-same>New Game (Same Players)</button>
          <label class="muted">Join table
            <input id="join-table" maxlength="36" placeholder="Paste table id" />
          </label>
          <button class="btn" data-join>Join</button>
        </div>
        <h3>All-time</h3>
        ${
          board.length
            ? board
                .map(
                  (row) => `
              <div class="leader-row">
                <strong>${escapeHtml(row.name)}</strong>
                · ${row.wins} win${row.wins === 1 ? "" : "s"}
                · ${row.games} game${row.games === 1 ? "" : "s"}
                · best Lv ${row.bestLevel}
                · avg ${row.avgLevel}
                · ${row.deaths} deaths
              </div>`,
                )
                .join("")
            : `<p class="muted">Finish a game to start the leaderboard.</p>`
        }
        <h3>Past games</h3>
        ${
          groups.length
            ? groups
                .map(
                  (group) => `
              <h3>${escapeHtml(group.day)}</h3>
              ${group.games
                .map((game) => {
                  const when = new Date(game.finishedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
                  return `
                    <div class="history-game">
                      <div class="row" style="justify-content:space-between">
                        <strong>${escapeHtml(game.winnerNames.join(" & ") || "No winner")} won</strong>
                        <span class="muted">${when}</span>
                      </div>
                      <div class="muted">${game.players
                        .map(
                          (player) =>
                            `${escapeHtml(player.name)} Lv${player.level} G${player.gear} S${finishedStrengthOf(player)} ${escapeHtml(formatTraits(player.races))} ${escapeHtml(formatTraits(player.classes))} ${escapeHtml(player.gender)} ☠${player.deaths}`,
                        )
                        .join(" · ")}</div>
                      <button class="btn" data-replay="${game.id}">New Game (Same Players)</button>
                    </div>`;
                })
                .join("")}
            `,
                )
                .join("")
            : `<p class="muted">No finished games yet.</p>`
        }
      </div>
    </div>
  `;
}

function finishHtml(): string {
  const suggested = new Set(winnersOf(state.game).map((player) => player.id));
  return `
    <div class="overlay" data-overlay>
      <div class="sheet" data-sheet>
        <div class="row" style="justify-content:space-between">
          <h2>Finish / Save Game</h2>
          <button class="icon-btn" data-close-overlay>✕</button>
        </div>
        <p class="muted">Confirm the winner, then the result is stored with every player's final stats.</p>
        ${state.game.players
          .map(
            (player) => `
          <label class="history-game row">
            <input type="checkbox" data-winner="${player.id}" ${suggested.has(player.id) ? "checked" : ""} />
            <strong>${escapeHtml(player.name)}</strong>
            <span class="muted">Lv ${player.level} · Gear ${player.gear} · Str ${strengthOf(player)}</span>
          </label>`,
          )
          .join("")}
        <div class="row">
          <button class="btn gold" data-confirm-finish>Save game</button>
          <button class="btn" data-close-overlay>Cancel</button>
        </div>
      </div>
    </div>
  `;
}

function popoverHtml(): string {
  if (!popover) return "";
  const player = playerById(popover.playerId);
  if (!player) return "";
  const field = popover.field;
  const options = field === "races" ? STANDARD_RACES : field === "classes" ? STANDARD_CLASSES : STANDARD_GENDERS;
  const current = field === "gender" ? [player.gender] : player[field];
  const title = field === "races" ? "Race" : field === "classes" ? "Class" : "Gender";
  return `
    <div class="picker-overlay" data-picker-overlay>
      <div class="popover picker-sheet" data-popover role="dialog" aria-modal="true" aria-label="${title} for ${escapeHtml(player.name)}">
        <div class="row" style="justify-content:space-between">
          <strong>${title}</strong>
          <span class="muted">${escapeHtml(player.name)}</span>
        </div>
        <div class="opts">
          ${options
            .map(
              (option) =>
                `<button class="chip ${current.includes(option) ? "on" : ""}" data-opt="${escapeHtml(option)}" data-opt-field="${field}" data-opt-player="${player.id}">${escapeHtml(option)}</button>`,
            )
            .join("")}
        </div>
        ${
          field !== "gender"
            ? `<label class="muted dual-row"><input type="checkbox" data-dual ${current.length > 1 ? "checked" : ""}/> Dual ${field === "races" ? "race" : "class"}</label>`
            : ""
        }
        <input type="text" data-custom placeholder="Custom…" maxlength="18" />
        <div class="row" style="margin-top:8px">
          <button class="btn gold" data-custom-apply>Use custom</button>
          <button class="btn" data-close-pop>Done</button>
        </div>
      </div>
    </div>
  `;
}

function signed(n: number): string {
  return `${n > 0 ? "+" : ""}${n}`;
}

function battleHtml(): string {
  const battle = state.battle;
  const readout = battleReadout(state);
  if (!battle || !readout) return "";
  const die = battle.runawayDie ?? 1;
  const mod = dieModOf(state);
  const escaped = battle.runawayDie !== null && runawayEscaped(battle.runawayDie, mod);
  const failed = battle.runawayDie !== null && !escaped;
  const award = battle.levelsToAward;
  const elfBonus = readout.helper && isElf(readout.helper);
  const warriorLabel =
    battle.warriorTies === null
      ? `Warrior ties: ${readout.warriorTies ? "ON" : "OFF"} (auto)`
      : `Warrior ties: ${readout.warriorTies ? "ON" : "OFF"} (override)`;
  const marginText = readout.winning
    ? readout.tied
      ? "Tied — Warriors win"
      : `Ahead by ${readout.margin}`
    : readout.tied
      ? "Tied — need +1"
      : `Need +${readout.needed} to win`;

  return `
    <div class="battle" data-battle>
      <header class="battle-top">
        <div class="brand">
          <strong>Battle Mode</strong>
          <span>${escapeHtml(readout.fighter.name)} vs the monsters</span>
        </div>
        <div class="fighter-picks">
          ${state.game.players
            .map(
              (player) => `
            <button class="chip ${player.id === battle.fighterId ? "on" : ""}" data-fighter="${player.id}">
              ${escapeHtml(player.name)}
            </button>`,
            )
            .join("")}
        </div>
        <button class="btn" data-close-battle>Close</button>
      </header>

      <div class="battle-body">
        <section class="side munchkin-side">
          <div class="side-head">
            <span>Munchkins</span>
            <strong>${readout.munchkinTotal}</strong>
          </div>
          <div class="combatant">
            <div>
              <strong>${escapeHtml(readout.fighter.name)}</strong>
              <span class="muted">Lv ${readout.fighter.level} · Gear ${readout.fighter.gear} · Str ${readout.fighterStrength}</span>
            </div>
          </div>
          <div class="combatant helper">
            ${
              readout.helper
                ? `<div>
                    <strong>Helper: ${escapeHtml(readout.helper.name)}</strong>
                    <span class="muted">Str ${readout.helperStrength}${isElf(readout.helper) ? " · Elf +1 if win" : ""}</span>
                  </div>
                  <button class="btn" data-clear-helper>Remove</button>`
                : `<button class="btn gold" data-add-helper>Add Helper</button>`
            }
          </div>
          ${
            helperPicker
              ? `<div class="helper-picks">
                  ${state.game.players
                    .filter((player) => player.id !== battle.fighterId)
                    .map(
                      (player) =>
                        `<button class="chip" data-helper="${player.id}">${escapeHtml(player.name)} · ${strengthOf(player)}</button>`,
                    )
                    .join("")}
                </div>`
              : ""
          }
          <div class="bonus-block">
            <div class="label">MUNCHKIN BONUS</div>
            <div class="stepper">
              <button class="arrow" data-munch-bonus="-1" aria-label="Decrease munchkin bonus">▼</button>
              <div class="value">${signed(battle.munchkinBonus)}</div>
              <button class="arrow" data-munch-bonus="1" aria-label="Increase munchkin bonus">▲</button>
            </div>
            <div class="quick">
              <button class="btn" data-munch-bonus="2">+2</button>
              <button class="btn" data-munch-bonus="3">+3</button>
              <button class="btn" data-munch-bonus="5">+5</button>
            </div>
          </div>
          <div class="warrior-row">
            <button class="btn ${readout.warriorTies ? "gold" : ""}" data-warrior-tie>${warriorLabel}</button>
            <button class="btn" data-warrior-auto>Auto</button>
          </div>
        </section>

        <section class="side monster-side">
          <div class="side-head">
            <span>Monsters</span>
            <strong>${readout.monsterTotal}</strong>
          </div>
          <div class="monster-list" data-monsters="${battle.monsters.length}">
            ${battle.monsters
              .map(
                (monster, index) => `
              <div class="monster-row">
                <span>${index === 0 ? "Monster" : "Wandering"} ${index + 1}</span>
                <button class="arrow" data-monster="${monster.id}" data-delta="-1" aria-label="Decrease monster level">▼</button>
                <strong>${monster.level}</strong>
                <button class="arrow" data-monster="${monster.id}" data-delta="1" aria-label="Increase monster level">▲</button>
                ${
                  battle.monsters.length > 1
                    ? `<button class="icon-btn" data-remove-monster="${monster.id}" aria-label="Remove monster">✕</button>`
                    : ""
                }
              </div>`,
              )
              .join("")}
          </div>
          <div class="quick">
            <button class="btn" data-primary-monster="5">+5</button>
            <button class="btn" data-primary-monster="10">+10</button>
            <button class="btn" data-primary-monster="-5">−5</button>
            <button class="btn gold" data-add-monster>Wandering Monster</button>
          </div>
          <div class="bonus-block">
            <div class="label">MONSTER MODIFIER</div>
            <div class="stepper">
              <button class="arrow" data-monster-mod="-1" aria-label="Decrease monster modifier">▼</button>
              <div class="value">${signed(battle.monsterMod)}</div>
              <button class="arrow" data-monster-mod="1" aria-label="Increase monster modifier">▲</button>
            </div>
          </div>
        </section>
      </div>

      <div class="readout ${readout.winning ? "winning" : "losing"}" data-readout>
        <div class="compare">Munchkins ${readout.munchkinTotal} vs. Monsters ${readout.monsterTotal}</div>
        <div class="badge-lg">${readout.winning ? "WINNING" : "LOSING"}</div>
        <div class="margin">${marginText}</div>
      </div>

      <footer class="battle-actions">
        <div class="award">
          <button class="icon-btn" data-award="-1" aria-label="Fewer levels">−</button>
          <span>+${award} level${award === 1 ? "" : "s"}</span>
          <button class="icon-btn" data-award="1" aria-label="More levels">+</button>
        </div>
        <button class="btn gold win-btn" data-win-battle>Won Battle${elfBonus ? " · Elf +1" : ""}</button>
        <button class="die-btn" data-battle-roll aria-label="Roll to run away">
          <div class="die ${rolling ? "rolling" : ""}" data-face="${die}">${pips()}</div>
        </button>
        ${dieModHtml()}
        <button class="btn ${escaped ? "gold" : ""}" data-battle-roll>Run Away</button>
        <div class="runaway-result ${escaped ? "show" : ""} ${failed ? "fail" : ""}">
          ${
            battle.runawayDie
              ? formatDieResult(battle.runawayDie, mod)
              : `${runawayNeedLabel(mod)} · Run away on 5+`
          }
        </div>
        <button class="died" data-battle-died>Died</button>
        <button class="btn" data-close-battle>Close / Reset</button>
      </footer>
    </div>
  `;
}

function render(): void {
  syncChrome();
  const die = state.game.lastDie ?? 1;
  const mod = dieModOf(state);
  const runaway = state.game.lastDie !== null && runawayEscaped(state.game.lastDie, mod);
  app.innerHTML = `
    <div class="app">
      <header class="topbar">
        <div class="brand">
          <strong>Munchkin Counter</strong>
          <span data-sync>${syncLabel()} · ${state.game.players.length} players</span>
        </div>
        <div class="toolbar">
          <button class="icon-btn" data-remove-player title="Remove player">−</button>
          <button class="icon-btn" data-add-player title="Add player">+</button>
          <button class="btn gold" data-open-battle>Battle</button>
          <button class="btn" data-clear-mods><span class="long">Clear Combat Mods</span><span class="short">Clear Mods</span></button>
          <button class="btn gold" data-finish><span class="long">Finish / Save</span><span class="short">Save</span></button>
          <button class="btn" data-history>History</button>
          <button class="icon-btn" data-theme title="Toggle theme">${state.theme === "dark" ? "☀" : "☾"}</button>
        </div>
      </header>
      <section class="board" data-count="${state.game.players.length}">
        ${state.game.players.map(cardHtml).join("")}
      </section>
      <footer class="dock">
        <button class="die-btn" data-roll aria-label="Roll a six-sided die">
          <div class="die ${rolling ? "rolling" : ""}" data-face="${die}">${pips()}</div>
        </button>
        ${dieModHtml()}
        <div class="die-meta">
          <strong>${state.game.lastDie ? formatDieResult(state.game.lastDie, mod) : "Tap the die"}</strong>
          <span>${runawayNeedLabel(mod)} · Run away on 5+</span>
        </div>
        <div class="runaway ${runaway ? "show" : ""}">Run Away!</div>
      </footer>
    </div>
    ${state.battle ? battleHtml() : ""}
    ${overlay === "history" ? historyHtml() : ""}
    ${overlay === "finish" ? finishHtml() : ""}
    ${popoverHtml()}
    ${
      undo
        ? `<div class="toast"><span>${escapeHtml(undo.playerName)} died. Gear and combat mods cleared.</span><button class="btn gold" data-undo>Undo</button></div>`
        : ""
    }
    ${celebrating ? `<div class="celebrate"><div class="banner">${escapeHtml(celebrating)} reached Level 10!</div></div>` : ""}
  `;
}

function maybeCelebrate(before: AppState, after: AppState): void {
  for (const player of after.game.players) {
    const prev = before.game.players.find((p) => p.id === player.id);
    if (player.level >= WIN_LEVEL && (prev?.level ?? 0) < WIN_LEVEL) {
      celebrating = player.name;
      render();
      window.setTimeout(() => {
        celebrating = null;
        render();
      }, 2200);
    }
  }
}

function apply(next: AppState): void {
  const before = state;
  setState(next);
  maybeCelebrate(before, next);
}

app.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;

  if (state.battle) {
    if (target.closest("[data-close-battle]")) {
      helperPicker = false;
      apply(closeBattle(state));
      return;
    }
    const fighter = target.closest<HTMLElement>("[data-fighter]");
    if (fighter) {
      helperPicker = false;
      apply(setBattleFighter(state, fighter.dataset.fighter!));
      return;
    }
    if (target.closest("[data-add-helper]")) {
      helperPicker = true;
      render();
      return;
    }
    const helper = target.closest<HTMLElement>("[data-helper]");
    if (helper) {
      helperPicker = false;
      apply(setBattleHelper(state, helper.dataset.helper!));
      return;
    }
    if (target.closest("[data-clear-helper]")) {
      helperPicker = false;
      apply(setBattleHelper(state, null));
      return;
    }
    const munchBonus = target.closest<HTMLElement>("[data-munch-bonus]");
    if (munchBonus) {
      buzz();
      apply(adjustMunchkinBonus(state, Number(munchBonus.dataset.munchBonus)));
      return;
    }
    if (target.closest("[data-warrior-tie]")) {
      apply(cycleWarriorTies(state));
      return;
    }
    if (target.closest("[data-warrior-auto]")) {
      apply(resetWarriorTies(state));
      return;
    }
    const monster = target.closest<HTMLElement>("[data-monster]");
    if (monster) {
      buzz();
      apply(adjustMonsterLevel(state, monster.dataset.monster!, Number(monster.dataset.delta)));
      return;
    }
    const primary = target.closest<HTMLElement>("[data-primary-monster]");
    if (primary) {
      buzz();
      apply(adjustPrimaryMonster(state, Number(primary.dataset.primaryMonster)));
      return;
    }
    if (target.closest("[data-add-monster]")) {
      apply(addWanderingMonster(state));
      return;
    }
    const removeMonster = target.closest<HTMLElement>("[data-remove-monster]");
    if (removeMonster) {
      apply(removeBattleMonster(state, removeMonster.dataset.removeMonster!));
      return;
    }
    const monsterMod = target.closest<HTMLElement>("[data-monster-mod]");
    if (monsterMod) {
      buzz();
      apply(adjustMonsterMod(state, Number(monsterMod.dataset.monsterMod)));
      return;
    }
    const award = target.closest<HTMLElement>("[data-award]");
    if (award) {
      apply(adjustLevelsToAward(state, Number(award.dataset.award)));
      return;
    }
    if (target.closest("[data-win-battle]")) {
      helperPicker = false;
      apply(winBattle(state));
      return;
    }
    if (target.closest("[data-battle-died]")) {
      const fighterId = state.battle.fighterId;
      helperPicker = false;
      buzz(24);
      const result = applyDeath(closeBattle(state), fighterId);
      undo = result.undo;
      setState(result.state);
      window.clearTimeout(undoTimer);
      undoTimer = window.setTimeout(() => {
        undo = null;
        render();
      }, 6000);
      return;
    }
    const battleDieMod = target.closest<HTMLElement>("[data-die-mod]");
    if (battleDieMod) {
      apply(adjustDieMod(state, Number(battleDieMod.dataset.dieMod)));
      return;
    }
    if (target.closest("[data-die-mod-reset]")) {
      apply(resetDieMod(state));
      return;
    }
    if (target.closest("[data-battle-roll]") && !rolling) {
      rolling = true;
      render();
      window.setTimeout(() => {
        rolling = false;
        apply(rollBattleDie(state, randomDie()));
      }, 560);
      return;
    }
    return;
  }

  if (target.hasAttribute("data-overlay") || target.closest("button[data-close-overlay]")) {
    overlay = null;
    popover = null;
    render();
    return;
  }

  const level = target.closest<HTMLElement>("[data-level]");
  if (level) {
    buzz();
    apply(adjustLevel(state, level.dataset.level!, Number(level.dataset.delta)));
    return;
  }
  const gear = target.closest<HTMLElement>("[data-gear]");
  if (gear) {
    buzz();
    apply(adjustGear(state, gear.dataset.gear!, Number(gear.dataset.delta)));
    return;
  }
  const combat = target.closest<HTMLElement>("[data-combat]");
  if (combat) {
    buzz();
    apply(adjustCombat(state, combat.dataset.combat!, Number(combat.dataset.delta)));
    return;
  }
  const reset = target.closest<HTMLElement>("[data-reset-mod]");
  if (reset) {
    apply(resetCombat(state, reset.dataset.resetMod!));
    return;
  }
  const died = target.closest<HTMLElement>("[data-died]");
  if (died) {
    buzz(24);
    const result = applyDeath(state, died.dataset.died!);
    undo = result.undo;
    setState(result.state);
    window.clearTimeout(undoTimer);
    undoTimer = window.setTimeout(() => {
      undo = null;
      render();
    }, 6000);
    return;
  }
  if (target.closest("[data-undo]") && undo) {
    setState(undoDeath(state, undo));
    undo = null;
    window.clearTimeout(undoTimer);
    return;
  }
  if (target.closest("[data-add-player]")) {
    apply(addPlayer(state));
    return;
  }
  if (target.closest("[data-remove-player]")) {
    apply(removePlayer(state));
    return;
  }
  if (target.closest("[data-clear-mods]")) {
    apply(clearAllCombat(state));
    return;
  }
  if (target.closest("button[data-theme]")) {
    setState(setTheme(state, state.theme === "dark" ? "light" : "dark"));
    return;
  }
  const start = target.closest<HTMLElement>("[data-start-battle]");
  if (start) {
    helperPicker = false;
    apply(startBattle(state, start.dataset.startBattle));
    return;
  }
  if (target.closest("[data-open-battle]")) {
    helperPicker = false;
    apply(startBattle(state));
    return;
  }
  if (target.closest("[data-history]")) {
    overlay = "history";
    render();
    return;
  }
  if (target.closest("[data-finish]")) {
    overlay = "finish";
    render();
    return;
  }
  if (target.closest("[data-new-same]")) {
    overlay = null;
    apply(newGameSamePlayers(state));
    return;
  }
  const replay = target.closest<HTMLElement>("[data-replay]");
  if (replay) {
    overlay = null;
    apply(restoreRosterFromHistory(state, replay.dataset.replay!));
    return;
  }
  if (target.closest("[data-confirm-finish]")) {
    const winnerIds = [...document.querySelectorAll<HTMLInputElement>("[data-winner]:checked")].map(
      (input) => input.dataset.winner!,
    );
    overlay = null;
    apply(finishGame(state, winnerIds));
    return;
  }
  if (target.closest("[data-join]")) {
    const input = document.querySelector<HTMLInputElement>("#join-table");
    const id = input?.value.trim() ?? "";
    if (id) {
      void fetchRemote(id).then((remote) => {
        if (!remote) return;
        overlay = null;
        setState(remote);
      });
    }
    return;
  }
  if (popover && target.hasAttribute("data-picker-overlay")) {
    popover = null;
    render();
    return;
  }
  const pick = target.closest<HTMLElement>("[data-pick]");
  if (pick) {
    popover = { playerId: pick.dataset.pick!, field: pick.dataset.field as "races" | "classes" | "gender" };
    render();
    return;
  }
  const opt = target.closest<HTMLElement>("[data-opt]");
  if (opt && popover) {
    const player = playerById(opt.dataset.optPlayer!);
    if (!player) return;
    const field = opt.dataset.optField as "races" | "classes" | "gender";
    const value = opt.dataset.opt!;
    if (field === "gender") {
      popover = null;
      apply(setGender(state, player.id, value));
      return;
    }
    const dual = document.querySelector<HTMLInputElement>("[data-dual]")?.checked;
    const current = player[field];
    let next = [value];
    if (dual) {
      next = current.includes(value) ? current.filter((item) => item !== value) : [...current, value].slice(-2);
      if (!next.length) next = [value];
    }
    apply(setTraits(state, player.id, field, next));
    popover = { playerId: player.id, field };
    render();
    return;
  }
  if (target.closest("[data-custom-apply]") && popover) {
    const input = document.querySelector<HTMLInputElement>("[data-custom]");
    const value = input?.value.trim();
    if (!value) return;
    const player = playerById(popover.playerId);
    if (!player) return;
    if (popover.field === "gender") {
      popover = null;
      apply(setGender(state, player.id, value));
      return;
    }
    const dual = document.querySelector<HTMLInputElement>("[data-dual]")?.checked;
    const next = dual ? [...player[popover.field], value].slice(-2) : [value];
    const field = popover.field;
    popover = null;
    apply(setTraits(state, player.id, field, next));
    return;
  }
  if (target.closest("[data-close-pop]")) {
    popover = null;
    render();
    return;
  }
  const dieModBtn = target.closest<HTMLElement>("[data-die-mod]");
  if (dieModBtn) {
    apply(adjustDieMod(state, Number(dieModBtn.dataset.dieMod)));
    return;
  }
  if (target.closest("[data-die-mod-reset]")) {
    apply(resetDieMod(state));
    return;
  }
  if (target.closest("[data-roll]") && !rolling) {
    rolling = true;
    render();
    window.setTimeout(() => {
      rolling = false;
      apply(rollDie(state, randomDie()));
    }, 560);
  }
});

app.addEventListener("change", (event) => {
  const target = event.target as HTMLInputElement;
  if (target.matches("[data-rename]")) {
    setState(renamePlayer(state, target.dataset.rename!, target.value), false);
    persistSoon();
  }
});

app.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    overlay = null;
    popover = null;
    helperPicker = false;
    if (state.battle) {
      apply(closeBattle(state));
      return;
    }
    render();
  }
});

async function boot(): Promise<void> {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  if (standalone) {
    document.documentElement.classList.add("is-standalone");
    document.documentElement.classList.add("standalone");
  }
  syncChrome();
  render();
  const remote = await fetchRemote(state.tableId);
  const chosen = pickNewer(state, remote);
  if (chosen && chosen.updatedAt !== state.updatedAt) {
    state = normalizeAppState(chosen);
    saveLocal(state);
    render();
  }
  const ok = await pushRemote(state);
  syncStatus = ok ? "synced" : "offline";
  render();
}

void boot();
window.addEventListener("beforeunload", () => saveLocal(state));
