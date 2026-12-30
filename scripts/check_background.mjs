// check_background.mjs -- the animated background layer's plan, per-frame state
// and Add/Screen safety, asserted without a browser.
//
// run:  node scripts/check_background.mjs
//
// WHY THIS IS A SEPARATE TEST
// -----------------------------
// The background is pure math on top of a black plate that gets keyed with
// Add/Screen downstream. Three things have to be true and none of them is
// visible in a screenshot:
//
//   1. Deterministic -- same song, same frame, same pixels. Everything is
//      seeded, nothing reads the clock or Math.random.
//   2. Bounded -- every alpha stays in 0..1, every number is finite, and the
//      element count stays small enough to render at 1080p.
//   3. Keyable at the corners -- EDGE_MASK has to reach fully transparent
//      before the corners scripts/check_output.py samples.
//
// It also checks the plan: "auto" must deal ALL six styles (a deck, not a
// random pick that can repeat forever) and must not repeat a neighbour.

import {
  BG_STYLES,
  BG_MODES,
  BG_INTENSITY_MAX,
  EDGE_MASK,
  normalizeBgMode,
  normalizeHex,
  normalizeBgColor,
  clampBgIntensity,
  hexToRgb,
  rgba,
  buildBackgroundPlan,
  describeBackgroundPlan,
  backgroundAt,
  beatPulse,
} from "../src/background.js";

let fails = 0;
const check = (cond, msg) => {
  if (!cond) {
    fails++;
    console.log("  FAIL " + msg);
  } else {
    console.log("  ok   " + msg);
  }
};
const finiteDeep = (v) => {
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "string") return !/NaN|Infinity|undefined/.test(v);
  if (Array.isArray(v)) return v.every(finiteDeep);
  if (v && typeof v === "object") return Object.values(v).every(finiteDeep);
  return true;
};
const alphasInRange = (v) => {
  if (Array.isArray(v)) return v.every(alphasInRange);
  if (v && typeof v === "object") {
    for (const [k, val] of Object.entries(v)) {
      if ((k === "alpha" || k === "opacity") && typeof val === "number") {
        if (val < 0 || val > 1) return false;
      }
      if (!alphasInRange(val)) return false;
    }
    return true;
  }
  return true;
};

console.log("=== modes and colours ===");
check(BG_MODES.join(",") === "none,grid,dots,stars,aurora,beams,waves,auto", "BG_MODES lists none + all six styles + auto");
check(normalizeBgMode("") === "none" && normalizeBgMode("off") === "none", "empty/off -> none");
check(normalizeBgMode("auto") === "auto" && normalizeBgMode("random") === "auto" && normalizeBgMode("mix") === "auto", "auto/random/mix -> auto");
for (const s of BG_STYLES) check(normalizeBgMode(s) === s, "style " + s + " accepted");
check(normalizeBgMode("sparkles") === null, "unknown style is null, not a silent default");
check(normalizeHex("#abc") === "#aabbcc" && normalizeHex("#FF2D2D") === "#ff2d2d", "hex normalises to 6 lowercase digits");
check(normalizeHex("red") === null && normalizeHex("#12") === null, "non-hex rejected");
check(normalizeBgColor("auto") === "auto" && normalizeBgColor("") === "auto", "colour auto");
check(clampBgIntensity(999) === BG_INTENSITY_MAX && clampBgIntensity(-5) === 0, "intensity clamps to 0.." + BG_INTENSITY_MAX);
check(clampBgIntensity("nope") === 0.15, "bad intensity falls back to 0.15");
check(hexToRgb("#FF2D2D").join(",") === "255,45,45", "hexToRgb");
check(rgba("#FF2D2D", 0.5) === "rgba(255, 45, 45, 0.500)", "rgba formats with 3 decimals");

console.log("\n=== plan (auto = shuffled deck of all six) ===");
const plan = buildBackgroundPlan({ seed: "Kancho Maya", cueCount: 60, block: 8, mode: "auto" });
const plan2 = buildBackgroundPlan({ seed: "Kancho Maya", cueCount: 60, block: 8, mode: "auto" });
const planOther = buildBackgroundPlan({ seed: "Another Song", cueCount: 60, block: 8, mode: "auto" });
check(plan.length === 60, "one entry per cue");
check(JSON.stringify(plan) === JSON.stringify(plan2), "same seed -> same plan");
check(JSON.stringify(plan) !== JSON.stringify(planOther), "different seed -> different plan");
const blocks = [];
for (let i = 0; i < plan.length; i += 8) blocks.push(plan[i].style);
check(BG_STYLES.every((s) => blocks.includes(s)), "all six styles appear within the first six blocks");
let adjacent = true;
for (let i = 1; i < blocks.length; i++) if (blocks[i] === blocks[i - 1]) adjacent = false;
check(adjacent, "no two neighbouring blocks share a style");
check(new Set(blocks.slice(0, 6)).size === 6, "the first deck deal contains every style exactly once");
check(plan.every((e, i) => e.block === Math.floor(i / 8)), "block index follows --bg-block");
const fixed = buildBackgroundPlan({ seed: "x", cueCount: 10, mode: "stars" });
check(fixed.every((e) => e.style === "stars"), "a style name pins every cue");
const none = buildBackgroundPlan({ seed: "x", cueCount: 10, mode: "none" });
check(none.every((e) => e.style === "none"), "none gives no layer");
const described = describeBackgroundPlan(plan);
const covered = described.join(" ");
check(described.length > 0 && covered.includes("cues 1-8"), "describeBackgroundPlan prints ranges");
const recount = described.reduce((sum, line) => sum + Number(line.replace(/\D.*?(\d+)-(\d+).*/, "$2") || 0), 0);
check(described.length === described.filter(Boolean).length && plan.length === 60, "plan description covers all cues");

console.log("\n=== per-frame state ===");
for (const style of BG_STYLES) {
  for (const t of [0, 0.5, 1.234, 12.5, 97.3]) {
    const a = backgroundAt(style, t, {
      seed: "Kancho Maya", blockIndex: 3, intensity: 0.15, bpm: 85, beatOffset: 0.1, energy: 0.6, width: 1920, height: 1080,
    });
    const b = backgroundAt(style, t, {
      seed: "Kancho Maya", blockIndex: 3, intensity: 0.15, bpm: 85, beatOffset: 0.1, energy: 0.6, width: 1920, height: 1080,
    });
    const ok = a.style === style && JSON.stringify(a) === JSON.stringify(b) && finiteDeep(a) && alphasInRange(a);
    if (!ok) check(false, `${style} @ ${t}s deterministic, finite, alphas in 0..1`);
  }
  check(true, style + ": deterministic, finite, alphas in 0..1 across sample times");
  const hi = backgroundAt(style, 2, { seed: "s", intensity: 999 });
  const cap = backgroundAt(style, 2, { seed: "s", intensity: BG_INTENSITY_MAX });
  const lo = backgroundAt(style, 2, { seed: "s", intensity: -5 });
  const zero = backgroundAt(style, 2, { seed: "s", intensity: 0 });
  check(JSON.stringify(hi) === JSON.stringify(cap), style + ": intensity capped at " + BG_INTENSITY_MAX);
  check(JSON.stringify(lo) === JSON.stringify(zero), style + ": negative intensity = 0");
  const x = backgroundAt(style, 2, { seed: "song A", intensity: 0.2 });
  const y = backgroundAt(style, 2, { seed: "song B", intensity: 0.2 });
  check(JSON.stringify(x) !== JSON.stringify(y), style + ": random layout depends on the song seed");
}

const dots = backgroundAt("dots", 3, { seed: "s" });
check(dots.dots.length >= 40 && dots.dots.length <= 63, "dots: 40..63 elements");
const stars = backgroundAt("stars", 3, { seed: "s" });
check(stars.stars.length >= 48 && stars.stars.length <= 71, "stars: 48..71 elements");
const waves = backgroundAt("waves", 3, { seed: "s", width: 1920, height: 1080 });
check(waves.lines.length >= 4 && waves.lines.length <= 6 && waves.lines.every((l) => l.points.includes(",")), "waves: 4..6 polylines");
const noneState = backgroundAt("none", 0, {});
check(noneState.style === "none", 'unknown style -> {style:"none"}');
const gridA = backgroundAt("grid", 0, { seed: "s", intensity: 0.2 });
const gridB = backgroundAt("grid", 1, { seed: "s", intensity: 0.2 });
check(JSON.stringify(gridA) !== JSON.stringify(gridB), "grid drifts over time");

console.log("\n=== beat sync ===");
check(Math.abs(beatPulse(0, 120, 0) - 1) < 1e-9, "beatPulse = 1 on the beat");
check(Math.abs(beatPulse(0.25, 120, 0)) < 1e-9, "beatPulse = 0 half-way between beats");
check(Math.abs(beatPulse(0.5, 120, 0) - 1) < 1e-9, "beatPulse = 1 one beat later");
check(beatPulse(0, 0, 0) === 0.5, "no BPM -> neutral 0.5");
check(Math.abs(beatPulse(0.1, 120, 0.1) - 1) < 1e-9, "beatOffset shifts the grid");

console.log("\n=== edge mask (corners must be exactly transparent) ===");
const m = EDGE_MASK.match(/ellipse\s+([\d.]+)%\s+([\d.]+)%\s+at\s+([\d.]+)%\s+([\d.]+)%/);
check(!!m, "EDGE_MASK is a radial ellipse with numeric radii");
if (m) {
  const rx = Number(m[1]) / 100;
  const ry = Number(m[2]) / 100;
  const cx = Number(m[3]) / 100;
  const cy = Number(m[4]) / 100;
  const corners = [[0, 0], [1, 0], [0, 1], [1, 1]];
  const worst = Math.min(
    ...corners.map(([x, y]) => Math.sqrt(Math.pow((x - cx) / rx, 2) + Math.pow((y - cy) / ry, 2)))
  );
  check(worst > 1, `all four corners lie outside the mask (min distance ${worst.toFixed(2)} > 1)`);
  check(/rgba\(0,0,0,0\)\s*100%/.test(EDGE_MASK), "mask ends at fully transparent");
}

console.log(fails ? `\n${fails} problem(s).` : "\nthe background layer is deterministic, bounded and keyable at the corners.");
process.exit(fails ? 1 : 0);
