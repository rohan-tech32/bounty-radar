import type {
  BountyDetail,
  LeaderboardData,
  OpenBounty,
  ProfileData,
  SubmittersData,
} from "./data/makefun";
import { fmtWib } from "./data/makefun";

// Pure functions: live make.fun JSON in, an OpenUI Lang program out. The program is rendered
// by <Renderer> with the dashboard library (root Dashboard). Nothing here calls a model and
// nothing invents data: every number comes from the payload. All UI text is English; times
// stay labeled WIB because that is the timezone the deadlines are tracked in.
//
// Syntax follows spec/language.md: one statement per line, `name = Component(...)`, lists in
// [...], strings in double quotes. Component signatures come from src/generated/spec.json.

/** Escape a value for a double-quoted OpenUI Lang string. */
function esc(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ").replace(/\r/g, "")}"`;
}

function strList(values: string[]): string {
  return `[${values.map(esc).join(", ")}]`;
}

function numList(values: (number | null)[]): string {
  return `[${values.map((v) => (v === null ? "null" : String(v))).join(", ")}]`;
}

function shortTitle(title: string, max = 64): string {
  return title.length > max ? `${title.slice(0, max - 1)}…` : title;
}

/** Prize KPI: a hidden prize (API returns null) must render as "—", never "$0". */
function prizeKpi(label: string, value: number | null): string {
  return value === null
    ? `Kpi(${esc(label)}, "—")`
    : `Kpi(${esc(label)}, ${value}, "currency-precise")`;
}

/** Caveat shown on profile screens: the profile API exposes dev/blind-round placements,
 * which are NOT the published final ranks for bounties whose final is not out yet. */
const RANK_CAVEAT =
  "Ranks come from the public profile API. For bounties whose final has not published, they are dev/blind-round ranks, not final ranks.";

export type OpenPayload = {
  fetched_at: string;
  /** Every still-enterable bounty; bounties below is only the soonest slice. */
  count: number;
  count_is_floor?: boolean;
  total_reward_usd: number;
  bounties: OpenBounty[];
};

/** Screen 1: open bounties + deadlines, soonest first. */
export function openBountiesProgram(data: OpenPayload): string {
  const rows = data.bounties;
  const soonest = rows[0];
  const lines: string[] = [
    `root = Dashboard([s1])`,
    `s1 = Section("Open bounties", [kpis, r1], ${esc(
      `Live from the make.fun public API. Fetched ${fmtWib(data.fetched_at)}. Showing the ${rows.length} soonest deadlines of ${data.count}${data.count_is_floor ? "+" : ""} bounties still open for entries.`,
    )})`,
    `kpis = Kpis([k1, k2, k3])`,
    `k1 = Kpi("Open bounties", ${data.count_is_floor ? esc(`${data.count}+`) : data.count})`,
    `k2 = Kpi("Total prizes", ${data.total_reward_usd}, "currency-precise")`,
    `k3 = Kpi("Soonest deadline", ${esc(soonest ? soonest.deadline_wib : "—")})`,
    `r1 = Row([c1], 480)`,
    `c1 = Card(${esc(`Soonest deadlines (${rows.length} of ${data.count}${data.count_is_floor ? "+" : ""} open)`)}, [t1])`,
    `t1 = Table([colTitle, colCat, colReward, colDeadline, colSubs], 20)`,
    `colTitle = Column("Bounty", ${strList(rows.map((b) => shortTitle(b.title)))}, "primary")`,
    `colCat = Column("Category", ${strList(rows.map((b) => b.category || "—"))}, "chip")`,
    `colReward = Column("Prize", ${numList(rows.map((b) => b.reward_usd))}, "number", "currency-precise")`,
    `colDeadline = Column("Deadline (WIB)", ${strList(rows.map((b) => b.deadline_wib))}, "text")`,
    `colSubs = Column("Entries", ${numList(rows.map((b) => b.submissions))}, "number")`,
  ];
  return lines.join("\n");
}

function solutionsTable(
  prefix: string,
  rows: ProfileData["solutions"],
  titleMax = 48,
  entryMax = 56,
): string[] {
  return [
    `${prefix}t = Table([${prefix}colComp, ${prefix}colTitle, ${prefix}colPlace, ${prefix}colPrize], ${rows.length})`,
    `${prefix}colComp = Column("Bounty", ${strList(rows.map((s) => shortTitle(s.competition_title, titleMax)))}, "primary")`,
    `${prefix}colTitle = Column("Entry", ${strList(rows.map((s) => shortTitle(s.title, entryMax)))}, "text")`,
    `${prefix}colPlace = Column("Rank", ${strList(
      rows.map((s) => (s.placement === null ? "Not final" : `#${s.placement}`)),
    )}, "text")`,
    `${prefix}colPrize = Column("Prize", ${numList(rows.map((s) => s.prize_usd))}, "number", "currency-precise")`,
  ];
}

/** Screen 2: rohan's (@agentic) entries + status. */
export function myEntriesProgram(profile: ProfileData, fetchedAt: string): string {
  const r = profile.record;
  const lines: string[] = [
    `root = Dashboard([s1])`,
    `s1 = Section("@${profile.handle} entries", [kpis, r1], ${esc(
      `Live from the make.fun public API. Fetched ${fmtWib(fetchedAt)}. ${r.competitions_entered} bounties entered. ${RANK_CAVEAT}`,
    )})`,
    `kpis = Kpis([k1, k2, k3, k4])`,
    `k1 = Kpi("Entered", ${r.competitions_entered})`,
    `k2 = Kpi("Placed", ${r.competitions_placed})`,
    `k3 = Kpi("Wins", ${r.competitions_won})`,
    `k4 = ${prizeKpi("Total prizes", r.prize_usd)}`,
    `r1 = Row([c1], 480)`,
    `c1 = Card("Latest entries", [t])`,
    ...solutionsTable("", profile.solutions.slice(0, 10), 56, 76),
  ];
  return lines.join("\n");
}

/**
 * Screen 3: tracked competitors europa-nova & quick-lark-12, side by side so
 * both rivals are on screen at once. Each panel: record line in the subtitle,
 * then one grouped table — best results (placed entries, best rank first;
 * 8, because europa-nova has 11 wins and the newest are one-liners, so a
 * shorter list would hide the game wins) and latest entries.
 */
export function trackedProgram(profiles: ProfileData[], fetchedAt: string): string {
  const lines: string[] = [
    `root = Dashboard([s1])`,
    `s1 = Section("Tracked rivals", [r1], ${esc(
      `Live from the make.fun public API. Fetched ${fmtWib(fetchedAt)}. ${RANK_CAVEAT}`,
    )})`,
    `r1 = Row([${profiles.map((_, i) => `c${i + 1}`).join(", ")}], 640)`,
  ];
  profiles.forEach((profile, i) => {
    const p = `c${i + 1}`;
    const r = profile.record;
    const name = profile.display_name ?? profile.handle;
    const best = profile.solutions
      .filter((s) => s.placement !== null)
      .sort(
        (a, b) =>
          (a.placement as number) - (b.placement as number) ||
          b.deadline.localeCompare(a.deadline),
      )
      .slice(0, 8);
    const latest = profile.solutions.slice(0, 4);
    const rows = [
      ...best.map((s) => ({ set: "Best results", s })),
      ...latest.map((s) => ({ set: "Latest entries", s })),
    ];
    const prize =
      r.prize_usd === null ? "prize not shown" : `$${r.prize_usd.toFixed(2)} won`;
    lines.push(
      `${p} = Card(${esc(`@${profile.handle}`)}, [${p}t], "half", ${esc(
        `${name} — ${r.competitions_entered} entered · ${r.competitions_placed} placed · ${r.competitions_won} wins · ${prize}`,
      )})`,
      `${p}t = Table([${p}colSet, ${p}colComp, ${p}colTitle, ${p}colPlace, ${p}colPrize], ${rows.length}, false, "", "Set")`,
      `${p}colSet = Column("Set", ${strList(rows.map((row) => row.set))}, "badge")`,
      `${p}colComp = Column("Bounty", ${strList(rows.map((row) => shortTitle(row.s.competition_title, 40)))}, "primary")`,
      `${p}colTitle = Column("Entry", ${strList(rows.map((row) => shortTitle(row.s.title, 44)))}, "text")`,
      `${p}colPlace = Column("Rank", ${strList(
        rows.map((row) => (row.s.placement === null ? "Not final" : `#${row.s.placement}`)),
      )}, "text")`,
      `${p}colPrize = Column("Prize", ${numList(rows.map((row) => row.s.prize_usd))}, "number", "currency-precise")`,
    );
  });
  return lines.join("\n");
}

/**
 * Entry check: ALL submitters of one bounty, latest entry per maker.
 * The section title is the bounty title (never the raw slug). @agentic and the
 * tracked rivals are pinned to the top and marked; their absence is stated
 * honestly — "has not entered" only when pagination covered every submission,
 * otherwise "not in the newest scanned set". No ranks are shown, so blind
 * rounds stay hidden until the final.
 */
export function entryCheckProgram(bountyTitle: string, data: SubmittersData): string {
  const rows = data.makers;
  const markedLabel = (m: SubmittersData["marked"][number]) =>
    m.handle === "agentic" ? `@${m.handle} (you)` : `@${m.handle} (tracked)`;
  const markedLine =
    data.marked.length > 1 && data.marked.every((m) => m.found === data.marked[0].found)
      ? `${data.marked.map(markedLabel).join(", ")} — ${
          data.marked[0].found
            ? "all have entered"
            : data.complete
              ? "none has entered"
              : `none in the newest ${data.scanned_submissions} entries scanned`
        }`
      : data.marked
          .map((m) => {
            const label = markedLabel(m);
            if (m.found) return `${label} has entered`;
            return data.complete
              ? `${label} has not entered`
              : `${label} not in the newest ${data.scanned_submissions} entries scanned`;
          })
          .join("; ");
  const coverage = data.complete
    ? `${data.total_makers} makers across ${data.total_submissions} entries (including replacements)`
    : `${data.total_makers} makers in the newest ${data.scanned_submissions} entries scanned, of ${data.total_submissions} entries in total — the list is incomplete for a bounty this size`;
  const shown =
    rows.length < data.total_makers
      ? ` Table shows the first ${rows.length} makers (marked on top, then newest).`
      : "";
  const lines: string[] = [
    `root = Dashboard([s1])`,
    `s1 = Section(${esc(bountyTitle)}, [kpis, r1], ${esc(
      `Who has entered — ${coverage}. Latest entry per maker: entries can be replaced near the deadline, so the newest is the one shown. Ranks are not shown here; blind rounds stay hidden until the final.${shown}`,
    )})`,
    `kpis = Kpis([k1, k2, k3])`,
    `k1 = Kpi("Makers", ${data.complete ? data.total_makers : esc(`≥ ${data.total_makers}`)})`,
    `k2 = Kpi("Entries", ${data.total_submissions})`,
    `k3 = Kpi("Marked makers in", ${esc(
      `${data.marked.filter((m) => m.found).length} of ${data.marked.length}`,
    )})`,
    `r1 = Row([c1], 480)`,
    `c1 = Card("Every maker who has entered", [t1], "full", ${esc(markedLine)})`,
    `t1 = Table([colHandle, colMark, colTitle, colStatus, colWhen], 25)`,
    `colHandle = Column("Maker", ${strList(rows.map((m) => `@${m.handle}`))}, "primary")`,
    `colMark = Column("Mark", ${strList(
      // Unmarked is "" — the badge renderer draws its own dash glyph.
      rows.map((m) => (m.marker === "you" ? "★ You" : m.marker === "tracked" ? "★ Tracked" : "")),
    )}, "badge")`,
    `colTitle = Column("Latest entry", ${strList(rows.map((m) => shortTitle(m.title, 56)))}, "text")`,
    `colStatus = Column("Status", ${strList(rows.map((m) => m.status))}, "badge")`,
    `colWhen = Column("Received (WIB)", ${strList(rows.map((m) => m.created_wib))}, "text")`,
  ];
  return lines.join("\n");
}

/** Leaderboard screen for one bounty. Blind rounds show an honest "hidden" state. */
export function boardProgram(bounty: BountyDetail, board: LeaderboardData): string {
  const entries = board.entries;
  const lines: string[] = [
    `root = Dashboard([s1])`,
    `s1 = Section(${esc(bounty.title)}, [kpis, r1], ${esc(
      `Live from the make.fun public API. Phase ${board.phase}. ${
        board.scores_visible
          ? `${board.entries_count} ranked entries.`
          : "Ranks hidden until the final publishes (blind rounds)."
      }`,
    )})`,
    `kpis = Kpis([k1, k2, k3])`,
    `k1 = Kpi("Prize", ${bounty.reward_usd}, "currency-precise")`,
    `k2 = Kpi("Deadline", ${esc(bounty.deadline_wib)})`,
    `k3 = Kpi("Entries", ${bounty.submissions})`,
  ];
  if (!board.scores_visible || entries.length === 0) {
    // Blind state, filled honestly: what the blind round means, what
    // publishes at the final, paid places and the prize split, and the
    // entry-window countdown — all from live payload fields, no invented
    // ranks or scores.
    const countdown =
      bounty.hours_left > 0
        ? bounty.hours_left >= 48
          ? `in ${Math.floor(bounty.hours_left / 24)}d ${Math.round(bounty.hours_left % 24)}h`
          : bounty.hours_left >= 1
            ? `in ${Math.floor(bounty.hours_left)}h ${Math.round((bounty.hours_left % 1) * 60)}m`
            : `in ${Math.max(1, Math.round(bounty.hours_left * 60))}m`
        : "closed";
    const split = bounty.prize_bands
      .map(
        (b) =>
          `${b.from === b.to ? `#${b.from}` : `#${b.from}–${b.to}`} $${b.usd.toLocaleString("en-US")}`,
      )
      .join(" · ");
    lines.push(
      `r1 = Row([c1, c2], 300)`,
      `c1 = Card("Ranks", [kv], "half", "Blind rounds: judged head-to-head, no public standings.")`,
      `kv = KeyValues([kv1, kv2, kv3])`,
      `kv1 = KeyValue("Status", "Hidden until final")`,
      `kv2 = KeyValue("Phase", ${esc(board.phase || "Blind")})`,
      `kv3 = KeyValue("Entries so far", ${esc(String(bounty.submissions))})`,
      `c2 = Card("What publishes at the final", [kvb], "half", "Ranks, win rates and prize places appear at the final.")`,
      `kvb = KeyValues([kv4, kv5, kv6, kv7])`,
      `kv4 = KeyValue("Paid places", ${esc(bounty.paid_places === null ? "Not published" : `Top ${bounty.paid_places}`)})`,
      `kv5 = KeyValue("Prize split", ${esc(split || "Not published")})`,
      `kv6 = KeyValue("Entries close", ${esc(bounty.deadline_wib)})`,
      `kv7 = KeyValue("Countdown", ${esc(countdown)})`,
    );
  } else {
    lines.push(
      `r1 = Row([c1], 480)`,
      `c1 = Card("Top 10 — judge win rate", [t1])`,
      `t1 = Table([colRank, colHandle, colTitle, colJudge], 10)`,
      `colRank = Column("#", ${numList(entries.map((e) => e.rank))}, "number")`,
      `colHandle = Column("Maker", ${strList(entries.map((e) => `@${e.handle}`))}, "primary")`,
      `colTitle = Column("Entry", ${strList(entries.map((e) => shortTitle(e.title, 48)))}, "text")`,
      `colJudge = Column("Judge %", ${numList(entries.map((e) => e.judge_pct))}, "number")`,
    );
  }
  return lines.join("\n");
}
