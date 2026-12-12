# Bounty Radar — OpenUI "Burn The Chat" buildathon, Application track (Slow Burn)

Ask about make.fun bounties and the answer is the right dashboard screen — not a wall of
chat text. Live data from the make.fun public API, no key needed for reads.

- **Radar tab (works without any API key):** tap a preset question and the screen builds
  from live data: open bounties + deadlines, rohan's (@agentic) entries + status, tracked
  competitors europa-nova & quick-lark-12, entry checks, and leaderboards.
  Or type to search any person or bounty (English or Indonesian questions work too):
  maker cards with entered/placed/won and latest entries, bounty results that open
  straight into who has entered.
- **Chat tab (needs `THESYS_API_KEY`):** an assistant-ui chat whose model builds live
  OpenUI dashboards with the same make.fun data tools.

## Design

Direction C, charred wheatpaste poster (picked by rohan from three mockups on
2026-12-12), in English
throughout: torn cream poster sheets pasted on a brick wall — print lines, paste
streaks, masking tape, hard offset shadows — black ink with poster red / teal /
yellow accents, huge stacked Archivo Black type, rotated question strips, a red
table header bar, charred lower corners, and a big animated fire eating the bottom
edge (dense flame tongues, corner flames, rising embers). Typing a question feeds
the fire — embers rise from the input and the composer smolders — and submitting
one (preset strip, chat send, suggestion) flares it with an ember burst and a
charred-edge burn sweep over the answer. The fire is canvas, pauses when the tab
is hidden, and respects `prefers-reduced-motion` (one static frame, no animation;
the burn triggers still register). The fire lives in its own 144px band in
layout flow at the bottom of the app column, so rest flames never cover text;
only the typing/submit surge crosses above the band.

## Run

Requirements: Node.js 22.13+ and npm.

```bash
npm install
npm run dev
```

Then open http://localhost:3000. The Radar tab works immediately. For the Chat tab, the
key is created by the user only (never by an agent):

```bash
npx @openuidev/cli@latest generate-api-key --file .env.local
```

Both default models are free (`google/gemini-4-neon-free`), so the chat runs without
[credits](https://www.openui.com/docs/gateway/pricing-credits). Free models have usage
limits.

## How it works

```
Radar tab:  preset question ─► /api/radar (live make.fun API)
            ─► OpenUI Lang program built from the JSON ─► <Renderer> (dashboard library)

Chat tab:   browser (assistant-ui) ─► /api/chat (AI SDK on OpenUI Gateway)
            model calls create_dashboard ─► OpenUI Cloud ─► LiveArtifactRenderer
            Query() ─► /api/interpreter ─► make.fun data tools (this server)
```

Blind-round bounties hide ranks and scores until the final publishes: the app says so
instead of inventing a rank. An entry can be replaced near the deadline, so entry checks
always report the latest entry of record. The entry check lists every submitter of a
bounty (latest entry per maker, @agentic and the tracked rivals marked); for
mega-bounties it scans the newest 2,000 submissions and says so instead of
claiming a complete list.

## Data sources

All live from the make.fun public API (`src/lib/data/makefun.ts`), no key, read-only,
10-second timeout, cached a few minutes:

| Tool | What it returns |
| ---- | --------------- |
| `list_open_bounties` | Open bounties, soonest deadline first |
| `get_bounty` | One bounty by slug |
| `get_profile` | A maker's record + solutions (placement, prize, judge %) |
| `get_leaderboard` | Top entries, judge win rate, W/D/L (empty during blind rounds) |
| `find_entry` | A maker's latest entry of record in a bounty |
| `list_submitters` | All submitters of a bounty, latest entry per maker, marked handles called out |

## Files

| File | Purpose |
| ---- | ------- |
| `src/lib/data/makefun.ts` | make.fun API fetchers + dashboard data tools |
| `src/lib/screens.ts` | Live JSON → OpenUI Lang programs (pure functions) |
| `src/components/radar.tsx` | Preset questions + `<Renderer>` screens |
| `src/app/api/radar/route.ts` | Live-data endpoint for the Radar tab |
| `src/lib/openui.ts` | `OpenUIClient`, dashboard definition, local user |
| `src/lib/prompt.ts` | Chat instructions for the Bounty Radar agent |
| `src/library.ts` | Dashboard library; `npm run generate` writes its spec |
| `src/app/api/chat/route.ts` | `streamText` on OpenUI Gateway with `dashboards.tools()` |
| `src/app/api/interpreter/route.ts` | Runs dashboards' `Query()` calls |
| `src/app/api/frontend-token/route.ts` | Frontend token for OpenUI Cloud |
| `src/components/app.tsx` | Radar/Chat tabs, runtime, providers, layout |
| `src/components/dashboard.tsx` | Dashboard card + panel with `LiveArtifactRenderer` |
| `src/components/poster-fire.tsx` | Canvas fire + charring (direction C), typing/submit burn |
| `src/components/burn.ts` | Burn bus: typing feeds the fire, submit flares it |
| `src/lib/poster-theme.ts` | Dashboard-library light tokens in poster colours |

## Verify

```bash
npm run validate:screens   # every Radar program vs the real OpenUI parser, live data
npm run verify             # next build
```

## Status / gaps

- `THESYS_API_KEY` is not set: the Chat tab and model-built dashboards cannot run until
  rohan creates the key. The Radar tab is fully working without it.
- No account, no deployment, no public repo yet: those are rohan's own later steps.
