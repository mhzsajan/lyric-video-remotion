# UI-MOTION.md — UI-library-inspired lyric motion (experimental, opt-in)

**Status:** experimental, **opt-in**, held for further development.
Default renders behave as before; the redesign is enabled with `--ui-motion`
or `--look editorial` (alias `--look redesign`). See section 4 for the exact
gating and the small list of universal bug fixes.

Last updated: 2026-12-30.

---

## 1. The sources (shared links)

All of these are about **web UI animation and design taste**, not video
animation. They are used as a vocabulary and a rule set; none of the libraries
are imported into this repo.

| Link | What it actually is | What was taken |
|---|---|---|
| `https://x.com/halfxai/status/2137719526162858209` | Chinese post: 8 free open-source UI animation libraries — Liquid Glass React, Motion, NumberFlow, dnd-kit, Animate UI, React Bits, Magic UI, Bézier Easing | Text animation mechanics, strong ease-out curves, spring settling |
| `https://x.com/aymenpursue/status/2137866272474050893` | "No more AI slop" — 10 design/motion repos: affectui, design-anti-slop, impeccable, ui-ux-pro-max-skill, taste-skill, no-slop-ui, anthropics/skills, no-slop-design, hallmark, emilkowalski/skills | Motion polish rules, choreography rules, anti-slop visual constraints, typographic hierarchy |
| `https://x.com/maxinspo/status/2137854867913818434` | English version of the first list (9 items, includes affectUI) | Same as above |
| `https://x.com/alexpursue/status/2137941809586389393` | The same anti-slop 10-repo list again | Same as above |
| `https://www.scrolltide.co/components` | Scrolltide — a paid catalogue of 198 prompt-generated animated React UI components (Card 71, Button 40, Input 27, 3D 27, Navigation 16, Loader 8, Background 6, Text 3) | Only the text ideas (`Merci` per-grapheme reveals, `Pollen`, `Shear`); most of it is pointer/drag/hover-driven web UI |
| `https://x.com/Ethanm876/status/2137854003677663562` | "If the pages Muse builds for you still look off, feed it these 11 sites" — 11 web design reference galleries/tools listed in section 8 | Site-by-site triage in section 8; the one reusable motion source is motionin.design (`roll` letter anim added) and affectUI's Motion page |
| `https://x.com/awe0_io/status/2138540059800547777` | Chinese post: "If you want text on a web page to move, look at these 8 open-source libraries" — FlowToken, Torph, Rough Notation, React Text Transition, LineHoverStyles, OnScrollTypographyAnimations, ScrollBlurTypography, TypewriterJS | Library-by-library triage in section 9; adapted `sharpen`, `highlight`, `morph`, letter `typewriter` |

**What cannot transfer literally:** pointer, hover, drag, scroll, focus,
responsive layout, `backdrop-filter` refraction over live content, and
WebGL/rAF animation loops. A rendered video has no pointer, no scroll, no live
backdrop, and must be a pure function of the frame number.

---

## 2. Rules extracted and how they landed

| Source repo | Rule | Implementation here |
|---|---|---|
| `emilkowalski/skills` (`emil-design-eng`) | Use ease-out for entrances, never ease-in; strong curve `cubic-bezier(0.23, 1, 0.32, 1)`; never `scale(0)`; transform/opacity first; name properties | `src/easing.js` → `EASINGS["strong-out"]`; `--ease` flag; existing entrances already avoid scale(0) (min 0.68–0.9) |
| `emilkowalski/skills` (`emil-design-eng`) | 30–80 ms stagger; vary treatment by importance; decoration fades only | Per-word timings already come from `src/word-timing.js`; background is a fade/drift layer only |
| `emilkowalski/skills` (`choreograph`) | **One entrance per container**: don't animate a parent and stagger its children | `wordsLead` in `renderCue()` → when words animate themselves and `--ui-motion` is on, the line wrapper uses `fade` only |
| `emilkowalski/skills` (`apple-design`) | Springs: critically damped (`damping = 1.0`) by default, bounce only for playful/momentum motion | `springOut()` in `src/easing.js`; `--spring` / editorial look: damping 1.0 by default, 0.45–0.65 on bounce/jelly/squash |
| `pbakaus/impeccable` (`reference/animate.md`) | One authored focal sequence; motion must explain state; transform/opacity first; bounded blur/shadow | Word layer is the focal motion; `shiny`/`gradient`/`echo`/`depth` are paint-only; blur bounded ≤ 8 px |
| `prathameshagrawal/design-anti-slop` | V2: typographic hierarchy; V3: no gradient-filled heavy headline; V7: no random decorative gradient blobs; V8: no glass by default | Editorial look raises size to 124 with 0.32 variation; `gradient`/`shiny` are occasional word accents, never the whole line; `aurora` is low-alpha and loudness-aware; no glass material |
| `LeoStehlik/no-slop-ui`, `agshinrajabov/no-slop-design`, `Nutlope/hallmark` | Restraint, clear hierarchy, deliberate hierarchy | Editorial look: white first, sparse red/blue accents, one accent word per some lines |
| `DavidHDev/react-bits` | Text animation mechanics | `shiny` (ShinyText), `gradient` (GradientText), `echo` (EchoText), `depth` (DepthText), `fuzzy` (FuzzyText), `blur-up` (BlurText), `splitflap` (SplitFlapText), `fold` (FoldText), `outline` line style (StrokeText) |
| `magicuidesign/magicui` | Text animation mechanics | `shiny` (AnimatedShinyText), `gradient` (AnimatedGradientText), `blur-up` (BlurFade), `--upcoming-dim` (TextReveal), hand-drawn underline (Highlighter / rough-notation idea), `splitflap` (inspired by SplitFlapText-style glyph clatter) |
| `flohoeller/affectui` | `motion/grid-background.tsx` | `grid` background style (drifting 1px grid, radial edge fade) |
| `motionin.design` (via the Ethanm876 list) | Letter dice-roll titles (`Spring`, `Aster`), letter cascade with blur/scale/y (`Crema`, `Loupe`), split-flap caption (`Departures`), focus lens with size-only falloff and no blur (`Benchmark`), critically damped zero-bounce springs (`Revolver`), spring pose morphs (`Formation`, `Hardback`) | New letter anim `roll`; the rest map to existing `blur-up`, `fuzzy`, `splitflap`, `springOut`, and are listed as open work |
| `gre/bezier-easing` | Cubic-bezier easing solver | `cubicBezier()` in `src/easing.js` (no dependency) |
| `motiondivision/motion` | Spring & layout transitions | Concept only; `springOut()` is closed-form and frame-deterministic (no `motion` runtime added) |

---

## 3. What was built

### 3.1 Animated background layer (`--bg`)

`src/background.js` (pure plan + per-frame state) and `src/Background.jsx`
(renderer).

| Style | Source mechanic | Playback |
|---|---|---|
| `grid` | affectUI Grid Background, Magic UI Grid Pattern | CSS gradients — 1px lines, 56–84 px cell, diagonal drift, center glow |
| `dots` | React Bits DotGrid/DotField, Magic UI Dot Pattern/Flickering Grid | 40–63 spans, twinkle + beat pulse |
| `stars` | React Bits Particles, Magic UI Meteors | 48–71 stars drifting + one shooting star every 5–8 s |
| `aurora` | React Bits SoftAurora/Aurora, Magic UI Light Rays | 3–4 radial-gradient blobs, no blur filter, warm palette |
| `beams` | React Bits Beams/SideRays/LightPillar, Magic UI Animated Beam | 2–4 thin gradient beams sweeping from the top |
| `waves` | React Bits Waves/LineWaves/FloatingLines | 4–6 SVG sine polylines |
| `auto` | seeded shuffled deck of **all six** | one style per block of `--bg-block` cues (default 8); neighbours never repeat; every style appears before any repeats |

Options: `--bg none|auto|grid|dots|stars|aurora|beams|waves` (default `none`),
`--bg-block <n>` (default 8), `--bg-intensity <0..0.5>` (default 0.15),
`--bg-color auto|#rrggbb`.

Add/Screen safety (see `AGENTS.md` gotcha and section 5 below): every style is
sparse light on `#000000`; `EDGE_MASK` (`radial-gradient(ellipse 62% 62% at
50% 42%, #000 32%, rgba(0,0,0,0) 100%)`) is fully transparent before the
corners, so `scripts/check_output.py`'s corner purity check still passes.
Supported by the "both return paths" rule: the layer renders in the
`idx < 0` early return (title card / intro) and the main return.

### 3.2 Word animations

| Mode | Source idea | Mechanism |
|---|---|---|
| `shiny` | React Bits ShinyText, Magic UI AnimatedShinyText | gradient sweep clipped to glyphs |
| `gradient` | React Bits GradientText, Magic UI AnimatedGradientText | moving white/amber band clipped to glyphs |
| `echo` | React Bits EchoText | trailing glyph copies via layered `text-shadow` |
| `depth` | React Bits DepthText | stacked offset `text-shadow` extrusion |
| `fuzzy` | React Bits FuzzyText | brief unstable opacity/blur/translate resolving to sharp |
| `blur-up` | React Bits BlurText, Magic UI BlurFade | blur + rise + fade entrance |
| `sharpen` | FlowToken `blurAndSharpen` | blur 5px → 0 with fade in, no translate (reads as focus, not arrival) |
| `highlight` | FlowToken `highlight` / rough-notation highlight | glyph flashes warm amber and settles to white with a decaying warm glow — no solid box behind the text (that would glow as a rectangle under Add/Screen) |
| `morph` | Torph classic morph | settles from scale 0.94 + blur 6px + fade; uses the damped spring when `--spring` is on |

All are paint-first and Devanagari-safe (no per-letter size change, no
letter-spacing). `echo`, `depth`, `fuzzy`, `shiny`, `gradient`, `sharpen`,
`highlight` and `morph` are in the **UI-motion auto pool only**.

### 3.3 Letter animations

| Mode | Source idea | Mechanism |
|---|---|---|
| `splitflap` | React Bits SplitFlapText | clatters through Devanagari glyphs, settles left→right with vertical squash |
| `fold` | React Bits FoldText | brief top-hinge `rotateX` unfold; kept small and short because of the shirorekha |
| `roll` | motionin.design `Spring` / `Aster` | cube-roll `rotateX` from -90° at the bottom hinge with a soft overshoot; brief and small |
| `typewriter` | TypewriterJS | graphemes appear left to right at a fixed rate with a blinking caret riding the last one; untyped letters hold their space (opacity 0) so the word never reflows |

All four are in the **UI-motion auto pool only**; `decrypt` was already there.

### 3.4 Line style

| Mode | Source idea | Mechanism |
|---|---|---|
| `outline` | React Bits StrokeText | solid stroke from the start; fill fades from transparent to the line's colour |

Available with `--style outline` always; joins the automatic style pool only
with `--ui-motion` / `--look editorial`.

### 3.5 Other polish

- **`--upcoming-dim <0..0.5>`** (default 0, editorial 0.14): Magic UI
  `TextReveal` idea — words that are not sung yet render dimly in place instead
  of being hidden, so the line is readable as it fills in.
- **Hand-drawn SVG underline** (Magic UI `Highlighter` / rough-notation idea):
  three seeded wobble paths, drawn on via `stroke-dashoffset` with the word's
  arrival, replacing the flat 2px bar when `--ui-motion` is on.
- **Title card** (`src/TitleCard.jsx`): with `--ui-motion`, the title reveals
  grapheme by grapheme (grapheme-safe, so conjuncts/matras survive) with a
  travelling light highlight; without it, the original fade + rise.
- **Spring settle** (`--spring`): `springOut(t, response, damping)` in
  `src/easing.js`; used by bounce/pulse/jelly/squash/rubber word modes and
  bounce/pop/squash line styles.
- **Easing** (`--ease`): `out` (original cubic ease-out, default),
  `strong-out` (`cubic-bezier(0.23, 1, 0.32, 1)`), `out-expo`, `out-back`,
  `in-out-cubic`.
- **Named looks** (`src/looks.js`): `house` (original baseline) and
  `editorial` (alias `redesign`). Explicit CLI flags always override a look.

---

## 4. Gating and backward compatibility

### Opt-in behind `--ui-motion` or `--look editorial`

- extended auto word/letter pools (`shiny`, `blur-up`, `echo`, `depth`,
  `gradient`, `fuzzy`, `sharpen`, `highlight`, `morph`; `splitflap`, `fold`,
  `roll`, `typewriter`) and `outline` in the auto style pool
- one entrance per container (`wordsLead`)
- hand-drawn underline
- animated title card (grapheme stagger + light sweep)
- `--upcoming-dim` (editorial sets 0.14)

`--look editorial` also sets: `--size 124`, `--size-var 0.32`,
`--ease strong-out`, `--spring`, `--bg auto --bg-block 8 --bg-intensity 0.14
--bg-color auto`, `--mode mix --mix-block 4`, `--word-anim auto
--letter-anim auto --letter-var 0.03`, `--color palette`,
`--title-card --title-card-outro`,
`--shadow "0 4px 22px rgba(0,0,0,0.78), 0 0 54px rgba(0,0,0,0.42)"`,
`--upcoming-dim 0.14`.

Every new word/letter mode and `--style outline` still work when named
explicitly on the command line without any look or `--ui-motion`.

### Universal fixes (deliberately apply to every command)

These were pre-existing bugs found while building the demos; they are not
behind a flag because the old behaviour was wrong:

1. **Ends file wiring** — `render.mjs` parsed `song.remotion_end.lrc` for the
   console report but only wrote `LRC_TEXT` into `src/lyrics.generated.js`;
   `Root.jsx` called `parseLrc(LRC_TEXT)`, so the rendered video used estimated
   ends. `render.mjs` now writes `ENDS_TEXT` and `Root.jsx` calls
   `parseLrc(LRC_TEXT, ENDS_TEXT)`. Pinned by `scripts/check_ends_wiring.mjs`.
2. **Roam top-clipping** — `positionFor()` anchors at y 16–40% assuming a 1–2
   line block, but with `--size-var` a long line wraps taller; and an absolutely
   positioned box with `left` set and `right: auto` is only as wide as the space
   to its right. `src/roam.js` predicts the wrapped block (per-word `sizeFor`
   scale, grapheme-floor widths, available width `min(56vw, (100-x)vw)`) and
   clamps the anchor Y into the 4%–70% stage-safe band, shrinking only if it
   cannot fit. Pinned by `scripts/check_roam.mjs`.
3. **Outgoing centre line jump** — the previous line's exit transform replaced
   the centre box's `translateY(-50%)`, making the fading line drop by half its
   height. It now composes: `translateY(calc(-50% - <life*30>px))`.
4. **`--size-var` default** — `Number(null)` is `0`, so omitting `--size-var`
   gave 0 instead of the documented 0.15. It now falls back to 0.15.

---

## 5. Files added / changed

### New

| File | Purpose |
|---|---|
| `src/background.js` | Pure background plan (`buildBackgroundPlan`, `describeBackgroundPlan`), per-frame state (`backgroundAt`), `beatPulse`, `EDGE_MASK`, colour helpers |
| `src/Background.jsx` | Renders `backgroundAt()` as CSS gradients / SVG / spans, masked at the edges |
| `src/easing.js` | `EASINGS`, `EASE_NAMES`, `easingFor`, `cubicBezier`, `springOut` |
| `src/looks.js` | `LOOKS` (`house`, `editorial`), `resolveLook`, `lookName`, `LOOK_NAMES` |
| `src/roam.js` | `roamBlockBox`, `clampRoamAnchor`, safe-band constants |
| `scripts/check_background.mjs` | background plan/deck, determinism, alpha bounds, beat pulse, corner-mask geometry |
| `scripts/check_easing.mjs` | easing endpoints/ranges; `out` matches the old cubic ease-out |
| `scripts/check_look.mjs` | look presets valid/complete; spring bounds/determinism |
| `scripts/check_roam.mjs` | roam clamp keeps wrapped blocks inside the safe band |
| `scripts/check_ui_motion.mjs` | UI anims wired in engine + auto pools + CLI; gating; determinism (no clock/Math.random in `src/`) |
| `scripts/check_ends_wiring.mjs` | `ENDS_TEXT` reaches `parseLrc`; timed ends beat estimates |

### Changed

`render.mjs` (look/flag parsing, background props, whitelists),
`src/LyricOverlay.jsx` (new word/letter states, `outline`, `upcomingDim`,
underline, `uiMotion` gating, roam clamp call), `src/Root.jsx` (defaultProps),
`src/animations.js` (`UI_STYLES`, `ALL_STYLES`, style pool arg),
`src/TitleCard.jsx` (motion branch), `README.md`, `docs/DESIGN-GUIDE.md`,
`AGENTS.md` (short pointers; full detail lives here).

### Not touched

`docs/PLAYBOOK.md`, `docs/REFERENCE.md`, `docs/FONTS.md`, `src/parse-lrc.mjs`,
`src/parse-ends.mjs`, `src/mix.js`, `src/word-timing.js`, `src/letters.js`,
`src/width-model.mjs`, `src/WidthCalib.jsx`, `src/index.js`, `package.json`
(no new dependencies).

---

## 6. How to use

```bash
# The redesigned look (one flag; explicit flags still override it):
node render.mjs "song.mp3" "song.remotion_start.lrc" \
  --font-file "C:/fonts/Yantramanav-Black.ttf" --bpm 85 \
  --look editorial --out "out/song.mp4"

# The original baseline look:
node render.mjs "song.mp3" "song.remotion_start.lrc" \
  --font-file "C:/fonts/Yantramanav-Black.ttf" --bpm 85 \
  --look house --out "out/song.mp4"

# Pin individual new pieces without the look:
node render.mjs "song.mp3" "song.remotion_start.lrc" \
  --bg auto --ease strong-out --spring --word-anim shiny \
  --letter-anim splitflap --style outline --upcoming-dim 0.1 \
  --no-audio --length 299.37 --out "out/song.mp4"
```

Verification (all run from the repo root):

```bash
node scripts/check_background.mjs
node scripts/check_easing.mjs
node scripts/check_look.mjs
node scripts/check_roam.mjs
node scripts/check_ui_motion.mjs
node scripts/check_ends_wiring.mjs
node scripts/check_mix.mjs
node scripts/check_opener.mjs
node scripts/check_pairing.mjs
python3 scripts/check_output.py "out/song.mp4"   # after a render
```

> **Fresh-clone note:** `src/calib-samples.generated.js` is gitignored and
> generated by `scripts/calibrate_width.mjs`; `Root.jsx` imports `WidthCalib`,
> so a fresh clone needs a calibration run (or a local stub) before Remotion
> can bundle. Pre-existing, not changed here.

---

## 7. Demo outputs (workspace, not committed — `out/` is gitignored)

All rendered with the same synthetic 3:00 demo song (`/tmp/opencode/lv3/demo.mp3`
+ 66 Nepali demo cues + `demo.remotion_end.lrc`) and Yantramanav Black:

| File | Command summary | Specs | Verification |
|---|---|---|---|
| `/home/ubuntu/Documents/Default Project/demo-3min.mp4` | house style + `--bg auto --bg-block 8 --bg-intensity 0.15 --ease strong-out --title-card` | 180.16 s, 1080p30, H.264 + AAC, 30.5 MB | `check_output.py` pass; 360-frame scan corner 0, min top ink 84 px |
| `/home/ubuntu/Documents/Default Project/demo-3min-editorial.mp4` | `--look editorial --font-file Yantramanav-Black.ttf --bpm 85` | 180.05 s, 1080p30, H.264 + AAC, 30.3 MB | `check_output.py` pass; corner 0, min top ink 112 px |
| `/home/ubuntu/Documents/Default Project/demo-3min-ui-motion.mp4` | same editorial command after the UI-motion kit (shiny/gradient/echo/depth/fuzzy/blur-up/splitflap/fold + upcoming-dim) | 180.05 s, 1080p30, H.264 + AAC, 31.8 MB | `check_output.py` pass; 360-frame scan corner 0, min top ink 112 px |

The demo audio is a synthesized pad, not a real song; visuals are what is
being evaluated. `python3 scripts/check_output.py` results were
`background pure black` in all cases because `EDGE_MASK` keeps every corner at
`sum(RGB) = 0`.

---

## 8. Motion / design reference sites (from @Ethanm876's list)

The post: *"If the pages Muse builds for you still look off, feed it these 11
sites. The difference is wild."* — a list of inspiration/reference sites.
Each was fetched and checked; nothing here is a runtime dependency.

| # | Site | What it actually is | Useful for the lyric video? |
|---|---|---|---|
| 1 | [Recordmee.com](https://recordmee.com) | Design reference site ("flow design references"): browse full website designs by category (3D, Agency, AI Product, Finance, Food & Drink, Health & Wellness, Hotel & Travel, Industry, Portfolio, Product, Real Estate, SaaS); each design offers Next.js + Tailwind code, a copy prompt and a `design.md`. Daily inspiration on X @Recordmeee. Paid trial. | Indirect — layout/typography/composition references for title cards and overlay framing; not a motion source. |
| 2 | [landdding.com](https://landdding.com) | Curated gallery of landing pages & website templates: ~2.8k designs, 2.6k designers, 40 categories, 5 platforms (Webflow, Framer, WordPress, Wix, Squarespace), daily updates, PRO tier. Part of the Azwedo tool family. | Indirect — landing-page hierarchy and type composition; not motion. |
| 3 | [neaticons.com](https://neaticons.com) | 9,300 icons = 1,550 unique icons × 6 styles (Rounded/Sharp × Line/Solid, plus Duotone and Twotone), each with a hover animation as CSS/React. 201 free; paid Personal $49, Team $129, Company $349 one-time. MCP server for Claude Code/Cursor/Codex; `@neaticons/react` on npm. | Not really — this renderer is text/underline/glow only (no icons, no solid boxes on an Add/Screen plate). Useful only if a title-card mark is ever wanted. |
| 4 | [recent.design](https://recent.design) | Design inspiration feed + jobs board. Sections: Design (All, Web, Interface, Branding, Motion, Illustration, Posters, Print), Launch Videos, Websites, OG Images, App Screenshots, App Icons; Tools, Skills, Jobs. | Indirect — the Motion and Launch Videos sections are good visual references for title-card/transition ideas. |
| 5 | [shotreel.app](https://shotreel.app) | In-browser image → video studio with 184 loopable motion templates (3D image walls, 3D carousels, bento-grid animations, etc.), 16:9 / 9:16, background, loop length, text, logo, export MP4/WebM/GIF/PNG sequences up to 4K at 30/60 fps. Free: 21 templates at 720p, 5 exports/month. Pro: $29 lifetime (holiday price; $49 from Jan 2), commercial licence. | Tangential — good for social/promo clips made from lyric-video stills; not a frame-accurate LRC renderer and cannot replace Remotion. |
| 6 | [cta.gallery](https://cta.gallery) | Curated gallery of call-to-action designs by industry and mode; categories: Button, Call-to-Buy, Download, Form, Modal/Pop-up, Navigation, Newsletter, Pricing/Subscription; CTA writing tips, templates. | No — a lyric video has no CTA/buttons. Useful only for promo pages around a video. |
| 7 | [wonderlist.design](https://wonderlist.design) | 127 premium website designs in Figma (1,137 unique pages), PNG/SVG, MIT-licensed images/fonts. Lite $329 (25 designs), Pro $599, Business $999 (team). By Azwedo. | Indirect — layout/typography reference only. |
| 8 | [motionin.design](https://motionin.design) | Motion & animation inspiration gallery of animated web sections, each with a detailed written spec (Free/Paid; categories Portfolio, Hero, Interactive, Product Showcase, Immersive; $9/mo for 3 sections or $99 lifetime founding rate; Modulify ecosystem). | **Most directly relevant.** Concrete techniques listed on it that map to lyrics: letter dice-roll (`Spring`, `Aster`) → new `roll` letter anim; letter cascade blur/scale/y (`Crema`, `Loupe`) → `blur-up`/`fuzzy`; split-flap caption clatter (`Departures`) → `splitflap`; focus lens with size-only falloff and no blur (`Benchmark`) → future focus-word mode; critically damped zero-bounce springs (`Revolver`) → `springOut` default; spring pose morphs (`Formation`, `Hardback`) → future line-morph. Pointer-dependent pieces (`Liquid Type`, cursor lens, drag galleries) do not transfer. |
| 9 | [modulify.ai](https://modulify.ai) | AI website/app builder: prompt → landing page, website, dashboard or app with CMS, database, email/SMS, hosting, domains, SEO, analytics; MCP server/HTTP API; imports/migrates Webflow, Framer, Wix, Shopify, WordPress. Free plan, paid plans + AI credits. | Not a motion source. Relevant only if a future web UI for making lyric videos is hosted there. |
| 10 | [theinternetdesigns.com](https://theinternetdesigns.com) | "The Internet Designs — UI Inspiration from X & Pinterest": curated UI design inspiration (landing pages, interfaces, motion, product design, branding, logos, illustration). | Indirect — visual inspiration for overlay/title-card typography and composition. |
| 11 | [affectui.com](https://www.affectui.com) | 341 React components, screens, blocks, illustrations and motion effects for AI products/SaaS. Every item is one `.tsx` file with its styles inside — no Tailwind, no animation library; 75 items free (MIT), rest affectUI Pro $299 one-time; shadcn CLI or MCP. Motion page includes Apricot/Iris/Lagoon Gradient (WebGL), Blur Crossfade, Gradient Floor, Gradient Text, Grid Background, Number Ticker, Shimmer Loader, Text Reveal, Tilt Card. | **Directly relevant** — its Motion page is where `grid` (Grid Background), `gradient` (Gradient Text), `--upcoming-dim` (Text Reveal) and `shiny` (Shimmer Loader) come from. Interactive ones (Tilt Card, hover effects) do not transfer to video. |

**Verdict:**
- **Motion mechanics worth porting:** motionin.design, affectui.com (Motion page),
  React Bits / Magic UI / Animate UI text effects, Bézier Easing / Motion (concepts).
- **Visual/layout/type references:** Recordmee.com, landdding.com, recent.design,
  theinternetdesigns.com, wonderlist.design.
- **Peripheral:** neaticons.com (icons), cta.gallery (CTAs), shotreel.app
  (image-to-video social clips), modulify.ai (site builder platform).

---

## 9. Text-motion library list (from @awe0_io's post)

The post: *"If you want text on a web page to move, look at these 8 open-source
libraries"* — all eight are MIT, all are web/React/DOM animation libraries
driven by CSS keyframes, rAF, react-spring or scroll. Fetched and reviewed:

| # | Repo | What it is | Verdict / what was used |
|---|---|---|---|
| 1 | [Ephibbs/flowtoken](https://github.com/Ephibbs/flowtoken) (~573★) | "A UI library to animate and style streaming LLM output": `AnimatedMarkdown` for React 18+, animations `fadeIn`, `blurIn`, `blurAndSharpen`, `slideUp`, `dropIn`, `slideInFromLeft`, `fadeAndScale`, `bounceIn`, `elastic`, `rotateIn`, `wave`, `typewriter`, `highlight`, `colorTransition`; word/char split; CSS keyframes | **Used:** `sharpen` (blurAndSharpen) and `highlight` (adapted paint-only — no solid box). Most others map to existing anims: fadeIn→`fade`, blurIn→`blur`/`blur-up`, slideUp→`slide-up`, dropIn→`drop`/`depth`, slideInFromLeft→`in-left`, fadeAndScale→`pulse`/`zoom`, bounceIn→`bounce`, elastic→`jelly`/`rubber`, rotateIn→`spin`, wave→`wave`, typewriter→`typewriter`, colorTransition→the emphasis/accent engine |
| 2 | [lochie/torph](https://github.com/lochie/torph) (~1.7k★) | "Dependency-free animated text morphing component" for React/Vue/Svelte/vanilla; diffs old/new text and animates only the changed segment; plugins (blur, words, scramble, mask); numeric morph by place value; spring easing (`{ stiffness, damping }`) | **Used:** `morph` word anim (classic scale/blur/fade settle, spring-aware). Line-level morphing was NOT added: it needs the previous line alive, and the artist's hard cut at the timed end is a non-negotiable |
| 3 | [rough-stuff/rough-notation](https://github.com/rough-stuff/rough-notation) (~9.8k★) | Hand-drawn annotations via Rough.js: `underline`, `box`, `circle`, `highlight`, `strike-through`, `crossed-off`, `bracket`; `annotationGroup`; 3.83 kb gzip | **Used as concept:** the hand-drawn SVG underline (three seeded wobble paths drawn on with `stroke-dashoffset`). Box/circle/strike are deliberately NOT added — DESIGN-GUIDE §2 rule 6 keeps it to text, underlines and glow, no boxes behind text |
| 4 | [WinterCore/react-text-transition](https://github.com/WinterCore/react-text-transition) (~640★) | "Animate your text changes": react-spring-based vertical text swap, `direction` up/down, `delay`, `inline`, presets `default`, `gentle`, `wobbly`, `stiff`, `slow`, `molasses` | **Not adopted:** it is a live state-swap wrapper built on react-spring; in a video each line ends on a hard cut and there is no in-place text swap to animate |
| 5 | [codrops/LineHoverStyles](https://github.com/codrops/LineHoverStyles) (~381★) | CSS-only line hover animations for links | **Used as concept:** draw-on underline (with `--ui-motion`); there is no hover in a video |
| 6 | [codrops/OnScrollTypographyAnimations](https://github.com/codrops/OnScrollTypographyAnimations) (~362★) | On-scroll typography animation ideas (scroll-driven/GSAP demo) | **Not adopted directly:** scroll → time; existing stagger, mask and blur line styles cover the idea without adding scroll or GSAP |
| 7 | [codrops/ScrollBlurTypography](https://github.com/codrops/ScrollBlurTypography) (~160★) | Blurry-text reveal on scroll, inspired by Rauno's blur reveal | **Covered:** `blur-up`, `sharpen`, `blur-in` and `mask` already do the blur/mask reveal; no new code |
| 8 | [tameemsafi/typewriterjs](https://github.com/tameemsafi/typewriterjs) (~2.7k★) | `typewriter-effect`: strings, cursor, natural/random delay, deleteSpeed, loop, pauseFor, blinking cursor, `useGraphemeSplitter`, `mergeTextNodes`, `reserveSpace` | **Used:** new letter anim `typewriter` — graphemes appear left to right, blinking caret rides the last one, untyped letters hold their space (opacity 0) so the word never reflows. `useGraphemeSplitter` is already the repo's rule (`src/letters.js`, `Intl.Segmenter`) |

**Net additions from this batch:** word anims `sharpen`, `highlight`, `morph`;
letter anim `typewriter`. All are in the UI-motion auto pools only (enabled by
`--ui-motion` / `--look editorial`), and all can be named explicitly without
the gate.

---

## 10. Open work / ideas for later

- Weight the new word anims in `AUTO_WORD_ANIMS_UI` (currently one slot each)
  or split them into a `--word-anim-mix` config.
- A per-style spring config table (response/damping) rather than the two
  hand-picked settings in `wordState`/`cueStyle`.
- More text mechanics from the same sources: slot-machine letters (Animate UI
  RollingText idea), morphing line transitions, true focus (blur non-current
  words), gradient text on the title card without per-letter stacking contexts.
- From motionin.design: a "focus lens" word mode (current word full size/color,
  others flat grey and smaller, no blur), spring pose morphs between line
  placements, and liquid-weight emphasis if a variable font is ever added.
- ~~`--upcoming-dim`~~ exists; artist approval pending on the 0.14 default.
- Optional `docs/UI-MOTION.md` examples gallery (stills at word onsets).
- Re-render the 3-minute demo after any pool/gating change and re-run the
  360-frame scan + `check_output.py`.

---

## 11. Caveats

- New auto-pool entries are deliberately excluded from the default pools;
  enabling `--ui-motion` or `--look editorial` changes the random sequence.
- `--look editorial` uses `bg auto`, so corners stay black but the whole frame
  is no longer pure black (by design, per the artist's request).
- The Yantramanav width model in `scripts/width.json` is a rough fit for
  wrapping; `src/roam.js` is deliberately conservative to stay safe.
- The four universal fixes in section 4 change old renders on purpose; every
  other new behaviour is opt-in.
