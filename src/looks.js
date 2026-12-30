// looks.js -- named presets so a complete look is one flag, not a 400-character
// command that drifts when someone retypes it.
//
// WHY THIS EXISTS
// ----------------
// The house style (README / docs/DESIGN-GUIDE.md section 10) is a long list of
// flags, and the redesign was derived from the anti-slop / motion-polish rules
// in these open-source design skills:
//
//   emilkowalski/skills    ease-out for entrances, never scale(0), 30-80ms
//                            stagger, one entrance per container, springs at
//                            damping 1.0 unless the motion is playful
//   pbakaus/impeccable      one authored focal sequence, motion must explain
//                            state/relationship, transform/opacity first,
//                            bounded blur/shadow, exit faster than entrance
//   design-anti-slop       flat strong type over gradient text, no random
//                            decorative blobs, one load-bearing accent
//   no-slop-design/impeccable/hallmark  typographic hierarchy, restraint
//
// A look is simply a bag of defaults for CLI options. An explicit flag on the
// command line ALWAYS wins over the look (render.mjs pick()), so you can take
// the editorial look and override its size, background or easing per song.
//
// Defaults are unchanged: with no --look, every option keeps its old default.
// "out" easing is still the original cubic ease-out.

export const LOOKS = {
  // The original house style from DESIGN-GUIDE section 10, in one word.
  house: {
    mode: "mix",
    mixBlock: 4,
    size: 104,
    sizeMode: "word",
    sizeVar: 0.4,
    wordAnim: "auto",
    letterAnim: "auto",
    letterVar: 0.03,
    color: "palette",
    shadow: "0 3px 16px rgba(0,0,0,0.75), 0 0 40px rgba(0,0,0,0.45)",
    bg: "none",
    bgBlock: 8,
    bgIntensity: 0.15,
    bgColor: "auto",
    ease: "out",
    titleCard: false,
    titleCardOutro: false,
    spring: false,
    upcomingDim: 0,
    uiMotion: false,
  },

  // The redesign. Every value is a decision, not a default:
  //   size 124        the reference video's line height is ~1.20-1.29x ours;
  //                    124 sits in the measured 125-134 sweet spot.
  //   sizeVar 0.32    size contrast reads as hierarchy without oversized words
  //                    forcing extra wraps.
  //   strong-out       cubic-bezier(0.23, 1, 0.32, 1), the recommended strong
  //                    ease-out for entrances instead of the generic cubic.
  //   spring true      bounce/pop/jelly/squash settle on a critically damped
  //                    spring by default, with a little bounce only on the
  //                    bouncy ones (damping ~0.5-0.7).
  //   bg auto           all six seeded backgrounds shuffled across 8-cue blocks;
  //                    structural (grid/waves/beams) and ambient (dots/stars/
  //                    aurora) alternate, all masked to pure black at corners.
  //   title cards       both, with grapheme stagger + light sweep.
  editorial: {
    mode: "mix",
    mixBlock: 4,
    size: 124,
    sizeMode: "word",
    sizeVar: 0.32,
    wordAnim: "auto",
    letterAnim: "auto",
    letterVar: 0.03,
    color: "palette",
    shadow: "0 4px 22px rgba(0,0,0,0.78), 0 0 54px rgba(0,0,0,0.42)",
    bg: "auto",
    bgBlock: 8,
    bgIntensity: 0.14,
    bgColor: "auto",
    ease: "strong-out",
    titleCard: true,
    titleCardOutro: true,
    spring: true,
    upcomingDim: 0.14,
    uiMotion: true,
  },
};

// Friendly aliases that read naturally on a command line.
const ALIASES = {
  redesign: "editorial",
  stage: "house",
};

export const LOOK_NAMES = Object.keys(LOOKS);

/** Resolve a look name (or alias), or null if unknown. */
export function resolveLook(name) {
  const raw = String(name ?? "").trim().toLowerCase();
  if (!raw) return null;
  const key = ALIASES[raw] || raw;
  return LOOKS[key] || null;
}

/** Canonical name for display, or null. */
export function lookName(name) {
  const raw = String(name ?? "").trim().toLowerCase();
  if (!raw) return null;
  return ALIASES[raw] || (LOOKS[raw] ? raw : null);
}

export default resolveLook;
