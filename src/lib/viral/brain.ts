/**
 * 3D brain with an fMRI-style heat map.
 * Cortex: FreeSurfer fsaverage5 pial surface (Loop-subdivided once, see mozek.bin).
 * Cerebellum: procedural from a signed distance function with carved folia.
 * Brain stem: lathe profile (midbrain → pons → medulla).
 * Ported from the reference implementation (dhpostfabrika/web/viral.js).
 */
import type * as THREEns from "three";
import brainUrl from "@/assets/mozek.bin?url";
import { OBLASTI, omez, prumer, type RegionKey } from "./model";

type T3 = typeof THREEns;
let threePromise: Promise<T3> | null = null;
const three = () => (threePromise ||= import("three"));

/* ----------------------------- Perlin noise 3D ----------------------------- */
const PERM = (() => {
  const p = Array.from({ length: 256 }, (_, i) => i);
  let s = 1337;
  for (let i = 255; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [p[i], p[j]] = [p[j], p[i]];
  }
  return Uint8Array.from([...p, ...p]);
})();
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function grad(h: number, x: number, y: number, z: number) {
  const u = (h & 15) < 8 ? x : y;
  const v = (h & 15) < 4 ? y : (h & 15) === 12 || (h & 15) === 14 ? x : z;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
}
function noise(x: number, y: number, z: number) {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  const Z = Math.floor(z) & 255;
  x -= Math.floor(x);
  y -= Math.floor(y);
  z -= Math.floor(z);
  const u = fade(x);
  const v = fade(y);
  const w = fade(z);
  const P = PERM;
  const A = P[X] + Y;
  const AA = P[A] + Z;
  const AB = P[A + 1] + Z;
  const B = P[X + 1] + Y;
  const BA = P[B] + Z;
  const BB = P[B + 1] + Z;
  return lerp(
    lerp(lerp(grad(P[AA], x, y, z), grad(P[BA], x - 1, y, z), u), lerp(grad(P[AB], x, y - 1, z), grad(P[BB], x - 1, y - 1, z), u), v),
    lerp(lerp(grad(P[AA + 1], x, y, z - 1), grad(P[BA + 1], x - 1, y, z - 1), u), lerp(grad(P[AB + 1], x, y - 1, z - 1), grad(P[BB + 1], x - 1, y - 1, z - 1), u), v),
    w,
  );
}
const bell = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2));
const step = (a: number, b: number, x: number) => {
  const t = omez((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/* ------------------------------- colours ---------------------------------- */
const sRGB = (c: number) => c * c; // vertex colours are linear in three.js (≈ gamma 2)
const SCALE: [number, [number, number, number]][] = [
  [0, [0.62, 0.08, 0.1]],
  [0.3, [0.9, 0.24, 0.16]],
  [0.55, [1.0, 0.5, 0.1]],
  [0.8, [1.0, 0.8, 0.18]],
  [1, [1.0, 0.96, 0.66]],
];
function heat(h: number): [number, number, number] {
  let i = 1;
  while (i < SCALE.length - 1 && h > SCALE[i][0]) i++;
  const [a, ca] = SCALE[i - 1];
  const [b, cb] = SCALE[i];
  const t = omez((h - a) / (b - a));
  return [lerp(ca[0], cb[0], t), lerp(ca[1], cb[1], t), lerp(ca[2], cb[2], t)];
}
const TISSUE = [0.96, 0.74, 0.67];
const SULCUS = [0.5, 0.24, 0.24];
const VESSEL = [0.72, 0.28, 0.27];

/* ------------------------------ geometry utils ----------------------------- */
function sdEllipsoid(x: number, y: number, z: number, a: number, b: number, c: number) {
  const k0 = Math.hypot(x / a, y / b, z / c);
  const k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c));
  return k1 ? (k0 * (k0 - 1)) / k1 : -Math.min(a, b, c);
}
/** Cerebellum (mm, MNI): two hemispheres under the occipital lobe, vermis in between. */
function sdCerebellum(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  const d = sdEllipsoid(ax - 22, y + 60, z + 37, 25, 22, 15);
  return d + 3 * bell(x, 0, 6) - 2.5 * bell(z + 50, 0, 6) * bell(ax, 0, 12);
}
type SDF = (x: number, y: number, z: number) => number;
/** Ray from the centre: first zero crossing, refined by bisection. */
function surface(sdf: SDF, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number, sk = 1) {
  let r0 = 0.17 * sk;
  let r1 = 0;
  for (let r = 0.2 * sk; r < 1.6 * sk; r += 0.03 * sk) {
    if (sdf(cx + dx * r, cy + dy * r, cz + dz * r) > 0) {
      r1 = r;
      break;
    }
    r0 = r;
  }
  if (!r1) r1 = 1.6 * sk;
  for (let i = 0; i < 10; i++) {
    const m = (r0 + r1) / 2;
    if (sdf(cx + dx * m, cy + dy * m, cz + dz * m) > 0) r1 = m;
    else r0 = m;
  }
  return (r0 + r1) / 2;
}
function gradient(sdf: SDF, x: number, y: number, z: number, e = 0.004): [number, number, number] {
  const gx = sdf(x + e, y, z) - sdf(x - e, y, z);
  const gy = sdf(x, y + e, z) - sdf(x, y - e, z);
  const gz = sdf(x, y, z + e) - sdf(x, y, z - e);
  const l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}

const Gs = (x: number, y: number, z: number, cx: number, cy: number, cz: number, s: number) =>
  Math.exp(-((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) / (2 * s * s));

/** Region weights from MNI coordinates (mm): x = left/right, y = back/front, z = down/up. */
function regionWeights(x: number, y: number, z: number): Record<RegionKey, number> {
  const ax = Math.abs(x);
  return {
    zrak: Gs(ax, y, z, 10, -90, 4, 15) + 0.8 * Gs(ax, y, z, 36, -84, 0, 15) + 0.6 * step(-72, -98, y),
    sluch: Gs(ax, y, z, 54, -20, 6, 12) + 0.6 * Gs(ax, y, z, 60, -40, 12, 11),
    jazyk: (x < 0 ? 1.1 : 0.35) * (Gs(ax, y, z, 50, 18, 10, 12) + Gs(ax, y, z, 56, -48, 16, 12) + 0.5 * Gs(ax, y, z, 60, -22, 0, 11)),
    pozornost: Gs(ax, y, z, 30, -58, 54, 14) + 0.8 * Gs(ax, y, z, 28, -4, 58, 11) + 0.5 * Gs(ax, y, z, 44, 30, 30, 12),
    emoce: Gs(ax, y, z, 38, 12, -30, 11) + 0.8 * Gs(ax, y, z, 24, 32, -20, 12) + 0.6 * Gs(ax, y, z, 36, 16, -2, 9),
    pamet: Gs(ax, y, z, 26, -28, -18, 11) + 0.6 * Gs(ax, y, z, 22, -10, -28, 9),
    drift: Gs(ax, y, z, 6, 52, 12, 14) + Gs(ax, y, z, 6, -56, 32, 13) + 0.7 * Gs(ax, y, z, 46, -66, 36, 11),
  };
}

/* ------------------------------- mesh data -------------------------------- */
interface Hemi {
  pos: Int16Array;
  sulc: Int8Array;
  curv: Int8Array;
  faces: Uint32Array;
  n: number;
}

let dataPromise: Promise<Hemi[]> | null = null;

async function loadBuffer(): Promise<ArrayBuffer> {
  if (brainUrl.startsWith("data:")) {
    // Inlined build (claude.ai artifact): decode without fetch().
    const b64 = brainUrl.slice(brainUrl.indexOf(",") + 1);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }
  const r = await fetch(brainUrl);
  if (!r.ok) throw new Error(`model mozku se nenačetl (${r.status})`);
  return r.arrayBuffer();
}

const loadBrain = () =>
  (dataPromise ||= (async () => {
    const buf = await loadBuffer();
    const [, nV0, nF, nV] = new Uint32Array(buf, 0, 4);
    let o = 16;
    const out: Hemi[] = [];
    for (let h = 0; h < 2; h++) {
      const f = new Uint16Array(buf.slice(o, o + nF * 6));
      o += nF * 6;
      const pos = new Int16Array(buf.slice(o, o + nV * 6));
      o += nV * 6;
      const sulc = new Int8Array(buf.slice(o, o + nV));
      o += nV;
      const curv = new Int8Array(buf.slice(o, o + nV));
      o += nV;
      // Topology after one Loop subdivision — same edge order as the preprocessing.
      const edges = new Map<number, number>();
      let next = nV0;
      const idx = (a: number, b: number) => {
        const k = a < b ? a * 65536 + b : b * 65536 + a;
        let i = edges.get(k);
        if (i === undefined) {
          i = next++;
          edges.set(k, i);
        }
        return i;
      };
      const faces = new Uint32Array(nF * 12);
      for (let i = 0; i < nF; i++) {
        const a = f[i * 3];
        const b = f[i * 3 + 1];
        const c = f[i * 3 + 2];
        const ab = idx(a, b);
        const bc = idx(b, c);
        const ca = idx(c, a);
        faces.set([a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca], i * 12);
      }
      out.push({ pos, sulc, curv, faces, n: nV });
    }
    return out;
  })());

/* --------------------------------- view ---------------------------------- */
interface Part {
  mesh: THREEns.Mesh;
  weights: Float32Array;
  blobs: Float32Array;
  sulci: Float32Array;
  vessels: Float32Array | null;
  n: number;
}

export type BrainView = "predek" | "bok" | "pravy" | "shora" | "zezadu";
const VIEWS: Record<BrainView, [number, number]> = { predek: [0.18, 0], bok: [0.1, -Math.PI / 2], pravy: [0.1, Math.PI / 2], shora: [1.35, 0], zezadu: [0.25, Math.PI] };

export class Brain {
  private T!: T3;
  private renderer!: THREEns.WebGLRenderer;
  private scene!: THREEns.Scene;
  private camera!: THREEns.PerspectiveCamera;
  private group!: THREEns.Group;
  private parts: Part[] = [];
  private stem?: THREEns.Mesh;
  private target: Record<RegionKey, number>;
  private act: Record<RegionKey, number>;
  private idle = true;
  private rot = { x: 0.18, y: -0.35 };
  private rotTarget: { x: number; y: number } | null = null;
  private drag: { x: number; y: number; rx: number; ry: number } | null = null;
  private lastDrag = 0;
  private lastPaint = 0;
  private changed = true;
  private highlighted: RegionKey | null = null;
  private raf = 0;
  private ro?: ResizeObserver;
  private disposed = false;
  autorotate = true;
  onError?: (msg: string) => void;

  constructor(private host: HTMLElement, private small = false) {
    this.target = Object.fromEntries(OBLASTI.map((o) => [o.k, 0.25])) as Record<RegionKey, number>;
    this.act = { ...this.target };
    this.init().catch((e) => {
      console.error(e);
      this.onError?.((e as Error).message);
    });
  }

  private material() {
    const T = this.T;
    return new T.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.52,
      metalness: 0,
      clearcoat: 0.35,
      clearcoatRoughness: 0.45,
      sheen: 0.5,
      sheenRoughness: 0.6,
      sheenColor: new T.Color(0xffc9c0),
    });
  }

  private async init() {
    const T = (this.T = await three());
    if (this.disposed) return;
    const canvas = document.createElement("canvas");
    canvas.className = "block h-full w-full touch-none cursor-grab active:cursor-grabbing";
    this.host.appendChild(canvas);
    const r = (this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.toneMapping = T.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.1;
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(30, 1, 0.1, 50);
    this.camera.position.set(0, 0, this.small ? 3.4 : 3.3);
    this.scene.add(new T.HemisphereLight(0xfff4f0, 0x2a1414, 1.1));
    const key = new T.DirectionalLight(0xffffff, 2.2);
    key.position.set(2, 3, 4);
    this.scene.add(key);
    const fill = new T.DirectionalLight(0xffe2d8, 0.7);
    fill.position.set(-3, 0.5, 2);
    this.scene.add(fill);
    const rim = new T.DirectionalLight(0xff5a3c, 1.6);
    rim.position.set(0, 1.5, -4);
    this.scene.add(rim);
    this.group = new T.Group();
    this.scene.add(this.group);

    const data = await loadBrain();
    if (this.disposed) return;
    // mm (MNI) → scene: X = −x, Y = z (up), Z = y (front); 1 unit = 100 mm, brain centred.
    const inner = new T.Group();
    inner.scale.setScalar(0.01);
    inner.position.set(0, -0.08, 0.18);
    this.group.add(inner);
    this.parts = [...data.map((h) => this.hemisphere(h)), this.cerebellum()];
    for (const p of this.parts) inner.add(p.mesh);
    this.stem = this.brainStem();
    inner.add(this.stem);
    this.repaint();

    const resize = () => {
      const w = this.host.clientWidth || 300;
      const h = this.host.clientHeight || w * 0.8;
      r.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    };
    this.ro = new ResizeObserver(resize);
    this.ro.observe(this.host);
    resize();

    canvas.addEventListener("pointerdown", (e) => {
      this.drag = { x: e.clientX, y: e.clientY, rx: this.rot.x, ry: this.rot.y };
      this.rotTarget = null;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!this.drag) return;
      this.rot.y = this.drag.ry + (e.clientX - this.drag.x) * 0.01;
      this.rot.x = omez(this.drag.rx + (e.clientY - this.drag.y) * 0.01, -1.4, 1.5);
      this.lastDrag = performance.now();
    });
    const release = () => (this.drag = null);
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    this.raf = requestAnimationFrame(this.loop);
  }

  private hemisphere(h: Hemi): Part {
    const T = this.T;
    const n = h.n;
    const L = OBLASTI.length;
    const p = new Float32Array(n * 3);
    const weights = new Float32Array(n * L);
    const blobs = new Float32Array(n);
    const sulci = new Float32Array(n);
    const vessels = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = h.pos[i * 3] / 100;
      const y = h.pos[i * 3 + 1] / 100;
      const z = h.pos[i * 3 + 2] / 100;
      // Right-handed: the left hemisphere is on the right when viewed from the front.
      p[i * 3] = -x;
      p[i * 3 + 1] = z;
      p[i * 3 + 2] = y;
      const su = h.sulc[i] / 70;
      const cu = h.curv[i] / 300;
      sulci[i] = omez(step(-0.25, 1.0, su) * 0.8 + step(0.0, 0.2, cu) * 0.5);
      blobs[i] = step(-0.05, 0.45, noise(x * 0.055 + 30, y * 0.055, z * 0.055) + 0.4 * noise(x * 0.12 + 3, y * 0.12, z * 0.12));
      vessels[i] =
        (1 - step(0.0, 0.05, Math.abs(noise(x * 0.035 + 5, y * 0.035, z * 0.035) + 0.3 * noise(x * 0.09, y * 0.09 + 7, z * 0.09)))) *
        (1 - step(-0.2, 0.3, su)) *
        0.28;
      const w = regionWeights(x, y, z);
      OBLASTI.forEach((o, j) => (weights[i * L + j] = omez(w[o.k])));
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(p, 3));
    g.setIndex(new T.BufferAttribute(h.faces, 1));
    g.computeVertexNormals();
    g.setAttribute("color", new T.BufferAttribute(new Float32Array(n * 3), 3));
    return { mesh: new T.Mesh(g, this.material()), weights, blobs, sulci, vessels, n };
  }

  private cerebellum(): Part {
    const T = this.T;
    const g = new T.SphereGeometry(1, this.small ? 110 : 200, this.small ? 80 : 150);
    const p = g.attributes.position;
    const n = p.count;
    const L = OBLASTI.length;
    const weights = new Float32Array(n * L);
    const blobs = new Float32Array(n);
    const sulci = new Float32Array(n);
    const cx = 0;
    const cy = -62;
    const cz = -38;
    for (let i = 0; i < n; i++) {
      const dx = p.getX(i);
      const dy = p.getY(i);
      const dz = p.getZ(i);
      const r = surface(sdCerebellum, cx, cy, cz, -dx, dz, dy, 100);
      let x = cx - dx * r;
      let y = cy + dz * r;
      let z = cz + dy * r;
      const [nx, ny, nz] = gradient(sdCerebellum, x, y, z, 0.4);
      // Folia: dense parallel arcs around the transverse axis.
      const s = Math.atan2(z + 32, y + 52) * 32 + noise(x * 0.05, y * 0.05, z * 0.05) * 2.5;
      const groove = 1 - step(0.0, 0.32, Math.abs(Math.sin(s)));
      const dd = 0.6 * Math.sqrt(step(0, 0.7, Math.abs(Math.sin(s)))) - 1.4 * groove;
      x += nx * dd;
      y += ny * dd;
      z += nz * dd;
      p.setXYZ(i, -x, z, y);
      sulci[i] = 0.3 + groove * 0.7;
      blobs[i] = step(-0.1, 0.4, noise(x * 0.04 + 50, y * 0.04, z * 0.04));
      weights[i * L] = 0.12;
      weights[i * L + 3] = 0.1;
    }
    g.computeVertexNormals();
    g.setAttribute("color", new T.BufferAttribute(new Float32Array(n * 3), 3));
    return { mesh: new T.Mesh(g, this.material()), weights, blobs, sulci, vessels: null, n };
  }

  private brainStem() {
    const T = this.T;
    const profile = [
      [0.1, 2],
      [11, 0],
      [13, -8],
      [17, -18],
      [17.5, -26],
      [13, -34],
      [10, -42],
      [8.5, -56],
      [7.5, -64],
      [0.1, -65],
    ].map(([r, y]) => new T.Vector2(r, y));
    const m = new T.Mesh(
      new T.LatheGeometry(profile, 56),
      new T.MeshPhysicalMaterial({ color: 0xc98476, roughness: 0.5, clearcoat: 0.3, sheen: 0.5, sheenColor: new T.Color(0xffc9c0) }),
    );
    m.position.set(0, -6, -20);
    m.rotation.x = -0.38;
    m.scale.set(1, 1, 0.85);
    return m;
  }

  private repaint() {
    const act = OBLASTI.map((o) => omez(this.act[o.k] ?? 0));
    const avg = prumer(act);
    const L = OBLASTI.length;
    const hi = this.highlighted ? OBLASTI.findIndex((o) => o.k === this.highlighted) : -1;
    for (const c of this.parts) {
      const attr = c.mesh.geometry.attributes.color as THREEns.BufferAttribute;
      const col = attr.array as Float32Array;
      for (let i = 0; i < c.n; i++) {
        let h: number;
        if (hi >= 0) h = c.weights[i * L + hi] * (0.45 + 0.75 * act[hi]) * (0.55 + 0.6 * c.blobs[i]);
        else {
          h = 0;
          for (let j = 0; j < L; j++) h += c.weights[i * L + j] * act[j];
          h = (h * 1.5 + 0.45 * avg) * (0.15 + 1.0 * c.blobs[i]) - 0.06;
        }
        h = omez(h);
        const tm = c.sulci[i];
        const ao = 1 - 0.18 * tm;
        let R = lerp(TISSUE[0], SULCUS[0], tm);
        let G = lerp(TISSUE[1], SULCUS[1], tm);
        let B = lerp(TISSUE[2], SULCUS[2], tm);
        const cv = c.vessels ? c.vessels[i] : 0;
        if (cv > 0) {
          R = lerp(R, VESSEL[0], cv);
          G = lerp(G, VESSEL[1], cv);
          B = lerp(B, VESSEL[2], cv);
        }
        const vis = step(0.08, 0.28, h) * (hi >= 0 ? 1 : 0.92);
        if (vis > 0) {
          const [hr, hg, hb] = heat(h);
          R = lerp(R, hr * ao, vis);
          G = lerp(G, hg * ao, vis);
          B = lerp(B, hb * ao, vis);
        }
        if (hi >= 0 && vis < 0.05) {
          R *= 0.62;
          G *= 0.6;
          B *= 0.6;
        }
        col[i * 3] = sRGB(R);
        col[i * 3 + 1] = sRGB(G);
        col[i * 3 + 2] = sRGB(B);
      }
      attr.needsUpdate = true;
    }
  }

  /** Activations 0–100 per region; `idle` makes the brain "breathe". */
  set(values: Partial<Record<RegionKey, number>> | null, idle = false) {
    if (values) for (const o of OBLASTI) if (Number.isFinite(values[o.k])) this.target[o.k] = omez((values[o.k] as number) / 100);
    this.idle = idle;
  }

  highlight(k: RegionKey | null) {
    if (this.highlighted !== k) {
      this.highlighted = k;
      this.changed = true;
    }
  }

  view(name: BrainView | "otacet"): boolean {
    if (name === "otacet") {
      this.autorotate = !this.autorotate;
      this.rotTarget = null;
      return this.autorotate;
    }
    this.autorotate = false;
    this.rotTarget = { x: VIEWS[name][0], y: VIEWS[name][1] };
    return false;
  }

  private loop = (t: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    if (document.hidden || !this.host.isConnected) return;
    const target = this.idle ? (Object.fromEntries(OBLASTI.map((o, j) => [o.k, 0.25 + 0.2 * Math.sin(t / 900 + j * 1.7)])) as Record<RegionKey, number>) : this.target;
    for (const o of OBLASTI) {
      const d = target[o.k] - this.act[o.k];
      if (Math.abs(d) > 0.002) {
        this.act[o.k] += d * 0.12;
        this.changed = true;
      }
    }
    if (this.changed && t - this.lastPaint > (this.small ? 90 : 60)) {
      this.repaint();
      this.lastPaint = t;
      this.changed = false;
    }
    if (this.rotTarget) {
      this.rot.x += (this.rotTarget.x - this.rot.x) * 0.1;
      this.rot.y += (this.rotTarget.y - this.rot.y) * 0.1;
    } else if (this.autorotate && !this.drag && (!this.lastDrag || t - this.lastDrag > 2500)) this.rot.y += 0.0035;
    this.group.rotation.set(this.rot.x, this.rot.y, 0, "XYZ");
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.parts.forEach((c) => {
      c.mesh.geometry.dispose();
      (c.mesh.material as THREEns.Material).dispose();
    });
    if (this.stem) {
      this.stem.geometry.dispose();
      (this.stem.material as THREEns.Material).dispose();
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer.domElement.remove();
    }
  }
}
