"use client";

import { burnSubmit } from "@/components/burn";
import { posterLightTheme } from "@/lib/poster-theme";
import {
  boardProgram,
  entryCheckProgram,
  myEntriesProgram,
  openBountiesProgram,
  trackedProgram,
  type OpenPayload,
} from "@/lib/screens";
import { routeSubmit } from "@/lib/search";
import type {
  BountyDetail,
  LeaderboardData,
  ProfileData,
  SearchData,
  SubmittersData,
} from "@/lib/data/makefun";
import { ThemeProvider, library } from "@openuidev/dashboard-library";
import { Renderer } from "@openuidev/react-lang";
import { CircleAlert, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

type View =
  | { kind: "open" }
  | { kind: "mine" }
  | { kind: "tracked" }
  | { kind: "entry"; slug: string }
  | { kind: "board"; slug: string }
  | { kind: "search"; query: string };

type LoadState =
  | { status: "idle" }
  | { status: "loading"; label: string }
  | {
      status: "ready";
      program: string;
      fetchedAt: string;
      label: string;
      /** Set on the search screen, which renders as React (clickable results). */
      search?: SearchData;
    }
  | { status: "error"; label: string; message: string };

const PRESETS: { id: Exclude<View["kind"], "search">; question: string }[] = [
  { id: "open", question: "Which bounties are open?" },
  { id: "mine", question: "How are my entries (@agentic)?" },
  { id: "tracked", question: "How are europa-nova & quick-lark-12 doing?" },
  { id: "entry", question: "Who has entered a bounty?" },
  { id: "board", question: "Who tops the leaderboard?" },
];

function fmtTimeWib(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

async function getJson(url: string): Promise<Record<string, unknown>> {
  const response = await fetch(url);
  const body = (await response.json()) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(typeof body.error === "string" ? body.error : `HTTP ${response.status}`);
  }
  return body;
}

export default function Radar() {
  const [view, setView] = useState<View>({ kind: "open" });
  const [pickerFor, setPickerFor] = useState<"entry" | "board" | null>(null);
  const [load, setLoad] = useState<LoadState>({ status: "idle" });
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [bountyOptions, setBountyOptions] = useState<{ slug: string; title: string }[]>([]);
  const [pickedSlug, setPickedSlug] = useState("");
  // Typed question / search box under the preset strips, with its hint line.
  const [query, setQuery] = useState("");
  const [hint, setHint] = useState("");
  const [shakeKey, setShakeKey] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  // Bumped on every submit so the burn-sweep overlay replays (CSS animation).
  const [burnKey, setBurnKey] = useState(0);
  // Scroll affordance: the wall is taller than the viewport, so a torn strip
  // says so while more content sits below the fire line.
  const scrollRef = useRef<HTMLDivElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);
  /**
   * No half-sliced rows at scroll-top: if a table/KV row crosses the fire
   * line (the scroll viewport's bottom edge), a blank spacer row pushes it
   * fully below the fold, so the visible cut lands on a row boundary with
   * the scroll cue showing. Spacers are removed as soon as the wall scrolls,
   * so no gap ever sits mid-table.
   */
  const alignRows = useCallback(() => {
    const scroller = scrollRef.current;
    const answer = answerRef.current;
    if (!scroller || !answer) return;
    answer.querySelectorAll("tr.radar-row-spacer").forEach((el) => el.remove());
    answer
      .querySelectorAll<HTMLElement>(".radar-kv-spacer")
      .forEach((el) => el.remove());
    if (scroller.scrollTop > 4) return;
    const fold = scroller.getBoundingClientRect().bottom;
    answer.querySelectorAll("table").forEach((table) => {
      const rows = [...table.querySelectorAll<HTMLTableRowElement>("tbody tr")];
      const crossing = rows.find((row) => {
        const r = row.getBoundingClientRect();
        return r.top < fold - 2 && r.bottom > fold + 2;
      });
      if (!crossing) return;
      const gap = Math.ceil(fold - crossing.getBoundingClientRect().top) + 2;
      const spacer = document.createElement("tr");
      spacer.className = "radar-row-spacer";
      spacer.setAttribute("aria-hidden", "true");
      const cell = document.createElement("td");
      cell.colSpan = 99;
      cell.style.cssText = `display:table-cell !important;height:${gap}px;padding:0;border:none;background:transparent`;
      spacer.appendChild(cell);
      crossing.before(spacer);
    });
    // KeyValues rows (board cards) are divs, not table rows: same treatment
    // with a blank block before the crossing row.
    answer.querySelectorAll(".openui-dashboard-kv-row").forEach((row) => {
      const r = row.getBoundingClientRect();
      if (r.top < fold - 2 && r.bottom > fold + 2) {
        const spacer = document.createElement("div");
        spacer.className = "radar-kv-spacer";
        spacer.setAttribute("aria-hidden", "true");
        spacer.style.height = `${Math.ceil(fold - r.top) + 2}px`;
        row.before(spacer);
      }
    });
  }, []);
  const updateMoreBelow = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setMoreBelow(el.scrollHeight - el.clientHeight - el.scrollTop > 60);
    alignRows();
  }, [alignRows]);
  useEffect(() => {
    updateMoreBelow();
    const raf = requestAnimationFrame(updateMoreBelow);
    const settle = setTimeout(updateMoreBelow, 350);
    window.addEventListener("resize", updateMoreBelow);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(settle);
      window.removeEventListener("resize", updateMoreBelow);
    };
  }, [load, updateMoreBelow]);

  const loadView = useCallback(async (next: View) => {
    setView(next);
    setPickerFor(null);
    setParseErrors([]);
    const label =
      next.kind === "search"
        ? `Search: ${next.query}`
        : (PRESETS.find((p) => p.id === next.kind)?.question ?? next.kind);
    setLoad({ status: "loading", label });
    try {
      let program = "";
      let fetchedAt = "";
      let search: SearchData | undefined;
      if (next.kind === "open") {
        const data = (await getJson("/api/radar?screen=open")) as unknown as OpenPayload & {
          fetched_at: string;
        };
        fetchedAt = data.fetched_at;
        program = openBountiesProgram(data);
        setBountyOptions(data.bounties.map((b) => ({ slug: b.slug, title: b.title })));
        if (!pickedSlug && data.bounties[0]) setPickedSlug(data.bounties[0].slug);
      } else if (next.kind === "mine") {
        const data = (await getJson("/api/radar?screen=mine")) as unknown as {
          profile: ProfileData;
          fetched_at: string;
        };
        fetchedAt = data.fetched_at;
        program = myEntriesProgram(data.profile, data.fetched_at);
      } else if (next.kind === "tracked") {
        const data = (await getJson("/api/radar?screen=tracked")) as unknown as {
          profiles: ProfileData[];
          fetched_at: string;
        };
        fetchedAt = data.fetched_at;
        program = trackedProgram(data.profiles, data.fetched_at);
      } else if (next.kind === "entry") {
        const data = (await getJson(
          `/api/radar?screen=entry&slug=${encodeURIComponent(next.slug)}`,
        )) as unknown as {
          bounty: { slug: string; title: string };
          submitters: SubmittersData;
          fetched_at: string;
        };
        fetchedAt = data.fetched_at;
        // Heading is the bounty title, never the raw slug. The picker already knows
        // the title; the API response is the fallback source of truth.
        const title =
          bountyOptions.find((b) => b.slug === next.slug)?.title ?? data.bounty.title;
        program = entryCheckProgram(title, data.submitters);
      } else if (next.kind === "search") {
        const data = (await getJson(
          `/api/radar?screen=search&q=${encodeURIComponent(next.query)}`,
        )) as unknown as SearchData & { fetched_at: string };
        fetchedAt = data.fetched_at;
        search = data;
      } else {
        const data = (await getJson(`/api/radar?screen=board&slug=${encodeURIComponent(next.slug)}`)) as unknown as {
          bounty: BountyDetail;
          board: LeaderboardData;
          fetched_at: string;
        };
        fetchedAt = data.fetched_at;
        program = boardProgram(data.bounty, data.board);
      }
      setLoad({ status: "ready", program, fetchedAt, label, search });
    } catch (error) {
      setLoad({
        status: "error",
        label,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }, [pickedSlug, bountyOptions]);

  const openPicker = useCallback(async (kind: "entry" | "board") => {
    // The bounty list for the picker comes from the same live endpoint as the open screen.
    setPickerFor(kind);
    setParseErrors([]);
    setLoad({ status: "loading", label: "Loading bounty list" });
    try {
      const data = (await getJson("/api/radar?screen=open")) as unknown as OpenPayload & {
        fetched_at: string;
      };
      setBountyOptions(data.bounties.map((b) => ({ slug: b.slug, title: b.title })));
      const slug = pickedSlug || data.bounties[0]?.slug || "";
      setPickedSlug(slug);
      setLoad({ status: "idle" });
      if (slug) await loadView({ kind, slug });
    } catch (error) {
      setLoad({
        status: "error",
        label: "Loading bounty list",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }, [loadView, pickedSlug]);

  const ask = useCallback(
    (id: Exclude<View["kind"], "search">) => {
      const label = PRESETS.find((p) => p.id === id)?.question ?? id;
      setHint(view.kind === id ? `Already showing: ${label} — refreshed.` : `Showing: ${label}`);
      if (id === "entry" || id === "board") void openPicker(id);
      else void loadView({ kind: id } as View);
    },
    [loadView, openPicker, view.kind],
  );

  const retry = useCallback(() => {
    if (pickerFor) {
      void openPicker(pickerFor);
      return;
    }
    if (view.kind === "entry" || view.kind === "board") {
      if (pickedSlug) void loadView(view);
      else void openPicker(view.kind);
    } else {
      void loadView(view);
    }
  }, [loadView, openPicker, pickedSlug, pickerFor, view]);

  /** Submitting a question burns: fire flare + ember burst + sweep overlay. */
  const submitBurn = useCallback((el: Element) => {
    burnSubmit(el);
    setBurnKey((k) => k + 1);
  }, []);

  /**
   * Typed question submit, mirroring the test file rohan tried: empty is
   * never silent (flare + shake + hint), screen keywords (English or
   * Indonesian) open their screen, anything else searches people/bounties.
   * The global submit listener in app.tsx fires the burn flare; here we add
   * the charred-edge sweep.
   */
  const submitQuestion = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setBurnKey((k) => k + 1);
      const q = query.trim();
      const routed = routeSubmit(q);
      if (routed.kind === "empty") {
        setShakeKey((k) => k + 1);
        setHint(
          "Type a question or search first — e.g. “who has entered?”, “siapa yang sudah masuk?”, “europa-nova” or “soccer” — or tap a preset question above.",
        );
        inputRef.current?.focus();
        return;
      }
      if (routed.kind === "search") {
        setHint(`Search results for “${q}”`);
        void loadView({ kind: "search", query: q });
        return;
      }
      ask(routed.kind);
    },
    [ask, loadView, query],
  );

  /** A bounty search result opens that bounty's entry-check screen. */
  const openBountyResult = useCallback(
    (slug: string, title: string, el: Element) => {
      submitBurn(el);
      setHint("Showing who entered that bounty.");
      setPickedSlug(slug);
      setBountyOptions((options) =>
        options.some((b) => b.slug === slug) ? options : [{ slug, title }, ...options],
      );
      void loadView({ kind: "entry", slug });
    },
    [loadView, submitBurn],
  );

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      {/* The wall scrolls above the in-flow fire band; the header poster is
          compressed so strips, KPIs and the first table header all sit
          clear of the flames at 1280×800 scroll-top. */}
      <div
        ref={scrollRef}
        onScroll={updateMoreBelow}
        className="min-h-0 flex-1 overflow-y-auto px-4 pt-2.5 pb-10 sm:px-7"
      >
        <div className="mx-auto max-w-[1400px]">
          {/* Header poster */}
          <header className="poster-sheet torn-header poster-shadow relative grid -rotate-[0.45deg] gap-6 px-6 py-2.5 sm:px-8 lg:grid-cols-[1.25fr_0.75fr] lg:gap-9">
            <span aria-hidden className="poster-tape -top-3 left-1/2 -translate-x-1/2 -rotate-4" />
            <div>
              <p className="overprint">Pasted live · make.fun bounty wall</p>
              <h1
                aria-label="Bounty Radar"
                className="font-display mt-1 text-[clamp(34px,3vw,38px)] leading-[0.82] tracking-[-0.02em] uppercase"
              >
                <span className="block text-poster-ink">Bounty</span>
                <span
                  className="block text-poster-red"
                  style={{ textShadow: "5px 5px 0 #17130f" }}
                >
                  Radar
                </span>
              </h1>
              <p className="mt-1.5 max-w-[760px] text-[13px] leading-snug font-bold">
                Ask a question, get a dashboard screen back — not a wall of chat. Live data
                from the make.fun public API.
              </p>
            </div>
            {/* Teal pasted label: the live status card. */}
            <div className="rotate-[1.4deg] self-center bg-poster-teal px-5 py-3 text-white shadow-[7px_7px_0_#17130f]">
              {load.status === "ready" ? (
                <>
                  <p className="text-[19px] leading-tight font-black tracking-wide uppercase">
                    LIVE — make.fun public API
                  </p>
                  <p className="mt-1.5 text-sm font-bold">
                    Fetched {fmtTimeWib(load.fetchedAt)} WIB
                  </p>
                  <p className="mt-0.5 text-sm font-bold opacity-90">{load.label}</p>
                </>
              ) : load.status === "loading" ? (
                <>
                  <p className="text-[19px] leading-tight font-black tracking-wide uppercase">
                    Loading…
                  </p>
                  <p className="mt-1.5 text-sm font-bold">{load.label}</p>
                </>
              ) : load.status === "error" ? (
                <>
                  <p className="text-[19px] leading-tight font-black tracking-wide uppercase">
                    Could not load
                  </p>
                  <p className="mt-1.5 text-sm font-bold">{load.label}</p>
                </>
              ) : (
                <>
                  <p className="text-[19px] leading-tight font-black tracking-wide uppercase">
                    Make.fun bounty wall
                  </p>
                  <p className="mt-1.5 text-sm font-bold">
                    Pick a question off the wall — the answer is a screen, built live.
                  </p>
                </>
              )}
            </div>
          </header>

          <div className="mt-2.5 grid items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
            {/* Nav poster: ask the wall. Same height on every screen — the
                bounty picker lives above the answer sheet, not in here. */}
            <nav
              aria-label="Preset questions"
              className="poster-sheet torn-nav poster-shadow-sm relative rotate-[0.55deg] px-4 pt-4 pb-3"
            >
              {/* Tape sits at the top-right corner, clear of the heading —
                  over the heading it sliced the tops off the letters. */}
              <span aria-hidden className="poster-tape -top-3 right-5 w-[110px] rotate-6" />
              <h2 className="font-display pt-[3px] text-[20px] leading-[1.05] uppercase">
                Ask the wall
              </h2>
              <div className="mt-2.5 flex flex-col gap-1.5">
                {PRESETS.map(({ id, question }) => {
                  const active = view.kind === id || pickerFor === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      data-active={active}
                      aria-pressed={active}
                      onClick={(event) => {
                        submitBurn(event.currentTarget);
                        ask(id);
                      }}
                      className="question-strip focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {question}
                    </button>
                  );
                })}
              </div>
              {/* Typed question / search, as in the test file rohan tried:
                  typing feeds the fire (global burn listeners), submitting
                  flares it and routes to a screen or search results. */}
              <form onSubmit={submitQuestion} className="radar-ask-form mt-3">
                <label
                  htmlFor="radar-question"
                  className="text-[11px] font-black tracking-[0.12em] uppercase"
                >
                  Or search a person or bounty
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    key={shakeKey}
                    ref={inputRef}
                    id="radar-question"
                    type="text"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setHint("");
                    }}
                    placeholder="e.g. europa-nova · soccer"
                    autoComplete="off"
                    className={`radar-ask-input min-w-0 flex-1 ${shakeKey > 0 ? "radar-ask-shake" : ""}`}
                  />
                  <button type="submit" className="radar-ask-button">
                    Ask
                  </button>
                </div>
                <p aria-live="polite" className={hint ? "radar-ask-hint" : "radar-ask-hint-empty"}>
                  {hint}
                </p>
              </form>
            </nav>

            {/* Answer area: the screen pastes itself here, burning in. */}
            <div ref={answerRef} className="relative min-w-0">
              {(view.kind === "entry" || view.kind === "board" || pickerFor) &&
                bountyOptions.length > 0 && (
                  <div className="poster-sheet-bright relative mb-3 flex -rotate-[0.3deg] flex-wrap items-center gap-x-4 gap-y-2 border-[3px] border-poster-ink px-4 py-1 shadow-[5px_5px_0_rgba(0,0,0,0.4)]">
                    <label
                      htmlFor="radar-bounty"
                      className="text-xs font-black tracking-[0.12em] uppercase"
                    >
                      Bounty
                    </label>
                    <select
                      id="radar-bounty"
                      value={pickedSlug}
                      onChange={(event) => {
                        const slug = event.target.value;
                        const kind =
                          view.kind === "entry" || view.kind === "board" ? view.kind : pickerFor;
                        submitBurn(event.currentTarget);
                        setPickedSlug(slug);
                        if (kind) void loadView({ kind, slug });
                      }}
                      className="min-w-0 flex-1 border-[3px] border-poster-ink bg-poster-paper-bright px-2.5 py-1 text-sm font-bold shadow-[4px_4px_0_#17130f] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {bountyOptions.map((b) => (
                        <option key={b.slug} value={b.slug}>
                          {b.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              {burnKey > 0 && <div key={burnKey} aria-hidden className="burn-sweep" />}
              {load.status === "idle" && (
                <div className="poster-sheet torn-section poster-shadow-sm relative -rotate-[0.25deg] px-6 py-6">
                  <p className="font-display text-[24px] leading-tight uppercase">
                    Pick a question off the wall
                  </p>
                  <p className="mt-2 max-w-2xl text-[15px] font-bold">
                    The screen is built from live make.fun data — no samples, no mock.
                  </p>
                </div>
              )}
              {load.status === "loading" && (
                <div className="poster-sheet torn-section poster-shadow-sm relative flex -rotate-[0.25deg] items-center gap-3 px-6 py-6">
                  <RefreshCw className="size-5 animate-spin" />
                  <p className="text-[15px] font-black tracking-wide uppercase">
                    Loading: {load.label}…
                  </p>
                </div>
              )}
              {load.status === "error" && (
                <div
                  role="alert"
                  className="poster-sheet-bright relative -rotate-[0.25deg] border-4 border-poster-red px-6 py-6 shadow-[7px_7px_0_rgba(0,0,0,0.42)]"
                >
                  <p className="font-display flex items-center gap-2.5 text-[22px] uppercase">
                    <CircleAlert className="size-6 text-poster-red" />
                    Could not load data
                  </p>
                  <p className="mt-2 text-[13.5px] font-bold break-words">{load.message}</p>
                  <p className="mt-1 text-sm font-bold">
                    No sample data is shown in its place.
                  </p>
                  <button
                    type="button"
                    onClick={(event) => {
                      submitBurn(event.currentTarget);
                      retry();
                    }}
                    className="mt-4 border-[3px] border-poster-ink bg-poster-paper-bright px-4 py-2 text-sm font-black tracking-wide uppercase shadow-[4px_4px_0_#17130f] hover:bg-poster-yellow focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    Try again
                  </button>
                </div>
              )}
              {load.status === "ready" && (
                <div>
                  {parseErrors.length > 0 && (
                    <div
                      role="alert"
                      className="relative mb-4 -rotate-[0.3deg] border-[3px] border-poster-ink bg-poster-yellow px-5 py-4 shadow-[6px_6px_0_rgba(0,0,0,0.4)]"
                    >
                      <p className="font-black tracking-wide uppercase">
                        This screen has render errors:
                      </p>
                      <ul className="mt-1 list-disc pl-5 text-[13px] font-bold">
                        {parseErrors.map((e, i) => (
                          <li key={i} className="break-words">
                            {e}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {load.search ? (
                    <SearchResults data={load.search} onOpenBounty={openBountyResult} />
                  ) : (
                    <ThemeProvider mode="light" lightTheme={posterLightTheme}>
                      {/* .radar-screen scopes the poster-sheet surface rules in globals.css */}
                      <div className="radar-screen">
                        <Renderer
                          response={load.program}
                          library={library}
                          onError={(errors) =>
                            setParseErrors(errors.map((e) => `${e.code}: ${e.message}`))
                          }
                        />
                      </div>
                    </ThemeProvider>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Footer strip pasted under the wall. */}
          <p className="poster-sheet-bright mt-6 -rotate-[0.3deg] border-[3px] border-poster-ink px-4 py-2.5 text-[12.5px] font-bold shadow-[5px_5px_0_rgba(0,0,0,0.4)]">
            These screens run without an OpenUI API key — the data is live from make.fun. The
            Chat tab needs THESYS_API_KEY, which rohan creates himself.
          </p>
        </div>
      </div>
      {moreBelow && (
        <p
          aria-hidden
          className="poster-sheet-bright pointer-events-none absolute bottom-3 left-5 z-20 -rotate-1 border-[3px] border-poster-ink px-3.5 py-1.5 text-[12.5px] font-black tracking-wide uppercase shadow-[5px_5px_0_rgba(0,0,0,0.42)] sm:left-8"
        >
          ↓ Scroll — more of the wall below
        </p>
      )}
    </div>
  );
}

function money(value: number): string {
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Search results poster: bounty matches (tap one to see who entered) and
 * maker cards from live profile lookups, both sections when both match.
 * Nothing matched is stated honestly, with what to try instead.
 */
function SearchResults({
  data,
  onOpenBounty,
}: {
  data: SearchData;
  onOpenBounty: (slug: string, title: string, el: Element) => void;
}) {
  const { query: q, bounties, makers, maker_note: makerNote } = data;
  if (bounties.length === 0 && makers.length === 0) {
    return (
      <section className="poster-sheet torn-section poster-shadow-sm relative -rotate-[0.25deg] px-6 py-5">
        <span aria-hidden className="poster-tape -top-3 right-6 w-[130px] rotate-5" />
        <h3 className="font-display text-[27px] leading-none uppercase">Not on the wall</h3>
        <p className="mt-3 max-w-2xl text-[14px] leading-snug font-bold">
          No bounty or maker matches “{q}”.{makerNote ? ` ${makerNote}` : ""} Check the spelling,
          try a shorter word (e.g. “soccer”), a full maker handle (e.g. “europa-nova”), or tap a
          preset question on the left.
        </p>
        <p className="radar-source-line">Source: make.fun public API</p>
      </section>
    );
  }
  return (
    <section className="poster-sheet torn-section poster-shadow-sm relative -rotate-[0.25deg] px-6 pt-3 pb-4">
      <span aria-hidden className="poster-tape -top-3 right-6 w-[130px] rotate-5" />
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 border-b-[6px] border-poster-ink pb-1.5">
        <h3 className="font-display text-[27px] leading-none uppercase">Search: “{q}”</h3>
        <p className="text-[12.5px] font-bold text-[rgba(23,19,15,0.78)]">
          {bounties.length
            ? `${bounties.length} open ${bounties.length === 1 ? "bounty" : "bounties"} of ${data.open_count} searched`
            : `No open bounty of ${data.open_count} searched`}
        </p>
      </div>

      {bounties.length > 0 && (
        <div className="radar-table-wrap">
          <table className="radar-table">
            <thead>
              <tr>
                <th>Bounty</th>
                <th>Category</th>
                <th className="radar-num">Prize</th>
                <th>Deadline (WIB)</th>
                <th className="radar-num">Entries</th>
                <th aria-label="make.fun link" />
              </tr>
            </thead>
            <tbody>
              <tr className="radar-band">
                <td colSpan={6}>Bounties matching “{q}” — tap one to see who entered</td>
              </tr>
              {bounties.map((b) => (
                <tr key={b.slug}>
                  <td>
                    <button
                      type="button"
                      className="radar-result-btn"
                      onClick={(event) => onOpenBounty(b.slug, b.title, event.currentTarget)}
                    >
                      {b.title}
                    </button>
                  </td>
                  <td className="radar-cat">{b.category || "—"}</td>
                  <td className="radar-num">{money(b.reward_usd)}</td>
                  <td>{b.deadline_wib}</td>
                  <td className="radar-num">{b.submissions.toLocaleString("en-US")}</td>
                  <td>
                    <a
                      className="radar-extlink"
                      href={`https://make.fun/bounty/${encodeURIComponent(b.slug)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      make.fun ↗
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(makers.length > 0 || makerNote) && (
        <>
          <p className="mt-4 text-[13px] font-black tracking-wide uppercase">
            Makers matching “{q}”
          </p>
          {makers.map((profile) => {
            const r = profile.record;
            const prize =
              r.prize_usd === null ? "prize total not shown" : `${money(r.prize_usd)} won`;
            return (
              <div key={profile.handle} className="radar-maker-card">
                <h4 className="font-display text-[18px] leading-none uppercase">
                  @{profile.handle}
                </h4>
                <p className="mt-1.5 text-[13px] font-bold">
                  {r.competitions_entered} entered, {r.competitions_placed} placed,{" "}
                  {r.competitions_won} wins, {prize} · live profile
                </p>
                <div className="radar-table-wrap">
                  <table className="radar-table">
                    <thead>
                      <tr>
                        <th>Bounty</th>
                        <th>Entry</th>
                        <th>Rank</th>
                        <th className="radar-num">Prize</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="radar-band">
                        <td colSpan={4}>Latest entries</td>
                      </tr>
                      {profile.solutions.slice(0, 4).map((s) => (
                        <tr key={s.submission_id}>
                          <td className="font-black">{s.competition_title}</td>
                          <td>{s.title}</td>
                          <td>{s.placement === null ? "Not final" : `#${s.placement}`}</td>
                          <td className="radar-num">
                            {s.prize_usd === null ? "—" : money(s.prize_usd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-[12.5px] font-bold">
                  <a
                    className="radar-extlink"
                    href={`https://make.fun/u/${encodeURIComponent(profile.handle)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open @{profile.handle} on make.fun ↗
                  </a>
                </p>
              </div>
            );
          })}
          {makerNote && <p className="mt-2 text-[12.5px] font-bold">{makerNote}</p>}
        </>
      )}
      <p className="radar-source-line">Source: make.fun public API</p>
    </section>
  );
}
