// Reduced-motion check: with prefers-reduced-motion, the fire must be a
// static frame — the bottom strip (flames + charring) is pixel-identical
// across time, even after submitting a question (the burn trigger is
// recorded in the dataset but produces no animation).
// Run: node scripts/reduced-motion-check.mjs (server on http://127.0.0.1:3000)
import { chromium } from "/home/hatch/workspace/makefun/pwtest/node_modules/playwright-core/index.mjs";
const browser = await chromium.launch({
  executablePath: "/home/hatch/.cache/ms-playwright/chromium-1148/chrome-linux/chrome",
  args: ["--no-sandbox"],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto("http://127.0.0.1:3000/", { waitUntil: "networkidle", timeout: 60000 });
await page.getByRole("button", { name: "Which bounties are open?", exact: false }).first().click();
await page.getByText("LIVE — make.fun public API").waitFor({ timeout: 30000 });
await page.waitForTimeout(1500);
const clip = { x: 0, y: 560, width: 1280, height: 240 };
const shot1 = await page.screenshot({ clip });
await page.waitForTimeout(1200);
const shot2 = await page.screenshot({ clip });
const identical = shot1.equals(shot2);
const info = await page.evaluate(() => {
  const c = document.querySelector("canvas");
  return {
    canvas: c ? { w: c.width, h: c.height } : null,
    burnCount: Number(document.documentElement.dataset.burnCount ?? 0),
  };
});
console.log(
  JSON.stringify({ reducedMotionFramesIdentical: identical, ...info, pageErrors: errors }),
);
await browser.close();
process.exit(identical && info.burnCount >= 1 && errors.length === 0 ? 0 : 1);
