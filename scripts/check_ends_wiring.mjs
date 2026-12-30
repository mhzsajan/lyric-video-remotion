// check_ends_wiring.mjs -- the ends file must reach the rendered composition.
//
// run:  node scripts/check_ends_wiring.mjs
//
// WHY THIS EXISTS
// ----------------
// For a while render.mjs parsed the companion `<song>.remotion_end.lrc`, printed
// the correct timing report and then wrote only LRC_TEXT into
// src/lyrics.generated.js. Root.jsx called parseLrc(LRC_TEXT) with no ends, so
// the actual video used estimated ends (next line's start, capped at 8 s) while
// the console said "66/66 timed". That is exactly the silent failure this repo
// keeps guarding against: exit 0, plausible video, wrong timing.
//
// The fix: render.mjs writes ENDS_TEXT next to LRC_TEXT and Root.jsx passes
// both to parseLrc(). This test pins all three links in that chain.

import { readFileSync } from "fs";
import { parseLrc } from "../src/parse-lrc.mjs";

let fails = 0;
const check = (cond, msg) => {
  if (!cond) {
    fails++;
    console.log("  FAIL " + msg);
  } else {
    console.log("  ok   " + msg);
  }
};

const renderSrc = readFileSync(new URL("../render.mjs", import.meta.url), "utf8");
const rootSrc = readFileSync(new URL("../src/Root.jsx", import.meta.url), "utf8");

console.log("=== generated module ===");
check(/export const ENDS_TEXT = /.test(renderSrc), "render.mjs writes ENDS_TEXT into lyrics.generated.js");
const passCount = (renderSrc.match(/endsText \|\| ""/g) || []).length;
check(passCount >= 3, `all writeGenerated call sites pass the ends text (found ${passCount})`);

console.log("\n=== Root.jsx ===");
check(/import \{[^}]*ENDS_TEXT[^}]*\} from "\.\/lyrics\.generated\.js"/.test(rootSrc), "Root imports ENDS_TEXT");
check(/parseLrc\(LRC_TEXT, ENDS_TEXT\)/.test(rootSrc), "Root calls parseLrc(LRC_TEXT, ENDS_TEXT)");

console.log("\n=== parseLrc applies timed ends ===");
const lrc = [
  "[ti:T]", "[ar:B]",
  "[00:01.00]पहिलो लाइन",
  "[00:03.50]दोस्रो लाइन",
  "[00:06.00]तेस्रो लाइन",
].join("\n");
const ends = [
  "0:01.00 | 0:02.20 | पहिलो लाइन",
  "0:03.50 | 0:04.90 | दोस्रो लाइन",
  "0:06.00 | 0:08.40 | तेस्रो लाइन",
].join("\n");
const parsed = parseLrc(lrc, ends);
const without = parseLrc(lrc);
check(parsed.hasEnds === true, "ends recognised");
check(parsed.cues.every((c) => c.endFrom === "timed"), "every cue uses its timed end");
check(parsed.cues[0].end === 2.2 && parsed.cues[1].end === 4.9 && parsed.cues[2].end === 8.4, "ends match the file");
check(without.cues[0].end === 3.5, "without ends the first cue is estimated to the next start");
check(parsed.cues[0].end < without.cues[0].end, "the timed end is actually applied (not the estimate)");

console.log(fails ? `\n${fails} problem(s).` : "\nthe ends file reaches the composition.");
process.exit(fails ? 1 : 0);
