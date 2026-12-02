import { describe, expect, it } from "vitest";
import { Curve, Line } from "../../src/Op";
import { Group, Pt } from "../../src/Pt";
import { matchBaseline, renderImage } from "./_visual";

/**
 * Sling hook placement, drawn deterministically.
 *
 * One cubic Bezier bends through (0,0), (0,5), (4,5), (8,1). Two stations at
 * (7,4) and (1,4) clamp to the nearest point of the curve, not to the point
 * straight below them. The image pins the relative placement: each filled hook
 * must sit left/above (甲) or right/above (乙) of its cross, and the hollow
 * bend points, hollow station squares and filled hooks stay distinct marks.
 */

const SIZE = 300;
const PAD = 18;
const SLING = Group.fromArray([
  [0, 0],
  [0, 5],
  [4, 5],
  [8, 1],
]);

// x: -0.5...8.5, y: -0.5...5.5, y upwards
const sx = (x: number) => PAD + ((x + 0.5) / 9) * (SIZE - 2 * PAD);
const sy = (y: number) => SIZE - PAD - ((y + 0.5) / 6) * (SIZE - 2 * PAD);

const canvas = new Uint8ClampedArray(SIZE * SIZE * 4);

function clear() {
  for (let i = 0; i < canvas.length; i += 4) {
    canvas[i] = 252;
    canvas[i + 1] = 252;
    canvas[i + 2] = 250;
    canvas[i + 3] = 255;
  }
}

function set(x: number, y: number, rgb: number[]) {
  const px = Math.round(x);
  const py = Math.round(y);
  if (px < 0 || py < 0 || px >= SIZE || py >= SIZE) return;
  const i = (py * SIZE + px) * 4;
  canvas[i] = rgb[0];
  canvas[i + 1] = rgb[1];
  canvas[i + 2] = rgb[2];
  canvas[i + 3] = 255;
}

function disc(cx: number, cy: number, r: number, rgb: number[]) {
  const R = Math.ceil(r);
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dy * dy <= r * r) set(cx + dx, cy + dy, rgb);
    }
  }
}

function ring(cx: number, cy: number, r: number, width: number, rgb: number[]) {
  const R = Math.ceil(r + width);
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R; dx <= R; dx++) {
      const d = Math.hypot(dx, dy);
      if (Math.abs(d - r) <= width) set(cx + dx, cy + dy, rgb);
    }
  }
}

function stroke(a: number[], b: number[], width: number, rgb: number[]) {
  const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2) + 1;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    disc(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, width, rgb);
  }
}

function square(
  cx: number,
  cy: number,
  half: number,
  width: number,
  rgb: number[],
) {
  const x0 = cx - half;
  const x1 = cx + half;
  const y0 = cy - half;
  const y1 = cy + half;
  for (let x = x0; x <= x1; x++) {
    for (let w = 0; w <= width; w++) {
      set(x, y0 + w, rgb);
      set(x, y1 - w, rgb);
    }
  }
  for (let y = y0; y <= y1; y++) {
    for (let w = 0; w <= width; w++) {
      set(x0 + w, y, rgb);
      set(x1 - w, y, rgb);
    }
  }
}

function cross(
  cx: number,
  cy: number,
  arm: number,
  width: number,
  rgb: number[],
) {
  stroke([cx - arm, cy - arm], [cx + arm, cy + arm], width, rgb);
  stroke([cx - arm, cy + arm], [cx + arm, cy - arm], width, rgb);
}

const curve = Curve.bezier(SLING, 60);

describe("Sling hooks", () => {
  it("draws both hooks on their nearest points", () => {
    clear();

    // sling
    for (let i = 0; i < curve.length - 1; i++) {
      stroke(
        [sx(curve[i][0]), sy(curve[i][1])],
        [sx(curve[i + 1][0]), sy(curve[i + 1][1])],
        1.4,
        [43, 58, 66],
      );
    }

    // four bend points: hollow circles
    for (const p of SLING) {
      ring(sx(p[0]), sy(p[1]), 4, 1, [43, 58, 66]);
    }

    const at = [
      { at: [7, 4], hook: [6.0621, 2.6323], below: [7, 1.918] },
      { at: [1, 4], hook: [1.343, 3.4859], below: [1, 3.2052] },
    ];

    for (const s of at) {
      // the line straight down from the station crosses the sling here
      const bx = sx(s.below[0]);
      const by = sy(s.below[1]);
      cross(bx, by, 4, 1, [176, 74, 47]);

      // station: hollow square
      square(sx(s.at[0]), sy(s.at[1]), 4, 1, [31, 111, 178]);

      // hook: filled dot at the nearest point
      disc(sx(s.hook[0]), sy(s.hook[1]), 3.4, [194, 24, 91]);
    }

    matchBaseline(
      "sling-hooks",
      renderImage(SIZE, SIZE, (x, y) => {
        const i = (y * SIZE + x) * 4;
        return [canvas[i], canvas[i + 1], canvas[i + 2], canvas[i + 3]];
      }),
    );
  });

  it("keeps 甲's hook left of and above its cross, 乙's right of and above", () => {
    const [jia, yi] = [
      {
        at: [7, 4] as const,
        hook: [6.0621, 2.6323] as const,
        below: [7, 1.918] as const,
      },
      {
        at: [1, 4] as const,
        hook: [1.343, 3.4859] as const,
        below: [1, 3.2052] as const,
      },
    ];

    // screen x grows with data x, screen y shrinks as data y grows
    expect(sx(jia.hook[0])).toBeLessThan(sx(jia.below[0]));
    expect(sy(jia.hook[1])).toBeLessThan(sy(jia.below[1]));
    expect(sx(yi.hook[0])).toBeGreaterThan(sx(yi.below[0]));
    expect(sy(yi.hook[1])).toBeLessThan(sy(yi.below[1]));

    // and the hook really is the nearer of the two on the curve
    const nearest = (q: number[]) => {
      let best = { d: Infinity, p: [0, 0] };
      for (const p of curve) {
        const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (d < best.d) best = { d, p: [p[0], p[1]] };
      }
      return best;
    };
    for (const s of [jia, yi]) {
      const n = nearest([...s.at]);
      expect(n.d).toBeLessThan(
        Line.magnitude(new Group(new Pt(s.at), new Pt(s.below))),
      );
    }
  });
});
