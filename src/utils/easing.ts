/** CSS `cubic-bezier(x1, y1, x2, y2)` timing function as a JS function of progress 0–1. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const ax = 1 - 3 * x2 + 3 * x1;
  const bx = 3 * x2 - 6 * x1;
  const cx = 3 * x1;
  const ay = 1 - 3 * y2 + 3 * y1;
  const by = 3 * y2 - 6 * y1;
  const cy = 3 * y1;
  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;
  const slopeX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;

  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let u = t;
    for (let i = 0; i < 8; i += 1) {
      const dx = sampleX(u) - t;
      if (Math.abs(dx) < 1e-6) break;
      const slope = slopeX(u);
      if (Math.abs(slope) < 1e-6) break;
      u -= dx / slope;
    }
    if (u < 0 || u > 1 || !Number.isFinite(u)) {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 20; i += 1) {
        const mid = (lo + hi) / 2;
        if (sampleX(mid) < t) lo = mid;
        else hi = mid;
      }
      u = (lo + hi) / 2;
    }
    return sampleY(u);
  };
}
