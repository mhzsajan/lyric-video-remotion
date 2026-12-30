// background.js -- the animated background layer: plan + per-frame state.
//
// PURE: no React and no DOM, so node can test every number without a browser.
// Background.jsx renders what backgroundAt() returns, the same way
// LyricOverlay.jsx renders what wordState()/letterState()/cueStyle() return.
//
// WHERE THE IDEAS COME FROM, AND WHY THEY ARE NOT IMPORTED
// ----------------------------------------------------------
// The mechanics are taken from the open-source web animation libraries:
//
//   affectUI          motion/grid-background.tsx  (drifting fine line grid,
//                                                  radial edge fade)
//   Magic UI           animated-grid-pattern, grid-pattern, dot-pattern,
//                       flickering-grid, particles, meteors, light-rays
//   React Bits        DotGrid, DotField, GridMotion, FloatingLines, LineWaves,
//                       Waves, SoftAurora, Beams, SideRays, Particles
//
// Those components are driven by requestAnimationFrame, WebGL shaders and
// scroll, and several import the `motion` runtime. A video render has to be a
// pure function of the FRAME number: same frame -> same pixels, every time,
// byte-identical across re-renders. So the mechanics are reimplemented here
// with plain CSS gradients, SVG polylines and seeded numbers, and `t` (seconds,
// derived from useCurrentFrame()/fps) is the only clock.
//
// ADD / SCREEN SAFETY
// ---------------------
// The mp4 is white-on-BLACK and keyed in Videosync2 with Add or Screen, so the
// background is not "behind" the lyrics in the usual sense -- every lit pixel
// is ADDED on top of the camera feed. That is why:
//
//   - every element is sparse light on #000000 (lines, dots, soft gradients);
//   - there is no filled panel and no full-frame blur filter;
//   - `EDGE_MASK` fades the whole layer to exactly 0 before it reaches the
//     frame corners, which is what scripts/check_output.py samples to prove
//     the plate is still keyable;
//   - every style is randomised from a seed, so two songs do not look alike
//     and the same song always renders the same video.

import { hashString, seededRandom, PALETTE } from "./animations.js";

export const BG_STYLES = ["grid", "dots", "stars", "aurora", "beams", "waves"];
export const BG_MODES = ["none", ...BG_STYLES, "auto"];

/** Upper bound on --bg-intensity. Above this the background fights the text. */
export const BG_INTENSITY_MAX = 0.5;
export const BG_INTENSITY_DEFAULT = 0.15;

/** Cues per background style before the shuffled deck deals the next one. */
export const BG_BLOCK_DEFAULT = 8;

/**
 * Radial mask that takes the layer to fully transparent before the corners.
 *
 * Geometry matters: an ellipse of 62% of the frame, centred at (50%, 42%),
 * has the corner (0, 0) at ((960/1190)^2 + (454/670)^2) = 1.11 > 1, so the
 * mask is 0 there. With an ellipse big enough to touch the corner the mask
 * still leaves alpha at the edges and the Add/Screen blend lifts the whole
 * rectangle -- the exact grey plate this pipeline avoids.
 */
export const EDGE_MASK =
  "radial-gradient(ellipse 62% 62% at 50% 42%, #000 32%, rgba(0,0,0,0) 100%)";

const TAU = Math.PI * 2;

const clamp = (lo, x, hi) => Math.min(Math.max(x, lo), hi);
const clamp01 = (x) => clamp(0, x, 1);
const mod = (x, m) => ((x % m) + m) % m;

/** "auto" / "random" / "mix" all mean the shuffled deck; null = unknown. */
export function normalizeBgMode(v) {
  const s = String(v ?? "none").trim().toLowerCase();
  if (!s || s === "none" || s === "off") return "none";
  if (s === "auto" || s === "random" || s === "mix") return "auto";
  return BG_STYLES.includes(s) ? s : null;
}

/** Expand #abc -> #aabbcc, lowercase. Returns null for anything not a hex. */
export function normalizeHex(v) {
  const s = String(v ?? "").trim();
  const m = s.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
  if (!m) return null;
  let h = m[1].toLowerCase();
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return "#" + h;
}

/** "auto" or a validated hex colour, null = invalid. */
export function normalizeBgColor(v) {
  const s = String(v ?? "auto").trim().toLowerCase();
  if (!s || s === "auto") return "auto";
  return normalizeHex(s);
}

export function clampBgIntensity(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return BG_INTENSITY_DEFAULT;
  return clamp(0, n, BG_INTENSITY_MAX);
}

/** "#FF2D2D" -> [255, 45, 45] (3-digit hex accepted). */
export function hexToRgb(hex) {
  const h = normalizeHex(hex) || "#ffffff";
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
}

/** rgba() string from a hex colour and an alpha in 0..1. */
export function rgba(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp01(Number(alpha) || 0).toFixed(3)})`;
}

/**
 * Shuffle the styles so no two neighbours share a style, including the wrap
 * from the last back to the first. Same deck idea as mix.js: retry the
 * shuffle instead of repairing one, so the deck never drops a style.
 */
function shuffleDeck(rnd) {
  const alternates = (list) => {
    for (let i = 0; i < list.length; i++) {
      if (list[i] === list[(i + 1) % list.length]) return false;
    }
    return true;
  };
  for (let attempt = 0; attempt < 200; attempt++) {
    const d = BG_STYLES.slice();
    for (let i = d.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = d[i];
      d[i] = d[j];
      d[j] = t;
    }
    if (alternates(d)) return d;
  }
  return BG_STYLES.slice();
}

/**
 * Plan for a whole song: one background style per cue.
 *
 *   mode "none"   every cue gets "none"
 *   mode <style>  every cue gets that one style
 *   mode "auto"   a seeded shuffled deck of all six styles, one per block of
 *                   `block` cues (the whole deck is dealt before any style
 *                   repeats, and neighbours never repeat)
 *
 * @returns {Array<{style: string, block: number}>}
 */
export function buildBackgroundPlan({ seed = "song", cueCount = 0, block = BG_BLOCK_DEFAULT, mode = "auto" } = {}) {
  const n = Math.max(0, Math.floor(Number(cueCount) || 0));
  const m = normalizeBgMode(mode) ?? "none";
  if (!n) return [];
  if (m === "none") return Array.from({ length: n }, () => ({ style: "none", block: 0 }));
  if (m !== "auto") return Array.from({ length: n }, () => ({ style: m, block: 0 }));

  const per = Math.max(1, Math.floor(Number(block) || BG_BLOCK_DEFAULT));
  const rnd = seededRandom(hashString("bgplan:" + String(seed)));
  const deck = shuffleDeck(rnd);
  return Array.from({ length: n }, (_, i) => {
    const b = Math.floor(i / per);
    return { style: deck[b % deck.length], block: b };
  });
}

/** Compressed human-readable plan for the render log (like describePlan). */
export function describeBackgroundPlan(plan) {
  const out = [];
  if (!plan || !plan.length) return out;
  let start = 0;
  for (let i = 1; i <= plan.length; i++) {
    if (i === plan.length || plan[i].style !== plan[start].style) {
      const a = start + 1;
      const b = i;
      out.push((a === b ? "cue " : "cues ") + a + "-" + b + "  " + plan[start].style);
      start = i;
    }
  }
  return out;
}

/** Beat-synced swell: 1 on the beat, 0 half-way between beats, 0.5 without BPM. */
export function beatPulse(t, bpm = 0, beatOffset = 0) {
  const hz = Number(bpm) > 0 ? Number(bpm) / 60 : 0;
  if (!hz) return 0.5;
  const beat = (Number(t) - Number(beatOffset || 0)) * hz;
  return 0.5 + 0.5 * Math.cos(beat * TAU);
}

const WARM = PALETTE.filter((c) => c !== "#0A84FF"); // no green exists; drop blue for warmth

/**
 * Per-frame background state for one style.
 *
 * @param {string} style  one of BG_STYLES (anything else -> {style:"none"})
 * @param {number} t      seconds
 * @param {object} [opts]
 * @param {string} [opts.seed]       song seed (the title)
 * @param {number} [opts.blockIndex] which block/deck deal this cue is in
 * @param {number} [opts.intensity]  0..0.5 (clamped)
 * @param {string} [opts.color]      "auto" | "#rrggbb"
 * @param {number} [opts.bpm]        song tempo; 0 = fixed timers
 * @param {number} [opts.beatOffset] seconds to the first beat
 * @param {number} [opts.energy]     0..1 loudness envelope (0.5 neutral)
 * @param {number} [opts.width]      frame width in px (for wave sampling)
 * @param {number} [opts.height]     frame height in px
 */
export function backgroundAt(style, t, opts = {}) {
  if (!BG_STYLES.includes(style)) return { style: "none" };

  const seconds = Number.isFinite(Number(t)) ? Number(t) : 0;
  const intensity = clampBgIntensity(opts.intensity ?? BG_INTENSITY_DEFAULT);
  const seedText = String(opts.seed ?? "song");
  const blockIndex = Math.floor(Number(opts.blockIndex) || 0);
  const rnd = seededRandom(hashString(`bg:${seedText}:${style}:${blockIndex}`));
  const colorOpt = normalizeBgColor(opts.color ?? "auto");
  const fixedColor = colorOpt && colorOpt !== "auto" ? colorOpt : null;
  const width = Number(opts.width) > 0 ? Number(opts.width) : 1920;
  const height = Number(opts.height) > 0 ? Number(opts.height) : 1080;

  const pulse = beatPulse(seconds, opts.bpm, opts.beatOffset);
  const energy = clamp01(opts.energy === undefined ? 0.5 : Number(opts.energy) || 0);
  // 0.8..1.2: a gentle breathing with the beat and the loudness of the section.
  const boost = (0.8 + 0.2 * pulse) * (0.8 + 0.4 * energy);

  if (style === "grid") {
    const cell = 56 + Math.floor(rnd() * 29); // 56..84 px
    const speed = 4 + rnd() * 5; // px per second
    const lineAlpha = clamp(0, (0.06 + intensity * 0.55) * boost, 0.6);
    const color = fixedColor || "#FFFFFF";
    return {
      style,
      cell,
      color,
      line: rgba(color, lineAlpha),
      // One cell per loop, diagonal drift, exactly like affectUI's grid.
      position: [mod(seconds * speed, cell), mod(seconds * speed * 0.6, cell)],
      glow: {
        x: 32 + rnd() * 36,
        y: 18 + rnd() * 26,
        alpha: clamp(0, lineAlpha * (0.55 + 0.45 * pulse), 0.5),
      },
    };
  }

  if (style === "dots") {
    const count = 40 + Math.floor(rnd() * 24); // 40..63 dots
    const dots = [];
    for (let i = 0; i < count; i++) {
      const bx = 4 + rnd() * 92;
      const by = 4 + rnd() * 62; // upper ~2/3: lower 30% is hidden on stage
      const size = 2 + rnd() * 4;
      const speed = 0.25 + rnd() * 0.55;
      const phase = rnd() * TAU;
      const drift = 1.2 + rnd() * 2.8;
      const twinkle = 0.5 + 0.5 * Math.sin(seconds * speed * 2 + phase);
      const alpha = clamp(0, (0.25 + intensity * 2.2) * (0.35 + 0.65 * twinkle) * boost, 0.9);
      // Sparse warm accents, white is the default just like the text layer.
      const color = fixedColor || (rnd() < 0.18 ? WARM[Math.floor(rnd() * WARM.length)] : "#FFFFFF");
      dots.push({
        x: bx + Math.sin(seconds * speed + phase) * drift,
        y: by + Math.cos(seconds * speed * 0.8 + phase) * drift,
        size,
        alpha,
        color,
      });
    }
    return { style, dots };
  }

  if (style === "stars") {
    const count = 48 + Math.floor(rnd() * 24); // 48..71 stars
    const stars = [];
    for (let i = 0; i < count; i++) {
      const bx = rnd() * 100;
      const by = rnd() * 68;
      const driftX = 0.5 + rnd() * 1.5; // % per second, slow diagonal drift
      const driftY = 0.15 + rnd() * 0.45;
      const size = 1.5 + rnd() * 2.6;
      const rate = 0.5 + rnd() * 1.2;
      const phase = rnd() * TAU;
      const twinkle = 0.5 + 0.5 * Math.sin(seconds * rate * 2 + phase);
      const alpha = clamp(0, (0.3 + intensity * 2.0) * (0.3 + 0.7 * twinkle) * boost, 0.9);
      const color = fixedColor || (rnd() < 0.14 ? WARM[Math.floor(rnd() * WARM.length)] : "#FFFFFF");
      stars.push({
        x: mod(bx + seconds * driftX, 100),
        y: mod(by + seconds * driftY, 68),
        size,
        alpha,
        color,
      });
    }
    // One occasional shooting star, seeded: a short bright streak every 5-8 s.
    const period = 5 + rnd() * 3;
    const phase0 = rnd() * period;
    const age = mod(seconds + phase0, period);
    const life = 0.9;
    const metX0 = 20 + rnd() * 60;
    const metY0 = 6 + rnd() * 18;
    const metLen = 120 + rnd() * 140;
    const meteor =
      age < life
        ? {
            x: metX0 + (age / life) * 18,
            y: metY0 + (age / life) * 12,
            length: metLen,
            alpha: clamp(0, Math.sin((age / life) * Math.PI) * (0.45 + intensity * 2.0), 0.95),
            color: fixedColor || "#FFFFFF",
          }
        : null;
    return { style, stars, meteor };
  }

  if (style === "aurora") {
    const count = 3 + Math.floor(rnd() * 2); // 3..4 soft blobs
    const blobs = [];
    for (let i = 0; i < count; i++) {
      const color =
        fixedColor || (i === 0 ? "#FFFFFF" : WARM[Math.floor(rnd() * WARM.length)]);
      const cx0 = 22 + rnd() * 56;
      const cy0 = 14 + rnd() * 34;
      const driftX = 8 + rnd() * 10;
      const driftY = 6 + rnd() * 8;
      const rateX = 0.07 + rnd() * 0.08;
      const rateY = 0.06 + rnd() * 0.07;
      const phase = rnd() * TAU;
      const w = 42 + rnd() * 26; // vw
      const h = 38 + rnd() * 24; // vh
      const breathe = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(seconds * 0.22 + phase));
      const alpha = clamp(0, (0.04 + intensity * 0.6) * breathe * boost, 0.35);
      blobs.push({
        x: cx0 + Math.sin(seconds * rateX + phase) * driftX,
        y: cy0 + Math.cos(seconds * rateY + phase) * driftY,
        w,
        h,
        color,
        alpha,
      });
    }
    return { style, blobs };
  }

  if (style === "beams") {
    const count = 2 + Math.floor(rnd() * 3); // 2..4 light beams
    const beams = [];
    for (let i = 0; i < count; i++) {
      const color =
        fixedColor || (rnd() < 0.3 ? WARM[Math.floor(rnd() * WARM.length)] : "#FFFFFF");
      const x0 = 10 + rnd() * 80;
      const sweep = 4 + rnd() * 5;
      const angle = -22 + rnd() * 44; // deg from straight down
      const width = 90 + rnd() * 150; // px
      const rate = 0.1 + rnd() * 0.12;
      const phase = rnd() * TAU;
      const flicker = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(seconds * 0.25 + phase));
      const alpha = clamp(0, (0.05 + intensity * 0.5) * flicker * boost, 0.4);
      beams.push({
        x: x0 + Math.sin(seconds * rate + phase) * sweep,
        angle,
        width,
        color,
        alpha,
      });
    }
    return { style, beams };
  }

  // waves: thin drifting sine polylines, sampled across the frame width.
  const count = 4 + Math.floor(rnd() * 3); // 4..6 lines
  const lines = [];
  const step = 40;
  for (let i = 0; i < count; i++) {
    const color = fixedColor || (rnd() < 0.2 ? WARM[Math.floor(rnd() * WARM.length)] : "#FFFFFF");
    const baseY = (12 + rnd() * 52) * (height / 100); // % of frame height
    const amp = 8 + rnd() * 22; // px
    const wavelength = 260 + rnd() * 260; // px
    const speed = 18 + rnd() * 28; // px per second
    const phase = rnd() * TAU;
    const strokeWidth = 1 + rnd() * 2;
    const alpha = clamp(0, (0.06 + intensity * 0.55) * (0.55 + 0.45 * pulse) * boost, 0.5);
    const pts = [];
    for (let x = -40; x <= width + 40; x += step) {
      const y =
        baseY +
        Math.sin(((x + seconds * speed) / wavelength) * TAU + phase) * amp +
        Math.sin(((x * 0.7 + seconds * speed * 0.5) / wavelength) * TAU + phase * 1.7) * amp * 0.35;
      pts.push(x.toFixed(1) + "," + y.toFixed(1));
    }
    lines.push({ points: pts.join(" "), color, alpha, strokeWidth });
  }
  return { style: "waves", lines, width, height };
}

export default backgroundAt;
