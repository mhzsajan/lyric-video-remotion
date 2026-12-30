// check_roam.mjs -- a roam-placed lyric block must stay inside the stage-safe band.
//
// run:  node scripts/check_roam.mjs
//
// WHY THIS EXISTS
// ----------------
// positionFor() picks a seeded anchor in y 16-40% for a 1-2 line block at
// base size. With --size-var 0.4 a word can render at 1.5x and a long line
// wraps to two lines, so the block is ~410 px tall; anchored at y = 16.3% of
// 1080 that puts its top edge at -30 px and clips the first line off the top
// of the frame. It only happens on some seeds, so it is asserted here.

import {
  clampRoamAnchor,
  roamBlockBox,
  maxWordScale,
  ROAM_TOP_SAFE,
  ROAM_BOTTOM_SAFE,
} from "../src/roam.js";

let fails = 0;
const check = (cond, msg) => {
  if (!cond) {
    fails++;
    console.log("  FAIL " + msg);
  } else {
    console.log("  ok   " + msg);
  }
};

const W = 1920;
const H = 1080;
const top = ROAM_TOP_SAFE * H;
const bottom = ROAM_BOTTOM_SAFE * H;

const band = (res) => {
  const yPx = (res.y / 100) * H;
  return { t: yPx - res.blockH / 2, b: yPx + res.blockH / 2 };
};

console.log("=== the case that clipped ===");
const longLine = "तर तिम्रो नाम गुन्जिन्छ मनमा";
const clipped = clampRoamAnchor({
  x: 65.947,
  y: 16.262,
  text: longLine,
  fontSize: 104,
  sizeVar: 0.4,
  width: W,
  height: H,
});
const cb = band(clipped);
check(clipped.lines >= 2, "a 28-character line at size 104 / size-var 0.4 predicts 2+ lines");
check(cb.t >= top - 1e-6, `clamped top ${cb.t.toFixed(1)}px >= safe top ${top.toFixed(1)}px`);
check(cb.b <= bottom + 1e-6, `clamped bottom ${cb.b.toFixed(1)}px <= safe bottom ${bottom.toFixed(1)}px`);
check(clipped.y > 16.262, "anchor moved down from the clipping y");
check(clipped.x === 65.947, "x is untouched");

console.log("\n=== a short line that already fits is not moved ===");
const shortRes = clampRoamAnchor({
  x: 50,
  y: 30,
  text: "माया",
  fontSize: 104,
  sizeVar: 0.15,
  width: W,
  height: H,
});
check(Math.abs(shortRes.y - 30) < 1e-9, "y stays at 30% when the block fits");

console.log("\n=== extremes clamp to the band edges ===");
const low = clampRoamAnchor({ x: 50, y: 0, text: "माया", fontSize: 104, sizeVar: 0.15, width: W, height: H });
const high = clampRoamAnchor({ x: 50, y: 100, text: "माया", fontSize: 104, sizeVar: 0.15, width: W, height: H });
check(band(low).t >= top - 1e-6, "y=0 clamps to the safe top");
check(band(high).b <= bottom + 1e-6, "y=100 clamps to the safe bottom");
check(low.y < high.y, "low anchor stays above high anchor");

console.log("\n=== available width depends on x (CSS left + auto right) ===");
const rightEdge = clampRoamAnchor({
  x: 66,
  y: 16.26,
  text: longLine,
  fontSize: 104,
  sizeVar: 0.4,
  width: W,
  height: H,
  seed: "काँचो माया (Demo)",
  index: 56,
});
check(rightEdge.lines >= 3, "x=66% leaves only 34vw, so the line predicts 3+ wrapped lines");
check(band(rightEdge).t >= top - 1e-6, "right-edge anchor still keeps the block below the safe top");
check(band(rightEdge).b <= bottom + 1e-6, "right-edge anchor still keeps the block above the safe bottom");

console.log("\n=== oversized block is shrunk to fit ===");
const huge = clampRoamAnchor({
  x: 50,
  y: 10,
  text: longLine + " " + longLine,
  fontSize: 300,
  sizeVar: 0.45,
  width: W,
  height: H,
});
check(huge.scale < 1, "an oversized block is scaled down (scale < 1)");
const hb = band(huge);
check(hb.t >= top - 1e-6 && hb.b <= bottom + 1e-6, "scaled block fits the safe band");
check(Number.isFinite(huge.y), "oversized anchor is finite");
const box = roamBlockBox({
  text: longLine + " " + longLine,
  fontSize: 300,
  sizeVar: 0.45,
  width: W,
  height: H,
});
check(box.blockH > 0 && box.minY <= box.maxY, "roamBlockBox returns a valid box");

console.log("\n=== sizeVar scaling ===");
check(maxWordScale(0) === 1, "size-var 0 -> scale 1");
check(Math.abs(maxWordScale(0.4) - 1.5) < 1e-9, "size-var 0.4 -> max word 1.5x");
check(maxWordScale(9) === maxWordScale(0.45), "size-var clamps at 0.45");
check(maxWordScale(-3) === 1, "negative size-var -> scale 1");

console.log("\n=== determinism ===");
const a = clampRoamAnchor({ x: 33, y: 20, text: longLine, fontSize: 104, sizeVar: 0.4, width: W, height: H });
const b = clampRoamAnchor({ x: 33, y: 20, text: longLine, fontSize: 104, sizeVar: 0.4, width: W, height: H });
check(JSON.stringify(a) === JSON.stringify(b), "same input -> same output");

console.log(fails ? `\n${fails} problem(s).` : "\nroam anchors keep the whole block inside the stage-safe band.");
process.exit(fails ? 1 : 0);
