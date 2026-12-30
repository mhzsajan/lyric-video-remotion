// easing.js -- the easing curves used by every entrance animation.
//
// WHY THIS EXISTS
// ----------------
// The renderer used one cubic ease-out for everything (1 - (1 - t)^3). That is
// a fine default but it gives every word, line and letter the same feel; the
// strong ease-out curves that read well on screen are much snappier, and a
// per-style curve is the cheapest way to make motion feel intentional.
//
// The cubic-bezier solver is the idea from gre/bezier-easing (MIT), which
// several of the referenced animation libraries use for their easing. It is
// written out here as a pure function instead of adding a dependency: it is
// deterministic, tiny, and has no timers or DOM.
//
// The default ("out") is the ORIGINAL cubic ease-out, so an existing command
// with no --ease renders exactly as before.

const clamp01 = (x) => Math.min(Math.max(x, 0), 1);

/**
 * CSS cubic-bezier(x1, y1, x2, y2) as a function of linear progress 0..1.
 * Solves x(t) = x for t (Newton, then bisection fallback) and returns y(t).
 */
export function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t) => ((ay * t + by) * t + cy) * t;
  const dX = (t) => (3 * ax * t + 2 * bx) * t + cx;

  const solveX = (x) => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const dx = sampleX(t) - x;
      if (Math.abs(dx) < 1e-6) return t;
      const d = dX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= dx / d;
    }
    let lo = 0;
    let hi = 1;
    t = x;
    for (let i = 0; i < 24; i++) {
      const cur = sampleX(t);
      if (Math.abs(cur - x) < 1e-6) return t;
      if (cur < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return t;
  };

  return (x) => sampleY(solveX(clamp01(x)));
}

export const EASINGS = {
  // The original default: cubic ease-out. Keep this byte-identical.
  out: (t) => 1 - Math.pow(1 - clamp01(t), 3),
  // Strong UI ease-out: cubic-bezier(0.23, 1, 0.32, 1) -- fast start, long
  // soft settle. The "strong ease-out" recommended by emilkowalski/skills.
  "strong-out": cubicBezier(0.23, 1, 0.32, 1),
  // Exponential ease-out: even snappier, good for fast word entrances.
  "out-expo": (t) => {
    const x = clamp01(t);
    return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
  },
  // Overshoot then settle: a spring-like snap without a spring.
  "out-back": (t) => {
    const x = clamp01(t);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  },
  // For on-screen movement that starts and ends at rest.
  "in-out-cubic": (t) => {
    const x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  },
};

export const EASE_NAMES = Object.keys(EASINGS);

/** Named curve, falling back to the original ease-out for unknown names. */
export function easingFor(name) {
  return EASINGS[name] || EASINGS.out;
}

export default easingFor;
