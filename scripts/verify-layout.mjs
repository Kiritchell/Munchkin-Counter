import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const base = process.env.APP_URL ?? "http://127.0.0.1:4173";
const outDir = process.env.ARTIFACT_DIR ?? "/opt/cursor/artifacts";
mkdirSync(outDir, { recursive: true });

const viewports = [
  { name: "ipad_mini_landscape_1133x744", width: 1133, height: 744 },
  { name: "ipad_mini_landscape_1024x768", width: 1024, height: 768 },
  { name: "ipad_mini_portrait_744x1133", width: 744, height: 1133 },
  { name: "ipad_mini_portrait_768x1024", width: 768, height: 1024 },
];

const browser = await chromium.launch({ headless: true });
const results = [];

function pageMetrics() {
  const cards = [...document.querySelectorAll(".card")];
  const arrows = [...document.querySelectorAll(".arrow")];
  const overflowing = cards.filter((card) => {
    const r = card.getBoundingClientRect();
    return r.bottom > window.innerHeight + 1 || r.top < -1 || r.right > window.innerWidth + 1;
  }).length;
  const minArrow = arrows.length ? Math.min(...arrows.map((el) => el.getBoundingClientRect().height)) : 0;
  const touchAction = arrows[0] ? getComputedStyle(arrows[0]).touchAction : "";
  const battle = document.querySelector("[data-battle]");
  const battleBox = battle?.getBoundingClientRect();
  const battleOverflow = battle
    ? [...battle.querySelectorAll("button, .readout, .side")].some((el) => {
        const r = el.getBoundingClientRect();
        return r.bottom > window.innerHeight + 2 || r.top < -2 || r.right > window.innerWidth + 2 || r.left < -2;
      })
    : false;
  return {
    cards: cards.length,
    overflowing,
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
    bodyScroll: document.body.scrollHeight,
    innerHeight: window.innerHeight,
    minArrow,
    touchAction,
    pageOverflow: document.documentElement.scrollHeight > window.innerHeight + 1,
    battleOpen: Boolean(battle),
    battleFits: battleBox
      ? battleBox.bottom <= window.innerHeight + 1 && battleBox.right <= window.innerWidth + 1
      : false,
    battleOverflow,
    battleScroll: battle ? battle.scrollHeight > battle.clientHeight + 1 : false,
  };
}

for (const vp of viewports) {
  const page = await browser.newPage({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await page.goto(base, { waitUntil: "load" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector(".card");

  for (let i = 0; i < 2; i += 1) {
    await page.click("[data-add-player]");
  }
  await page.waitForSelector('.board[data-count="6"]');

  const table = await page.evaluate(pageMetrics);
  const tableShot = `${outDir}/${vp.name}_six_players_polish.png`;
  await page.screenshot({ path: tableShot, fullPage: false });

  await page.evaluate(() => {
    document.documentElement.classList.add("is-standalone");
    document.documentElement.style.setProperty("--safe-bottom", "20px");
    document.documentElement.style.setProperty("--safe-left", "0px");
    document.documentElement.style.setProperty("--safe-right", "0px");
  });
  const safe = await page.evaluate(() => {
    const title = document.querySelector(".brand strong");
    const topbar = document.querySelector(".topbar");
    const buttons = [...document.querySelectorAll(".topbar button")];
    const titleBox = title?.getBoundingClientRect();
    const barBox = topbar?.getBoundingClientRect();
    const minButtonTop = buttons.length
      ? Math.min(...buttons.map((el) => el.getBoundingClientRect().top))
      : 0;
    return {
      titleTop: titleBox?.top ?? 0,
      barTop: barBox?.top ?? 0,
      minButtonTop,
      pageOverflow: document.documentElement.scrollHeight > window.innerHeight + 1,
      cardsOverflow: [...document.querySelectorAll(".card")].some((card) => {
        const r = card.getBoundingClientRect();
        return r.bottom > window.innerHeight + 1 || r.top < -1;
      }),
    };
  });
  await page.screenshot({ path: `${outDir}/${vp.name}_safe_area.png`, fullPage: false });
  await page.evaluate(() => {
    document.documentElement.classList.remove("is-standalone");
    document.documentElement.style.removeProperty("--safe-bottom");
  });

  await page.click("[data-open-battle]");
  await page.waitForSelector("[data-battle]");
  await page.click("[data-add-helper]");
  await page.click("[data-helper]");
  await page.click("[data-add-monster]");
  const battle = await page.evaluate(pageMetrics);
  const battleShot = `${outDir}/${vp.name}_battle_mode_polish.png`;
  await page.screenshot({ path: battleShot, fullPage: false });

  results.push({ viewport: vp, tableShot, battleShot, table, battle, safe });
  await page.close();
}

await browser.close();
console.log(JSON.stringify(results, null, 2));
const failed = results.filter((r) => {
  const tableFail =
    r.table.cards !== 6 ||
    r.table.overflowing ||
    r.table.pageOverflow ||
    r.table.minArrow < 44 ||
    r.table.touchAction !== "manipulation" ||
    r.safe.titleTop < 44 ||
    r.safe.barTop < 44 ||
    r.safe.minButtonTop < 44 ||
    r.safe.pageOverflow ||
    r.safe.cardsOverflow;
  const battleFail =
    !r.battle.battleOpen ||
    !r.battle.battleFits ||
    r.battle.battleOverflow ||
    r.battle.battleScroll ||
    r.battle.pageOverflow ||
    r.battle.minArrow < 40 ||
    r.battle.touchAction !== "manipulation";
  return tableFail || battleFail;
});
if (failed.length) {
  console.error("LAYOUT CHECK FAILED", failed);
  process.exit(1);
}
