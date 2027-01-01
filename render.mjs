#!/usr/bin/env node
/*
 * render.mjs -- one command from "song.mp3 + lyrics.lrc" to a transparent
 * lyric overlay you can drop onto a Videosync2 layer.
 *
 *   node render.mjs <audio> <lyrics.lrc> [options]
 *
 * Options
 *   --out <file>        output path (default: out/<song>.mp4)
 *   --preview           fast, small, no alpha -- for checking timing only
 *   --no-audio          text-only overlay: no audio track in the output
 *   --font <family>     font family to render with (must be installed)
 *   --font-file <ttf>   render with a local .ttf, no transcoding at all
 *   --font-slug <slug>  use a font + its generated layout from the font repo
 *   --fonts-repo <dir>  where that repo is (default: ../nepali-legacy-fonts)
 *   --style <name>      pin every line to one animation instead of mixing
 *   --position <pos>    top | center | bottom        (default center)
 *   --size <px>         font size                    (default 104)
 *   --color <#hex>      text colour                  (default #ffffff)
 *   --seed <text>       animation seed (default: song title from the .lrc)
 *   --report-only       print the cue list and exit -- no render
 *   --batch <dir>       render every audio+lrc pair in <dir>
 *
 * Why --preview exists: ProRes 4444 at 1080p60 is roughly 1.5 GB for a
 * four-minute song and takes minutes to encode. Preview renders in seconds at
 * quarter size so you can confirm the timings before committing to a long one.
 *
 * Console output is deliberately ASCII-only: a Windows console will otherwise
 * render box-drawing characters as mojibake.
 */

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
// One source of truth: the style list comes from the renderer itself, so a new
// style cannot be rejected by the CLI after it was added to the engine.
import { ALL_STYLES } from "./src/animations.js";
import { EASE_NAMES } from "./src/easing.js";
import { resolveLook, lookName, LOOK_NAMES } from "./src/looks.js";
import {
  BG_MODES,
  BG_INTENSITY_MAX,
  BG_INTENSITY_DEFAULT,
  BG_BLOCK_DEFAULT,
  normalizeBgMode,
  normalizeBgColor,
  buildBackgroundPlan,
  describeBackgroundPlan,
} from "./src/background.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GENERATED = path.join(HERE, "src", "lyrics.generated.js");
const PUBLIC = path.join(HERE, "public");

// -- args ------------------------------------------------------------------
const argv = process.argv.slice(2);
const flag = (name) => {
  // Support BOTH "--name value" and "--name=value": only parsing the space
  // form made "--fps=60" silently return null and fall back to the default
  // (found via --debug-args: props said fps:30 while the user asked for 60).
  const i = argv.indexOf(name);
  if (i >= 0) return argv[i + 1];
  const eq = argv.find((a) => a.startsWith(name + "="));
  return eq ? eq.slice(name.length + 1) : null;
};
const has = (name) => argv.includes(name);

const positional = argv.filter((a, i) => {
  if (a.startsWith("--")) return false;
  const prev = argv[i - 1];
  return !(prev && prev.startsWith("--") && prev !== "--batch");
});

const PREVIEW = has("--preview");
const NO_AUDIO = has("--no-audio");
const REPORT_ONLY = has("--report-only");
const PREPARE_ONLY = has("--prepare-only");

// --look <name>: a named bundle of defaults (src/looks.js). The two looks are
// "house" (the original design-guide baseline) and "editorial" (the redesign,
// alias "redesign"). Explicit flags ALWAYS win over the look, so a look is a
// starting point, not a lock. Validated here, before anything uses pick().
const LOOK_NAME = flag("--look") || "";
const LOOK = resolveLook(LOOK_NAME);
if (LOOK_NAME && !LOOK) {
  console.error('  Unknown --look "' + LOOK_NAME + '". Use ' + LOOK_NAMES.join(", ") + ".");
  process.exit(1);
}
const LOOK_KEY = lookName(LOOK_NAME);
const pick = (name, key, fallback) => {
  const v = flag(name);
  if (v !== null && v !== undefined) return v;
  return LOOK && LOOK[key] !== undefined ? LOOK[key] : fallback;
};
const flagOn = (name, key, fallback = false) => {
  if (has(name)) return true;
  return LOOK && LOOK[key] !== undefined ? !!LOOK[key] : fallback;
};

// mp4 (default): H.264, white text on BLACK background -- no alpha possible
//   in mp4, so the consumer keys it with Add/Screen blend (Videosync2: set
//   the layer blend to Add). Tiny files, plays everywhere.
// mov: ProRes 4444 true alpha for layer hosts that read the alpha channel.
const FORMAT = (flag("--format") || "mp4").toLowerCase();
if (!["mp4", "mov"].includes(FORMAT)) {
  console.error('  Unknown --format "' + FORMAT + '". Use mp4 or mov.');
  process.exit(1);
}

// --legacy-font ams.manthan.ttf: render through a Preeti-era font by
// converting the Unicode lyrics to that font's key sequences first. Needs
// python + npttf2utf (see scripts/lrc_legacy.py). Pair with --font <family>.
const LEGACY_FONT = flag("--legacy-font");
const FONT_FILE_ARG = flag("--font-file");
const BATCH = flag("--batch");

// --font-slug ams-manthan: look a font up in the sibling font repo and use it.
// The layouts used to be vendored here, which meant two copies of every map and
// no way to tell which was current. The vendored copy went stale in exactly the
// way you would expect -- it still carried the pre-fix i-matra encoding, so ि
// produced a stray KA and रिसले rendered as किस्तो. Reading from the font repo
// makes that class of bug impossible rather than merely fixed.
//
// Point somewhere else with --fonts-repo, or place the repo as a sibling
// directory named nepali-legacy-fonts.
const FONT_SLUG = flag("--font-slug");
const FONTS_REPO = flag("--fonts-repo") || guessFontsRepo();

// These are opposite operations, so asking for both is a mistake worth naming
// rather than a precedence question. Checked at the top of run(), before
// either font is resolved: the legacy path fails first on a bad file and would
// otherwise report "font not found" for a request that was never going to work.
function refuseBothFonts() {
  console.error(
    "  --font-file and --legacy-font are two different things and cannot be\n" +
      "  combined. --font-file uses the font as-is; --legacy-font converts the\n" +
      "  lyrics to that font's key sequences first. A Unicode face needs no\n" +
      "  layout and has no risk of wrong letters, which is usually the one you\n" +
      "  want: see the Font section of the README."
  );
  process.exitCode = 1;
}

// Which key layout the legacy font speaks. npttf2utf knows five; a font
// outside those needs a map generated from the publisher's character table
// in the font repo, and passed here with --layout-file. Preeti is
// NOT a safe default for an arbitrary Nepali font: feeding Preeti keys to
// AMS Manthan renders collapsed glyphs and literal `==` instead of the danda.
const LEGACY_LAYOUT = flag("--layout") || "Preeti";
const LEGACY_LAYOUT_FILE = flag("--layout-file") || null;

// HOW LONG THE VIDEO IS
// --------------------
// calculateMetadata sets the length to max(audio length, last cue end). When
// the audio is muxed in, that probe is exact and nothing is needed.
//
// With --no-audio there is no audio in the composition to probe, so the
// length collapses to "where the last lyric ends". The .lrc records only when
// a line BEGINS, so that end is an ESTIMATE from the next line, and a song
// whose final lyric is a minute before the last note gets a video a minute
// short. Measured: Kali Kali is 6:49.1 of audio, its last lyric ends at
// 5:47.5, and the render was 5:49.5 -- the overlay stopped while the song
// was still playing.
//
// --length fixes it, and --no-audio without it now says so rather than
// quietly producing a short file.
const LENGTH = Number(flag("--length"));
const explicitSeconds = Number.isFinite(LENGTH) && LENGTH > 0 ? LENGTH : 0;

const pad = (s, n) => String(s).padEnd(n);
const rpad = (s, n) => String(s).padStart(n);
const rule = (label) => console.log("\n-- " + label + " " + "-".repeat(Math.max(0, 52 - label.length)));

// -- helpers ---------------------------------------------------------------
function legacyFamilyGuess(file) {
  // AMS TTFs are named ams.<name>.ttf; family names are Title Case per word.
  const base = path.basename(file).replace(/\.(ttf|otf)$/i, "");
  const m = base.match(/^ams[._](.+)$/i);
  const raw = m ? m[1] : base;
  const parts = raw
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((w) => (w.length > 1 ? w[0].toUpperCase() + w.slice(1) : w.toUpperCase()));
  const name = parts.join(" ");
  // ams.manthan.ttf -> "AMS Manthan" (the family inside the font's name
  // table; the CSS name must match it exactly or Chromium falls back again).
  return /^ams$/i.test(m ? m[1].split(/[\s._-]+/)[0] : "")
    ? name
    : "AMS " + name;
}

// Find a working Python interpreter, or null if there is none.
//
// The transcoder (scripts/lrc_legacy.py) is Python and is not optional for
// --legacy-font. Probing for the interpreter up front turns a confusing ENOENT
// thrown from deep inside execFileSync into a plain sentence about Python.
//
// `py` is checked too: on Windows a common install has the launcher but no
// `python` shim on PATH, and this is the single most likely reason a correct
// machine still fails here.
function pythonCommand() {
  const candidates =
    process.platform === "win32"
      ? [["python", ["-c", "pass"]], ["py", ["-c", "pass"]], ["python3", ["-c", "pass"]]]
      : [["python3", ["-c", "pass"]], ["python", ["-c", "pass"]]];
  for (const [cmd, args] of candidates) {
    try {
      execFileSync(cmd, args, { stdio: "ignore", windowsHide: true });
      return { cmd };
    } catch {
      // not this one; try the next
    }
  }
  return null;
}
/**
 * The width table for the font this render will use.
 *
 * WHAT THIS IS
 * ------------
 * The auto-fit has to know how wide a cue will be before it renders, or the
 * text is sized for a wrap that does not happen and the delivered video is
 * quietly 25-30% smaller than it needs to be. Three cheaper answers were tried
 * first and all three were wrong in ways that looked right:
 *
 *   0.55em per code point     a Preeti font is ~0.48em per code point, so every
 *                             legacy line was predicted to wrap when it does
 *                             not, and got shrunk for nothing
 *   mean of the font's        0.7153em for Nirmala UI. A pre-base matra is
 *     hmtx advances           reordered by the shaper into space its consonant
 *     (fontTools)             already owns, so the real cost is ~0.33em per
 *                             code point. This predicted three lines for a line
 *                             the browser draws on one
 *   mean over consonants      0.7480em, still averaging narrow spaces in with
 *     only                    wide consonants
 *
 * So the numbers are MEASURED, by rendering sample lines in the same browser
 * that will render the video and measuring the ink they leave. See
 * scripts/calibrate_width.mjs. The result is cached in scripts/width.json,
 * keyed by font and by whether a song's own lines were used in the fit.
 *
 * WHY THE SONG MATTERS
 * --------------------
 * A fit on synthetic micro-samples described the real Allare line to 0.6% and a
 * plain four-consonant run to 36% -- right for the one line that mattered and
 * wrong for the shape of most others, because short samples carry a full side
 * bearing. So `scripts/calibrate_width.mjs --lrc <song>` adds twelve of the
 * song's own lines and fits on those, and reports leave-one-out error. On
 * Allare that is 2.4% on the lines that wrap, with the browser agreeing about
 * whether every line wraps.
 *
 * Returns null when there is no table, and the component then falls back to its
 * per-class defaults. Said out loud rather than silently, because a silent
 * fallback is how the original 0.55 shipped.
 */
function widthTableFor(fontFamily, lrcPath) {
  const cachePath = path.join(HERE, "scripts", "width.json");
  let cache = {};
  try {
    cache = JSON.parse(fs.readFileSync(cachePath, "utf8"));
  } catch {
    return { table: null, note: "scripts/width.json is missing" };
  }
  // The overlay's CSS stack, in the order it is asked. Whichever of these is
  // installed FIRST is the face that will actually be drawn, so that is the one
  // the calibration has to be for. With no --font and no --font-file the stack
  // starts at "Noto Sans Devanagari", and looking that up first rather than
  // defaulting straight to Nirmala is the difference between measuring the right
  // face and confidently measuring the wrong one.
  //
  // A named family is used ALONE, never as a hint to search the stack. A
  // --font-file face is registered under its own name and is the one that will
  // be drawn, so falling back to "Nirmala UI +song" -- which existed in the
  // cache -- would measure a different font and fit the wrong widths for it.
  // A wrong-but-close number is the failure mode this whole table exists to
  // remove, so a miss is reported rather than papered over.
  const stack = fontFamily
    ? [fontFamily]
    : ["Noto Sans Devanagari", "Nirmala UI", "Microsoft New Tai Lue", "Segoe UI"];

  const candidates = [];
  for (const fam of stack) {
    // A fit on this song's own lines is preferred over a per-font one: it
    // describes the distribution the model is actually used on.
    candidates.push(fam + " +song", fam);
  }
  for (const k of candidates) {
    if (cache[k]) {
      return {
        table: cache[k],
        key: k,
        song: k.endsWith(" +song"),
        family: k.replace(" +song", ""),
      };
    }
  }
  const anyKey = Object.keys(cache)[0];
  if (anyKey) {
    return {
      table: null,
      note:
        "no entry for " + stack.join(" / ") + "; the closest is " + anyKey +
        ". Run: node scripts/calibrate_width.mjs --font \"" + stack[0] +
        "\" --lrc <song.lrc>",
    };
  }
  return {
    table: null,
    note:
      "scripts/width.json is empty. Run: node scripts/calibrate_width.mjs " +
      "--font \"" + stack[0] + "\" --lrc <song.lrc>",
  };
}
function resolveLegacyFont(fileOrPath, lrcPath) {
  // Accept an absolute path, a path relative to the song folder (where the
  // 01 Fonts collection lives one level up), or a bare file name there.
  const candidates = [
    fileOrPath,
    path.join(path.dirname(lrcPath), fileOrPath),
    path.join(path.dirname(lrcPath), "..", "01 Fonts", fileOrPath),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return path.resolve(c);
  }
  console.error("  Legacy font not found: " + fileOrPath);
  console.error("  Looked in: " + candidates.join("\n             "));
  process.exit(1);
}
/**
 * @param seconds explicit duration. See AUDIO_SECONDS below for why a
 *   --no-audio render has to carry one.
 */
/**
 * Find the sibling font repo, which is where layouts and .ttf files live now.
 *
 * Tries the parent of this repo first (the usual side-by-side clone), then a
 * couple of conventional spots under the user's home. Returns a path that may
 * not exist -- the caller reports it with the full path, which is more use than
 * a bare null.
 */
function guessFontsRepo() {
  const here = path.dirname(path.resolve(process.argv[1] || "."));
  const candidates = [
    path.resolve(here, "..", "nepali-legacy-fonts"),
    path.resolve(here, "nepali-legacy-fonts"),
  ];
  // tools/ is where these repos live on this machine, but do not hardcode a
  // home directory: fall back to the clone the user most likely has.
  const home = process.env.USERPROFILE || process.env.HOME || "";
  if (home) {
    candidates.push(path.join(home, "tools", "nepali-legacy-fonts"));
    candidates.push(path.join(home, "nepali-legacy-fonts"));
  }
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, "layouts"))) return c;
  }
  return candidates[0];
}

/**
 * Resolve --font-slug to a .ttf plus its generated layout, from the font repo.
 *
 * The slug names a directory in the font repo's fonts/ tree. Its layout is
 * layouts/<slug>.json. Both must exist: a .ttf with no layout means falling
 * back to Preeti, which renders that font's words wrong rather than erroring,
 * so a missing layout is treated as a hard failure.
 *
 * Returns null and prints why, or the object {ttf, layout, family}.
 */
function resolveFontSlug(slug) {
  const root = FONTS_REPO;
  const layout = path.join(root, "layouts", slug + ".json");
  const fontsDir = path.join(root, "fonts", slug);

  console.log("\n-- font slug " + slug + " " + "-".repeat(Math.max(0, 40 - slug.length)));
  if (!fs.existsSync(path.join(root, "layouts"))) {
    console.error("  No font repo at " + root);
    console.error("  Expected a layouts/ directory there. Clone it, or point at it:");
    console.error("      git clone https://github.com/mhzsajan/nepali-legacy-fonts");
    console.error("      node render.mjs ... --font-slug " + slug + " --fonts-repo <path>");
    process.exitCode = 1;
    return null;
  }
  if (!fs.existsSync(layout)) {
    console.error("  No layout for '" + slug + "' in the font repo.");
    console.error("  Looked for: " + layout);
    console.error("  The font repo ships 79 generated layouts; list them with:");
    console.error("      dir layouts\\*.json");
    console.error("  Or check the font can write your song at all before rendering:");
    console.error("      py ..\\nepali-legacy-fonts\\scripts\\check_song.py --font " + slug + " song.lrc");
    process.exitCode = 1;
    return null;
  }
  if (!fs.existsSync(fontsDir)) {
    console.error("  Layout '" + slug + "' exists, but no font files at:");
    console.error("      " + fontsDir);
    console.error("  Fetch the fonts first:  py scripts\\fetch_fonts.py");
    process.exitCode = 1;
    return null;
  }
  const ttf = fs.readdirSync(fontsDir)
    .filter((f) => /\.(ttf|otf)$/i.test(f))
    .sort()[0];
  if (!ttf) {
    console.error("  No .ttf or .otf in " + fontsDir);
    process.exitCode = 1;
    return null;
  }

  const file = path.join(fontsDir, ttf);
  // The family comes from the font file, not the slug: slugs are lowercase
  // ("ams-manthan") and the family is not ("Ams Manthan"), and a name that does
  // not resolve does not error -- the browser falls through to the system font
  // and the render looks like the flag was ignored.
  const family = flag("--font") || readFontFamily(file) || slug;
  console.log("  font slug   : " + slug);
  console.log("  font repo   : " + root);
  console.log("  layout      : " + path.relative(root, layout));
  return { ttf: file, layout, family };
}

/**
 * Read a .ttf's family name, so --font-file does not have to be told.
 *
 * The name is taken from the font rather than from --font because the two
 * disagree more often than not -- "Yantramanav" in the file, "Yantra Manav" in
 * a README, "Halant" in one place and "Halant New" in another -- and a mismatch
 * does not error. The CSS family simply does not resolve, the browser falls
 * through to the system font, and the render looks like the flag was ignored.
 */
function readFontFamily(file) {
  const py = pythonCommand();
  if (!py) return null;
  const script = path.join(HERE, "scripts", "font_family.py");
  if (!fs.existsSync(script)) return null;
  try {
    const out = execFileSync(py.cmd, [script, file], {
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const name = String(out).trim();
    return name && name.length < 80 ? name : null;
  } catch {
    return null;
  }
}

function writeGenerated(lrcText, audioFile, legacy = null, seconds = 0, fontFile = null, fontFamilyName = null, energy = null, endsText = "") {
  const esc = (s) =>
    s.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
  const body =
    "// GENERATED by render.mjs -- do not edit.\n\n" +
    "export const LRC_TEXT = `" + esc(lrcText) + "`;\n\n" +
    "// The companion ends file, exactly as Song Timer wrote it (empty when\n" +
    "// none was found). Root.jsx passes it to parseLrc so the rendered video\n" +
    "// clears each line on its timed end -- without this, the ends file was\n" +
    "// only used for the console report and the video fell back to estimates.\n" +
    "export const ENDS_TEXT = `" + esc(endsText || "") + "`;\n\n" +
    "export const AUDIO_FILE = " + JSON.stringify(audioFile || "") + ";\n\n" +
    "// Non-empty when rendering with a legacy Preeti-era font: the family to\n" +
    "// register via FontFace and the .ttf file name inside public/fonts/.\n" +
    "export const LEGACY_FONT_FILE = " + JSON.stringify(legacy ? legacy.file : "") + ";\n" +
    "export const LEGACY_FONT_FAMILY = " + JSON.stringify(legacy ? legacy.family : "") + ";\n" +
    "\n// Non-empty for --font-file: a local .ttf registered under a name of our\n" +
    "// choosing, with the lyrics UNCHANGED. This is how a distinctive\n" +
    "// Devanagari face is used without a key layout, and therefore without the\n" +
    "// risk of one. See the FONT_FILE block in LyricOverlay.jsx.\n" +
    "export const FONT_FILE = " + JSON.stringify(fontFile || "") + ";\n" +
    "export const FONT_FAMILY_NAME = " + JSON.stringify(fontFamilyName || "") + ";\n" +
    "\n// Explicit duration in seconds, when render.mjs could not let the\n" +
    "// composition probe the audio. See AUDIO_SECONDS in render.mjs.\n" +
    "export const AUDIO_SECONDS = " + (Number(seconds) || 0) + ";\n" +
    "\n// RMS loudness envelope (0..1, one value every 20 ms) when --loudness is\n" +
    "// used. Empty otherwise. Embedded here rather than passed as a prop because\n" +
    "// it is ~15k numbers -- far past the Windows command-line limit.\n" +
    "export const ENERGY = " + JSON.stringify(energy || []) + ";\n";
  fs.writeFileSync(GENERATED, body, "utf-8");
}

function copyAudio(audioPath) {
  // Remotion resolves staticFile() from public/, so the audio must sit there.
  fs.mkdirSync(PUBLIC, { recursive: true });
  const dest = path.join(PUBLIC, path.basename(audioPath));
  if (fs.existsSync(dest)) fs.rmSync(dest);
  fs.copyFileSync(audioPath, dest);
  return dest;
}

function fmt(s) {
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return m + ":" + r.toFixed(2).padStart(5, "0");
}

function report(cues, title) {
  console.log("\n  " + title);
  console.log("  " + cues.length + " cue(s)\n");
  cues.forEach((c, i) => {
    console.log(
      "  " + rpad(i + 1, 3) + "  " + rpad(fmt(c.time), 7) +
      "  " + rpad((c.end - c.time).toFixed(2) + "s", 7) + "  " + c.text
    );
  });
  if (cues.length) {
    let avg = 0;
    if (cues.length > 1) {
      const gaps = [];
      for (let i = 1; i < cues.length; i++) gaps.push(cues[i].time - cues[i - 1].time);
      avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    }
    console.log(
      "\n  last cue ends " + fmt(cues[cues.length - 1].end) +
      (avg ? "   |   avg gap " + avg.toFixed(2) + "s" : "")
    );
  }
  console.log("");
}

// -- one render ------------------------------------------------------------
async function run(audioPath, lrcPath) {
  if (LEGACY_FONT && FONT_FILE_ARG) {
    refuseBothFonts();
    return;
  }

  // --font-slug expands to a real --legacy-font plus a layout file, before
  // anything else reads those two. Done here rather than at each use site so
  // there is one place that knows the slug form exists.
  const slug = FONT_SLUG ? resolveFontSlug(FONT_SLUG) : null;
  if (FONT_SLUG && !slug) return;

  const title = path.basename(audioPath).replace(/\.[^.]+$/, "");
  rule(title);

  const lrcText = fs.readFileSync(lrcPath, "utf-8");

  // --legacy-font: convert Unicode lyrics to the Preeti-era font's key
  // sequences so the classic font actually renders (see scripts/lrc_legacy.py).
  let legacy = null;
  let renderLrc = lrcText;
  if (slug || LEGACY_FONT) {
    const fontArg = slug ? slug.ttf : LEGACY_FONT;
    const family = flag("--font") || (slug ? slug.family : legacyFamilyGuess(LEGACY_FONT));
    const fontPath = slug ? slug.ttf : resolveLegacyFont(LEGACY_FONT, lrcPath);
    const convOut = path.join(HERE, "out", "_legacy-" + path.basename(lrcPath));
    fs.mkdirSync(path.dirname(convOut), { recursive: true });
    console.log("  legacy font : " + path.basename(fontPath) + " (" + family + ")");

    // Preflight: the transcoder is Python, and without it the Nepali text
    // cannot be encoded at all. Check BEFORE doing any work so the failure is
    // a sentence about Python rather than a raw ENOENT stack trace. The command
    // is literally "python" -- a Windows box that only has the "py" launcher
    // fails here too, so the hint mentions both.
    const py = pythonCommand();
    if (!py) {
      console.error("");
      console.error("  --legacy-font needs Python, and it was not found on PATH.");
      console.error("");
      console.error("  These 1990s-era Nepali fonts map ASCII keys, not Unicode, so the");
      console.error("  lyrics must be transcoded before Chromium can render them. That is");
      console.error("  what scripts/lrc_legacy.py does.");
      console.error("");
      console.error("  Fix:  install Python 3, and make sure one of `python`, `py` or");
      console.error("        `python3` runs in this shell (all three are tried, in that");
      console.error("        order, so the `py` launcher alone is fine).");
      console.error("  Check with:  python --version   (or  py --version)");
      console.error("");
      console.error("  To render without it, drop --legacy-font and use a Unicode Devanagari");
      console.error("  font instead -- see docs/FONTS.md for 9 that need no conversion.");
      console.error("");
      process.exit(1);
    }

    // A slug carries its own layout. Falling back to the built-in --layout here
    // would feed a Preeti-era map to a font that does not speak Preeti, which
    // renders collapsed glyphs and a literal `==` where the danda should be.
    const layoutFile = slug ? slug.layout : LEGACY_LAYOUT_FILE;

    try {
      execFileSync(py.cmd, [
        path.join(HERE, "scripts", "lrc_legacy.py"),
        lrcPath, convOut,
        "--layout", LEGACY_LAYOUT,
        ...(layoutFile ? ["--layout-file", layoutFile] : []),
        "--font-family", family,
        "--font-file", path.basename(fontPath),
      ], { stdio: "inherit", cwd: HERE });
    } catch (err) {
      // Surface the real cause. lrc_legacy.py prints "not round-trip exact"
      // warnings to stderr and exits non-zero if it cannot finish, and those
      // warnings are the actual diagnostic -- do not swallow them behind a
      // generic message.
      console.error("");
      console.error("  scripts/lrc_legacy.py failed (exit " + (err.status ?? "?") + ").");
      console.error("  Any 'not round-trip exact' lines above name the word that failed");
      console.error("  to encode cleanly -- the font may not be Preeti-layout.");
      console.error("  See docs/FONTS.md for which fonts are Preeti and which are not.");
      console.error("");
      process.exit(1);
    }
    // Strip audit/metadata lines: the component gets font info via the
    // generated module, not the LRC text.
    renderLrc = fs
      .readFileSync(convOut, "utf-8")
      .split(/\r?\n/)
      .filter((l) => !/^\[(raw|ti-font|ti-fontfile):/i.test(l))
      .join("\n");
    fs.mkdirSync(path.join(PUBLIC, "fonts"), { recursive: true });
    fs.copyFileSync(fontPath, path.join(PUBLIC, "fonts", path.basename(fontPath)));
    legacy = { family, file: path.basename(fontPath) };
  }

  // --font-file: a local .ttf used AS IS, with the lyrics unchanged.
  //
  // This is how a distinctive Devanagari face gets used without a key layout,
  // and therefore without the risk of one. It is NOT a legacy font: nothing is
  // transcoded, so there is no layout that can render the wrong letters, and
  // there is no round-trip to come out wrong. The 58 Unicode Devanagari fonts
  // in nepali-legacy-fonts -- many of them display faces -- are all reachable
  // this way.
  //
  // It has to be a separate flag rather than a variant of --legacy-font,
  // because --legacy-font also implies "convert the text to Preeti keys", and
  // running that on a Unicode font produces keys the font has no glyphs for:
  // silently, and with a video that looks fine.
  let fontFile = null;
  let fontFamilyName = null;
  // FONT_FILE_ARG was validated against --legacy-font at the top of this file,
  // before either was resolved, so the `if (legacy)` check that used to be here
  // is gone: it could only fire after the legacy path had already succeeded.
  if (FONT_FILE_ARG) {
    const found = [FONT_FILE_ARG, path.join(path.dirname(lrcPath), FONT_FILE_ARG),
      path.join(path.dirname(lrcPath), "..", "01 Fonts", FONT_FILE_ARG),
    ].find((p) => fs.existsSync(p));
    if (!found) {
      console.error("  Font file not found: " + FONT_FILE_ARG);
      console.error("  Looked in: " + FONT_FILE_ARG + ", beside the .lrc, and ../01 Fonts");
      process.exitCode = 1;
      return;
    }
    // The family name is read out of the font itself rather than taken from
    // --font, because the two disagree more often than not ("Yantramanav" in
    // the file, "Yantra Manav" in a README) and a mismatch means the CSS
    // silently falls through to the system font.
    const familyName =
      flag("--font") || readFontFamily(found) || path.basename(found, ".ttf");
    fontFile = path.basename(found);
    fontFamilyName = familyName;
    fs.mkdirSync(path.join(PUBLIC, "fonts"), { recursive: true });
    fs.copyFileSync(found, path.join(PUBLIC, "fonts", fontFile));
    console.log("  font file : " + found);
    console.log("  family    : " + JSON.stringify(familyName) + "  (from the font, not a flag)");
  }

  // Imported dynamically so the exact same parser the component uses is the
  // one producing this report -- no second copy to drift.
  const { parseLrc } = await import(
    "file://" + path.join(HERE, "src", "parse-lrc.mjs").replace(/\\/g, "/")
  );
  // Song Timer's "For Remotion AI" export writes the end timings in a
  // companion file beside the .lrc. It cannot go in the .lrc itself: AbleSet
  // turns every timestamp into a MIDI clip, so a second stamp would show the
  // lyric twice in Ableton.
  //
  // It is named per target now -- Song.remotion_start.lrc beside
  // Song.remotion_end.lrc -- because the AbleSet export is ALSO called
  // Song.lrc, and two files with one name and different content is how the
  // wrong one gets dragged into Ableton.
  //
  // Found by name, in order of preference: an explicit --ends, then the
  // current Song.remotion_end.lrc, then the old Song.ends.txt. Folders
  // exported before the rename must keep rendering, so neither convention is
  // dropped.
  //
  // The "_start" has to come OFF the base before "_end" goes on. Deriving the
  // end name by appending alone gave Song.remotion_start.remotion_end.lrc,
  // which is not the name Song Timer writes -- so the lookup missed, the render
  // fell back to estimating every end, and it exited 0. That is the exact
  // failure the ends file exists to prevent, reintroduced by the rename.
  //
  // A separator is required before "start" so a song genuinely called
  // "Restart" is not rewritten to "Re.remotion_end.lrc".
  //
  // Reading is done HERE, not in parse-ends.mjs, because that module is
  // bundled for the browser and cannot use "fs".
  const lrcBase = lrcPath.replace(/\.lrc$/i, "");
  const pairBase = lrcBase.replace(/[._-](?:remotion_)?start$/i, "");
  const endsCandidates = flag("--ends")
    ? [flag("--ends")]
    : [
        pairBase + ".remotion_end.lrc",
        pairBase + ".ends.txt",
      ];
  const endsPath =
    endsCandidates.find((p) => fs.existsSync(p)) || endsCandidates[0];
  const endsFound = endsCandidates.some((p) => fs.existsSync(p));
  // If the .lrc is clearly one half of a pair and no half was found, say so by
  // name. "none found" alone is indistinguishable from never having tapped
  // ends, and the two need different fixes.
  const looksPaired = pairBase !== lrcBase;
  let endsText = null;
  if (fs.existsSync(endsPath)) {
    try {
      endsText = fs.readFileSync(endsPath, "utf-8");
    } catch (err) {
      console.error("  Could not read " + endsPath + ": " + err.message);
    }
  }
  const parsed = parseLrc(renderLrc, endsText);
  // The report is generated from the parse result, so it is the single source
  // of truth for what was applied.
  const endsFile = {
    loaded: parsed.hasEnds || endsText != null,
    problems: endsText == null ? [] : (await import(
      "file://" + path.join(HERE, "src", "parse-ends.mjs").replace(/\\/g, "/")
    )).parseEnds(endsText).problems,
  };

  if (!parsed.cues.length) {
    console.error("  No timed lines found in the .lrc -- nothing to render.");
    process.exitCode = 1;
    return;
  }

  report(parsed.cues, parsed.title || title);

  // Say where the ends came from. A video that silently mixes real and guessed
  // ends is impossible to trust, and this is the only place that shows it.
  // "timed-clamped" counts: it came from the tapped file, adjusted to the
  // next line's start because the singer's tail ran a fraction past it. Only
  // "estimated" means the tapping was thrown away entirely.
  const timed = parsed.cues.filter(
    (c) => c.endFrom === "timed" || c.endFrom === "timed-clamped"
  ).length;
  const clamped = parsed.cues.filter((c) => c.endFrom === "timed-clamped").length;
  if (endsFile.loaded) {
    const pct = Math.round((timed / parsed.cues.length) * 100);
    console.log("  ends       : " + timed + "/" + parsed.cues.length +
      " timed from " + path.basename(endsPath) + " (" + pct + "%)" +
      (clamped ? "  [" + clamped + " clamped to the next line's start]" : ""));
    if (endsFile.problems.length) {
      console.log("               " + endsFile.problems.length +
        " problem line(s) in that file, ignored:");
      for (const p of endsFile.problems.slice(0, 5)) console.log("                 " + p);
    }
    // An ends file that mostly cannot be applied is the signature of a
    // different take of the song. Rendering it anyway would quietly reproduce
    // the old estimate while looking as though the ends had been applied, so
    // it stops here and says why. --allow-stale-ends overrides.
    if (timed < parsed.cues.length && !has("--allow-stale-ends")) {
      console.error("");
      if (timed === 0) {
        console.error("  None of the ends in " + path.basename(endsPath) +
          " match this .lrc.");
      } else {
        console.error("  Only " + timed + " of " + parsed.cues.length +
          " ends could be applied; the rest were rejected as stale.");
      }
      console.error("  That usually means the .lrc and the ends file are from");
      console.error("  different sessions, or the lyrics were re-timed after the");
      console.error("  ends were recorded.");
      console.error("");
      console.error("  Re-export both from Song Timer, or pass --allow-stale-ends");
      console.error("  to render anyway using the estimates for the rest.");
      console.error("");
      process.exitCode = 1;
      return;
    }
  } else {
    console.log("  ends       : none found, estimating from the next line");
    if (looksPaired) {
      // The .lrc is named like one half of a pair, so an ends file was
      // expected. Name the exact path that was looked for: a wrong name is a
      // rename away from working, and "none found" gives no way to find it.
      console.log(
        "               looked for " + path.basename(endsCandidates[0]) +
          " and " + path.basename(endsCandidates[1]) +
          " beside the .lrc -- neither is there"
      );
      console.log(
        "               (Song Timer 'For Remotion AI' writes both halves; " +
          "if you renamed one, rename the other to match)"
      );
    } else {
      console.log(
        "               (Song Timer 'For Remotion AI' writes one; put it beside the .lrc)"
      );
    }
  }

  // --check runs the preflight script and stops. At 25-30 songs this replaces
  // discovering a mistimed chorus after a four-minute render.
  if (has("--check")) {
    const checker = path.join(HERE, "scripts", "check_song.mjs");
    const code = spawnSync(process.execPath, [checker, lrcPath, endsPath], {
      stdio: "inherit",
      cwd: HERE,
    }).status;
    process.exitCode = code || 0;
    return;
  }

  const MODES = ["center", "roam", "horizontal", "vertical", "mix", "stack"];
  const MODE = pick("--mode", "mode", "") || "";
  if (MODE && !MODES.includes(MODE)) {
    console.error('  Unknown --mode "' + MODE + '". Use ' + MODES.join(", ") + ".");
    process.exitCode = 1;
    return;
  }

  // The mix options are validated HERE, before --report-only returns, so a bad
  // --mix-block is caught on the cheap dry run rather than after the encoding
  // step. Nothing here touches `props` or `seed`: both are declared further
  // down, and reading them from up here is a temporal dead zone error. The
  // values are carried in MIX and copied over where they exist.
  let MIX = null;
  if (MODE === "mix") {
    const block = Number(pick("--mix-block", "mixBlock", 8)) || 8;
    if (block < 4) {
      // Not a clamp-without-telling: a presentation every four cues is already
      // at the edge of readable, and one cue per presentation is a flicker.
      console.error(
        "  --mix-block " + block + " is too small. The minimum is 4 cues per " +
          "presentation, because at Allare's median 1.4s a cue, anything less " +
          "is a flicker rather than variety."
      );
      process.exitCode = 1;
      return;
    }
    MIX = { block, spec: flag("--mix-plan") || "" };
  }

  // Background options are validated here, before --report-only returns, for
  // the same reason as --mix-block: a bad --bg or --bg-color should fail on
  // the instant dry run rather than after a long render has started.
  const BG_RAW = pick("--bg", "bg", "none");
  const BG = normalizeBgMode(BG_RAW);
  if (!BG) {
    console.error('  Unknown --bg "' + BG_RAW + '". Use ' + BG_MODES.join(", ") + ".");
    process.exitCode = 1;
    return;
  }
  const BG_COLOR = normalizeBgColor(pick("--bg-color", "bgColor", "auto"));
  if (!BG_COLOR) {
    console.error('  Unknown --bg-color "' + pick("--bg-color", "bgColor", "auto") + '". Use auto or a #rrggbb hex colour.');
    process.exitCode = 1;
    return;
  }

  if (REPORT_ONLY) return;

  // --prepare-only is handled further down, once the props exist. It has to be
  // down there: it prints a `remotion still` command that passes
  // --props=out/props.json, and the only way to honour that is to actually
  // write that file. It used to return here and then suggest a props file
  // nothing had ever written, so following the hint rendered a still with
  // DEFAULT props -- wrong font size, wrong position, no word animation -- and
  // it looked plausible, which is the whole problem with a font check.

  const style = pick("--style", "style", null);
  if (style && !ALL_STYLES.includes(style)) {
    console.error('  Unknown style "' + style + '". Choose from: ' + ALL_STYLES.join(", "));
    process.exitCode = 1;
    return;
  }

  // --no-audio: the composition gets no <Audio> at all, so the overlay is a
  // pure text layer. --muted is passed anyway as belt-and-braces so no audio
  // stream can ever appear in the container.
  //
  // That also means the composition cannot probe the audio for its length, so
  // the length falls back to the last cue's estimated end. Warn loudly
  // rather than shipping a file that stops before the song does.
  if (NO_AUDIO && !explicitSeconds) {
    console.warn(
      "  note: --no-audio with no --length.\n" +
      "        The video will end where the last lyric ends, which is an\n" +
      "        ESTIMATE from the next line's start. If the song runs on\n" +
      "        after the final lyric, this file will be short.\n" +
      "        Pass --length <seconds> to set the real duration.\n"
    );
  }
  // --loudness: measure the song so emphasis can follow the actual singing and
  // section intensity can follow the music, not just the text.
  let energy = null;
  if (has("--loudness")) {
    const py = pythonCommand();
    if (!py) {
      console.error("  --loudness needs Python 3 on PATH (for scripts/audio_energy.py).");
      process.exitCode = 1;
      return;
    }
    const energyOut = path.join(HERE, "out", "energy.json");
    fs.mkdirSync(path.dirname(energyOut), { recursive: true });
    execFileSync(py.cmd, [path.join(HERE, "scripts", "audio_energy.py"), audioPath, energyOut], {
      stdio: "inherit",
      cwd: HERE,
    });
    energy = JSON.parse(fs.readFileSync(energyOut, "utf8")).rms;
  }

  if (NO_AUDIO) {
    writeGenerated(renderLrc, "", legacy, explicitSeconds, fontFile, fontFamilyName, energy, endsText || "");
  } else {
    const audioName = copyAudio(audioPath);
    writeGenerated(renderLrc, "/" + path.basename(audioName), legacy, explicitSeconds, fontFile, fontFamilyName, energy, endsText || "");
  }

  const outDir = path.join(HERE, "out");
  fs.mkdirSync(outDir, { recursive: true });
  const defaultExt = PREVIEW ? ".mp4" : FORMAT === "mov" ? ".mov" : ".mp4";
  let outPath = flag("--out") || path.join(outDir, title + defaultExt);
  // Put the font in the file name: a folder of lyric renders is a folder of
  // near-identical names, and the face is the one thing you want to tell apart
  // when you keep several versions of the same song.
  const fontTag = legacy ? legacy.family : fontFamilyName || flag("--font");
  if (fontTag) {
    const ext = path.extname(outPath);
    const base = outPath.slice(0, outPath.length - ext.length);
    if (!base.toLowerCase().includes(String(fontTag).toLowerCase())) {
      outPath = base + " [" + fontTag + "]" + ext;
    }
  }

  // Style travels as composition PROPS, not environment variables. Remotion
  // statically replaces process.env.X at build time, and an unset variable
  // becomes the literal string "undefined" -- truthy, so
  // `process.env.LYRIC_COLOR || "#ffffff"` yields "undefined": an invalid CSS
  // colour that silently renders the text black. Number("undefined") is NaN, so
  // the font size collapses to the browser default as well.
  // FPS as a PROP (see Root.jsx): env vars get baked into the cached bundle
  // and a changed LYRIC_FPS was silently ignored on re-render.
  const fps = Number(flag("--fps")) || (PREVIEW ? 15 : FORMAT === "mov" ? 60 : 30);
  const props = { fps };
  // Title cards. The window is derived from the song's own first/last lyric
  // (src/opener.js), so these are on/off switches rather than numbers to keep
  // in step with the timings by hand. The title and band come from the .lrc's
  // [ti:] and [ar:] and are parsed inside the component.
  if (flagOn("--title-card", "titleCard", false)) props.titleCard = true;
  if (flagOn("--title-card-outro", "titleCardOutro", false)) {
    props.titleCard = true;
    props.titleCardOutro = true;
  }
  if (style) props.style = style;
  const sizeArg = pick("--size", "size", null);
  if (sizeArg !== null && sizeArg !== "") props.fontSize = Number(sizeArg);
  const colorArg = pick("--color", "color", null);
  if (colorArg !== null) props.color = colorArg;
  const positionArg = pick("--position", "position", null);
  if (positionArg !== null) props.position = positionArg;
  const seed = flag("--seed") || parsed.title || title;
  props.seed = seed;
  const shadowArg = pick("--shadow", "shadow", null);
  if (shadowArg !== null) props.shadow = shadowArg;
  // Song tempo. When given, shake/glow/wave/drift/pulse run on the beat grid
  // instead of arbitrary timers, so the motion matches the music.
  const bpmRaw = Number(flag("--bpm"));
  if (Number.isFinite(bpmRaw) && bpmRaw > 0) props.bpm = bpmRaw;
  const offsetRaw = flag("--offset");
  if (offsetRaw !== undefined) props.beatOffset = Number(offsetRaw) || 0;
  // --mode = how a line is PLACED. Independent of --word-anim, which controls
  // how it is animated once placed.
  //   center     (default) lines stack in the middle, outgoing drifts up
  //   roam       each line gets its own seeded spot (reference-video look)
  //   horizontal one left-aligned band, lines stack down -- the karaoke look,
  //              where the eye follows one line instead of chasing a word that
  //              moves every line. Pair it with --word-anim karaoke.
  //   vertical   one centred narrow column, lines stack down
  //   mix        all of the above, planned across the song (--mix-block,
  //              --mix-plan). A presentation is a placement AND a unit, word
  //              or phrase, so --word-anim applies to the word blocks only.
  //
  // MODE was validated and MIX resolved before --report-only returned, so the
  // plan can be printed on the dry run. The values are copied into props HERE
  // because props does not exist up there.
  if (MODE) props.mode = MODE;
  if (MIX) {
    props.mixBlock = MIX.block;
    if (MIX.spec) props.mixPlanSpec = MIX.spec;
  }

  if (MODE === "mix") {
    // Print the plan. A mixed video cannot be debugged from the picture: "it
    // looked wrong at 2:40" points at nothing unless the log says what was on
    // screen at 2:40.
    //
    // A bad --mix-plan is caught here rather than allowed to throw.
    // parsePlan raises on an unknown presentation or a malformed chunk, and an
    // unhandled throw out of a CLI is a stack trace pointing at a source line,
    // which tells the person who typed the command nothing about what to type
    // instead.
    //
    // The import is outside the try because PRESENTATION_IDS is used in the
    // catch: a const declared inside the try is in its temporal dead zone in
    // the catch, so the error handler would itself throw a ReferenceError --
    // and it would do so while reporting some *other* error, which is how a
    // real "Cannot access 'seed' before initialization" ended up printed
    // underneath a paragraph about presentation names.
    const { buildMixPlan, describePlan, PRESENTATION_IDS } =
      await import("./src/mix.js");
    try {
      const plan = buildMixPlan({
        seed,
        cueCount: parsed.cues.length,
        block: MIX.block,
        spec: MIX.spec,
      });
      console.log(
        "  mix plan (" + plan.length + " cues, " +
          new Set(plan.map((p) => p.id)).size + " presentations):"
      );
      for (const line of describePlan(plan)) console.log("    " + line);
    } catch (err) {
      console.error("  " + (err && err.message ? err.message : String(err)));
      // Only nudge about the syntax when the error really is about the plan,
      // so a genuine bug is not buried under advice that does not apply.
      if (MIX.spec) {
        console.error("  The eight presentations are: " + PRESENTATION_IDS.join(", "));
        console.error("  A chunk looks like  0-7:h-word  or  16+:*  (0-based cue indices).");
      }
      process.exitCode = 1;
      return;
    }
  }

  // Random font size. "word" varies each word of a line, "phrase" scales the
  // whole line once, "off" disables it. --size-var is the max deviation from
  // 1.0 (0.15 = 85%..115%) and is clamped: past 0.45 the small words stop
  // being readable at 1080p, which is the opposite of what this is for.
  const SIZE_MODE = pick("--size-mode", "sizeMode", "word");
  if (!["off", "phrase", "word"].includes(SIZE_MODE)) {
    console.error('  Unknown --size-mode "' + SIZE_MODE + '". Use word, phrase or off.');
    process.exit(1);
  }
  props.sizeMode = SIZE_MODE;
  // pick() returns a number when it comes from the look and a string when it
  // comes from the CLI; Number(null) is 0, so the absent-flag case must be
  // handled explicitly or the documented default (0.15) becomes 0.
  const sizeVarArg = pick("--size-var", "sizeVar", 0.15);
  const sizeVarRaw = Number(sizeVarArg);
  props.sizeVar = Number.isFinite(sizeVarRaw)
    ? Math.min(Math.max(sizeVarRaw, 0), 0.45)
    : 0.15;
  // Word-by-word animation. Each word is scheduled across the cue's span by
  // character count (src/word-timing.js) and animates as it arrives, while
  // still keeping the line's own entrance/exit. "off" keeps whole-line
  // animation, which is the previous behaviour.
  const WORD_ANIM = pick("--word-anim", "wordAnim", "off");
  if (!["off", "reveal", "karaoke", "pulse", "bounce", "shake", "wave", "jelly", "flip", "slide", "glow", "drop", "swing", "spin", "squash", "zoom", "blur", "tilt", "skew", "stamp", "slide-down", "slide-up", "typewriter", "flip-y", "scatter", "wobble", "glitch", "in-left", "in-right", "in-top", "in-bottom", "swirl", "rubber", "flicker", "fill", "shiny", "blur-up", "echo", "depth", "gradient", "fuzzy", "sharpen", "highlight", "morph", "auto"].includes(WORD_ANIM)) {
    console.error('  Unknown --word-anim "' + WORD_ANIM + '". Use off, reveal, karaoke, pulse, bounce, shake, wave, jelly, flip, slide, glow, drop, swing, spin, squash, zoom, blur, tilt, skew, stamp, slide-down, slide-up, typewriter, flip-y, scatter, wobble, glitch, in-left, in-right, in-top, in-bottom, swirl, rubber, flicker, fill, shiny, blur-up, echo, depth, gradient, fuzzy, sharpen, highlight, morph or auto.');
    process.exit(1);
  }
  props.wordAnim = WORD_ANIM;
  // Per-letter layer, nested inside each word span. Animation is safe at any
  // strength; per-letter SIZE is clamped hard (0.12) because Devanagari's
  // shirorekha runs continuously across a word and bigger steps snap it in two.
  const LETTER_ANIM = pick("--letter-anim", "letterAnim", "off");
  if (!["off", "fade", "rise", "pop", "wipe", "wave", "bounce", "flip", "blur", "swing", "jumble", "flicker", "drop", "decrypt", "splitflap", "fold", "roll", "typewriter", "auto"].includes(LETTER_ANIM)) {
    console.error('  Unknown --letter-anim "' + LETTER_ANIM + '". Use off, fade, rise, pop, wipe, wave, bounce, flip, blur, swing, jumble, flicker, drop, decrypt, splitflap, fold, roll, typewriter or auto.');
    process.exit(1);
  }
  props.letterAnim = LETTER_ANIM;
  const letterVarRaw = Number(pick("--letter-var", "letterVar", 0));
  props.letterVar = Number.isFinite(letterVarRaw)
    ? Math.min(Math.max(letterVarRaw, 0), 0.03)
    : 0;

  // Easing curve for every entrance (src/easing.js). "out" is the original
  // cubic ease-out, so leaving --ease off keeps existing renders identical.
  const EASE_RAW = pick("--ease", "ease", "out");
  if (!EASE_NAMES.includes(EASE_RAW)) {
    console.error('  Unknown --ease "' + EASE_RAW + '". Use ' + EASE_NAMES.join(", ") + ".");
    process.exit(1);
  }
  props.ease = EASE_RAW;
  // Spring settling for bounce/pop/jelly/squash (src/easing.js springOut).
  // Off by default so existing renders stay identical; the editorial look
  // turns it on.
  props.spring = flagOn("--spring", "spring", false);
  // UI-motion redesign behaviours (extended auto pools, one entrance per
  // container, hand-drawn underline, animated title card, outline in the auto
  // style pool). Off by default so the previous pipeline renders as before;
  // --look editorial turns it on. See docs/UI-MOTION.md.
  props.uiMotion = flagOn("--ui-motion", "uiMotion", false);
  // Dim opacity for not-yet-sung words (0 = hidden, the old behaviour).
  const upcomingDimRaw = Number(pick("--upcoming-dim", "upcomingDim", 0));
  props.upcomingDim = Number.isFinite(upcomingDimRaw)
    ? Math.min(Math.max(upcomingDimRaw, 0), 0.5)
    : 0;
  // mp4 has no alpha: paint the background black so Add/Screen blend keying
  // is exact. mov keeps a transparent background. --background overrides it,
  // e.g. white for a black-on-white look (pair with --color "#000000").
  props.background = FORMAT === "mov" ? "transparent" : "#000000";
  if (flag("--background")) props.background = flag("--background");

  // Animated background layer. Default "none" keeps the pure black plate the
  // reference look was measured against. "auto" deals a seeded shuffled deck of
  // all six styles across blocks of --bg-block cues; a style name pins one.
  // Frame-driven and masked to black at the edges, so Add/Screen keying still
  // works (see src/background.js). BG and BG_COLOR were validated above, before
  // --report-only returned.
  props.bg = BG;
  const bgBlockRaw = Number(pick("--bg-block", "bgBlock", BG_BLOCK_DEFAULT));
  props.bgBlock = Number.isFinite(bgBlockRaw) && bgBlockRaw >= 1
    ? Math.floor(bgBlockRaw)
    : BG_BLOCK_DEFAULT;
  const bgIntensityRaw = pick("--bg-intensity", "bgIntensity", BG_INTENSITY_DEFAULT);
  props.bgIntensity = bgIntensityRaw === null || bgIntensityRaw === undefined || bgIntensityRaw === ""
    ? BG_INTENSITY_DEFAULT
    : Math.min(Math.max(Number(bgIntensityRaw) || 0, 0), BG_INTENSITY_MAX);
  props.bgColor = BG_COLOR;
  if (LOOK_KEY) console.log("  look      : " + LOOK_KEY);
  if (BG !== "none") {
    const bgPlan = buildBackgroundPlan({
      seed,
      cueCount: parsed.cues.length,
      block: props.bgBlock,
      mode: BG,
    });
    console.log(
      "  bg        : " + BG +
        (BG === "auto" ? " (block " + props.bgBlock + ")" : "") +
        ", intensity " + props.bgIntensity +
        ", color " + props.bgColor
    );
    if (BG === "auto") {
      for (const line of describeBackgroundPlan(bgPlan)) console.log("    " + line);
    }
  }
  // The preview length cap lives in calculateMetadata, next to the rest of
  // the duration maths. It used to be a --frames range on the command line,
  // computed from a different number, and the two disagreed (see Root.jsx).
  props.preview = PREVIEW;

  // The font's measured width coefficients, so the auto-fit counts wrapped
  // lines from a measurement instead of a guess. See widthTableFor() for the
  // three guesses this replaced and why each was wrong.
  //
  // A legacy font is keyed by the family it registers under, not by the file,
  // because the calibration is of the face the browser will use.
  const widthInfo = widthTableFor(
    legacy ? legacy.family : fontFamilyName || flag("--font"),
    lrcPath
  );
  if (widthInfo.table) {
    props.widthModel = widthInfo.table;
    // A legacy font uses the per-code-point model, a Unicode font the
    // per-class one. Printing the per-class names for a per-char table showed
    // a row of dashes and looked like the font had no coefficients at all.
    const t = widthInfo.table;
    const c = typeof t.perChar === "number"
      ? "per code point " + t.perChar.toFixed(4) + " em  (legacy key font)"
      : ["cons", "matra", "space", "other"]
          .map((k) => k + " " + (t[k] == null ? "-" : t[k]))
          .join("  ");
    console.log(
      "  font      : " + (legacy ? legacy.family : flag("--font") || "(default stack)") +
        "   " + (widthInfo.song ? "fitted on this song's lines" : "per-font only") +
        "\n              width em: " + c +
        "\n              leave-one-out error " +
        (t.worstError * 100).toFixed(1) + "%" +
        (t.calibratedOn ? ", measured on " + t.calibratedOn : "")
    );
  } else {
    // Said out loud, and with the command to fix it, because the fallback is
    // exactly the thing that made the delivered render too small -- and a
    // silent 0.55 is how it shipped in the first place.
    console.warn(
      "  note: no width table for this font (" + widthInfo.note + ")\n" +
        "        The auto-fit falls back to per-class defaults, which are the old\n" +
        "        0.55em constant written out. Text may be smaller than it needs to\n" +
        "        be, or a long line may run off the bottom of the frame."
    );
  }

  // --prepare-only: do the encoding and font registration, write the props the
  // still command needs, then stop. This is how a new legacy font gets checked
  // in seconds instead of after a four-minute render.
  //
  // Nothing here is a shortcut around the render: it is the same code path up
  // to the point where the render would begin. The audio is deliberately NOT
  // copied in, because a still frame has no audio and copying it would leave a
  // 6 MB file in public/ for nothing.
  if (PREPARE_ONLY) {
    writeGenerated(renderLrc, "", legacy, 0, fontFile, fontFamilyName, null, endsText || "");
    const propsPath = path.join(outDir, "props.json");
    fs.writeFileSync(propsPath, JSON.stringify(props, null, 2), "utf8");
    console.log("  prepared src/lyrics.generated.js" + (legacy ? " (+ " + legacy.file + ")" : ""));
    console.log("  wrote " + path.relative(HERE, propsPath));
    // The frame is the middle of the LONGEST cue, not a fixed number: that is
    // the frame most likely to wrap, clip or fall back to a different typeface,
    // so it is the one worth looking at. A hard-coded 5900 happened to land on
    // a short line for every song tried, which made the check look like it had
    // passed.
    let worst = parsed.cues[0];
    for (const c of parsed.cues) {
      if (!worst || c.text.length > worst.text.length) worst = c;
    }
    const mid = Math.round(
      ((worst ? worst.time + (worst.end - worst.time) / 2 : 0) || 0) * fps
    );
    console.log(
      "  next: npx remotion still src/index.js LyricOverlay out/check.png " +
        "--frame=" + mid + " --props=" + path.relative(HERE, propsPath) +
        "\n        (longest cue: " + (worst ? worst.text.length : 0) +
        " characters at " + (worst ? worst.time.toFixed(2) : 0) + "s)"
    );
    return;
  }

  // Format-specific codec flags. ProRes 4444 carries a real alpha channel
  // and must stay PNG-frame (JPEG has no alpha); H.264 cannot hold alpha, so
  // the mp4 is white-on-black for blend-mode keying and takes JPEG frames
  // (~15% faster measured) plus 30fps to match the proven Videosync2 source.
  //
  // GPU ENCODING (--gpu)
  // ----------------------
  // Remotion silently ignores --hardware-acceleration whenever --crf is set
  // and prints "crf option is not supported with hardware acceleration", so
  // crf and a hardware encoder are mutually exclusive. The way to actually
  // use one is bitrate mode: --video-bitrate instead of --crf. At 1080p, 8M
  // measures the same as the crf-17 preset this file used, so --gpu swaps the
  // quality knob for a real GPU encode and nothing else.
  //
  // The value is "if-possible", NOT "nvenc". Remotion takes no encoder name
  // here -- the option is only disable | if-possible | required, and it picks
  // whatever the machine's ffmpeg supports, so an AMD box uses VA-API and
  // "nvenc" is not merely wrong but rejected outright before ffmpeg is ever
  // reached:
  //   Error: Invalid value for --hardware-acceleration: nvenc
  // "required" is also wrong here: it fails the whole render when no
  // hardware encoder exists, which is a worse outcome than quietly encoding
  // in software. "if-possible" tries, and falls back rather than dying.
  //
  // --gl=angle (below) is the other half of the GPU: that is the headless
  // Chromium rasteriser, and it is what draws the frames at all.
  const GPU = has("--gpu");
  const formatFlags = PREVIEW
    ? ["--scale=0.25", "--fps=15", "--codec=h264", "--crf=30"]
    : FORMAT === "mov"
      ? ["--codec=prores", "--prores-profile=4444", "--pixel-format=yuva444p10le"]
      // NOTE: do NOT pass the CLI --fps here. It OVERRIDES the composition
      // after metadata resolution and CLAMPS the frame count (a 30s
      // composition came out as 900 frames = 15s -- half the song). FPS
      // travels via props to calculateMetadata, which resolves it correctly.
      : GPU
        ? ["--codec=h264", "--video-bitrate=8M", "--pixel-format=yuv420p",
           "--image-format=jpeg", "--hardware-acceleration=if-possible"]
        : ["--codec=h264", "--crf=17", "--pixel-format=yuv420p", "--image-format=jpeg"];

  // GPU rasterisation for the headless Chromium that draws the frames is a
  // Remotion CLI flag, not an env var, so it goes on the command line.
  // `angle` is Remotion's default and uses the real GPU; `swiftshader` is the
  // software rasteriser, kept as the escape hatch for machines where ANGLE
  // fails to initialise.
  const glFlag = GPU ? ["--gl=" + (flag("--gl") || "angle")] : [];

  const cliArgs = [
    "render", "src/index.js", "LyricOverlay", outPath,
    ...formatFlags,
    ...glFlag,
    ...(NO_AUDIO ? ["--muted"] : []),
    "--props=" + JSON.stringify(props),
  ];

  console.log("  seed : " + seed);
  console.log(
    "  mode : " +
    (PREVIEW ? "PREVIEW (fast)" : FORMAT === "mov" ? "FINAL (ProRes 4444, alpha)" : "FINAL (H.264 mp4, black bg -- blend Add/Screen)") +
    (NO_AUDIO ? " | text-only, no audio track" : "") +
    "\n"
  );

  // Only width/height stay as env vars; they are plain numbers read with
  // Number() and an unset one becomes NaN rather than a truthy string.
  const env = { ...process.env };
  if (flag("--font")) env.LYRIC_FONT = flag("--font");

  const cliJs = path.join(HERE, "node_modules", "@remotion", "cli", "remotion-cli.js");
  if (!fs.existsSync(cliJs)) {
    console.error("  Remotion CLI not found. Run: npm install");
    process.exitCode = 1;
    return;
  }

  if (has("--debug-args")) console.log("  ARGS: " + JSON.stringify([cliJs, ...cliArgs], null, 1));
  execFileSync(process.execPath, [cliJs, ...cliArgs], {
    stdio: "inherit",
    cwd: HERE,
    env,
  });

  const size = fs.existsSync(outPath) ? fs.statSync(outPath).size : 0;
  console.log("\n  OK  " + outPath + "  (" + (size / 1024 / 1024).toFixed(1) + " MB)");
  // Say which font the file was made with. The file name alone does not tell
  // you the family, and keeping a set of looks means being able to reproduce
  // one later with a different face.
  const usedFont = legacy
    ? legacy.family
    : fontFamilyName || flag("--font") || "Noto Sans Devanagari / Nirmala UI (default stack)";
  console.log("      font: " + usedFont + (fontFile ? "  [" + fontFile + "]" : ""));
  if (!PREVIEW) {
    console.log(
      FORMAT === "mov"
        ? "      Drop onto a Videosync2 video layer, camera underneath."
        : "      Videosync2: set the layer blend to Add or Screen -- black disappears."
    );
  }
}

// -- main ------------------------------------------------------------------
if (BATCH) {
  const files = fs.readdirSync(BATCH);
  const audio = files.filter((f) => /\.(mp3|wav|m4a|ogg|flac)$/i.test(f));
  if (!audio.length) {
    console.error("No audio files in " + BATCH);
    process.exit(1);
  }
  for (const a of audio) {
    const base = a.replace(/\.[^.]+$/, "");
    const lrc = files.find((f) => f.toLowerCase() === (base + ".lrc").toLowerCase());
    if (!lrc) {
      console.log("  skip " + a + " -- no matching .lrc");
      continue;
    }
    await run(path.join(BATCH, a), path.join(BATCH, lrc));
  }
} else {
  if (positional.length < 2) {
    console.log([
      "",
      "  render.mjs -- transparent lyric overlay from a Song Timer .lrc",
      "",
      "    node render.mjs <audio> <lyrics.lrc> [options]",
      "",
      "    --preview        fast, small, no alpha -- check timing first",
      "    --no-audio       leave the audio track out of the output",
      "    --look <name>    house (original baseline) | editorial (redesign,",
        "                     alias redesign). Sets a bundle of defaults; any",
        "                     explicit flag still overrides the look.",
      "    --spring          use damped-spring settling for bounce/pop/jelly/",
        "                     squash (on in the editorial look).",
      "    --ui-motion      enable the UI-library-inspired redesign behaviours",
        "                     (extended auto pools, one entrance per container,",
        "                     hand-drawn underline, animated title card; on in",
        "                     the editorial look). See docs/UI-MOTION.md.",
      "    --font <family>  font family to render with",
      "    --font-file <f> use a local .ttf AS IS -- no key layout, no\n" +
        "                     conversion, so no risk of wrong letters. The family\n" +
        "                     name is read from the font, not from a flag. This\n" +
        "                     is how a distinctive Unicode Devanagari face is\n" +
        "                     used; --legacy-font is the opposite and cannot be\n" +
        "                     combined with it.",
      "    --mode <mode>    center (default) | roam (random spot per line) |\n" +
        "                     horizontal (one left-aligned band; pair with karaoke) |\n" +
        "                     vertical (one centred narrow column) |\n" +
        "                     mix (all of them, planned across the song) |\n" +
        "                     stack (a stanza's lines pile up from the top, down)\n" +
        "    --mix-block <n>  cues per presentation in mix mode (default 8, min 4).\n" +
        "                     Below 4 it is a flicker, not variety: Allare's\n" +
        "                     median cue is 1.4s.\n" +
        "    --mix-plan <s>   pin a verse: \"0-7:h-word,8-15:v-phrase,16+:*\"\n" +
        "                     0-based cue indices. The eight presentations are\n" +
        "                     h-word h-phrase v-word v-phrase c-word c-phrase\n" +
        "                     r-word r-phrase; \"*\" hands back to the automatic walk.",
      "    --format <fmt>   mp4 (h264 black bg, default) | mov (prores alpha)",
      "    --legacy-font <f> use a Preeti-era font (.ttf), converting the lyrics\n                     to its key layout (needs python + npttf2utf);",
      "    --fps <n>        output frame rate (default: 30 mp4 / 60 mov)",
      "    --report-only    just print the cue list",
      "    --ends <file>    end timings; by default looked for beside the .lrc as\n                     <song>.remotion_end.lrc, then <song>.ends.txt",
      "    --allow-stale-ends  render even if most ends cannot be applied",
      "    --check          preflight only: verify timings, then exit",
      "    --title-card     show the song title + band at the start",
      "    --title-card-outro  also repeat the title at the end",
      "    --style <name>   pin one animation: " + ALL_STYLES.join(", "),
      "    --position <pos> top | center | bottom",
      "    --size <px>      font size (default 104)",
      "    --size-mode <m>  word (vary each word) | phrase | off   (default word)",
      "    --size-var <n>   how far sizes vary, 0..0.45 (default 0.15 = +-15%)",
      "    --word-anim <m>  off (default) | reveal | karaoke | pulse | bounce |\n" +
        "                     shake | wave | jelly | flip | slide | glow | shiny |\n" +
        "                     blur-up | auto (a different move per word)",
      "    --letter-anim <m>  off (default) | fade | rise | pop | wipe | wave |\n" +
        "                     bounce | flip | blur | swing | jumble | flicker",
      "    --letter-var <n>   per-letter size, 0..0.03 (clamped hard: the",
      "                      shirorekha is continuous across a word)",
      "    --upcoming-dim <n>  opacity of words not sung yet, 0..0.5 (default 0 =",
        "                     hidden; editorial look uses 0.14)",
      "    --ease <name>    entrance easing: " + EASE_NAMES.join(" | ") +
        "\n                     (default out; out = the original cubic curve)",
      "    --title-card / --title-card-outro",
      "    --color <#hex>   text colour",
      "    --background <c> frame background (default #000000 mp4 / transparent\n" +
        "                     mov). Use #FFFFFF with --color \"#000000\" for\n" +
        "                     black-on-white.",
      "    --bg <style>     none (default) | auto | grid | dots | stars | aurora |\n" +
        "                     beams | waves -- animated background layer. Frame-\n" +
        "                     driven and masked to black at the edges, so the\n" +
        "                     black plate still keys with Add/Screen. auto shuffles\n" +
        "                     all six styles across blocks, seeded from the song.",
      "    --bg-block <n>   cues per style in auto mode (default 8, min 1)",
      "    --bg-intensity <n>  background strength, 0..0.5 (default 0.15)",
      "    --bg-color <c>   auto | #rrggbb (default auto = white with warm accents)",
      "    --bpm <n>        song tempo; ties shake/glow/wave/drift to the beat",
      "    --offset <s>     seconds to the first beat (aligns the beat grid)",
      "    --loudness       measure the song's loudness so accents follow the\n" +
        "                     hardest-sung words and intensity follows sections",
      "    --seed <text>    animation seed (default: title from the .lrc)",
      "    --batch <dir>    render every audio+.lrc pair in a folder",
      ""
    ].join("\n"));
    process.exit(0);
  }
  await run(path.resolve(positional[0]), path.resolve(positional[1]));
}
