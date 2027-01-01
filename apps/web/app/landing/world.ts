// The harbor behind the home page. Every post is a paper plane on the pier, every
// channel is an island, and every quote request comes back as a paper boat.
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import { skyShader, seaShader, beamShader, trailShader } from "./shaders";
import {
  clamp,
  mix,
  ease,
  span,
  hash,
  paint,
  channelPaint,
  islands,
  pierX,
  deckY,
  rough,
  coast,
  paperPlane,
  fold,
  paperBoat,
  sign,
  glow,
} from "./shapes";

export type Signal = "held" | "cleared" | "draft";
export type World = {
  // 0 is the first screen, 1 to 4 are the steps below it.
  // On a phone the harbor moves up by lift, 0 to 1, when the card slides in.
  scroll(progress: number, lift?: number): void;
  pointer(x: number, y: number): void;
  // The runway lamps show the decision on the first screen and in the approval step.
  signal(step: "first" | "approve", value: Signal): void;
  // The post with this number leaves for its channel.
  launch(index: number): void;
  // The sheet opens and is folded again as a new version.
  refold(index: number): void;
  reset(): void;
  // Waiting planes stay on the pier.
  hold(paused: boolean): void;
  resize(): void;
  visible(on: boolean): void;
  dispose(): void;
};
type Options = {
  still: boolean;
  // Where the waiting plane is on the screen, in CSS pixels.
  onAnchor(x: number, y: number, shown: boolean): void;
  onReady(): void;
};

// Two posts for each of the four weeks. The far pair leaves first.
const berths = Array.from({ length: 8 }, (_, i) => ({
  x: pierX + (i % 2 ? 0.86 : -0.86),
  z: -6.6 + Math.floor(i / 2) * 2.9 + (i % 2 ? 0.55 : 0),
  // Facebook, WordPress and Instagram first, as on the sample card.
  channel: [1, 0, 2, 1, 4, 2, 0, 3][i]!,
}));

// Three sample posts stand in line on the first screen.
const line = [
  new Vector3(pierX - 0.1, deckY + 0.38, -3.4),
  new Vector3(pierX + 0.75, deckY + 0.38, -0.7),
  new Vector3(pierX - 0.75, deckY + 0.38, 0.9),
];

// Sky, sea and light from before dawn to morning, one entry for each step.
const hours = [
  {
    top: "#031822",
    mid: "#0f4b57",
    low: "#ef8a5a",
    sea: "#0c3b45",
    shine: "#ffb27a",
    sun: -0.012,
    night: 1,
    fill: 1.05,
    fillSky: "#6fb0b8",
    fillGround: "#1a3e46",
    key: 0.8,
    keyColor: "#ffd9b8",
  },
  {
    top: "#0d3a48",
    mid: "#3d8d8d",
    low: "#ffc48d",
    sea: "#15606a",
    shine: "#ffd09a",
    sun: 0.035,
    night: 0.62,
    fill: 1.7,
    fillSky: "#a9d6d2",
    fillGround: "#3a6a68",
    key: 1.5,
    keyColor: "#ffe0bd",
  },
  {
    top: "#1f6472",
    mid: "#7dbfb4",
    low: "#ffdcab",
    sea: "#1f7f86",
    shine: "#ffe4b5",
    sun: 0.09,
    night: 0.3,
    fill: 1.9,
    fillSky: "#cdeae2",
    fillGround: "#5b8a80",
    key: 1.9,
    keyColor: "#ffeacd",
  },
  {
    top: "#4aa5b0",
    mid: "#b4e0d6",
    low: "#ffeccb",
    sea: "#2c989b",
    shine: "#fff0cf",
    sun: 0.17,
    night: 0.06,
    fill: 2.05,
    fillSky: "#e6f6f0",
    fillGround: "#7fa99a",
    key: 2,
    keyColor: "#fff2dc",
  },
  {
    top: "#7cc8cb",
    mid: "#d3efe6",
    low: "#f2f8ef",
    sea: "#3aa9a6",
    shine: "#fffbe8",
    sun: 0.3,
    night: 0,
    fill: 2.15,
    fillSky: "#f2fbf7",
    fillGround: "#93b8a8",
    key: 2.05,
    keyColor: "#fff8e8",
  },
];
// Camera position, point of interest, and where that point sits on the screen.
type Shot = {
  at: [number, number, number];
  to: [number, number, number];
  // Shift of the picture as a part of the width, on a wide screen.
  side: number;
  // The same on a screen that is nearly square, if it should be more.
  square?: number;
  // Shift as a part of the height and extra distance, on a tall screen.
  rise: number;
  back: number;
  // Another view for a tall screen, where the wide one would cut too much.
  tall?: { at: Shot["at"]; to: Shot["to"]; fov: number };
};
const shots: Shot[] = [
  {
    at: [-2.6, 4, 13.4],
    to: [2.7, 4.9, -8],
    side: 0.17,
    rise: -0.16,
    back: 1,
    tall: { at: [-1.5, 4.6, 15], to: [3.3, 4, -8], fov: 53 },
  },
  { at: [-6.8, 9.8, 9], to: [1.3, 0, -2.3], side: 0.17, rise: 0.2, back: 1.3 },
  {
    at: [-2.9, 2.3, 0.4],
    to: [1.3, 1.75, -7.4],
    side: 0.21,
    rise: 0.2,
    back: 1.35,
  },
  {
    at: [4.2, 9.8, 13.5],
    to: [-0.2, 1.6, -18],
    side: 0.15,
    rise: 0.2,
    back: 1.2,
  },
  {
    at: [-16.5, 5.8, -13],
    to: [2, 2.9, -3.2],
    side: 0.24,
    square: 0.36,
    rise: 0.2,
    back: 1,
    tall: { at: [-15, 6, -15], to: [2.1, 3, -4.7], fov: 50 },
  },
];

type Plane = {
  mesh: Mesh<BufferGeometry, MeshLambertMaterial>;
  path: CatmullRomCurve3;
  trail: Mesh<TubeGeometry, ShaderMaterial>;
  seat: Vector3;
  // Below 0 it waits on the pier, from 0 to 1 it flies, at 1 it has arrived.
  trip: number;
  // A new version: 0 to 1 while the sheet opens and closes.
  redo: number;
  // It left from the first screen.
  sent: boolean;
  // Place in the line of the first screen, and the way out from its front.
  line: number;
  exit?: { path: CatmullRomCurve3; trail: Plane["trail"] };
  size: number;
};

export function createWorld(canvas: HTMLCanvasElement, o: Options): World {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  const scene = new Scene(),
    camera = new PerspectiveCamera(36, 1, 0.1, 260);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const trash: { dispose(): void }[] = [renderer];
  const keep = <T extends { dispose(): void }>(x: T) => {
    trash.push(x);
    return x;
  };

  const colorUniform = (hex = "#000000") => ({ value: new Color(hex) });
  const shared = {
    top: colorUniform(),
    mid: colorUniform(),
    low: colorUniform(),
    sea: colorUniform(),
    shine: colorUniform(),
    sunDir: { value: new Vector3() },
    night: { value: 1 },
    time: { value: 0 },
    lampAt: { value: new Vector3(7.5, 7.8, -6.4) },
    lampColor: colorUniform(paint.lamp),
    lamp: { value: 1 },
  };
  const sky = new Mesh(
    keep(new SphereGeometry(200, 32, 24)),
    keep(
      new ShaderMaterial({
        ...skyShader,
        uniforms: shared,
        side: BackSide,
        depthWrite: false,
      }),
    ),
  );
  sky.renderOrder = -1;
  const sea = new Mesh(
    keep(
      new PlaneGeometry(210, 170, 190, 150)
        .rotateX(-Math.PI / 2)
        .translate(0, 0, -45),
    ),
    keep(new ShaderMaterial({ ...seaShader, uniforms: shared })),
  );
  const solid = keep(
    new MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  );
  const land = new Mesh(keep(coast()), solid);
  land.castShadow = land.receiveShadow = true;
  scene.add(sky, sea, land);
  const fog = new Fog("#000", 24, 96);
  scene.fog = fog;

  const fill = new HemisphereLight("#fff", "#fff", 1),
    key = new DirectionalLight("#fff", 1);
  key.position.set(-9, 13, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = key.shadow.camera.bottom = -15;
  key.shadow.camera.right = key.shadow.camera.top = 15;
  key.shadow.camera.far = 50;
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.04;
  key.target.position.set(4, 0, -3);
  const rim = new DirectionalLight("#fff", 1);
  rim.position.set(1, 1.6, -14);
  const lampLight = new PointLight(paint.lamp, 40, 26, 1.6);
  lampLight.position.set(7.5, 7.9, -6.4);
  scene.add(fill, key, key.target, rim, lampLight);

  // Lamp, windows and beam.
  const lampGlass = keep(new MeshBasicMaterial({ color: paint.lamp }));
  const lampMesh = new Mesh(
    keep(new CylinderGeometry(0.42, 0.42, 0.74, 14)),
    lampGlass,
  );
  lampMesh.position.set(7.5, 7.78, -6.4);
  const beamUniforms = {
    color: colorUniform(paint.lamp),
    power: { value: 0.5 },
  };
  const beamMaterial = keep(
    new ShaderMaterial({
      ...beamShader,
      uniforms: beamUniforms,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
    }),
  );
  const beam = new Group();
  const cone = keep(
    new CylinderGeometry(0.16, 2.5, 30, 28, 1, true)
      .translate(0, -15, 0)
      .rotateX(-Math.PI / 2),
  );
  beam.add(new Mesh(cone, beamMaterial));
  beam.position.copy(lampMesh.position);
  scene.add(lampMesh, beam);

  // Channel signs on the islands.
  const signShape = keep(new PlaneGeometry(1.7, 1.7));
  const signs = islands.map(([x, z, size], i) => {
    const m = new Mesh(
      signShape,
      keep(
        new MeshBasicMaterial({
          map: keep(sign(channelPaint[i]![0])),
          transparent: true,
          // The dawn does not tint a logo. It keeps the colors of its owner.
          fog: false,
          toneMapped: false,
        }),
      ),
    );
    m.position.set(x - 0.15 * size, 3.75 * size, z - 0.18 * size);
    m.scale.setScalar(size * 1.25);
    scene.add(m);
    return m;
  });

  // Runway lamps with a soft glow. They show whether anything may leave.
  const lampSpots = Array.from(
    { length: 14 },
    (_, i) =>
      new Vector3(
        pierX + (i % 2 ? 1.86 : -1.86),
        deckY + 0.1,
        -9 + Math.floor(i / 2) * 2.45,
      ),
  );
  const bulbs = new InstancedMesh(
    keep(new SphereGeometry(0.085, 8, 6)),
    keep(new MeshBasicMaterial()),
    lampSpots.length,
  );
  const halo = keep(new BufferGeometry());
  const windows = [
    [9.45, 2.75, -4.35],
    [9.3, 1.75, 2.95],
    ...islands.map(([x, z, s]) => [x + 0.75 * s, 1.5 * s, z - 0.1 * s]),
  ];
  const spots = [
    ...lampSpots.map((v) => v.toArray()),
    ...windows,
    [7.5, 7.85, -6.4],
  ];
  halo.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(spots.flat()), 3),
  );
  const haloColor = new BufferAttribute(new Float32Array(spots.length * 3), 3);
  halo.setAttribute("color", haloColor);
  const haloMaterial = keep(
    new PointsMaterial({
      size: 1.15,
      map: keep(glow()),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
    }),
  );
  scene.add(bulbs, new Points(halo, haloMaterial));
  const m4 = new Matrix4();
  lampSpots.forEach((v, i) =>
    bulbs.setMatrixAt(i, m4.makeTranslation(v.x, v.y, v.z)),
  );

  // Clouds, gulls and boats.
  const puff = keep(new IcosahedronGeometry(1, 1));
  rough(puff, 0.16, 8);
  const cloudPaint = keep(
    new MeshLambertMaterial({
      color: "#fffaf0",
      flatShading: true,
      transparent: true,
      opacity: 0.94,
    }),
  );
  const clouds = Array.from({ length: 7 }, (_, i) => {
    const g = new Group();
    const n = 3 + Math.floor(hash(i, 2) * 2.9);
    for (let k = 0; k < n; k++) {
      const m = new Mesh(puff, cloudPaint);
      const middle = 1 - Math.abs(k - (n - 1) / 2) / n,
        s = (0.8 + hash(i, k, 3) * 0.7) * (0.55 + middle);
      m.scale.set(s * 1.25, s * 0.95, s);
      m.position.set((k - (n - 1) / 2) * 1.75, s * 0.55, hash(k, i) * 1.2);
      g.add(m);
    }
    g.position.set(-46 + i * 15.5, 11 + hash(i, 5) * 9, -48 - hash(i, 6) * 14);
    scene.add(g);
    return g;
  });
  const gullShape = keep(new BufferGeometry());
  gullShape.setAttribute(
    "position",
    new BufferAttribute(
      new Float32Array([
        0, 0, 0.16, 0, 0, -0.14, -0.75, 0, -0.1, 0, 0, 0.16, 0.75, 0, -0.1, 0,
        0, -0.14,
      ]),
      3,
    ),
  );
  gullShape.computeVertexNormals();
  const gullPaint = keep(
    new MeshLambertMaterial({
      color: "#ffffff",
      side: DoubleSide,
      flatShading: true,
    }),
  );
  const gulls = Array.from({ length: 5 }, () => {
    const m = new Mesh(gullShape.clone(), gullPaint);
    keep(m.geometry);
    scene.add(m);
    return m;
  });
  const boatShape = keep(paperBoat()),
    boatPaint = keep(
      new MeshLambertMaterial({
        vertexColors: true,
        flatShading: true,
        side: DoubleSide,
      }),
    );
  const boats = Array.from({ length: 6 }, (_, i) => {
    const mesh = new Mesh(boatShape, boatPaint);
    mesh.castShadow = true;
    mesh.scale.setScalar(1.05);
    const dock = -6.5 + i * 2.1;
    const path = new CatmullRomCurve3([
      new Vector3(-4 + i * 0.8, 0.05, -27),
      new Vector3(-3.4 - (i % 2) * 2, 0.05, -17),
      new Vector3(-2.9 - (i % 2) * 2, 0.05, dock - 5),
      new Vector3(pierX - 3.1 - (i % 2) * 1.5, 0.05, dock),
    ]);
    scene.add(mesh);
    return { mesh, path };
  });

  const ways = (seat: Vector3, channel: number, i: number) => {
    const [ix, iz, size] = islands[channel]!,
      { x, z } = seat;
    const pad = new Vector3(
      ix - 0.1 * size,
      1.32 * size + 0.3,
      iz + 0.95 * size,
    );
    const path = new CatmullRomCurve3(
      [
        seat,
        new Vector3(mix(x, pierX, 0.5), deckY + 0.5, z - 2.4),
        new Vector3(pierX + (ix - pierX) * 0.05, 2.3, Math.min(z - 6, -10.5)),
        new Vector3(pierX + (ix - pierX) * 0.36, 5.4 + (i % 3) * 0.7, -17),
        new Vector3(pierX + (ix - pierX) * 0.8, 4.6, mix(-17, iz, 0.62)),
        pad,
      ],
      false,
      "centripetal",
    );
    const trail = new Mesh(
      keep(new TubeGeometry(path, 90, 0.035, 5)),
      keep(
        new ShaderMaterial({
          ...trailShader,
          uniforms: {
            head: { value: 0 },
            shown: { value: 0 },
            dashes: { value: 46 },
            color: colorUniform(paint.paper),
          },
          transparent: true,
          depthWrite: false,
        }),
      ),
    );
    scene.add(trail);
    return { path, trail };
  };
  const planes: Plane[] = berths.map(({ x, z, channel }, i) => {
    const seat = new Vector3(x, deckY + 0.38, z);
    const mesh = new Mesh(
      keep(paperPlane(channelPaint[channel]![1])),
      keep(
        new MeshLambertMaterial({
          emissive: paint.paper,
          vertexColors: true,
          flatShading: true,
          side: DoubleSide,
        }),
      ),
    );
    mesh.castShadow = true;
    scene.add(mesh);
    return {
      mesh,
      ...ways(seat, channel, i),
      seat,
      trip: -1,
      redo: -1,
      sent: false,
      size: 1,
      line: i,
      exit: i < 3 ? ways(line[0]!, channel, i) : undefined,
    };
  });

  /* State */
  const signals: Record<"first" | "approve", Signal> = {
    first: "held",
    approve: "cleared",
  };
  let goal = 0,
    now = 0,
    lift = 0,
    liftNow = 0,
    px = 0,
    py = 0,
    sx = 0,
    sy = 0,
    paused = false,
    wait = 0.6,
    spin = 3.5,
    traffic = false,
    on = true,
    raf = 0,
    last = 0,
    slow = 0,
    sharpest = 2,
    prepared = false,
    frames = 0,
    ready = false,
    gone = false;
  const white = new Color("#ffffff"),
    lampShade = new Color(paint.coral),
    a = new Color(),
    b = new Color(),
    at = new Vector3(),
    to = new Vector3(),
    at2 = new Vector3(),
    to2 = new Vector3(),
    dir = new Vector3(),
    next = new Vector3();

  function setHour(p: number) {
    const i = Math.min(3, Math.floor(p)),
      f = p - i,
      x = hours[i]!,
      y = hours[i + 1]!;
    for (const k of ["top", "mid", "low", "sea", "shine"] as const)
      shared[k].value.copy(a.set(x[k])).lerp(b.set(y[k]), f);
    const num = (k: "sun" | "night" | "fill" | "key") => mix(x[k], y[k], f);
    shared.sunDir.value.set(0.17, num("sun"), -1).normalize();
    shared.night.value = num("night");
    fill.intensity = num("fill");
    fill.color.copy(a.set(x.fillSky)).lerp(b.set(y.fillSky), f);
    fill.groundColor.copy(a.set(x.fillGround)).lerp(b.set(y.fillGround), f);
    key.intensity = num("key");
    key.color.copy(a.set(x.keyColor)).lerp(b.set(y.keyColor), f);
    rim.color.copy(shared.shine.value);
    rim.intensity = mix(1.5, 0.7, clamp(p / 3));
    fog.color
      .copy(shared.low.value)
      .lerp(shared.mid.value, 0.35 + 0.3 * num("night"));
    haloMaterial.opacity = 0.25 + 0.75 * num("night");
    lampLight.intensity = 60 * num("night");
    cloudPaint.opacity = mix(0.5, 0.95, clamp(p));
  }
  function setCamera(p: number) {
    const i = Math.min(3, Math.floor(p)),
      // The camera rests at each step and moves between them.
      f = span(p - i, 0.12, 0.88),
      x = shots[i]!,
      y = shots[i + 1]!;
    const w = canvas.clientWidth || 1,
      h = canvas.clientHeight || 1,
      tall = clamp((1.15 - w / h) / 0.5);
    const place = (s: Shot, from: Vector3, toward: Vector3) => {
      from.set(...s.at);
      toward.set(...s.to);
      from
        .sub(toward)
        .multiplyScalar(mix(1, s.back, tall))
        .add(toward);
      if (!s.tall) return 36;
      from.lerp(next.set(...s.tall.at), tall);
      toward.lerp(next.set(...s.tall.to), tall);
      return mix(36, s.tall.fov, tall);
    };
    camera.fov = mix(place(x, at, to), place(y, at2, to2), f);
    at.lerp(at2, f);
    to.lerp(to2, f);
    at.x += sx * 0.55;
    at.y = Math.max(0.9, at.y - sy * 0.3);
    camera.position.copy(at);
    camera.lookAt(to);
    const beside = (s: Shot) =>
        mix(s.side, s.square ?? s.side, clamp((1.62 - w / h) / 0.3)),
      side = mix(mix(beside(x), beside(y), f), 0, tall),
      rise = mix(0, mix(x.rise + liftNow * 0.2, y.rise, f), tall);
    camera.setViewOffset(w, h, -side * w, rise * h, w, h);
    // The label of the waiting plane is placed before the picture is drawn.
    camera.updateMatrixWorld();
  }
  function pose(p: Plane, t: number) {
    const k = clamp(t),
      { path } = (p.sent && p.exit) || p;
    path.getPointAt(k, p.mesh.position);
    path.getTangentAt(Math.min(0.995, k), dir);
    path.getTangentAt(Math.min(1, k + 0.04), next);
    const roll =
      clamp((next.x - dir.x) * -3.4, -0.8, 0.8) * Math.sin(k * Math.PI);
    // It lands level.
    dir.y *= 1 - span(k, 0.86, 1);
    p.mesh.lookAt(at.copy(p.mesh.position).add(dir));
    p.mesh.rotateZ(roll);
  }
  function stepPlanes(p: number, dt: number, time: number) {
    const flying = p > 2.45 && p < 3.55;
    if (flying !== traffic) {
      traffic = flying;
      wait = 0.5;
      for (const x of planes) {
        x.trip = p >= 3.55 ? 1 : -1;
        x.sent = false;
        if (flying && o.still) x.trip = -1;
      }
      if (flying && o.still)
        [1, 0.74, 0.52, 0.3].forEach((v, i) => (planes[i]!.trip = v));
    }
    if (flying && !o.still) {
      wait -= dt;
      const first = planes.find((x) => x.trip < 0);
      if (first && !paused && wait <= 0) {
        first.trip = 0;
        wait = 1.5;
      } else if (!first && planes.every((x) => x.trip >= 1) && wait < -1.2)
        for (const x of planes) {
          x.trip = -1;
          x.size = 0;
          wait = 1;
        }
    }
    planes.forEach((x, i) => {
      if (x.trip >= 0 && x.trip < 1 && !o.still)
        x.trip = Math.min(1, x.trip + dt / 5.4);
      // A plane that left on the first screen is back as a new sheet in the plan.
      if (x.sent && x.trip >= 1 && p > 0.3 && p < 2.4) {
        x.trip = -1;
        x.sent = false;
        x.size = 1;
      }
      const early = i < 3 && !x.sent;
      const q = early && p < 0.5 ? 1 : clamp((p - 0.3 - i * 0.055) / 0.26);
      if (x.trip >= 0) {
        pose(x, ease(x.trip) * 0.6 + x.trip * 0.4);
        fold(x.mesh.geometry, 1);
        x.size = 1;
        x.mesh.visible = true;
        if (x.trip >= 1) x.mesh.position.y += Math.sin(time * 1.5 + i) * 0.03;
      } else {
        const shown = x.sent ? 0 : q;
        x.mesh.visible = shown > 0;
        const fall = 1 - span(shown, 0, 0.72);
        x.mesh.position.copy(x.seat);
        if (i < 3) {
          const ahead = planes.slice(0, i).filter((y) => y.sent).length;
          x.line = o.still
            ? i - ahead
            : mix(x.line, i - ahead, clamp(dt * 2.6));
          const k = Math.floor(x.line);
          next.copy(line[k]!).lerp(line[Math.min(2, k + 1)]!, x.line - k);
          x.mesh.position.lerp(next, 1 - span(p, 0.25, 0.8));
        }
        x.mesh.position.y += fall * 7 + Math.sin(time * 1.3 + i * 1.7) * 0.035;
        x.mesh.position.x += Math.sin(fall * 5 + i) * fall * 1.4;
        x.mesh.rotation.set(
          -0.13 + fall * Math.sin(fall * 9 + i) * 0.7,
          Math.PI + fall * 2.4,
          fall * Math.cos(fall * 8) * 0.6,
          "YXZ",
        );
        let closed = span(shown, 0.66, 1);
        if (x.redo >= 0) {
          x.redo = o.still ? 2 : x.redo + dt / 1.9;
          if (x.redo >= 1) x.redo = -1;
          else {
            closed = Math.abs(Math.cos(x.redo * Math.PI));
            closed = closed * closed;
            x.mesh.position.y += Math.sin(x.redo * Math.PI) * 0.9;
            x.mesh.rotation.y += ease(x.redo) * Math.PI * 2;
          }
        }
        fold(x.mesh.geometry, closed);
        x.size = Math.min(1, x.size + dt * 2.4);
      }
      // Larger in the air, so that it can be followed to the island.
      const air = x.trip > 0 && x.trip < 1 ? Math.sin(x.trip * Math.PI) : 0;
      x.mesh.scale.setScalar(1.22 * ease(x.size) * (1 + air * 0.6));
      x.mesh.material.emissiveIntensity = air * 0.36 * shared.night.value;
      for (const trail of [x.trail, x.exit?.trail]) {
        if (!trail) continue;
        const u = trail.material.uniforms,
          used = x.trip >= 0 && p < 3.55 && (trail === x.trail) !== x.sent;
        if (used) u.head!.value = ease(x.trip) * 0.6 + x.trip * 0.4;
        const target = !used ? 0 : x.trip < 1 ? 0.95 : 0.42;
        u.shown!.value = o.still
          ? target
          : mix(u.shown!.value, target, clamp(dt * 3));
        trail.visible = u.shown!.value > 0.01;
      }
    });
  }
  function lamps(p: number, dt: number) {
    const tone: Signal =
      p < 0.5
        ? signals.first
        : p < 1.5
          ? "draft"
          : p < 2.5
            ? signals.approve
            : p < 3.5 && paused
              ? "held"
              : "cleared";
    a.set(
      tone === "held"
        ? paint.coral
        : tone === "draft"
          ? paint.lamp
          : paint.mint,
    );
    lampShade.lerp(a, o.still ? 1 : clamp(dt * 5));
    lampSpots.forEach((_, i) => {
      bulbs.setColorAt(i, b.copy(lampShade).lerp(white, 0.3));
      lampShade.toArray(haloColor.array, i * 3);
    });
    bulbs.instanceColor!.needsUpdate = true;
    a.set(paint.lamp).multiplyScalar(0.8);
    for (let i = lampSpots.length; i < spots.length; i++)
      a.toArray(haloColor.array, i * 3);
    haloColor.needsUpdate = true;
    // The beam takes the color of the decision.
    b.set(tone === "cleared" ? paint.mint : paint.lamp);
    beamUniforms.color.value.lerp(b, o.still ? 1 : clamp(dt * 4));
    lampGlass.color.copy(beamUniforms.color.value);
    lampLight.color.copy(beamUniforms.color.value);
    beamUniforms.power.value = 0.85 * shared.night.value;
  }
  function scenery(p: number, dt: number, time: number) {
    shared.time.value = time;
    // The light sweeps over the bay, away from the text, and follows a plane that leaves.
    const out = planes.find((x) => x.sent && x.trip >= 0 && x.trip < 0.97);
    const aim =
      Math.PI +
      (out
        ? clamp(
            Math.atan2(
              beam.position.x - out.mesh.position.x,
              beam.position.z - out.mesh.position.z,
            ),
            -0.5,
            0.72,
          )
        : 0.42 + Math.sin(time * 0.42) * 0.27);
    const turn = ((aim - spin + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    spin += turn * (o.still ? 1 : clamp(dt * 1.9));
    beam.rotation.y = spin;
    clouds.forEach((g, i) => {
      if (o.still) return;
      g.position.x += dt * (0.18 + hash(i, 9) * 0.15);
      if (g.position.x > 62) g.position.x = -62;
    });
    gulls.forEach((m, i) => {
      const t = time * (0.16 + i * 0.012) + i * 1.9,
        r = 5 + i * 1.5;
      m.position.set(
        6 + Math.cos(t) * r,
        7.5 + Math.sin(t * 1.7) * 0.9 + i * 0.35,
        -9 + Math.sin(t) * r,
      );
      m.rotation.set(0, -t, 0.25);
      m.scale.setScalar(0.62);
      const flap = Math.sin(time * 5.2 + i * 2) * 0.26 + 0.12,
        g = m.geometry.getAttribute("position") as BufferAttribute;
      g.setY(2, flap);
      g.setY(4, flap);
      g.needsUpdate = true;
    });
    const shown = span(p, 3.1, 3.5);
    boats.forEach(({ mesh, path }, i) => {
      mesh.visible = shown > 0.01;
      if (!mesh.visible) return;
      const t = o.still
          ? 0.99 - i * 0.14
          : (time * 0.045 + i / boats.length) % 1,
        k = ease(t) * 0.35 + t * 0.65;
      path.getPointAt(k, mesh.position);
      path.getTangentAt(Math.min(0.99, k), dir);
      mesh.lookAt(at.copy(mesh.position).add(dir));
      mesh.position.y = 0.04 + Math.sin(time * 1.7 + i) * 0.05;
      mesh.rotateZ(Math.sin(time * 1.4 + i * 2) * 0.07);
      mesh.scale.setScalar(1.35 * shown * Math.min(1, t * 9, (1 - t) * 14));
    });
    const wide = canvas.clientWidth > canvas.clientHeight;
    signs.forEach((m, i) => {
      m.quaternion.copy(camera.quaternion);
      // On the first screen the text covers the left side, so those signs wait.
      const x = at.copy(m.position).project(camera).x,
        shown = wide ? Math.max(span(x, -0.24, -0.16), span(p, 0.3, 0.7)) : 1;
      m.visible = shown > 0.01;
      m.scale.setScalar(islands[i]![2] * 1.25 * shown);
    });
  }
  function anchor(p: number) {
    const x = planes.find((y) => !y.sent && y.trip < 0);
    if (!x || p > 0.35) return o.onAnchor(0, 0, false);
    at.copy(x.mesh.position);
    at.y += 0.5;
    at.project(camera);
    o.onAnchor(
      ((at.x + 1) / 2) * canvas.clientWidth,
      ((1 - at.y) / 2) * canvas.clientHeight,
      at.z < 1,
    );
  }
  function draw(dt: number, time: number) {
    setHour(now);
    setCamera(now);
    stepPlanes(now, dt, time);
    lamps(now, dt);
    scenery(now, dt, time);
    anchor(now);
    renderer.render(scene, camera);
    if (!ready) {
      ready = true;
      o.onReady();
    }
  }
  // Without motion a picture is drawn only when something changed.
  let queued = 0;
  function still() {
    if (!o.still || !prepared || gone || queued) return;
    queued = requestAnimationFrame(() => {
      queued = 0;
      now = Math.round(goal);
      liftNow = Math.round(lift);
      draw(0.016, 2.4);
    });
  }
  function frame(ms: number) {
    raf = 0;
    if (!on || gone) return;
    const gap = last ? ms - last : 16;
    last = ms;
    const dt = Math.min(0.05, gap / 1000);
    now =
      Math.abs(goal - now) < 0.0004
        ? goal
        : mix(now, goal, 1 - Math.exp(-dt * 5.5));
    liftNow = mix(liftNow, lift, clamp(dt * 7));
    sx = mix(sx, px, clamp(dt * 3));
    sy = mix(sy, py, clamp(dt * 3));
    draw(dt, ms / 1000);
    // A slow computer gets fewer pixels first, then no shadows.
    frames++;
    if (frames > 20 && gap < 400) slow = mix(slow, gap, 0.05);
    if (frames === 90 && slow > 24) {
      sharpest = 1;
      renderer.setPixelRatio(1);
    }
    if (frames === 200 && slow > 30) {
      renderer.shadowMap.enabled = false;
      solid.needsUpdate = true;
    }
    raf = requestAnimationFrame(frame);
  }
  function play() {
    if (o.still) return still();
    if (raf || !prepared || !on || gone) return;
    last = 0;
    raf = requestAnimationFrame(frame);
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, sharpest, w < 700 ? 1.6 : 1.8),
    );
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    still();
  }
  resize();
  // The graphics card prepares the materials while the page can already be used.
  void renderer
    .compileAsync(scene, camera)
    .catch(() => {})
    .then(() => {
      prepared = true;
      play();
    });
  return {
    scroll(p, l = 0) {
      goal = clamp(p, 0, 4);
      lift = l;
      still();
    },
    pointer(x, y) {
      px = x;
      py = y;
    },
    signal(step, v) {
      signals[step] = v;
      still();
    },
    launch(i) {
      const x = planes[i];
      if (!x) return;
      x.sent = true;
      x.trip = o.still ? 1 : 0;
      still();
    },
    refold(i) {
      if (planes[i]) planes[i]!.redo = 0;
      still();
    },
    reset() {
      for (const x of planes.slice(0, 3)) {
        x.trip = -1;
        x.sent = false;
        x.size = o.still ? 1 : 0;
      }
      still();
    },
    hold(v) {
      paused = v;
      still();
    },
    resize,
    visible(v) {
      on = v;
      if (v) play();
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      cancelAnimationFrame(queued);
      for (const x of trash) x.dispose();
      bulbs.dispose();
    },
  };
}
