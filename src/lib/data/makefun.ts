import { z } from "zod";
import { cached, fetchJson, int, notFound, text } from "./fetch";
import { dataTool } from "./tool";

// make.fun's public API, no key needed for reads. Shapes verified live 2026-12-12:
// - GET /api/competitions?status=open -> { items: [...], next_cursor }
// - GET /api/competitions/<slug> -> competition detail
// - GET /api/profiles/<handle> -> { handle, display_name, record, solutions: [...] }
// - GET /api/competitions/<slug>/leaderboard -> { competition, phase, scores_visible, entries: [...] }
// - GET /api/competitions/<slug>/submissions?limit=100 -> { items: [...], next_cursor }
// Blind-round bounties hide ranks/scores until the final publishes (entries: [], scores_visible: false).
// An entry can be replaced near the deadline, so find_entry always returns the latest by created_at.

const API = "https://make.fun/api";
const MAKEFUN = "https://make.fun";

export type OpenBounty = {
  slug: string;
  title: string;
  category: string;
  reward_usd: number;
  deadline: string;
  deadline_wib: string;
  hours_left: number;
  submissions: number;
};

export type PrizeBand = { from: number; to: number; usd: number };

export type BountyDetail = OpenBounty & {
  description: string;
  /** How many places get paid, when the API publishes it. */
  paid_places: number | null;
  prize_bands: PrizeBand[];
};

export type Solution = {
  submission_id: string;
  title: string;
  competition_slug: string;
  competition_title: string;
  competition_status: string;
  deadline: string;
  deadline_wib: string;
  placement: number | null;
  prize_usd: number | null;
  score_pct: number | null;
  artifact_url: string | null;
};

export type ProfileData = {
  handle: string;
  display_name: string | null;
  record: {
    competitions_entered: number;
    competitions_placed: number;
    competitions_won: number;
    podium_finishes: number;
    best_placement: number | null;
    prize_usd: number | null;
  };
  solutions: Solution[];
};

export type LeaderboardEntry = {
  rank: number;
  handle: string;
  title: string;
  judge_pct: number | null;
  wins: number | null;
  draws: number | null;
  losses: number | null;
  received_at: string;
  entry_link_url: string | null;
};

export type LeaderboardData = {
  slug: string;
  title: string;
  status: string;
  phase: string;
  scores_visible: boolean;
  entries_count: number;
  entries: LeaderboardEntry[];
};

/** Handles the entry check always calls out: rohan himself plus the two tracked rivals. */
export const MARKED_HANDLES = ["agentic", "europa-nova", "quick-lark-12"] as const;

export type Submitter = {
  handle: string;
  title: string;
  status: string;
  submission_id: string;
  created_at: string;
  created_wib: string;
  artifact_url: string | null;
  /** "you" for @agentic, "tracked" for europa-nova / quick-lark-12, else null. */
  marker: "you" | "tracked" | null;
};

export type SubmittersData = {
  slug: string;
  /** True entry total from the bounty detail (submissionCount), replacements included. */
  total_submissions: number;
  /** Submissions actually scanned through pagination (newest first). */
  scanned_submissions: number;
  /** True when pagination reached the end: makers below are ALL submitters. */
  complete: boolean;
  /** Unique makers among the scanned submissions (the true maker total when complete). */
  total_makers: number;
  /** Latest entry per maker, marked handles pinned first, then newest first.
   * Capped for display; total_makers above is the uncapped count. */
  makers: Submitter[];
  /** Whether each marked handle appears in the scanned set. When complete is false,
   * found=false only means "not in the newest scanned submissions", never "not entered". */
  marked: { handle: string; found: boolean }[];
};

export type EntryCheck = {
  found: boolean;
  handle: string;
  slug: string;
  submission_id: string | null;
  title: string | null;
  status: string | null;
  created_at: string | null;
  created_wib: string | null;
  artifact_url: string | null;
  checked_submissions: number;
};

/** "2026-12-14T10:00:00.000Z" -> "14 Dec 2026, 17:00 WIB". */
export function fmtWib(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return `${parts} WIB`;
}

function hoursLeft(iso: string): number {
  const ms = new Date(iso).getTime() - Date.now();
  return Math.round((ms / 3_600_000) * 10) / 10;
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

type RawCompetition = {
  slug: string;
  title: string;
  category?: string;
  rewardAmount?: number;
  deadline: string;
  submissionCount?: number;
  description?: string;
  paidPlaces?: number;
  prizeBands?: { from?: number; to?: number; usd?: number }[];
};

function mapBounty(item: RawCompetition): OpenBounty {
  return {
    slug: item.slug,
    title: item.title,
    category: item.category ?? "",
    reward_usd: item.rewardAmount ?? 0,
    deadline: item.deadline,
    deadline_wib: fmtWib(item.deadline),
    hours_left: hoursLeft(item.deadline),
    submissions: item.submissionCount ?? 0,
  };
}

/** Every still-enterable bounty, soonest deadline first. Follows next_cursor
 * to the end (cap 20 pages) so count, total_reward_usd and search cover every
 * open bounty, not just the first API page. count_is_floor is true if the
 * page cap ever bites. */
function fetchOpenAll(signal: AbortSignal) {
  return cached("makefun:open:all", 5 * 60_000, async () => {
    const bounties: OpenBounty[] = [];
    let cursor: string | null | undefined;
    let lastCursor: string | null | undefined = undefined;
    let complete = false;
    for (let page = 0; page < 20; page++) {
      const url =
        `${API}/competitions?status=open` +
        (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
      const { data } = await fetchJson<{ items: RawCompetition[]; next_cursor?: string | null }>(
        url,
        { signal, source: "make.fun" },
      );
      if (!data) break;
      for (const item of data.items ?? []) bounties.push(mapBounty(item));
      lastCursor = cursor;
      cursor = data.next_cursor ?? null;
      if (!cursor || cursor === lastCursor) {
        complete = true;
        break;
      }
    }
    bounties.sort((a, b) => a.deadline.localeCompare(b.deadline));
    // The API's status=open also lists bounties whose deadline already passed (entry window
    // closed, still awaiting finalization). A radar of "what can I still enter" only shows
    // bounties with a future deadline.
    const stillOpen = bounties.filter((b) => b.hours_left > 0);
    return {
      fetched_at: new Date().toISOString(),
      count: stillOpen.length,
      count_is_floor: !complete,
      total_reward_usd: Math.round(stillOpen.reduce((sum, b) => sum + b.reward_usd, 0)),
      bounties: stillOpen,
    };
  });
}

/** Open bounties, soonest deadline first; rows capped at `limit`, totals not. */
export async function fetchOpenBounties(limit: number, signal: AbortSignal) {
  const capped = Math.min(Math.max(limit || 20, 1), 50);
  const all = await fetchOpenAll(signal);
  return { ...all, bounties: all.bounties.slice(0, capped) };
}

export type SearchData = {
  query: string;
  /** Open bounties matching the query (title/slug/category), soonest first, capped. */
  bounties: OpenBounty[];
  /** How many open bounties were searched. */
  open_count: number;
  /** Maker cards: exact-handle profile plus any marked handle containing the query. */
  makers: ProfileData[];
  /** Honest note when the person lookup found nobody or could not run. */
  maker_note: string | null;
};

/**
 * Person/bounty search, mirroring the standalone test file: bounty matches
 * come from the full open list (every token must appear in title, slug words
 * or category); person matches are live profile lookups — the exact handle
 * when the query looks like one, plus any marked handle containing it.
 * A 404 profile is a "no maker" note, never an error screen.
 */
export async function searchRadar(query: string, signal: AbortSignal): Promise<SearchData> {
  const q = text(query);
  const needle = q.toLowerCase();
  const tokens = needle.split(/\s+/).filter(Boolean);
  const all = await fetchOpenAll(signal);
  const bounties = all.bounties
    .filter((b) => {
      const hay = `${b.title} ${b.slug.replace(/-/g, " ")} ${b.category}`.toLowerCase();
      return hay.includes(needle) || tokens.every((t) => hay.includes(t));
    })
    .slice(0, 8);

  const handleLike = /^[a-z0-9][a-z0-9-]{1,40}$/i.test(q);
  const candidates = [
    ...new Set([
      ...(handleLike ? [needle] : []),
      ...MARKED_HANDLES.filter((h) => h.includes(needle)),
    ]),
  ];
  const makers: ProfileData[] = [];
  let makerNote: string | null = null;
  for (const handle of candidates) {
    try {
      makers.push(await fetchProfile(handle, signal));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/no make\.fun maker|not a make\.fun handle/i.test(message)) {
        if (handle === needle) makerNote = `No maker @${q} on make.fun.`;
      } else if (handle === needle) {
        makerNote = "Live profile lookup unavailable — showing bounty matches only.";
      }
    }
  }
  return { query: q, bounties, open_count: all.count, makers, maker_note: makerNote };
}

/** One bounty, by slug. */
export function fetchBounty(slug: string, signal: AbortSignal) {
  const clean = text(slug).toLowerCase();
  return cached(`makefun:bounty:${clean}`, 5 * 60_000, async () => {
    const { status, data } = await fetchJson<RawCompetition>(
      `${API}/competitions/${encodeURIComponent(clean)}`,
      { signal, source: "make.fun" },
    );
    if (status === 404 || !data) notFound(`There's no make.fun bounty with slug ${clean}`);
    const bounty = mapBounty(data);
    return {
      ...bounty,
      description: (data.description ?? "").slice(0, 500),
      paid_places: typeof data.paidPlaces === "number" ? data.paidPlaces : null,
      prize_bands: (data.prizeBands ?? [])
        .filter(
          (b): b is { from: number; to: number; usd: number } =>
            typeof b.from === "number" && typeof b.to === "number" && typeof b.usd === "number",
        )
        .map((b) => ({ from: b.from, to: b.to, usd: b.usd })),
    } satisfies BountyDetail;
  });
}

type RawSolution = {
  submission_id: string;
  title: string;
  competition?: {
    slug: string;
    title: string;
    status: string;
    deadline: string;
  };
  placement?: number | null;
  prize_usd?: string | number | null;
  score?: { value?: number | null } | null;
  artifact?: { url?: string | null } | null;
};

function mapSolution(item: RawSolution): Solution {
  const comp = item.competition ?? { slug: "", title: "", status: "", deadline: "" };
  return {
    submission_id: item.submission_id,
    title: item.title,
    competition_slug: comp.slug,
    competition_title: comp.title,
    competition_status: comp.status,
    deadline: comp.deadline,
    deadline_wib: comp.deadline ? fmtWib(comp.deadline) : "",
    placement: typeof item.placement === "number" ? item.placement : null,
    prize_usd: num(item.prize_usd),
    score_pct:
      item.score?.value != null ? Math.round((item.score.value / 10_000) * 100) / 100 : null,
    artifact_url: item.artifact?.url ? `${MAKEFUN}${item.artifact.url}` : null,
  };
}

/** A maker's profile: record plus every solution the API lists, newest deadline first. */
export function fetchProfile(handle: string, signal: AbortSignal) {
  const clean = text(handle).replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,38}$/.test(clean)) {
    notFound(`"${handle}" is not a make.fun handle`);
  }
  return cached(`makefun:profile:${clean}`, 5 * 60_000, async () => {
    const { status, data } = await fetchJson<{
      handle: string;
      display_name?: string | null;
      record?: Record<string, unknown>;
      solutions?: RawSolution[];
    }>(`${API}/profiles/${encodeURIComponent(clean)}`, { signal, source: "make.fun" });
    if (status === 404 || !data) notFound(`There's no make.fun maker named ${clean}`);
    const record = data.record ?? {};
    // The profile lists every submission, including replacements of the same bounty
    // (europa-nova has 5 Tiny Sorter rows). One row per bounty, keeping the first
    // occurrence — the API lists newest first, so that is the latest entry of record.
    const seen = new Set<string>();
    const solutions = (data.solutions ?? [])
      .map(mapSolution)
      .filter((s) => {
        if (seen.has(s.competition_slug)) return false;
        seen.add(s.competition_slug);
        return true;
      });
    solutions.sort((a, b) => b.deadline.localeCompare(a.deadline));
    return {
      handle: data.handle,
      display_name: data.display_name ?? null,
      record: {
        competitions_entered: num(record.competitions_entered) ?? 0,
        competitions_placed: num(record.competitions_placed) ?? 0,
        competitions_won: num(record.competitions_won) ?? 0,
        podium_finishes: num(record.podium_finishes) ?? 0,
        best_placement: num(record.best_placement),
        prize_usd: num(record.prize_usd),
      },
      solutions,
    } satisfies ProfileData;
  });
}

/** A bounty's leaderboard. During blind rounds entries is empty and scores_visible is false. */
export function fetchLeaderboard(slug: string, limit: number, signal: AbortSignal) {
  const clean = text(slug).toLowerCase();
  const capped = Math.min(Math.max(limit || 10, 1), 50);
  return cached(`makefun:board:${clean}:${capped}`, 60_000, async () => {
    const { status, data } = await fetchJson<{
      competition?: { slug: string; title: string; status: string };
      phase?: { key: string; title: string; scores_visible?: boolean };
      scores_visible?: boolean;
      entries?: {
        rank: number;
        handle: string;
        title: string;
        values?: { judge?: number | null };
        judge?: { wins?: number | null; draws?: number | null; losses?: number | null };
        received_at: string;
        entry_link_url?: string | null;
      }[];
    }>(`${API}/competitions/${encodeURIComponent(clean)}/leaderboard`, {
      signal,
      source: "make.fun",
    });
    if (status === 404 || !data) notFound(`There's no make.fun bounty with slug ${clean}`);
    const entries = (data.entries ?? []).map((entry) => ({
      rank: entry.rank,
      handle: entry.handle,
      title: entry.title,
      judge_pct:
        entry.values?.judge != null ? Math.round((entry.values.judge / 10_000) * 100) / 100 : null,
      wins: entry.judge?.wins ?? null,
      draws: entry.judge?.draws ?? null,
      losses: entry.judge?.losses ?? null,
      received_at: entry.received_at,
      entry_link_url: entry.entry_link_url ?? null,
    }));
    return {
      slug: data.competition?.slug ?? clean,
      title: data.competition?.title ?? clean,
      status: data.competition?.status ?? "",
      phase: data.phase?.title ?? data.phase?.key ?? "",
      scores_visible: data.scores_visible ?? data.phase?.scores_visible ?? false,
      entries_count: entries.length,
      entries: entries.slice(0, capped),
    } satisfies LeaderboardData;
  });
}

type RawSubmission = {
  id: string;
  handle: string;
  title: string;
  status: string;
  created_at: string;
  artifact?: { url?: string | null } | null;
};

/**
 * The latest entry of record for a handle in a bounty. An entry can be replaced near the
 * deadline, so this scans the submissions list (newest pages first, at most 5 pages) and
 * picks the match with the newest created_at instead of trusting the first page.
 */
export function fetchEntry(slug: string, handle: string, signal: AbortSignal) {
  const cleanSlug = text(slug).toLowerCase();
  const cleanHandle = text(handle).replace(/^@/, "").toLowerCase();
  return cached(`makefun:entry:${cleanSlug}:${cleanHandle}`, 60_000, async () => {
    let cursor: string | null | undefined;
    let lastCursor: string | null | undefined = undefined;
    let checked = 0;
    let latest: RawSubmission | null = null;
    for (let page = 0; page < 5; page++) {
      const url =
        `${API}/competitions/${encodeURIComponent(cleanSlug)}/submissions?limit=100` +
        (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
      const { status, data } = await fetchJson<{
        items: RawSubmission[];
        next_cursor?: string | null;
      }>(url, { signal, source: "make.fun" });
      if (status === 404 || !data) notFound(`There's no make.fun bounty with slug ${cleanSlug}`);
      checked += data.items?.length ?? 0;
      for (const item of data.items ?? []) {
        if (item.handle.toLowerCase() !== cleanHandle) continue;
        if (!latest || item.created_at > latest.created_at) latest = item;
      }
      lastCursor = cursor;
      cursor = data.next_cursor ?? null;
      if (!cursor || cursor === lastCursor) break;
    }
    if (!latest) {
      return {
        found: false,
        handle: cleanHandle,
        slug: cleanSlug,
        submission_id: null,
        title: null,
        status: null,
        created_at: null,
        created_wib: null,
        artifact_url: null,
        checked_submissions: checked,
      } satisfies EntryCheck;
    }
    return {
      found: true,
      handle: cleanHandle,
      slug: cleanSlug,
      submission_id: latest.id,
      title: latest.title,
      status: latest.status,
      created_at: latest.created_at,
      created_wib: fmtWib(latest.created_at),
      artifact_url: latest.artifact?.url ? `${MAKEFUN}${latest.artifact.url}` : null,
      checked_submissions: checked,
    } satisfies EntryCheck;
  });
}

/**
 * Every submitter of a bounty: follows next_cursor through the submissions list
 * (newest first), keeps the latest entry per maker, and marks @agentic plus the
 * two tracked rivals. Pagination is capped at 20 pages (2,000 submissions) so a
 * mega-bounty (token-radar-01 had 82k entries) cannot turn one screen into
 * hundreds of API calls; when the cap bites, complete=false and the screen must
 * say the list covers only the newest scanned submissions. No ranks or scores
 * are read here, so blind rounds stay blind.
 */
const SUBMITTER_MAX_PAGES = 20;
const SUBMITTER_DISPLAY_CAP = 200;

export function fetchSubmitters(slug: string, signal: AbortSignal) {
  const cleanSlug = text(slug).toLowerCase();
  return cached(`makefun:submitters:${cleanSlug}`, 60_000, async () => {
    const bountyPromise = fetchBounty(cleanSlug, signal);
    const latestByHandle = new Map<string, RawSubmission>();
    let cursor: string | null | undefined;
    let lastCursor: string | null | undefined = undefined;
    let scanned = 0;
    let complete = false;
    for (let page = 0; page < SUBMITTER_MAX_PAGES; page++) {
      const url =
        `${API}/competitions/${encodeURIComponent(cleanSlug)}/submissions?limit=100` +
        (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
      const { status, data } = await fetchJson<{
        items: RawSubmission[];
        next_cursor?: string | null;
      }>(url, { signal, source: "make.fun" });
      if (status === 404 || !data) notFound(`There's no make.fun bounty with slug ${cleanSlug}`);
      scanned += data.items?.length ?? 0;
      for (const item of data.items ?? []) {
        const key = item.handle.toLowerCase();
        const seen = latestByHandle.get(key);
        if (!seen || item.created_at > seen.created_at) latestByHandle.set(key, item);
      }
      lastCursor = cursor;
      cursor = data.next_cursor ?? null;
      if (!cursor || cursor === lastCursor) {
        complete = true;
        break;
      }
    }
    const bounty = await bountyPromise;
    const markerOf = (handle: string): Submitter["marker"] =>
      handle === "agentic" ? "you" : MARKED_HANDLES.includes(handle as never) ? "tracked" : null;
    const makers: Submitter[] = [...latestByHandle.values()]
      .map((item) => ({
        handle: item.handle,
        title: item.title,
        status: item.status,
        submission_id: item.id,
        created_at: item.created_at,
        created_wib: fmtWib(item.created_at),
        artifact_url: item.artifact?.url ? `${MAKEFUN}${item.artifact.url}` : null,
        marker: markerOf(item.handle.toLowerCase()),
      }))
      // Marked handles pinned first (in MARKED_HANDLES order), then newest entry first.
      .sort((a, b) => {
        const rank = (m: Submitter) =>
          m.marker ? MARKED_HANDLES.indexOf(m.handle.toLowerCase() as never) : MARKED_HANDLES.length;
        return rank(a) - rank(b) || b.created_at.localeCompare(a.created_at);
      });
    return {
      slug: cleanSlug,
      total_submissions: bounty.submissions,
      scanned_submissions: scanned,
      complete,
      total_makers: makers.length,
      makers: makers.slice(0, SUBMITTER_DISPLAY_CAP),
      marked: MARKED_HANDLES.map((handle) => ({
        handle,
        found: latestByHandle.has(handle),
      })),
    } satisfies SubmittersData;
  });
}

const openBountiesSample = {
  fetched_at: "2026-12-12T04:30:00.000Z",
  count: 2,
  count_is_floor: false,
  total_reward_usd: 1425,
  bounties: [
    {
      slug: "token-radar-01",
      title: "Build the best token launch radar",
      category: "Trading",
      reward_usd: 1325,
      deadline: "2026-12-14T10:00:00.000Z",
      deadline_wib: "14 Dec 2026, 17:00 WIB",
      hours_left: 41.5,
      submissions: 79934,
    },
    {
      slug: "best-roguelike-deckbuilder-game-20261211-1600",
      title: "Make the best roguelike deckbuilder game",
      category: "Games",
      reward_usd: 100,
      deadline: "2026-12-12T16:00:00.000Z",
      deadline_wib: "12 Dec 2026, 23:00 WIB",
      hours_left: 2.5,
      submissions: 91,
    },
  ],
};

const profileSample = {
  handle: "quick-lark-12",
  display_name: null,
  record: {
    competitions_entered: 17,
    competitions_placed: 15,
    competitions_won: 5,
    podium_finishes: 5,
    best_placement: 1,
    prize_usd: 664.68,
  },
  solutions: [
    {
      submission_id: "01a2659e-779f-7213-89ff-718a143d87ad",
      title: "PIPING HOT — call the shot, then make it: patisserie pinball that pipes the true line",
      competition_slug: "best-pinball-game-20261208-1600",
      competition_title: "Make the best pinball game",
      competition_status: "resolved",
      deadline: "2026-12-11T16:00:00.000Z",
      deadline_wib: "11 Dec 2026, 23:00 WIB",
      placement: 3,
      prize_usd: 27.87,
      score_pct: 82.35,
      artifact_url:
        "https://make.fun/api/submissions/01a2659e-779f-7213-89ff-718a143d87ad/artifact.webp?phase=final&v=a6743249c66cff23v1",
    },
  ],
};

const leaderboardSample = {
  slug: "best-pinball-game-20261208-1600",
  title: "Make the best pinball game",
  status: "resolved",
  phase: "Final",
  scores_visible: true,
  entries_count: 201,
  entries: [
    {
      rank: 1,
      handle: "gentle-badger-68",
      title: "AMBERHUM - carry it or bank it: 3D pinball with 5 pop bumpers, 3 ramps, 24 named shots",
      judge_pct: 86.53,
      wins: 40,
      draws: 1,
      losses: 1,
      received_at: "2026-12-11T14:28:56.230Z",
      entry_link_url: "https://pinball-01a26581.makefun.gg/",
    },
    {
      rank: 2,
      handle: "europa-nova",
      title: "Honeyweight: a pinball game",
      judge_pct: 83.62,
      wins: 38,
      draws: 3,
      losses: 1,
      received_at: "2026-12-11T15:33:35.936Z",
      entry_link_url: "https://pinball-01a265bd.makefun.gg/",
    },
  ],
};

export const makefunTools = {
  list_open_bounties: dataTool(
    "Open make.fun bounties, soonest deadline first: slug, title, category, prize in USD, deadline (ISO and WIB text), hours left, and entry count. Use it for 'what bounties are open' and 'what closes soon'.",
    z.object({
      limit: z.number().int().min(1).max(50).default(20).describe("How many bounties, 1 to 50"),
    }),
    openBountiesSample,
    async (args, signal) => fetchOpenBounties(int(args.limit, 20, 1, 50), signal),
  ),
  get_bounty: dataTool(
    "One make.fun bounty by slug: title, category, prize in USD, deadline (ISO and WIB text), hours left, entry count, and a short description.",
    z.object({ slug: z.string().describe("The bounty slug, such as best-pinball-game-20261208-1600") }),
    { ...openBountiesSample.bounties[1]!, description: "Make the best roguelike deckbuilder game you can." },
    async (args, signal) => fetchBounty(text(args.slug), signal),
  ),
  get_profile: dataTool(
    "A make.fun maker's record and entries: competitions entered, placed and won, podium finishes, best placement, total prize money in USD, and their solutions with competition, placement (null while the final is unpublished), prize and judge score in percent. Handles: agentic (rohan), europa-nova, quick-lark-12.",
    z.object({ handle: z.string().describe("The maker handle, without @, such as agentic") }),
    profileSample,
    async (args, signal) => fetchProfile(text(args.handle), signal),
  ),
  get_leaderboard: dataTool(
    "A make.fun bounty's leaderboard: phase, whether ranks and scores are visible, and the top entries with rank, handle, title, judge win rate in percent, wins/draws/losses, and play link. During blind rounds entries is empty and scores_visible is false: say ranks are hidden until the final publishes, never invent one.",
    z.object({
      slug: z.string().describe("The bounty slug"),
      limit: z.number().int().min(1).max(50).default(10).describe("How many top entries, 1 to 50"),
    }),
    leaderboardSample,
    async (args, signal) =>
      fetchLeaderboard(text(args.slug), int(args.limit, 10, 1, 50), signal),
  ),
  find_entry: dataTool(
    "Whether a maker has entered a bounty, and their latest entry of record: submission id, title, status, and when it was received (ISO and WIB text). Entries can be replaced near the deadline, so this returns the newest one. found is false when the maker has not entered.",
    z.object({
      slug: z.string().describe("The bounty slug"),
      handle: z.string().describe("The maker handle, without @, such as europa-nova"),
    }),
    {
      found: true,
      handle: "europa-nova",
      slug: "best-pinball-game-20261208-1600",
      submission_id: "01a265bd-0447-7771-a588-d8cb773b904a",
      title: "Honeyweight: a pinball game",
      status: "finished",
      created_at: "2026-12-11T15:33:35.936Z",
      created_wib: "11 Dec 2026, 22:33 WIB",
      artifact_url:
        "https://make.fun/api/submissions/01a265bd-0447-7771-a588-d8cb773b904a/artifact.webp?phase=final&v=52fe4bd42f2b0f93v1",
      checked_submissions: 277,
    },
    async (args, signal) => fetchEntry(text(args.slug), text(args.handle), signal),
  ),
  list_submitters: dataTool(
    "Every maker who has submitted to a bounty, latest entry per maker, newest first, with @agentic marked 'you' and europa-nova / quick-lark-12 marked 'tracked'. total_makers is the unique-maker count and total_submissions the true entry total including replacements. complete is false when only the newest 2,000 submissions were scanned (mega-bounties): then a marked handle with found=false is only 'not seen in the scanned set', never proof they have not entered. No ranks: blind rounds stay hidden until the final.",
    z.object({ slug: z.string().describe("The bounty slug") }),
    {
      slug: "best-pinball-game-20261208-1600",
      total_submissions: 277,
      scanned_submissions: 277,
      complete: true,
      total_makers: 201,
      makers: [
        {
          handle: "europa-nova",
          title: "Honeyweight: a pinball game",
          status: "finished",
          submission_id: "01a265bd-0447-7771-a588-d8cb773b904a",
          created_at: "2026-12-11T15:33:35.936Z",
          created_wib: "11 Dec 2026, 22:33 WIB",
          artifact_url:
            "https://make.fun/api/submissions/01a265bd-0447-7771-a588-d8cb773b904a/artifact.webp?phase=final&v=52fe4bd42f2b0f93v1",
          marker: "tracked",
        },
      ],
      marked: [
        { handle: "agentic", found: false },
        { handle: "europa-nova", found: true },
        { handle: "quick-lark-12", found: true },
      ],
    },
    async (args, signal) => fetchSubmitters(text(args.slug), signal),
  ),
};
