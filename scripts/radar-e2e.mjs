// Click-tests Bounty Radar the way a user will: tap each preset question and check the
// right screen renders with real numbers. Run: node scripts/radar-e2e.mjs
// Requires the production server on http://127.0.0.1:3000 (npm run build && npm run start).
import { chromium } from "/home/hatch/workspace/makefun/pwtest/node_modules/playwright-core/index.mjs";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:3000";
const OUT = "/home/hatch/workspace/burn-the-chat/bounty-radar/qa";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: "/home/hatch/.cache/ms-playwright/chromium-1148/chrome-linux/chrome",
  args: ["--no-sandbox", "--disable-gpu", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
const failedRequests = [];
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
page.on("pageerror", (e) => errors.push(String(e)));
page.on("requestfailed", (r) => failedRequests.push(`${r.url()} :: ${r.failure()?.errorText}`));

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push(`PASS ${name}`);
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push(`FAIL ${name}: ${error.message}`);
    console.log(`FAIL ${name}: ${error.message}`);
  }
}

async function clickPreset(text) {
  await page.getByRole("button", { name: text, exact: false }).first().click();
}

// Section title must sit on ONE line: poster titles are 27px, so one line is
// ~27px and a squeezed two-line header is ~53px.
async function expectOneLineTitle(text) {
  const box = await page
    .locator(".openui-dashboard-section-title", { hasText: text })
    .first()
    .boundingBox();
  if (!box) throw new Error(`section title '${text}' not found`);
  if (box.height > 44) throw new Error(`section title '${text}' wraps: height ${box.height}px`);
}

async function waitForLive() {
  await page.getByText("LIVE — make.fun public API").waitFor({ timeout: 30000 });
}

// No table may hide columns behind horizontal scroll: the wrap must not overflow.
async function expectNoTableOverflow() {
  const overflows = await page.evaluate(() =>
    [...document.querySelectorAll(".openui-dashboard-table-wrap")].map((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    })),
  );
  for (const o of overflows) {
    if (o.scrollWidth > o.clientWidth + 2) {
      throw new Error(`table overflows horizontally: ${o.scrollWidth} > ${o.clientWidth}`);
    }
  }
}

await page.goto(BASE, { waitUntil: "load" });
await page.getByRole("heading", { name: "Bounty Radar" }).first().waitFor({ timeout: 30000 });

await check("preset buttons visible (English UI)", async () => {
  for (const t of [
    "Which bounties are open?",
    "How are my entries",
    "europa-nova & quick-lark-12",
    "Who has entered a bounty?",
    "Who tops the leaderboard?",
  ]) {
    await page.getByRole("button", { name: t, exact: false }).first().waitFor({ timeout: 10000 });
  }
  const body = await page.content();
  if (/Bounty apa|Gimana|Siapa sudah/.test(body)) throw new Error("Indonesian UI text still present");
});

await check("open bounties screen renders real data", async () => {
  await clickPreset("Which bounties are open?");
  // Submitting a question must trigger the burn effect (fire flare).
  const burn = await page.evaluate(() => ({
    state: document.documentElement.dataset.burnState,
    count: Number(document.documentElement.dataset.burnCount ?? 0),
  }));
  if (burn.state !== "flare" || burn.count < 1)
    throw new Error(`submit burn did not trigger: ${JSON.stringify(burn)}`);
  await waitForLive();
  await page.getByText("Open bounties").first().waitFor({ timeout: 15000 });
  const body = await page.content();
  if (!/Total prizes/.test(body)) throw new Error("KPI 'Total prizes' not found");
  if (!/Soonest deadline/.test(body)) throw new Error("KPI 'Soonest deadline' not found");
  if (!/Deadline \(WIB\)/.test(body)) throw new Error("deadline column not found");
  await expectNoTableOverflow();
  await page.waitForTimeout(1100); // let the submit flare settle to rest
  await page.screenshot({ path: path.join(OUT, "radar-open-v8.png") });
});

await check("my entries screen renders real data", async () => {
  await clickPreset("How are my entries");
  await waitForLive();
  await page.getByText("@agentic entries").waitFor({ timeout: 15000 });
  await expectOneLineTitle("@agentic entries");
  const body = await page.content();
  if (!/CROWNLINE/.test(body)) throw new Error("CROWNLINE entry not found in table");
  if (!/Entered/.test(body)) throw new Error("KPI 'Entered' not found");
  if (!/Latest entries/.test(body)) throw new Error("'Latest entries' card not found");
  await expectNoTableOverflow();
  await page.waitForTimeout(1100); // let the submit flare settle to rest
  await page.screenshot({ path: path.join(OUT, "radar-mine-v8.png") });
});

await check("tracked competitors screen renders both rivals side by side", async () => {
  await clickPreset("europa-nova & quick-lark-12");
  await waitForLive();
  await page.getByText("Tracked rivals").waitFor({ timeout: 15000 });
  const body = await page.content();
  if (!/@europa-nova/.test(body)) throw new Error("europa-nova panel not found");
  if (!/@quick-lark-12/.test(body)) throw new Error("quick-lark-12 panel not found");
  if (!/Best results/.test(body)) throw new Error("'Best results' group not found");
  if (!/Latest entries/.test(body)) throw new Error("'Latest entries' group not found");
  // europa-nova's best-8 are all #1 finishes; APART (word game) and Jadewater
  // (gardening) are the game wins that must stay visible.
  if (!/Jadewater/.test(body)) throw new Error("Jadewater (gardening #1) not found");
  if (!/APART/.test(body)) throw new Error("APART (word game #1) not found");
  if (!/PIPING HOT/.test(body)) throw new Error("PIPING HOT (quick-lark pinball #3) not found");
  // Both rival panels must start inside the viewport (no below-the-fold rival).
  const quickBox = await page
    .locator(".openui-dashboard-card-title", { hasText: "@quick-lark-12" })
    .first()
    .boundingBox();
  if (!quickBox) throw new Error("quick-lark-12 card title not found");
  if (quickBox.y > 800) throw new Error(`quick-lark-12 panel below fold: y=${quickBox.y}`);
  await expectNoTableOverflow();
  await page.waitForTimeout(1100); // let the submit flare settle to rest
  await page.screenshot({ path: path.join(OUT, "radar-tracked-v8.png") });
});

await check("entry check lists all submitters under the bounty title", async () => {
  await clickPreset("Who has entered a bounty?");
  await waitForLive();
  await page.getByText("Makers").first().waitFor({ timeout: 30000 });
  const body = await page.content();
  const heading = await page.locator(".openui-dashboard-section-title").first().innerText();
  if (/u-[a-z0-9-]+-[0-9a-f]{8}/.test(heading))
    throw new Error(`heading still shows a raw slug: ${heading}`);
  if (!/Who has entered/.test(body)) throw new Error("entry-check question not shown");
  if (!/Every maker who has entered/.test(body)) throw new Error("all-makers card not shown");
  if (!/@agentic \(you\)/.test(body)) throw new Error("@agentic marked status not shown");
  if (!/@europa-nova \(tracked\)/.test(body)) throw new Error("europa-nova marked status not shown");
  if (!/@quick-lark-12 \(tracked\)/.test(body)) throw new Error("quick-lark-12 marked status not shown");
  const makerRows = await page.locator("table tbody tr").count();
  if (makerRows < 3) throw new Error(`expected many maker rows, got ${makerRows}`);
  await expectNoTableOverflow();
  await page.waitForTimeout(1100); // let the submit flare settle to rest
  await page.screenshot({ path: path.join(OUT, "radar-entry-v8.png") });
});

await check("leaderboard screen renders (blind state for open bounty)", async () => {
  await clickPreset("Who tops the leaderboard?");
  await waitForLive();
  const body = await page.content();
  if (!/Hidden until final|Judge %/.test(body)) {
    throw new Error("neither blind notice nor leaderboard table found");
  }
  await page.waitForTimeout(1100); // let the submit flare settle to rest
  await page.screenshot({ path: path.join(OUT, "radar-board-v8.png") });
});

async function askTyped(text) {
  const input = page.locator("#radar-question");
  await input.click();
  await input.fill("");
  if (text) await input.pressSequentially(text, { delay: 20 });
  await page.getByRole("button", { name: "Ask", exact: true }).click();
}

await check("empty submit is never silent (hint + flare)", async () => {
  await askTyped("");
  await page.getByText("Type a question or search first").waitFor({ timeout: 10000 });
  const burn = await page.evaluate(() => ({
    state: document.documentElement.dataset.burnState,
    count: Number(document.documentElement.dataset.burnCount ?? 0),
  }));
  if (burn.state !== "flare" || burn.count < 1)
    throw new Error(`empty-submit burn did not trigger: ${JSON.stringify(burn)}`);
});

await check("typing in the ask box feeds the fire", async () => {
  await page.waitForTimeout(1600); // let the empty-submit flare settle first
  const input = page.locator("#radar-question");
  await input.click();
  await input.fill("");
  await input.pressSequentially("soccer", { delay: 30 });
  const burn = await page.evaluate(() => ({
    state: document.documentElement.dataset.burnState,
    typing: Number(document.documentElement.dataset.burnTypingCount ?? 0),
  }));
  if (burn.state !== "typing" || burn.typing < 1)
    throw new Error(`ask-box typing burn did not trigger: ${JSON.stringify(burn)}`);
});

await check("bounty search finds matches and opens entry check", async () => {
  await askTyped("one-line");
  await waitForLive();
  await page.getByText(/Bounties matching .one-line./).waitFor({ timeout: 30000 });
  await page.getByText(/Search results for .one-line./).waitFor({ timeout: 10000 });
  const results = page.locator(".radar-result-btn");
  if ((await results.count()) < 1) throw new Error("no clickable bounty results");
  await results.first().click();
  await waitForLive();
  await page.getByText("Every maker who has entered").waitFor({ timeout: 30000 });
});

await check("handle search shows the maker card (nomind)", async () => {
  await askTyped("nomind");
  await waitForLive();
  await page.getByText(/Makers matching .nomind./).waitFor({ timeout: 30000 });
  await page.getByText("@nomind").first().waitFor({ timeout: 10000 });
  const body = await page.content();
  if (!/entered, \d+ placed, \d+ wins/.test(body)) throw new Error("maker record line missing");
  if (!/Latest entries/.test(body)) throw new Error("maker latest entries missing");
  if (!/Open @nomind on make\.fun/.test(body)) throw new Error("profile link missing");
  await page.waitForTimeout(1100); // let the submit flare settle to rest
  await page.screenshot({ path: path.join(OUT, "radar-search-v8.png") });
});

await check("gibberish search is an honest no-match", async () => {
  await askTyped("zzqqx-nonexistent");
  await waitForLive();
  await page.getByText("Not on the wall").waitFor({ timeout: 30000 });
  await page.getByText(/No bounty or maker matches .zzqqx-nonexistent./).waitFor({ timeout: 10000 });
});

await check("Indonesian question routes to its screen", async () => {
  await askTyped("siapa yang sudah masuk?");
  await waitForLive();
  await page.getByText("Every maker who has entered").waitFor({ timeout: 30000 });
  await page.getByText("Showing: Who has entered a bounty?").waitFor({ timeout: 10000 });
});

await check("chat tab renders without crashing (no key)", async () => {
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByText("Bounty Radar — Chat").waitFor({ timeout: 15000 });
  // Typing a question must trigger the burning effect (embers + smolder),
  // with or without THESYS_API_KEY. Not submitted: no key, by design.
  const input = page.getByLabel("Message input");
  await input.click();
  await input.pressSequentially("Which bounties close soonest?", { delay: 35 });
  const burn = await page.evaluate(() => ({
    state: document.documentElement.dataset.burnState,
    typing: Number(document.documentElement.dataset.burnTypingCount ?? 0),
  }));
  if (burn.state !== "typing" || burn.typing < 1)
    throw new Error(`typing burn did not trigger: ${JSON.stringify(burn)}`);
  await page.screenshot({ path: path.join(OUT, "radar-chat.png") });
});

console.log("\nconsole errors:", errors.length);
for (const e of errors.slice(0, 10)) console.log("  ERR:", e.slice(0, 300));
console.log("failed requests:", failedRequests.length);
for (const e of failedRequests.slice(0, 10)) console.log("  REQ:", e.slice(0, 300));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(failed === 0 ? "ALL CHECKS PASSED" : `${failed} CHECK(S) FAILED`);
await browser.close();
process.exit(failed === 0 ? 0 : 1);
