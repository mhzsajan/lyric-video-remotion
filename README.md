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
the `^` (cmd) or `\` (bash) line continuations):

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

`--mix-block <n>` = cues per presentation (default 8, minimum 4). A
presentation is a placement plus word- or phrase-level timing.
`--mix-plan "0-7:h-word,8-15:v-phrase,16+:*"` pins presentations for chosen
cues (0-based indices).

### How words animate

- `--word-anim auto` - a different move for every word (bounce, glow, flip,
  jelly, slide, karaoke, fill, ...), never the same one twice in a row inside a
  line.
- `--word-anim karaoke` - the classic follow-along highlight.
- `--letter-anim auto` - each word gets its own letter move.
- `--letter-anim decrypt` - letters scramble and decode into place.
- `--letter-var 0.03` - small per-letter size variation (capped, because
  Nepali's headline bar is continuous across a word).
- `--size-mode word --size-var 0.4` - some words big, some small.

### Colors and sizes

- `--color palette` - occasional accent colors from the fixed palette;
  `--color "#FFFFFF"` - one fixed color. `--color hue` is accepted but
  currently draws from the same palette.
- `--size 104` - base text size in pixels.
- `--bpm 85` - the song's tempo. When given, the motion follows the beat.
- `--background "#000000"` - frame background (default black for mp4,
  transparent for mov; white also works).
- `--shadow "<css>"` - the glow/halo around text.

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
| `--style <name>` | Pin every line to one animation: fade, rise, pop, slide-left, slide-right, typewriter, blur-in, zoom-through, glow. |
| `--batch <dir>` | Render every audio file in a folder that has a matching `.lrc` (same base name). |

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
