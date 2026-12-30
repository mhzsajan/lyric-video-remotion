// check_look.mjs -- the --look presets and the spring motion, asserted without a browser.
//
// run:  node scripts/check_look.mjs
//
// Two things here:
//   1. The looks are complete, valid default bundles: every value a look sets
//      must be one the CLI accepts (easing name, background style, intensity
//      clamps, letter-var cap, size-var cap), and explicit flags must still be
//      able to override them -- that part lives in render.mjs.
//   2. springOut() is a deterministic damped spring: 0 at t=0, critically
//      damped has no overshoot, underdamped overshoots and settles, and every
//      value is finite and reproducible.

import { LOOKS, LOOK_NAMES, resolveLook, lookName } from "../src/looks.js";
import { EASINGS, EASE_NAMES, springOut } from "../src/easing.js";
import { BG_MODES, BG_INTENSITY_MAX } from "../src/background.js";

let fails = 0;
const check = (cond, msg) => {
  if (!cond) {
    fails++;
    console.log("  FAIL " + msg);
  } else {
    console.log("  ok   " + msg);
  }
};

console.log("=== looks ===");
check(LOOK_NAMES.includes("house") && LOOK_NAMES.includes("editorial"), "house and editorial looks exist");
check(resolveLook("redesign") === LOOKS.editorial, '"redesign" aliases the editorial look');
check(lookName("redesign") === "editorial", "lookName resolves the alias for display");
check(resolveLook("nope") === null && resolveLook("") === null, "unknown/empty look is null");

for (const name of LOOK_NAMES) {
  const l = LOOKS[name];
  check(["center", "roam", "horizontal", "vertical", "mix", "stack"].includes(l.mode), `${name}: mode ${l.mode} is valid`);
  check(BG_MODES.includes(l.bg), `${name}: bg ${l.bg} is valid`);
  check(l.bgIntensity >= 0 && l.bgIntensity <= BG_INTENSITY_MAX, `${name}: bgIntensity in range`);
  check(l.letterVar >= 0 && l.letterVar <= 0.03, `${name}: letterVar <= 0.03 (shirorekha cap)`);
  check(l.sizeVar >= 0 && l.sizeVar <= 0.45, `${name}: sizeVar <= 0.45 (legibility cap)`);
  check(EASE_NAMES.includes(l.ease), `${name}: ease ${l.ease} is known`);
  check(l.size >= 60 && l.size <= 200, `${name}: size is sane`);
}

const ed = LOOKS.editorial;
check(ed.ease === "strong-out", "editorial uses the strong ease-out curve");
check(ed.spring === true, "editorial turns spring settling on");
check(ed.titleCard === true && ed.titleCardOutro === true, "editorial shows both title cards");
check(ed.bg === "auto", "editorial shuffles all backgrounds");
check(ed.upcomingDim === 0.14, "editorial dims not-yet-sung words to 0.14");
check(LOOKS.house.ease === "out" && LOOKS.house.spring === false, "house keeps the original easing and no spring");
check(LOOKS.house.bg === "none", "house keeps the pure black plate");
check(LOOKS.house.upcomingDim === 0, "house keeps upcoming words hidden");

console.log("\n=== strong-out ===");
check(Math.abs(EASINGS["strong-out"](0)) < 1e-9, "strong-out(0) = 0");
check(Math.abs(EASINGS["strong-out"](1) - 1) < 1e-6, "strong-out(1) = 1");
check(EASINGS["strong-out"](0.25) > EASINGS.out(0.25), "strong-out leaves the gate faster than out");
check(EASINGS["strong-out"](0.5) > 0.8, "strong-out is mostly done by half-way");

console.log("\n=== springOut ===");
check(springOut(0) === 0, "springOut(0) = 0");
check(springOut(0, 0.4, 1) === 0, "zero time = 0 for any config");
let critMono = true;
let critMax = 0;
for (let i = 1; i <= 120; i++) {
  const t = i / 100;
  const v = springOut(t, 0.4, 1);
  const prev = springOut((i - 1) / 100, 0.4, 1);
  if (v < prev - 1e-12) critMono = false;
  if (v > critMax) critMax = v;
  if (!Number.isFinite(v)) critMono = false;
}
check(critMono, "critically damped (damping 1) is monotonic and finite");
check(critMax <= 1 + 1e-9, "critically damped never overshoots 1");
check(springOut(2, 0.4, 1) > 0.999, "critically damped settles at 1");

let underMax = 0;
for (let i = 1; i <= 120; i++) underMax = Math.max(underMax, springOut(i / 100, 0.4, 0.5));
check(underMax > 1.05, "underdamped (damping 0.5) overshoots 1 (overshoot = " + underMax.toFixed(3) + ")");
check(Math.abs(springOut(2, 0.4, 0.5) - 1) < 0.01, "underdamped settles back to 1");

let overMax = 0;
let overMono = true;
for (let i = 1; i <= 120; i++) {
  const v = springOut(i / 100, 0.4, 2);
  if (v < 0 || v > 1 + 1e-9) overMono = false;
  if (v < springOut((i - 1) / 100, 0.4, 2) - 1e-12) overMono = false;
  overMax = Math.max(overMax, v);
}
check(overMono && overMax <= 1 + 1e-9, "overdamped (damping 2) is monotonic in [0, 1]");
check(springOut(0.25, 0.4, 0.5) === springOut(0.25, 0.4, 0.5), "deterministic");

console.log(fails ? `\n${fails} problem(s).` : "\nlooks and spring motion are valid, bounded and deterministic.");
process.exit(fails ? 1 : 0);
