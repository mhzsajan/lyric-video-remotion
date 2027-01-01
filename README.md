# Lyric Overlay (Remotion)

**What this is:** a small tool that turns a song and its lyrics into a
**lyric video** - the kind where the words of the song appear on screen as
they are sung, with animation.

You give it two files on the command line:

1. the song (`song.mp3`),
2. a lyrics file that says when each line **starts** (`song.remotion_start.lrc`),

plus a companion file beside the lyrics that says when each line **ends**
(`song.remotion_end.lrc`) - optional, but without it the ends are estimated
from the next line's start.

It gives you back a video file (`mp4`) with the lyrics animated on a black
background, exactly in sync with the song.

The video is made to be played on stage: you put it on top of your camera
picture in Videosync2 (Ableton) and set the layer blend to **Add** or
**Screen**. The black background disappears and only the glowing text remains
over the performer.

---

## What you get

- **1920x1080, 30 frames per second, H.264 mp4** by default (`--fps` and
  `--format` change the frame rate and container).
- White text on pure black (by default - colors and backgrounds are options).
- The audio is included by default (`--no-audio` leaves it out - recommended
  for a stage overlay, because the sound comes from Ableton anyway).
- When you pick a font, its name is added to the file name, e.g.
  `Kancho Maya.lyric.v24 [Rajdhani-Bold].mp4`.

> **Why black?** mp4 files cannot carry transparency. The trick is that black
> is invisible when the layer is blended with Add or Screen, so the text appears
> to float. If your player cannot blend layers, `--format mov` writes a real
> transparent ProRes file instead - but it is about 3 GB per song.

---

## What you need

| Need | Details |
|---|---|
| Node.js 16+ | Anything recent works (tested on 24.x). |
| Python 3 | Only for the legacy font path (`--legacy-font` / `--font-slug`) and `--loudness`. Not needed for a normal render. |
| The fonts repo | Fonts live in a separate repo, [`nepali-legacy-fonts`](https://github.com/mhzsajan/nepali-legacy-fonts). See [Fonts](#fonts) below. |
| ffmpeg / pillow / fonttools | Only for the helper scripts in `scripts/`, not for rendering. |

Install once:

```bash
npm install
```

---

## The fastest way to make one

One command, on a single line (this runs in PowerShell, which does not accept
the `^` (cmd) or `\` (bash) line continuations).

The redesigned look is a named preset (`--look editorial`, alias
`--look redesign`). It bundles the editorial typography, strong ease-out,
spring settles, all six shuffled backgrounds and both title cards; any
explicit flag still overrides it:

```bash
node render.mjs "song.mp3" "song.remotion_start.lrc" --font-file "C:/fonts/Yantramanav-Black.ttf" --bpm 85 --look editorial --out "out/song.mp4"
```

Without a look, the original house style is still one command too:

```bash
node render.mjs "song.mp3" "song.remotion_start.lrc" --font-file "C:/fonts/Yantramanav-Black.ttf" --size 104 --mode mix --word-anim auto --letter-anim auto --color palette --bpm 85 --no-audio --length 299.37 --out "out/song.mp4"
```

Run it from the repo folder. Notes:

- Without `--out`, the file lands in `out/` named after the song (`.mp4`, or
  `.mov` with `--format mov`).
- **Pass `--length` with `--no-audio`.** Without audio in the video
  there is nothing to measure the length from, so it would guess from the last
  lyric - and the last lyric can end a minute before the song does.
- **`--font-file` is the safe default.** It uses the font exactly as it is: no
  layout, no conversion, nothing that can go wrong. `--font "Nirmala UI"` also
  works if that font is installed.
- The end timings are read automatically from `song.remotion_end.lrc` next to
  the start file (older exports use `song.ends.txt`; both are found), or pass
  `--ends <file>`.

---

## Check before you render

Rendering takes minutes; these take seconds.

```bash
# what lines are in the file, when do they start/end
node render.mjs "song.mp3" "song.remotion_start.lrc" --report-only

# preflight: check the timings, then exit
node render.mjs "song.mp3" "song.remotion_start.lrc" --check

# fast, small preview video - check the timing before committing
node render.mjs "song.mp3" "song.remotion_start.lrc" --preview --no-audio --length 299.37
```

`--preview` renders at quarter size and 15 fps - fast, but not the deliverable.

`--prepare-only` writes the props and tells you the exact command to render a
single still frame - the cheapest way to check one moment.

---

## How the timing works

- **The start file says when each line begins.** That is the only timing a
  normal `.lrc` has.
- **The end file says when each line ends.** That is what makes words disappear
  exactly on time instead of waiting for the next line to begin.
- **Words inside a line** are spread across the line's time span by how many
  characters each word has (trailing punctuation does not count), so each word
  lights up roughly when it is sung.
- **End timing is exact** (except in `stack` mode, where a sung line stays
  until its stanza ends): when a line's time is up, its words are cut - no slow
  fade that runs late.

If an ends file is present but it cannot time every cue, the render refuses
instead of quietly producing a bad video. `--allow-stale-ends` overrides that.

---

## Choosing the look

Every look is a flag on the command. Most of them are printed by running
`node render.mjs` with no arguments. The main ones:

### Where the text goes (`--mode`)

| Mode | What it does |
|---|---|
| `center` (default) | Lines in the middle, the old line drifting away. |
| `roam` | Each line appears at its own random spot - the classic lyric video look. |
| `horizontal` | One left-aligned band; lines stack downward. Good with karaoke. |
| `vertical` | One narrow centered column. |
| `mix` | A shuffled plan of horizontal / vertical / center / roam, word or phrase at a time (see `--mix-block` / `--mix-plan`). |
| `stack` | A stanza's lines pile up from the top of the screen downward (up to 4 lines). |

In `roam`, the seeded anchor is x 28-72%, y 16-40%, and the block is vertically
clamped against its predicted wrapped height so it always stays inside the
stage-safe 4%-70% band (it shrinks only if a block could not fit there at all —
see `src/roam.js`).

`--mix-block <n>` = cues per presentation (default 8, minimum 4). A
presentation is a placement plus word- or phrase-level timing.
`--mix-plan "0-7:h-word,8-15:v-phrase,16+:*"` pins presentations for chosen
cues (0-based indices).

### How words animate

- `--word-anim auto` - a different move for every word (bounce, glow, flip,
  jelly, slide, karaoke, fill, ...; with `--ui-motion` / `--look editorial`
  also shiny, blur-up, echo, depth, gradient, fuzzy), never the same one twice
  in a row inside a line.
- `--word-anim karaoke` - the classic follow-along highlight.
- `--word-anim shiny` - a light sweep across the glyphs (paint-only).
- `--word-anim gradient` - a warm highlight band travelling across the glyphs.
- `--word-anim echo` / `depth` - React Bits-style trailing echoes / stacked depth.
- `--word-anim blur-up` - blur + rise + fade entrance.
- `--word-anim fuzzy` - brief unstable jitter resolving to sharp.
- `--word-anim sharpen` - blur fades away into focus (FlowToken blurAndSharpen).
- `--word-anim highlight` - warm amber flash that settles to white (paint-only highlight).
- `--word-anim morph` - scale/blur/fade settle (Torph classic morph, spring-aware).
- `--letter-anim auto` - each word gets its own letter move.
- `--letter-anim decrypt` - letters scramble and decode into place.
- `--letter-anim splitflap` / `fold` / `roll` / `typewriter` - split-flap glyph clatter / top-hinge fold / cube roll / typing with a blinking caret.
- `--upcoming-dim 0.14` - show not-yet-sung words dimly so the line reads as it
  fills in (editorial look; default 0 = hidden).
- `--letter-var 0.03` - small per-letter size variation (capped, because
  Nepali's headline bar is continuous across a word).
- `--size-mode word --size-var 0.4` - some words big, some small.
- `--ease strong-out` - entrance easing curve (`out` is the original cubic
  ease-out; also `out-expo`, `out-back`, `in-out-cubic`).
- `--style outline` - outline first, then fill in (plus the other 18 line
  styles; `--style` pins one for the whole song).

### Colors and sizes

- `--color palette` - occasional accent colors from the fixed palette;
  `--color "#FFFFFF"` - one fixed color. `--color hue` is accepted but
  currently draws from the same palette.
- `--size 104` - base text size in pixels.
- `--bpm 85` - the song's tempo. When given, the motion follows the beat.
- `--background "#000000"` - frame background (default black for mp4,
  transparent for mov; white also works).
- `--shadow "<css>"` - the glow/halo around text.
- `--bg auto` - animated background layer (see "Animated backgrounds" below).
  Also `--bg grid|dots|stars|aurora|beams|waves` to pin one style,
  `--bg-block <n>` (default 8), `--bg-intensity <n>` (default 0.15, max 0.5),
  `--bg-color auto|#rrggbb`.
- `--ease strong-out` - entrance easing (`out` is the default; also `out-expo`,
  `out-back`, `in-out-cubic`).
- `--look editorial` - the redesign preset (alias `redesign`); `--look house`
  is the original design-guide baseline. Explicit flags override the look.
- `--spring` - damped-spring settling for bounce/pop/jelly/squash (on in the
  editorial look).

### Other useful flags

| Flag | What it does |
|---|---|
| `--gpu` | Use the GPU for the final mp4 encode and rasterizing when possible (falls back to software; `--gl swiftshader` if ANGLE fails). |
| `--fps <n>` | Output frame rate (default 30 for mp4, 60 for mov, 15 for `--preview`). |
| `--offset <seconds>` | Where the first beat falls, for `--bpm`. |
| `--loudness` | Measure the song so accents follow the loudest words and intensity follows sections (needs Python 3). |
| `--position <pos>` | `top`, `center` or `bottom` - start of the horizontal/vertical bands (default `center`; `top` moves them from 36% to 16%). |
| `--seed <text>` | Changes the random choices; the same seed gives the same video (default: the song title). |
| `--title-card` / `--title-card-outro` | Show the song title (and band) from the `.lrc` at the start / repeat it at the end. |
| `--format <mp4\|mov>` | `mp4` (default, black plate) or `mov` (ProRes 4444 with real alpha). |
| `--style <name>` | Pin every line to one animation: fade, rise, pop, slide-left, slide-right, typewriter, blur-in, zoom-through, glow, bounce, swing, flip, drop, squash, spin, wave, float, mask, outline. |
| `--look <name>` | Named preset bundle: `house` (original baseline) or `editorial` (redesign, alias `redesign`). |
| `--spring` | Use damped-spring settling for bounce/pop/jelly/squash (on in `editorial`). |
| `--ui-motion` | Enable the UI-library-inspired redesign behaviours (extended auto pools, one entrance per container, hand-drawn underline, animated title card, outline in the auto style pool). On in `editorial`; off by default so previous renders are unchanged. |
| `--upcoming-dim <n>` | Opacity of words not sung yet, 0..0.5 (default 0 = hidden; `editorial` uses 0.14). |
| `--batch <dir>` | Render every audio file in a folder that has a matching `.lrc` (same base name). |

---

## Redesign look (`--look editorial`)

Built from the motion & anti-slop rules in the open design-skill repos
(`emilkowalski/skills`, `pbakaus/impeccable`, `prathameshagrawal/design-anti-slop`,
`LeoStehlik/no-slop-ui`, `agshinrajabov/no-slop-design`, `Nutlope/hallmark`,
`flohoeller/affectui`) and applied to the renderer's primitives. Full notes,
source mapping, gating and verification: [`docs/UI-MOTION.md`](docs/UI-MOTION.md).
The redesign behaviours are opt-in via `--look editorial` (which sets
`--ui-motion`) or `--ui-motion` alone; without either, the previous pipeline
renders as before. It sets:

| Option | Value | Why |
|---|---|---|
| `--size` | `124` | Reference line height is ~1.20-1.29x the old 104; 124 sits in the measured 125-134 band. |
| `--size-var` | `0.32` | Strong size contrast (hierarchy) without oversized words forcing extra wraps. |
| `--ease` | `strong-out` | `cubic-bezier(0.23, 1, 0.32, 1)` — the recommended strong ease-out for entrances instead of generic cubic. |
| `--spring` | on | Bounce/pop/jelly/squash settle on a damped spring: critically damped by default, damping ~0.45-0.65 only for the playful moves. |
| `--bg` | `auto` (block 8, intensity 0.14) | Seeded shuffled deck of all six backgrounds, masked to pure black at the corners. |
| `--mode`, `--mix-block` | `mix`, `4` | Same placement planning as the house style. |
| `--word-anim`, `--letter-anim` | `auto`, `auto` | Different move per word/letter, never the same twice in a row in a line. |
| `--letter-var` | `0.03` | The measured shirorekha cap. |
| `--upcoming-dim` | `0.14` | Magic UI `TextReveal` idea: not-yet-sung words sit dimly so the line reads as it fills in. |
| `--color` | `palette` | Sparse red/blue word accents and ≤2-colour letter runs. |
| `--title-card`, `--title-card-outro` | both on | Title card shows the grapheme stagger + light sweep, and repeats at the end. |

Two motion fixes ship with this look and apply to ordinary renders too:

- **One entrance per container** (from `emilkowalski/skills` `choreograph`): when
  the words animate themselves (`--word-anim` not `off`), the line container
  only cross-fades instead of also applying a line-level transform. Phrase
  presentations and a pinned `--style` keep the full line animation.
- **Outgoing centre lines no longer jump**: the previous line's exit now
  composes with the centre placement's `translateY(-50%)` instead of replacing
  it (which made the fading line drop by half its height).

Also fixed in this release: the companion ends file (`song.remotion_end.lrc`)
is now passed through `src/lyrics.generated.js` as `ENDS_TEXT` into
`Root.jsx`'s `parseLrc(LRC_TEXT, ENDS_TEXT)`. Before, it was only used for the
console report while the video fell back to estimated ends. `scripts/check_ends_wiring.mjs`
pins the chain.

---

## Animated backgrounds (optional, off by default)

The mp4 has a **pure black plate** because Videosync2 keys it with Add/Screen.
A background is therefore *sparse light on black*, never an opaque panel:
lines, dots, soft gradients and thin waves that fade to exactly `#000000`
before the frame corners (so the plate stays keyable). Everything is a pure
function of the frame number and seeded from the song title, so the same song
always renders the same video.

| Style | Look | Playback |
|---|---|---|
| `grid` | slow drifting fine line grid with a soft center glow | CSS gradients |
| `dots` | seeded dot field twinkling on the beat | up to 63 spans |
| `stars` | drifting stars + an occasional shooting star every 5-8 s | up to 71 spans + meteor |
| `aurora` | 3-4 soft warm radial glow blobs drifting slowly | CSS gradients |
| `beams` | 2-4 thin light beams sweeping from the top | CSS gradients |
| `waves` | 4-6 thin drifting sine lines | SVG polylines |
| `auto` | a seeded shuffled deck of **all six** across blocks of `--bg-block` cues (default 8), neighbours never repeat | — |

```bash
# randomized backgrounds, all six styles in a seeded shuffled deck:
node render.mjs "song.mp3" "song.remotion_start.lrc" --bg auto --bg-block 8 \
  --bg-intensity 0.15 --ease strong-out --word-anim auto --letter-anim auto \
  --no-audio --length 299.37 --out "out/song.mp4"
```

Notes:
- `--bg` defaults to `none`, so existing renders are unchanged.
- Below `--bg-intensity` ~0.1 the layer is nearly invisible; above ~0.3 it
  starts to compete with the lyrics. The range is clamped to `0..0.5`.
- `--bpm` / `--offset` make the twinkle/pulse land on the beat; `--loudness`
  makes the background breathe with the section's RMS loudness.
- Warm accents are sparse (mostly white) and come from the fixed palette — no
  green. Pass `--bg-color "#FFB300"` to force one color.
- Background styles change per block of cues in `auto`, so a style is held long
  enough to read instead of flickering line to line.
- The title card (`--title-card` / `--title-card-outro`) now animates per
  grapheme with a light sweep; word underlines draw on like a hand-drawn
  stroke. Both are frame-driven and paint-only (Devanagari-safe).

---

## Fonts

Fonts are a **separate repository**:
[`nepali-legacy-fonts`](https://github.com/mhzsajan/nepali-legacy-fonts). It has
214 fonts, their key layouts, and a checker that tells you whether a font can
write a given song.

- **Tier A = 58 Unicode fonts = zero risk.** They are Devanagari fonts in the
  normal modern format. Use these unless you have a reason not to.
- Older "Preeti-style" fonts (Tier B/C) need conversion of the lyrics - the
  legacy path - and some of them cannot draw certain characters.
- For a legacy font, prefer `--font-slug <slug>`: it loads the font *and* its
  checked layout from the fonts repo (`--fonts-repo <dir>` if it is not a
  sibling folder).
- `--legacy-font <ttf>` is the manual version (needs Python 3 and `npttf2utf`);
  without `--layout-file` it falls back to Preeti and can render wrong letters
  with no error.
- Use `--font-file "C:/path/Font.ttf"` to use any font file directly.

Details: [`docs/FONTS.md`](docs/FONTS.md).

---

## If something goes wrong

| Symptom | Likely cause / fix |
|---|---|
| Overlay ends too early | `--no-audio` without `--length`. Pass the real song length. |
| Words stay too long / cut late | End timings missing. Check `song.remotion_end.lrc` next to the start file, or pass `--ends`. |
| Text looks wrong / mixed letters | The font does not cover a character - pick a Tier A font. |
| Nothing visible over the camera | Layer blend is not Add/Screen, or the background is not black. |
| Render fails on a font | Try `--font-file` instead of `--font`, or another font. |
| Black plate shows as grey | The player is not doing Add/Screen blend, or the file was re-encoded badly. |

---

## Docs and project knowledge

| File | What is in it |
|---|---|
| [`docs/DESIGN-GUIDE.md`](docs/DESIGN-GUIDE.md) | Everything learned about making these videos look good: rules, colors, motion, measurements from the reference video, roadmap. **Read this before restyling.** |
| [`docs/UI-MOTION.md`](docs/UI-MOTION.md) | The UI-library-inspired motion kit and editorial redesign: sources, rules extracted, flags, gating, files, verification. |
| [`docs/FONTS.md`](docs/FONTS.md) | Font details and the legacy-font path. |
| [`docs/PLAYBOOK.md`](docs/PLAYBOOK.md) | Why Remotion, performance findings, animation guidance, Remotion traps. |
| [`docs/REFERENCE.md`](docs/REFERENCE.md) | Reference video measurements. |
| [`AGENTS.md`](AGENTS.md) | Orientation for AI agents continuing work. |

---

## नेपालीमा छोटो

यो एउटा tool हो जसले **गीत र यसको lyrics** बाट एउटा lyric video बनाउँछ:

- तपाईंले दिनुहुने: गीतको mp3 र lyrics को start file।
- end file (`song.remotion_end.lrc`) सँगै राख्दा शब्दहरू ठ्याक्कै समयमा हट्छन्; नभए अनुमान गरिन्छ।
- आउटपुट: कालो background मा सेतो अक्षरहरू भएको mp4 (1920x1080, 30fps)।
- Stage मा: Videosync2 मा layer blend **Add** वा **Screen** राख्दा कालो हराएर अक्षर मात्र देखिन्छ।
- Stage का लागि `--no-audio` प्रयोग गर्दा `--length <सेकेन्ड>` पनि दिनुहोस्, नभए भिडियो गीत सकिनु अगावै सकिन सक्छ।
- शब्दहरू ठ्याक्कै समयमा आउँछन् र समयमा नै हट्छन् (end timing सटीक)।
- Fonts अर्को repo (`nepali-legacy-fonts`) मा छन् - Tier A (Unicode) fonts सुरक्षित हुन्छन्।
- थप जानकारी र design नियमहरू `docs/DESIGN-GUIDE.md` मा छ।
