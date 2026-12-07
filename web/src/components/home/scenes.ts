// Quorlock homepage: Three.js scenes (hero emblem, night globe, data tunnel).
// Loaded on demand by HomeMotion, so the rest of the site never downloads Three.js.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { markPolygons, bounds } from "@/lib/mark";

export type Scene = { state: { progress: number; intro?: number }; dispose: () => void };

const DPR = () => Math.min(window.devicePixelRatio || 1, 1.5);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function makeRenderer(canvas: HTMLCanvasElement) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  r.setPixelRatio(DPR());
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  r.outputColorSpace = THREE.SRGBColorSpace;
  return r;
}

/** Renders only while the canvas is on screen; dispose() stops everything. */
function loop(canvas: HTMLCanvasElement, renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, tick: (dt: number, t: number) => void) {
  let visible = false, raf = 0, last = performance.now(), dead = false;
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const frame = (now: number) => {
    if (dead) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    tick(dt, now / 1000);
    raf = visible ? requestAnimationFrame(frame) : 0;
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }, { rootMargin: "100px" });
  io.observe(canvas);
  return () => {
    dead = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    renderer.dispose();
  };
}

/** Studio environment: black room with white softboxes, for glass-like reflections. */
function studioEnv(renderer: THREE.WebGLRenderer) {
  const sc = new THREE.Scene();
  sc.background = new THREE.Color(0x000000);
  const box = (w: number, h: number, x: number, y: number, z: number, ry = 0, rx = 0, k = 1) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    sc.add(m);
  };
  box(10, 3, 0, 6, 0, 0, Math.PI / 2, 2.2);
  box(1.2, 8, -6, 1, 1, Math.PI / 2, 0, 3);
  box(1.2, 8, 6, 1, -1, -Math.PI / 2, 0, 2.4);
  box(14, 4, 0, 0, -7, 0, 0, 1.4);
  box(6, 1, 0, -3, 5, Math.PI, 0, 0.8);
  {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const x = c.getContext("2d")!, gr = x.createLinearGradient(0, 0, 256, 256);
    ([[0, "#ffffff"], [0.3, "#6d7073"], [0.5, "#050505"], [0.72, "#3a3c3e"], [1, "#d9dcde"]] as const).forEach(([o, col]) => gr.addColorStop(o, col));
    x.fillStyle = gr;
    x.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide, color: new THREE.Color(1.6, 1.6, 1.6) }));
    m.position.set(0, 0, 6);
    m.rotation.y = Math.PI;
    sc.add(m);
  }
  return new THREE.PMREMGenerator(renderer).fromScene(sc, 0.02).texture;
}

function radialTexture(stops: [number, string][], size = 512) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The Quorlock mark in 3D: smoked-glass faces with bright chrome edges. */
function makeEmblem(env: THREE.Texture) {
  const g = new THREE.Group();
  const polys = markPolygons();
  const bb = bounds(polys);
  const k = 2.5 / bb.h, cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
  const gc = document.createElement("canvas");
  gc.width = gc.height = 512;
  const gx = gc.getContext("2d")!, gr = gx.createLinearGradient(0, 512, 512, 0);
  ([[0, "#2a2c2e"], [0.22, "#0a0a0b"], [0.42, "#6f7376"], [0.5, "#c9ccce"], [0.58, "#4a4d50"], [0.78, "#0d0d0e"], [1, "#8d9194"]] as const).forEach(([o, col]) => gr.addColorStop(o, col));
  gx.fillStyle = gr;
  gx.fillRect(0, 0, 512, 512);
  const sweep = new THREE.CanvasTexture(gc);
  sweep.colorSpace = THREE.SRGBColorSpace;
  const span = 2.5 * (bb.w / bb.h) + 0.2;
  sweep.repeat.set(1 / span, 1 / span);
  sweep.offset.set(0.5, 0.5);
  const face = new THREE.MeshPhysicalMaterial({ color: 0x1a1b1d, metalness: 0.6, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02, envMap: env, envMapIntensity: 1.2, emissive: 0xffffff, emissiveMap: sweep, emissiveIntensity: 0.85 });
  const edge = new THREE.MeshPhysicalMaterial({ color: 0xe8ecef, metalness: 1, roughness: 0.06, envMap: env, envMapIntensity: 2.4, emissive: 0xffffff, emissiveIntensity: 0.22, clearcoat: 1 });
  const v = ([x, y]: [number, number]) => new THREE.Vector2((x - cx) * k, (y - cy) * k);
  polys.forEach((poly, i) => {
    const shape = new THREE.Shape(poly.outer.map(v));
    poly.holes.forEach((h) => shape.holes.push(new THREE.Path(h.map(v))));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 5, curveSegments: 8 });
    geo.translate(0, 0, -0.08 + i * 0.012); // tail and keyhole sit a hair in front, so overlapping faces never flicker
    g.add(new THREE.Mesh(geo, [face, edge]));
  });
  return g;
}

/* ================= HERO ================= */
export function heroScene(canvas: HTMLCanvasElement): Scene {
  const renderer = makeRenderer(canvas);
  renderer.toneMappingExposure = 1.1;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080808);
  scene.fog = new THREE.Fog(0x080808, 9, 22);
  const env = studioEnv(renderer);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  const FLOOR = -1.12;

  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), new THREE.MeshBasicMaterial({ map: radialTexture([[0, "#4a4c4f"], [0.22, "#232426"], [0.55, "#0c0c0d"], [1, "#080808"]]), fog: false }));
  backdrop.position.set(0, 1.2, -7);
  backdrop.scale.set(1.25, 1, 1);
  scene.add(backdrop);

  const mirror = new Reflector(new THREE.PlaneGeometry(40, 14), { textureWidth: 1024, textureHeight: 1024, color: 0x6a6d70, clipBias: 0.003 });
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.set(0, FLOOR, 0);
  const dim = new THREE.Mesh(new THREE.PlaneGeometry(40, 14), new THREE.MeshBasicMaterial({ map: radialTexture([[0, "rgba(8,8,8,0.15)"], [0.18, "rgba(8,8,8,0.45)"], [0.5, "rgba(8,8,8,0.85)"], [1, "rgba(8,8,8,0.97)"]]), transparent: true, depthWrite: false }));
  dim.rotation.x = -Math.PI / 2;
  dim.position.y = FLOOR + 0.002;
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.4), new THREE.MeshBasicMaterial({ map: radialTexture([[0, "rgba(255,255,255,0.95)"], [0.2, "rgba(235,238,240,0.45)"], [0.55, "rgba(200,204,208,0.08)"], [1, "rgba(0,0,0,0)"]]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, FLOOR + 0.004, -0.1);
  scene.add(mirror, dim, pool);

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture([[0, "rgba(255,255,255,0.9)"], [0.25, "rgba(235,238,240,0.35)"], [0.6, "rgba(200,204,208,0.06)"], [1, "rgba(0,0,0,0)"]]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.scale.set(7.5, 7.5, 1);
  halo.position.set(0, 0.4, -1.8);
  scene.add(halo);

  const emblem = makeEmblem(env);
  emblem.position.y = 0.45;
  scene.add(emblem);

  const key = new THREE.SpotLight(0xffffff, 60, 20, 0.35, 0.9, 1.3);
  key.position.set(1.5, 6, 4);
  key.target = emblem;
  scene.add(key);
  const rimL = new THREE.PointLight(0xffffff, 26, 9);
  rimL.position.set(-2.6, 1.6, -1.2);
  scene.add(rimL);
  const rimR = new THREE.PointLight(0xffffff, 14, 8);
  rimR.position.set(3, -0.5, -1.5);
  scene.add(rimR);
  scene.add(new THREE.AmbientLight(0xffffff, 0.05));

  const state = { progress: 0, intro: 0 };
  const ptr = { mx: 0, my: 0, sx: 0, sy: 0 };
  const onMove = (e: PointerEvent) => { ptr.mx = e.clientX / innerWidth - 0.5; ptr.my = e.clientY / innerHeight - 0.5; };
  addEventListener("pointermove", onMove);

  const stop = loop(canvas, renderer, camera, (_dt, t) => {
    ptr.sx = lerp(ptr.sx, ptr.mx, 0.05);
    ptr.sy = lerp(ptr.sy, ptr.my, 0.05);
    const p = state.progress, i = state.intro;
    const portrait = camera.aspect < 1 ? (1 / camera.aspect - 1) * 5.2 : 0;
    const z = lerp(14, 8, i) - p * 2.2 + portrait;
    camera.position.set(ptr.sx * 0.8, 0.35 - p * 0.4 - ptr.sy * 0.3, z);
    camera.lookAt(0, 0.2 - p * 0.15, 0);
    emblem.rotation.y = -0.32 + Math.sin(t * 0.4) * 0.22 + ptr.sx * 0.35 + p * Math.PI * 1.2;
    emblem.rotation.x = 0.06 + Math.sin(t * 0.55) * 0.04;
    emblem.position.y = 0.45 + Math.sin(t) * 0.05;
    halo.material.opacity = 0.35 + 0.65 * i;
    pool.material.opacity = i;
    key.intensity = 60 * i;
    rimL.intensity = 18 * i;
    rimR.intensity = 14 * i;
    renderer.render(scene, camera);
  });
  return { state, dispose: () => { removeEventListener("pointermove", onMove); stop(); } };
}

/* ================= GLOBE ================= */
function hash3(x: number, y: number, z: number) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function noise3(x: number, y: number, z: number) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = (t: number) => t * t * (3 - 2 * t);
  let v = 0;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) {
    const w = (a ? u(fx) : 1 - u(fx)) * (b ? u(fy) : 1 - u(fy)) * (c ? u(fz) : 1 - u(fz));
    v += w * hash3(ix + a, iy + b, iz + c);
  }
  return v;
}
export function globeScene(canvas: HTMLCanvasElement): Scene {
  const renderer = makeRenderer(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0, 4.1);

  const globe = new THREE.Group();
  scene.add(globe);
  globe.add(new THREE.Mesh(new THREE.SphereGeometry(1, 96, 96), new THREE.ShaderMaterial({
    uniforms: { light: { value: new THREE.Vector3(0.2, 1, 0.6).normalize() } },
    vertexShader: "varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }",
    fragmentShader: "uniform vec3 light; varying vec3 vN; varying vec3 vV; void main(){ float d = max(dot(vN, light), 0.); float f = pow(1. - max(dot(vN, vV), 0.), 3.); vec3 c = vec3(.025,.03,.04) + vec3(.55,.6,.68)*pow(d,3.)*.55 + vec3(.6,.7,.85)*f*d*1.4; gl_FragColor = vec4(c,1.); }",
  })));

  const N = 26000, pos: number[] = [], col: number[] = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = ga * i;
    const x = Math.cos(th) * r, z = Math.sin(th) * r;
    const land = noise3(x * 1.7 + 4, y * 1.7, z * 1.7) * 0.65 + noise3(x * 4, y * 4, z * 4) * 0.35;
    if (land < 0.52) continue;
    const city = noise3(x * 14, y * 14, z * 14);
    const b = city > 0.72 ? 1 : city > 0.55 ? 0.45 : 0.16;
    pos.push(x * 1.003, y * 1.003, z * 1.003);
    col.push(b, b * 0.92, b * 0.75);
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  pg.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  globe.add(new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.0075, vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })));

  scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.06, 64, 64), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: "varying vec3 vN; void main(){ vN = normalize(normalMatrix*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: "varying vec3 vN; void main(){ float i = pow(.62 - dot(vN, vec3(0.,0.,1.)), 3.); float top = smoothstep(-.2,.9,vN.y); gl_FragColor = vec4(vec3(.75,.82,.95)*i*(.4+top*1.2), 1.); }",
  })));
  globe.rotation.x = 0.35;

  const state = { progress: 0 };
  const stop = loop(canvas, renderer, camera, (_dt, t) => {
    globe.rotation.y = t * 0.04 + state.progress * 0.8;
    renderer.render(scene, camera);
  });
  return { state, dispose: stop };
}

/* ================= TUNNEL ================= */
const HEX = "0123456789abcdef";
const rhex = (n: number) => Array.from({ length: n }, () => HEX[(Math.random() * 16) | 0]).join("");
const pick = <T,>(a: readonly T[]) => a[(Math.random() * a.length) | 0];
const FACTS = [["3,309", "SIGNATURE BYTES"], ["1,952", "PUBLIC KEY BYTES"], ["4.1M", "GAS PER OWNER ACTION"], ["46630", "TESTNET CHAIN ID"], ["74K", "GAS PER AGENT PAYMENT"]] as const;

function tileTexture(kind: number, logo: HTMLImageElement | null) {
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 440;
  const x = c.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 320, 440);
  const base = 14 + Math.random() * 18;
  g.addColorStop(0, `rgb(${base + 22},${base + 24},${base + 26})`);
  g.addColorStop(1, `rgb(${base},${base},${base + 1})`);
  x.fillStyle = g;
  x.fillRect(0, 0, 320, 440);
  x.fillStyle = "rgba(225,229,229,.85)";
  x.strokeStyle = "rgba(225,229,229,.25)";
  const mono = (px: number) => `500 ${px}px ui-monospace, Consolas, monospace`;
  const display = (px: number) => `500 ${px}px "Inter Tight", "Helvetica Neue", Arial, sans-serif`;
  x.font = mono(13);
  if (kind === 0) {
    x.fillStyle = "rgba(225,229,229,.4)";
    for (let i = 0; i < 26; i++) x.fillText(rhex(30), 20, 36 + i * 15);
    x.fillStyle = "rgba(225,229,229,.9)";
    x.fillText("ML-DSA-65 · 3,309 B", 20, 420);
  } else if (kind === 1) {
    const [n, label] = pick(FACTS);
    x.font = display(64);
    x.fillText(n, 20, 250);
    x.font = mono(13);
    x.fillStyle = "rgba(225,229,229,.5)";
    x.fillText(label, 20, 280);
  } else if (kind === 2) {
    for (let i = 0; i < 9; i++) for (let j = 0; j < 12; j++) {
      x.globalAlpha = 0.2 + Math.random() * 0.8;
      x.beginPath();
      x.arc(30 + i * 33, 40 + j * 33, 2.2, 0, 7);
      x.fill();
    }
    x.globalAlpha = 1;
  } else if (kind === 3 && logo) {
    x.globalAlpha = 0.85;
    x.drawImage(logo, 70, 130, 180, 180);
    x.globalAlpha = 1;
    x.fillStyle = "rgba(225,229,229,.6)";
    x.fillText("SIGNATURE VERIFIED", 20, 420);
  } else if (kind === 4) {
    x.fillStyle = "rgba(225,229,229,.5)";
    x.fillText("SHAKE256 · NTT · ON-CHAIN", 20, 40);
    x.font = display(38);
    x.fillStyle = "rgba(225,229,229,.95)";
    x.fillText("0x" + rhex(4) + "…" + rhex(4), 20, 230);
    for (let i = 0; i < 6; i++) { x.fillStyle = `rgba(225,229,229,${0.08 + i * 0.03})`; x.fillRect(20, 300 + i * 18, 280 * Math.random(), 8); }
  } else {
    for (let i = 0; i < 9; i++) { x.globalAlpha = 0.6 - i * 0.06; x.beginPath(); x.arc(160, 220, 18 + i * 16, 0, 7); x.stroke(); }
    x.globalAlpha = 1;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function cardTexture(logo: HTMLImageElement | null, back: boolean) {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 1000;
  const x = c.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 640, 1000);
  g.addColorStop(0, "#d9dde0");
  g.addColorStop(0.45, "#8e9499");
  g.addColorStop(1, "#3c4044");
  x.fillStyle = g;
  x.fillRect(0, 0, 640, 1000);
  for (let i = 0; i < 1000; i += 2) { x.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; x.fillRect(0, i, 640, 1); }
  x.fillStyle = "rgba(10,10,12,.85)";
  if (!back) {
    if (logo) { x.globalAlpha = 0.95; x.drawImage(logo, 200, 380, 240, 240); x.globalAlpha = 1; }
    x.save();
    x.translate(80, 920);
    x.rotate(-Math.PI / 2);
    x.font = '500 64px "Inter Tight", "Helvetica Neue", Arial, sans-serif';
    x.fillText("QUORLOCK", 0, 0);
    x.restore();
    x.font = "500 22px ui-monospace, Consolas, monospace";
    x.fillText("POST-QUANTUM", 400, 80);
    x.fillStyle = "rgba(20,20,22,.35)";
    x.fillRect(480, 860, 100, 70);
  } else {
    x.font = "500 22px ui-monospace, Consolas, monospace";
    ["ML-DSA-65", "FIPS 204 · NIST L3", "VERIFIED ON-CHAIN", "", "ROBINHOOD CHAIN", "SELF-CUSTODY"].forEach((s, i) => x.fillText(s, 60, 120 + i * 40));
    x.fillStyle = "rgba(10,10,12,.3)";
    x.fillRect(0, 700, 640, 90);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function roundedRect(w: number, h: number, r: number) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
export async function tubeScene(canvas: HTMLCanvasElement): Promise<Scene> {
  const logo = await new Promise<HTMLImageElement | null>((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = "/brand/mark.svg"; });
  await document.fonts?.ready;
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x080808, 4, 20);
  const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 60);

  const textures = Array.from({ length: 18 }, (_, i) => tileTexture(i % 6, logo));
  const RINGS = 16, PER = 11, R = 3.4, GAP = 2.3;
  const tileGeo = new THREE.PlaneGeometry(1.15, 1.58);
  for (let i = 0; i < RINGS; i++) for (let k = 0; k < PER; k++) {
    if (Math.random() < 0.28) continue;
    const a = (k / PER) * Math.PI * 2 + i * 0.37 + (Math.random() - 0.5) * 0.15;
    const m = new THREE.Mesh(tileGeo, new THREE.MeshBasicMaterial({ map: pick(textures), side: THREE.DoubleSide, transparent: true, opacity: 0.92 }));
    const rr = R + (Math.random() - 0.5) * 0.5;
    m.position.set(Math.cos(a) * rr, Math.sin(a) * rr * 0.72, -i * GAP - Math.random() * 0.8);
    m.lookAt(0, 0, m.position.z); // front face (and its text) turned toward the camera path
    scene.add(m);
  }

  const card = new THREE.Group();
  const W = 1.6, H = 2.5;
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedRect(W, H, 0.12), { depth: 0.035, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 }), new THREE.MeshPhysicalMaterial({ color: 0xbfc4c8, metalness: 1, roughness: 0.25, envMap: env }));
  body.geometry.center();
  const faceMat = (back: boolean) => new THREE.MeshPhysicalMaterial({ map: cardTexture(logo, back), metalness: 0.85, roughness: 0.32, envMap: env, envMapIntensity: 0.9, clearcoat: 1, clearcoatRoughness: 0.15 });
  const faceGeo = new THREE.ShapeGeometry(roundedRect(W - 0.004, H - 0.004, 0.118));
  const uv = faceGeo.attributes.uv, p = faceGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / W + 0.5, p.getY(i) / H + 0.5);
  const front = new THREE.Mesh(faceGeo, faceMat(false));
  front.position.z = 0.0285;
  const back = new THREE.Mesh(faceGeo, faceMat(true));
  back.position.z = -0.0285;
  back.rotation.y = Math.PI;
  card.add(body, front, back);
  scene.add(card);
  scene.add(new THREE.AmbientLight(0xffffff, 0.4));
  const key = new THREE.DirectionalLight(0xffffff, 3);
  key.position.set(-3, 2, 4);
  scene.add(key);

  const state = { progress: 0 };
  const travel = RINGS * GAP - 9;
  const stop = loop(canvas, renderer, camera, (_dt, t) => {
    const pr = state.progress;
    camera.position.set(Math.sin(t * 0.2) * 0.1, Math.cos(t * 0.17) * 0.08, 2 - pr * travel);
    camera.lookAt(0, 0, camera.position.z - 10);
    card.position.set(0, 0.25 + Math.sin(t * 0.9) * 0.04, camera.position.z - 4.6 - (camera.aspect < 1 ? (1 / camera.aspect - 1) * 2.2 : 0) + pr * 0.8);
    card.rotation.y = pr * Math.PI * 2.5 + Math.sin(t * 0.5) * 0.12;
    card.rotation.z = Math.sin(t * 0.4) * 0.04;
    renderer.render(scene, camera);
  });
  return { state, dispose: stop };
}
