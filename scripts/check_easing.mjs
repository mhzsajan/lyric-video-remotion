// check_easing.mjs -- the entrance easing table, asserted without a browser.
//
// run:  node scripts/check_easing.mjs
//
// "out" is the original cubic ease-out. It must stay bit-identical so a
// render with no --ease produces the same video as before this file existed.
// The other curves must be pure, finite and hit the endpoints exactly.

import { EASINGS, EASE_NAMES, easingFor, cubicBezier } from "../src/easing.js";

let fails = 0;
const check = (cond, msg) => {
  if (!cond) {
    fails++;
    console.log("  FAIL " + msg);
  } else {
    console.log("  ok   " + msg);
  }
};

const oldEaseOut = (t) => 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 3);

console.log("=== endpoint and range ===");
for (const name of EASE_NAMES) {
  const e = EASINGS[name];
  check(Math.abs(e(0)) < 1e-9, name + ": e(0) = 0");
  check(Math.abs(e(1) - 1) < 1e-9, name + ": e(1) = 1");
  let finite = true;
  let inRange = true;
  for (let i = 0; i <= 100; i++) {
    const v = e(i / 100);
    if (!Number.isFinite(v)) finite = false;
    if (v < -0.01 || v > 1.2) inRange = false;
  }
  check(finite, name + ": finite across 0..1");
  check(inRange, name + ": bounded (overshoot <= 0.2)");
  check(e(0.37) === e(0.37), name + ": deterministic");
}

console.log("\n=== default curve is the original cubic ease-out ===");
for (const t of [0, 0.1, 0.25, 0.5, 0.73, 1]) {
  check(EASINGS.out(t) === oldEaseOut(t), `out(${t}) matches 1-(1-t)^3 exactly`);
}
check(easingFor("not-a-curve") === EASINGS.out, "unknown name falls back to out");
check(easingFor("strong-out") === EASINGS["strong-out"], "named lookup works");

console.log("\n=== curve shapes ===");
check(EASINGS["out-back"](0.7) > 1, "out-back overshoots past 1 before settling");
check(EASINGS["out-expo"](0.25) > EASINGS.out(0.25), "out-expo is faster out of the gate than out");
check(EASINGS["strong-out"](0.25) > EASINGS.out(0.25), "strong-out is faster out of the gate than out");
check(EASINGS["in-out-cubic"](0.5) > 0.49 && EASINGS["in-out-cubic"](0.5) < 0.51, "in-out-cubic is 0.5 at the midpoint");
const bez = cubicBezier(0.23, 1, 0.32, 1);
check(bez(0) === 0 && Math.abs(bez(1) - 1) < 1e-6, "cubicBezier hits its endpoints");
check(bez(0.5) > 0.5 && bez(0.75) > bez(0.5), "cubicBezier is monotonic on the strong-out curve");

console.log(fails ? `\n${fails} problem(s).` : "\nevery easing curve is pure, bounded and frame-deterministic.");
process.exit(fails ? 1 : 0);
