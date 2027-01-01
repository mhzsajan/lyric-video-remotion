import React from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig, delayRender, continueRender } from "remotion";
import { styleFor, jitterFor, positionFor, sizeFor, PALETTE, STYLES, ALL_STYLES } from "./animations.js";
import { buildMixPlan } from "./mix.js";
import { widthEm } from "./width-model.mjs";
import { wordTimings } from "./word-timing.js";
import { splitGraphemes, letterSizePct } from "./letters.js";
import { TitleCard } from "./TitleCard.jsx";
import { Background } from "./Background.jsx";
import { buildBackgroundPlan, BG_STYLES, hexToRgb } from "./background.js";
import { easingFor, springOut } from "./easing.js";
import { clampRoamAnchor } from "./roam.js";
import { AUDIO_FILE, LEGACY_FONT_FILE, LEGACY_FONT_FAMILY, FONT_FILE, FONT_FAMILY_NAME, ENERGY } from "./lyrics.generated.js";

// RMS loudness (0..1) of the song, one value every 20 ms, when render.mjs ran
// with --loudness. Empty otherwise, in which case everything falls back to
// text-only heuristics. Embedded through lyrics.generated.js because ~15k
// numbers do not fit on a Windows command line as props.
const ENERGY_HOP = 0.02;
const HAS_ENERGY = !!(ENERGY && ENERGY.length);
const energyAt = (t) => {
  if (!HAS_ENERGY) return 0;
  const i = Math.floor(t / ENERGY_HOP);
  return i >= 0 && i < ENERGY.length ? ENERGY[i] : 0;
};
const loudnessOver = (a, b) => {
  if (!HAS_ENERGY || !(b > a)) return 0;
  const i0 = Math.max(0, Math.floor(a / ENERGY_HOP));
  const i1 = Math.min(ENERGY.length, Math.ceil(b / ENERGY_HOP));
  if (i1 <= i0) return 0;
  let s = 0;
  for (let i = i0; i < i1; i++) s += ENERGY[i];
  return s / (i1 - i0);
};

// Two ways a font gets here, and the difference between them is the whole
// point of this file.
//
//   FONT_FILE       a local .ttf registered under a name we choose. Used for
//                   BOTH kinds of font, because the CSS font-family stack
//                   cannot name a font that is not installed, and a font file
//                   on disk is not installed.
//   LEGACY_FONT_FILE the same thing, but the lyrics have already been
//                   transcoded to Preeti key sequences, so this is a font whose
//                   text is NOT the Devanagari in the .lrc.
//
// FONT_FILE is the interesting one: it is how a distinctive Devanagari face is
// used WITHOUT a layout file. The "custom font" look does not require a legacy
// font -- it requires a typeface that is not the system default. There are 58
// Unicode Devanagari fonts in nepali-legacy-fonts, many of them display faces,
// and a Unicode font is handed the lyrics unchanged, so there is no key layout
// that can render the wrong letters. A legacy font is the only thing that
// carries that risk, and it is the only thing that needs transcoding.
if (FONT_FILE) {
  const handle = delayRender(`font: ${FONT_FAMILY_NAME}`);
  const face = new FontFace(
    FONT_FAMILY_NAME,
    `url('${staticFile("fonts/" + FONT_FILE)}') format('truetype')`,
    {}
  );
  face
    .load()
    .then((loaded) => {
      document.fonts.add(loaded);
      continueRender(handle);
    })
    .catch((err) => {
      // A font that will not load renders the fallback, which is a valid-looking
      // video in the wrong typeface. Say so: the frame is otherwise fine and
      // nothing else reports it.
      console.error(`Font failed to load: ${FONT_FAMILY_NAME} (${FONT_FILE})`, err);
      continueRender(handle);
    });
}

if (LEGACY_FONT_FILE) {
  // Legacy Preeti-era fonts (AMS/Ananda/Abhinav): load the actual .ttf through
  // the FontFace API -- a bare CSS font-family cannot name these fonts reliably
  // across Chromium sandbox profiles, but explicit bytes always register. The
  // FILE is copied into public/fonts by render.mjs; text arrives pre-converted
  // to Preeti key sequences (scripts/lrc_legacy.py), which these fonts map to
  // their real Devanagari glyphs.
  const handle = delayRender(`legacy font: ${LEGACY_FONT_FAMILY}`);
  const face = new FontFace(
    LEGACY_FONT_FAMILY,
    `url('${staticFile("fonts/" + LEGACY_FONT_FILE)}') format('truetype')`,
    { weight: "400" }
  );
  face
    .load()
    .then((loaded) => {
      document.fonts.add(loaded);
      continueRender(handle);
    })
    .catch((err) => {
      console.error(`Legacy font failed: ${LEGACY_FONT_FAMILY}`, err);
      continueRender(handle);
    });
}

const FONT_FAMILY =
  LEGACY_FONT_FAMILY ||
  // A --font-file is registered under FONT_FAMILY_NAME and must lead the stack,
  // or the CSS fallback below wins and the render quietly uses the system font
  // instead -- which looks like the flag was ignored rather than like an error.
  (FONT_FILE ? '"' + FONT_FAMILY_NAME + '", ' : "") +
  (process.env.LYRIC_FONT ||
    '"Noto Sans Devanagari", "Nirmala UI", "Microsoft New Tai Lue", "Segoe UI", sans-serif');

// Legacy Preeti text is visual-order ASCII: applying fontWeight 700 makes
// Chromium synthesize fake bold (double-draw smear), and letter-spacing
// breaks the pre-base matra positioning that lives in the glyph order.
const legacyTextStyle = LEGACY_FONT_FAMILY ? { fontWeight: 400 } : {};

// -- random font size (--size-mode phrase|word) -----------------------------
//
// WORD granularity is safe; LETTER granularity is not. Devanagari's
// shirorekha -- the horizontal headline running across the top of a word --
// is one continuous bar. Give two letters of the same word different sizes
// and the bar visibly snaps in half. At a word boundary there is already a
// natural gap in the headline, so sizing whole words changes nothing about
// how the glyphs join. The Preeti key text is safe too: lrc_legacy.py splits
// and rejoins on spaces, so word boundaries survive the conversion.
//
// Word multipliers are expressed as PERCENTAGES of the parent, not pixels,
// so the outgoing line can still be shrunk as a whole (it renders at 0.62 /
// 0.8 of the current size) without its words escaping that scale.
function wordSpans(text, seed, index, amount) {
  return text.split(" ").map((w, i) => (
    <React.Fragment key={i}>
      {i > 0 ? " " : null}
      <span style={{ fontSize: (sizeFor(seed, index, amount, "w" + i) * 100).toFixed(2) + "%" }}>
        {w}
      </span>
    </React.Fragment>
  ));
}

const clamp01 = (x) => Math.min(Math.max(x, 0), 1);
const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const easeIn = (t) => Math.pow(clamp01(t), 3);

// Deterministic 0..1 hash, for per-letter variation that must be identical
// across renders (same reason every other choice in this file is seeded).
const pseudo = (n) => {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

// Entry is short so even 0.5s cues become readable quickly.
// Exit is a HARD CUT at cue.end (no early fade) so end timing is respected
// exactly — words disappear at the timed end, not before it.
const ENTER = 0.18; // seconds
const EXIT = 0;

// -- word-by-word animation (--word-anim) ------------------------------------
//
// Each word gets its own start time (src/word-timing.js) and animates in when
// it arrives, so a line is built on screen word by word instead of appearing
// all at once. Words already sung STAY visible -- the line is not wiped after
// the fact, because the audience needs to read the whole line while the next
// one is already coming in.
//
// The per-word style is picked from the same seeded pool as line styles, keyed
// on (seed, cueIndex, wordIndex), so it is deterministic like everything else
// here. The word index is part of the key so words in one line do not all get
// the same animation.
function wordStyleFor(seedText, cueIndex, wordIndex, force) {
  return styleFor(`${seedText}#${cueIndex}`, wordIndex, force);
}

export const WORD_ANIMS = [
  "off", "reveal", "karaoke", "pulse",
  "bounce", "shake", "wave", "jelly", "flip", "slide", "glow",
  "drop", "swing", "spin", "squash", "zoom", "blur", "tilt", "skew", "stamp",
  "slide-down", "slide-up", "typewriter", "flip-y", "scatter", "wobble", "glitch",
  "in-left", "in-right", "in-top", "in-bottom", "swirl", "rubber", "flicker",
  "fill", "shiny", "blur-up", "echo", "depth", "gradient", "fuzzy",
  "sharpen", "highlight", "morph",
  "auto",
];

// "auto" picks a different animation for every word from this pool, so one line
// reads as a sequence of little moves instead of the same move repeated.
// No shake here: it was the most disliked move. Everything in this pool is a
// one-shot entrance that settles to rest -- no endless repeating motion.
// wobble appears exactly ONCE in this pool: it is fine as an occasional
// per-word accent, but when it showed up all over the song it read as
// "everything is spinning". One slot in ~27 = rare and randomized.
// Horizontal and vertical entrances are balanced on purpose: the first cut
// only ever seemed to come from the left because the vertical moves were a
// minor share of the pool.
const AUTO_WORD_ANIMS = [
  "glow", "bounce", "jelly", "pulse", "reveal", "wave", "flip", "slide",
  "karaoke", "drop", "drop", "in-top", "in-top", "slide-down", "slide-down",
  "slide-up", "in-bottom", "spin", "squash", "zoom", "blur", "tilt",
  "stamp", "typewriter", "flip-y", "glitch", "wobble", "in-left", "in-right",
  "swirl", "rubber", "flicker", "fill", "fill",
];

// Extra auto-pool entries from the UI-motion redesign (React Bits / Magic UI
// text animations). Only dealt into `auto` when --ui-motion / --look editorial
// is on, so the original auto sequence is unchanged without it.
const AUTO_WORD_ANIMS_UI = [
  "shiny", "blur-up", "echo", "depth", "gradient", "fuzzy",
  "sharpen", "highlight", "morph",
];

// Whole-word accents are red/blue only (green/orange were too much on a full
// word), with red twice as likely as blue.
const WORD_ACCENTS = ["#FF2D2D", "#FF2D2D", "#0A84FF"];

// Hand-drawn underline paths (viewBox 100x10). Three variants so the underline
// does not look stamped on every word -- the rough-notation "underline" idea
// from Magic UI's Highlighter, drawn as an SVG path whose dash offset follows
// the word's arrival. Drawn, not placed, so it stays frame-exact.
const UNDERLINE_PATHS = [
  "M2 6.5 C 18 2.5, 34 8.5, 52 5.5 S 82 2.5, 98 6",
  "M2 5.5 C 20 7.5, 36 2, 54 6 S 80 8, 98 4.5",
  "M2 7 C 16 3, 38 7.5, 50 4.5 S 84 3, 98 6.5",
];

/**
 * Visual state of one word at time t.
 *
 * @param {string} mode   off | reveal | karaoke | pulse | bounce | shake |
 *                        wave | jelly | flip | slide
 * @param {number} start  when this word begins
 * @param {number} end    when the next word begins (== cue end for the last)
 * @param {number} t      current time in seconds
 * @param {object} st     line-level style, reused so the word matches the line
 * @param {number} [salt] word index, so shake/slide vary per word
 */
export function wordState(mode, start, end, t, st, salt = 0, beatHz = 1.5, easeFn = easeOut, springOn = false) {
  if (mode === "off" || !st) return { opacity: 1, transform: "" };

  // st carries the line's shadow/filter, which each word should keep; only the
  // animated properties are overridden below.
  const p = clamp01((t - start) / Math.max(0.05, end - start));
  // Each word gets its own entrance speed (0.22..0.5s), so even two words with
  // the same move do not play it identically.
  const dur = 0.22 + pseudo(salt * 7 + 1) * 0.28;
  const local = clamp01((t - start) / dur);
  const inE = easeFn(local);
  // Oscillations run at the beat rate so the motion matches the song's BPM.
  const omega = beatHz * Math.PI * 2;

  if (mode === "reveal") {
    // Rise into place quickly, then hold for the rest of the slot.
    const rE = easeFn(clamp01((t - start) / 0.22));
    return { ...st, opacity: rE, transform: `translateY(${(1 - rE) * 14}px)` };
  }

  if (mode === "karaoke") {
    // Brightest at the moment it lands, settling back after: this is what makes
    // the eye follow along the line.
    const kE = easeFn(clamp01((t - start) / 0.18));
    const hot = 1 - p;
    return {
      ...st,
      opacity: kE,
      textShadow: `0 0 ${(10 + hot * 26).toFixed(1)}px rgba(255,255,255,${(0.35 + hot * 0.6).toFixed(2)})`,
    };
  }

  if (mode === "pulse") {
    // A small scale pop as the word lands, nothing after.
    if (springOn) {
      const sE = springOut(Math.max(0, t - start), 0.34, 0.65);
      return {
        ...st,
        opacity: clamp01(local * 4),
        transform: `scale(${(0.9 + 0.1 * sE).toFixed(4)})`,
      };
    }
    const pE = easeFn(clamp01((t - start) / 0.2));
    return {
      ...st,
      opacity: pE,
      transform: `scale(${(0.9 + 0.1 * pE).toFixed(4)})`,
    };
  }

  if (mode === "blur-up") {
    // React Bits BlurText / Magic UI BlurFade: blur + rise + fade as one
    // entrance. Paint-first (blur/opacity) with a small translate.
    const k = 1 - inE;
    return {
      ...st,
      opacity: clamp01(local * 2),
      transform: `translateY(${(k * 18).toFixed(2)}px)`,
      filter: `blur(${(k * 8).toFixed(2)}px)`,
    };
  }

  if (mode === "shiny") {
    // React Bits ShinyText / Magic UI AnimatedShinyText: a light band sweeps
    // across the glyphs. Paint-only (gradient clipped to text), so the
    // shirorekha is untouched -- the same technique as `fill` below.
    const cycle = 1.6;
    const sweep = ((((t - start) % cycle) + cycle) % cycle) / cycle;
    const pos = (sweep * 100).toFixed(1);
    return {
      ...st,
      opacity: clamp01(local * 3),
      textShadow: "none",
      backgroundImage:
        "linear-gradient(105deg, rgba(255,255,255,0.72) 0%, rgba(255,255,255,0.72) 40%, #FFFFFF 50%, rgba(255,255,255,0.72) 60%, rgba(255,255,255,0.72) 100%)",
      backgroundSize: "220% 100%",
      backgroundPosition: `${pos}% 0%`,
      WebkitBackgroundClip: "text",
      backgroundClip: "text",
      color: "transparent",
      WebkitTextFillColor: "transparent",
    };
  }

  if (mode === "bounce") {
    // Spring drop: overshoots its own size, then settles.
    if (springOn) {
      // Underdamped spring (damping 0.62): a real overshoot-and-settle.
      const sE = springOut(Math.max(0, t - start), 0.42, 0.62);
      return {
        ...st,
        opacity: clamp01(local * 4),
        transform: `translateY(${((1 - sE) * 24).toFixed(2)}px) scale(${(1 + Math.max(0, sE - 1) * 0.5).toFixed(4)})`,
      };
    }
    const k = 1 - inE;
    const over = Math.sin(local * Math.PI) * 0.18 * (1 - local);
    return {
      ...st,
      opacity: clamp01(local * 3),
      transform: `translateY(${(-k * 24).toFixed(2)}px) scale(${(1 + over).toFixed(4)})`,
    };
  }

  if (mode === "shake") {
    // A short decaying jitter as the word lands -- strong enough to read from
    // the back of the room, short enough not to hurt legibility.
    const age = t - start;
    const decay = Math.max(0, 1 - age / Math.max(0.35, 2.2 / beatHz));
    const dx = Math.sin(age * omega * 4 + salt * 2.1) * 11 * decay;
    const dy = Math.cos(age * omega * 4 + salt * 1.3) * 7 * decay;
    const rot = Math.sin(age * omega * 4 + salt) * 2.5 * decay;
    return {
      ...st,
      opacity: clamp01(local * 4),
      transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) rotate(${rot.toFixed(2)}deg)`,
    };
  }

  if (mode === "wave") {
    const k = 1 - inE;
    const rot = Math.sin(local * Math.PI) * 7 * (1 - local);
    return {
      ...st,
      opacity: clamp01(local * 2.5),
      transform: `translateY(${(k * 20).toFixed(2)}px) rotate(${rot.toFixed(2)}deg)`,
    };
  }

  if (mode === "jelly") {
    // Squash and stretch, alternating, damping out.
    if (springOn) {
      // Underdamped spring around 1: the oscillation IS the jelly.
      const osc = springOut(Math.max(0, t - start), 0.46, 0.45) - 1;
      return {
        ...st,
        opacity: clamp01(local * 4),
        transform: `scale(${(1 + osc * 0.4).toFixed(3)}, ${(1 - osc * 0.4).toFixed(3)})`,
      };
    }
    const k = 1 - local;
    const osc = Math.sin(local * Math.PI * 3) * k;
    return {
      ...st,
      opacity: clamp01(local * 3),
      transform: `scale(${(1 + osc * 0.16).toFixed(3)}, ${(1 - osc * 0.16).toFixed(3)})`,
    };
  }

  if (mode === "flip") {
    return {
      ...st,
      opacity: clamp01(local * 2),
      transform: `perspective(500px) rotateY(${((1 - inE) * 78).toFixed(1)}deg)`,
    };
  }

  if (mode === "slide") {
    const dir = salt % 2 === 0 ? 1 : -1;
    const k = 1 - inE;
    return {
      ...st,
      opacity: clamp01(local * 3),
      transform: `translateX(${(dir * k * 34).toFixed(2)}px)`,
    };
  }

  if (mode === "glow") {
    // Paint-only neon pulse: safe for Devanagari at any strength. The pulse
    // decays after the first beat so the word settles instead of throbbing
    // forever.
    const gE = easeFn(clamp01((t - start) / 0.2));
    const hot = Math.max(0, 1 - (t - start) / 0.9);
    const pulse = (0.5 + 0.5 * Math.sin(t * omega)) * hot;
    return {
      ...st,
      opacity: gE,
      textShadow: `0 0 ${(8 + pulse * 26).toFixed(1)}px rgba(255,255,255,0.9), 0 0 ${(20 + pulse * 46).toFixed(1)}px rgba(255,255,255,0.45)`,
    };
  }

  if (mode === "drop") {
    const k = 1 - inE;
    return { ...st, opacity: clamp01(local * 3), transform: `translateY(${(-k * 60).toFixed(2)}px)` };
  }
  if (mode === "swing") {
    const k = 1 - inE;
    return {
      ...st,
      opacity: clamp01(local * 3),
      transform: `rotate(${(-k * 10).toFixed(2)}deg) translateY(${(k * 10).toFixed(2)}px)`,
    };
  }
  if (mode === "spin") {
    const k = 1 - inE;
    return {
      ...st,
      opacity: clamp01(local * 3),
      transform: `rotate(${(-k * 20).toFixed(1)}deg) scale(${(0.7 + 0.3 * inE).toFixed(4)})`,
    };
  }
  if (mode === "squash") {
    const k = springOn
      ? 1 - springOut(Math.max(0, t - start), 0.4, 0.55)
      : 1 - inE;
    return {
      ...st,
      opacity: clamp01(local * 3),
      transform: `scale(${(1 + k * 0.3).toFixed(3)}, ${(1 - k * 0.3).toFixed(3)})`,
    };
  }
  if (mode === "zoom") {
    const k = 1 - inE;
    return {
      ...st,
      opacity: clamp01(local * 2),
      transform: `scale(${(1 + k * 0.6).toFixed(3)})`,
    };
  }
  if (mode === "blur") {
    return { ...st, opacity: clamp01(local * 2), filter: `blur(${((1 - inE) * 10).toFixed(2)}px)` };
  }
  if (mode === "tilt") {
    return { ...st, opacity: clamp01(local * 3), transform: `rotate(${((1 - inE) * 8).toFixed(1)}deg)` };
  }
  if (mode === "skew") {
    return { ...st, opacity: clamp01(local * 3), transform: `skewX(${((1 - inE) * 14).toFixed(1)}deg)` };
  }
  if (mode === "stamp") {
    return {
      ...st,
      opacity: clamp01(local * 4),
      transform: `scale(${(1 + (1 - inE) * 0.8).toFixed(3)})`,
    };
  }
  if (mode === "slide-down") {
    return { ...st, opacity: clamp01(local * 3), transform: `translateY(${(-(1 - inE) * 30).toFixed(2)}px)` };
  }
  if (mode === "slide-up") {
    return { ...st, opacity: clamp01(local * 3), transform: `translateY(${((1 - inE) * 30).toFixed(2)}px)` };
  }
  if (mode === "typewriter") {
    return {
      ...st,
      opacity: 1,
      clipPath: `inset(0 ${((1 - inE) * 100).toFixed(1)}% 0 0)`,
    };
  }
  if (mode === "flip-y") {
    return {
      ...st,
      opacity: clamp01(local * 2),
      transform: `perspective(500px) rotateY(${((1 - inE) * 80).toFixed(1)}deg)`,
    };
  }
  if (mode === "scatter") {
    const r1 = pseudo(salt * 3 + 2);
    const r2 = pseudo(salt * 5 + 4);
    const r3 = pseudo(salt * 7 + 6);
    const k = 1 - inE;
    return {
      ...st,
      opacity: clamp01(local * 2.5),
      transform: `translate(${((r1 - 0.5) * 50 * k).toFixed(1)}px, ${((r2 - 0.5) * 36 * k).toFixed(1)}px) rotate(${((r3 - 0.5) * 24 * k).toFixed(1)}deg)`,
    };
  }
  if (mode === "wobble") {
    const k = 1 - local;
    const osc = Math.sin(local * Math.PI * 4);
    return {
      ...st,
      opacity: clamp01(local * 3),
      transform: `rotate(${(osc * k * 8).toFixed(1)}deg) scale(${(1 + Math.sin(local * Math.PI * 2) * k * 0.08).toFixed(3)})`,
    };
  }
  if (mode === "glitch") {
    const k = 1 - local;
    const dx = Math.sin(local * 90) * k * 8;
    return {
      ...st,
      opacity: clamp01(local * 4),
      transform: `translateX(${dx.toFixed(2)}px)`,
    };
  }
  if (mode === "fill") {
    // Karaoke fill: a left-to-right gradient painted along the sung progress,
    // clipped to the glyphs. Paint-only, so it is Devanagari-safe.
    const pct = (p * 100).toFixed(1);
    return {
      ...st,
      opacity: 1,
      textShadow: "none",
      backgroundImage: `linear-gradient(90deg, #FFFFFF 0% ${pct}%, rgba(255,255,255,0.22) ${pct}% 100%)`,
      WebkitBackgroundClip: "text",
      backgroundClip: "text",
      color: "transparent",
      WebkitTextFillColor: "transparent",
    };
  }
  if (mode === "in-left") {
    return {
      ...st,
      opacity: clamp01(local * 3),
      transform: `translateX(${(-(1 - inE) * 38).toFixed(2)}px)`,
    };
  }
  if (mode === "in-right") {
    return {
      ...st,
      opacity: clamp01(local * 3),
      transform: `translateX(${((1 - inE) * 38).toFixed(2)}px)`,
    };
  }
  if (mode === "in-top") {
    return {
      ...st,
      opacity: clamp01(local * 3),
      transform: `translateY(${(-(1 - inE) * 40).toFixed(2)}px)`,
    };
  }
  if (mode === "in-bottom") {
    return {
      ...st,
      opacity: clamp01(local * 3),
      transform: `translateY(${((1 - inE) * 40).toFixed(2)}px)`,
    };
  }
  if (mode === "swirl") {
    const k = 1 - inE;
    return {
      ...st,
      opacity: clamp01(local * 3),
      transform: `rotate(${(-k * 18).toFixed(1)}deg) translateY(${(k * 18).toFixed(2)}px) scale(${(0.85 + 0.15 * inE).toFixed(3)})`,
    };
  }
  if (mode === "rubber") {
    const k = springOn
      ? 1 - springOut(Math.max(0, t - start), 0.42, 0.5)
      : 1 - inE;
    return {
      ...st,
      opacity: clamp01(local * 3),
      transform: `scale(${(1 - k * 0.15).toFixed(3)}, ${(1 + k * 0.35).toFixed(3)})`,
    };
  }
  if (mode === "flicker") {
    const f = pseudo(salt * 5 + Math.floor(t * 20));
    return {
      ...st,
      opacity: clamp01(inE * (0.35 + 0.65 * f)),
      transform: `translateX(${((f - 0.5) * 4).toFixed(2)}px)`,
    };
  }
  if (mode === "echo") {
    // React Bits EchoText: trailing copies of the word behind it, painted as
    // layered text-shadows -- paint-only, so the shirorekha is untouched.
    const gE = easeFn(clamp01((t - start) / 0.22));
    const k = 1 - gE;
    const dx = 9 + k * 14;
    return {
      ...st,
      opacity: gE,
      textShadow:
        `${dx.toFixed(1)}px 0 0 rgba(255,255,255,${(0.42 * gE).toFixed(2)}), ` +
        `${(dx * 2).toFixed(1)}px 0 0 rgba(255,255,255,${(0.18 * gE).toFixed(2)})`,
    };
  }
  if (mode === "depth") {
    // React Bits DepthText: stacked copies behind the face read as depth.
    const gE = easeFn(clamp01((t - start) / 0.26));
    const k = 1 - gE;
    const layers = [];
    for (let n = 1; n <= 4; n++) {
      layers.push(
        `${(-n * (2.2 + k * 2)).toFixed(1)}px ${(n * 1.4).toFixed(1)}px 0 ` +
          `rgba(255,255,255,${(0.3 - n * 0.055).toFixed(2)})`
      );
    }
    return {
      ...st,
      opacity: clamp01(local * 3),
      textShadow: layers.join(", "),
      transform: `scale(${(0.94 + 0.06 * gE).toFixed(4)})`,
    };
  }
  if (mode === "gradient") {
    // React Bits GradientText / Magic UI AnimatedGradientText: a moving
    // highlight band across the glyphs. Paint-only (clipped to text); the band
    // uses one warm palette hue, never a rainbow.
    const gE = easeFn(clamp01((t - start) / 0.2));
    const sweep = ((((t - start) % 1.8) + 1.8) % 1.8) / 1.8;
    return {
      ...st,
      opacity: gE,
      textShadow: "none",
      backgroundImage:
        "linear-gradient(100deg, #FFFFFF 0%, #FFFFFF 36%, #FFB300 50%, #FFFFFF 64%, #FFFFFF 100%)",
      backgroundSize: "220% 100%",
      backgroundPosition: `${(sweep * 100).toFixed(1)}% 0%`,
      WebkitBackgroundClip: "text",
      backgroundClip: "text",
      color: "transparent",
      WebkitTextFillColor: "transparent",
    };
  }
  if (mode === "fuzzy") {
    // React Bits FuzzyText: a brief unstable jitter around the glyphs that
    // resolves to sharp. Paint-first (opacity/blur), tiny translate.
    const gE = easeFn(clamp01((t - start) / 0.3));
    const n = pseudo(Math.floor(t * 24) * 7 + salt * 13);
    const n2 = pseudo(Math.floor(t * 24) * 11 + salt * 5 + 1);
    return {
      ...st,
      opacity: clamp01(gE * (0.6 + 0.4 * n)),
      filter: `blur(${((1 - gE) * 1.2 + n * 0.5).toFixed(2)}px)`,
      transform: `translate(${((n - 0.5) * 3).toFixed(2)}px, ${((n2 - 0.5) * 2).toFixed(2)}px)`,
    };
  }
  if (mode === "sharpen") {
    // FlowToken blurAndSharpen: blur fades away and the word comes into focus,
    // with no translate -- it reads as focus rather than arrival.
    const gE = easeFn(clamp01((t - start) / 0.26));
    return {
      ...st,
      opacity: gE,
      filter: `blur(${((1 - gE) * 5).toFixed(2)}px)`,
    };
  }
  if (mode === "highlight") {
    // FlowToken highlight / rough-notation highlight, adapted to the Add/Screen
    // rule: NO solid box behind the text (a box glows as a rectangle over the
    // camera feed). Instead the glyph itself flashes warm amber and settles to
    // white, with a short warm glow that decays.
    const gE = easeFn(clamp01((t - start) / 0.35));
    const mix = 1 - gE;
    const g = Math.round(179 + (255 - 179) * gE);
    const b = Math.round(0 + 255 * gE);
    return {
      ...st,
      opacity: clamp01(local * 3),
      color: `rgb(255, ${g}, ${b})`,
      textShadow: `0 0 ${(10 + mix * 30).toFixed(1)}px rgba(255, 179, 0, ${(0.75 * mix).toFixed(2)})`,
    };
  }
  if (mode === "morph") {
    // Torph's classic morph: the new word settles from slightly smaller and
    // blurred into place. Uses the damped spring when --spring is on.
    const gE = springOn ? springOut(Math.max(0, t - start), 0.4, 1) : easeFn(local);
    const k = 1 - gE;
    return {
      ...st,
      opacity: clamp01(local * 3),
      transform: `scale(${(0.94 + 0.06 * gE).toFixed(4)})`,
      filter: `blur(${(k * 6).toFixed(2)}px)`,
    };
  }

  return { ...st, opacity: 1, transform: "" };
}

/**
 * Render a cue's words as spans, each animated on its own start time.
 *
 * The line-level style `st` is deliberately NOT applied to the words: it holds
 * the whole-line entrance/exit and a `scale()` in it would fight the per-word
 * transform. The caller keeps it on the wrapping element.
 */
function animatedWords(text, opts) {
  const { seed, index, anim, sizeMode, sizeVar, t, cueTime, cueEnd,
          letterAnim, letterSizeVar, colorMode, bpm, beatOffset, easeFn, springOn,
          upcomingDim, uiMotion } = opts;
  const words = wordTimings({ text, time: cueTime, end: cueEnd });
  if (words.length === 0) return text;
  // --ui-motion / --look editorial adds the UI-library-inspired moves to the
  // auto pools; without it `auto` deals exactly the original pools.
  const wordPool = uiMotion ? AUTO_WORD_ANIMS.concat(AUTO_WORD_ANIMS_UI) : AUTO_WORD_ANIMS;
  const letterPool = uiMotion ? AUTO_LETTER_ANIMS.concat(AUTO_LETTER_ANIMS_UI) : AUTO_LETTER_ANIMS;

  const amount = Number(sizeVar) || 0;
  // Musical phase: when a BPM is known every oscillation runs on beats, so the
  // shake/glow/idle land with the music instead of on arbitrary timers.
  const beatHz = Number(bpm) > 0 ? Number(bpm) / 60 : 1.5;
  // --offset (seconds to the first beat) shifts the whole grid onto the music.
  const beat = (t - (Number(beatOffset) || 0)) * beatHz;
  let prevWm = null;
  // One accent word per colored line. ~1 line in 3 gets any colour at all, which
  // is the reference's density (it was 22% of text frames there). Long lines get
  // colour less often -- too many words with colour reads as noise.
  // Section intensity: a loud chorus line gets more colour than a quiet verse
  // line (0.5 = neutral when no loudness envelope is available).
  const heat = HAS_ENERGY ? loudnessOver(cueTime, cueEnd) : 0.5;
  const colorChance =
    (words.length > 4 ? 0.28 : words.length > 2 ? 0.4 : 0.5) * (0.7 + heat * 0.6);
  const lineColored = !!colorMode && pseudo(index * 41 + 3) < colorChance;
  // EMPHASIS ENGINE: instead of a uniform random word, score each word by how
  // much it wants the accent -- length, line-final position, punctuation --
  // plus a seeded tie-break. Long meaningful words win over particles.
  const emphasisScore = (w, i) => {
    const txt = String(w.text || "").trim();
    let s = 0;
    if (txt.length >= 5) s += 2;
    else if (txt.length <= 2) s -= 1;
    if (i === words.length - 1) s += 1.5;
    if (/[?!॥]$/.test(txt)) s += 1;
    if (/[,;…]$/.test(txt)) s += 0.5;
    // Sung loudness: the voice actually peaks on this word.
    if (HAS_ENERGY) s += loudnessOver(w.start, w.end) * 2.5;
    return s + pseudo(index * 101 + i * 37) * 1.2;
  };
  const accentWord = lineColored
    ? words.reduce(
        (best, w, i) => (emphasisScore(w, i) > emphasisScore(words[best], best) ? i : best),
        0
      )
    : -1;
  // Letter-level accent is the more expressive one, so it gets the larger
  // share: per-letter and per-word are different looks, not the same one.
  const accentKind = pseudo(index * 11 + 5) < 0.35 ? "word" : "letter";

  return words.map((w, i) => {
    // "auto" gives every word its own move from the pooled set, never the same
    // move twice in a row -- repetition is what made it feel mechanical.
    let wm =
      anim === "auto"
        ? wordPool[
            Math.floor(pseudo(i * 31 + index * 7) * wordPool.length) %
              wordPool.length
          ]
        : anim;
    if (anim === "auto" && wm === prevWm) {
      wm = wordPool[(wordPool.indexOf(wm) + 1) % wordPool.length];
    }
    prevWm = wm;
    // Sometimes a word shows up a little before its sung moment, so the line
    // fills in progressively instead of strictly left to right.
    const lead = pseudo(index * 17 + i * 5 + 3) < 0.35 ? (w.end - w.start) * 0.25 : 0;
    const wordStart = Math.max(cueTime, w.start - lead);
    const ws = wordState(
      wm,
      wordStart,
      w.end,
      t,
      wm === "off" ? null : cueStyle(wordStyleFor(seed, index, i), 1, 0, 0),
      i,
      beatHz,
      easeFn,
      springOn
    );
    // Sparse idle motion: most words hold perfectly still, but ~30% get a
    // small, varied drift (bob / sway / tilt / breathe) so the line feels alive
    // without every word wobbling the same way. This is the sway the user
    // liked -- just randomized per word instead of running on all of them.
    // Most words keep living after they land. Kinds are deliberately
    // NON-rotating -- the "round round" look was the complaint -- and each has
    // its own amplitude/frequency/phase, so no two words move the same way.
    //   1 bob Y | 2 sway X | 3 breathe | 4 shimmer | 5 diagonal drift
    const IDLE_KINDS = [1, 1, 2, 2, 3, 3, 4, 5];
    const idleRoll = pseudo(i * 7 + index * 3);
    const idleKind =
      idleRoll < 0.35
        ? 0
        : IDLE_KINDS[
            Math.floor(pseudo(i * 5 + 1) * IDLE_KINDS.length) % IDLE_KINDS.length
          ];
    const idlePhase =
      beat * Math.PI * 2 * (0.25 + pseudo(i * 13 + 4) * 0.35) + i * 1.2;
    const idleAmp = 2.5 + pseudo(i * 11 + 2) * 4.0;
    const idle =
      idleKind === 1
        ? ` translateY(${(Math.cos(idlePhase) * idleAmp).toFixed(2)}px)`
        : idleKind === 2
          ? ` translateX(${(Math.sin(idlePhase) * idleAmp).toFixed(2)}px)`
          : idleKind === 3
            ? ` scale(${(1 + Math.sin(idlePhase) * 0.02).toFixed(4)})`
            : idleKind === 4
              ? ` translate(${(Math.sin(t * 9 + i) * 1.2).toFixed(2)}px, ${(Math.cos(t * 7 + i) * 1.0).toFixed(2)}px)`
              : idleKind === 5
                ? ` translate(${(Math.sin(idlePhase) * idleAmp * 0.7).toFixed(2)}px, ${(Math.cos(idlePhase) * idleAmp * 0.7).toFixed(2)}px)`
                : "";
    const pct =
      sizeMode === "word"
        ? (sizeFor(seed, index, amount, "w" + i) * 100).toFixed(2) + "%"
        : null;
    // Sparse, tasteful coloring, measured from the reference video: most lines
    // are pure white, and a colored line carries ONE accent word, in ONE hue.
    // Never every word, never two hues in a line, never the whole sentence.
    const colorKind =
      colorMode && i === accentWord
        ? accentKind
        : "none";
    const wordColor =
      colorKind === "word"
        ? WORD_ACCENTS[
            Math.floor(pseudo(index * 31 + i * 17 + 9) * WORD_ACCENTS.length) %
              WORD_ACCENTS.length
          ]
        : null;
    // Magic UI TextReveal idea: words that are not sung yet can sit dimly in
    // place instead of being invisible, so the line is readable as it fills in.
    // Off by default (0) -- the editorial look sets 0.14.
    if (upcomingDim > 0 && t < wordStart) {
      return (
        <React.Fragment key={i}>
          {i > 0 ? " " : null}
          <span
            style={{
              display: "inline-block",
              ...(pct ? { fontSize: pct } : {}),
              ...(wordColor ? { color: wordColor } : {}),
              opacity: upcomingDim,
            }}
          >
            {w.text}
          </span>
        </React.Fragment>
      );
    }
    // Occasional faint underline, like the reference video: seeded, so only
    // some words get one, and it draws on as the word arrives. At most one
    // boxed word per line.
    const wordIn = clamp01((t - wordStart) / 0.25);
    const hasUnderline = pseudo(index * 29 + i * 13 + 5) < 0.5;
    const underlineColor = wordColor || "#ffffff";
    const underlinePath =
      UNDERLINE_PATHS[Math.floor(pseudo(index * 43 + i * 17 + 7) * 3) % 3];
    return (
      <React.Fragment key={i}>
        {i > 0 ? " " : null}
        <span
          style={{
            // inline-block so a scale() has its own box to act on; on a plain
            // inline span the transform would apply to the whole line.
            display: "inline-block",
            ...(hasUnderline ? { position: "relative" } : {}),
            ...(pct ? { fontSize: pct } : {}),
            ...(wordColor ? { color: wordColor } : {}),
            ...ws,
            transform: (ws.transform || "") + idle,
          }}
        >
          {hasUnderline ? (
            uiMotion ? (
              <svg
                viewBox="0 0 100 10"
                preserveAspectRatio="none"
                style={{
                  position: "absolute",
                  left: 0,
                  bottom: "-0.22em",
                  width: "100%",
                  height: "0.16em",
                  overflow: "visible",
                  opacity: 0.55,
                }}
              >
                <path
                  d={underlinePath}
                  fill="none"
                  stroke={underlineColor}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  pathLength="100"
                  strokeDasharray="100"
                  strokeDashoffset={(100 - wordIn * 100).toFixed(1)}
                />
              </svg>
            ) : (
              <span
                style={{
                  position: "absolute",
                  left: 0,
                  bottom: "-0.16em",
                  height: "2px",
                  width: (wordIn * 100).toFixed(1) + "%",
                  background: underlineColor,
                  opacity: 0.4,
                  borderRadius: "2px",
                }}
              />
            )
          ) : null}
          {wm === "fill" || wm === "shiny" || wm === "gradient" ? w.text : letterNodes(w.text, {
            seed, wordIndex: index, letterIndexBase: i,
            // Per-letter SIZE only on some words. The shirorekha is continuous
            // across a word, so letters.js caps it at 3%; keeping it occasional
            // (instead of on every word) keeps the headline intact most of the
            // time while still breaking up the rhythm.
            letterSizeVar:
              pseudo(i * 23 + index * 5 + 1) < 0.6 ? letterSizeVar : 0,
            // Per-word letter animation when "auto": each word unrolls its own
            // way instead of the whole song sharing one letter move.
            letterAnim:
              letterAnim === "auto"
                ? letterPool[
                    Math.floor(pseudo(i * 19 + index * 11 + 3) * letterPool.length) %
                      letterPool.length
                  ]
                : letterAnim,
            t, wordStart, wordEnd: w.end,
            colorMode: colorKind === "letter" ? colorMode : null,
            cueIndex: index, wordIdx: i, bpm, easeFn, springOn,
          })}
        </span>
      </React.Fragment>
    );
  });
}

// -- per-letter layer (--letter-anim, --letter-var) --------------------------
//
// Sits INSIDE each word span. Letters are grapheme clusters, not codepoints,
// so conjuncts and pre-base matras survive intact -- see src/letters.js for why
// that matters and what breaks otherwise.
//
// Two independent knobs:
//
//   --letter-anim  per-letter animation. Safe at any strength, because a
//                  letter can appear without changing its size.
//   --letter-var   per-letter SIZE. Clamped to LETTER_SIZE_CAP (0.12) because
//                  the shirorekha is continuous across a word: past that, two
//                  letters at different sizes visibly snap the headline in
//                  half and the word stops looking typeset.
// Devanagari note: the shirorekha is continuous across a word, so per-grapheme
// GEOMETRY (translate/rotate/scale) visibly breaks it. Amplitudes here stay
// modest and short-lived (it reads as letters flying in); paint-only modes
// (fade, blur, wipe, flicker) are the safest for long holds.
export const LETTER_ANIMS = [
  "off", "fade", "rise", "pop", "wipe",
  "wave", "bounce", "flip", "blur", "swing", "jumble", "flicker", "drop",
  "decrypt", "splitflap", "fold", "roll", "typewriter",
  "auto",
];

// Graphemes the decrypt reveal scrambles through before resolving.
const DECRYPT_POOL = [
  "क", "ख", "ग", "घ", "च", "ज", "झ", "ट", "ड", "ण", "त", "द", "न", "प",
  "फ", "ब", "म", "य", "र", "ल", "व", "श", "स", "ह", "ा", "ि", "ु", "े",
  "ो", "्", "ं",
];

// "auto" gives every word its own letter move too -- one fixed letter
// animation for the whole song was half of why everything felt the same.
// swing stays out of the automatic pool; flip is fine. rise/drop (from below
// / from above) are weighted up for top-down variety.
const AUTO_LETTER_ANIMS = [
  "fade", "rise", "rise", "drop", "drop", "pop", "wipe", "wave", "bounce",
  "flip", "blur", "jumble", "flicker", "decrypt",
];

// Extra auto-pool letter moves from the UI-motion redesign. Only used when
// --ui-motion / --look editorial is on.
const AUTO_LETTER_ANIMS_UI = ["splitflap", "fold", "roll", "typewriter"];

/** Visual state of one letter at time t, relative to its word's arrival. */
export function letterState(mode, elapsed, letterIndex, beatHz = 1.5, easeFn = easeOut, springOn = false) {
  if (mode === "off") return {};

  // Each letter trails the one before it slightly, so a word reads as
  // "unrolling" rather than every letter popping at once.
  const delay = letterIndex * 0.035;
  const p = clamp01((elapsed - delay) / 0.20);
  const inE = springOn && (mode === "bounce" || mode === "pop")
    ? springOut(Math.max(0, elapsed - delay), 0.3, 0.62)
    : easeFn(p);

  if (mode === "fade") return { opacity: inE };
  if (mode === "rise") {
    return { opacity: inE, transform: `translateY(${((1 - inE) * 6).toFixed(2)}px)` };
  }
  if (mode === "pop") {
    return {
      opacity: inE,
      transform: `scale(${(0.9 + 0.1 * inE).toFixed(4)})`,
    };
  }
  if (mode === "wipe") {
    // Clip each letter in from its own left edge, left to right.
    return { opacity: 1, clipPath: `inset(0 ${((1 - inE) * 100).toFixed(1)}% 0 0)` };
  }
  if (mode === "wave") {
    // A travelling ripple: each letter bobs on its own phase, one cycle per
    // beat. Kept small -- relative motion between clusters breaks the shirorekha.
    const bob =
      Math.sin(elapsed * beatHz * Math.PI * 2 - letterIndex * 0.9) * (1 - inE) * 3;
    return { opacity: inE, transform: `translateY(${bob.toFixed(2)}px)` };
  }
  if (mode === "bounce") {
    const k = 1 - inE;
    const over = Math.sin(p * Math.PI) * 0.12;
    return {
      opacity: clamp01(p * 3),
      transform: `translateY(${(-k * 5).toFixed(2)}px) scale(${(1 + over).toFixed(3)})`,
    };
  }
  if (mode === "flip") {
    return {
      opacity: inE,
      transform: `perspective(400px) rotateX(${((1 - inE) * 30).toFixed(1)}deg)`,
    };
  }
  if (mode === "fold") {
    // React Bits FoldText: the grapheme unfolds from its top hinge. Brief and
    // bounded -- per-letter geometry across a Devanagari word is only safe
    // while it is small and short-lived (see the shirorekha note above).
    return {
      opacity: clamp01(p * 3),
      transform: `perspective(600px) rotateX(${((1 - inE) * -75).toFixed(1)}deg)`,
      transformOrigin: "50% 0%",
    };
  }
  if (mode === "roll") {
    // motionin.design "Spring"/"Aster": the letter rides a cube rolling forward
    // in 90-degree tilts with a soft overshoot. Brief and bounded -- per-letter
    // geometry across a Devanagari word is only safe short and small.
    const k = 1 - inE;
    return {
      opacity: clamp01(p * 3),
      transform: `perspective(500px) rotateX(${((1 - inE) * -90).toFixed(1)}deg) translateY(${(k * 4).toFixed(2)}px)`,
      transformOrigin: "50% 100%",
    };
  }
  if (mode === "blur") {
    // Paint-only: the safest expressive letter effect for Devanagari.
    return { opacity: inE, filter: `blur(${((1 - inE) * 7).toFixed(2)}px)` };
  }
  if (mode === "drop") {
    // Falls in from above, one letter after another.
    return { opacity: inE, transform: `translateY(${(-(1 - inE) * 10).toFixed(1)}px)` };
  }
  if (mode === "swing") {
    return { opacity: inE, transform: `rotate(${((1 - inE) * 6).toFixed(1)}deg)` };
  }
  if (mode === "jumble") {
    // Letters start scattered and rotated, then snap into their places.
    // Amplitudes deliberately small: a big scatter tears the headline apart.
    const k = 1 - inE;
    const r1 = pseudo(letterIndex * 7 + 3);
    const r2 = pseudo(letterIndex * 13 + 7);
    const r3 = pseudo(letterIndex * 17 + 11);
    return {
      opacity: clamp01(p * 2),
      transform: `translate(${((r1 - 0.5) * 16 * k).toFixed(1)}px, ${((r2 - 0.5) * 12 * k).toFixed(1)}px) rotate(${((r3 - 0.5) * 14 * k).toFixed(1)}deg)`,
    };
  }
  if (mode === "flicker") {
    // Paint-only scramble: brightness/blur flicker that resolves left to right.
    const k = 1 - inE;
    const f = pseudo(letterIndex * 5 + Math.floor(elapsed * 30));
    return {
      opacity: clamp01(inE * (0.35 + 0.65 * f)),
      filter: `blur(${(k * 3 * f).toFixed(2)}px)`,
    };
  }
  return {};
}

/**
 * Render one word's letters as spans. Returns the plain string when both
 * letter features are off, so a normal render builds no extra nodes.
 */
function letterNodes(text, opts) {
  const { seed, wordIndex, letterIndexBase, letterSizeVar, letterAnim, t,
          wordStart, colorMode, cueIndex, wordIdx, bpm, easeFn, springOn } = opts;
  const sizeOn = Number(letterSizeVar) > 0;
  const animOn = letterAnim && letterAnim !== "off";
  const colorOn = !!colorMode;
  if (!sizeOn && !animOn && !colorOn) return text;

  const letters = splitGraphemes(text);
  // TRUE per-letter colour: every grapheme is its own unit. The starting point
  // is seeded per word, then each letter walks the palette, so a word reads as
  // a short colour run instead of one flat hue.
  // Red is weighted 3x when picking colours (artist request); the other
  // primaries keep weight 1.
  const weightedIndex = (n) => {
    const r = pseudo(n) * (3 + PALETTE.length - 1);
    let acc = 0;
    for (let k = 0; k < PALETTE.length; k++) {
      acc += k === 0 ? 3 : 1;
      if (r < acc) return k;
    }
    return 0;
  };
  const colorOffset = weightedIndex(
    (cueIndex ?? wordIndex) * 13 + (wordIdx ?? letterIndexBase) * 7
  );
  // At most TWO colours in one word, alternating letter by letter. A word
  // walking the whole palette looked like a toy, not a lyric.
  const colorA = PALETTE[colorOffset];
  let colorB = PALETTE[(colorOffset + 2) % PALETTE.length];
  // Orange and blue are never mixed inside one word.
  const ORANGE = "#FF8A00";
  const BLUE = "#0A84FF";
  if ((colorA === ORANGE && colorB === BLUE) || (colorA === BLUE && colorB === ORANGE)) {
    colorB = PALETTE[(colorOffset + 1) % PALETTE.length];
  }
  const colorAt = (i) => (i % 2 === 0 ? colorA : colorB);

  // Nothing to vary in a single grapheme, and animating it would be a no-op.
  if (letters.length < 2) {
    if (colorOn) {
      return <span style={{ color: colorAt(0) }}>{text}</span>;
    }
    return text;
  }

  const elapsed = t - (wordStart ?? t);
  // letterIndexBase keeps the seed distinct from the word's own key, so the
  // first letter of word 3 does not reuse word 0's values.
  const base = wordIndex * 1000 + letterIndexBase * 100;
  const beatHz = Number(bpm) > 0 ? Number(bpm) / 60 : 1.5;

  // TypewriterJS-style typing: graphemes appear left to right at a fixed rate
  // and a blinking caret rides the last one. Letters not typed yet keep their
  // space (opacity 0), so the word never reflows while it is typed.
  const typing = letterAnim === "typewriter";
  const typeStep = 0.055;
  const typedCount = typing
    ? Math.min(letters.length, Math.floor(Math.max(0, elapsed) / typeStep) + 1)
    : letters.length;
  const caretOn = (elapsed % 0.5) < 0.32;

  return letters.map((ch, i) => {
    const style = {};
    let shown = ch;
    if (sizeOn) {
      const pct = letterSizePct(letterSizeVar, seed, wordIndex, base + i);
      if (pct) style.fontSize = pct;
    }
    if (animOn) {
      if (letterAnim === "typewriter") {
        style.opacity =
          i >= typedCount ? 0 : clamp01((elapsed - i * typeStep) / 0.06);
      } else if (letterAnim === "decrypt") {
        // Scramble each grapheme through random Devanagari shapes, resolving
        // left to right. The glyphs change on purpose, so the headline breaks
        // for a moment -- that IS the effect.
        const p = clamp01((elapsed - i * 0.035) / 0.25);
        if (p < 1) {
          const k = Math.floor(
            pseudo(i * 13 + Math.floor(elapsed * 18)) * DECRYPT_POOL.length
          );
          shown = DECRYPT_POOL[k % DECRYPT_POOL.length];
          style.opacity = 0.9;
        }
      } else if (letterAnim === "splitflap") {
        // React Bits SplitFlapText: each grapheme clatters through random
        // Devanagari glyphs and settles left to right, with a vertical squash.
        // Same glyph pool as decrypt; the difference is the settle shape.
        const p = clamp01((elapsed - i * 0.035) / 0.3);
        if (p < 1) {
          const k = Math.floor(
            pseudo(i * 17 + Math.floor(elapsed * 22) * 3 + 5) * DECRYPT_POOL.length
          );
          shown = DECRYPT_POOL[k % DECRYPT_POOL.length];
          style.opacity = 0.85;
          style.transform = `scaleY(${(0.55 + 0.45 * p).toFixed(2)})`;
        }
      } else {
        Object.assign(style, letterState(letterAnim, elapsed, i, beatHz, easeFn, springOn));
      }
    }
    if (colorOn) {
      style.color = colorAt(i);
    }
    const caret =
      typing && i === typedCount - 1 ? (
        <span
          style={{
            display: "inline-block",
            width: "0.08em",
            height: "0.86em",
            marginLeft: "0.06em",
            verticalAlign: "-0.06em",
            backgroundColor: "currentColor",
            opacity: caretOn ? 1 : 0.25,
          }}
        />
      ) : null;
    return (
      <React.Fragment key={i}>
        <span
          style={{
            display: "inline-block",
            ...style,
          }}
        >
          {shown}
        </span>
        {caret}
      </React.Fragment>
    );
  });
}

/**
 * Compute the visual state of one cue at time t.
 * Exported so the still/contact-sheet renderer can reuse it without React.
 */
export function cueStyle(style, p, q, j, baseColor = "#ffffff", easeFn = easeOut, springOn = false) {
  // p = 0..1 through the entrance, q = 0..1 through the exit, j = 0..1 jitter.
  // EXIT=0 means a hard cut at the cue end (respect the timed end exactly).
  const inE = springOn && (style === "bounce" || style === "pop" || style === "squash")
    ? springOut(clamp01(p) * 0.6, 0.45, style === "bounce" ? 0.62 : 0.9)
    : easeFn(p);
  const outE = EXIT > 0 ? easeIn(q) : (q > 0 ? 1 : 0);
  const opacity = Math.min(inE, outE);
  const s = { opacity, transform: "", filter: "", clipPath: undefined };

  switch (style) {
    case "rise":
      s.transform = `translateY(${(1 - inE) * 44}px)`;
      break;
    case "pop":
      s.transform = `scale(${0.86 + 0.14 * inE})`;
      break;
    case "slide-left":
      s.transform = `translateX(${(1 - inE) * (90 + j * 50)}px)`;
      break;
    case "slide-right":
      s.transform = `translateX(${(1 - inE) * -(90 + j * 50)}px)`;
      break;
    case "zoom-through": {
      const z = 1.18 - 0.18 * inE;
      s.transform = `scale(${z})`;
      s.opacity = opacity * (0.65 + 0.35 * inE);
      break;
    }
    case "blur-in":
      s.filter = `blur(${(1 - inE) * (10 + j * 8)}px)`;
      s.transform = `scale(${0.97 + 0.03 * inE})`;
      break;
    case "typewriter": {
      // Wipe the text in by clipping from the left, with a slight ease so it
      // does not read as a hard mask.
      const w = 100 * inE;
      s.clipPath = `inset(0 ${(100 - w).toFixed(2)}% 0 0)`;
      break;
    }
    case "glow":
      // The reference-video look: white core with a soft bloom. Text-shadow
      // carries the glow; scale eases from slightly larger (light gathering).
      s.textShadow = `0 0 ${(18 + j * 14).toFixed(1)}px rgba(255,255,255,0.95), 0 0 ${(60 + j * 40).toFixed(1)}px rgba(255,255,255,0.55)`;
      s.transform = `scale(${(1.04 - 0.04 * inE).toFixed(4)})`;
      break;
    case "bounce": {
      // Drop in from above with a springy overshoot, settling to rest.
      const k = 1 - inE;
      const over = Math.sin(inE * Math.PI) * 0.10 * (1 - inE);
      s.transform = `translateY(${(-k * 44).toFixed(2)}px) scale(${(1 + over).toFixed(4)})`;
      break;
    }
    case "swing": {
      // Rotate in like a hanging sign, damping to upright.
      const r = (1 - inE) * -14;
      s.transform = `rotate(${r.toFixed(2)}deg) scale(${(0.9 + 0.1 * inE).toFixed(4)})`;
      break;
    }
    case "flip": {
      // Card flip around the horizontal axis.
      s.transform = `perspective(700px) rotateX(${((1 - inE) * 82).toFixed(1)}deg)`;
      s.opacity = opacity * (0.35 + 0.65 * inE);
      break;
    }
    case "drop":
      s.transform = `translateY(${(-(1 - inE) * 80).toFixed(2)}px)`;
      s.filter = `blur(${((1 - inE) * 7).toFixed(2)}px)`;
      break;
    case "squash": {
      // Jelly: wide-and-short snapping back to normal proportions.
      const k = 1 - inE;
      s.transform = `scale(${(1 + k * 0.28).toFixed(4)}, ${(1 - k * 0.38).toFixed(4)})`;
      break;
    }
    case "spin":
      s.transform = `rotate(${((1 - inE) * -24).toFixed(2)}deg) scale(${(0.68 + 0.32 * inE).toFixed(4)})`;
      break;
    case "wave": {
      const k = 1 - inE;
      s.transform = `translateY(${(k * 30).toFixed(2)}px) rotate(${(k * 4).toFixed(2)}deg)`;
      break;
    }
    case "float":
      s.transform = `translateY(${((1 - inE) * 38).toFixed(2)}px)`;
      s.filter = `blur(${((1 - inE) * 5).toFixed(2)}px)`;
      break;
    case "mask":
      // The masked line reveal: the clip opens from the bottom while the line
      // rises into it, so text appears to slide up out of the frame edge.
      s.clipPath = `inset(${((1 - inE) * 100).toFixed(1)}% 0 0 0)`;
      s.transform = `translateY(${((1 - inE) * 34).toFixed(1)}px)`;
      break;
    case "outline": {
      // React Bits StrokeText idea, outline -> fill. The stroke is solid from
      // the start; the fill colour fades in from transparent to the line's own
      // colour. Both are paint-only, so the shirorekha stays intact.
      const [r, g, b] = hexToRgb(baseColor);
      s.color = `rgba(${r}, ${g}, ${b}, ${clamp01(inE).toFixed(3)})`;
      s.WebkitTextStroke = `${(2.2 - 0.6 * inE).toFixed(2)}px rgba(${r}, ${g}, ${b}, 0.9)`;
      break;
    }
    case "fade":
    default:
      break;
  }
  return s;
}

export const LyricOverlay = ({ cues, title, band, seed, style, fontSize, color, shadow, position, background, mode, sizeMode, sizeVar, wordAnim, letterAnim, letterVar, titleCard, titleCardOutro, mixBlock, mixPlanSpec, widthModel, bpm, beatOffset, bg, bgBlock, bgIntensity, bgColor, ease, spring, upcomingDim, uiMotion }) => {
  const frame = useCurrentFrame();
  const { fps, width: W_FRAME, height: H_FRAME } = useVideoConfig();
  const t = frame / fps;
  const master = seed || "song";
  const easeFn = easingFor(ease);
  const springOn = !!spring;
  // The UI-motion redesign behaviours (extended auto pools, one entrance per
  // container, hand-drawn underline, animated title card, outline in the auto
  // style pool) are opt-in via --ui-motion or --look editorial. Without it the
  // previous pipeline renders as before.
  const uiMotionOn = !!uiMotion;
  // Clamped here too (render.mjs already clamps it) so a direct props/still
  // render cannot push upcoming words above half opacity and compete with the
  // current word.
  const upcomingDimSafe = Math.min(Math.max(Number(upcomingDim) || 0, 0), 0.5);
  const anim = WORD_ANIMS.includes(wordAnim) ? wordAnim : "off";
  const lAnim = LETTER_ANIMS.includes(letterAnim) ? letterAnim : "off";

  // Active cue = the last one that has started.
  let idx = -1;
  for (let i = 0; i < cues.length; i++) {
    if (cues[i].time <= t) idx = i;
    else break;
  }

  // The line just before, drifting away — reads as motion rather than a hard
  // cut. Its own presentation is resolved separately below, which is what turns
  // a change of placement into a cross-fade between two layouts instead of the
  // text jumping.
  const prev = idx > 0 ? cues[idx - 1] : null;
  const prevAge = prev ? t - prev.time : 0;
  const prevSpan = prev ? prev.end - prev.time : 0;
  const prevLife = prevSpan > 0 ? clamp01(prevAge / prevSpan) : 1;

  const roam = mode === "roam";
  const horizontal = mode === "horizontal";
  const vertical = mode === "vertical";

// ---------------------------------------------------------------------------
// PLACEMENT
// ---------------------------------------------------------------------------
//
// --mode is how a line is PLACED on the frame. It is independent of
// --word-anim / --letter-anim, which control how a line is ANIMATED once placed.
//
//   center     (default) lines stack in the middle, the outgoing one drifts up
//   roam       each line gets its own seeded spot (the reference-video look)
//   horizontal one left-aligned band, lines stack downward
//   vertical   one centred narrow column, lines stack downward
//   mix        all of the above, planned across the song (see src/mix.js)
//
// Horizontal exists because roam fights word-by-word animation: in roam each
// line lands somewhere new, so a karaoke sweep makes the audience re-find the
// text every line. Pinned to one band it reads as one continuous left-to-right
// progression. Vertical is the same argument for short lyrics, where a 64vw
// band wastes the frame and a narrow column reads better.
//
// ONE RETURN PATH
// ---------------
// This used to be three, and the third one to be added was vertical -- at
// which point every future path was a chance to leave something out of one of
// them. That already happened once: `<Audio>` was only in the centre path, so
// every `--mode roam` render came out silent while still exiting 0. Silent and
// the right length is easy to ship, because nothing in the output says "no
// audio". So there is ONE return path now and placement is a per-cue property.
// If you add a placement, add it to geometry() -- there is nowhere else it can
// go wrong.
const MODE_DEFAULT_UNIT = "word";

/**
 * Where a block of text sits, for one placement.
 *
 * Numbers, not "64vw": the auto-fit below does arithmetic on the width to
 * count how many lines a cue wraps to, and "64vw" * 19.2 is NaN -- every
 * comparison against NaN is false, so the fit silently did nothing and the
 * clipped line stayed clipped. The unit is added at the point of use.
 *
 * The vertical values put banded text in the LOWER half. This is lyrics over a
 * camera feed, so the text has to clear a performer's head and shoulders,
 * which occupy the middle of frame. `center` = 56% is not the middle of the
 * frame and is not meant to be: the band TOP is at 56%, so one line sits around
 * 56-70% and a wrapped one 56-80%, both in the lower third where subtitle
 * convention puts them.
 */
function geometry(place, position, W, H) {
  // Stage-safe: keep lyrics out of the bottom ~30% of frame (the screen sits
  // high on the stage, so the lower part is physically hidden).
  const top = { top: 16, center: 36, bottom: 36 }[position || "center"];
  switch (place) {
    case "horizontal":
      return { kind: "band", left: 11, width: 64, top, align: "left", prevScale: 0.7 };
    case "vertical":
      // Narrow enough that a long line stacks into a readable column instead
      // of a single 84vw row, wide enough that the longest Allare cue (50
      // characters) does not become eight lines tall.
      return { kind: "band", left: 25, width: 50, top, align: "center", prevScale: 0.72 };
    case "center":
      // Centred block. Kept above the lower 30% so stage backdrops (screen
      // mounted high) don't cut lyrics off.
      return { kind: "centre", left: 8, width: 84, top: 36, align: "center", prevScale: 0.62 };
    case "roam":
    default:
      return { kind: "roam", align: "center", prevScale: 0.8 };
  }
}

/** The per-cue presentation, honouring --mode mix. */
const mixPlan =
  mode === "mix"
    ? buildMixPlan({ seed: master, cueCount: cues.length, block: Number(mixBlock) || 8, spec: mixPlanSpec || "" })
    : null;

// A non-mix mode is a one-entry plan repeated, so there is exactly one code path
// that knows what a cue should look like -- not two that have to agree.
const presentationAt = (cueIndex) => {
  if (mixPlan && mixPlan[cueIndex]) return mixPlan[cueIndex];
  if (mixPlan && mixPlan.length) return mixPlan[0];
  const place = roam ? "roam" : horizontal ? "horizontal" : vertical ? "vertical" : "center";
  return { id: place, place, unit: MODE_DEFAULT_UNIT, block: 0 };
};

// Animated background layer (src/background.js). Off by default: "none" keeps
// the pure black plate the rest of the pipeline was measured against. "auto"
// deals a seeded shuffled deck of all six styles across blocks of bgBlock cues.
//
// The layer is rendered in BOTH return paths -- the early one before the first
// lyric (where the title card lives) and the main one. An early return that
// forgets a side element is gotcha #15 in AGENTS.md, and the intro is exactly
// where a background is most visible.
const bgPlan = buildBackgroundPlan({
  seed: master,
  cueCount: cues.length,
  block: Number(bgBlock) || 8,
  mode: bg || "none",
});
const bgEntry =
  (idx >= 0 ? bgPlan[idx] : bgPlan[0]) ||
  { style: BG_STYLES.includes(String(bg)) ? String(bg) : "none", block: 0 };
const bgLayer =
  bgEntry.style !== "none" ? (
    <Background
      style={bgEntry.style}
      t={t}
      seed={master}
      blockIndex={bgEntry.block}
      intensity={bgIntensity}
      color={bgColor}
      bpm={bpm}
      beatOffset={beatOffset}
      energy={HAS_ENERGY ? energyAt(t) : 0.5}
      width={W_FRAME}
      height={H_FRAME}
    />
  ) : null;

const frameStyle = {
  // "transparent" = alpha overlay (mov / ProRes 4444). A colour like
  // "#000000" = keyable plate for containers without alpha (mp4): the
  // consumer sets the layer blend to Add/Screen so black disappears.
  backgroundColor: background || "transparent",
  padding: "0 8vw",
};

// The opening and closing cards sit under the lyrics, so z-order is a non-issue
// and there is only one place they have to be remembered.
const opener = titleCard || titleCardOutro ? (
  <TitleCard
    t={t}
    firstLyric={cues.length ? cues[0].time : NaN}
    lastLyricEnd={cues.length ? cues[cues.length - 1].end : NaN}
    title={title}
    band={band}
    color={color}
    anyway={!!titleCard && titleCard !== "no"}
    outro={!!titleCardOutro}
    motion={uiMotionOn}
  />
) : null;

// The song, so the finished file syncs against its own audio with no external
// reference. This is inside the ONE return path, which is the only reason it
// cannot go missing from a mode again.
const song = AUDIO_FILE ? <Audio src={staticFile(AUDIO_FILE)} /> : null;

if (idx < 0) {
  return (
    <AbsoluteFill style={{ ...frameStyle, alignItems: "center", justifyContent: "center" }}>
      {bgLayer}
      {song}
      {opener}
    </AbsoluteFill>
  );
}

const cue = cues[idx];
const since = t - cue.time;
const until = cue.end - t;

// STACK placement: a stanza's lines stay on screen and pile up from the top
// of the frame downward, newest at the bottom. A stanza breaks when the gap
// between two cues is longer than STACK_GAP, or when the last line ends.
const STACK_GAP = 1.2;
const STACK_MAX = 4;
const stackLines = (() => {
  if (mode !== "stack" || idx < 0) return [];
  if (t > cues[idx].end) return [];
  const lines = [cues[idx]];
  let j = idx - 1;
  while (
    j >= 0 &&
    lines.length < STACK_MAX &&
    cues[j + 1].time - cues[j].end <= STACK_GAP
  ) {
    lines.unshift(cues[j]);
    j--;
  }
  return lines;
})();

// -- AUTO-FIT ---------------------------------------------------------------
//
// A long line wraps, and a wrapped block grows DOWNWARD from a fixed top, so a
// three-line line runs off the bottom of the frame. Measured on Allare: the
// longest cue is 50 characters, and at 128px in a 64vw band it wraps to three
// lines, the last of which is clipped -- text half off the screen, with no
// error anywhere.
//
// The renderer cannot measure text while it renders, so the width is predicted
// from a per-font table of coefficients, which scripts/calibrate_width.mjs fits
// by rendering sample lines in the browser and measuring the ink they leave.
// The classification is in src/width-model.mjs, shared with the calibration so
// the two cannot drift.
//
// The three earlier attempts at this, and what each got wrong:
//
//   0.55em per code point     a Preeti font is ~0.48em per code point, so every
//                             legacy line was predicted to wrap when it does
//                             not and got shrunk ~28% for nothing
//   0.7153em, the mean of     counting matras as full-width. Shaping reorders
//     the whole Devanagari    a pre-base matra into space its consonant owns,
//     block                   so the real cost is 0.334em per code point. This
//                             one predicted THREE lines for a line the browser
//                             draws on ONE and shrank it to 75%
//   0.7480em, the mean of     narrow spaces averaged in with wide consonants
//     consonants only
//
// Falls back to the per-class defaults when no table is supplied, so a still
// rendered from an old props file still lays out rather than becoming NaN.
const widthTable =
  widthModel && typeof widthModel === "object" ? widthModel : null;

// SAFETY MARGIN. The model is fitted from measurements, so it is a little wrong
// in both directions, and the two directions are not equally bad. Under-
// predicting width means the chosen size needs one line more than the budget
// allows, and the last line runs off the bottom of the frame -- text half off
// the screen, which is the failure this whole thing exists to prevent.
// Over-predicting only costs a little size. So the width is inflated before the
// decision, and the error is spent on size rather than on clipping.
//
// 8% is measured, not guessed: the leave-one-out error on the lines that
// actually wrap is 1-6% on Allare (see scripts/calibrate_width.mjs), so 8% sits
// just outside it.
const WRAP_MARGIN = 1.08;

const fit = (text, size, bandWidth) => {
  const bandPx = bandWidth * (W_FRAME / 100);
  const w = widthEm(text, widthTable) * WRAP_MARGIN;
  const linesFor = (px) => Math.max(1, Math.ceil((w * px) / bandPx));
  // The budget covers the current line AND the outgoing one above it, since
  // both occupy the band at once.
  const budget = H_FRAME * 0.34;
  const needAt = (px) => linesFor(px) * px * 1.32;
  if (needAt(size) <= budget) return size;
  // Bisect rather than dividing once: the line count is a step function of the
  // size, so the obvious size * (budget / need) can land on a size that still
  // needs one line too many. It did, and the text stayed clipped.
  let lo = 8;
  let hi = size;
  for (let i = 0; i < 18 && hi - lo > 0.5; i++) {
    const mid = (lo + hi) / 2;
    if (needAt(mid) <= budget) lo = mid;
    else hi = mid;
  }
  return lo;
};

/**
 * Render one cue, positioned and sized for its presentation.
 *
 * `age` is how far through its own life the cue is, 0..1, used for the exit
 * fade. `isPrev` shrinks and fades the outgoing line, which is what makes a
 * change of placement read as the old layout dissolving rather than as a jump
 * cut: the outgoing line is drawn in ITS OWN presentation, resolved
 * independently, so a block boundary is a cross-fade between two layouts
 * instead of the text teleporting.
 */
function renderCue(cueObj, isPrev, life, opts = {}) {
  const pres = presentationAt(cueObj.index);
  const g = opts.g || geometry(pres.place, position, W_FRAME, H_FRAME);

  // `--color random|palette|hue` picks deterministic bright colors.
  // Per-word / per-letter coloring (not whole sentence) when a color mode is on.
  const COLOR_MODES = new Set(["random", "palette", "hue", "on", "true"]);
  const isColorMode = COLOR_MODES.has(String(color));
  const colorMode = isColorMode ? String(color) : null;
  const resolvedColor = isColorMode ? "#ffffff" : color;

  const unitIsWord = pres.unit === "word";
  // Per-letter and per-word features need the word spans to exist, because the
  // letters nest inside them. Phrase presentations deliberately do not use them:
  // "the whole line arrives at once" is the point of the phrase unit, and
  // popping the letters one at a time would be the word unit wearing a
  // different hat.
  // Always use per-word spans when color mode is on so we can color per word/letter
  // (never whole sentence) and keep word movement.
  const spans = !!colorMode || upcomingDimSafe > 0 || (unitIsWord && (anim !== "off" || lAnim !== "off" || Number(letterVar) > 0));

  let size = fontSize;
  if (spans) {
    // animatedWords() renders the spans at the parent's size and carries the
    // variation internally, so the outer size is the base.
  } else if (sizeMode === "phrase") {
    size = fontSize * sizeFor(master, cueObj.index, Number(sizeVar) || 0);
  } else if (sizeMode === "word" && !spans) {
    size = fontSize;
  }

  // Roam placement: the seeded anchor, clamped vertically so a wrapped,
  // size-varied block stays inside the stage-safe band (and shrunk if it would
  // not fit even there). Computed BEFORE the outgoing 0.8 scale and before
  // `shown`, because the shrink has to apply to the font size and the anchor
  // must stay the same when a cue becomes the previous line. See src/roam.js.
  let roamAnchor = null;
  if (g.kind === "roam") {
    const p = positionFor(master, cueObj.index);
    roamAnchor = clampRoamAnchor({
      x: p.x,
      y: p.y,
      text: cueObj.text,
      fontSize: size,
      sizeVar: Number(sizeVar) || 0,
      widthTable,
      width: W_FRAME,
      height: H_FRAME,
      seed: master,
      index: cueObj.index,
    });
  }
  if (isPrev) size *= g.prevScale;

  const content = spans
    ? animatedWords(cueObj.text, {
        seed: master, index: cueObj.index, anim, sizeMode, sizeVar, t,
        cueTime: cueObj.time, cueEnd: cueObj.end, letterAnim: lAnim, letterSizeVar: letterVar, colorMode, bpm, beatOffset, easeFn, springOn,
        upcomingDim: upcomingDimSafe, uiMotion: uiMotionOn,
      })
    : sizeMode === "word"
      ? wordSpans(cueObj.text, master, cueObj.index, Number(sizeVar) || 0, colorMode)
      : cueObj.text;

  // Banded and centred placements have a bounded width, so they wrap and need
  // the fit. Roam is not fitted to the band -- its 56vw max width already
  // bounds wrapping -- but it is shrunk only if the predicted wrapped block
  // cannot fit the stage-safe band vertically (roamAnchor.scale, normally 1).
  const shown =
    g.kind === "roam" ? size * (roamAnchor ? roamAnchor.scale : 1) : fit(cueObj.text, size, g.width);

  const base = {
    fontFamily: FONT_FAMILY,
    fontWeight: 700,
    ...(LEGACY_FONT_FAMILY ? { fontWeight: 400 } : {}),
    color: resolvedColor,
    textShadow: shadow,
    fontSize: shown,
    lineHeight: 1.32,
    textAlign: g.align,
    whiteSpace: "pre-wrap",
    margin: 0,
    ...(g.kind === "roam" ? { maxWidth: "56vw" } : {}),
  };

  // The entrance/exit transform goes on an INNER element. Putting it on the
  // positioned box let glow's scale() overwrite the box's own translate(-50%,
  // -50%) and the block hung off the right edge of the frame; the same
  // overwrite took the band's top offset with it.
  // No continuous drift and no beat pulse: after the entrance the line holds
  // perfectly still. (The old 10px sway + 2% per-beat scale was the wobble.)
  // In stack mode an already-sung line must stay on screen until the stanza
  // ends, so its exit is held instead of cut at its own end.
  const csSince = opts.hold ? t - cueObj.time : since;
  const csUntil = opts.hold ? 1e9 : until;
  // One entrance per container (emilkowalski/skills choreograph rule 1): when
  // the WORDS animate themselves (word unit, or colour mode with word animation
  // on), the line container only cross-fades -- it must not also play a
  // line-level transform, or the line moves while its words move, and the
  // audience waits through two entrances. Phrase units and pinned --style keep
  // the full line animation. Outgoing lines keep their own picked style so the
  // previous layout still resolves the way it entered.
  const wordsLead = uiMotionOn && spans && anim !== "off" && !isPrev && !style;
  const lineStyle = wordsLead ? "fade" : pickedFor(cueObj.index);
  const cs = cueStyle(lineStyle, csSince / ENTER, csUntil / EXIT, jitterFor(master, cueObj.index), resolvedColor, easeFn, springOn);
  // Occasional TRUE vertical accent: a short line reads sideways for a beat of
  // visual variety. Only centred, short lines qualify: the rotated block grows
  // to the line's width vertically, so a long line or a low band would overflow
  // the frame. Centred at ~36% with <=10 graphemes always fits.
  const verticalText =
    !opts.g &&
    pseudo(cueObj.index * 19 + 11) < 0.28 &&
    cueObj.text.length <= 10 &&
    pres.place === "center";
  const inner = {
    ...cs,
    transform: [cs.transform, verticalText ? "rotate(-90deg)" : null]
      .filter(Boolean)
      .join(" "),
    display: "inline-block",
  };

  const box =
    g.kind === "roam"
      ? {
          position: "absolute",
          left: roamAnchor.x + "%",
          top: roamAnchor.y + "%",
          transform: "translate(-50%, -50%)",
        }
      : {
          position: "absolute",
          left: g.left + "vw",
          width: g.width + "vw",
          top: g.top + "%",
          // Only the centred placement translates; the bands hang from a fixed
          // top so a wrapped block grows downward predictably.
          ...(g.kind === "centre" ? { transform: "translateY(-50%)" } : {}),
        };

  // The outgoing line's own exit, which differs by placement: banded layouts
  // hold, roam dissolves in place (that is the reference video's measured
  // behaviour) and centre drifts up by a fixed amount.
  //
  // The centre box carries `transform: translateY(-50%)` for centring, so the
  // exit must COMPOSE with it. The old code wrote a bare translateY(-life*30px),
  // which replaced the centring and made an outgoing centre line jump down by
  // half its height the moment it became the previous line.
  const exit = isPrev && g.kind === "centre"
    ? { transform: `translateY(calc(-50% - ${(life * 30).toFixed(2)}px))` }
    : {};

  return (
    <div style={{ ...base, ...box, ...exit, opacity: isPrev ? (1 - life) * 0.55 : undefined }}>
      <div style={inner}>{content}</div>
    </div>
  );
}

/** The entrance style for a cue, resolved the same way for it and its predecessor. */
function pickedFor(cueIndex) {
  // `outline` (UI_STYLES) joins the automatic style pool only with
  // --ui-motion / --look editorial; it can always be pinned with --style.
  return styleFor(master, cueIndex, style, uiMotionOn ? ALL_STYLES : STYLES);
}

return (
  <AbsoluteFill style={frameStyle}>
    {bgLayer}
    {song}

    {/* The outgoing line is drawn first, so the current line paints over it in
        the one frame where both are visible. Each is placed by its OWN
        presentation, which is what makes a block boundary a cross-fade between
        layouts instead of a jump. */}
    {mode === "stack"
      ? stackLines.map((c, k) =>
          renderCue(c, false, 0, {
            hold: true,
            g: {
              kind: "band",
              left: 10,
              width: 80,
              top: 10 + k * ((fontSize * 1.6) / H_FRAME) * 100,
              align: "center",
              prevScale: 1,
            },
          })
        )
      : [
          prev && prevLife < 1 ? renderCue(prev, true, prevLife) : null,
          renderCue(cue, false, 0),
        ]}

    {opener}
  </AbsoluteFill>
);
};
