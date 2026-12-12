/**
 * Typed-question routing for the Radar wall, mirroring the standalone test
 * file rohan tried (bounty-radar-test-v3.html): screen keywords in English
 * or Indonesian open their screen; anything else is a search for a person
 * or a bounty, never a dead end. Exact known handles always search, so
 * "europa-nova" shows the maker card instead of the tracked screen.
 */

export type ScreenKind = "open" | "mine" | "tracked" | "entry" | "board";

export const KNOWN_HANDLES = ["agentic", "europa-nova", "quick-lark-12"] as const;

export function routeQuestion(query: string): ScreenKind | null {
  const s = query.toLowerCase();
  if (/europa|quick|lark|rival|lawan|saingan/.test(s)) return "tracked";
  if (
    /who.*enter|entered|submitter|maker|siapa.*(masuk|submit|ikut)|yang sudah masuk|sudah masuk|peserta/.test(
      s,
    )
  )
    return "entry";
  if (/leader|board|rank|top|winner|winning|peringkat|juara|menang|klasemen/.test(s))
    return "board";
  if (/\bmy\b|agentic|mine|entry saya|punyaku|punya saya|saya.*(masuk|ikut|entry)/.test(s))
    return "mine";
  if (/open|deadline|close|soon|bount|buka|tutup|kapan/.test(s)) return "open";
  return null;
}

/** What a typed submit does: a screen, a search, or (empty) nothing but a hint. */
export function routeSubmit(query: string): { kind: "empty" } | { kind: ScreenKind } | { kind: "search" } {
  const q = query.trim();
  if (!q) return { kind: "empty" };
  if ((KNOWN_HANDLES as readonly string[]).includes(q.toLowerCase())) return { kind: "search" };
  const screen = routeQuestion(q);
  return screen ? { kind: screen } : { kind: "search" };
}
