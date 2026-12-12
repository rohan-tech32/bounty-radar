/**
 * The burn bus: typing a question feeds the fire, submitting one flares it.
 *
 * Rohan's requirement (2026-12-12): "ketika seseorang mengetik atau
 * memberikan submit question ada efek animasi terbakar" — when someone types
 * or submits a question there must be a burning animation effect.
 *
 * Callers (preset strips, chat composer listeners) call burnTyping /
 * burnSubmit with the input's bounding rect. The fire canvas
 * (components/poster-fire.tsx) listens for the `radar-burn` event and
 * raises its intensity / spawns embers at the rect. State is mirrored onto
 * <html> dataset (data-burn-state, data-burn-count) so CSS can smolder the
 * composer shell and e2e can assert the effect triggered. The animation is
 * decorative only: it never blocks or delays the answer, and under
 * prefers-reduced-motion the fire stays a static frame while the dataset
 * still records the trigger.
 */

export type BurnKind = "typing" | "submit";

export interface BurnDetail {
  kind: BurnKind;
  /** Viewport rect of the input/strip the question came from, if known. */
  rect: { left: number; top: number; width: number; height: number } | null;
}

export const BURN_EVENT = "radar-burn";

let typingTimer: ReturnType<typeof setTimeout> | null = null;
let flareTimer: ReturnType<typeof setTimeout> | null = null;

function rectOf(el: Element | null | undefined): BurnDetail["rect"] {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

function dispatch(kind: BurnKind, el?: Element | null) {
  const detail: BurnDetail = { kind, rect: rectOf(el) };
  window.dispatchEvent(new CustomEvent<BurnDetail>(BURN_EVENT, { detail }));
}

/** The user is typing a question: embers rise from the input, fire grows. */
export function burnTyping(el?: Element | null) {
  if (typeof window === "undefined") return;
  const root = document.documentElement;
  if (root.dataset.burnState !== "flare") root.dataset.burnState = "typing";
  root.dataset.burnTypingCount = String(Number(root.dataset.burnTypingCount ?? 0) + 1);
  if (typingTimer) clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    if (root.dataset.burnState === "typing") root.dataset.burnState = "idle";
  }, 900);
  dispatch("typing", el);
}

/** A question was submitted: the fire flares and bursts embers. */
export function burnSubmit(el?: Element | null) {
  if (typeof window === "undefined") return;
  const root = document.documentElement;
  root.dataset.burnState = "flare";
  root.dataset.burnCount = String(Number(root.dataset.burnCount ?? 0) + 1);
  if (flareTimer) clearTimeout(flareTimer);
  flareTimer = setTimeout(() => {
    if (root.dataset.burnState === "flare") root.dataset.burnState = "idle";
  }, 1400);
  dispatch("submit", el);
}
