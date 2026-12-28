// O personagem: um corpo contínuo (malha gerada de volumes que se fundem) com ossos,
// movido por poses calculadas, e a prancha.
import * as THREE from 'three';
import { frame, newFrame } from './wave.js';
import { BOARDS, MIRROR, logo } from './gear.js';
import { SKY, SHADE, shared } from './scene.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), S = 1.1;
const _a = V(), _b = V(), _c = V(), _u = V(), _x = V(), _y = V(), _z = V(), _s = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
const aaGLSL = `float aa(float e){ return clamp(e/max(fwidth(e),1e-5)+.5,0.,1.); }`;

// Molhado: cada parte tem a sua rugosidade (rg) e o quanto espelha (wet). O reflexo usa a mesma conta do céu do pico, sem imagem para baixar
const WET = /* glsl */`uniform sampler2D tN; uniform vec3 uDeep,uBody,uThin; uniform float uIn,uTime; float rg=.5,wet=0.,f0=.05; vec2 rip=vec2(0.);
${SKY}
vec3 around(vec3 d){
  vec3 sea=mix(uDeep,uBody,.55)+uThin*.12;
  float wall=.62*smoothstep(.1,-.7,d.z); // para o lado da onda, o que aparece é a parede e não o céu
  return mix(mix(sea,sky(d),smoothstep(wall-.12,wall+.12,d.y)),uBody*.5+uThin*.4,uIn*.8);
}`;
const GLOSS = /* glsl */`{
  vec3 I=-normalize(vViewPosition), Nv=normalize(normal+vec3(rip,0.));
  float fr=wet*(f0+(1.-f0)*pow(1.-clamp(dot(-I,Nv),0.,1.),4.));
  outgoingLight=mix(outgoingLight,around(inverseTransformDirection(reflect(I,Nv),viewMatrix)),clamp(fr,0.,.85));
}
#include <opaque_fragment>`;

// ---------- esqueleto em repouso: de pé, peito para -Z, lado direito em +X ----------
const J = {};
for (const [k, s] of [['R', 1], ['L', -1]]) Object.assign(J, {
  ['hip' + k]: V(.088 * s, .91, 0), ['knee' + k]: V(.1 * s, .49, -.012), ['ank' + k]: V(.105 * s, .08, .02), ['toe' + k]: V(.115 * s, .04, -.13),
  ['sh' + k]: V(.168 * s, 1.405, .008), ['elb' + k]: V(.368 * s, 1.215, .012), ['wri' + k]: V(.545 * s, 1.045, 0), ['fin' + k]: V(.61 * s, .98, -.006),
});
const LEN = { thigh: J.hipR.distanceTo(J.kneeR) * S, shin: J.kneeR.distanceTo(J.ankR) * S, up: J.shR.distanceTo(J.elbR) * S, fore: J.elbR.distanceTo(J.wriR) * S };
const F0 = V(0, 0, -1);
// osso: [nome, origem, ponta, frente]
const BONES = [['hips', V(0, .95, 0), V(0, 1, 0), F0], ['spine', V(0, 1.02, 0), V(0, 1.15, 0), F0], ['chest', V(0, 1.18, 0), V(0, 1.42, 0), F0], ['head', V(0, 1.5, 0), V(0, 1.65, 0), F0]];
for (const k of ['R', 'L']) BONES.push(['thigh' + k, J['hip' + k], J['knee' + k], F0], ['shin' + k, J['knee' + k], J['ank' + k], F0], ['foot' + k, J['ank' + k], V(J['ank' + k].x, .08, -.2), UP],
  ['up' + k, J['sh' + k], J['elb' + k], F0], ['fore' + k, J['elb' + k], J['wri' + k], F0], ['hand' + k, J['wri' + k], J['fin' + k], F0]);
const BI = Object.fromEntries(BONES.map((b, i) => [b[0], i]));

function basis(out, a, dir, front, sc = 1) {
  const y = _y.copy(dir).normalize(), z = _z.copy(front).addScaledVector(y, -front.dot(y)).normalize().negate(), x = _x.crossVectors(y, z);
  return out.makeBasis(x, y, z).scale(_s.set(sc, sc, sc)).setPosition(a);
}

const CORE = ['hipR', 'hipL', 'shR', 'shL'], DOLL = [...CORE, 'head', 'wriR', 'wriL', 'ankR', 'ankL']; // pontos do boneco solto na vaca
const REST = Object.fromEntries(BONES.map(([n, a, b, f]) => { const d = V().subVectors(b, a).normalize(); return [n, { d, q: new THREE.Quaternion().setFromRotationMatrix(basis(new THREE.Matrix4(), V(), d, f)) }]; }));
// posição das mãos: [solto, curva para os dedos, curva para o calcanhar, rasgada, tubo, aéreo]
const ARM = {
  front: [[.35, -.16, .25], [.40, -.21, .14], [.42, -.14, .14], [.42, -.15, .15], [.33, -.06, .3], [.36, .2, .16]],
  back: [[.28, -.24, .27], [.39, -.17, .17], [.27, -.25, .28], [.41, -.12, .18], [.31, -.05, .26], [.2, -.2, .3]],
};
function bodyPrims(style, fem) {
  const long = style === 'longo', f = fem ? 1 : 0, p = [], add = (bone, a, b, r1, r2 = r1) => p.push({ b: BI[bone], ax: a.x, ay: a.y, az: a.z, dx: b.x - a.x, dy: b.y - a.y, dz: b.z - a.z, l2: Math.max(1e-9, a.distanceToSquared(b)), r1, dr: r2 - r1 });
  add('hips', V(-.052, .955, 0), V(.052, .955, 0), .098 + f * .006); 
  add('spine', V(-.035, 1.08, -.004), V(.035, 1.08, -.004), .092 - f * .013);
  add('chest', V(-.066, 1.27, .002), V(.066, 1.27, .002), .104 - f * .014); add('chest', V(-.05, 1.18, 0), V(.05, 1.18, 0), .093 - f * .013);
  add('chest', V(-.125, 1.402, .012), V(.125, 1.402, .012), .046 - f * .007); add('chest', V(0, 1.4, .014), V(0, 1.47, .006), .058 - f * .01, .046 - f * .007);
  add('head', V(0, 1.47, .006), V(0, 1.54, -.004), .045 - f * .006);
  add('head', V(0, 1.645, .008), V(0, 1.625, -.012), .09, .084); add('head', V(0, 1.572, -.038), V(0, 1.585, -.02), .042, .055); add('head', V(0, 1.618, -.1), V(0, 1.602, -.111), .006, .011);
  // cabelo
  add('head', V(-.016, 1.668, .02), V(.016, 1.668, .02), .09); add('head', V(0, 1.635, .05), V(0, 1.6, .05), .076, .06);
  add('head', V(-.045, 1.725, -.045), V(.05, 1.735, -.03), .032);
  if (long) { add('head', V(-.04, 1.6, .06), V(-.05, 1.47, .078), .055, .028); add('head', V(.04, 1.6, .06), V(.045, 1.45, .08), .055, .026); add('head', V(0, 1.6, .07), V(0, 1.43, .092), .05, .022); }
  if (long && fem) for (const s of [1, -1]) { add('head', V(.07 * s, 1.665, .02), V(.086 * s, 1.57, .035), .036, .03); add('head', V(.086 * s, 1.57, .035), V(.088 * s, 1.44, .03), .03, .018); }
  if (style === 'rabo') { add('head', V(0, 1.68, .09), V(0, 1.665, .13), .03, .034); add('head', V(0, 1.665, .135), V(0, 1.53, .165), .036, .03); add('head', V(0, 1.53, .165), V(0, 1.42, .15), .03, .012); }
  if (style === 'black' || style === 'cacheado') { // cachos: bolinhas espalhadas em volta da cabeça, menos no rosto
    const big = style === 'black', n = big ? 34 : 30, R = big ? .122 : .1;
    for (let i = 0; i < n; i++) {
      const y = 1 - 1.62 * (i + .5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (z < (y > .5 ? -.75 : y > .2 ? -.35 : big ? .05 : .15)) continue;
      const q = V(x * R * 1.02, 1.655 + y * R * .88, .022 + z * R); add('head', q, q.clone(), big ? .034 : .028);
    }
  }
  for (const [k, s] of [['R', 1], ['L', -1]]) {
    const j = n => J[n + k], mix = (a, b, t, z = 0) => a.clone().lerp(b, t).add(V(0, 0, z));
    add('head', V(.092 * s, 1.625, .012), V(.094 * s, 1.605, .008), .014, .01);
    add('hips', V(.058 * s, .915, .04), V(.062 * s, .9, .035), .076);
    add('chest', V(.06 * s, 1.315, -.042), V(.095 * s, 1.325, -.03), .058 - f * .003, .05 - f * .004);
    add('up' + k, V(.163 * s, 1.395, .008), mix(j('sh'), j('elb'), .3), .056 - f * .012, .047 - f * .01);
    add('up' + k, j('sh'), j('elb'), .047 - f * .01, .036 - f * .006); add('up' + k, mix(j('sh'), j('elb'), .4, -.012), mix(j('sh'), j('elb'), .7, -.01), .037 - f * .008, .034 - f * .007);
    add('fore' + k, j('elb'), mix(j('elb'), j('wri'), .3), .036 - f * .006, .038 - f * .007); add('fore' + k, mix(j('elb'), j('wri'), .3), j('wri'), .038 - f * .007, .023 - f * .003);
    add('hand' + k, j('wri'), j('fin'), .024, .026); add('hand' + k, j('fin'), V(.655 * s, .93, -.012), .022, .013); add('hand' + k, mix(j('wri'), j('fin'), .4), V(.6 * s, 1.005, -.05), .014, .011);
    add('thigh' + k, j('hip'), j('knee'), .083, .05); add('thigh' + k, j('hip'), mix(j('hip'), j('knee'), .66), .092, .082); // bermuda
    add('shin' + k, j('knee'), j('ank'), .046 - f * .003, .03 - f * .003); add('shin' + k, mix(j('knee'), j('ank'), .14, .016), mix(j('knee'), j('ank'), .48, .014), .04, .034);
    add('foot' + k, V(.105 * s, .042, .042), V(.112 * s, .034, -.1), .033, .03); add('foot' + k, V(.098 * s, .03, -.08), V(.1 * s, .024, -.158), .026, .019); add('foot' + k, V(.128 * s, .028, -.07), V(.135 * s, .022, -.135), .024, .017);
  }
  return p;
}
const cone = (p, x, y, z) => { const ex = x - p.ax, ey = y - p.ay, ez = z - p.az; let t = (ex * p.dx + ey * p.dy + ez * p.dz) / p.l2; t = t < 0 ? 0 : t > 1 ? 1 : t; const a = ex - p.dx * t, b = ey - p.dy * t, c = ez - p.dz * t; return Math.sqrt(a * a + b * b + c * c) - p.r1 - p.dr * t; };

function bodyGeometry(style, fem) {
  const prims = bodyPrims(style, fem), K = 75, field = (x, y, z) => { let s = 0; for (const p of prims) { const d = cone(p, x, y, z); if (d < .16) s += Math.exp(-K * d); } return s ? -Math.log(s) / K : .16; };
  const h = .02, x0 = -.72, y0 = -.06, z0 = -.2, nx = 73, ny = 97, nz = 23, g = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g[id(i, j, k)] = field(x0 + i * h, y0 + j * h, z0 + k * h);
  const cell = new Int32Array(g.length).fill(-1), pos = [], C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = C.map(c => g[id(i + c[0], j + c[1], k + c[2])]); let n = 0, x = 0, y = 0, z = 0;
    for (const [a, b] of E) if (v[a] < 0 !== v[b] < 0) { const t = v[a] / (v[a] - v[b]); n++; x += C[a][0] + (C[b][0] - C[a][0]) * t; y += C[a][1] + (C[b][1] - C[a][1]) * t; z += C[a][2] + (C[b][2] - C[a][2]) * t; }
    if (n) { cell[id(i, j, k)] = pos.length / 3; pos.push(x0 + (i + x / n) * h, y0 + (j + y / n) * h, z0 + (k + z / n) * h); }
  }
  const N = pos.length / 3, nor = new Float32Array(N * 3), si = new Uint16Array(N * 4), sw = new Float32Array(N * 4), e = .004;
  for (let v = 0; v < N; v++) {
    let [x, y, z] = pos.slice(v * 3, v * 3 + 3), gx, gy, gz;
    for (let it = 0; it < 2; it++) {
      gx = field(x + e, y, z) - field(x - e, y, z); gy = field(x, y + e, z) - field(x, y - e, z); gz = field(x, y, z + e) - field(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l; const d = field(x, y, z); x -= gx * d; y -= gy * d; z -= gz * d;
    }
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; nor.set([gx, gy, gz], v * 3);
    const w = new Float32Array(BONES.length); for (const p of prims) w[p.b] = Math.max(w[p.b], Math.pow(.02 / (Math.max(0, cone(p, x, y, z)) + .02), 4));
    const o = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4), t = o.reduce((s, i) => s + w[i], 0);
    o.forEach((b, i) => { si[v * 4 + i] = b; sw[v * 4 + i] = w[b] / t; });
  }
  const idx = [], tri = (a, b, c) => {
    const ax = pos[b * 3] - pos[a * 3], ay = pos[b * 3 + 1] - pos[a * 3 + 1], az = pos[b * 3 + 2] - pos[a * 3 + 2], bx = pos[c * 3] - pos[a * 3], by = pos[c * 3 + 1] - pos[a * 3 + 1], bz = pos[c * 3 + 2] - pos[a * 3 + 2];
    const f = (ay * bz - az * by) * nor[a * 3] + (az * bx - ax * bz) * nor[a * 3 + 1] + (ax * by - ay * bx) * nor[a * 3 + 2]; f < 0 ? idx.push(a, c, b) : idx.push(a, b, c);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = g[id(i, j, k)] < 0, q = (a, b, c, d) => { a = cell[a]; b = cell[b]; c = cell[c]; d = cell[d]; tri(a, b, c); tri(a, c, d); };
    if (s !== g[id(i + 1, j, k)] < 0) q(id(i, j, k), id(i, j - 1, k), id(i, j - 1, k - 1), id(i, j, k - 1));
    if (s !== g[id(i, j + 1, k)] < 0) q(id(i, j, k), id(i - 1, j, k), id(i - 1, j, k - 1), id(i, j, k - 1));
    if (s !== g[id(i, j, k + 1)] < 0) q(id(i, j, k), id(i - 1, j, k), id(i - 1, j - 1, k), id(i, j - 1, k));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); geo.setIndex(idx);
  return geo;
}

// ---------- prancha ----------
const curve = (K, t) => { let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const a = K[Math.max(0, i - 1)], b = K[i], c = K[i + 1], d = K[Math.min(K.length - 1, i + 2)], h = c[0] - b[0], u = (t - b[0]) / h, m1 = (c[1] - a[1]) / (c[0] - a[0]) * h, m2 = (d[1] - b[1]) / (d[0] - b[0]) * h; return (2 * u ** 3 - 3 * u * u + 1) * b[1] + (u ** 3 - 2 * u * u + u) * m1 + (3 * u * u - 2 * u ** 3) * c[1] + (u ** 3 - u * u) * m2; };
const THK = [[0, .012], [.12, .024], [.45, .034], [.7, .031], [.92, .017], [1, .004]], BL = 1.9 * S; // BL: a shortboard, que serve de régua para os pés
const rocker = t => .15 * Math.pow(Math.max(0, t - .45) / .55, 2.5) + .045 * Math.pow(Math.max(0, .4 - t) / .4, 2);
const shift = b => (b.len - 1.9) * .3 * S; // prancha comprida: sobra mais para o bico do que para a rabeta
const BGEO = {};
const REST_AT = [.02, .2, .5, .78, .95], _wf = newFrame(); // pontos ao longo da prancha que têm que ficar fora da água
function boardGeometry(b) {
  const nx = 64, nr = 28, pos = [], idx = [], L = b.len * S, up = Math.sqrt(b.len / 1.9);
  for (let i = 0; i <= nx; i++) for (let j = 0; j < nr; j++) {
    const t = i / nx, a = j / nr * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), w = curve(b.W, t) * S, th = curve(THK, t) * S * up;
    pos.push((t - .5) * L + shift(b), rocker(t) * up + Math.sign(s) * Math.pow(Math.abs(s), s > 0 ? .8 : .62) * th, Math.sign(c) * Math.pow(Math.abs(c), .82) * w);
    if (i < nx) { const k = i * nr + j, k2 = i * nr + (j + 1) % nr; idx.push(k, k + nr, k2, k2, k + nr, k2 + nr); }
  }
  for (const [r, f] of [[0, 1], [nx, 0]]) for (let j = 1; j < nr - 1; j++) f ? idx.push(r * nr, r * nr + j, r * nr + j + 1) : idx.push(r * nr, r * nr + j + 1, r * nr + j);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function finGeometry() {
  const s = new THREE.Shape(); s.moveTo(.06, 0); s.quadraticCurveTo(.03, .09, -.065, .125); s.quadraticCurveTo(-.03, .06, -.05, 0); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: .006, bevelEnabled: true, bevelSize: .002, bevelThickness: .002, bevelSegments: 1, curveSegments: 8 }); g.translate(0, 0, -.003); g.rotateX(Math.PI); return g;
}

export const LOOKS = {
  skin: ['#f0c39c', '#d99a6c', '#b5714a', '#8a5233', '#5b3522'], hair: ['#17110e', '#4a2c1a', '#c98f3c', '#e8d5a3', '#b5432a', '#8d6238'],
  shorts: ['#ff5a36', '#0e8c97', '#1f2a44', '#f2b632', '#e8568c', '#2f6f9f', '#5a3a3c', '#d9301c', '#15181b'], top: ['', '#12333d', '#f4f1ea', '#ff5a36', '#1d7a5c', '#2f86cc'],
  boardA: ['#f7f3ea', '#ffd84d', '#7fd6d0', '#ff8fa8', '#1c2530'], boardB: ['#ff5a36', '#0e8c97', '#1f2a44', '#e8568c', '#f2b632'],
};
export const DEFAULT = { stance: 'regular', skin: 2, hair: 1, hairStyle: 'curto', shorts: 0, top: 0, boardA: 0, boardB: 0, art: 0, who: 'homem', tat: 0, body: 'm', height: 1, board: 'short', shaper: '' };

const GEOS = {}; // o corpo é calculado uma vez só e vale para todos os surfistas
export class Surfer {
  constructor(scene) {
    const g = this.group = new THREE.Group(); scene.add(g); const C = () => ({ value: new THREE.Color() });
    this.un = { cSkin: C(), cHair: C(), cShorts: C(), cTop: C(), hasTop: { value: 0 }, longH: { value: 0 }, bulk: { value: 0 }, fem: { value: 0 }, tat: { value: 0 }, uLogo: { value: null }, uLogoOn: { value: 0 }, uDim: { value: new THREE.Vector4() }, uKind: { value: new THREE.Vector2() }, uMir: MIRROR, uIn: { value: 0 }, uCap: { value: Array.from({ length: 18 }, () => new THREE.Vector4(0, -99, 0, 0)) }, cA: C(), cB: C(), art: { value: 0 } };
    const patch = (m, decl, code) => { m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.un); for (const k of ['tN', 'uK', 'uTime', 'uSun', 'uHor', 'uMid', 'uZen', 'uGlow', 'uDeep', 'uBody', 'uThin']) sh.uniforms[k] = shared[k];
      sh.vertexShader = 'varying vec3 vB; varying float vN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vB=position; vN=normal.y;');
      sh.fragmentShader = 'varying vec3 vB; varying float vN;\n' + aaGLSL + decl + '\n' + sh.fragmentShader.replace('#include <common>', '#include <common>\n' + WET).replace('#include <color_fragment>', '#include <color_fragment>\n' + code)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rg;').replace('#include <opaque_fragment>', GLOSS);
    }; return m; };
    const skinM = patch(new THREE.MeshStandardMaterial({ roughness: .58 }), 'uniform vec3 cSkin,cHair,cShorts,cTop; uniform float hasTop,longH,bulk,fem,tat,uMir;', `
      vec3 p=vB; float ax=abs(p.x); vec3 c=cSkin;
      float face=step(p.z,-.03)*step(1.5,p.y);
      // boca com um leve sorriso
      c=mix(c,mix(cSkin*vec3(.72,.46,.42),vec3(.62,.2,.2),fem*.7),face*aa(.0032+.0016*fem-abs(p.y-1.5715-ax*ax*7.))*aa(.025-ax));
      // olhos: branco cortado pela pálpebra, íris e pupila
      vec2 e=vec2(ax-.035,p.y-1.634); float lid=.0048-e.x*e.x*18.; float open=face*aa(lid-e.y)*aa(e.y+.0062-e.x*e.x*14.)*aa(.0145-abs(e.x));
      c=mix(c,vec3(.8,.78,.74),open); c=mix(c,vec3(.13,.07,.035),open*aa(.0062-length(e))); c=mix(c,vec3(.015),open*aa(.0032-length(e))); c=mix(c,vec3(.9),open*aa(.0013-length(e-vec2(.002,.0022))));
      c=mix(c,cSkin*vec3(.22,.15,.13),face*aa(.0014+.0010*fem-abs(e.y-lid))*aa(.0155-abs(e.x)));
      c=mix(c,mix(cHair,vec3(.05,.03,.02),.45)*.8,face*aa(.0032-abs(p.y-1.653+(ax-.036)*(ax-.036)*9.))*aa(.019-abs(ax-.037)));
      // tatuagem na panturrilha direita (nas direitas a imagem é espelhada, então troca o lado do desenho)
      if(tat>.5&&p.y>.03&&p.y<.47&&(uMir>.5?-p.x:p.x)>0.){
        float a=atan(ax-.103,p.z-.012), y=p.y; float t=0.;
        if(tat<1.5){ // tribal: faixas e dentes em volta da perna
          float z=abs(fract(a*2.228)-.5)*2.;
          t=max(aa(.0045-abs(y-.395)),aa(.0045-abs(y-.235)));
          t=max(t,aa(y-.345)*aa(.345+.036*z-y)); t=max(t,aa(.284-y)*aa(y-.284+.036*z));
          t=max(t,aa(.010-abs(y-.3145+.012*sin(a*5.))));
        } else { // blackwork geométrico: a parte de trás inteira, da dobra do joelho até o calcanhar
          a=atan(ax-.104,p.z-mix(.022,-.004,smoothstep(.06,.4,y)));
          vec2 g=vec2(a*.0385/.030,(y-.2525)/.0365), f=abs(fract(g*.5+.5)*2.-1.); float dm=f.x+f.y, k=min(dm,2.-dm);
          float neg=max(aa(.075-abs(k-.80)),aa(.07-abs(k-.46))); neg=max(neg,aa(.13-k)); // linhas de pele entre os losangos
          float edge=min(1.52-abs(a),1.)*.0385, topo=.435-.030*abs(fract(g.x*.5)*2.-1.)-y;
          t=aa(edge)*aa(topo)*(1.-neg*aa(edge-.004)*aa(topo-.005));
        }
        c=mix(c,cSkin*.12+vec3(.008,.012,.016),clamp(t,0.,1.)*.88);
      }
      float hair=aa(p.y-1.632+p.z*.8+longH*(ax-.045)*.55*step(p.z,0.)+(1.-longH)*(.0035*sin(p.x*130.+1.)+.002*sin(p.x*290.)))*step(1.5,p.y); hair=max(hair,longH*step(1.40,p.y)*aa(.075+.025*step(1.5,p.y)-ax)*aa(max(p.z-mix(.064,.047,smoothstep(1.49,1.55,p.y)),fem*step(1.42,p.y)*step(-.012,p.z)>.5?ax-.066:-1.))); hair=max(hair,bulk*step(1.55,p.y)*step(-.05,max(p.z,p.y-1.735))*aa(length(p-vec3(0.,1.645,.01))-.103));
      float curl=sin(p.x*150.+sin(p.y*110.)*1.6)*sin(p.y*140.+sin(p.z*120.)*1.6)*sin(p.z*150.+p.x*60.);
      c=mix(c,cHair*mix(.88+.07*sin(p.x*210.+p.z*90.)+.06*sin(p.x*97.-p.y*40.+p.z*130.),1.+.38*curl,bulk),hair);
      float arm=dot(vec2(ax,p.y)-vec2(.168,1.405),vec2(.725,-.689));
      float top=aa(p.y-.985)*aa(1.475-p.y)*max(aa(.17-arm),step(ax,.16))*hasTop*(1.-hair); c=mix(c,cTop,top);
      c=mix(c,mix(cTop,vec3(1.),.75),top*step(.16,ax)*aa(.006-abs(arm-.155)));
      float sh=step(ax,.25)*aa(1.0-p.y)*aa(p.y-.625); vec3 sc=mix(cShorts,vec3(.97,.95,.9),max(aa(.0045-abs(p.y-.978)),aa(.009-abs(p.z-.005))*step(.11,ax)));
      c=mix(c,sc,sh); diffuseColor.rgb=c;
      // pele úmida (com partes mais e menos molhadas), cabelo encharcado, lycra acetinada e bermuda fosca
      float dr=texture2D(tN,vec2(p.x+p.z,p.y*.6)*1.7).r; rg=mix(.26,.5,smoothstep(.35,.65,dr)); wet=mix(.95,.4,smoothstep(.35,.65,dr));
      rg=mix(rg,.36,hair); wet=mix(wet,.45,hair); rg=mix(rg,.62,top); wet=mix(wet,.2,top); rg=mix(rg,.93,sh); wet*=1.-sh;`);
    const boardM = patch(new THREE.MeshStandardMaterial({ roughness: .22, side: THREE.DoubleSide }), 'uniform vec3 cA,cB; uniform float art,uLogoOn,uMir; uniform sampler2D uLogo; uniform vec4 uDim; uniform vec2 uKind;' + SHADE, `
      vec2 b=vec2((vB.x-uDim.z)/uDim.x,vB.z/uDim.y); vec3 c=cA; float m=0.;
      if(uKind.y>.5&&b.x+.5<.075*(1.-abs(b.y)/.5)) discard; // rabeta da fish
      if(art<.5) m=max(aa(.035-abs(b.x-.2)),aa(.010-abs(b.x-.265)));
      else if(art<1.5) m=max(aa(b.x*2.2+b.y*.5-.42),aa(.05-abs(b.x*2.2+b.y*.5-.28)));
      else if(art<2.5){ vec2 r=vec2((b.x-.12)*3.6,b.y*.47); float l=length(r); m=max(aa(.16-l),aa(sin(atan(r.y,r.x)*12.))*aa(l-.21)*step(.12,b.x+.12)); }
      else if(art<3.5){ vec2 k=floor(vec2(b.x*22.,b.y*3.+50.5)); m=step(.5,mod(k.x+k.y,2.))*aa(b.x-.17); }
      c=mix(c,cB,m); c=mix(c,vec3(.45,.33,.22),aa(.012-abs(b.y))*.55*(1.-m));
      float deck=step(0.,vN), lc=deck>.5?(art>3.5?.27:.35):.02, ll=deck>.5?(art>3.5?.25:.17):.3, lh=ll*uDim.x*.5;
      vec2 lu=vec2((b.x-lc)/ll,-vB.z/lh*(deck>.5?1.:-1.)); if(uMir>.5) lu.x=-lu.x; vec4 lg=texture2D(uLogo,clamp(lu+.5,0.,1.));
      c=mix(c,lg.rgb,lg.a*uLogoOn*step(abs(lu.x),.5)*step(abs(lu.y),.5));
      float px=vB.x/${BL.toFixed(3)}, pad=uKind.x*deck*aa(-.29-px)*aa(px+.44)*aa(.62-abs(b.y)); c=mix(c,vec3(.055,.065,.075)*(1.+.7*step(.5,fract(px*95.))),pad);
      c=mix(c,cB*.9,aa(abs(b.y)-.985)*.0); diffuseColor.rgb=c;
      // resina espelha, o deck de borracha não. A água corre do bico para a rabeta em filetes
      vec4 w1=texture2D(tN,vec2(vB.x*.07+uTime*.05,vB.z*.8)), w2=texture2D(tN,vec2(vB.x*.16+uTime*.13,vB.z*1.3+.4));
      float film=smoothstep(.3,.75,w1.r*.55+w2.r*.45); rip=((w1.ba+w2.ba)-1.)*.16;
      rg=mix(mix(.2,.09,film),.95,pad); f0=mix(.08,.24,film); wet=1.-pad;
      if(deck>.5) diffuseColor.rgb*=1.-.6*shade(cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz,8); // pé, pernas e corpo fazem sombra no deck
     `);
    this.board = new THREE.Mesh(new THREE.BufferGeometry(), boardM); g.add(this.board);
    const fm = new THREE.MeshStandardMaterial({ color: 0x15202a, roughness: .3 }), fg = finGeometry();
    this.fins = [0, 1, 2].map(() => { const f = new THREE.Mesh(fg, fm); this.board.add(f); return f; });
    this.bones = BONES.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; return b; });
    const inv = BONES.map(([, a, b, f]) => basis(new THREE.Matrix4(), a, V().subVectors(b, a), f).invert());
    this.body = new THREE.SkinnedMesh(new THREE.BufferGeometry(), skinM); this.body.frustumCulled = false; this.body.bindMode = 'detached';
    this.skel = new THREE.Skeleton(this.bones, inv); this.body.bind(this.skel, new THREE.Matrix4()); g.add(this.body);
    this.crouch = .4; this.lean = 0; this.tube = 0; this.slide = 0; this.t = 0; this.q = new THREE.Quaternion(); this.qT = new THREE.Quaternion(); this.F = V(1); this.U = V(0, 1); this.R = V(0, 0, 1);
    this.vel = V(); this.pp = null; this.sw = V(); this.swv = V(); this.lag = V(); this.jp = Object.fromEntries(DOLL.map(n => [n, V()])); this.kn = { R: V(), L: V() }; this.fix = [0, 0, 0]; this.dep = []; this.wq = new Array(REST_AT.length * 2).fill(null); this.wn = V(0, 1, 0); this.rag = null; this.nose = this.tenP = this.st = this.hk = this.tw = this.twv = 0; this.size = 1; this.bs = S; this.front = 1; this.mid = V(); this.chestQ = new THREE.Quaternion(); this.hand = [V(.3, -.1, .26), V(.24, -.14, .28)]; this.setLook(DEFAULT);
  }
  setLook(l) {
    const u = this.un, set = (k, c) => u[k].value.set(c);
    set('cSkin', LOOKS.skin[l.skin]); set('cHair', LOOKS.hair[l.hair]); set('cShorts', LOOKS.shorts[l.shorts]); set('cA', LOOKS.boardA[l.boardA]); set('cB', LOOKS.boardB[l.boardB]);
    u.hasTop.value = l.top ? 1 : 0; if (l.top) set('cTop', LOOKS.top[l.top]); u.art.value = l.art; u.longH.value = l.hairStyle === 'longo' || l.hairStyle === 'rabo' ? 1 : 0; u.tat.value = l.tat; u.fem.value = l.body === 'f' ? 1 : 0; u.bulk.value = /black|cacheado/.test(l.hairStyle) ? 1 : 0;
    this.body.geometry = GEOS[l.body + l.hairStyle] ??= bodyGeometry(l.hairStyle, l.body === 'f'); this.size = [.92, 1, 1.09][l.height]; this.bs = S * this.size;
    const b = this.bd = BOARDS[l.board], L = b.len * S; this.board.geometry = BGEO[l.board] ??= boardGeometry(b); u.uDim.value.set(L, b.wid * S, shift(b), 0); u.uKind.value.set(b.pad, l.board === 'fish' ? 1 : 0);
    const ground = u[l.art === 1 ? 'cB' : 'cA'].value; u.uLogo.value = logo(l.shaper, ground.r * .3 + ground.g * .6 + ground.b * .1 < .22); u.uLogoOn.value = l.shaper ? 1 : 0;
    const F = { 1: [[.13, 0, 0, 1.7]], 2: [[.16, .15, .05, 1.25], [.16, -.15, -.05, 1.25]], 3: [[.17, .135, .06, 1], [.17, -.135, -.06, 1], [.07, 0, 0, 1]] }[b.fins];
    this.fins.forEach((f, i) => { const p = F[i]; if (f.visible = !!p) { f.position.set((p[0] - .5) * L + shift(b), rocker(p[0]) - .015, p[1] * S); f.rotation.y = p[2]; f.scale.setScalar(p[3]); } });
  }
  swingBone(n, a, dir, q) {
    const d = _y.copy(dir).normalize().applyQuaternion(_q.copy(q).invert()); q.multiply(_q.setFromUnitVectors(REST[n].d, d));
    this.bones[BI[n]].matrixWorld.compose(a, _q.copy(q).multiply(REST[n].q), _s.set(this.bs, this.bs, this.bs));
  }
  bone(n, a, dir, front) { basis(this.bones[BI[n]].matrixWorld, a, dir, front, this.bs); }
  joint(a, b, l1, l2, pole, out) {
    const d = _y.subVectors(b, a); let len = d.length(); d.divideScalar(len || 1); const mx = (l1 + l2) * .992, mn = Math.abs(l1 - l2) + .09;
    if (len > mx) { len = mx; b.copy(a).addScaledVector(d, len); } else if (len < mn) { len = mn; b.copy(a).addScaledVector(d, len); }
    const c = (l1 * l1 + len * len - l2 * l2) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - c * c)), p = _x.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    return out.copy(a).addScaledVector(d, c).addScaledVector(p, h);
  }
  // Apoia a prancha inteira na água: mede bico, meio, rabeta e as duas bordas e corrige altura e inclinação até o deck não entrar
  rest(dt, s) {
    const o = this.board, b = this.bd, fix = this.fix, L = b.len * S, up = Math.sqrt(b.len / 1.9); let h = 0, a = 0, r = 0;
    if (s.snap) this.wq.fill(null);
    if (s.air < .02 && s.state !== 'float' && s.state !== 'air') {
      const n = REST_AT.length * 2, ix = L * L * .1, iz = .035, D = this.dep; this.wn.set(0, 0, 0);
      for (let i = 0; i < n; i++) {
        const t = REST_AT[i >> 1], z = (i & 1 ? 1 : -1) * curve(b.W, t) * S * .92, x = (t - .5) * L + shift(b), e = D[i] ??= [0, 0, 0];
        _z.set(x, rocker(t) * up + curve(THK, t) * S * up * .5 + .05, z).applyQuaternion(o.quaternion).add(o.position);
        this.wq[i] = this.water(_z, _wf, this.wq[i]); e[0] = _x.subVectors(_wf.pos, _z).dot(_wf.normal) + .012 - (z * this.lean > 0 ? .03 * Math.abs(this.lean) : 0); e[1] = x; e[2] = z; this.wn.add(_wf.normal);
      }
      this.wn.normalize();
      if (Math.min(...D.map(e => Math.abs(e[0]))) < .7) for (let it = 0; it < 16; it++) { // empurra sempre o ponto mais fundo para fora
        let w = null; for (const e of D) if (!w || e[0] > w[0]) w = e; if (w[0] < .002) break;
        const k = w[0] / (1 + w[1] * w[1] / ix + w[2] * w[2] / iz), ka = k * w[1] / ix, kr = k * w[2] / iz; h += k; a += ka; r += kr; for (const e of D) e[0] -= k + ka * e[1] + kr * e[2];
      }
    } else this.wq.fill(null);
    const go = [Math.min(h, .5), THREE.MathUtils.clamp(a, -.5, .5), THREE.MathUtils.clamp(r, -.6, .6)]; for (let i = 0; i < 3; i++) fix[i] += (go[i] - fix[i]) * (s.snap ? 1 : 1 - Math.exp(-dt * (Math.abs(go[i]) > Math.abs(fix[i]) ? 28 : 12)));
    o.position.addScaledVector(this.wn, fix[0]); o.quaternion.multiply(_q.setFromAxisAngle(_x.set(0, 0, 1), fix[1])).multiply(_q.setFromAxisAngle(_x.set(1, 0, 0), -fix[2]));
  }
  // guarda a pose em cápsulas para a sombra: tronco, cabeça, coxas, canelas, braços e prancha
  caps(P) {
    const c = this.un.uCap.value, B = this.bs, set = (i, a, b, r) => { c[i * 2].set(a.x, a.y, a.z, r * B); c[i * 2 + 1].set(b.x, b.y, b.z, 0); }, k = this.kn;
    set(0, _x.addVectors(P.hipR, P.hipL).multiplyScalar(.5), _y.addVectors(P.shR, P.shL).multiplyScalar(.5), .15); set(1, P.head, P.head, .12);
    set(2, P.hipR, k.R, .08); set(3, P.hipL, k.L, .08); set(4, k.R, P.ankR, .055); set(5, k.L, P.ankL, .055); set(6, P.shR, P.wriR, .045); set(7, P.shL, P.wriL, .045);
    const o = this.board, L = this.bd.len * S * .5 - .04; _z.set(1, 0, 0).applyQuaternion(o.quaternion); set(8, _x.copy(o.position).addScaledVector(_z, -L), _y.copy(o.position).addScaledVector(_z, L), .5 * this.bd.wid * S / B);
  }
  // s: a volta (Ride) · this.front = +1 de frente para a onda, -1 de costas
  update(dt, s) {
    this.un.uIn.value = this.tube;
    if (s.state === 'fall') return this.wipe(dt, s);
    if (this.rag) { this.rag = null; this.pp = null; }
    this.t += dt; const k = 1 - Math.exp(-dt * 9), T = this.t, sg = this.front;
    this.crouch += (s.crouch - this.crouch) * k; this.lean += (s.turn - this.lean) * k; this.tube += ((s.inTube ? 1 : 0) - this.tube) * k; this.slide += (s.slide - this.slide) * k;
    const lean = this.lean, cr = this.crouch, tb = this.tube, sl = this.slide;
    // o tronco segue a curva com um leve atraso e passa um tiquinho do ponto, como peso de verdade
    const goalT = lean * (1 + sl * .5); this.twv += ((goalT - this.tw) * 62 - this.twv * 10) * Math.min(dt, .034); this.tw += this.twv * Math.min(dt, .034); if (s.snap) { this.tw = goalT; this.twv = 0; }
    this.st += ((s.stand ? 1 : 0) - this.st) * (1 - Math.exp(-dt * 7)); this.hk += ((s.hit ? 1 : 0) - this.hk) * (1 - Math.exp(-dt * 11)); const tw = this.tw, st = this.st, bat = this.hk, wet = 1 - Math.min(1, s.air * 2);
    const f = _a.copy(s.fwd).normalize(), u = _b.copy(s.up).addScaledVector(f, -s.up.dot(f)).normalize(), r = _c.crossVectors(f, u);
    this.qT.setFromRotationMatrix(_m.makeBasis(f, u, r));
    this.qT.multiply(_q.setFromAxisAngle(_x.set(0, 1, 0), -sl * .95)) // rabeta escorrega na rasgada
      .multiply(_q.setFromAxisAngle(_x.set(1, 0, 0), lean * .58 + wet * Math.sin(T * 5.7 + 1) * .016)).multiply(_q.setFromAxisAngle(_x.set(0, 0, 1), .06 + s.pose * -.05 + wet * Math.sin(T * 7.3) * .011));
    if (s.snap) this.q.copy(this.qT); else this.q.slerp(this.qT, 1 - Math.exp(-dt * 16));
    const o = this.board; o.quaternion.copy(this.q); o.position.copy(s.pos); this.rest(dt, s); const Q = o.quaternion;
    const F = this.F.set(1, 0, 0).applyQuaternion(Q), BU = _u.set(0, 1, 0).applyQuaternion(Q), side = this.R.set(0, 0, 1).applyQuaternion(Q);
    o.position.addScaledVector(BU, .05);
    const at = (x, y, z) => V().copy(o.position).addScaledVector(F, x * S).addScaledVector(BU, y * S).addScaledVector(side, z * S);
    const U = this.U.copy(BU).lerp(UP, .3).addScaledVector(side, lean * .30).normalize(), toe = V().copy(side).multiplyScalar(-sg); // toe = lado dos dedos do pé
    // peso do corpo: cada tranco da prancha comprime o joelho e balança tronco e braços, que voltam como mola
    const hh = Math.min(.034, Math.max(.004, dt)), w = this.sw, wv = this.swv;
    if (s.snap || !this.pp) { this.pp = (this.pp || V()).copy(s.pos); this.vel.set(0, 0, 0); w.set(0, 0, 0); wv.set(0, 0, 0); this.lag.set(0, 0, 0); }
    const v1 = V().subVectors(s.pos, this.pp).divideScalar(hh).clampLength(0, 18), ac = this.vel.clone().negate(); this.pp.copy(s.pos); this.vel.lerp(v1, 1 - Math.exp(-hh * 14)); ac.add(this.vel).divideScalar(hh).clampLength(0, 26);
    for (const [c, d, g, K, C, m] of [['x', F, .3, 55, 8.5, .13], ['y', U, .5, 85, 10, .11], ['z', side, .3, 55, 8.5, .13]]) { wv[c] += (-g * ac.dot(d) - K * w[c] - C * wv[c]) * hh; w[c] = THREE.MathUtils.clamp(w[c] + wv[c] * hh, -m, m); }
    this.lag.lerp(w, 1 - Math.exp(-hh * 8)); const lg = this.lag; // os braços chegam depois do tronco
    if (s.grabKind === 'Superman') U.lerp(BU, s.grab).normalize(); // na vertical, "para cima" é o deck da prancha
    const mixv = (...a) => { const v = V(); for (let i = 0; i < a.length; i += 2) v.addScaledVector(a[i], a[i + 1]); return v; };
    // pés: o de trás em cima das quilhas, o da frente logo depois do meio
    const kind = s.grabKind, pig = sg < 0 ? tb * (1 - st) : 0, // tubo de backside: agacha e segura a borda
       met = kind === 'Método' ? s.grab : 0, sup = kind === 'Superman' ? s.grab : 0, fF = at(.27, .115, .02 * sg), fB = at(-.47, .125, .02 * sg), B = this.bs, hk = this.size, wide = this.bd.wid / .243, bob = Math.sin(T * 5.1) * .008 + Math.sin(T * 2.7) * .01 + wet * Math.sin(T * 11 + Math.sin(T * 3.1) * 2) * .005, fr = 1 - sup;
    if (s.snap) this.nose = this.tenP = 0; this.nose = THREE.MathUtils.clamp(this.nose + (s.nosing ? dt / 1.7 : -dt / 1.2), 0, 1); this.tenP += ((s.ten ? 1 : 0) - this.tenP) * (1 - Math.exp(-dt * 6));
    const ns = this.nose, nb = (s.bal || 0) * ns, tip = THREE.MathUtils.smoothstep(ns, .8, 1), go = Math.sin(Math.PI * ns), stp = Math.sin(ns * Math.PI * 4) * go; // longboard: anda até o bico
    if (ns > 0) { // passada cruzada: um pé por vez sai do deck, passa pela frente do outro e pisa
      const E = THREE.MathUtils.smoothstep, run = (path, foot, cross) => {
        let x = path[0][1], up = 0, z = 0; for (let i = 1; i < path.length; i++) { const [a, x1] = path[i], b = path[i][2], k = E(ns, a, b); x += (x1 - path[i - 1][1]) * k; const l = Math.sin(Math.PI * k); up += l; z += l * cross; }
        foot.copy(at(x, .115 + .14 * Math.pow(Math.max(0, x) / 1.45, 2) + up * .16, .02 * sg - sg * z)); // sg * z: desvia para o lado dos dedos para não bater na outra perna
      };
      run([[0, -.47], [0, .5, .25], [.5, 1.16, .75]], fB, .13); run([[0, .27], [.25, .86, .5], [.75, 1.47, 1]], fF, .04);
      if (this.tenP > .01) fB.lerp(at(1.45, .255, .13 * sg), this.tenP).addScaledVector(BU, Math.sin(Math.PI * this.tenP) * .06); // Hang Ten: o outro pé também vai para a ponta
    }
    const pel = V().copy(fF).lerp(fB, .5).addScaledVector(U, (.70 - cr * .33 - s.grab * (kind === 'Método' || kind === 'Double Grab' ? .2 : .1) - pig * .15 - sl * .07 + st * .05 + bob) * B).addScaledVector(side, (tw * .055 + bat * .03) * B).addScaledVector(toe, st * .09 * B).addScaledVector(toe, (-.07 - cr * .09) * B).addScaledVector(F, -cr * .03);
    pel.addScaledVector(U, (w.y + s.pose * .05 + ns * .05 + go * .07 + Math.abs(stp) * .025) * B * fr).addScaledVector(F, (w.x * .6 + Math.sin(T * .9) * .018 + nb * .13 - tip * .05) * B * fr).addScaledVector(side, w.z * .5 * B * fr);
    if (sup) { pel.lerp(at(-.52, .40, 0), sup); fF.lerp(at(-1.33, .47, .085 * sg), sup); fB.lerp(at(-1.29, .52, -.085 * sg), sup); } // Superman: corpo esticado atrás da prancha
    // tronco aberto para a frente da prancha, girando junto com a curva
    const open = (sg > 0 ? .62 : .82) + tb * .12, cd = mixv(toe, Math.cos(open), F, Math.sin(open), side, tw * .62 + bat * Math.sign(tw || 1) * .45, F, sl * -.12);
    const tor = mixv(U, 1, toe, .05 + cr * .34 + met * -.95 + ({ Indy: .45, 'Double Grab': .3 }[kind] || 0) * s.grab + pig * .6 - st * .2, F, -st * .12 + .14 + cr * .14 + met * .4 + (kind === 'Double Grab' ? .5 * s.grab : 0), side, tw * .2 + w.z * 1.7, F, w.x * 1.7 + Math.sin(T * 1.3) * .025, toe, -w.y * .9, F, nb * .8 - tip * .16).normalize();
    if (sup) tor.lerp(mixv(F, 1, U, .12), sup).normalize();
    if (sup) cd.lerp(mixv(U, -1, F, .1), sup * .97); cd.addScaledVector(tor, -cd.dot(tor)).normalize(); const sx = V().crossVectors(cd, tor); // ombro direito
    const hd0 = mixv(toe, .85, F, .45, side, lean * .4 + tw * .14), hU = mixv(U, 1, toe, .1).normalize(); if (sup) { hU.lerp(F, sup * .97).normalize(); hd0.lerp(mixv(U, -1), sup * .97); hd0.addScaledVector(hU, -hd0.dot(hU)).normalize(); }
    this.bone('hips', pel, hU, hd0);
    const sp = mixv(pel, 1, hU, .065 * B), ch = mixv(sp, 1, tor, .155 * B), nk = mixv(ch, 1, tor, .31 * B);
    this.bone('spine', sp, mixv(hU, .4, tor, .6), mixv(hd0, .5, cd, .5)); this.bone('chest', ch, tor, cd);
    const look = mixv(F, 1, side, tw * .75 + bat * tw * .4, UP, -.1 - (s.air ? .25 : 0) + THREE.MathUtils.clamp(this.vel.y * .05, -.3, .3), cd, .25 * (1 - sup)).normalize(), hu = mixv(U, .6, UP, .4, tor, .15); this.bone('head', nk, hu, look); this.jp.head.copy(nk).addScaledVector(hu, .2 * B);
    this.mid.copy(ch); this.chestQ.setFromRotationMatrix(_m.makeBasis(sx, tor, V().copy(cd).negate())); const tq = THREE.MathUtils.clamp(-lean * sg, -1, 1); // tq > 0: curva para o lado dos dedos
    const e = V(), hx = V().crossVectors(hd0, hU).normalize();
    for (const [n, m] of [['R', 1], ['L', -1]]) {
      const isF = m === sg; // direito na frente = goofy
      const hip = mixv(pel, 1, hx, m * .088 * B, hU, -.04 * B), foot = isF ? fF.clone() : fB.clone();
      // joelhos para o lado dos dedos; o de trás entra na direção da frente
      const pole = isF ? mixv(toe, 1, F, .42, U, .15) : mixv(toe, .8, F, .72, U, .15), fd = mixv(toe, 1, F, isF ? .5 : .12), fu = BU.clone();
      if (sup) { pole.lerp(mixv(BU, -1), sup); fd.lerp(mixv(F, -1, BU, -.4), sup); fu.lerp(mixv(BU, -1, F, .4), sup); } // pernas juntas, joelho para a prancha e ponta do pé esticada
      this.joint(hip, foot, LEN.thigh * hk, LEN.shin * hk, pole, e);
      this.bone('thigh' + n, hip, mixv(e, 1, hip, -1), pole); this.bone('shin' + n, e, mixv(foot, 1, e, -1), pole);
      this.bone('foot' + n, foot, fd, fu); this.kn[n].copy(e);
      // braços: alvo da mão no referencial do peito (para fora, para cima, para a frente), com transição suave
      const sh = mixv(ch, 1, tor, .225 * B, sx, m * .168 * B), P = ARM[isF ? 'front' : 'back'], h = this.hand[isF ? 0 : 1], sway = Math.sin(T * 2.6 + m * 1.4) * .02 + Math.sin(T * 1.1 + m) * .014 + s.pose * .08 + Math.min(.12, Math.abs(lg.z) + Math.abs(lg.x)) * .9;
      const wt = [1, Math.max(0, tq), Math.max(0, -tq), Math.min(1, sl * 1.6), tb, s.air]; let hx0 = 0, hy0 = 0, hz0 = 0;
      wt.forEach((w, i) => { const p = P[i]; hx0 += (p[0] - hx0) * w; hy0 += (p[1] - hy0) * w; hz0 += (p[2] - hz0) * w; });
      const out = m * tw > 0 ? -1 : 1, mv = Math.min(1, Math.abs(tw)) * Math.min(1, .35 + sl); // na curva, a mão de dentro desce para a água e a de fora sobe
      hy0 += out * mv * .13 + bat * .16; hx0 += mv * .03 + bat * .04; hz0 += out * mv * .05; if (st > .01) { hx0 += ((isF ? .33 : .35) - hx0) * st; hy0 += ((isF ? -.12 : -.2) - hy0) * st; hz0 += ((isF ? .2 : .06) - hz0) * st; }
      h.lerp(_x.set(hx0, hy0 + sway, hz0), s.snap ? 1 : 1 - Math.exp(-dt * 6.5));
      const hand = mixv(sh, 1, sx, m * h.x * B, tor, h.y * B, cd, h.z * B, U, (-lg.y * 1.1 + ns * .12 + (isF ? -1 : 1) * nb * .3 + Math.sin(T * 10 + m * 1.5) * Math.min(1, Math.abs(nb) * 1.4) * .11) * B * fr, F, (lg.x * 1.2 + (isF ? .1 : -.1) * ns - nb * .22 + (isF ? 1 : -1) * stp * .16) * B * fr, side, lg.z * 1.2 * B * fr);
      // mão na borda: nos grabs do aéreo e, sozinha, no tubo de costas para a onda (mão de trás na borda de fora)
      const both = kind === 'Double Grab' || sup > 0, hold = Math.max(s.grab * (both || isF === (kind === 'Método') ? 1 : 0), !isF ? pig : 0);
      if (hold > .01) hand.lerp(sup ? at(.16, .09, (isF ? .22 : -.22) * sg * wide) : isF ? at(.02, .09, .235 * sg * wide) : at(-.06, .09, -.235 * sg * wide), hold);
      this.joint(sh, hand, LEN.up * hk, LEN.fore * hk, mixv(sx, m * .55, tor, -.75, cd, -.4), e);
      this.jp['hip' + n].copy(hip); this.jp['ank' + n].copy(foot); this.jp['sh' + n].copy(sh); this.jp['wri' + n].copy(hand);
      // cada osso só balança a partir do osso anterior, sem rodar em torno de si: é o que evita a torção
      const q = this.chestQ.clone(); this.swingBone('up' + n, sh, mixv(e, 1, sh, -1), q); this.swingBone('fore' + n, e, mixv(hand, 1, e, -1), q); this.swingBone('hand' + n, hand, mixv(hand, 1, e, -1), q);
    }
    this.caps(this.jp);
  }

  // ---------- vaca: o corpo vira um boneco solto (pontos ligados por distâncias) e a prancha voa por conta própria ----------
  startWipe(s) {
    const B = this.bs, J = this.jp, F = this.F, why = s.why || 'lip', v = this.vel.clone().clampLength(0, 7), w = V(), R = Math.random;
    if (why === 'lip') { v.multiplyScalar(.4).add(V(0, -1.6, 3.4)); w.set(5.5, 0, 0); } // o lip joga para a frente e para baixo
    else if (why === 'spin' || why === 'nose') { v.multiplyScalar(.6).add(V(.8, 1.6, 1)); w.crossVectors(UP, F).multiplyScalar(5.5); } // a borda enterra e ele passa por cima do bico
    else { v.multiplyScalar(.3).add(V(-2, 1.8, 2)); w.set(4.5, 0, 2.5); }
    w.y += (R() - .5) * 4; const c = V(); for (const n of CORE) c.addScaledVector(J[n], .25);
    const P = {}; for (const n of DOLL) P[n] = { p: J[n].clone(), o: V(), v: v.clone().add(V().crossVectors(w, V().subVectors(J[n], c))) };
    const L = [], link = (a, b, d, soft) => L.push([P[a], P[b], d * B, soft]), side = Math.hypot(.485, .08), dia = Math.hypot(.485, .256), leg = (LEN.thigh + LEN.shin) / S, arm = (LEN.up + LEN.fore) / S;
    link('hipR', 'hipL', .176); link('shR', 'shL', .336); link('hipR', 'shR', side); link('hipL', 'shL', side); link('hipR', 'shL', dia); link('hipL', 'shR', dia); link('head', 'shR', .33); link('head', 'shL', .33);
    for (const n of ['R', 'L']) { link('hip' + n, 'ank' + n, leg * .97, .42); link('sh' + n, 'wri' + n, arm * .97, .35); } // com folga: dobra, mas não estica além da conta
    link('ankR', 'ankL', 9, .16 / 9);
    const o = this.board, bv = this.vel.clone().clampLength(0, 6).multiplyScalar(.5).add(why === 'spin' ? V(.5, 2.6, -.4) : V((R() - .5) * 2, 4.2, 1.2));
    return { t: 0, P, L, w, seed: R() * 9, f: newFrame(), q: null, bf: newFrame(), bq: null, bp: o.position.clone(), bv, bw: V((R() - .5) * 7, (R() - .5) * 5, (R() < .5 ? -1 : 1) * (3 + R() * 3)), bQ: o.quaternion.clone() };
  }
  // plano da água mais perto do ponto p
  water(p, f, q) {
    if (q === null) { let best = 1e9; for (let i = 9; i < 16; i += .5) { frame(p.x, i, f); const d = f.pos.distanceToSquared(p); if (d < best) { best = d; q = i; } } }
    for (let i = 0; i < 2; i++) { frame(p.x, q, f); q = THREE.MathUtils.clamp(q + THREE.MathUtils.clamp(_x.subVectors(p, f.pos).dot(f.down) / f.len, -.5, .5), 8.6, 16.5); }
    frame(p.x, q, f); return q;
  }
  wipe(dt, s) {
    dt = Math.min(.034, dt); const g = this.rag ??= this.startWipe(s), P = g.P, B = this.bs, hk = this.size, c = V(), pull = V(), flow = V(), a = V(), h = dt / 2; g.t += dt; this.t += dt;
    const roll = Math.exp(-g.t * 1.2) * 5.5, T = g.t * 7 + g.seed, loose = Math.max(0, 1 - g.t / 2.2);
    for (const n of CORE) c.addScaledVector(P[n].p, .25); g.q = this.water(c, g.f, g.q); const N = g.f.normal, W = g.f.pos;
    pull.subVectors(s.pos, c).multiplyScalar(3.4).clampLength(0, 11); pull.y *= .25;
    if (!g.in && a.subVectors(c, W).dot(N) < .12 && g.t > .15) { g.in = true; this.splash = 1; } // bateu na água
    for (let it = 0; it < 2; it++) {
      const x = this.frameOf(P);
      for (const n of DOLL) {
        const k = P[n], d = -a.subVectors(k.p, W).dot(N), wet = THREE.MathUtils.clamp(d / .16 + .2, 0, 1); k.o.copy(k.p);
        k.v.y += (-9.8 + THREE.MathUtils.clamp((d + .1) / .3, 0, 1) * 23) * h; k.v.addScaledVector(pull, h * .9);
        if (wet > 0) { // dentro da água: a espuma arrasta e roda o corpo
          flow.copy(pull).add(a.subVectors(k.p, c).cross(_x.set(-roll, Math.sin(T * .5) * roll * .3, -roll * .35))); flow.x += Math.sin(T + k.p.y * 5) * .7 * loose; flow.y += Math.sin(T * 1.3 + k.p.x * 4) * .9 * loose;
          k.v.lerp(flow, 1 - Math.exp(-h * 5 * wet));
        }
      }
      for (const [n, m] of [['R', 1], ['L', -1]]) { // braços procurando apoio e pernas batendo, com pouca força
        const f1 = Math.sin(T + m * 1.6), f2 = Math.sin(T * .8 + m * 1.2);
        a.copy(P['sh' + n].p).addScaledVector(x.sx, m * .34 * B).addScaledVector(x.tor, (.14 + .26 * f1) * B).addScaledVector(x.cd, (.18 + .14 * f2) * B).sub(P['wri' + n].p); P['wri' + n].v.addScaledVector(a, h * 34);
        a.copy(P['hip' + n].p).addScaledVector(x.tor, (-.62 + .1 * f1) * B).addScaledVector(x.cd, (.2 + .22 * f2) * B).addScaledVector(x.sx, m * .1 * B).sub(P['ank' + n].p); P['ank' + n].v.addScaledVector(a, h * 26);
      }
      a.copy(P.shR.p).add(P.shL.p).multiplyScalar(.5).addScaledVector(x.tor, .28 * B).sub(P.head.p); P.head.v.addScaledVector(a, h * 90);
      for (const n of DOLL) P[n].p.addScaledVector(P[n].v, h);
      for (let i = 0; i < 6; i++) for (const [p, q, len, min] of g.L) {
        a.subVectors(q.p, p.p); const l = a.length() || 1e-4, want = min ? THREE.MathUtils.clamp(l, len * min, len) : len; if (want === l) continue;
        a.multiplyScalar((l - want) / l * .5); p.p.add(a); q.p.sub(a);
      }
      for (const n of DOLL) P[n].v.subVectors(P[n].p, P[n].o).divideScalar(h).clampLength(0, 13);
    }
    this.poseDoll(P, hk, B);
    // prancha solta: roda no ar, cai, boia deitada e a cordinha não deixa ir longe
    const bp = g.bp, bv = g.bv; g.bq = this.water(bp, g.bf, g.bq); const dep = -a.subVectors(bp, g.bf.pos).dot(g.bf.normal), bw = THREE.MathUtils.clamp(dep / .12 + .4, 0, 1), u = _u.set(0, 1, 0).applyQuaternion(g.bQ);
    bv.y -= 9.8 * dt; if (bw > 0) { bv.y += bw * 15 * dt; flow.copy(pull); bv.lerp(flow, 1 - Math.exp(-dt * 3 * bw)); a.crossVectors(u, g.bf.normal).multiplyScalar(u.dot(g.bf.normal) < 0 ? -1 : 1); g.bw.addScaledVector(a, dt * 40 * bw).multiplyScalar(Math.exp(-dt * 3.5 * bw)); }
    const ank = P[this.front > 0 ? 'ankL' : 'ankR'].p; a.subVectors(bp, ank); const far = a.length(), max = 2.3; if (far > max) { bp.addScaledVector(a, (max / far - 1) * Math.min(1, dt * 9)); bv.addScaledVector(a, -(far - max) / far * 14 * dt); }
    bp.addScaledVector(bv, dt); const sp = g.bw.length(); if (sp > .01) g.bQ.premultiply(_q.setFromAxisAngle(_x.copy(g.bw).divideScalar(sp), sp * dt)).normalize();
    this.board.position.copy(bp); this.board.quaternion.copy(g.bQ); const D = {}; for (const n of DOLL) D[n] = P[n].p; this.caps(D);
  }
  frameOf(P) { // eixos do tronco: direita, para cima e para a frente do peito
    const tor = V().addVectors(P.shR.p, P.shL.p).sub(P.hipR.p).sub(P.hipL.p).normalize(), sx = V().subVectors(P.shR.p, P.shL.p); sx.addScaledVector(tor, -sx.dot(tor)).normalize();
    return { tor, sx, cd: V().crossVectors(tor, sx) };
  }
  poseDoll(P, hk, B) {
    const { tor, sx, cd } = this.frameOf(P), hm = V().addVectors(P.hipR.p, P.hipL.p).multiplyScalar(.5), hx = V().subVectors(P.hipR.p, P.hipL.p); hx.addScaledVector(tor, -hx.dot(tor)).normalize();
    const hd = V().crossVectors(tor, hx), pt = (a, d, k) => a.clone().addScaledVector(d, k * B), pel = pt(hm, tor, .04), sp = pt(pel, tor, .065), ch = pt(sp, tor, .155), nk = pt(ch, tor, .31), e = V(), pole = V();
    this.bone('hips', pel, tor, hd); this.bone('spine', sp, tor, V().addVectors(hd, cd)); this.bone('chest', ch, tor, cd); const hu = V().subVectors(P.head.p, nk).normalize(); this.bone('head', nk, hu.lerp(tor, .35), cd);
    this.mid.copy(ch); this.chestQ.setFromRotationMatrix(_m.makeBasis(sx, tor, V().copy(cd).negate()));
    for (const [n, m] of [['R', 1], ['L', -1]]) {
      const hip = P['hip' + n].p, foot = P['ank' + n].p.clone(), sh = P['sh' + n].p, hand = P['wri' + n].p.clone();
      pole.copy(hd).addScaledVector(hx, m * .25); this.joint(hip, foot, LEN.thigh * hk, LEN.shin * hk, pole, e); this.kn[n].copy(e); const shin = V().subVectors(foot, e), thigh = V().subVectors(e, hip);
      this.bone('thigh' + n, hip, thigh, pole); this.bone('shin' + n, e, shin, pole); shin.normalize(); this.bone('foot' + n, foot, V().copy(hd).addScaledVector(shin, .8 - hd.dot(shin)), V().copy(shin).negate().addScaledVector(hd, .4));
      pole.copy(cd).multiplyScalar(-.6).addScaledVector(sx, m * .5).addScaledVector(tor, -.5); this.joint(sh, hand, LEN.up * hk, LEN.fore * hk, pole, e);
      const q = this.chestQ.clone(); this.swingBone('up' + n, sh, V().subVectors(e, sh), q); const fo = V().subVectors(hand, e); this.swingBone('fore' + n, e, fo, q); this.swingBone('hand' + n, hand, fo, q);
    }
  }
}
