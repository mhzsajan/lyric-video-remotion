# AGENTS.md — lyric-video-remotion

Orientation for humans and AI agents continuing work in this repo.

## What this is

A Remotion pipeline that turns `song.mp3 + lyrics.lrc` into a **1920x1080@30
H.264 mp4 lyric overlay — white text on pure black, ~12 KB/s, no audio** — for
layering over a Videosync2 camera feed in Ableton Live. Timing comes from
[Song Timer](https://github.com/mhzsajan/songtimer); the `.lrc` is the single
source of truth, shared with AbleSet/Ableton.

**mp4 cannot carry an alpha channel, and that is fine** — see
"Transparency: what mp4 can and cannot do" below. The black background is keyed
away by the **Add** or **Screen** layer blend in Videosync2, which is exactly
what the reference video does (it is `yuvj420p`, no alpha either).

`--format mov` still exists for genuine alpha (ProRes 4444) and costs ~3 GB per
song. Only reach for it if the host cannot do blend modes.

Run everything from the repo root on Windows. Source media lives in
`E:\01 Ablenton All Files\AI Lyrical Video Working Folder\<Song>\` (audio +
`*.lrc`); finished videos go to the `TEST OUTPUT` folder beside it.

**Fonts live in a separate repo**, `nepali-legacy-fonts` (private), which owns
the key layouts, the 214-font catalogue and the check that says whether a font
can write a given song. This repo only *uses* fonts. Nothing about font
*generation* belongs here — if you need a layout generated or a font
investigated, that is the other repo. See [docs/FONTS.md](docs/FONTS.md).

**Before restyling anything, read [docs/DESIGN-GUIDE.md](docs/DESIGN-GUIDE.md).**
It is the distilled knowledge from all reference analysis and artist feedback:
Devanagari constraints, colour/motion/layout doctrine, the measured look of the
reference video, the animation inventory, and the roadmap. Do not re-learn it
by trial and error.

## Requirements

| Needed for | Must have | Notes |
|---|---|---|
| Any render | Node 16+ (tested on 24.18) | `Intl.Segmenter` needs 16+; there is a fallback, but don't rely on it |
| **`--legacy-font`, i.e. every real render** | **Python 3 on PATH** | `render.mjs` transcodes via `scripts/lrc_legacy.py`. It probes `python`, then `py`, then `python3`, and if none work it stops with an explanation instead of crashing |
| The measurement/verification scripts | `ffmpeg` + `ffprobe` on PATH, `pillow`, `fonttools` | Not needed to *render* — Remotion bundles its own ffmpeg |
| Font survey | `fonttools` | Lives in the **font repo** now: `py ../nepali-legacy-fonts/scripts/font_survey.py <folder>` |

Verified working: Node v24.18.0, Python 3.14.6, fontTools 4.65.0, Pillow 12.3.0.

> The transcoder is Python and there is no JS equivalent, by choice: it is a
> generate-and-verify encoder (several candidate orderings, each round-trip
> decoded and compared) that is already proven word-by-word. Porting it would
> put ~250 untested lines on the path that produces the deliverable.
> `pythonCommand()` in `render.mjs` probes for an interpreter and degrades with
> a readable message rather than a raw ENOENT.

## Making a new song — the whole procedure

No setup step, no config to edit. One command per song, **on a single line**
(these run in PowerShell, where `^` and `\` line-continuations are a syntax
error — a multi-line form will simply fail to parse):

> **Check your own paths before copying a command from here.** The examples use
> this machine's layout, which is `C:\Users\Admin\tools\` and `E:\01 Ablenton All
> Files\AI Lyrical Video Working Folder\`. Earlier revisions of this file
> carried a different user's `C:\Users\o0o\` and a `D:\DB Project\` that no
> longer exists, and an agent that copied the command verbatim got a path error
> before it rendered anything.

```powershell
cd C:\Users\Admin\tools\lyric-video-remotion
node render.mjs "E:\01 Ablenton All Files\AI Lyrical Video Working Folder\<Song>\<audio>.mp3" "E:\01 Ablenton All Files\AI Lyrical Video Working Folder\<Song>\<lrc>" --no-audio --length 417.10 --size 128 --mode mix --mix-block 8 --word-anim karaoke --letter-anim pop --letter-var 0.03 --font-file "C:\Users\Admin\tools\nepali-legacy-fonts\fonts\yantramanav\Yantramanav-Black.ttf" --shadow "0 3px 14px rgba(0,0,0,0.8)" --out "out\<Song>.mp4"
```

**The `.lrc` filename does not always match the song name.** Allare's is
`Allare Remotion.lrc`, not `Allare.lrc`. `Get-ChildItem "<folder>" -Filter *.lrc`
to get the real name before rendering.

- **Font — read this before choosing.** The order below is not a preference, it
  is a risk order. Pick the first one that gives you the look you want:

  | | flag | risk |
  |---|---|---|
  | **1. Unicode** | `--font-file <ttf>` | **None.** No layout, no transcoding, no way to lose a character. Start here. |
  | **2. Legacy, correctly mapped** | `--font-slug <slug>` | Real, but bounded — the layout comes from the font repo with the `.ttf`, so it cannot silently fall back to the wrong map. |
  | **3. Legacy, hand-wired** | `--legacy-font <ttf>` | Highest. A missing `--layout-file` falls back to Preeti and renders *wrong letters with no error*. |

  The old advice here was "always `--legacy-font Abhinav.TTF`", and that is how
  two videos shipped with wrong letters: `Abhinav.TTF` has **0** Devanagari
  codepoints, so it is a legacy font, and it was being used without a layout
  check. `Abhinav` is a real display face and worth using — via `--font-slug`,
  after `check_song.py` passes, not as an unconditional default.

  Bare `--font` does nothing for a legacy font (gotcha #6). `render.mjs` finds
  a bare filename one level up in `01 Fonts`; pass a full path with
  `--font-file`.

- **Before any legacy font renders**, check the song, not just the font:

  ```powershell
  py C:\Users\Admin\tools\nepali-legacy-fonts\scripts\check_song.py --font <slug> "<song>.lrc"
  ```

  Exit 1 means do not render that song in that font. A legacy font that passes
  every layout check can still be unable to write your lyrics — on Allare,
  **all 79** layouts fail, so no legacy font is a safe fallback there. Full
  explanation in the font repo's `docs/SONG-CHECK.md`.

- **Output:** lands in `out\` (gitignored).
- **Deliverable:** copy to
  `E:\01 Ablenton All Files\AI Lyrical Video Working Folder\TEST OUTPUT\<Song>.mp4`
  once checked.
- **Before shipping:** run `--report-only` (instant, no render) to confirm the
  cue count, and inspect one extracted frame. Wrong fonts have shipped twice in
  this project; the check costs seconds.

> **Run `--report-only` WITHOUT `--legacy-font` to read the lyrics.** Console
> output is deliberately ASCII-only (Windows mojibake), and `--legacy-font`
> transcodes the text to Preeti keys *before* the report prints, so you get
> `cfxf===` instead of `आहा...`. The cue count and timings are correct either
> way; only the readable-text check needs the flag left off.

`--preview` renders quarter-size at 15 fps in about a minute. Use it to check
the look, then re-render without it — **it is not the deliverable**.

**Defaults if you pass nothing:** `--size-mode word --size-var 0.15
--word-anim off --letter-anim off --letter-var 0 --mode center --size 104`.
The command above is the intended house style, which is *not* the defaults.

## Commands

```bash
npm install                                     # once
node render.mjs <audio> <lrc> --report-only     # cue list, no render
node render.mjs <audio> <lrc> --preview         # fast, low-res, for checking look only
node render.mjs <audio> <lrc> --no-audio --out "out/X.mp4"
node render.mjs --batch <dir>                   # every audio+lrc pair in a folder
npm run studio                                  # Remotion Studio

# fonts -- see "Making a new song" for the risk order. These are the three:
node render.mjs <audio> <lrc> --font-file <ttf>              # Unicode: safe
node render.mjs <audio> <lrc> --font-slug ams-manthan        # legacy + its layout
node render.mjs <audio> <lrc> --legacy-font <ttf> --layout-file <json>

# can this font write this song? (font repo; exits 1 if not)
py ..\nepali-legacy-fonts\scripts\check_song.py --font <slug> <lrc>

# which Unicode faces are worth looking at
node scripts/contact_sheet.mjs --audio <audio> --lrc <lrc> --size 64
```

`--no-audio` = text-only overlay, no audio stream in the output (verified via
ffprobe: exactly one video stream). Default final is **.mp4** (h264 crf 17,
yuv420p, JPEG frames, 30fps, black background — blend Add/Screen in
Videosync2); `--format mov` switches to `--codec=prores --prores-profile=4444
--pixel-format=yuva444p10le` for true alpha, which must stay PNG-frame.

**Frame rate:** pass `--fps` to **render.mjs** (`--fps=60`) and it is forwarded
as a composition prop. Do **not** pass `--fps` to the Remotion CLI directly
(`npx remotion render …`) — that clamps the frame count and the metadata then
overrides the prop. `package.json` has no `engines` field; Node 16+ is the real
floor because `src/letters.js` uses `Intl.Segmenter`.

## Architecture

```
render.mjs            CLI. Parses args, prints the cue report, writes
                      src/lyrics.generated.js (LRC text + ENDS_TEXT + AUDIO_FILE
                      + font/energy) and copies the audio into public/, then
                      shells out to the Remotion CLI with codec/props flags.
                      --look <name> resolves a preset from src/looks.js; pick()
                      gives explicit CLI flags precedence over the look.
src/Root.jsx          <Composition id="LyricOverlay">. Duration = audio
                      length (probed) vs last cue, whichever is longer.
                      Style knobs travel as PROPS, not env vars (see gotchas).
src/LyricOverlay.jsx  Pure function of frame -> text state. cueStyle(),
                      wordState(), letterState() are exported for reuse
                      without React. cue = last stamp <= t; previous line
                      drifts up and away.
src/animations.js     styleFor() / sizeFor() / jitterFor() / positionFor():
                      deterministic per-line and per-word choices, so
                      re-renders reproduce byte-for-byte.
src/word-timing.js    wordTimings(cue, {anchors}): derives per-word times
                      from a line-level cue. The beat-sync seam.
src/letters.js        splitGraphemes() via Intl.Segmenter, letterSizePct(),
                      LETTER_SIZE_CAP = 0.03 (the measured shirorekha limit).
src/parse-lrc.mjs     LRC -> cues {time, end, text}. Handles [mm:ss.xx]
                      repeated stamps on one line (chorus expansion).
src/background.js     Pure background plan + per-frame state: six styles
                      (grid, dots, stars, aurora, beams, waves), seeded
                      "auto" deck, EDGE_MASK, beatPulse(). No React, testable.
src/Background.jsx    Renders backgroundAt() as CSS gradients / SVG / spans.
                      Masked radially so the frame corners are exactly black.
src/easing.js         EASINGS table (out default = original cubic ease-out,
                      strong-out, out-expo, out-back, in-out-cubic) + cubic-
                      bezier solver. Wired through --ease to all entrances.
src/roam.js           clamps a roam anchor's Y against the predicted wrapped
                      block height (per-word sizeFor + width model + available
                      width min(56vw, (100-x)vw)); shrinks the font only if the
                      block cannot fit the 4%-70% stage-safe band.
src/looks.js          Named preset bundles (house, editorial alias redesign).
                      Explicit CLI flags always override a look.
```

**Docs**

| File | What |
|---|---|
| `docs/PLAYBOOK.md` | why Remotion, what actually made rendering fast (and what did not), animation guidance, Remotion-only traps |
| `docs/REFERENCE.md` | everything measured off the target video, and the gaps vs ours |
| `docs/FONTS.md` | the 15 legacy `01 Fonts` vs 9 Unicode fonts that need no transcoding |
| `docs/UI-MOTION.md` | the UI-library-inspired motion kit + editorial redesign: source links, rules extracted, flags, gating, files, verification, open work |

**Scripts** — all rerunnable; prefer these over re-deriving anything by hand

| Script | What it proves |
|---|---|
| `scripts/lrc_legacy.py` | Unicode → Preeti key transcoding for `--legacy-font` |
| `../nepali-legacy-fonts/scripts/font_survey.py <folder>` | which fonts actually have Devanagari + GSUB/GPOS (font repo) |
| `scripts/reference_survey.py <a> [b]` | encode recipe, background purity, roam extent, line heights, glow curve |
| `scripts/check_word_timing.mjs [lrc]` | word ordering, bounds, reassembly, beat-anchor clamping |
| `scripts/check_letters.mjs [lrc]` | grapheme cases (`क्ष`, `नि`), lossless round-trip, size clamp |
| `scripts/check_background.mjs` | background plan/deck, determinism, alpha bounds, beat pulse, corner mask |
| `scripts/check_easing.mjs` | easing endpoints/ranges and that `out` equals the old cubic ease-out |
| `scripts/check_roam.mjs` | roam anchor Y clamp keeps wrapped blocks inside the 4%-70% band; x-dependent width; shrink fallback |
| `scripts/check_look.mjs` | --look presets are valid/complete; springOut is bounded, deterministic and critically damped by default |
| `scripts/check_ends_wiring.mjs` | ENDS_TEXT is written by render.mjs and passed by Root.jsx to parseLrc; timed ends beat estimates |
| `scripts/check_ui_motion.mjs` | UI-inspired word/letter anims are in the engine, auto pools and CLI whitelists; no clock/random in src/ |
| `scripts/layout_encoder.py` | per-layout encoder, verified against `npttf2utf` |

`src/lyrics.generated.js`, `public/`, `out/` are all gitignored — they are
render inputs/outputs, not source.

## Random font size

Every line can carry a different text size, seeded like everything else.

```bash
--size-mode word      # vary each word of a line   (default)
--size-mode phrase    # vary the whole line once
--size-mode off       # flat size, the old behaviour
--size-var 0.15       # max deviation from 1.0; range 0..0.45, default 0.15
```

`--size-var 0.15` means 85%..115% of `--size` (default 104px). It is **clamped
to 0.45 in render.mjs** on purpose: past that the small words stop being
readable at 1080p and the big ones hit the frame edge, which is the opposite
of the intent. If a render needs more drama, change `--seed` instead.

Where it lives, in case it needs extending:

| File | What |
|---|---|
| `src/animations.js` → `sizeFor(seed, index, amount, salt)` | seeded multiplier in `[1-amount, 1+amount]` |
| `src/LyricOverlay.jsx` → `wordSpans()` / `planSize()` | turns that into spans |
| `src/Root.jsx` `defaultProps` | `sizeMode: "word"`, `sizeVar: 0.15` |
| `render.mjs` | parses and validates both flags |

Two invariants worth preserving:

- **Word multipliers are `%` of the parent, not pixels** — the outgoing line
  renders at 0.62 (center) / 0.8 (roam) of the current size, and pixel-sized
  words would escape that shrink.
- **Seeded, never `Math.random`** — keyed on `(seed, cueIndex, "w"+wordIndex)`
  so a re-render of the show file is byte-identical.

Verified on a full 1920x1080 render of Allare: baseline flat, shirorekha
unbroken, no overflow.

## The reference look

`docs/REFERENCE.md` records what was measured off the user's target file,
`Perfect Example/ritu-whisper.mp4`, and how our output compares. Short version:

- **The encode recipe already matches** — mp4 / h264 / `yuvj420p` / 1920x1080 /
  30 fps / no audio / pure black, at ~12 KB/s. Song length barely matters: a
  7-minute song is ~5 MiB. The multi-gigabyte files in this project came from
  choosing ProRes, from nothing else.
- **The reference has no alpha channel either.** Its "transparent background"
  is black + Add/Screen blend, same assumption our mp4 makes.
- **Still missing versus the reference:** head and tail title cards, and a white
  halo on *every* line. `glow` exists but is one style in the animation pool,
  so most lines get the default dark shadow and a hard edge. (Wrapping to two
  lines is *not* missing — roam mode's `maxWidth: 60vw` already does it,
  measured 2 lit bands on Allare's longest cue. The reference simply wraps
  earlier and more often.)
- **Size:** reference line height is 1.20–1.29x ours, so a matching `--size`
  is roughly 125–134, not 104.
- **Never use it for timing** — its cue times are ASR-derived and disagree with
  the `.lrc`. Timing comes from Song Timer and nowhere else.

Re-measure any file (and A/B it against ours) with:

```bash
python scripts/reference_survey.py <video>            # one file
python scripts/reference_survey.py <reference> <ours> # A/B + suggested --size
```

## Word-by-word animation

```bash
--word-anim off        # whole-line animation, the old behaviour (default)
--word-anim reveal     # each word rises into place as it arrives
--word-anim karaoke    # newest word is brightest, settling back after
--word-anim pulse      # small scale pop as each word lands
```

Each word of a cue is scheduled across that cue's `[time, end)` span and
animates as it arrives. Already-sung words **stay visible** — the audience has
to be able to read the line while the next one is coming in.

**The `.lrc` is not touched.** It is a contract shared with AbleSet and Ableton
and carries one timestamp per line. Word times are derived at render time in
`src/word-timing.js`, which divides a cue's span among its words in proportion
to sung character count (trailing punctuation excluded, so `नगर,` does not
outlast `नगर`).

This is an approximation: it assumes a line is sung evenly, so individual words
will not land exactly on the sung syllable. It needs no new input and no
dependencies, and it reads correctly.

**The seam for beat sync** is `wordTimings(cue, { anchors })` — pass absolute
times and words snap to them, out-of-order anchors clamped forward so words
can never render backwards. Beat detection is meant to plug in here without
touching anything else in the renderer.

| File | What |
|---|---|
| `src/word-timing.js` | `wordTimings()` / `splitWords()` / `wordWeight()` — pure, no React |
| `src/LyricOverlay.jsx` | `wordState()` per mode, `animatedWords()` renders the spans |
| `scripts/check_word_timing.mjs` | asserts ordering, bounds, reassembly, anchors |

`node scripts/check_word_timing.mjs [lrc]` runs those assertions against a real
song's cues (109/109 for Allare). It exists because a word popping out of order
mid-render is painful to spot by eye in a four-minute video.

## Per-letter animation and size

```bash
--letter-anim fade|rise|pop|wipe   # per-letter animation  (default off)
--letter-var 0..0.03               # per-letter SIZE       (default 0 = off)
```

A second animated layer nested **inside** each word span, so it works with or
without `--word-anim`. `--letter-anim` is safe at any strength; `--letter-var`
is capped hard at **0.03**.

**Letters are grapheme clusters, not codepoints** (`src/letters.js`,
`Intl.Segmenter`). `क्ष` is three codepoints forming one glyph, and `नि` stores
its pre-base matra *after* the consonant though it draws to the left. Splitting
on codepoints mangles both. `node scripts/check_letters.mjs` covers the known
cases plus a lossless round-trip over every cue in a song.

**Why the size cap is so low — measured, not guessed.** Rendering one settled
line at five values and reading the headline at 3× zoom:

| `--letter-var` | What `हावा` looks like |
|---|---|
| `0` | one continuous bar (control) |
| **`0.03`** | **bar continuous, letters differ subtly** — the cap |
| `0.05` | bar starts to separate |
| `0.08` | bar clearly broken into segments |
| `0.12` | badly broken, the word reads as *damaged* |

The first guess here was 0.12 and it was plainly wrong. The shirorekha is the
strongest horizontal feature in a Devanagari glyph, so it is the first thing
the eye catches when it steps, and 0.05 is already enough to look like a
mistake. This is a property of the script — any typesetter that lets you size
two letters of a Devanagari word differently breaks it the same way, which is
why **size is per-word** and animation can safely be per-letter.

> Gotcha #8 says size is per WORD, never per letter. That is still the rule —
> the letter layer can only reach 0.03, which is the measured point at which
> the headline starts to look broken.

## Animated background, easing and extra paints

> Full reference (source links, rule→implementation map, gating, files,
> verification, open work): **`docs/UI-MOTION.md`**. The new behaviours are
> opt-in via `--ui-motion` / `--look editorial`; the previous pipeline renders
> as before without them (see the short universal-fixes list in that doc).

```bash
--bg none|auto|grid|dots|stars|aurora|beams|waves   # default none
--bg-block <n>       # cues per style in auto (default 8, min 1)
--bg-intensity <n>   # 0..0.5 (default 0.15)
--bg-color auto|#rrggbb
--ease out|strong-out|out-expo|out-back|in-out-cubic  # default out (unchanged)
--spring              # damped-spring settle for bounce/pop/jelly/squash
--upcoming-dim <n>   # 0..0.5 opacity of not-yet-sung words (default 0)
--ui-motion           # enable the redesign behaviours (auto pools, one entrance,
                       # hand-drawn underline, animated title card, outline in auto)
--look house|editorial   # preset bundles; "redesign" aliases editorial
node scripts/check_background.mjs
node scripts/check_easing.mjs
node scripts/check_look.mjs
node scripts/check_roam.mjs
node scripts/check_ui_motion.mjs
node scripts/check_ends_wiring.mjs
```

- **Looks (`src/looks.js`):** `house` = the original design-guide baseline
  (`uiMotion: false`); `editorial` (alias `redesign`) = the redesign:
  `--size 124 --size-var 0.32 --ease strong-out --spring --bg auto --bg-block 8
  --bg-intensity 0.14 --color palette --word-anim auto --letter-anim auto
  --letter-var 0.03 --mode mix --mix-block 4 --title-card --title-card-outro
  --upcoming-dim 0.14 --ui-motion`. Explicit CLI flags override the look
  (verified with `--look editorial --size 90`).
- **One entrance per container** (only with `--ui-motion`): when
  `spans && anim !== "off"` the line container uses style `fade` only, so the
  words are the entrance. Phrase units and a pinned `--style` keep the full line
  animation.
- **Extended auto pools** (only with `--ui-motion`): `shiny`, `blur-up`,
  `echo`, `depth`, `gradient`, `fuzzy`, `sharpen`, `highlight`, `morph` words;
  `splitflap`, `fold`, `roll`, `typewriter` letters; `outline` in the auto
  line-style pool. Explicit flags work without the gate.
- **Spring (`springOut`, src/easing.js):** closed-form damped spring, frame-
  deterministic. Off by default so existing renders keep the old curves.
- **Outgoing centre line exit** composes with `translateY(-50%)` (old code
  replaced it and the line dropped by half its height while fading).
- **Ends wiring:** `render.mjs` now writes `ENDS_TEXT` into `lyrics.generated.js`
  and `Root.jsx` calls `parseLrc(LRC_TEXT, ENDS_TEXT)`. Before, the `.remotion_end.lrc`
  only affected the report while the video used estimated ends.

- **`--bg auto` is the "all randomized" look:** a seeded shuffled deck of all
  six styles, one style per block of `--bg-block` cues; every style appears
  before any repeats and neighbours never repeat. The same song always deals the
  same deck (seeded from the title) and every element's position/size/phase is
  seeded too.
- **Add/Screen rules:** the background is NOT an opaque plate behind text —
  every lit pixel is added over the camera feed. It is sparse light on
  `#000000`: no filled panels, no full-frame blur, alphas capped well below the
  text's. `EDGE_MASK` (`radial-gradient(ellipse 62% 62% at 50% 42%, ...)`)
  reaches fully transparent before the corners, so `scripts/check_output.py`'s
  corner purity check still passes. `scripts/check_background.mjs` asserts that
  geometry.
- **Both return paths:** `bgLayer` is rendered in the `idx < 0` early return
  (title-card/intro) AND the main return. Forgetting the early one is gotcha
  #15.
- **New paints** (all paint-only, Devanagari-safe): word anims `shiny`
  (React Bits ShinyText / Magic UI AnimatedShinyText light sweep), `gradient`
  (React Bits GradientText / Magic UI AnimatedGradientText band), `echo` and
  `depth` (React Bits EchoText / DepthText via layered text-shadow), `fuzzy`
  (React Bits FuzzyText), `blur-up` (BlurText / Magic UI BlurFade); letter
  anims `splitflap` (React Bits SplitFlapText glyph clatter) and `fold`
  (React Bits FoldText top-hinge); line style `outline` (React Bits StrokeText
  outline-to-fill); hand-drawn SVG underline (Magic UI Highlighter idea); title
  card grapheme stagger + travelling highlight.
- **`--upcoming-dim <0..0.5>`** (default 0, editorial 0.14): Magic UI
  `TextReveal` idea -- not-yet-sung words render dimly in place instead of
  hidden. Implemented in `animatedWords()` before the word's animated span.
- **No web animation libraries are imported.** React Bits / Magic UI /
  Scrolltide / affectUI / Motion / GSAP components are rAF/WebGL/scroll/
  pointer-driven and several need the `motion` runtime or Tailwind; they cannot
  be trusted to render deterministically frame-by-frame in Remotion.
- `--ease` is wired through `wordState`, `letterState` and `cueStyle`; default
  `out` is bit-identical to the old curve.
- **CLI whitelists are duplicated.** `WORD_ANIMS`/`LETTER_ANIMS` live in
  `src/LyricOverlay.jsx`, but `render.mjs` cannot import a `.jsx` module in
  node, so it carries its own list and error string. Add a new mode in BOTH
  places and to the AUTO pools; `scripts/check_ui_motion.mjs` asserts all of it.

## Transparency: what mp4 can and cannot do

**mp4/H.264 cannot carry an alpha channel. Not a settings problem — a format
limit.** Do not spend time looking for a flag. These were all actually tried,
not assumed:

| Attempt | Result |
|---|---|
| h265 in mp4, `yuva420p` | `Loaded libx265 does not support alpha layer encoding` |
| VP9 in webm via ffmpeg (hand-built) | alpha plane decodes flat opaque |
| VP9 in webm via Remotion | `alpha_mode=1` tag is set — **but the alpha plane is flat 255, every pixel opaque** |
| Real alpha PNG → VP9 | alpha lost |

The VP9 case is the nastiest because it *looks* like it worked: ffprobe reports
`TAG:alpha_mode=1` and the file is the right size on disk. Decoding it to PNG
and sampling a pixel is the only way to catch it.

**The file size question and the alpha question are the same question.** Text on
black compresses to roughly 12 KB/s regardless of song length — a 7-minute song
is ~5 MiB. The 3.2 GB `Allare - Text Only.mov` was purely `--format mov`
(ProRes 4444 stores full RGBA every frame). Nothing about the content forced it.

**So: black background + Add/Screen blend is the answer, not a compromise.**
That is what the reference video does — `ritu-whisper.mp4` is `yuvj420p` with
no alpha channel at all. Keep the background at pure `#000000`; any lift leaves
a grey rectangle over the camera feed. `scripts/reference_survey.py` checks
`background worst corner sum(RGB) = 0` on any file.

## Gotchas that cost us time (do not rediscover these)

1. **process.env in components is statically replaced at build time.** An
   unset var becomes the literal string `"undefined"` (truthy!) — style props
   must arrive as composition PROPS. Only plain numbers are safe from env.
2. **Global /g regex + string slicing bug in parse-lrc**: a `TIME_RE.exec`
   loop kept `lastIndex` in the original string's coordinates, so every
   timestamp after the first was glued to the visible text and dropped.
   Current parser slices `rest` and re-matches an anchored regex per stamp.
3. **Hand-timed LRCs have huge unstamped gaps** (instrumentals). Cues are
   capped at HOLD_SECONDS (8s) so lines don't freeze on screen for a minute.
4. **remotion.config.js must not pin codec/ProRes profile** — the composition
   declares defaults and render.mjs passes per-mode flags; pinning globally
   breaks `--codec=h264` previews with a conflict error.
5. **The `--preview` length cap lives in `calculateMetadata`, not on the
   command line.** It used to be `--frames=0-<lastCue+2s>`, computed from a
   different number than the composition's own duration
   (`max(audio, lastCue)`), so on any song whose audio is shorter than its
   last cue plus 2s the range ran past the end and Remotion refused:
   *"durationInFrames ... 6257, but frame range 0-6259"*. Allare is exactly
   that case (417.0 s audio, 415.3 s last cue). One place now owns the
   length, via the `preview` prop. **Never reintroduce a `--frames` range
   for preview** — it will disagree again.
6. **`--legacy-font` needs `npttf2utf` installed, and without it the failure
   is a bare `FileNotFoundError` on `map.json`.** `scripts/layout_encoder.py`
   loads its five layouts from that file. `pip install npttf2utf` is not
   optional; every real render goes through it. Check with
   `py -c "import npttf2utf"`.
7. **Nepali `01 Fonts` (AMS/Ananda/Abhinav) are legacy ASCII-mapped fonts** —
   0 Devanagari codepoints, no GSUB/GPOS, so `--font "AMS Manthan"` alone does
   NOTHING: Chromium falls back per character. The working path is
   `--legacy-font <file>`, which transcodes the lyrics into the font's own key
   layout and registers the .ttf through FontFace.
   **But prefer a Unicode font.** `--font "Nirmala UI"` has none of these
   problems and needs nothing installed. Track B is only for a specific
   classic look, and it does not work for most lyrics: measured on two songs,
   **34 of 110 words** need a character (`्` virama, `ँ` candrabindu, `ञ`)
   that a generated layout cannot encode, and those characters reach the font
   unmapped so Chromium draws them in a *different* font — which is what makes
   a word look like it has a stray `0` or `O` in it.
   Never assume Abhinav's Preeti layout generalises: it is a property of the
   layout that `npttf2utf` covers, not of the renderer. See **docs/FONTS.md**
   and `scripts/passthrough.py`.
8. **Random size is per WORD by default, never per letter.** Devanagari's
   shirorekha (the headline bar) is continuous inside a word — two letters at
   different sizes snap it in half. Word boundaries are already gaps, so they
   are safe. The `--letter-var` layer can only reach **0.03** for exactly this
   reason; see "Per-letter animation and size" above for the measured table.
9. **Measuring the shirorekha by top-of-glyph is invalid.** Comparing the
   topmost lit row per column looks like it measures headline flatness, but
   Devanagari matras (`ि`, `ँ`, `ौ`) legitimately rise *above* the headline,
   so the metric reports "stepped" even at `--letter-var 0` where the bar is
   provably intact. It was used to produce a wrong conclusion here. Judge the
   headline by eye at 3× zoom, or measure a region with no matras.
10. **`--hardware-acceleration` is ignored whenever `--crf` is set.** Remotion
   prints `"crf" option is not supported with hardware acceleration` and
   encodes in software. The flag was on every render here until this was
   found; it did nothing on any hardware. Removed. It is also NVENC-only, so
   it would not help on AMD regardless.
11. **Remotion's bundled ffmpeg is not system ffmpeg** — no `rawvideo` muxer,
    no `signalstats`. Verification tricks against the bundled binary silently
    produce nothing. Use system ffmpeg to measure.
12. **CSS `transform` is one property — the last write wins.** In roam mode the
    entrance/exit animation (a `scale()` for glow) was applied to the same div
    carrying the position `translate(-50%,-50%)`, so the animation *replaced*
    the positioning and the block hung off the frame edge. Fixed by splitting
    them: outer div owns position, inner `inline-block` div owns the animation.
    Easy to reintroduce whenever a new style adds a transform.
13. **A randomized position needs a safe band derived from block size, not
    taste.** Roam centers a block on a seeded anchor with `maxWidth: 60vw`, so
    the anchor must sit within `[maxW/2, 100-maxW/2]` horizontally and
    `[maxH/2, 100-maxH/2]` vertically, or a full-width block clips. That is why
    the bands are **x 32–68 %, y 24–66 %** (`positionFor`). The first range
    (x 12–52 %, y 8–66 %) was chosen by eyeballing the reference and shipped a
    latent bug that only showed on one song: Ritu's long chorus lines lost
    100–145 px off the left edge, and a held two-line block pushed 1000+ px of
    glow through the top. Kali Kali had rendered "clean" purely because its seed
    got lucky.
14. **A `--no-audio` render with no `--length` ends where the last LYRIC ends,
    not where the song does.** The composition cannot probe an audio it does
    not have, so the length falls back to the last cue — and a `.lrc` records
    only when a line *begins*, so that end is an estimate from the next line.
    Measured: Kali Kali is 6:49.1 of audio, its last lyric ends at 5:47.5, and
    the render stopped at 5:49.5 — the overlay ended while the song was still
    playing. Pass `--length <seconds>` for every `--no-audio` render.
15. **A render that finishes is not a render that is correct — verify the
    file, not the exit code.** `--mode roam` dropped the `<Audio>` element
    entirely: the component's early return for roam had no `<Audio>`, only the
    centre path did. So *every* roam render came out **silent** while exiting
    0, printing `OK`, at the right length, the right size, with a
    plausible-looking picture. Nothing in the output says "no audio", and
    `--mode roam` is the recommended style, so this was the default path.

    Caught only by looking at the stream list:

    ```
    ffprobe -v error -show_entries stream=codec_type -of csv=p=0 out/x.mp4
    roam   -> 0,h264,video
    centre -> 0,h264,video
              1,aac,audio
    ```

    `scripts/check_output.py` does that plus the length and the black-plate
    check, and fails loudly:

    ```bash
    py scripts/check_output.py out/"<song>.mp4"
    py scripts/check_output.py --no-audio --audio-seconds 409.13 out/"<song>.mp4"
    ```

    It needs `pillow` for the background-purity sample. Run it before
    delivering anything. **Any new early return in a component has to carry
    every side element the other paths carry** — an `<Audio>`, a `<Sequence>`,
    a provider. That is the shape of this bug.
16. **Verify the finished video, not the stills you grabbed while building.**
    A latent edge-clip can survive every spot check. Scan the whole file for
    content in the outer rows/columns —
    `ffmpeg -i out/X.mp4 -vf "fps=1/6,cropdetect=limit=0.04" -f null -` finds
    every instance in seconds. Both songs rescanned 100 % clean after the
    anchor fix.
17. **A wrapped lyric block grows DOWNWARD from a fixed top, so it runs off
    the bottom of the frame — and `--mode horizontal` has to auto-fit.**
    Allare's longest cue is 50 characters; at `--size 128` in a 64vw band it
    wraps to three lines and the third is clipped off the bottom of the
    screen, silently. The renderer cannot measure text, so `fit()` estimates
    the wrap from character count and average Devanagari advance (~0.55em),
    then scales the line into a 34%-of-frame budget covering the current line
    and the outgoing one.

    **The estimate is only as good as its arithmetic, and a CSS string broke
    it silently.** `H_BAND.width` was `"64vw"`, so `width * (W_FRAME / 100)`
    was `NaN`; every comparison against `NaN` is false, the fit never fired,
    and the clipped line stayed clipped with no error. Geometry constants
    that participate in arithmetic are stored as **numbers**, with the unit
    added at the point of use.

    This is roam's clipping bug in a new place. Roam bounds its anchor
    (gotcha 13); horizontal bounds its block height. Neither can see the other.
18. **`gh repo create --source . --push` fails if the remote already exists**
    (`GraphQL: Name already exists`). Check `git remote -v` first and just
    push. Transient `Failed to connect to github.com:443` also happens here —
    retry.
19. **The ends file is found by NAME, so renaming one half of the pair is
    silent** (gotcha 19). `Song.remotion_start.lrc` looks for
    `Song.remotion_end.lrc`; a miss falls back to estimating every end and
    **exits 0** with a video whose lyrics linger for a median of 22s. This is
    not hypothetical: the first version of the lookup appended the end suffix
    without stripping the start infix, producing
    `Song.remotion_start.remotion_end.lrc`, missing the file that Song Timer
    actually writes.

    Two rules follow. Derive the end name by **stripping then appending** —
    `pairBase = base.replace(/[._-](?:remotion_)?start$/i, "")` — and require a
    separator before `start`, or a song called `Restart` becomes
    `Re.remotion_end.lrc`. And when a `.lrc` that is clearly half a pair has no
    partner, **name the path that was looked for**: "none found" alone is
    indistinguishable from never having tapped ends, and the two need
    different fixes.

    `node scripts/check_pairing.mjs` asserts the whole matrix (new name, old
    name, mixed, `Restart`, missing partner, `--ends`) and fails if the pairing
    regresses. It asserts on the line the render *prints*, because that is the
    only thing that proves the ends reached the timeline.

20. **A width model is a guess until it is measured, and a plausible-looking
    wrong number is the worst outcome** (gotcha 20). The auto-fit has to decide
    a font size *before* anything renders, so it predicts a line's width. Three
    estimates were shipped and all three were wrong in the same direction --
    over-predicting, so the text was shrunk for a wrap that never happened:

    | Estimate | Nirmala UI | Error |
    |---|---|---|
    | `0.55em` per code point | — | A Preeti face is ~0.48em, so every legacy line lost ~28% of its size. |
    | mean of the font's `hmtx` advances | 0.7153em | Counts a pre-base matra as full width; shaping reorders `ि` into its consonant's cell, so the truth is ~0.33em per code point. Predicted **three** lines for a line the browser draws on **one**, and shrank it to 75%. |
    | mean over consonants only | 0.7480em | Still averages narrow spaces with wide consonants. |

    The fix is to measure the **browser**, not the font file: the browser is
    what does the shaping. `scripts/calibrate_width.mjs` renders sample lines
    through the same engine that will render the video, measures the ink with
    Pillow, and fits one coefficient per class. Three things to not re-learn:

    - **One sample per IMAGE.** The first version put all ten samples in one
      tall frame and scanned 220px bands. A Devanagari matra at 200px extends
      well outside its line box, so every band included its neighbours' ink --
      five digits "measured" 1782px. There is no band boundary to get wrong if
      there is only one line in the frame.
    - **Pass the sample as an INDEX, never as text.** A Devanagari string in
      Remotion `inputProps` came back empty. An empty frame measures as zero
      width rather than as an error, so the fit happily produced coefficients
      from nothing. The list goes in a GENERATED module, the way
      `lyrics.generated.js` does, and it has to be written **before** the
      bundle is built or the composition holds the previous run's list.
    - **Do NOT short-sample the fit.** A one-character sample measures wider per
      character than the same character in a run, because a lone glyph carries
      its full side bearing. Fitting on them biased every coefficient upward --
      reintroducing the original bug through the calibration. And report
      leave-one-out error, not in-sample: a 3-coefficient model always looks
      perfect on its own training data.

    Coefficients are constrained to `>= 0`. Two of them fitted *negative*
    (`conj` -0.077em, `matra` -0.108em) because those classes are collinear
    with `cons` -- a conjunct always replaces a consonant -- and the solve was
    free to make one negative to pay for the other. It predicted its own
    training set to 0.0% and was 43% out one line away. There is deliberately
    **no separate conjunct coefficient**: a conjunct is counted as one
    consonant, which costs ~9% on a pure-conjunct line and removes the
    degeneracy entirely.

    Current numbers on Allare: `cons 0.6287em`, `matra 0`, `space 0.4470em`;
    **2.0% leave-one-out on the lines that wrap, 0 of 12 wrap/no-wrap
    disagreements.** `matra` being 0 is correct, not a degenerate fit -- a
    pre-base matra really is free in this font.

21. **`classifyText()` must look FORWARD FROM THE CONSONANT, not from the
    virama** (gotcha 21). `क्ष` is ka + virama + ssa and draws as one glyph. The
    conjunct rule started at the virama, so the leading consonant was counted
    on its own and the virama then began a second count: `क्ष` came out as TWO
    consonants, exactly the error the rule exists to prevent, and a calibration
    passed with it in place. The cell belongs to the ka, so the ka is where the
    test starts.

    The class ranges are `\u` escapes on purpose. Written as literal Devanagari
    in a regex the boundaries are invisible in a diff — and "space" was once
    `U+0020..U+207F`, which **contains the whole Devanagari block**, so every
    character classified as a space, one column of the design matrix was ever
    non-zero, and the fit came back singular with a message blaming the samples.
    `scripts/check_width_model.mjs` asserts disjointness, that nothing
    width-carrying falls into `other`, and that `widthEm()` is monotonic.

23. **A legacy font whose layout VERIFIES is not a legacy font whose LYRICS
    survive** (gotcha 23). This is the distinction that matters and the one
    that is easiest to miss, because everything upstream of it looks healthy.

    > The full write-up, the tool, and the Allare measurement live in the **font
    > repo** at `nepali-legacy-fonts/docs/SONG-CHECK.md`. It is summarised here
    > because the failure happens during a render in *this* repo, and an agent
    > working here should not have to go looking to find out.

    `nepali-legacy-fonts` reports a font as *usable* when every key in its
    layout reaches a real glyph in its `.ttf`. That is a statement about the
    font. It says nothing about whether the song's words can be written in that
    font's keys — and for Allare they cannot:

    ```
    15 of 35 lines (43%) contain a character with no key
    U+094D virama       x14     U+0901 candrabindu  x13
    16 distinct words affected
    ```

    Measured on AMS Manthan, the one font the font repo calls *proven*. The
    converter says so itself, once per affected line:

    ```
    !! not round-trip exact: 'फर्केर' -> 'fker'
    !! not round-trip exact: 'हो.. खोला वारि म कहिले' -> 'hea.. Kaealaa vaair ma kihlae'
    ```

    `फर्केर` becomes `फरकर` on screen — a **different word** — and the reason is
    worth being precise about, because it looks like a missing diacritic and is
    not: the virama is the instruction that *fuses* a conjunct, so dropping it
    splits one character into two letters. The candrabindu is the gentler
    failure — `सँगै` → `संगै` changes the spelling, usually not the word.

    **All 79 layouts fail this song**, confirmed across every layout rather than
    just the one: aNepali publishes neither character as a key, so no generated
    layout can contain them. No different legacy font helps.

    The render exits 0, the file is the right length, the plate is pure black,
    and `check_output.py` passes every check, because every check looks at the
    container, the timing or the pixels *behind* the text, and none of them look
    at the text.

    So before choosing a legacy font for a song, run the song check in the font
    repo — it exits non-zero, so it gates a render:

    ```
    py ..\nepali-legacy-fonts\scripts\check_song.py --font ams-manthan song.lrc
    ```

    A **Unicode font has no equivalent failure**: nothing is transcoded, so
    there is no layout that can be wrong. That is the whole argument for **Tier
    A** — the 58 Unicode faces — when anyone asks for a font that works without
    issue, and why "zero transcoding" beats "a nicer typeface" when the letters
    have to be right.

    Note also that a legacy font needs a different width model: the text handed
    to it is ASCII key sequences, so every character classifies as `space` and
    the per-class model collapses. It gets one measured number instead —
    `per code point` — see `widthEm()` in src/width-model.mjs.

25. **A calibration that measures the wrong font is worse than none, and it
    looks exactly like a good one** (gotcha 25). `WidthCalib` did not register
    the `--font-file` face, because the registration lived at the top of
    `LyricOverlay.jsx` and the calibration renders a *different composition* that
    does not import it. The stack fell through to Nirmala UI.

    The tell was in the numbers, and it was only noticed by looking:
    **Yantramanav Black came out bit-identical to Nirmala UI** — `cons 0.6287,
    matra 0, space 0.4470` for both, to four decimals. Two different typefaces
    cannot have the same measured advance.

    So:
    - every composition that draws text registers the font it was asked for;
    - the calibration **verifies** the face after preparing it, by reading the
      family name back out of `src/lyrics.generated.js` and failing if it is not
      the one asked for;
    - and the render log prints which table it used, with the coefficients, so a
      duplicate is visible without reading the JSON.

    The general rule: a measurement step that cannot report *what it measured* is
    a measurement step you have to take on faith, and this project has already
    been bitten three ways by that — a file that was never written, a font that
    was never loaded, and a layout that verified its own keys instead of the
    song's words.

26. **A comparison has to isolate the one variable it is comparing**
    (gotcha 26). The first contact sheet rendered the fifteen candidate faces
    exactly as a video render does: karaoke word animation, per-letter pop, a
    60px glow. Every row came out as a featureless white blob — the shirorekha
    bars of adjacent glyphs merged through the glow and the heavy display
    weights filled what was left. Fifteen different fonts, none of them
    comparable.

    `scripts/contact_sheet.mjs` now uses no word animation, no per-letter
    animation, a tight shadow and a size chosen to sit in the band. Same lesson
    as the width model: the point of a sheet is to see the one thing, so nothing
    else may be in it.

22. **A module-level throw beats a subtly worse video** (gotcha 22). `mix.js`
    asserts at import time that its presentation list alternates placements,
    including last-to-first, because the deck depends on it. Adding a ninth
    presentation with a repeated placement would otherwise produce a plan that
    stutters at every cycle seam with no error.

    Related, and found the hard way: the first version picked presentations
    with a **strided walk** and nudged colliding neighbours forward. That fixed
    the local stutter and broke the global guarantee -- the nudged slot was then
    never dealt, so `r-word` and `c-word` were missing from the entire 109-cue
    video with no error and no visible cause. A **shuffled deck** gives coverage
    and no-stutter by construction instead of by repair.

24. **Do not let an error handler print advice that hides the error**
    (gotcha 24). The `--mix-plan` catch block printed "the eight presentations
    are: ..." under whatever went wrong. For several turns that buried a real
    `Cannot access 'seed' before initialization` -- a temporal dead zone from
    moving the block above where `seed` is declared -- under a paragraph about
    presentation names, so the symptom looked like a bad `--mix-plan` and the
    fix looked like editing the plan.

    Two rules from that. An error handler must **print the error first and
    unconditionally**; advice goes after it and only when it applies. And
    anything referenced from a `catch` has to be declared **outside** the
    `try`: a `const` in the `try` is in its temporal dead zone in the `catch`,
    so the handler throws a `ReferenceError` while reporting the original
    problem.

27. **An absolutely positioned box with `left` set and `right: auto` is only as
    wide as the space to its right** (gotcha 27). The roam box is
    `left: x%; maxWidth: 56vw; transform: translate(-50%,-50%)`, so the actual
    wrapping width is `min(56vw, (100 - x)vw)` — at x = 66% that is 34vw, not
    56vw. A height prediction that assumed 56vw under-counted wrapped lines and
    a long Devanagari line at `--size-var 0.4` ran off the top of the frame at
    y = 16%. `src/roam.js` now clamps the anchor Y against the predicted block
    (per-word `sizeFor` scale, grapheme-floor widths, the x-dependent band) and
    shrinks only when it cannot fit the 4%-70% stage-safe band.
    `scripts/check_roam.mjs` asserts it.

## The shape of the roam audio bug, in one line

A component with **two** return paths will eventually have a side element in
only one of them, and the path that misses it is whichever one a later style
flag selects. `--mode roam` is the recommended style, so the broken path was
also the default one. When you add a branch here, diff it against the others
for anything that is not a style: `<Audio>`, a provider, a `<Sequence>`.

**That is now moot: there is ONE return path.** Placement became a per-cue
property when `mix` arrived, because `mix` needs a per-cue placement and adding
it to a fourth and fifth copy of the same JSX was four more chances to leave
something out of one of them. If you add a placement, add it to `geometry()` in
`LyricOverlay.jsx` — there is nowhere else it can go wrong.

## Measuring video: traps that produce confidently wrong numbers

Both of these produced numbers that looked reasonable and were wrong. Check
before trusting any figure about a render.

- **`cropdetect` with `reset=0` accumulates — it is a UNION, not per frame.**
  `crop=…` is the running bounding box of everything seen so far, not the
  current frame. It answers "what area does text ever occupy in this file",
  which is useful, but reading it as a per-frame margin is wrong. It briefly
  suggested 97.5% of frames touched a screen edge; that number was an artefact
  of the union and of a render that predated the roam fix (`633b82b`).
  Drop `reset=0` for per-frame boxes — it is then far slower.
- **Pick a timestamp inside a cue, not near its end.** A cue is short; sampling
  0.3 s after its last word gives a blank frame, and it looks like "no text
  here". Scan a range first (cropdetect or a few `lit px` samples) to find where
  the text actually is.

## Shell/CLI traps on this machine (Windows, PowerShell)

- **PowerShell reports successful `git`/`gh` as `NativeCommandError` with exit
  code 1.** It prints git's stderr as an error record. Judge by the output
  lines (`633b82b..8794c33  main -> main`), never by `$LASTEXITCODE`.
- **Inline JSON in a command line breaks.** `--props='{"background":"transparent"}'`
  fails with a JSON parse error. Write the props to a file and pass
  `--props=path.json` (a BOM breaks it too — write it with Python or
  `Set-Content -Encoding UTF8` and verify).
- **Unescaped `|` inside a PowerShell `Select-String -Pattern`** is read as a
  pipeline and floods the output with parameter errors.
- **`render.mjs --frames N` does not limit the render** — it renders the whole
  composition. For a single frame use `npx remotion still`.
- **ffmpeg's `color=c=black@0.0` does not produce an alpha channel.** To build
  a real transparent test image, write a PNG with Pillow instead.

## Render state

**Proven and current** — `out/Allare letter.mp4`, 6.4 MiB, 417s, 1920x1080@30,
h264, pure black, no audio, Abhinav, roam + word-by-word karaoke + per-letter
pop. Verified: 109 cues, conjuncts and matras intact, shirorekha continuous at
the capped size, text stays inside frame. This is the reference output for the
current house style.

`out/Allare wordanim.mp4` (6.1 MiB) is the same without the letter layer.

**Delivered deliverables, all needing replacement:**

| File | Problem |
|---|---|
| `Final\Allare\Allare - Text Only.mov` | 3.2 GB ProRes. Fonts correct (35/35 lines round-tripped). Re-render as mp4. |
| `Final\Ritu\Ritu - Text Only.mp4` | **Verified wrong text**: at t=145 s it shows text matching no cue in `Ritu.lrc`. Our render correctly shows `सजिलै माया पाउन,` (the cue at 144.17 s). |
| `Final\Kali Kali\Kali Kali - Text Only.mp4` | User reports wrong fonts. **Not independently verified.** |

**Never delivered through `--legacy-font`:** Kali Kali, Ritu. Allare is the only
song proven end to end. Run `--report-only` and inspect a frame before shipping
either.

**Not yet implemented** (all measured, see `docs/REFERENCE.md`): a white halo on
*every* line (`glow` is one style in the pool, so most lines keep the default
dark shadow). Head/tail title cards exist behind `--title-card` /
`--title-card-outro` (now with grapheme stagger + light sweep). Wrapping to two
lines already happens naturally via `maxWidth: 60vw` in roam mode — measured 2
lit bands on Allare's longest cue.

**Animated backgrounds** (`--bg auto`, default off) landed via
`src/background.js` + `src/Background.jsx`: six seeded styles shuffled across
blocks. Verified in this workspace by a preview render + per-style 1920x1080
stills: corner sum(RGB) = 0 on all six, text stays legible.

**Next up:** beat sync, via the `wordTimings(cue, { anchors })` seam.

## Hygiene

- Never commit `out/` (GB-scale ProRes), `demo/`, `public/`, or
  `src/lyrics.generated.js`.
- Console output in render.mjs is ASCII-only on purpose (Windows mojibake).
