# DESIGN-GUIDE.md

Everything learned about making these lyric videos look good, in one place, so
no future agent or collaborator has to be taught it again. Read this before
restyling anything. Numbers here were measured from real output, not guessed.

Companion docs: [AGENTS.md](../AGENTS.md) (how the pipeline works),
[REFERENCE.md](REFERENCE.md), [PLAYBOOK.md](PLAYBOOK.md), [FONTS.md](FONTS.md).

---

## 1. What we are making

A **stage backdrop lyric overlay** for Nepali songs:

- 1920x1080 @ 30 fps, H.264 mp4, **pure black plate**, no audio (unless asked).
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
   no early fade. `EXIT = 0` in `src/LyricOverlay.jsx`.
2. **Stay in the upper part of the frame.** Bottom ~25-30% is unsafe on stage.
3. **Working fonts only.** Tier A Unicode fonts from `nepali-legacy-fonts`
   unless the song has no risky glyphs. Never a legacy font without checking.
4. **No continuous motion on every word.** A repeated sway/wobble on everything
   is maddening. Motion must be per word, randomized, and sparse; holds are
   mostly still.
5. **Sparse colour.** White is the default. Accents are occasional, never a
   rainbow. **At most 2 colours in one word.** Whole-word accents: red/blue
   only (green/orange only on letters).
6. **No solid boxes behind text.** On an Add/Screen plate a solid box glows as a
   rectangle. Use transparent washes instead.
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
- **Density:** roughly one line in two carries a single accent word; long lines
  get colour less often. The reference was ~22% of text frames.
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
  its own amplitude (2.5-6.5 px), frequency (0.25-0.6x beat) and phase. Sway is
  the rarest. **No rotation in idle**: "round round" was the complaint.
- **Everything varies per word**: the word move, the letter move, the entrance
  duration (0.22-0.5 s) and the letter size are all seeded per word, so even
  the same move never plays twice the same way.
- **BPM-aware**: pass `--bpm` (85 for Kancho Maya). Glow swells once per beat;
  wave/idle phases derive from the beat.
- **No perpetual rotation everywhere.** `wobble` exists once in the auto pool;
  `spin/tilt/flip` are fine, but rotation on every word is not.
- Exits: hard cut at the timed end (artist requirement).

---

## 7. Layout doctrine

- Safe area: keep text above ~70% of frame height. Current geometry:
  roam y 16-40%, centre top 36%, bands top 16-36%.
- Roam x: 28-72% with `maxWidth: 56vw` -- wide scatter without clipping.
- Mix deck rotates horizontal / vertical / centre / roam in blocks of 4 cues.
- Occasional true vertical accent: short (<= 10 graphemes) centred lines rotate
  -90 deg, ~28% of eligible lines.

---

## 8. Animation inventory

**Line styles (17):** fade, rise, pop, slide-left, slide-right, typewriter,
blur-in, zoom-through, glow, bounce, swing, flip, drop, squash, spin, wave,
float.

**Word animations:** off, reveal, karaoke, pulse, bounce, shake, wave, jelly,
flip, slide, glow, drop, swing, spin, squash, zoom, blur, tilt, skew, stamp,
slide-down, slide-up, typewriter, flip-y, scatter, wobble, glitch, in-left,
in-right, swirl, rubber, flicker, **auto** (a different move per word, never
twice in a row).

**Letter animations:** off, fade, rise, pop, wipe, wave, bounce, flip, blur,
swing, jumble, flicker, **auto** (a different move per word).

**Size:** `--size-mode word|phrase|off`, `--size-var 0..0.45` with
small/normal/big buckets, `--letter-var 0..0.03`.

**Colour:** `--color palette|hue|#hex`.

**Placement:** `--mode center|roam|horizontal|vertical|mix`, `--mix-block`,
`--mix-plan`.

**Timing/music:** `--bpm`, `--length`, `--fps`, `--gpu`.

---

## 9. Reproducible baseline command

The current house style (Kancho Maya, Rajdhani Bold):

```
node render.mjs "E:\01 Ablenton All Files\000001 New Lyrics Making Folder\Kancho Maya BPM 85\video\Kancho Maya.mp3" "E:\...\काँचो माया.remotion_start.lrc" --font-file "C:\Users\Admin\tools\nepali-legacy-fonts\fonts\rajdhani\Rajdhani-Bold.ttf" --size 104 --no-audio --length 299.37 --bpm 85 --mode mix --mix-block 4 --word-anim auto --letter-anim auto --letter-var 0.03 --size-mode word --size-var 0.4 --color palette --shadow "0 3px 16px rgba(0,0,0,0.75), 0 0 40px rgba(0,0,0,0.45)" --out "out\Kancho Maya.mp4"
```

Every export ends with the font used, e.g. `font: Rajdhani-Bold  [Rajdhani-Bold.ttf]`.

---

## 10. Recommendations / roadmap

Priority order for making this noticeably better:

1. **Karaoke fill** -- per-word progress fill via `background-clip: text`
   gradient; past words dimmed, current word sweeping, upcoming dim.
2. **Emphasis engine** -- pick the accent word from stress signals (length,
   punctuation, line position, repeated hook, vocal loudness from the mp3)
   instead of pure randomness.
3. **Beat grid with offset** -- `--bpm` plus `--offset`; snap accents to
   beats/downbeats.
4. **Section-aware intensity** -- analyse the mp3 into verse/build/chorus/break
   and vary density and colour by section.
5. **Decrypt reveal** -- letters cycle through random graphemes and resolve
   (paint-only, Devanagari-safe).
6. **Masked line reveal** with matra padding.
7. **Outline-to-fill, chrome sweep, chromatic split, slot-machine letters.**
8. **Presets** -- named JSON looks (`clean-white`, `primary-pop`, `newsprint`).
9. **Per-song config in LRC metadata** (`[bpm:]`, `[mood:]`, `[seed:]`).
10. **Contact-sheet stills** at word onsets for fast review.
11. **Metadata sidecar** next to every output (font, BPM, palette, flags).
12. **Batch mode** over a setlist folder.
13. **Multi-language LRC support.**

---

## 11. Stage checklist before delivering

- Pure black background, no gray matte or gradient (Add/Screen keys on black).
- Text weight heavy enough at wall distance; contrast >= 7:1.
- Nothing important below ~70% height; nothing within 5% of the edges.
- No flash exceeding 3 per second.
- Render at native wall resolution and check at 50% brightness from the real
  distance, with haze and stage wash on.
- End timing exact; duration matches the audio; `py scripts/check_output.py`
  passes.

---

## 12. For the next AI agent

1. Read this file and `AGENTS.md` first.
2. Keep the LRC pair as timing truth and the hard end cut.
3. Do not reintroduce continuous motion on every word, rainbow letters, solid
   text boxes, or text in the lower third.
4. Prefer Tier A Unicode fonts; check coverage for the song's characters.
5. Verify with `py scripts/check_output.py` after every render, and measure
   (frame diffs, colour stats) rather than trusting the code.
6. When the artist asks for "more", add variety and randomization -- not
   amplitude on everything.
