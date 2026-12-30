// roam.js -- keeps a roam-placed lyric block inside the stage-safe band.
//
// WHY THIS EXISTS
// ----------------
// positionFor() (src/animations.js) picks a seeded anchor in x 28-72%,
// y 16-40%. That band was chosen for a 1-2 line block at base size, and it
// guarantees the horizontal fit (the block is centred on the anchor with
// maxWidth 56vw).
//
// It does NOT bound the block's HEIGHT. With --size-var (default 0.15, house
// style uses 0.4) a word may render at 1 + 1.25*sizeVar times the base size,
// so a long line wraps to two or three lines and the block grows around the
// anchor. On a 28-character Devanagari line at size 104 and --size-var 0.4 the
// block is ~470 px tall; anchored at y = 16.3% of 1080 (= 176 px) its top edge
// lands above 0 and the first line is cut off by the top of the frame -- and
// it only shows up on some seeds, which is exactly how a latent layout bug
// ships.
//
// WHAT THIS DOES
// ---------------
// Predicts the block (wrapped lines, per-line height, total height) from the
// same numbers the renderer uses: the seeded per-word scale from sizeFor(),
// the width model, the 56vw band and line-height 1.32. Then:
//
//   - clamps the anchor Y so the whole predicted block is inside
//     [ROAM_TOP_SAFE, ROAM_BOTTOM_SAFE] of the frame height;
//   - if the block is taller than that band even at the anchor, shrinks the
//     font (returns scale < 1) until it fits.
//
// X is already bounded by the 56vw max width, so it is untouched.
//
// The width estimate is deliberately conservative: the per-font width model is
// fitted on real lines and can under-predict a different face, so each word
// takes the larger of the model's width and ROAM_GRAPHEME_EM per grapheme.
//
// AVAILABLE WIDTH DEPENDS ON X
// ------------------------------
// The roam box is `position:absolute; left:x%; transform: translate(-50%,-50%)`
// with `maxWidth: 56vw` and `right: auto`. CSS lays out an absolutely
// positioned box with `left` set from that left edge up to the right edge of
// the containing block, so the width actually available is
// min(56vw, (100 - x)vw) -- at x = 66% that is 34vw (654 px), not 56vw. That
// is why the same line wraps differently on different seeds, and the height
// prediction has to use the real band or it under-counts lines.

import { widthEm } from "./width-model.mjs";
import { sizeFor } from "./animations.js";
import { splitGraphemes } from "./letters.js";

/** Keep the block below this fraction of frame height (top edge). */
export const ROAM_TOP_SAFE = 0.04;

/** Stage-safe bottom: the lower ~30% may be physically hidden. */
export const ROAM_BOTTOM_SAFE = 0.7;

/** Matches maxWidth: "56vw" on the roam lyric box in LyricOverlay.jsx. */
export const ROAM_MAX_WIDTH = 0.56;

/** Matches lineHeight: 1.32 on the lyric box in LyricOverlay.jsx. */
export const ROAM_LINE_HEIGHT = 1.32;

/** Same safety margin the auto-fit uses before predicting wrapping. */
export const ROAM_WRAP_MARGIN = 1.08;

/**
 * Conservative per-grapheme advance in em, used as a floor on the width model.
 * A Devanagari grapheme in a heavy display face measured up to ~1.0em wide in
 * a real render; 0.9em keeps the prediction on the safe side without inflating
 * normal lines past one line.
 */
export const ROAM_GRAPHEME_EM = 0.9;

/** How much bigger than the base size a word can get from --size-var. */
export const maxWordScale = (sizeVar) => {
  const a = Math.min(Math.max(Number(sizeVar) || 0, 0), 0.45);
  // sizeFor() big bucket: 1 + a * (0.85 + inside * 0.4), max at inside = 1.
  return 1 + a * 1.25;
};

const wordEm = (word, table) => {
  const model = widthEm(word, table || null);
  const graphemes = splitGraphemes(word).length;
  return Math.max(model, graphemes * ROAM_GRAPHEME_EM);
};

/**
 * Predicted box of a roam cue, at the actual per-word seeded sizes.
 *
 * @param {object} o
 * @param {string} o.text
 * @param {number} o.fontSize       base size in px
 * @param {number} [o.sizeVar]     0..0.45
 * @param {object|null} [o.widthTable] measured width coefficients
 * @param {number} [o.width]       frame width in px (default 1920)
 * @param {number} [o.height]      frame height in px (default 1080)
 * @param {string} [o.seed]        song seed (for the per-word sizeFor)
 * @param {number} [o.index]       cue index (for the per-word sizeFor)
 * @param {number} [o.x]           anchor x in % (default 50) -- bounds the
 *                                   available width: min(56vw, (100-x)vw)
 * @returns {{lines:number, blockH:number, minY:number, maxY:number}}
 *          minY/maxY are the allowed anchor Y in px.
 */
export function roamBlockBox({
  text,
  fontSize,
  sizeVar = 0.15,
  widthTable = null,
  width = 1920,
  height = 1080,
  seed,
  index = 0,
  x = 50,
}) {
  const size = Number(fontSize) || 0;
  const xFrac = Math.min(Math.max(Number(x) || 0, 0), 100) / 100;
  // left is set and right is auto: the shrink-to-fit width runs from x to the
  // right edge of the frame, capped by maxWidth 56vw.
  const bandPx = Math.min(ROAM_MAX_WIDTH * Number(width), Math.max(0.1 * Number(width), (1 - xFrac) * Number(width)));
  const amount = Math.min(Math.max(Number(sizeVar) || 0, 0), 0.45);
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const scaleOf = (i) =>
    seed !== undefined && seed !== null
      ? sizeFor(seed, index, amount, "w" + i)
      : maxWordScale(amount);
  const spaceEm =
    seed !== undefined && seed !== null
      ? widthEm(" ", widthTable || null)
      : ROAM_GRAPHEME_EM * 0.5;

  let lines = 1;
  let curW = 0;
  let curMaxScale = 0;
  let blockH = 0;

  const settle = () => {
    blockH += curMaxScale * size * ROAM_LINE_HEIGHT;
  };

  for (let i = 0; i < words.length; i++) {
    const sc = scaleOf(i);
    const wpx = wordEm(words[i], widthTable) * ROAM_WRAP_MARGIN * size * sc;
    const sp = spaceEm * ROAM_WRAP_MARGIN * size * sc;
    if (curW > 0 && curW + sp + wpx > bandPx) {
      settle();
      lines++;
      curW = wpx;
      curMaxScale = sc;
    } else {
      curW = curW > 0 ? curW + sp + wpx : wpx;
      curMaxScale = Math.max(curMaxScale, sc);
    }
    // A single word wider than the whole band (very rare) still needs the
    // extra line(s) in the height budget.
    if (wpx > bandPx) {
      const extra = Math.ceil(wpx / bandPx) - 1;
      if (extra > 0) {
        lines += extra;
      }
    }
  }
  if (curMaxScale > 0) settle();

  const top = ROAM_TOP_SAFE * Number(height);
  const bottom = ROAM_BOTTOM_SAFE * Number(height);
  if (blockH >= bottom - top) {
    const mid = (top + bottom) / 2;
    return { lines, blockH, minY: mid, maxY: mid };
  }
  return { lines, blockH, minY: top + blockH / 2, maxY: bottom - blockH / 2 };
}

/**
 * Place a seeded roam anchor inside the stage-safe band.
 *
 * @returns {{x:number, y:number, scale:number, lines:number, blockH:number}}
 *   x and y are percentages; scale <= 1 shrinks the font if the predicted
 *   block would not fit the band at the requested size.
 */
export function clampRoamAnchor({
  x,
  y,
  text,
  fontSize,
  sizeVar = 0.15,
  widthTable = null,
  width = 1920,
  height = 1080,
  seed,
  index = 0,
}) {
  const safeH = (ROAM_BOTTOM_SAFE - ROAM_TOP_SAFE) * Number(height);
  let scale = 1;
  let box = roamBlockBox({ text, fontSize, sizeVar, widthTable, width, height, seed, index, x });

  if (box.blockH > safeH) {
    // Shrink the font until the predicted block fits the band. Bisection
    // because the line count is a step function of the size (same reason as
    // fit() in LyricOverlay.jsx).
    let lo = 0.2;
    let hi = 1;
    for (let i = 0; i < 18 && hi - lo > 0.005; i++) {
      const mid = (lo + hi) / 2;
      const b = roamBlockBox({
        text,
        fontSize: Number(fontSize) * mid,
        sizeVar,
        widthTable,
        width,
        height,
        seed,
        index,
        x,
      });
      if (b.blockH <= safeH) lo = mid;
      else hi = mid;
    }
    scale = lo;
    box = roamBlockBox({
      text,
      fontSize: Number(fontSize) * scale,
      sizeVar,
      widthTable,
      width,
      height,
      seed,
      index,
      x,
    });
  }

  const yPx = (Number(y) / 100) * Number(height);
  const safeY = Math.min(Math.max(yPx, box.minY), box.maxY);
  return {
    x: Number(x),
    y: (safeY / Number(height)) * 100,
    scale,
    lines: box.lines,
    blockH: box.blockH,
  };
}

export default clampRoamAnchor;
