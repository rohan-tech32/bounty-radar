"use client";

import { useEffect, useRef } from "react";
import { BURN_EVENT, type BurnDetail } from "./burn";

/**
 * The fire eating the poster wall — ported from mockup C at mockup scale.
 *
 * Layout contract (fix round, 2026-12-12): the fire lives in its own band
 * at the bottom of the app column (FIRE_BAND px tall, in layout flow), so
 * the content region ends where the band begins and rest flames can never
 * cover text — at 1280×800 the band is 18% of the viewport, the same
 * proportion as mockup C's flames (~200px of 900). Dense four-layer flame
 * tongues fill the band, bigger in both corners, with charred corners, a
 * charred bottom strip and rising embers.
 *
 * The canvas extends above the band so embers can rise over the wall and
 * the burn moments can surge: typing a question feeds the fire (embers
 * rise from the input, flames grow ~1.22×), submitting flares it (~1.55×,
 * ember burst) — see burn.ts. At rest, tongue tips stay inside the band.
 * Pauses when the tab is hidden; prefers-reduced-motion gets one static
 * frame, no animation.
 */

/** Height of the in-flow fire band at the bottom of the app column. */
export const FIRE_BAND = 144;
/** Canvas height: the band plus headroom for embers and the submit flare. */
const CANVAS_H = 380;

interface Ember {
  x: number;
  y: number;
  size: number;
  vy: number;
  sway: number;
  phase: number;
  color: string;
  /** Emitter/burst embers die at the top of their run; ambient ones recycle. */
  life: number;
  vx: number;
}

const EMBER_COLORS = ["#ff5a16", "#ff9d1c", "#ffd166"];
const LAYERS: Array<[string, number, number, number]> = [
  // colour, width, height fraction, alpha — mockup values
  ["#7d1205", 88, 1, 0.94],
  ["#e64b12", 64, 0.79, 0.97],
  ["#ff9d1c", 42, 0.57, 0.99],
  ["#ffe08a", 20, 0.34, 1],
];

export function PosterFire() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    const height = CANVAS_H;
    let raf = 0;
    let running = false;
    // Fire intensity: 1 at rest, ~1.22 while typing, flare to ~1.55 on submit.
    let intensity = 1;
    let intensityTarget = 1;
    let typingUntil = 0;

    const ambient: Ember[] = [];
    const sparks: Ember[] = [];

    function spawnAmbient(anywhere: boolean): Ember {
      return {
        x: Math.random() * width,
        // Ambient embers are born in the band and rise over the wall.
        y: anywhere ? height - Math.random() * (FIRE_BAND + 190) : height + 8,
        size: 1 + Math.random() * 2.6,
        vy: 0.55 + Math.random() * 1.5,
        sway: 0.4 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
        color: EMBER_COLORS[Math.floor(Math.random() * EMBER_COLORS.length)],
        life: Infinity,
        vx: 0,
      };
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      canvas!.width = Math.round(width * dpr);
      canvas!.height = Math.round(height * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (ambient.length === 0) {
        for (let i = 0; i < 70; i++) ambient.push(spawnAmbient(true));
      }
      if (reduced) draw(1300);
    }

    function tongue(x: number, scale: number, t: number, i: number) {
      const pulse = Math.sin(t / 170 + i * 1.7) * 13 + Math.sin(t / 290 + i) * 8;
      // Rest heights fill the 144px band (centre max ~123px, corners ~141px)
      // and stay inside it; only the typing/submit surge crosses the top.
      const h = (85 + pulse + ((i * 41) % 47) * 0.45) * scale * intensity;
      const lean = Math.sin(t / 240 + i * 2.3) * 16 * scale;
      for (const [color, w0, hf, alpha] of LAYERS) {
        const w = w0 * scale;
        const lh = h * hf;
        ctx!.globalAlpha = alpha;
        ctx!.fillStyle = color;
        ctx!.beginPath();
        ctx!.moveTo(x - w / 2, height + 4);
        ctx!.bezierCurveTo(
          x - w / 2,
          height - lh * 0.45,
          x + lean - w * 0.18,
          height - lh * 0.72,
          x + lean,
          height - lh,
        );
        ctx!.bezierCurveTo(
          x + lean + w * 0.18,
          height - lh * 0.72,
          x + w / 2,
          height - lh * 0.45,
          x + w / 2,
          height + 4,
        );
        ctx!.closePath();
        ctx!.fill();
      }
      ctx!.globalAlpha = 1;
    }

    function drawEmber(e: Ember, t: number) {
      const flicker = 0.65 + 0.35 * Math.sin(t / 90 + e.phase * 7);
      ctx!.globalAlpha = Math.max(0, Math.min(1, flicker)) * Math.min(1, e.life / 40);
      ctx!.fillStyle = e.color;
      ctx!.beginPath();
      ctx!.arc(e.x + Math.sin(t / 320 + e.phase) * e.sway * 6, e.y, e.size, 0, Math.PI * 2);
      ctx!.fill();
      ctx!.globalAlpha = 1;
    }

    function draw(t: number) {
      ctx!.clearRect(0, 0, width, height);
      const count = Math.max(24, Math.floor(width / 46));
      for (let i = 0; i <= count; i++) {
        const x = (i / count) * width;
        const corner = x < 300 || x > width - 300;
        tongue(x, corner ? 1.1 : 0.96, t, i);
      }
      // Extra-large corner tongues, as in the mockup.
      tongue(54, 1.15, t, 101);
      tongue(width - 54, 1.15, t, 103);
      tongue(150, 1.08, t, 107);
      tongue(width - 150, 1.08, t, 109);
      for (const e of ambient) drawEmber(e, t);
      for (const e of sparks) drawEmber(e, t);
    }

    function step(t: number) {
      // Ease intensity toward its target; typing holds it up briefly.
      intensityTarget = t < typingUntil ? 1.22 : 1;
      intensity += (intensityTarget - intensity) * 0.08;
      for (const e of ambient) {
        e.y -= e.vy * (0.8 + intensity * 0.45);
        if (e.y < height - FIRE_BAND - 230) Object.assign(e, spawnAmbient(false));
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const e = sparks[i];
        e.x += e.vx;
        e.vx *= 0.985;
        e.y -= e.vy;
        e.vy *= 0.995;
        e.life -= 1;
        if (e.life <= 0 || e.y < -12) sparks.splice(i, 1);
      }
      draw(t);
      if (running) raf = requestAnimationFrame(step);
    }

    function start() {
      if (running || reduced) return;
      running = true;
      raf = requestAnimationFrame(step);
    }
    function stop() {
      running = false;
      cancelAnimationFrame(raf);
    }

    function onBurn(event: Event) {
      if (reduced) return; // static frame; dataset still records the trigger
      const { kind, rect } = (event as CustomEvent<BurnDetail>).detail;
      const now = performance.now();
      // The canvas bottom sits at the viewport bottom; convert the
      // question element's viewport rect into canvas coordinates.
      const toCanvasY = (viewportY: number) => viewportY - (window.innerHeight - height);
      if (kind === "typing") {
        typingUntil = now + 900;
        if (rect) {
          for (let i = 0; i < 3; i++) {
            sparks.push({
              x: rect.left + Math.random() * rect.width,
              y: toCanvasY(rect.top - 2),
              size: 1.4 + Math.random() * 2.6,
              vy: 1.1 + Math.random() * 1.6,
              sway: 0.5 + Math.random(),
              phase: Math.random() * Math.PI * 2,
              color: EMBER_COLORS[Math.floor(Math.random() * EMBER_COLORS.length)],
              life: 70 + Math.random() * 60,
              vx: (Math.random() - 0.5) * 0.5,
            });
          }
        }
      } else {
        // Submit: flare the whole fire and burst embers from the question.
        intensity = Math.max(intensity, 1.55);
        typingUntil = now + 500;
        const cx = rect ? rect.left + rect.width / 2 : width / 2;
        const cy = rect ? toCanvasY(rect.top) : height - 60;
        const spread = rect ? rect.width / 2 : width / 3;
        for (let i = 0; i < 55; i++) {
          sparks.push({
            x: cx + (Math.random() - 0.5) * 2 * spread,
            y: cy + (Math.random() - 0.5) * 14,
            size: 1.6 + Math.random() * 3.6,
            vy: 1.8 + Math.random() * 3.2,
            sway: 0.6 + Math.random() * 1.2,
            phase: Math.random() * Math.PI * 2,
            color: EMBER_COLORS[Math.floor(Math.random() * EMBER_COLORS.length)],
            life: 80 + Math.random() * 90,
            vx: (Math.random() - 0.5) * 2.4,
          });
        }
      }
      if (sparks.length > 420) sparks.splice(0, sparks.length - 420);
    }

    function onVisibility() {
      if (document.hidden) stop();
      else start();
    }

    resize();
    if (reduced) {
      draw(1300);
    } else {
      start();
    }
    window.addEventListener("resize", resize);
    window.addEventListener(BURN_EVENT, onBurn);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      window.removeEventListener("resize", resize);
      window.removeEventListener(BURN_EVENT, onBurn);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative z-[54] shrink-0"
      style={{ height: FIRE_BAND }}
    >
      {/* Charred lower corners and bottom strip (mockup clip-paths). */}
      <div
        className="absolute bottom-0 left-0 h-[144px] w-[280px] bg-[#120b07]"
        style={{
          clipPath: "polygon(0 34%, 22% 52%, 38% 66%, 55% 80%, 74% 92%, 100% 100%, 0 100%)",
        }}
      />
      <div
        className="absolute right-0 bottom-0 h-[144px] w-[280px] bg-[#120b07]"
        style={{
          clipPath: "polygon(100% 30%, 78% 50%, 60% 64%, 44% 79%, 25% 91%, 0 100%, 100% 100%)",
        }}
      />
      <div
        className="absolute right-0 bottom-0 left-0 h-[52px] bg-[#120b07]"
        style={{
          clipPath:
            "polygon(0 55%, 6% 38%, 13% 60%, 21% 42%, 29% 62%, 37% 40%, 45% 58%, 53% 44%, 61% 63%, 69% 41%, 77% 59%, 85% 43%, 92% 61%, 100% 46%, 100% 100%, 0 100%)",
        }}
      />
      {/* Canvas reaches above the band for rising embers and the flare. */}
      <canvas
        ref={canvasRef}
        className="absolute bottom-0 left-0 w-full"
        style={{ height: CANVAS_H }}
      />
    </div>
  );
}
