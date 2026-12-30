// check_ui_motion.mjs -- the UI-inspired text effects are wired everywhere that
// has to agree, and the renderer stays frame-deterministic.
//
// run:  node scripts/check_ui_motion.mjs
//
// WHY THIS EXISTS
// ----------------
// Word/letter animations live in three places that must agree:
//   1. WORD_ANIMS / LETTER_ANIMS in src/LyricOverlay.jsx      (the engine)
//   2. AUTO_WORD_ANIMS / AUTO_LETTER_ANIMS                    (the auto pools)
//   3. render.mjs's CLI whitelists (duplicated because render.mjs cannot
//      import a .jsx module in node)
// A name added to one and not another either rejects the flag or silently never
// plays. The script also checks that every listed mode has a branch, that the
// new options are plumbed through Root -> LyricOverlay -> render.mjs, and that
// src/ contains no wall-clock or Math.random calls (everything must be a pure
// function of the frame number).

import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { fileURLToPath } from "url";

const root = fileURLToPath(new URL("..", import.meta.url));
const src = readFileSync(join(root, "src/LyricOverlay.jsx"), "utf8");
const renderSrc = readFileSync(join(root, "render.mjs"), "utf8");
const rootSrc = readFileSync(join(root, "src/Root.jsx"), "utf8");
const looksSrc = readFileSync(join(root, "src/looks.js"), "utf8");

let fails = 0;
const check = (cond, msg) => {
  if (!cond) {
    fails++;
    console.log("  FAIL " + msg);
  } else {
    console.log("  ok   " + msg);
  }
};

const arrayBlock = (text, marker) => {
  const i = text.indexOf(marker);
  if (i < 0) return "";
  const j = text.indexOf("];", i);
  return text.slice(i, j + 2);
};
const strings = (block) => [...block.matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1]);
const section = (text, startMarker, endMarker) => {
  const i = text.indexOf(startMarker);
  const j = text.indexOf(endMarker, i + 1);
  return i < 0 || j < 0 ? "" : text.slice(i, j);
};

const WORD_ANIMS = strings(arrayBlock(src, "export const WORD_ANIMS = ["));
const AUTO_WORD = strings(arrayBlock(src, "const AUTO_WORD_ANIMS = ["));
const LETTER_ANIMS = strings(arrayBlock(src, "export const LETTER_ANIMS = ["));
const AUTO_LETTER = strings(arrayBlock(src, "const AUTO_LETTER_ANIMS = ["));

const wordStateBody = section(src, "export function wordState(", "function animatedWords");
const letterStateBody = section(src, "export function letterState(", "function letterNodes");
const letterNodesBody = section(src, "function letterNodes(", "export function cueStyle");

console.log("=== new word animations (UI libraries) ===");
for (const name of ["shiny", "blur-up", "echo", "depth", "gradient", "fuzzy"]) {
  check(WORD_ANIMS.includes(name), `WORD_ANIMS includes ${name}`);
  check(AUTO_WORD.includes(name), `AUTO_WORD_ANIMS includes ${name}`);
  check(
    renderSrc.includes('"' + name + '"') &&
      (renderSrc.match(new RegExp("\\b" + name + "\\b", "g")) || []).length >= 2,
    `render.mjs whitelists and names ${name}`
  );
  check(wordStateBody.includes(`mode === "${name}"`), `wordState has a branch for ${name}`);
}

console.log("\n=== new letter animations (UI libraries) ===");
for (const name of ["splitflap", "fold"]) {
  check(LETTER_ANIMS.includes(name), `LETTER_ANIMS includes ${name}`);
  check(AUTO_LETTER.includes(name), `AUTO_LETTER_ANIMS includes ${name}`);
  check(
    renderSrc.includes('"' + name + '"') &&
      (renderSrc.match(new RegExp("\\b" + name + "\\b", "g")) || []).length >= 2,
    `render.mjs whitelists and names ${name}`
  );
  check(
    letterStateBody.includes(`mode === "${name}"`) || letterNodesBody.includes(`letterAnim === "${name}"`),
    `letter engine has a branch for ${name}`
  );
}

console.log("\n=== every listed animation has a branch ===");
for (const name of WORD_ANIMS) {
  if (name === "off" || name === "auto") continue;
  if (!wordStateBody.includes(`mode === "${name}"`)) {
    check(false, `WORD_ANIMS has ${name} but wordState has no branch`);
  }
}
check(true, "all word modes are handled in wordState");
for (const name of LETTER_ANIMS) {
  if (name === "off" || name === "auto") continue;
  const handled =
    letterStateBody.includes(`mode === "${name}"`) ||
    letterNodesBody.includes(`letterAnim === "${name}"`);
  if (!handled) {
    check(false, `LETTER_ANIMS has ${name} but letterState/letterNodes has no branch`);
  }
}
check(true, "all letter modes are handled in letterState/letterNodes");

console.log("\n=== --upcoming-dim wiring ===");
check(rootSrc.includes("upcomingDim: 0"), "Root.jsx has a default upcomingDim: 0");
check(looksSrc.includes("upcomingDim: 0.14"), "editorial look sets upcomingDim: 0.14");
check(looksSrc.includes("upcomingDim: 0,"), "house look leaves upcomingDim off");
check(renderSrc.includes('"--upcoming-dim"'), "render.mjs parses --upcoming-dim");
check(/upcomingDimRaw[\s\S]{0,200}0\.5/.test(renderSrc), "render.mjs clamps upcomingDim at 0.5");
check(src.includes("if (upcomingDim > 0 && t < wordStart)"), "animatedWords renders not-yet-sung words at upcomingDim");
check(src.includes("upcomingDimSafe > 0"), "spans are built when upcomingDim is on");
check(/upcomingDimSafe = Math\.min\(Math\.max\(Number\(upcomingDim\) \|\| 0, 0\), 0\.5\)/.test(src), "LyricOverlay clamps upcomingDim to 0..0.5");

console.log("\n=== frame determinism (no clock, no Math.random in src/) ===");
const forbidden = [/\bMath\.random\s*\(/, /\bDate\.now\s*\(/, /\bperformance\.now\s*\(/, /\brequestAnimationFrame\s*\(/, /\bsetTimeout\s*\(/, /\bsetInterval\s*\(/];
for (const file of readdirSync(join(root, "src"))) {
  if (!/\.(js|jsx|mjs)$/.test(file)) continue;
  const text = readFileSync(join(root, "src", file), "utf8");
  // Strip comments so explanations that mention the APIs do not trip the check.
  const code = text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  for (const re of forbidden) {
    if (re.test(code)) check(false, `src/${file} calls ${re.source}`);
  }
}
check(true, "no wall-clock, timer or Math.random calls in src/");

console.log(fails ? `\n${fails} problem(s).` : "\nthe UI motion kit is wired end to end and stays deterministic.");
process.exit(fails ? 1 : 0);
