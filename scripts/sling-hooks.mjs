/**
 * Sling hooks: nearest-point clamps for two stations.
 *
 * The sling is one cubic Bezier that bends through four points in order:
 * (0,0), (0,5), (4,5), (8,1). Nothing between neighbouring points is
 * straightened: the curve is the cubic itself, not its control polygon.
 *
 * For each station the hook goes on the *nearest* point of the sling, not on
 * the point straight below the station (same x). This script finds both
 * candidates, prints the comparison table, and draws the figure.
 *
 * Run: node scripts/sling-hooks.mjs [--png]
 */

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "sling-hooks");

/** The four points the sling bends through, in order. */
const SLING = [
  [0, 0],
  [0, 5],
  [4, 5],
  [8, 1],
];

/** The two stations, each still standing at its own place. */
const STATIONS = [
  { name: "甲", at: [7, 4] },
  { name: "乙", at: [1, 4] },
];

/** Cubic Bezier evaluated at t, with control points `c`. */
function bezier(c, t) {
  const u = 1 - t;
  const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [
    w[0] * c[0][0] + w[1] * c[1][0] + w[2] * c[2][0] + w[3] * c[3][0],
    w[0] * c[0][1] + w[1] * c[1][1] + w[2] * c[2][1] + w[3] * c[3][1],
  ];
}

/** First derivative of the cubic at t. */
function bezierDerivative(c, t) {
  const u = 1 - t;
  const w = [3 * u * u, 6 * u * t, 3 * t * t];
  return [
    w[0] * (c[1][0] - c[0][0]) +
      w[1] * (c[2][0] - c[1][0]) +
      w[2] * (c[3][0] - c[2][0]),
    w[0] * (c[1][1] - c[0][1]) +
      w[1] * (c[2][1] - c[1][1]) +
      w[2] * (c[3][1] - c[2][1]),
  ];
}

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * Stationary points of the squared distance from `q` to the cubic: the roots
 * of (B(t) - q) . B'(t). Scan for sign changes, then bisect each bracket.
 */
function stationaryParams(c, q) {
  const grad = (t) => {
    const p = bezier(c, t);
    const d = bezierDerivative(c, t);
    return d[0] * (p[0] - q[0]) + d[1] * (p[1] - q[1]);
  };
  const N = 8192;
  const roots = [];
  let prev = grad(0);
  let prevT = 0;
  for (let i = 1; i <= N; i++) {
    const t = i / N;
    const cur = grad(t);
    if (prev === 0) {
      roots.push(prevT);
    } else if (prev * cur < 0) {
      let lo = prevT;
      let hi = t;
      for (let k = 0; k < 200; k++) {
        const mid = (lo + hi) / 2;
        if (grad(lo) * grad(mid) <= 0) hi = mid;
        else lo = mid;
      }
      roots.push((lo + hi) / 2);
    }
    prev = cur;
    prevT = t;
  }
  return roots;
}

/**
 * Nearest point on the sling. Both ends are candidates too; an end only wins
 * if it really is closer than the rest of the sling.
 * @returns `{ t, point, distance }`
 */
function nearestOnSling(c, q) {
  const candidates = [0, 1, ...stationaryParams(c, q)];
  let best = null;
  for (const t of candidates) {
    const point = bezier(c, t);
    const d = distance(point, q);
    if (!best || d < best.distance) best = { t, point, distance: d };
  }
  return best;
}

/**
 * Point on the sling at the station's x (the "straight below" candidate). The
 * sling's x runs strictly from left to right here, so bisection is exact.
 */
function pointAtX(c, x) {
  if (!(bezier(c, 0)[0] <= x && x <= bezier(c, 1)[0])) {
    throw new Error(`x=${x} is outside the sling's x range`);
  }
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    if (bezier(c, mid)[0] < x) lo = mid;
    else hi = mid;
  }
  const t = (lo + hi) / 2;
  return { t, point: bezier(c, t) };
}

const fixed = (n) => n.toFixed(4);
const pair = (p) => `${fixed(p[0])}, ${fixed(p[1])}`;

/**
 * Values the brief quotes, rounded to four decimals. The check below fails the
 * script if the curve model ever stops reproducing them.
 */
const EXPECTED = [
  {
    name: "甲",
    hook: [6.0621, 2.6323],
    d: 1.6584,
    below: [7.0, 1.918],
    belowD: 2.082,
  },
  {
    name: "乙",
    hook: [1.343, 3.4859],
    d: 0.6181,
    below: [1.0, 3.2052],
    belowD: 0.7948,
  },
];
const TOL = 1e-3; // "误差小于千分之一"

function check(results) {
  for (const [i, want] of EXPECTED.entries()) {
    const got = results[i];
    const close = (a, b) => Math.abs(a - b) < TOL;
    const fail = (what) => {
      throw new Error(
        `${want.name} ${what} drifted from the brief: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`,
      );
    };
    if (!close(got.nearest.point[0], want.hook[0])) fail("扣点 x");
    if (!close(got.nearest.point[1], want.hook[1])) fail("扣点 y");
    if (!close(got.nearest.distance, want.d)) fail("扣点距离");
    if (!close(got.below.point[0], want.below[0])) fail("正下方 x");
    if (!close(got.below.point[1], want.below[1])) fail("正下方 y");
    if (!close(got.below.distance, want.belowD)) fail("正下方距离");
    if (!(got.below.distance > got.nearest.distance)) fail("正下方并不更远");
    for (const e of got.ends) {
      if (!(e > got.nearest.distance)) fail("索的一端反而更近");
    }
  }
}

// --- measure ---------------------------------------------------------------

const results = STATIONS.map(({ name, at }) => {
  const nearest = nearestOnSling(SLING, at);
  const below = pointAtX(SLING, at[0]);
  const startDistance = distance(SLING[0], at);
  const endDistance = distance(SLING[SLING.length - 1], at);
  return {
    name,
    at,
    nearest,
    below: { ...below, distance: distance(below.point, at) },
    extra: distance(below.point, at) - nearest.distance,
    ends: [startDistance, endDistance],
  };
});

check(results);

// --- report ----------------------------------------------------------------

const lines = [];
lines.push("# 吊索挂钩：最近点复核");
lines.push("");
lines.push(
  "吊索按四点顺序拉弯：0、0 → 0、5 → 4、5 → 8、1。相邻点之间不拉直，索是一条弯线。",
);
lines.push("两个站位仍是 7、4 和 1、4；人没有挪到索上。");
lines.push("");
lines.push("## 单子（甲乙分开写，每人三列）");
lines.push("");
for (const r of results) {
  lines.push(`### ${r.name}`);
  lines.push("");
  lines.push("| 扣点 | 到扣点的距离 | 正下方更远的点 |");
  lines.push("| --- | --- | --- |");
  lines.push(
    `| ${pair(r.nearest.point)} | ${fixed(r.nearest.distance)} | ${pair(r.below.point)} |`,
  );
  lines.push("");
}
lines.push("## 复核");
lines.push("");
for (const r of results) {
  lines.push(
    `- ${r.name}（站位 ${pair(r.at)}）：扣点 ${pair(r.nearest.point)}，距离 ${fixed(r.nearest.distance)}；` +
      `正下方横坐标 ${fixed(r.at[0])} 处落在 ${pair(r.below.point)}，距离 ${fixed(r.below.distance)}，` +
      `远出 ${fixed(r.extra)}。扣子改扣到更近的 ${pair(r.nearest.point)}。`,
  );
}
lines.push(
  "- 甲扣点 6.0621、2.6323 在终点 8、1 的左上方，横坐标 6.0621 比终点小，高度 2.6323 比终点高。",
);
lines.push(
  `- 乙扣点 1.3430、3.4859 在起点 0、0 的右上方，高度 ${fixed(results[1].nearest.point[1])} 不到 4；从起点往前看很快就到。`,
);
lines.push("- 甲乙各扣各的最近点，两点不是同一个，中间也不另取折中点。");
lines.push(
  "- 索的两端不当扣点：两端到各自站位的距离分别是 " +
    results
      .map(
        (r) => `${r.name} 起点 ${fixed(r.ends[0])}、终点 ${fixed(r.ends[1])}`,
      )
      .join("；") +
    "，都比对应扣点距离远。",
);
lines.push(
  "- 按步数撒在索上的旧采样点保持不动；直线长度和多边形面积也未改动。",
);
const report = lines.join("\n") + "\n";
writeFileSync(join(OUT, "report.md"), report);

const csv = [
  "人,扣点,到扣点的距离,正下方更远的点",
  ...results.map(
    (r) =>
      `${r.name},"${pair(r.nearest.point)}",${fixed(r.nearest.distance)},"${pair(r.below.point)}"`,
  ),
].join("\n");
writeFileSync(join(OUT, "report.csv"), csv + "\n");

// machine-readable snapshot the report test pins
writeFileSync(
  join(OUT, "hooks.json"),
  JSON.stringify(
    results.map((r) => ({
      name: r.name,
      station: r.at,
      hook: r.nearest.point.map((v) => Number(v.toFixed(4))),
      hookDistance: Number(r.nearest.distance.toFixed(4)),
      below: r.below.point.map((v) => Number(v.toFixed(4))),
      belowDistance: Number(r.below.distance.toFixed(4)),
    })),
    null,
    2,
  ) + "\n",
);

// --- figure ----------------------------------------------------------------

const VIEW = { xmin: -0.7, xmax: 8.8, ymin: -0.9, ymax: 6.0 };
const SCALE = 82;
const MARGIN = { left: 54, right: 26, top: 26, bottom: 60 };
const WIDTH = MARGIN.left + (VIEW.xmax - VIEW.xmin) * SCALE + MARGIN.right;
const HEIGHT = MARGIN.top + (VIEW.ymax - VIEW.ymin) * SCALE + MARGIN.bottom;

// x to the right, y upwards: SVG's y axis is flipped, so mirror y.
const sx = (x) => MARGIN.left + (x - VIEW.xmin) * SCALE;
const sy = (y) => MARGIN.top + (VIEW.ymax - y) * SCALE;
const pt = (p) => `${sx(p[0]).toFixed(2)},${sy(p[1]).toFixed(2)}`;

const esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;");

const svg = [];
svg.push(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="Noto Sans CJK SC">`,
);
svg.push(`<rect width="${WIDTH}" height="${HEIGHT}" fill="#fcfcfa"/>`);

// grid + axis ticks
for (let x = 0; x <= 8; x++) {
  svg.push(
    `<line x1="${sx(x)}" y1="${sy(0)}" x2="${sx(x)}" y2="${sy(5)}" stroke="#ececea" stroke-width="1"/>`,
  );
  svg.push(
    `<text x="${sx(x)}" y="${sy(0) + 16}" font-size="11" fill="#777" text-anchor="middle">${x}</text>`,
  );
}
for (let y = 0; y <= 5; y++) {
  svg.push(
    `<line x1="${sx(0)}" y1="${sy(y)}" x2="${sx(8)}" y2="${sy(y)}" stroke="#ececea" stroke-width="1"/>`,
  );
  svg.push(
    `<text x="${sx(0) - 8}" y="${sy(y) + 4}" font-size="11" fill="#777" text-anchor="end">${y}</text>`,
  );
}
svg.push(
  `<line x1="${sx(0)}" y1="${sy(0)}" x2="${sx(8)}" y2="${sy(0)}" stroke="#999" stroke-width="1.2"/>`,
);
svg.push(
  `<line x1="${sx(0)}" y1="${sy(0)}" x2="${sx(0)}" y2="${sy(5)}" stroke="#999" stroke-width="1.2"/>`,
);

// the sling itself: one curved line through the four points
const c = SLING;
const d = `M ${pt(c[0])} C ${pt(c[1])} ${pt(c[2])} ${pt(c[3])}`;
svg.push(
  `<path d="${d}" fill="none" stroke="#2b3a42" stroke-width="3.2" stroke-linecap="round"/>`,
);

// The old points scattered on the sling by steps: same weights as
// `Curve.bezier( SLING, STEPS )`, so they do not move with this change.
const STEPS = 10;
for (let i = 0; i <= STEPS; i++) {
  const p = bezier(SLING, i / STEPS);
  svg.push(
    `<circle cx="${sx(p[0])}" cy="${sy(p[1])}" r="3.1" fill="#fcfcfa" stroke="#7f9199" stroke-width="1.2"/>`,
  );
}

// station-to-hook reaches and straight-below guides
for (const r of results) {
  svg.push(
    `<line x1="${sx(r.at[0])}" y1="${sy(r.at[1])}" x2="${sx(r.nearest.point[0])}" y2="${sy(r.nearest.point[1])}" stroke="#8a6d3b" stroke-width="1.2" stroke-dasharray="4 3"/>`,
  );
  svg.push(
    `<line x1="${sx(r.at[0])}" y1="${sy(r.at[1])}" x2="${sx(r.below.point[0])}" y2="${sy(r.below.point[1])}" stroke="#9aa4a9" stroke-width="1.1" stroke-dasharray="2 3"/>`,
  );
  // the part the station must reach out for: below-point to nearest point
  svg.push(
    `<line x1="${sx(r.below.point[0])}" y1="${sy(r.below.point[1])}" x2="${sx(r.nearest.point[0])}" y2="${sy(r.nearest.point[1])}" stroke="#b04a2f" stroke-width="1.4" stroke-dasharray="1 3"/>`,
  );
}

// Toe lines: dashed verticals through each station's x, from the station down
// to the sling. They make the "straight below" comparison readable.
for (const r of results) {
  svg.push(
    `<line x1="${sx(r.at[0])}" y1="${sy(r.at[1])}" x2="${sx(r.at[0])}" y2="${sy(r.below.point[1])}" stroke="#c7ced2" stroke-width="1" stroke-dasharray="6 4"/>`,
  );
}

// four bend points: hollow circles
for (const p of SLING) {
  svg.push(
    `<circle cx="${sx(p[0])}" cy="${sy(p[1])}" r="5.5" fill="#fcfcfa" stroke="#2b3a42" stroke-width="1.8"/>`,
  );
}
for (const [i, p] of SLING.entries()) {
  const dx = p[0] === 8 ? -10 : 10;
  const anchor = p[0] === 8 ? "end" : "start";
  svg.push(
    `<text x="${sx(p[0]) + dx}" y="${sy(p[1]) - 10}" font-size="10.5" fill="#5c6b73" text-anchor="${anchor}">${pair(p)}  (点 ${i})</text>`,
  );
}

// stations: hollow squares
for (const r of results) {
  svg.push(
    `<rect x="${sx(r.at[0]) - 6}" y="${sy(r.at[1]) - 6}" width="12" height="12" fill="#fcfcfa" stroke="#1f6fb2" stroke-width="2"/>`,
  );
  const anchor = r.at[0] > 4 ? "end" : "start";
  const dx = r.at[0] > 4 ? -11 : 11;
  svg.push(
    `<text x="${sx(r.at[0]) + dx}" y="${sy(r.at[1]) + 5}" font-size="12" fill="#1f6fb2" text-anchor="${anchor}">${esc(r.name)} 站位 (${r.at[0]}, ${r.at[1]})</text>`,
  );
}

// straight-below points: crosses, on the sling at the station's x
for (const r of results) {
  const x = sx(r.below.point[0]);
  const y = sy(r.below.point[1]);
  svg.push(
    `<path d="M ${x - 6} ${y - 6} L ${x + 6} ${y + 6} M ${x + 6} ${y - 6} L ${x - 6} ${y + 6}" stroke="#b04a2f" stroke-width="2" stroke-linecap="round"/>`,
  );
  svg.push(
    `<text x="${x + 9}" y="${y + 4}" font-size="10.5" fill="#b04a2f">正下方 ${pair(r.below.point)}</text>`,
  );
}

// hooks: filled dots, on the nearest point
for (const r of results) {
  const x = sx(r.nearest.point[0]);
  const y = sy(r.nearest.point[1]);
  svg.push(`<circle cx="${x}" cy="${y}" r="6" fill="#c2185b"/>`);
  const above = r.nearest.point[1] > 3;
  svg.push(
    `<text x="${x - 8}" y="${y + (above ? -11 : 18)}" font-size="11" fill="#c2185b" text-anchor="end">${esc(r.name)}扣点 ${pair(r.nearest.point)}｜${fixed(r.nearest.distance)}</text>`,
  );
}

// legend
const legend = [
  ["hollow-circle", "四个拉弯点"],
  ["curve", "吊索（弯线）"],
  ["step", "按步数的旧采样点（不动）"],
  ["hollow-square", "站位"],
  ["filled", "扣点（最近）"],
  ["cross", "脚下正下方的索（更远）"],
];
let ly = HEIGHT - 40;
let lx = MARGIN.left;
for (const [kind, label] of legend) {
  if (kind === "hollow-circle") {
    svg.push(
      `<circle cx="${lx + 7}" cy="${ly}" r="5" fill="#fcfcfa" stroke="#2b3a42" stroke-width="1.6"/>`,
    );
  } else if (kind === "curve") {
    svg.push(
      `<line x1="${lx}" y1="${ly}" x2="${lx + 15}" y2="${ly}" stroke="#2b3a42" stroke-width="3"/>`,
    );
  } else if (kind === "step") {
    svg.push(
      `<circle cx="${lx + 7}" cy="${ly}" r="3.1" fill="#fcfcfa" stroke="#7f9199" stroke-width="1.2"/>`,
    );
  } else if (kind === "hollow-square") {
    svg.push(
      `<rect x="${lx + 1}" y="${ly - 6}" width="12" height="12" fill="#fcfcfa" stroke="#1f6fb2" stroke-width="1.8"/>`,
    );
  } else if (kind === "filled") {
    svg.push(`<circle cx="${lx + 7}" cy="${ly}" r="5.5" fill="#c2185b"/>`);
  } else {
    svg.push(
      `<path d="M ${lx + 1} ${ly - 6} L ${lx + 13} ${ly + 6} M ${lx + 13} ${ly - 6} L ${lx + 1} ${ly + 6}" stroke="#b04a2f" stroke-width="2"/>`,
    );
  }
  svg.push(
    `<text x="${lx + 20}" y="${ly + 4}" font-size="11" fill="#444">${esc(label)}</text>`,
  );
  lx += 20 + label.length * 12 + 16;
}
svg.push("</svg>");
writeFileSync(join(OUT, "sling-hooks.svg"), svg.join("\n") + "\n");

// --- console ---------------------------------------------------------------

console.log(report);

if (process.argv.includes("--png")) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 2,
  });
  await page.goto(
    "file://" + join(OUT, "sling-hooks.svg").replaceAll("\\", "/"),
  );
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: join(OUT, "sling-hooks.png"),
    clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
  });
  await browser.close();
  console.log(`Wrote ${join(OUT, "sling-hooks.png")}`);
}
