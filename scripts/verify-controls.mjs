import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const base = process.env.APP_URL ?? "http://127.0.0.1:4173";
const outDir = process.env.ARTIFACT_DIR ?? "/opt/cursor/artifacts";
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1133, height: 744 }, hasTouch: true });
const errors = [];
page.on("pageerror", (err) => errors.push(String(err)));
page.on("console", (msg) => {
  if (msg.type() === "error" && !/502|Failed to load resource/.test(msg.text())) errors.push(msg.text());
});

await page.goto(base, { waitUntil: "load" });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "load" });
await page.waitForSelector(".card");

const card = page.locator(".card").first();
await card.locator("[data-level][data-delta='1']").click();
await card.locator("[data-level][data-delta='1']").click();
await card.locator("[data-gear][data-delta='1']").click();
await card.locator("[data-gear][data-delta='1']").click();
await card.locator("[data-gear][data-delta='1']").click();
await card.locator("[data-combat][data-delta='1']").click();
await card.locator("[data-combat][data-delta='1']").click();
await page.screenshot({ path: `${outDir}/strength_mod_pill_aligned.png` });

const afterBoost = await card.evaluate((el) => ({
  level: el.querySelector(".stat.level .value")?.textContent,
  gear: el.querySelector(".stat.gear .value")?.textContent,
  strength: el.querySelector(".stat.str .value")?.textContent,
  mod: el.querySelector(".mod-badge")?.textContent,
  reset: el.querySelector(".reset-mod")?.textContent,
  modRow: Boolean(el.querySelector(".mod-row")),
}));

await card.locator("[data-pick][data-field='races']").click();
await page.locator("[data-opt='Elf']").click();
await page.locator("[data-close-pop]").click();
await card.locator("[data-pick][data-field='classes']").click();
await page.locator("[data-opt='Wizard']").click();
await page.locator("[data-close-pop]").click();
await card.locator("[data-pick][data-field='gender']").click();
await page.locator("[data-opt='Female']").click();

await card.locator("[data-died]").click();
const afterDeath = await card.evaluate((el) => ({
  level: el.querySelector(".stat.level .value")?.textContent,
  gear: el.querySelector(".stat.gear .value")?.textContent,
  strength: el.querySelector(".stat.str .value")?.textContent,
  deaths: el.querySelector(".deaths")?.textContent,
}));
await page.locator("[data-undo]").click();
const afterUndo = await card.evaluate((el) => ({
  gear: el.querySelector(".stat.gear .value")?.textContent,
  strength: el.querySelector(".stat.str .value")?.textContent,
  deaths: el.querySelector(".deaths")?.textContent,
}));

await page.locator("[data-die-mod='1']").click();
await page.locator("[data-die-mod='1']").click();
const needLabel = await page.locator(".die-meta span").textContent();
await page.locator("[data-roll]").click();
await page.waitForTimeout(700);
const die = await page.locator(".die-meta strong").textContent();
await page.locator("[data-die-mod-reset]").click();

const helper = page.locator(".card").nth(1);
await helper.locator("[data-pick][data-field='races']").click();
await page.locator("[data-opt='Elf']").click();
await page.locator("[data-close-pop]").click();
await card.locator("[data-pick][data-field='classes']").click();
await page.locator("[data-opt='Warrior']").click();
await page.locator("[data-close-pop]").click();

await card.locator("[data-start-battle]").click();
await page.waitForSelector("[data-battle]");
await page.locator("[data-add-helper]").click();
await page.locator("[data-helper]").first().click();
await page.locator("[data-munch-bonus='2']").click();
await page.locator("[data-primary-monster='5']").click();
await page.locator("[data-monster-mod='1']").click();
await page.locator("[data-add-monster]").click();
const battleReadout = await page.locator("[data-readout]").innerText();
await page.screenshot({ path: `${outDir}/battle_mode_ipad_landscape_dice_mod.png` });
await page.locator("[data-battle-roll]").last().click();
await page.waitForTimeout(700);
const runaway = await page.locator(".runaway-result").innerText();
await page.locator("[data-win-battle]").click();
await page.waitForSelector("[data-battle]", { state: "detached" });
const afterWin = await card.evaluate((el) => ({
  level: el.querySelector(".stat.level .value")?.textContent,
  gear: el.querySelector(".stat.gear .value")?.textContent,
  strength: el.querySelector(".stat.str .value")?.textContent,
}));
const helperAfterWin = await helper.evaluate((el) => el.querySelector(".stat.level .value")?.textContent);

await page.locator("[data-open-battle]").click();
await page.locator("[data-close-battle]").first().click();
const afterClose = await card.evaluate((el) => el.querySelector(".stat.level .value")?.textContent);

await page.locator("[data-open-battle]").click();
await page.locator("[data-battle-died]").click();
const afterBattleDeath = await card.evaluate((el) => ({
  gear: el.querySelector(".stat.gear .value")?.textContent,
  deaths: el.querySelector(".deaths")?.textContent,
}));
if (await page.locator("[data-undo]").count()) {
  await page.locator("[data-undo]").click();
}

for (let i = 0; i < 5; i += 1) {
  await card.locator("[data-level][data-delta='1']").click();
}
await page.screenshot({ path: `${outDir}/controls_level_10_celebration_polish.png` });

await page.locator("[data-finish]").click();
await page.locator("[data-confirm-finish]").click();
await page.locator("[data-history]").click();
const historyText = await page.locator(".sheet").innerText();
await page.screenshot({ path: `${outDir}/history_after_saved_game.png` });

const traits = await page.evaluate(() => {
  const raw = localStorage.getItem("munchkin-counter:v1");
  return raw ? JSON.parse(raw) : null;
});

await browser.close();

const report = {
  afterBoost,
  afterDeath,
  afterUndo,
  needLabel,
  die,
  battleReadout,
  runaway,
  afterWin,
  helperAfterWin,
  afterClose,
  afterBattleDeath,
  historyHasWinner: /won/i.test(historyText),
  savedHistory: traits?.history?.length ?? 0,
  errors,
};
console.log(JSON.stringify(report, null, 2));

const failed =
  afterBoost.level !== "3" ||
  afterBoost.gear !== "3" ||
  afterBoost.strength !== "8" ||
  afterBoost.mod !== "+2" ||
  afterBoost.reset !== "Reset" ||
  afterBoost.modRow ||
  afterDeath.level !== "3" ||
  afterDeath.gear !== "0" ||
  afterUndo.gear !== "3" ||
  !/Need 3\+/.test(needLabel ?? "") ||
  !/Rolled [1-6]/.test(die ?? "") ||
  !/Munchkins \d+ vs\. Monsters \d+/.test(battleReadout) ||
  !/Rolled [1-6]/.test(runaway) ||
  afterWin.level !== "5" ||
  helperAfterWin !== "2" ||
  afterClose !== "5" ||
  afterBattleDeath.gear !== "0" ||
  !report.historyHasWinner ||
  report.savedHistory < 1 ||
  errors.length > 0;

if (failed) process.exit(1);
