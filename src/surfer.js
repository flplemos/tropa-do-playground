// O personagem: um corpo contínuo (malha gerada de volumes que se fundem) com ossos,
// movido por poses calculadas, e a prancha.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), S = 1.1;
const _a = V(), _b = V(), _c = V(), _u = V(), _x = V(), _y = V(), _z = V(), _s = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
const aaGLSL = `float aa(float e){ return clamp(e/max(fwidth(e),1e-5)+.5,0.,1.); }`;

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

const REST = Object.fromEntries(BONES.map(([n, a, b, f]) => { const d = V().subVectors(b, a).normalize(); return [n, { d, q: new THREE.Quaternion().setFromRotationMatrix(basis(new THREE.Matrix4(), V(), d, f)) }]; }));
// posição das mãos: [solto, curva para os dedos, curva para o calcanhar, rasgada, tubo, aéreo]
const ARM = {
  front: [[.35, -.16, .25], [.40, -.21, .14], [.42, -.14, .14], [.42, -.15, .15], [.33, -.06, .3], [.36, .2, .16]],
  back: [[.28, -.24, .27], [.39, -.17, .17], [.27, -.25, .28], [.41, -.12, .18], [.31, -.05, .26], [.2, -.2, .3]],
};
function bodyPrims(long) {
  const p = [], add = (bone, a, b, r1, r2 = r1) => p.push({ b: BI[bone], ax: a.x, ay: a.y, az: a.z, dx: b.x - a.x, dy: b.y - a.y, dz: b.z - a.z, l2: Math.max(1e-9, a.distanceToSquared(b)), r1, dr: r2 - r1 });
  add('hips', V(-.052, .955, 0), V(.052, .955, 0), .098); 
  add('spine', V(-.035, 1.08, -.004), V(.035, 1.08, -.004), .092);
  add('chest', V(-.066, 1.27, .002), V(.066, 1.27, .002), .104); add('chest', V(-.05, 1.18, 0), V(.05, 1.18, 0), .093);
  add('chest', V(-.125, 1.402, .012), V(.125, 1.402, .012), .046); add('chest', V(0, 1.4, .014), V(0, 1.47, .006), .058, .046);
  add('head', V(0, 1.47, .006), V(0, 1.54, -.004), .045);
  add('head', V(0, 1.645, .008), V(0, 1.625, -.012), .09, .084); add('head', V(0, 1.572, -.038), V(0, 1.585, -.02), .042, .055); add('head', V(0, 1.618, -.1), V(0, 1.602, -.111), .006, .011);
  // cabelo
  add('head', V(-.016, 1.668, .02), V(.016, 1.668, .02), .09); add('head', V(0, 1.635, .05), V(0, 1.6, .05), .076, .06);
  add('head', V(-.045, 1.725, -.045), V(.05, 1.735, -.03), .032);
  if (long) { add('head', V(-.04, 1.6, .06), V(-.05, 1.47, .078), .055, .028); add('head', V(.04, 1.6, .06), V(.045, 1.45, .08), .055, .026); add('head', V(0, 1.6, .07), V(0, 1.43, .092), .05, .022); }
  for (const [k, s] of [['R', 1], ['L', -1]]) {
    const j = n => J[n + k], mix = (a, b, t, z = 0) => a.clone().lerp(b, t).add(V(0, 0, z));
    add('head', V(.092 * s, 1.625, .012), V(.094 * s, 1.605, .008), .014, .01);
    add('hips', V(.058 * s, .915, .04), V(.062 * s, .9, .035), .076);
    add('chest', V(.06 * s, 1.315, -.042), V(.095 * s, 1.325, -.03), .058, .05);
    add('up' + k, V(.163 * s, 1.395, .008), mix(j('sh'), j('elb'), .3), .056, .047);
    add('up' + k, j('sh'), j('elb'), .047, .036); add('up' + k, mix(j('sh'), j('elb'), .4, -.012), mix(j('sh'), j('elb'), .7, -.01), .037, .034);
    add('fore' + k, j('elb'), mix(j('elb'), j('wri'), .3), .036, .038); add('fore' + k, mix(j('elb'), j('wri'), .3), j('wri'), .038, .023);
    add('hand' + k, j('wri'), j('fin'), .024, .026); add('hand' + k, j('fin'), V(.655 * s, .93, -.012), .022, .013); add('hand' + k, mix(j('wri'), j('fin'), .4), V(.6 * s, 1.005, -.05), .014, .011);
    add('thigh' + k, j('hip'), j('knee'), .083, .05); add('thigh' + k, j('hip'), mix(j('hip'), j('knee'), .66), .092, .082); // bermuda
    add('shin' + k, j('knee'), j('ank'), .046, .03); add('shin' + k, mix(j('knee'), j('ank'), .14, .016), mix(j('knee'), j('ank'), .48, .014), .04, .034);
    add('foot' + k, V(.105 * s, .042, .042), V(.112 * s, .034, -.1), .033, .03); add('foot' + k, V(.098 * s, .03, -.08), V(.1 * s, .024, -.158), .026, .019); add('foot' + k, V(.128 * s, .028, -.07), V(.135 * s, .022, -.135), .024, .017);
  }
  return p;
}
const cone = (p, x, y, z) => { const ex = x - p.ax, ey = y - p.ay, ez = z - p.az; let t = (ex * p.dx + ey * p.dy + ez * p.dz) / p.l2; t = t < 0 ? 0 : t > 1 ? 1 : t; const a = ex - p.dx * t, b = ey - p.dy * t, c = ez - p.dz * t; return Math.sqrt(a * a + b * b + c * c) - p.r1 - p.dr * t; };

function bodyGeometry(long) {
  const prims = bodyPrims(long), K = 75, field = (x, y, z) => { let s = 0; for (const p of prims) { const d = cone(p, x, y, z); if (d < .16) s += Math.exp(-K * d); } return s ? -Math.log(s) / K : .16; };
  const h = .02, x0 = -.72, y0 = -.02, z0 = -.2, nx = 73, ny = 92, nz = 21, g = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i;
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
const WID = [[0, .13], [.03, .152], [.18, .205], [.42, .243], [.58, .243], [.76, .2], [.89, .122], [.97, .042], [1, .003]], THK = [[0, .012], [.12, .024], [.45, .034], [.7, .031], [.92, .017], [1, .004]];
const BL = 1.9 * S, rocker = t => .15 * Math.pow(Math.max(0, t - .45) / .55, 2.5) + .045 * Math.pow(Math.max(0, .4 - t) / .4, 2);
function boardGeometry() {
  const nx = 64, nr = 28, pos = [], idx = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j < nr; j++) {
    const t = i / nx, a = j / nr * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), w = curve(WID, t) * S, th = curve(THK, t) * S;
    pos.push((t - .5) * BL, rocker(t) + Math.sign(s) * Math.pow(Math.abs(s), s > 0 ? .8 : .62) * th, Math.sign(c) * Math.pow(Math.abs(c), .82) * w);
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
  skin: ['#f0c39c', '#d99a6c', '#b5714a', '#8a5233', '#5b3522'], hair: ['#17110e', '#4a2c1a', '#c98f3c', '#e8d5a3', '#b5432a'],
  shorts: ['#ff5a36', '#0e8c97', '#1f2a44', '#f2b632', '#e8568c'], top: ['', '#12333d', '#f4f1ea', '#ff5a36', '#1d7a5c'],
  boardA: ['#f7f3ea', '#ffd84d', '#7fd6d0', '#ff8fa8', '#1c2530'], boardB: ['#ff5a36', '#0e8c97', '#1f2a44', '#e8568c', '#f2b632'],
};
export const DEFAULT = { stance: 'regular', skin: 2, hair: 1, hairStyle: 'curto', shorts: 0, top: 0, boardA: 0, boardB: 0, art: 0 };

const GEOS = {}; // o corpo é calculado uma vez só e vale para todos os surfistas
export class Surfer {
  constructor(scene) {
    const g = this.group = new THREE.Group(); scene.add(g); const C = () => ({ value: new THREE.Color() });
    this.un = { cSkin: C(), cHair: C(), cShorts: C(), cTop: C(), hasTop: { value: 0 }, longH: { value: 0 }, cA: C(), cB: C(), art: { value: 0 } };
    const patch = (m, decl, code) => { m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.un);
      sh.vertexShader = 'varying vec3 vB;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vB=position;');
      sh.fragmentShader = 'varying vec3 vB;\n' + aaGLSL + decl + '\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + code);
    }; return m; };
    const skinM = patch(new THREE.MeshStandardMaterial({ roughness: .58 }), 'uniform vec3 cSkin,cHair,cShorts,cTop; uniform float hasTop,longH;', `
      vec3 p=vB; float ax=abs(p.x); vec3 c=cSkin;
      float face=step(p.z,-.03)*step(1.5,p.y);
      c=mix(c,cSkin*vec3(.80,.55,.5),face*aa(.0035-abs(p.y-1.574+ax*ax*6.))*aa(.026-ax));
      vec2 e=vec2((ax-.035)/1.55,p.y-1.634);
      c=mix(c,vec3(.93),face*aa(.0085-length(e))); c=mix(c,vec3(.05,.03,.02),face*aa(.0068-length(vec2(ax-.035,p.y-1.634))));
      c=mix(c,cHair*.7,face*aa(.0042-abs(p.y-1.655+(ax-.036)*(ax-.036)*9.))*aa(.021-abs(ax-.037)));
      float hair=aa(p.y-1.632+p.z*.8)*step(1.5,p.y); hair=max(hair,longH*step(1.40,p.y)*aa(p.z-.047));
      c=mix(c,cHair*(.8+.35*sin(p.x*170.+p.z*60.)*.5),hair);
      float arm=dot(vec2(ax,p.y)-vec2(.168,1.405),vec2(.725,-.689));
      float top=aa(p.y-1.0)*aa(1.475-p.y)*aa(.17-arm)*hasTop*(1.-hair); c=mix(c,cTop,top);
      c=mix(c,mix(cTop,vec3(1.),.75),top*aa(.006-abs(arm-.155)));
      float sh=step(ax,.25)*aa(1.0-p.y)*aa(p.y-.625); vec3 sc=mix(cShorts,vec3(.97,.95,.9),max(aa(.0045-abs(p.y-.978)),aa(.009-abs(p.z-.005))*step(.11,ax)));
      c=mix(c,sc,sh); diffuseColor.rgb=c;`);
    const boardM = patch(new THREE.MeshStandardMaterial({ roughness: .22, side: THREE.DoubleSide }), 'uniform vec3 cA,cB; uniform float art;', `
      vec2 b=vec2(vB.x/${BL.toFixed(3)},vB.z/${(.243 * S).toFixed(3)}); vec3 c=cA; float m=0.;
      if(art<.5) m=max(aa(.035-abs(b.x-.2)),aa(.010-abs(b.x-.265)));
      else if(art<1.5) m=max(aa(b.x*2.2+b.y*.5-.42),aa(.05-abs(b.x*2.2+b.y*.5-.28)));
      else if(art<2.5){ vec2 r=vec2((b.x-.12)*3.6,b.y*.47); float l=length(r); m=max(aa(.16-l),aa(sin(atan(r.y,r.x)*12.))*aa(l-.21)*step(.12,b.x+.12)); }
      else { vec2 k=floor(vec2(b.x*22.,b.y*3.+50.5)); m=step(.5,mod(k.x+k.y,2.))*aa(b.x-.17); }
      c=mix(c,cB,m); c=mix(c,vec3(.45,.33,.22),aa(.012-abs(b.y))*.55*(1.-m));
      float deck=step(0.,normalize(cross(dFdx(vB),dFdy(vB))).y*(gl_FrontFacing?1.:1.));
      float pad=aa(-.29-b.x)*aa(b.x+.475)*aa(.62-abs(b.y)); c=mix(c,vec3(.055,.065,.075)*(1.+.7*step(.5,fract(b.x*95.))),pad);
      c=mix(c,cB*.9,aa(abs(b.y)-.985)*.0); diffuseColor.rgb=c;`);
    this.board = new THREE.Mesh(boardGeometry(), boardM); g.add(this.board);
    const fm = new THREE.MeshStandardMaterial({ color: 0x15202a, roughness: .3 }), fg = finGeometry();
    for (const [t, z, r] of [[.17, .135, .06], [.17, -.135, -.06], [.07, 0, 0]]) { const f = new THREE.Mesh(fg, fm); f.position.set((t - .5) * BL, rocker(t) - .015, z * S); f.rotation.y = r; this.board.add(f); }
    this.bones = BONES.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; return b; });
    const inv = BONES.map(([, a, b, f]) => basis(new THREE.Matrix4(), a, V().subVectors(b, a), f).invert());
    this.body = new THREE.SkinnedMesh(new THREE.BufferGeometry(), skinM); this.body.frustumCulled = false; this.body.bindMode = 'detached';
    this.skel = new THREE.Skeleton(this.bones, inv); this.body.bind(this.skel, new THREE.Matrix4()); g.add(this.body);
    this.crouch = .4; this.lean = 0; this.tube = 0; this.slide = 0; this.t = 0; this.q = new THREE.Quaternion(); this.qT = new THREE.Quaternion(); this.F = V(1); this.U = V(0, 1); this.R = V(0, 0, 1);
    this.front = 1; this.mid = V(); this.chestQ = new THREE.Quaternion(); this.hand = [V(.3, -.1, .26), V(.24, -.14, .28)]; this.setLook(DEFAULT);
  }
  setLook(l) {
    const u = this.un, set = (k, c) => u[k].value.set(c);
    set('cSkin', LOOKS.skin[l.skin]); set('cHair', LOOKS.hair[l.hair]); set('cShorts', LOOKS.shorts[l.shorts]); set('cA', LOOKS.boardA[l.boardA]); set('cB', LOOKS.boardB[l.boardB]);
    u.hasTop.value = l.top ? 1 : 0; if (l.top) set('cTop', LOOKS.top[l.top]); u.art.value = l.art; u.longH.value = l.hairStyle === 'longo' ? 1 : 0;
    this.body.geometry = GEOS[l.hairStyle] ??= bodyGeometry(l.hairStyle === 'longo');
  }
  swingBone(n, a, dir, q) {
    const d = _y.copy(dir).normalize().applyQuaternion(_q.copy(q).invert()); q.multiply(_q.setFromUnitVectors(REST[n].d, d));
    this.bones[BI[n]].matrixWorld.compose(a, _q.copy(q).multiply(REST[n].q), _s.set(S, S, S));
  }
  bone(n, a, dir, front) { basis(this.bones[BI[n]].matrixWorld, a, dir, front, S); }
  joint(a, b, l1, l2, pole, out) {
    const d = _y.subVectors(b, a); let len = d.length(); d.divideScalar(len || 1); const mx = (l1 + l2) * .992, mn = Math.abs(l1 - l2) + .09;
    if (len > mx) { len = mx; b.copy(a).addScaledVector(d, len); } else if (len < mn) { len = mn; b.copy(a).addScaledVector(d, len); }
    const c = (l1 * l1 + len * len - l2 * l2) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - c * c)), p = _x.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    return out.copy(a).addScaledVector(d, c).addScaledVector(p, h);
  }
  // s: a volta (Ride) · this.front = +1 de frente para a onda, -1 de costas
  update(dt, s) {
    this.t += dt; const k = 1 - Math.exp(-dt * 9), T = this.t, sg = this.front;
    this.crouch += (s.crouch - this.crouch) * k; this.lean += (s.turn - this.lean) * k; this.tube += ((s.inTube ? 1 : 0) - this.tube) * k; this.slide += (s.slide - this.slide) * k;
    const lean = this.lean, cr = this.crouch, tb = this.tube, sl = this.slide;
    const f = _a.copy(s.fwd).normalize(), u = _b.copy(s.up).addScaledVector(f, -s.up.dot(f)).normalize(), r = _c.crossVectors(f, u);
    this.qT.setFromRotationMatrix(_m.makeBasis(f, u, r));
    this.qT.multiply(_q.setFromAxisAngle(_x.set(0, 1, 0), -sl * .95)) // rabeta escorrega na rasgada
      .multiply(_q.setFromAxisAngle(_x.set(1, 0, 0), lean * .58)).multiply(_q.setFromAxisAngle(_x.set(0, 0, 1), .06 + s.pose * -.05));
    if (s.snap) this.q.copy(this.qT); else this.q.slerp(this.qT, 1 - Math.exp(-dt * 16));
    const o = this.board; o.quaternion.copy(this.q); o.position.copy(s.pos);
    const F = this.F.set(1, 0, 0).applyQuaternion(this.q), BU = _u.set(0, 1, 0).applyQuaternion(this.q), side = this.R.set(0, 0, 1).applyQuaternion(this.q);
    o.position.addScaledVector(BU, .05);
    const at = (x, y, z) => V().copy(o.position).addScaledVector(F, x * S).addScaledVector(BU, y * S).addScaledVector(side, z * S);
    const U = this.U.copy(BU).lerp(UP, .3).addScaledVector(side, lean * .30).normalize(), toe = V().copy(side).multiplyScalar(-sg); // toe = lado dos dedos do pé
    if (s.grabKind === 'Superman') U.lerp(BU, s.grab).normalize(); // na vertical, "para cima" é o deck da prancha
    const mixv = (...a) => { const v = V(); for (let i = 0; i < a.length; i += 2) v.addScaledVector(a[i], a[i + 1]); return v; };
    // pés: o de trás em cima das quilhas, o da frente logo depois do meio
    const kind = s.grabKind, pig = sg < 0 ? tb : 0, // tubo de backside: agacha e segura a borda
       met = kind === 'Método' ? s.grab : 0, sup = kind === 'Superman' ? s.grab : 0, fF = at(.27, .115, .02 * sg), fB = at(-.47, .125, .02 * sg), bob = Math.sin(T * 5.1) * .008 + Math.sin(T * 2.7) * .008;
    const pel = V().copy(fF).lerp(fB, .5).addScaledVector(U, (.70 - cr * .33 - s.grab * (kind === 'Método' || kind === 'Double Grab' ? .2 : .1) - pig * .15 + bob) * S).addScaledVector(toe, (-.07 - cr * .09) * S).addScaledVector(F, -cr * .03);
    if (sup) { pel.lerp(at(-.52, .40, 0), sup); fF.lerp(at(-1.33, .47, .085 * sg), sup); fB.lerp(at(-1.29, .52, -.085 * sg), sup); } // Superman: corpo esticado atrás da prancha
    // tronco aberto para a frente da prancha, girando junto com a curva
    const open = (sg > 0 ? .62 : .82) + tb * .12, cd = mixv(toe, Math.cos(open), F, Math.sin(open), side, lean * .34, F, sl * -.12);
    const tor = mixv(U, 1, toe, .05 + cr * .34 + met * -.95 + ({ Indy: .45, 'Double Grab': .3 }[kind] || 0) * s.grab + pig * .6, F, .14 + cr * .14 + met * .4 + (kind === 'Double Grab' ? .5 * s.grab : 0), side, lean * .1).normalize();
    if (sup) tor.lerp(mixv(F, 1, U, .12), sup).normalize();
    if (sup) cd.lerp(mixv(U, -1, F, .1), sup * .97); cd.addScaledVector(tor, -cd.dot(tor)).normalize(); const sx = V().crossVectors(cd, tor); // ombro direito
    const hd0 = mixv(toe, .85, F, .45, side, lean * .4), hU = mixv(U, 1, toe, .1).normalize(); if (sup) { hU.lerp(F, sup * .97).normalize(); hd0.lerp(mixv(U, -1), sup * .97); hd0.addScaledVector(hU, -hd0.dot(hU)).normalize(); }
    this.bone('hips', pel, hU, hd0);
    const sp = mixv(pel, 1, hU, .065 * S), ch = mixv(sp, 1, tor, .155 * S), nk = mixv(ch, 1, tor, .31 * S);
    this.bone('spine', sp, mixv(hU, .4, tor, .6), mixv(hd0, .5, cd, .5)); this.bone('chest', ch, tor, cd);
    const look = mixv(F, 1, side, lean * .55, UP, -.1 - (s.air ? .25 : 0), cd, .25 * (1 - sup)).normalize(), hu = mixv(U, .6, UP, .4, tor, .15); this.bone('head', nk, hu, look);
    this.mid.copy(ch); this.chestQ.setFromRotationMatrix(_m.makeBasis(sx, tor, V().copy(cd).negate())); const tq = THREE.MathUtils.clamp(-lean * sg, -1, 1); // tq > 0: curva para o lado dos dedos
    const e = V(), hx = V().crossVectors(hd0, hU).normalize();
    for (const [n, m] of [['R', 1], ['L', -1]]) {
      const isF = m === sg; // direito na frente = goofy
      const hip = mixv(pel, 1, hx, m * .088 * S, hU, -.04 * S), foot = isF ? fF.clone() : fB.clone();
      // joelhos para o lado dos dedos; o de trás entra na direção da frente
      const pole = isF ? mixv(toe, 1, F, .42, U, .15) : mixv(toe, .8, F, .72, U, .15), fd = mixv(toe, 1, F, isF ? .5 : .12), fu = BU.clone();
      if (sup) { pole.lerp(mixv(BU, -1), sup); fd.lerp(mixv(F, -1, BU, -.4), sup); fu.lerp(mixv(BU, -1, F, .4), sup); } // pernas juntas, joelho para a prancha e ponta do pé esticada
      this.joint(hip, foot, LEN.thigh, LEN.shin, pole, e);
      this.bone('thigh' + n, hip, mixv(e, 1, hip, -1), pole); this.bone('shin' + n, e, mixv(foot, 1, e, -1), pole);
      this.bone('foot' + n, foot, fd, fu);
      // braços: alvo da mão no referencial do peito (para fora, para cima, para a frente), com transição suave
      const sh = mixv(ch, 1, tor, .225 * S, sx, m * .168 * S), P = ARM[isF ? 'front' : 'back'], h = this.hand[isF ? 0 : 1], sway = Math.sin(T * 2.6 + m * 1.4) * .012;
      const wt = [1, Math.max(0, tq), Math.max(0, -tq), Math.min(1, sl * 1.6), tb, s.air]; let hx0 = 0, hy0 = 0, hz0 = 0;
      wt.forEach((w, i) => { const p = P[i]; hx0 += (p[0] - hx0) * w; hy0 += (p[1] - hy0) * w; hz0 += (p[2] - hz0) * w; });
      h.lerp(_x.set(hx0, hy0 + sway, hz0), s.snap ? 1 : 1 - Math.exp(-dt * 6.5));
      const hand = mixv(sh, 1, sx, m * h.x * S, tor, h.y * S, cd, h.z * S);
      // mão na borda: nos grabs do aéreo e, sozinha, no tubo de costas para a onda (mão de trás na borda de fora)
      const both = kind === 'Double Grab' || sup > 0, hold = Math.max(s.grab * (both || isF === (kind === 'Método') ? 1 : 0), !isF ? pig : 0);
      if (hold > .01) hand.lerp(sup ? at(.16, .09, (isF ? .22 : -.22) * sg) : isF ? at(.02, .09, .235 * sg) : at(-.06, .09, -.235 * sg), hold);
      this.joint(sh, hand, LEN.up, LEN.fore, mixv(sx, m * .55, tor, -.75, cd, -.4), e);
      // cada osso só balança a partir do osso anterior, sem rodar em torno de si: é o que evita a torção
      const q = this.chestQ.clone(); this.swingBone('up' + n, sh, mixv(e, 1, sh, -1), q); this.swingBone('fore' + n, e, mixv(hand, 1, e, -1), q); this.swingBone('hand' + n, hand, mixv(hand, 1, e, -1), q);
    }
  }
}
