import {
  fetchBounty,
  fetchEntry,
  fetchLeaderboard,
  fetchOpenBounties,
  fetchProfile,
  fetchSubmitters,
  searchRadar,
} from "../../../lib/data/makefun";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Live make.fun data for the preset Radar screens. No model call, no API key: the browser
// asks here, this route asks the make.fun public API, and the screen renders the answer.
// ?screen=open | mine | tracked | entry&slug=<slug> (all submitters; add &handle=<maker>
// for one maker's latest entry) | board&slug=<slug> | search&q=<person or bounty>
export async function GET(request: Request) {
  const url = new URL(request.url);
  const screen = url.searchParams.get("screen") ?? "";
  const signal = request.signal;
  try {
    if (screen === "open") {
      const data = await fetchOpenBounties(20, signal);
      return Response.json({ screen, source: "make.fun public API", ...data });
    }
    if (screen === "mine") {
      const data = await fetchProfile("agentic", signal);
      return Response.json({ screen, source: "make.fun public API", fetched_at: new Date().toISOString(), profile: data });
    }
    if (screen === "tracked") {
      const [europa, lark] = await Promise.all([
        fetchProfile("europa-nova", signal),
        fetchProfile("quick-lark-12", signal),
      ]);
      return Response.json({
        screen,
        source: "make.fun public API",
        fetched_at: new Date().toISOString(),
        profiles: [europa, lark],
      });
    }
    if (screen === "entry") {
      const slug = url.searchParams.get("slug") ?? "";
      const handle = url.searchParams.get("handle") ?? "";
      if (!slug) {
        return Response.json({ error: "entry needs ?slug=<bounty>" }, { status: 400 });
      }
      if (handle) {
        const data = await fetchEntry(slug, handle, signal);
        return Response.json({ screen, source: "make.fun public API", fetched_at: new Date().toISOString(), ...data });
      }
      // All submitters, latest entry per maker, plus the bounty title for the heading.
      const [bounty, submitters] = await Promise.all([
        fetchBounty(slug, signal),
        fetchSubmitters(slug, signal),
      ]);
      return Response.json({
        screen,
        source: "make.fun public API",
        fetched_at: new Date().toISOString(),
        bounty: { slug: bounty.slug, title: bounty.title, deadline_wib: bounty.deadline_wib },
        submitters,
      });
    }
    if (screen === "board") {
      const slug = url.searchParams.get("slug") ?? "";
      if (!slug) {
        return Response.json({ error: "board needs ?slug=<bounty>" }, { status: 400 });
      }
      const [bounty, board] = await Promise.all([
        fetchBounty(slug, signal),
        fetchLeaderboard(slug, 10, signal),
      ]);
      return Response.json({ screen, source: "make.fun public API", fetched_at: new Date().toISOString(), bounty, board });
    }
    if (screen === "search") {
      const q = url.searchParams.get("q") ?? "";
      if (!q.trim()) {
        return Response.json({ error: "search needs ?q=<person or bounty>" }, { status: 400 });
      }
      const data = await searchRadar(q, signal);
      return Response.json({
        screen,
        source: "make.fun public API",
        fetched_at: new Date().toISOString(),
        ...data,
      });
    }
    return Response.json(
      { error: "Unknown screen. Use ?screen=open | mine | tracked | entry | board | search." },
      { status: 400 },
    );
  } catch (error) {
    // No mock data, ever: a failed fetch is reported as a failure.
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: `make.fun API error: ${message}` }, { status: 502 });
  }
}
