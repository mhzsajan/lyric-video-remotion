// Seeded, deterministic animation selection.
//
// WHY THIS IS SEEDED, NOT Math.random():
// You render this once and then use the file live. If the animation were
// random per render, the same song would come out different every time and
// your show file would stop matching the video. So every cue's style is
// derived from (masterSeed, cueIndex) — stable across renders, machines and
// re-runs, but still varied line to line so it does not feel mechanical.

/** mulberry32 — small, fast, good enough distribution for style picking. */
function seededRandom(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// The original 18 line styles. This is the pool styleFor() draws from when
// there is no UI-motion look, so default renders stay identical.
export const STYLES = [
  "fade",
  "rise",
  "pop",
  "slide-left",
  "slide-right",
  "typewriter",
  "blur-in",
  "zoom-through",
  "glow",
  "bounce",
  "swing",
  "flip",
  "drop",
  "squash",
  "spin",
  "wave",
  "float",
  "mask",
];

// Extra line styles added with the UI-motion redesign. They are available to
// `--style <name>` always, but are only dealt into the automatic pool when
// --ui-motion / --look editorial is on (keep the previous auto output intact).
export const UI_STYLES = ["outline"];
export const ALL_STYLES = [...STYLES, ...UI_STYLES];

/**
 * Pick a style for one cue. Deterministic for a given (seed, index).
 * @param {string} seedText  master seed — usually the song title
 * @param {number} index     cue index
 * @param {string} [force]   pin every cue to one style
 * @param {string[]} [pool]  automatic pool (default: the original STYLES)
 */
export function styleFor(seedText, index, force, pool = STYLES) {
  if (force && ALL_STYLES.includes(force)) return force;
  const list = pool && pool.length ? pool : STYLES;
  const rnd = seededRandom(hashString(String(seedText)) + index * 2654435761);
  return list[Math.floor(rnd() * list.length) % list.length];
}

/** Per-cue jitter so timings are not perfectly uniform frame to frame. */
export function jitterFor(seedText, index) {
  const rnd = seededRandom(hashString("jit:" + seedText) + index * 40503);
  return rnd();
}

/**
 * Deterministic position for one cue in "roam" mode: each line appears at its
 * own spot (measured from the reference video the user loved: positions vary
 * line to line, biased to the upper two-thirds, x anywhere, never the bottom
 * edge). Same seed -> same layout, every render.
 */
export function positionFor(seedText, index) {
  const rnd = seededRandom(hashString("pos:" + seedText) + index * 2246822519);
  // x: width-safe band. The block is CENTERED on this anchor with a
  // maxWidth of 56vw, so an anchor below 28% (or above 72%) can push a
  // full-width line past the frame edge -- "Ritu"'s long chorus lines
  // clipped 100+ px off the left at x=20%. Keeping the anchor in the
  // middle 44% guarantees both edges stay on-screen while scattering the
  // text further across the frame than the old middle 36%.
  const x = 28 + rnd() * 44;          // 28%..72% from left
  // y: keep in the upper/middle safe area. For stage/backdrop use the bottom
  // ~25-30% may be physically hidden (the screen sits high on the stage), so
  // anchors stay high enough that a 1-2 line block does not spill below ~70%
  // of frame height.
  const y = 16 + rnd() * 24;           // 16%..40% from top
  return { x, y };
}

/**
 * Deterministic font-size multiplier in [1-amount, 1+amount].
 *
 * This is the random font size (--size-mode phrase|word). Two things decide
 * how wide it may go:
 *
 *   - It must be NARROW. The point is that a line breathes, not that words
 *     shout at the audience, so amount is clamped to 0.45 (55%..145%). Past
 *     that the small words stop being readable at 1080p and the big ones
 *     collide with the frame edge.
 *   - It must be SEEDED, like every other choice here, so re-rendering the
 *     show file produces the same layout.
 *
 * @param {string} seedText  master seed — usually the song title
 * @param {number} index     cue index
 * @param {number} amount    max deviation from 1.0; 0 means no variation
 * @param {string} [salt]    distinguishes words inside one cue ("w0", "w1"...)
 */
export function sizeFor(seedText, index, amount, salt = "") {
  const a = Math.min(Math.max(Number(amount) || 0, 0), 0.45);
  if (!a) return 1;
  const rnd = seededRandom(
    hashString("size:" + salt + "|" + seedText) + index * 374761393
  );
  // Three buckets -- small / normal / big -- instead of a flat roll around 1.0.
  // A uniform roll spends most of its range near "barely different", which is
  // exactly what reads as "no size variation" on a stage wall. Bucketing makes
  // the contrast obvious: some words clearly big, some clearly small, the rest
  // normal.
  const r = rnd();
  const inside = rnd(); // 0..1 variation inside the bucket
  if (r < 0.3) return 1 - a * (0.85 + inside * 0.4); // small
  if (r < 0.65) return 0.95 + inside * 0.15; // normal
  return 1 + a * (0.85 + inside * 0.4); // big
}

// Bright, readable-on-black palette for lyric overlays (Add/Screen friendly).
// No green (artist request), and orange is never paired with blue in one word
// (enforced in LyricOverlay.jsx).
export const PALETTE = [
  "#FF2D2D", // red
  "#FF8A00", // orange
  "#FFB300", // amber
  "#0A84FF", // blue
  "#FF2D95", // magenta
];

/**
 * Deterministic per-cue color. Returns null when mode is off/unknown so the
 * caller keeps the configured base color.
 * mode: "palette" (curated bright colors) | "hue" (any bright hue) | off
 */
export function colorFor(seedText, index, mode) {
  if (!mode || mode === "off" || mode === "none" || mode === "false") return null;
  const rnd = seededRandom(hashString("col:" + String(seedText)) + index * 1013904223);
  if (mode === "random" || mode === "palette" || mode === "on" || mode === "true") {
    return PALETTE[Math.floor(rnd() * PALETTE.length) % PALETTE.length];
  }
  if (mode === "hue") {
    const h = Math.floor(rnd() * 360);
    return `hsl(${h} 95% 72%)`;
  }
  return null;
}

export { seededRandom, hashString };
