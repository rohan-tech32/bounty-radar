// Validates every Radar screen program with the real OpenUI parser and live make.fun data.
// Run: node scripts/validate-screens.mts  (Node 24 runs .mts with type stripping)
// Exits non-zero if any program has parse errors, unresolved names, or orphans.
import { createParser } from "@openuidev/react-lang";
import spec from "../src/generated/spec.json" with { type: "json" };
import {
  boardProgram,
  entryCheckProgram,
  myEntriesProgram,
  openBountiesProgram,
  trackedProgram,
} from "../src/lib/screens.ts";
import {
  fetchBounty,
  fetchLeaderboard,
  fetchOpenBounties,
  fetchProfile,
  fetchSubmitters,
  searchRadar,
} from "../src/lib/data/makefun.ts";
import { routeSubmit } from "../src/lib/search.ts";

const signal = AbortSignal.timeout(30_000);
const parser = createParser(spec.schema, spec.root);

const checks: [string, () => Promise<string>][] = [
  [
    "open bounties",
    async () => openBountiesProgram(await fetchOpenBounties(20, signal)),
  ],
  [
    "my entries (@agentic)",
    async () => myEntriesProgram(await fetchProfile("agentic", signal), new Date().toISOString()),
  ],
  [
    "tracked competitors",
    async () => {
      const [a, b] = await Promise.all([
        fetchProfile("europa-nova", signal),
        fetchProfile("quick-lark-12", signal),
      ]);
      return trackedProgram([a, b], new Date().toISOString());
    },
  ],
  [
    "entry check, all submitters (pinball)",
    async () => {
      const [bounty, submitters] = await Promise.all([
        fetchBounty("best-pinball-game-20261208-1600", signal),
        fetchSubmitters("best-pinball-game-20261208-1600", signal),
      ]);
      if (!submitters.complete) throw new Error("pinball pagination should be complete");
      if (submitters.total_makers < 100)
        throw new Error(`expected 100+ makers, got ${submitters.total_makers}`);
      const marked = Object.fromEntries(submitters.marked.map((m) => [m.handle, m.found]));
      if (!marked["europa-nova"] || !marked["quick-lark-12"])
        throw new Error("tracked rivals must be found in pinball submitters");
      return entryCheckProgram(bounty.title, submitters);
    },
  ],
  [
    "leaderboard (pinball, final)",
    async () => {
      const [bounty, board] = await Promise.all([
        fetchBounty("best-pinball-game-20261208-1600", signal),
        fetchLeaderboard("best-pinball-game-20261208-1600", 10, signal),
      ]);
      return boardProgram(bounty, board);
    },
  ],
  [
    "leaderboard (deckbuilder, blind)",
    async () => {
      const [bounty, board] = await Promise.all([
        fetchBounty("best-roguelike-deckbuilder-game-20261211-1600", signal),
        fetchLeaderboard("best-roguelike-deckbuilder-game-20261211-1600", 10, signal),
      ]);
      return boardProgram(bounty, board);
    },
  ],
];

let failed = false;
// Search screen (React-rendered, no OpenUI program): validate the live data
// layer and the typed-question routing the test file established.
const searchChecks: [string, () => Promise<void>][] = [
  [
    "search routing (EN + ID + handle + empty)",
    async () => {
      const cases: [string, string][] = [
        ["", "empty"],
        ["siapa yang sudah masuk?", "entry"],
        ["bounty buka apa saja", "open"],
        ["entry saya gimana", "mine"],
        ["lawan kita siapa", "tracked"],
        ["peringkat teratas", "board"],
        ["europa-nova", "search"],
        ["soccer", "search"],
        ["nomind", "search"],
      ];
      for (const [q, want] of cases) {
        const got = routeSubmit(q).kind;
        if (got !== want) throw new Error(`routeSubmit(${JSON.stringify(q)}) = ${got}, want ${want}`);
      }
    },
  ],
  [
    "search bounty matches (full open list)",
    async () => {
      const data = await searchRadar("one-line", signal);
      if (data.open_count < 50) throw new Error(`open_count ${data.open_count} too small`);
      if (data.bounties.length === 0) throw new Error("no bounty matches for one-line");
      for (const b of data.bounties) {
        const hay = `${b.title} ${b.slug.replace(/-/g, " ")} ${b.category}`.toLowerCase();
        if (!hay.includes("one-line") && !hay.includes("one") && !hay.includes("line"))
          throw new Error(`unrelated match: ${b.title}`);
      }
    },
  ],
  [
    "search maker card (nomind) + honest no-match",
    async () => {
      const data = await searchRadar("nomind", signal);
      const maker = data.makers.find((m) => m.handle === "nomind");
      if (!maker) throw new Error("nomind maker card missing");
      if (maker.record.competitions_entered < 1) throw new Error("nomind record empty");
      const none = await searchRadar("zzqqx-nonexistent", signal);
      if (none.bounties.length !== 0 || none.makers.length !== 0)
        throw new Error("gibberish search returned matches");
      if (!none.maker_note) throw new Error("gibberish search has no maker note");
    },
  ],
];
for (const [name, run] of searchChecks) {
  try {
    await run();
    console.log(`PASS ${name}`);
  } catch (error) {
    failed = true;
    console.log(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
for (const [name, build] of checks) {
  try {
    const program = await build();
    const result = parser.parse(program);
    const errors = result.meta.errors ?? [];
    const unresolved = result.meta.unresolved ?? [];
    const orphaned = result.meta.orphaned ?? [];
    const ok =
      result.root !== null &&
      !result.meta.incomplete &&
      errors.length === 0 &&
      unresolved.length === 0 &&
      orphaned.length === 0;
    console.log(`${ok ? "PASS" : "FAIL"} ${name} (${program.split("\n").length} lines)`);
    if (!ok) {
      failed = true;
      console.log("  root:", result.root, "incomplete:", result.meta.incomplete);
      for (const e of errors) console.log("  error:", e.code, e.message);
      for (const u of unresolved) console.log("  unresolved:", u);
      for (const o of orphaned) console.log("  orphaned:", o);
      console.log("--- program ---\n" + program + "\n--- end ---");
    }
  } catch (error) {
    failed = true;
    console.log(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
process.exit(failed ? 1 : 0);
