# DESIGN-GUIDE.md

Everything learned about making these lyric videos look good, in one place, so
no future agent or collaborator has to be taught it again. Read this before
restyling anything. Numbers here were measured from real output, not guessed.

Companion docs: [AGENTS.md](../AGENTS.md) (how the pipeline works),
[REFERENCE.md](REFERENCE.md), [PLAYBOOK.md](PLAYBOOK.md), [FONTS.md](FONTS.md).

---

## 1. What we are making

A **stage backdrop lyric overlay** for Nepali songs:

- 1920x1080 @ 30 fps, H.264 mp4, **pure black plate**. Audio is included by
  default; stage overlays pass `--no-audio` (and then must pass `--length`).
- Layered over a camera feed in Videosync2 with **Add/Screen** blend -- black
  disappears, everything bright adds.
- Lyrics are timed from an LRC pair: `*.remotion_start.lrc` and
  `*.remotion_end.lrc`. The LRC is the single source of truth.
- The screen is mounted **high on the stage**: the lower part of the frame may
  be physically hidden behind the stage, risers or performers.

---

## 2. The non-negotiables (from the artist)

These were stated directly and repeatedly. Do not "improve" them away.

1. **End timing is exact.** A word must disappear at its timed end -- hard cut,
   no early fade. `EXIT = 0` in `src/LyricOverlay.jsx`. (`stack` mode is the one
   exception: it holds a line until its stanza ends -- section 7.)
2. **Stay in the upper part of the frame.** Bottom ~25-30% is unsafe on stage.
3. **Working fonts only.** Tier A Unicode fonts from `nepali-legacy-fonts`
   unless the song has no risky glyphs. Never a legacy font without checking.
4. **No continuous motion on every word.** A repeated sway/wobble on everything
   is maddening. Motion must be per word, randomized, and sparse; holds are
   mostly still.
5. **Sparse colour.** White is the default. Accents are occasional, never a
   rainbow. **At most 2 colours in one word.** Whole-word accents: red/blue
   only (the other palette colours appear only on letters).
6. **No solid boxes behind text.** On an Add/Screen plate a solid box glows as a
   rectangle -- and transparent washes were dropped too. Text, underlines and
   glow only.
7. **BPM matters.** Pass `--bpm` so oscillations land on the beat grid.

---

## 3. Devanagari typography rules

- **Split graphemes, never code points.** Use `Intl.Segmenter("ne"|"hi",
  {granularity:"grapheme"})` (see `src/letters.js`). A conjunct or matra split in
  the middle renders dotted circles or stray marks.
- **The shirorekha is continuous across a word.** Consequences:
  - per-letter **size** is risky: hard cap is 3% (`LETTER_SIZE_CAP`);
  - per-letter **translate/rotate/scale** visibly snaps the headline -- keep
    amplitudes small and brief, or use paint-only effects;
  - per-letter **paint** (opacity, blur, colour, shadow) is always safe.
- **Never set `letter-spacing`** on Devanagari -- it detaches matras.
- Use **heavy weights** (Bold/Black). Thin Devanagari disappears on LED walls.
- Line height >= 1.32; use >= 1.5 plus padding when masking/clipping, or the
  marks above (`ँ`, reph) and below (`ु`, `ू`, `ृ`) get cut.
- Test strings: `क्षेत्र`, `स्थिति`, `गुम्बा`, `आँखा`, `दुःख`, `संगीत`, `प्रेम`.
- A font missing one mark makes Chromium substitute another font for that mark
  alone -- mixed typefaces inside one word. Check the font covers the song.

---

## 4. What the reference video actually did

`Ow Amira - rajdhani - v1.mp4` (11:04, 1920x1080@30, no audio, pure black,
Remotion 4.0.530) -- measured frame by frame.

**Colour** (1331 frames sampled at 0.5 s):

- Text is visible only 31.8% of the time.
- Of text-visible frames: **77.8% white-only, 22.2% coloured**.
- Coloured pixels are almost entirely **warm**: red/crimson 38%, gold/yellow
  27.7%, orange 24.2%, magenta/rose 9.8%; green 0.1%, blue 0.3%.
- Accents are **fully saturated**, lightness near 1.0.
- **One hue per word**; hue spread inside a frame is tiny (median 2.7 deg,
  p90 6.8). No gradients, no rainbow letters.
- Colour appears in ~20 short bursts of 1-5 s, tied to song sections.
- Text pixels cover only 1-3% of the frame.

**Layout:** line height ~97-104 px, 1-2 line blocks, roaming placement, white/
cream text.

**Motion:**

- Entrances: 44% whole-line fade, 19% pop/scale, 19% per-word stepped reveal,
  13% pop-replace. Duration 2-8 frames (median 3) for single lines.
- Holds are never perfectly static: a slow 1-3 px drift per 1.5 s (global,
  sub-pixel), brightness constant.
- Exits: 2-6 frame fades (median 0.1 s), never a hard cut.

**Timing/cadence:**

- 44 text blocks; median block 3.6 s; text visible 33% of the time.
- Median gap 0.9 s; 30% of blocks cross-fade two lines.
- 36% of lines fill word-by-word over ~2.35 s; the rest appear at once.
- **No beat alignment** (onset phase mod beat: R = 0.08, p ~ 0.75).
- Fully visible hold: median 1.4 s.

**Takeaways:** white first, one warm accent rarely, quick entrances, calm
holds, short exits, phrase-paced rather than beat-locked. Our renderer keeps
the artist's hard end cut instead of the reference's fade-out.

---

## 5. Colour doctrine

- **Base: white.** Most lines should be pure white.
- **Density:** roughly one line in three carries a single accent word; long
  lines get colour less often. The reference was ~22% of text frames.
- **Whole-word accents:** red `#FF2D2D` or blue `#0A84FF` only, and red is
  twice as likely as blue (the artist asked for more red).
- **Letter accents are a DIFFERENT thing from word accents**: every grapheme
  is its own unit and may take its own colour, but **max 2 colours per word**
  and never a full-palette walk. Red is weighted 3x when picking.
- **Never pair orange with blue** inside one word.
- **No green** in the palette (artist request).
- **Current palette** (primaries only):
  `#FF2D2D` red, `#FF8A00` orange, `#FFB300` amber, `#0A84FF` blue,
  `#FF2D95` magenta.
- **No solid boxes behind text.** On an Add/Screen plate a solid box glows as a
  rectangle. Transparent tints were tried and also dropped by the artist --
  keep it to text, underlines and glow.
- **OLED stage notes:** pure black stays off; avoid dark navy/maroon/purple
  (invisible on LED); warm white is easier on the eyes for long holds;
  saturated mid-bright colours pop hardest.

---

## 6. Motion doctrine

- Entrances are **one-shot** and settle. After that a word is mostly still.
- **Sparse idle** (`~65%` of words, the rest hold still): five NON-rotating
  kinds -- bob Y, sway X, breathe, micro-shimmer, diagonal drift -- each with
  its own seeded amplitude, frequency and phase (bob/sway/drift 2.5-6.5 px at
  0.25-0.6x beat; breathe a 2% scale; shimmer a fixed 1-1.2 px jitter).
  Shimmer and diagonal drift are the rarest kinds. **No rotation in idle**:
  "round round" was the complaint.
- **Everything varies per word**: the word move, the letter move, the entrance
  duration (0.22-0.5 s) and the letter size are all seeded per word, so even
  the same move never plays twice the same way.
- **BPM-aware**: pass `--bpm` (85 for Kancho Maya). Glow swells once per beat;
  wave/idle phases derive from the beat.
- **No perpetual rotation everywhere.** `wobble` exists once in the auto pool;
  `spin/tilt/flip` are fine, but rotation on every word is not.
- Exits: hard cut at the timed end (artist requirement).
- **One entrance per container** (emilkowalski/skills `choreograph` rule 1):
  when the words animate themselves (`--word-anim` not `off`), the line wrapper
  only cross-fades -- it does not also play a line-level transform. Phrase
  presentations and a pinned `--style` keep the full line animation.
- **Strong ease-out + spring settle** (emilkowalski/skills, pbakaus/impeccable):
  `--ease strong-out` is `cubic-bezier(0.23, 1, 0.32, 1)`; `--spring` uses a
  damped spring (`src/easing.js` `springOut`) for bounce/pop/jelly/squash --
  critically damped by default, damped 0.45-0.65 only for the playful moves.
  Outgoing centre lines compose their exit with the centring transform instead
  of replacing it (no jump when a line becomes the previous line).

---

## 7. Layout doctrine

- Safe area: keep text above ~70% of frame height. Current geometry:
  roam y 16-40%; centre top 36%; bands top 36% by default (16% with
  `--position top`); stack starts at 10% and steps down 1.6x the font size per
  line, up to 4 lines.
- Roam x: 28-72% with `maxWidth: 56vw` -- wide scatter without clipping.
  The anchor Y (16-40%) is clamped against the predicted wrapped block height
  (`src/roam.js`), so a long line at `--size-var 0.4` can never run off the top
  or bottom of the frame; the available width for wrapping is
  `min(56vw, (100 - x)vw)` because the box is absolutely positioned with `left`
  and `right: auto`.
- Mix deals a shuffled deck of the eight presentations (horizontal / vertical /
  centre / roam, each in a word and a phrase unit), one per block of
  `--mix-block` cues (default 8; the house style above uses 4).
- Occasional true vertical accent: short (<= 10 characters) centred lines
  rotate -90 deg, ~28% of eligible lines.
- Stack keeps up to 4 lines of a stanza on screen (a gap over 1.2 s starts a new
  stanza), so earlier lines leave when the stanza ends, not at their own cue end.

---

## 8. Animation inventory

**Line styles (19 in the pool):** fade, rise, pop, slide-left, slide-right,
typewriter, blur-in, zoom-through, glow, bounce, swing, flip, drop, squash,
spin, wave, float, mask, outline. (`--style <name>` pins any one of them for
the whole song; `outline` strokes the glyph first and fills it in.)

**Word animations:** off, reveal, karaoke, pulse, bounce, shake, wave, jelly,
flip, slide, glow, drop, swing, spin, squash, zoom, blur, tilt, skew, stamp,
slide-down, slide-up, typewriter, flip-y, scatter, wobble, glitch, in-left,
in-right, in-top, in-bottom, swirl, rubber, flicker, fill,
**auto** (a different move per word, never twice in a row within a line).
With `--ui-motion` / `--look editorial` the auto pool also includes shiny,
blur-up, echo, depth, gradient, fuzzy, sharpen, highlight, morph (all still
selectable explicitly).

**Letter animations:** off, fade, rise, pop, wipe, wave, bounce, flip, blur,
swing, jumble, flicker, drop, decrypt, **auto** (each word gets its own move).
With `--ui-motion` / `--look editorial` the auto pool also includes splitflap,
fold, roll and typewriter.

**Not-yet-sung words:** `--upcoming-dim <0..0.5>` (default `0` = hidden). When
set, words that have not arrived yet render dimly in place so the line is
readable as it fills in (Magic UI `TextReveal` idea). The editorial look sets
`0.14`.

**Easing:** `--ease out|strong-out|out-expo|out-back|in-out-cubic` (default
`out` = the original cubic ease-out). `src/easing.js` holds the curves and the
small cubic-bezier solver; every entrance uses the chosen curve.

**Background layer (optional, off by default):** `--bg none|auto|grid|dots|
stars|aurora|beams|waves`, `--bg-block`, `--bg-intensity`, `--bg-color`.
`auto` deals a seeded shuffled deck of all six styles across blocks of
`--bg-block` cues, so every style appears and neighbours never repeat.

**Size:** `--size-mode word|phrase|off`, `--size-var 0..0.45` with
small/normal/big buckets, `--letter-var 0..0.03`.

**Colour:** `--color palette|hue|#hex` (`hue` currently resolves to the same
palette).

**Placement:** `--mode center|roam|horizontal|vertical|mix|stack`,
`--mix-block`, `--mix-plan`.

**Timing/music/output:** `--bpm`, `--offset`, `--loudness`, `--length`,
`--fps`, `--gpu`, `--format`.

---

## 9. Animated backgrounds (optional, off by default)

The background layer (`src/background.js` + `src/Background.jsx`) brings the
animated-background mechanics of the open-source web libraries into the render:
React Bits (DotGrid, DotField, GridMotion, FloatingLines, LineWaves, Waves,
SoftAurora, Beams, SideRays, Particles), Magic UI (Animated Grid Pattern,
Grid Pattern, Dot Pattern, Flickering Grid, Particles, Meteors, Light Rays,
Animated Beam) and affectUI (`motion/grid-background.tsx`). They are **not
imported** -- those components are driven by rAF/WebGL/scroll and the `motion`
runtime; a video render must be a pure function of the frame number -- so the
mechanics are reimplemented with CSS gradients, SVG polylines and seeded numbers.

**Six styles, all frame-driven and seeded from the song title:**

| `--bg` | Mechanism |
|---|---|
| `grid` | 1px line grid, diagonal drift one cell per loop, soft center glow, radial edge fade |
| `dots` | seeded dot field (40-63 dots) in the upper 2/3, twinkling + beat pulse |
| `stars` | seeded starfield (48-71 stars) slowly drifting + one seeded shooting star per 5-8 s |
| `aurora` | 3-4 soft radial-gradient glow blobs (no blur filter), warm palette only |
| `beams` | 2-4 thin gradient light beams sweeping from the top |
| `waves` | 4-6 thin SVG sine polylines drifting horizontally |
| `auto` | a seeded shuffled deck of ALL SIX, one per block of `--bg-block` cues (default 8); every style appears and neighbours never repeat |

**Rules that keep it compatible with the stage output:**

- **It is additive light, not an opaque background.** Because mp4 is keyed with
  Add/Screen in Videosync2, every lit pixel adds to the camera feed. Every
  element is sparse light on `#000000`; there are no filled panels and no
  full-frame blur.
- **Corners must stay exactly 0.** `EDGE_MASK` in `src/background.js` is a
  radial mask whose ellipse reaches fully transparent before the corners
  (tested geometrically in `scripts/check_background.mjs`), which is what
  `scripts/check_output.py` samples to prove the plate is keyable.
- **Intensity** is clamped to `0..0.5` (default 0.15). Above ~0.3 it competes
  with the lyrics.
- **Warm accents are sparse** (white is the default, ~18% of dots/stars / 1
  aurora blob / 30% of beams use the warm part of the palette). No green.
  `--bg-color "#rrggbb"` forces one colour.
- **Beat / loudness aware:** `--bpm` + `--offset` drive the pulse; with
  `--loudness`, `ENERGY` (RMS) makes the background breathe with the section.
- **Rendered in BOTH return paths** of `LyricOverlay` -- before the first lyric
  (where the title card lives) and during the song -- because an early return
  that misses a side element is the exact failure of gotcha #15 in `AGENTS.md`.

Title-card polish also lives here: the title reveals grapheme by grapheme with
a travelling light highlight (`src/TitleCard.jsx`), and the word underline is
a hand-drawn SVG stroke that draws on with the word (`src/LyricOverlay.jsx`).

---

## 10. Reproducible baseline command

The redesigned look is one preset (`src/looks.js`); see section 12:

```
node render.mjs "<audio>" "<song>.remotion_start.lrc" --font-file "<font>.ttf" --bpm 85 --look editorial --out "out\<Song>.mp4"
```

The original house style (Kancho Maya, Rajdhani Bold):

```
node render.mjs "E:\01 Ablenton All Files\000001 New Lyrics Making Folder\Kancho Maya BPM 85\video\Kancho Maya.mp3" "E:\...\काँचो माया.remotion_start.lrc" --font-file "C:\Users\Admin\tools\nepali-legacy-fonts\fonts\rajdhani\Rajdhani-Bold.ttf" --size 104 --no-audio --length 299.37 --bpm 85 --mode mix --mix-block 4 --word-anim auto --letter-anim auto --letter-var 0.03 --size-mode word --size-var 0.4 --color palette --shadow "0 3px 16px rgba(0,0,0,0.75), 0 0 40px rgba(0,0,0,0.45)" --out "out\Kancho Maya.mp4"
```

The render log ends with the font used, e.g.
`font: Rajdhani-Bold  [Rajdhani-Bold.ttf]` (the output file name carries it
too).

---

## 11. Recommendations / roadmap

Priority order for making this noticeably better:

1. **Karaoke fill** -- done as `--word-anim fill` (a gradient clipped to the
   glyphs); the remaining idea is dimming past words as well as upcoming ones.
2. **Emphasis engine** -- done: the accent word is scored from length, line
   position, punctuation and vocal loudness (`--loudness`); a repeated-hook
   signal is still missing.
3. **Beat grid with offset** -- `--bpm` and `--offset` already drive the motion
   phases; next is snapping accents to beats/downbeats.
4. **Section-aware intensity** -- partly: colour density already follows the
   loudness envelope from `--loudness`; verse/chorus/break labels are not
   analysed.
5. **Decrypt reveal** -- done as `--letter-anim decrypt` (it is in the auto
   pool too).
6. **Masked line reveal** with matra padding -- `mask` exists as a line style;
   matra padding is the open part.
7. **Outline-to-fill, chrome sweep, chromatic split, slot-machine letters.**
   Outline-to-fill is done as `--style outline`; the rest are still open.
8. **Presets** -- named JSON looks (`clean-white`, `primary-pop`, `newsprint`).
9. **Per-song config in LRC metadata** (`[bpm:]`, `[mood:]`, `[seed:]`).
10. **Contact-sheet stills** at word onsets for fast review.
11. **Metadata sidecar** next to every output (font, BPM, palette, flags).
12. **Batch mode** over a setlist folder -- done as `--batch <dir>`.
13. **Multi-language LRC support.**

---

## 12. The editorial redesign (`--look editorial`, alias `--look redesign`)

The redesign is the anti-slop / motion-polish guidance from the open design
skills applied to the renderer's primitives. It is a bundle of defaults in
`src/looks.js`; an explicit CLI flag always wins. **Full reference, source
links, gating and verification: [`docs/UI-MOTION.md`](UI-MOTION.md).** All
redesign behaviours are opt-in via `--look editorial` or `--ui-motion`; the
default pipeline (and `--look house`) keeps the previous behaviour.

| Option | Value | Source rule / reason |
|---|---|---|
| `--size` | `124` | Measured reference line height is ~1.20-1.29x the old 104; 124 sits in the 125-134 band. |
| `--size-var` | `0.32` | Strong size hierarchy without oversized words forcing extra wraps. |
| `--ease` | `strong-out` | Entrances use `cubic-bezier(0.23, 1, 0.32, 1)`, not generic cubic or `ease-in`. |
| `--spring` | on | Damped-spring settles; critically damped by default, bounce only on playful moves (Apple design: damping 1.0 default, 0.8 for momentum). |
| `--bg` | `auto`, block 8, intensity 0.14 | Seeded shuffled deck of the six backgrounds; all masked to pure black at the corners. |
| `--mode`, `--mix-block` | `mix`, `4` | Same presentation planning as the house style. |
| `--word-anim`, `--letter-anim` | `auto`, `auto` | Varied per word/letter, never the same twice in a row in a line. |
| `--letter-var` | `0.03` | Measured shirorekha cap. |
| `--color` | `palette` | White first; one accent word per some lines; red > blue; no green. |
| `--title-card`, `--title-card-outro` | both | Grapheme stagger + travelling light highlight, repeated at the end. |
| `--upcoming-dim` | `0.14` | Not-yet-sung words are dimly visible instead of hidden (Magic UI TextReveal idea). |
| `--shadow` | `0 4px 22px rgba(0,0,0,0.78), 0 0 54px rgba(0,0,0,0.42)` | Deeper, softer halo for the larger type. |

What the source rules say that we deliberately do NOT apply:

- **"Exits faster than entrances" / exit fades** -- overridden by the artist's
  non-negotiable: hard cut at the timed end (`EXIT = 0`).
- **Interactive/hover/gesture motion** -- there is no pointer in a video.
- **Backgrounds as random gradient blobs** -- the `aurora` style is the one
  that resembles that pattern, so it stays low-alpha, is tied to the song's
  loudness envelope when `--loudness` is on, and `grid`/`waves`/`beams` are the
  structural styles; the deck deals all six by explicit request ("all
  randomized").
- **Scale from 0** -- already avoided; the smallest entrance scale is 0.68-0.9.

Also fixed with this redesign: the ends file (`song.remotion_end.lrc`) now
reaches the composition as `ENDS_TEXT` (Render writes it, Root passes
`parseLrc(LRC_TEXT, ENDS_TEXT)`), so timed ends and the outro card actually
affect the rendered video. `scripts/check_ends_wiring.mjs` pins the chain.

---

## 13. Stage checklist before delivering

- Pure black background, no gray matte or gradient (Add/Screen keys on black).
  When `--bg` is on, the animated layer must fade to pure black at the corners
  (check with `scripts/check_background.mjs` and `scripts/check_output.py`).
- Text weight heavy enough at wall distance; contrast >= 7:1.
- Nothing important below ~70% height; nothing within 5% of the edges.
- No flash exceeding 3 per second.
- Render at native wall resolution and check at 50% brightness from the real
  distance, with haze and stage wash on.
- End timing exact; duration matches the audio; `py scripts/check_output.py`
  passes.

---

## 14. For the next AI agent

1. Read this file and `AGENTS.md` first.
2. Keep the LRC pair as timing truth and the hard end cut.
3. Do not reintroduce continuous motion on every word, rainbow letters, solid
   text boxes, or text in the lower third.
4. Prefer Tier A Unicode fonts; check coverage for the song's characters.
5. Verify with `py scripts/check_output.py` after every render, and measure
   (frame diffs, colour stats) rather than trusting the code.
6. When the artist asks for "more", add variety and randomization -- not
   amplitude on everything.
