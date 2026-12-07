// Quorlock mark: a "Q" ring with a 45° tail and a keyhole in the middle.
// One geometry, used by the 3D scenes (y up) and mirrored in public/brand/mark.svg (y down).

export type Pt = [number, number];
export type Poly = { outer: Pt[]; holes: Pt[][] };

const circle = (cx: number, cy: number, r: number, n = 96): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });

export const MARK = { R: 1, r: 0.64, tail: { from: 0.74, to: 1.5, w: 0.3 }, key: { cy: 0.1, r: 0.17, bottom: -0.36, wTop: 0.09, wBot: 0.16 } };

/** Solid parts of the mark, centred near the origin, y pointing up. */
export function markPolygons(): Poly[] {
  const { R, r, tail, key } = MARK;
  const ring: Poly = { outer: circle(0, 0, R), holes: [circle(0, 0, r).reverse()] };

  // tail: a bar along the -45° direction (down-right), from inside the ring to past its edge
  const d: Pt = [Math.SQRT1_2, -Math.SQRT1_2];
  const n: Pt = [Math.SQRT1_2, Math.SQRT1_2];
  const h = tail.w / 2;
  const p = (t: number, s: number): Pt => [d[0] * t + n[0] * s, d[1] * t + n[1] * s];
  const bar: Poly = { outer: [p(tail.from, -h), p(tail.to, -h), p(tail.to, h), p(tail.from, h)], holes: [] };

  // keyhole: a disc on top of a tapered slot
  // walk the circle counter-clockwise from the slot's right shoulder, over the top, to its left shoulder
  const keyhole: Pt[] = [];
  const a0 = Math.atan2(-Math.sqrt(key.r ** 2 - key.wTop ** 2), key.wTop); // right shoulder, below the centre
  const a1 = Math.PI - a0; // left shoulder (mirror image), reached going counter-clockwise
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    keyhole.push([Math.cos(a) * key.r, key.cy + Math.sin(a) * key.r]);
  }
  keyhole.push([-key.wBot, key.bottom], [key.wBot, key.bottom]);
  return [ring, bar, { outer: keyhole, holes: [] }];
}

export function bounds(polys: Poly[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of polys) for (const [x, y] of p.outer) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}
