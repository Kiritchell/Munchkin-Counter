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

const fields = ["classes", "races", "gender"];
const browser = await chromium.launch({ headless: true });
const results = [];

function fitsViewport() {
  const sheet = document.querySelector("[data-popover]");
  if (!sheet) return { open: false };
  const r = sheet.getBoundingClientRect();
  const pad = 1;
  return {
    open: true,
    top: r.top,
    left: r.left,
    right: r.right,
    bottom: r.bottom,
    width: r.width,
    height: r.height,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    clipped:
      r.top < -pad ||
      r.left < -pad ||
      r.right > window.innerWidth + pad ||
      r.bottom > window.innerHeight + pad,
    pageOverflow: document.documentElement.scrollHeight > window.innerHeight + 1,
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
  for (let i = 0; i < 2; i += 1) await page.click("[data-add-player]");
  await page.waitForSelector('.board[data-count="6"]');

  const cards = page.locator(".card");
  const cardCount = await cards.count();
  const targets = [0, 2, 3, cardCount - 1];

  for (const cardIndex of targets) {
    for (const field of fields) {
      await cards.nth(cardIndex).locator(`[data-pick][data-field="${field}"]`).click();
      await page.waitForSelector("[data-popover]");
      const metrics = await page.evaluate(fitsViewport);
      const label = `${vp.name}_card${cardIndex + 1}_${field}`;
      if (metrics.clipped || !metrics.open || metrics.pageOverflow) {
        await page.screenshot({ path: `${outDir}/FAIL_${label}.png` });
      }
      if (
        (cardIndex === cardCount - 1 || cardIndex === 3) &&
        field === "classes" &&
        (vp.name.includes("1133x744") || vp.name.includes("744x1133"))
      ) {
        await page.screenshot({ path: `${outDir}/${label}_picker_centered.png` });
      }
      results.push({ viewport: vp.name, card: cardIndex + 1, field, ...metrics });
      await page.locator("[data-close-pop]").click();
      await page.waitForSelector("[data-popover]", { state: "detached" });
    }
  }
  await page.close();
}

await browser.close();
console.log(JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.open || r.clipped || r.pageOverflow);
if (failed.length) {
  console.error("PICKER CHECK FAILED", failed);
  process.exit(1);
}
