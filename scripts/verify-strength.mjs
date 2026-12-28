import { chromium } from "playwright";

const base = process.env.MUNCHKIN_URL ?? "http://127.0.0.1:4173";
const outDir = "/opt/cursor/artifacts";

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1133, height: 744 }, hasTouch: true });
await page.goto(base, { waitUntil: "load" });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "load" });

const card = page.locator(".card").first();

async function stats() {
  return card.evaluate((el) => ({
    level: el.querySelector(".stat.level .value")?.textContent?.trim(),
    gear: el.querySelector(".stat.gear .value")?.textContent?.trim(),
    strength: el.querySelector(".stat.str .value")?.textContent?.trim(),
  }));
}

function assertStats(label, actual, expected) {
  const same =
    actual.level === expected.level && actual.gear === expected.gear && actual.strength === expected.strength;
  if (!same) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
  console.log(label, actual);
}

assertStats("start", await stats(), { level: "1", gear: "0", strength: "1" });

await card.locator("[data-level][data-delta='1']").click();
await card.locator("[data-level][data-delta='1']").click();
assertStats("level 3", await stats(), { level: "3", gear: "0", strength: "3" });

for (let i = 0; i < 5; i += 1) {
  await card.locator("[data-gear][data-delta='1']").click();
}
assertStats("level 3 gear 5", await stats(), { level: "3", gear: "5", strength: "8" });
await page.screenshot({ path: `${outDir}/strength_level3_gear5_live.png` });

await card.locator("[data-level][data-delta='-1']").click();
assertStats("level down", await stats(), { level: "2", gear: "5", strength: "7" });
await card.locator("[data-level][data-delta='1']").click();
await card.locator("[data-gear][data-delta='-1']").click();
assertStats("gear down", await stats(), { level: "3", gear: "4", strength: "7" });
await card.locator("[data-gear][data-delta='1']").click();

await card.locator("[data-combat][data-delta='1']").click();
await card.locator("[data-combat][data-delta='1']").click();
assertStats("temp mod +2", await stats(), { level: "3", gear: "5", strength: "10" });
const modUi = await card.evaluate((el) => ({
  badge: el.querySelector(".mod-badge")?.textContent?.trim(),
  reset: el.querySelector(".reset-mod")?.textContent?.trim(),
  resetAboveDown: (() => {
    const reset = el.querySelector(".reset-mod")?.getBoundingClientRect();
    const down = el.querySelector(".stat.str [data-delta='-1']")?.getBoundingClientRect();
    return Boolean(reset && down && reset.bottom <= down.top + 1);
  })(),
}));
if (modUi.badge !== "+2" || modUi.reset !== "Reset" || !modUi.resetAboveDown) {
  throw new Error(`modifier UI mismatch: ${JSON.stringify(modUi)}`);
}
await page.screenshot({ path: `${outDir}/strength_reset_above_arrow.png` });
await card.locator("[data-reset-mod]").click();
assertStats("reset to level + gear", await stats(), { level: "3", gear: "5", strength: "8" });
await card.locator("[data-combat][data-delta='1']").click();
await card.locator("[data-combat][data-delta='1']").click();

await card.locator("[data-start-battle]").click();
const battleStrength = await page.locator(".combatant .muted").first().innerText();
if (!battleStrength.includes("Lv 3") || !battleStrength.includes("Gear 5") || !battleStrength.includes("Str 10")) {
  throw new Error(`battle strength mismatch: ${battleStrength}`);
}
console.log("battle", battleStrength);
await page.screenshot({ path: `${outDir}/strength_battle_level3_gear5.png` });
await page.locator("[data-close-battle]").first().click();

await page.reload({ waitUntil: "load" });
assertStats("reload", await stats(), { level: "3", gear: "5", strength: "10" });

await page.locator("[data-finish]").click();
await page.locator("[data-confirm-finish]").click();
await page.locator("[data-history]").click();
const historyText = await page.locator(".history-game").first().innerText();
if (!historyText.includes("Lv3") || !historyText.includes("G5") || !historyText.includes("S10")) {
  throw new Error(`history strength mismatch: ${historyText}`);
}
console.log("history", historyText);
await page.screenshot({ path: `${outDir}/strength_history_level3_gear5.png` });

await browser.close();
console.log("strength checks passed");
