import React from "react";
import { backgroundAt, BG_STYLES, EDGE_MASK, rgba } from "./background.js";

// Background.jsx -- the animated background LAYER.
//
// It renders exactly what backgroundAt() returns (src/background.js) and adds
// nothing of its own, so the numbers can be tested in node without a browser.
// Every element is sparse light on the black plate; the container's radial
// mask (EDGE_MASK) takes the layer to transparent before the corners so the
// Add/Screen keying still sees a pure #000000 plate at the edges.
//
// This component is a pure function of its props: `t` is seconds from
// useCurrentFrame()/fps in LyricOverlay. No CSS keyframes, no timers, no
// requestAnimationFrame, no WebGL -- a re-render of frame N is byte-identical.

function renderState(st) {
  if (st.style === "grid") {
    return (
      <>
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              `linear-gradient(${st.line} 1px, transparent 1px), ` +
              `linear-gradient(90deg, ${st.line} 1px, transparent 1px)`,
            backgroundSize: `${st.cell}px ${st.cell}px`,
            backgroundPosition: `${st.position[0].toFixed(2)}px ${st.position[1].toFixed(2)}px`,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              `radial-gradient(ellipse 55% 45% at ${st.glow.x.toFixed(1)}% ${st.glow.y.toFixed(1)}%, ` +
              `${rgba(st.color, st.glow.alpha)} 0%, rgba(0,0,0,0) 70%)`,
          }}
        />
      </>
    );
  }

  if (st.style === "dots") {
    return (
      <>
        {st.dots.map((d, i) => (
          <span
            key={i}
            style={{
              position: "absolute",
              left: d.x.toFixed(2) + "%",
              top: d.y.toFixed(2) + "%",
              width: d.size.toFixed(2) + "px",
              height: d.size.toFixed(2) + "px",
              borderRadius: "50%",
              backgroundColor: d.color,
              opacity: d.alpha,
              transform: "translate(-50%, -50%)",
            }}
          />
        ))}
      </>
    );
  }

  if (st.style === "stars") {
    return (
      <>
        {st.stars.map((s, i) => (
          <span
            key={i}
            style={{
              position: "absolute",
              left: s.x.toFixed(2) + "%",
              top: s.y.toFixed(2) + "%",
              width: s.size.toFixed(2) + "px",
              height: s.size.toFixed(2) + "px",
              borderRadius: "50%",
              backgroundColor: s.color,
              opacity: s.alpha,
              transform: "translate(-50%, -50%)",
            }}
          />
        ))}
        {st.meteor ? (
          <span
            style={{
              position: "absolute",
              left: st.meteor.x.toFixed(2) + "%",
              top: st.meteor.y.toFixed(2) + "%",
              width: st.meteor.length.toFixed(1) + "px",
              height: "2px",
              borderRadius: "2px",
              background: `linear-gradient(90deg, ${rgba(st.meteor.color, st.meteor.alpha)} 0%, ${rgba(st.meteor.color, 0)} 100%)`,
              transform: "rotate(24deg)",
              transformOrigin: "0% 50%",
            }}
          />
        ) : null}
      </>
    );
  }

  if (st.style === "aurora") {
    return (
      <>
        {st.blobs.map((b, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: b.x.toFixed(2) + "%",
              top: b.y.toFixed(2) + "%",
              width: b.w.toFixed(1) + "vw",
              height: b.h.toFixed(1) + "vh",
              transform: "translate(-50%, -50%)",
              borderRadius: "50%",
              background:
                `radial-gradient(ellipse at center, ${rgba(b.color, b.alpha)} 0%, ` +
                `${rgba(b.color, 0)} 70%)`,
            }}
          />
        ))}
      </>
    );
  }

  if (st.style === "beams") {
    return (
      <>
        {st.beams.map((b, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: b.x.toFixed(2) + "%",
              top: "-8%",
              width: b.width.toFixed(1) + "px",
              height: "120%",
              transform: `rotate(${b.angle.toFixed(2)}deg)`,
              transformOrigin: "50% 0%",
              background:
                `linear-gradient(180deg, ${rgba(b.color, b.alpha)} 0%, ` +
                `${rgba(b.color, b.alpha * 0.35)} 55%, rgba(0,0,0,0) 100%)`,
            }}
          />
        ))}
      </>
    );
  }

  if (st.style === "waves") {
    return (
      <svg
        viewBox={`0 0 ${st.width} ${st.height}`}
        preserveAspectRatio="none"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      >
        {st.lines.map((ln, i) => (
          <polyline
            key={i}
            points={ln.points}
            fill="none"
            stroke={ln.color}
            strokeWidth={ln.strokeWidth.toFixed(2)}
            strokeLinecap="round"
            opacity={ln.alpha}
          />
        ))}
      </svg>
    );
  }

  return null;
}

/**
 * @param {object} p
 * @param {string} p.style       one of BG_STYLES; "none" renders nothing
 * @param {number} p.t           seconds
 * @param {string} p.seed        song seed (title)
 * @param {number} [p.blockIndex] which block of the deck this cue is in
 * @param {number} [p.intensity] 0..0.5
 * @param {string} [p.color]     "auto" | "#rrggbb"
 * @param {number} [p.bpm]
 * @param {number} [p.beatOffset]
 * @param {number} [p.energy]    0..1 loudness envelope (0.5 neutral)
 * @param {number} [p.width]
 * @param {number} [p.height]
 */
export function Background({
  style,
  t,
  seed,
  blockIndex = 0,
  intensity,
  color = "auto",
  bpm = 0,
  beatOffset = 0,
  energy = 0.5,
  width = 1920,
  height = 1080,
}) {
  if (!style || style === "none" || !BG_STYLES.includes(style)) return null;
  const st = backgroundAt(style, t, {
    seed,
    blockIndex,
    intensity,
    color,
    bpm,
    beatOffset,
    energy,
    width,
    height,
  });
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        pointerEvents: "none",
        zIndex: 0,
        WebkitMaskImage: EDGE_MASK,
        maskImage: EDGE_MASK,
      }}
    >
      {renderState(st)}
    </div>
  );
}

export default Background;
