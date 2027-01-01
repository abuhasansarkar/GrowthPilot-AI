// Everything that stands still in the harbor, and the paper that is folded.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  Matrix4,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { brands, glowFrom } from "../../../../packages/ui/lib/brands";

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => t * t * (3 - 2 * t);
export const span = (v: number, a: number, b: number) =>
  ease(clamp((v - a) / (b - a)));
// The same number for the same input, so the coast looks the same on every visit.
export const hash = (...n: number[]) => {
  const v = Math.sin(
    n.reduce((sum, x, i) => sum + x * [127.1, 311.7, 74.7, 53.3][i % 4]!, 0),
  );
  const r = v * 43758.5453;
  return r - Math.floor(r);
};

export const paint = {
  cream: "#fff3da",
  coral: "#e5603c",
  deep: "#123f47",
  ink: "#0d2d35",
  lamp: "#ffd98c",
  mint: "#8ff0b6",
  paper: "#fffdf6",
  rock: "#3f6f70",
  rockDark: "#2a5459",
  sand: "#e9cf9f",
  grass: "#4f9a78",
  leaf: "#2f7d66",
  woodA: "#dcb888",
  woodB: "#cda673",
  pile: "#7b5d43",
};
// The channels in the order of the islands, each with the color of its planes.
export const channelPaint: readonly (readonly [string, string])[] = [
  ["WordPress", "#21759b"],
  ["Facebook", "#0866ff"],
  ["Instagram", "#d62976"],
  ["LinkedIn", "#0a66c2"],
  ["Google Business", "#34a853"],
  ["Threads", "#1b1b1b"],
  ["Pinterest", "#e60023"],
];
// x, z, size and turn of each island, in the same order as the channels.
export const islands = [
  [15.5, -30, 1, -0.4],
  [7, -36, 1.15, -0.1],
  [-2.5, -28, 0.85, 0],
  [-9.5, -36, 1.05, 0.2],
  [-19, -31, 1.1, 0.5],
  [23, -36, 1.1, -0.5],
  [-28, -38, 1, 0.7],
] as const;
export const pierX = 1.2,
  deckY = 0.86;

export type Place = {
  x?: number;
  y?: number;
  z?: number;
  turn?: number;
  tilt?: number;
  size?: number | [number, number, number];
};
export function colored(shape: BufferGeometry, color: string, p: Place = {}) {
  const flat = shape.index ? shape.toNonIndexed() : shape;
  flat.deleteAttribute("uv");
  const c = new Color(color),
    count = flat.getAttribute("position").count,
    colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) c.toArray(colors, i * 3);
  flat.setAttribute("color", new BufferAttribute(colors, 3));
  const s = p.size ?? 1;
  const [a, b, c2] = typeof s === "number" ? [s, s, s] : s;
  const m = new Matrix4().makeScale(a, b, c2);
  if (p.tilt) m.premultiply(new Matrix4().makeRotationX(p.tilt));
  if (p.turn) m.premultiply(new Matrix4().makeRotationY(p.turn));
  m.premultiply(new Matrix4().makeTranslation(p.x ?? 0, p.y ?? 0, p.z ?? 0));
  return flat.applyMatrix4(m);
}
export function rough(shape: BufferGeometry, amount: number, seed: number) {
  const pos = shape.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const r = (n: number) => Math.round(n * 40);
    const k = 1 + (hash(r(x), r(y), r(z), seed) - 0.5) * amount;
    const lift = (hash(r(z), r(x), r(y), seed + 3) - 0.5) * amount * 0.35;
    pos.setXYZ(i, x * k, x || z ? y + lift : y, z * k);
  }
  return shape;
}
export const rock = (
  top: number,
  base: number,
  h: number,
  sides: number,
  seed: number,
) => rough(new CylinderGeometry(top, base, h, sides, 3), 0.3, seed);
// A roof with two slopes.
export function gable(w: number, h: number, d: number) {
  const [x, z] = [w / 2, d / 2];
  const p = [
    [-x, 0, z, x, 0, z, 0, h, z],
    [x, 0, -z, -x, 0, -z, 0, h, -z],
    [-x, 0, -z, -x, 0, z, 0, h, z, -x, 0, -z, 0, h, z, 0, h, -z],
    [x, 0, z, x, 0, -z, 0, h, -z, x, 0, z, 0, h, -z, 0, h, z],
    [-x, 0, -z, x, 0, -z, x, 0, z, -x, 0, -z, x, 0, z, -x, 0, z],
  ].flat();
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
  g.computeVertexNormals();
  return g;
}
export function house(
  x: number,
  y: number,
  z: number,
  turn: number,
  size: number,
  roof: string,
) {
  const at = (dx: number, dy: number, dz: number): Place => ({
    x: x + (dx * Math.cos(turn) + dz * Math.sin(turn)) * size,
    y: y + dy * size,
    z: z + (-dx * Math.sin(turn) + dz * Math.cos(turn)) * size,
    turn,
    size,
  });
  return [
    colored(new BoxGeometry(1.5, 0.9, 1.1), paint.cream, at(0, 0.45, 0)),
    colored(gable(1.8, 0.62, 1.4), roof, at(0, 0.88, 0)),
    colored(
      new BoxGeometry(0.28, 0.52, 0.04),
      paint.deep,
      at(0.38, 0.26, 0.56),
    ),
    colored(new BoxGeometry(0.2, 0.5, 0.2), paint.cream, at(-0.45, 1.3, -0.1)),
  ];
}
export function tree(x: number, y: number, z: number, size: number) {
  return [
    colored(new CylinderGeometry(0.06, 0.08, 0.4, 5), paint.pile, {
      x,
      y: y + 0.2 * size,
      z,
      size,
    }),
    colored(new ConeGeometry(0.42, 0.85, 6), paint.leaf, {
      x,
      y: y + 0.72 * size,
      z,
      size,
      turn: x,
    }),
    colored(new ConeGeometry(0.3, 0.7, 6), paint.grass, {
      x,
      y: y + 1.16 * size,
      z,
      size,
      turn: z,
    }),
  ];
}
export function coast() {
  const parts: BufferGeometry[] = [];
  const put = (...g: BufferGeometry[]) => parts.push(...g);
  // Headland with the lighthouse, and the shore where the pier begins.
  put(
    colored(rock(3.5, 5.4, 2.6, 13, 1), paint.rock, {
      x: 7.9,
      y: 0.7,
      z: -6.2,
    }),
    colored(rock(3.3, 3.7, 0.4, 13, 2), paint.grass, {
      x: 7.9,
      y: 2.02,
      z: -6.2,
    }),
    colored(rock(1.5, 2.9, 1.5, 9, 3), paint.rockDark, {
      x: 4.3,
      y: 0.2,
      z: -8.4,
    }),
    colored(rock(1.2, 2.3, 1.1, 8, 4), paint.rock, {
      x: 11.9,
      y: 0.2,
      z: -9.2,
    }),
    colored(rock(4.6, 6.6, 1.5, 14, 5), paint.rockDark, {
      x: 7.8,
      y: 0.05,
      z: 3.4,
    }),
    colored(rock(4.4, 4.8, 0.3, 14, 6), paint.sand, {
      x: 7.8,
      y: 0.78,
      z: 3.4,
    }),
    colored(rock(2.6, 3, 0.5, 11, 7), paint.grass, { x: 9.2, y: 0.95, z: 2.6 }),
  );
  for (let i = 0; i < 9; i++)
    put(
      colored(
        rough(new IcosahedronGeometry(0.3 + hash(i, 9) * 0.45, 0), 0.5, i),
        i % 2 ? paint.rock : paint.rockDark,
        {
          x: 3 + hash(i, 1) * 3.4 - (i % 3),
          y: 0.05,
          z: -4.5 - hash(i, 2) * 7,
        },
      ),
    );
  // Lighthouse: five bands that get narrower.
  const [lx, lz, ly] = [7.5, -6.4, 2.15];
  for (let i = 0; i < 5; i++) {
    const r = (k: number) => 1.02 - k * 0.078;
    put(
      colored(
        new CylinderGeometry(r(i + 1), r(i), 0.98, 18),
        i % 2 ? paint.coral : paint.cream,
        { x: lx, y: ly + 0.49 + i * 0.98, z: lz },
      ),
    );
  }
  const top = ly + 4.9;
  put(
    colored(new CylinderGeometry(0.98, 0.78, 0.2, 18), paint.deep, {
      x: lx,
      y: top + 0.1,
      z: lz,
    }),
    colored(new TorusGeometry(0.93, 0.025, 5, 24), paint.cream, {
      x: lx,
      y: top + 0.52,
      z: lz,
      tilt: Math.PI / 2,
    }),
    colored(new CylinderGeometry(0.5, 0.5, 0.14, 14), paint.deep, {
      x: lx,
      y: top + 0.27,
      z: lz,
    }),
    colored(new ConeGeometry(0.72, 0.66, 14), paint.coral, {
      x: lx,
      y: top + 1.4,
      z: lz,
    }),
    colored(new SphereGeometry(0.1, 8, 6), paint.cream, {
      x: lx,
      y: top + 1.78,
      z: lz,
    }),
    colored(new BoxGeometry(0.44, 0.86, 0.1), paint.deep, {
      x: lx - 0.42,
      y: ly + 0.43,
      z: lz + 0.92,
      turn: -0.42,
    }),
  );
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    put(
      colored(new BoxGeometry(0.03, 0.36, 0.03), paint.cream, {
        x: lx + Math.cos(a) * 0.93,
        y: top + 0.36,
        z: lz + Math.sin(a) * 0.93,
      }),
    );
  }
  put(
    ...house(9.9, 2.16, -5, -0.35, 1.05, paint.coral),
    ...house(9.9, 1.1, 2.3, -0.7, 1.15, paint.deep),
    ...tree(10.4, 2.1, -7.2, 1.2),
    ...tree(9.4, 2.1, -7.9, 0.95),
    ...tree(5.6, 1.95, -5.4, 0.7),
    ...tree(7.6, 1, 2.5, 1),
    ...tree(11.4, 1, 3.7, 1.25),
    ...tree(8.2, 1, 0.9, 0.75),
  );
  // The pier is the runway.
  for (let i = 0; i < 40; i++)
    put(
      colored(
        new BoxGeometry(4, 0.12, 0.43),
        hash(i, 5) > 0.45 ? paint.woodA : paint.woodB,
        {
          x: pierX + (hash(i, 6) - 0.5) * 0.08,
          y: deckY - 0.06,
          z: 8.6 - i * 0.475,
        },
      ),
    );
  for (const side of [-1, 1]) {
    put(
      colored(new BoxGeometry(0.16, 0.2, 19), paint.pile, {
        x: pierX + side * 1.86,
        y: deckY - 0.2,
        z: -0.7,
      }),
    );
    for (let i = 0; i < 7; i++)
      put(
        colored(new CylinderGeometry(0.12, 0.14, 2, 7), paint.pile, {
          x: pierX + side * 1.9,
          y: 0.1,
          z: -9.8 + i * 2.95,
        }),
      );
  }
  for (let i = 0; i < 9; i++)
    put(
      colored(new BoxGeometry(0.1, 0.02, 0.85), paint.paper, {
        x: pierX,
        y: deckY + 0.01,
        z: -7.6 + i * 1.75,
      }),
    );
  for (let i = 0; i < 6; i++)
    put(
      colored(new BoxGeometry(0.26, 0.02, 0.9), paint.paper, {
        x: pierX - 1.3 + i * 0.52,
        y: deckY + 0.01,
        z: -9.4,
      }),
    );
  // One island for each channel.
  islands.forEach(([x, z, size, turn], i) => {
    const s = size;
    put(
      colored(
        rock(2.2, 3.3, 1.5, 10, 20 + i),
        i % 2 ? paint.rock : paint.rockDark,
        { x, y: 0.25, z, size: s },
      ),
      colored(rock(2.05, 2.35, 0.3, 10, 30 + i), paint.grass, {
        x,
        y: 0.98 * s,
        z,
        size: s,
      }),
      ...house(
        x + 0.95 * s,
        1.1 * s,
        z - 0.6 * s,
        turn,
        0.72 * s,
        i % 2 ? paint.coral : paint.deep,
      ),
      ...tree(x - 1.25 * s, 1.05 * s, z - 0.7 * s, 0.95 * s),
      ...tree(x - 0.7 * s, 1.05 * s, z - 1.15 * s, 0.7 * s),
      colored(new CylinderGeometry(0.86, 0.9, 0.1, 18), paint.paper, {
        x: x - 0.1 * s,
        y: 1.18 * s,
        z: z + 0.95 * s,
        size: s,
      }),
      colored(new CylinderGeometry(0.66, 0.66, 0.04, 18), channelPaint[i]![1], {
        x: x - 0.1 * s,
        y: 1.25 * s,
        z: z + 0.95 * s,
        size: s,
      }),
      // The pole ends at the lower edge of the sign and never crosses the logo.
      colored(new BoxGeometry(0.1, 1.85, 0.1), paint.pile, {
        x: x - 0.15 * s,
        y: 1.87 * s,
        z: z - 0.35 * s,
        size: s,
      }),
    );
  });
  // Hills far behind the islands.
  for (let i = 0; i < 9; i++)
    put(
      colored(
        rock(1.5, 9 + hash(i, 4) * 6, 3 + hash(i, 7) * 4.5, 9, 50 + i),
        paint.rock,
        {
          x: -58 + i * 14.5,
          y: 0.6,
          z: -66 - hash(i, 3) * 10,
        },
      ),
    );
  return mergeGeometries(parts);
}
// One sheet of paper: four strips that are flat at 0 and a dart at 1.
export const sheet = (() => {
  const flat: number[] = [],
    dart: number[] = [],
    tint: number[] = [];
  for (const s of [-1, 1]) {
    const a = [
      [0, 0, 0.7],
      [s * 0.17, 0, 0.7],
      [s * 0.5, 0, 0.7],
      [0, 0, -0.7],
      [s * 0.17, 0, -0.7],
      [s * 0.5, 0, -0.7],
    ];
    const b = [
      [0, -0.03, 0.78],
      [s * 0.012, 0.03, 0.78],
      [s * 0.03, 0.03, 0.72],
      [0, -0.27, -0.58],
      [s * 0.05, 0.1, -0.64],
      [s * 0.6, 0.19, -0.64],
    ];
    for (const v of [0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4]) {
      flat.push(...a[v]!);
      dart.push(...b[v]!);
    }
    tint.push(1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0);
  }
  return { flat, dart, tint };
})();
export function paperPlane(color: string) {
  const g = new BufferGeometry();
  const body = new Color(paint.paper),
    keel = new Color(color);
  g.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(sheet.dart), 3),
  );
  g.setAttribute(
    "color",
    new BufferAttribute(
      new Float32Array(sheet.tint.flatMap((t) => (t ? keel : body).toArray())),
      3,
    ),
  );
  g.computeVertexNormals();
  return g;
}
export function fold(g: BufferGeometry, amount: number) {
  const pos = g.getAttribute("position") as BufferAttribute;
  for (let i = 0; i < pos.array.length; i++)
    pos.array[i] = mix(sheet.flat[i]!, sheet.dart[i]!, amount);
  pos.needsUpdate = true;
}
export function paperBoat() {
  const hull = (s: number) => [
    [0, 0, 0.5],
    [s * 0.3, 0.32, 0],
    [0, 0.36, 0.95],
    [0, 0, 0.5],
    [0, 0, -0.5],
    [s * 0.3, 0.32, 0],
    [0, 0, -0.5],
    [0, 0.36, -0.95],
    [s * 0.3, 0.32, 0],
  ];
  const sail = (s: number) => [
    [0, 0.95, 0],
    [s * 0.14, 0.2, 0.46],
    [s * 0.14, 0.2, -0.46],
  ];
  const at = (rows: number[][], color: string) => {
    const g = new BufferGeometry();
    g.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(rows.flat()), 3),
    );
    g.computeVertexNormals();
    return colored(g, color);
  };
  return mergeGeometries([
    at([...hull(1), ...hull(-1)], paint.paper),
    at([...sail(1), ...sail(-1)], paint.mint),
  ]);
}
// A white board with the real logo of the channel.
export function sign(name: string) {
  const brand = brands[name]!,
    size = 256,
    logo = brand.form === "disc" ? 196 : 212,
    edge = (size - logo) / 2;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d")!;
  x.fillStyle = "#fffdf6";
  x.beginPath();
  x.roundRect(0, 0, size, size, 58);
  x.fill();
  if (typeof brand.ground === "string") x.fillStyle = brand.ground;
  else {
    const at = [edge + logo * glowFrom.x, edge + logo * glowFrom.y] as const,
      g = x.createRadialGradient(...at, 0, ...at, logo * glowFrom.reach);
    for (const [stop, color] of brand.ground) g.addColorStop(stop, color);
    x.fillStyle = g;
  }
  // White on the white board needs no ground of its own.
  if (brand.ground !== "#ffffff") {
    x.beginPath();
    x.roundRect(edge, edge, logo, logo, logo * 0.23);
    x.fill();
  }
  const wide = logo * brand.fill;
  x.translate((size - wide) / 2, (size - wide) / 2);
  x.scale(wide / 24, wide / 24);
  for (const [path, color] of brand.parts) {
    x.fillStyle = color;
    x.fill(new Path2D(path));
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
export function glow() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!,
    g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}
