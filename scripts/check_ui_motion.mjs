// check_ui_motion.mjs -- the UI-library-inspired motion kit is wired end to end,
// stays opt-in, and the renderer stays frame-deterministic.
//
// run:  node scripts/check_ui_motion.mjs
//
// WHY THIS EXISTS
// ----------------
// Word/letter animations live in several places that must agree:
//   1. WORD_ANIMS / LETTER_ANIMS in src/LyricOverlay.jsx      (the engine)
//   2. AUTO_WORD_ANIMS / AUTO_LETTER_ANIMS                    (original pools)
//   3. AUTO_WORD_ANIMS_UI / AUTO_LETTER_ANIMS_UI              (UI-motion pools)
//   4. render.mjs's CLI whitelists (duplicated because render.mjs cannot
//      import a .jsx module in node)
// A name added to one and not another either rejects the flag or silently never
// plays. The UI-motion moves must stay OUT of the original auto pools (so a
// command without --ui-motion / --look editorial renders as before), and the
// --ui-motion behaviours must be gated in the places that implement them.

import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { fileURLToPath } from "url";
import { STYLES, UI_STYLES, ALL_STYLES } from "../src/animations.js";
import { LOOKS } from "../src/looks.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const src = readFileSync(join(root, "src/LyricOverlay.jsx"), "utf8");
const renderSrc = readFileSync(join(root, "render.mjs"), "utf8");
const rootSrc = readFileSync(join(root, "src/Root.jsx"), "utf8");
const looksSrc = readFileSync(join(root, "src/looks.js"), "utf8");
const titleSrc = readFileSync(join(root, "src/TitleCard.jsx"), "utf8");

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
const AUTO_WORD_UI = strings(arrayBlock(src, "const AUTO_WORD_ANIMS_UI = ["));
const LETTER_ANIMS = strings(arrayBlock(src, "export const LETTER_ANIMS = ["));
const AUTO_LETTER = strings(arrayBlock(src, "const AUTO_LETTER_ANIMS = ["));
const AUTO_LETTER_UI = strings(arrayBlock(src, "const AUTO_LETTER_ANIMS_UI = ["));

const wordStateBody = section(src, "export function wordState(", "function animatedWords");
const letterStateBody = section(src, "export function letterState(", "function letterNodes");
const letterNodesBody = section(src, "function letterNodes(", "export function cueStyle");

const UI_WORD = ["shiny", "blur-up", "echo", "depth", "gradient", "fuzzy", "sharpen", "highlight", "morph"];
const UI_LETTER = ["splitflap", "fold", "roll", "typewriter"];

console.log("=== UI word animations ===");
for (const name of UI_WORD) {
  check(WORD_ANIMS.includes(name), `WORD_ANIMS includes ${name}`);
  check(AUTO_WORD_UI.includes(name), `AUTO_WORD_ANIMS_UI includes ${name}`);
  check(!AUTO_WORD.includes(name), `${name} is NOT in the original auto pool (stays opt-in)`);
  check(
    renderSrc.includes('"' + name + '"') &&
      (renderSrc.match(new RegExp("\\b" + name + "\\b", "g")) || []).length >= 2,
    `render.mjs whitelists and names ${name}`
  );
  check(wordStateBody.includes(`mode === "${name}"`), `wordState has a branch for ${name}`);
}

console.log("\n=== UI letter animations ===");
for (const name of UI_LETTER) {
  check(LETTER_ANIMS.includes(name), `LETTER_ANIMS includes ${name}`);
  check(AUTO_LETTER_UI.includes(name), `AUTO_LETTER_ANIMS_UI includes ${name}`);
  check(!AUTO_LETTER.includes(name), `${name} is NOT in the original auto pool (stays opt-in)`);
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

console.log("\n=== line styles stay opt-in in the auto pool ===");
check(UI_STYLES.includes("outline"), "UI_STYLES includes outline");
check(!STYLES.includes("outline"), "outline is NOT in the original 18-style pool");
check(ALL_STYLES.includes("outline"), "ALL_STYLES includes outline for --style validation");
check(renderSrc.includes("ALL_STYLES.includes(style)"), "render.mjs validates --style against ALL_STYLES");
check(src.includes("uiMotionOn ? ALL_STYLES : STYLES"), "auto style pool is extended only with uiMotion");

console.log("\n=== --ui-motion gating ===");
check(LOOKS.editorial.uiMotion === true, "editorial look turns uiMotion on");
check(LOOKS.house.uiMotion === false, "house look keeps uiMotion off");
check(rootSrc.includes("uiMotion: false"), "Root.jsx defaults uiMotion to false");
check(renderSrc.includes('"--ui-motion"'), "render.mjs parses --ui-motion");
check(
  src.includes("const wordsLead = uiMotionOn && spans && anim !== \"off\" && !isPrev && !style"),
  "one-entrance-per-container only when uiMotion is on"
);
check(src.includes("uiMotion ? AUTO_WORD_ANIMS.concat(AUTO_WORD_ANIMS_UI) : AUTO_WORD_ANIMS"), "auto word pool is extended only when uiMotion is on");
check(src.includes("uiMotion ? AUTO_LETTER_ANIMS.concat(AUTO_LETTER_ANIMS_UI) : AUTO_LETTER_ANIMS"), "auto letter pool is extended only when uiMotion is on");
check(src.includes("motion={uiMotionOn}"), "TitleCard receives motion={uiMotionOn}");
check(titleSrc.includes("motion = false") && titleSrc.includes("? titleChars.map("), "TitleCard keeps the plain title unless motion is on");
check(src.includes("uiMotion ? (") && src.includes("</svg>"), "word underline has a flat fallback unless uiMotion is on");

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

console.log(fails ? `\n${fails} problem(s).` : "\nthe UI motion kit is wired end to end, opt-in, and deterministic.");
process.exit(fails ? 1 : 0);
