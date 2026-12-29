// A forma da onda. Tudo sai de uma fórmula fixa, no referencial da própria onda:
//   u = metros à frente do ponto de quebra (negativo = já quebrou)
//   q = posição ao longo do corte da onda (0 = mar atrás, 5 = crista, 8 = ponta do lip,
//       11 a 13 = parede surfável, 14 = base, 17 = mar à frente)
// O desenho e a física usam a mesma função, então o que se vê é o que se surfa.
import * as THREE from 'three';

export let H = 4.2;            // altura da onda em metros (muda com o pico)
export const FLOW = 6;         // velocidade com que a água sobe pela parede
export const QMAX = 17;

const back = (k = 1) => [[-60, 0], [-14, 0], [-6, .14 * k], [-2.6, .55 * k], [-.8, .92 * k]];
const front = [[10, 0], [70, 0]];
const shape = (u, h, k, mid) => ({ u, h, p: [...back(k), ...mid, ...front] });

const SHOULDER = [[0, 1], [.12, .985], [.2, .965], [.28, .935], [.35, .9], [.45, .84], [.72, .66], [1.15, .37], [1.75, .13], [2.6, .01], [4, 0]];
const STEEP = [[0, 1], [.1, 1], [.2, .985], [.29, .95], [.28, .9], [.27, .82], [.32, .6], [.5, .31], [.88, .09], [1.6, -.03], [3.2, -.01]];
const PITCH = [[0, 1.02], [.3, 1.05], [.62, .97], [.88, .76], [.64, .87], [.3, .86], [.08, .57], [.23, .24], [.62, .03], [1.35, -.05], [3, -.01]];
const BARREL = [[0, 1], [.42, 1.04], [.95, .82], [1.3, -.03], [1.05, .58], [.5, .89], [.03, .57], [.13, .2], [.46, 0], [1.02, -.06], [2.8, 0]];
const CLOSING = [[0, .84], [.5, .88], [1.05, .66], [1.5, -.03], [1.15, .38], [.72, .5], [.36, .32], [.42, .12], [.68, 0], [1.05, -.05], [2.8, 0]];
const FOAM = [[.1, .6], [.65, .62], [1.2, .46], [1.7, .1], [1.85, .02], [2, 0], [2.2, 0], [2.45, 0], [2.75, 0], [3.1, 0], [4, 0]];

// onda gorda, que só esfarela em vez de rodar
const CRUMBLE = [[0, .97], [.3, .98], [.58, .86], [.8, .64], [.9, .5], [1, .4], [1.14, .27], [1.36, .14], [1.68, .04], [2.1, -.02], [3.2, 0]];
const CRUMBLE_IN = [[0, 1], [.16, 1], [.32, .95], [.46, .86], [.53, .8], [.62, .71], [.8, .52], [1.08, .28], [1.5, .1], [2.1, -.01], [3.4, 0]];
const lerp = (A, B, t) => A.map((p, i) => [p[0] + (B[i][0] - p[0]) * t, p[1] + (B[i][1] - p[1]) * t]);
const throwLip = (A, k) => A.map((p, i) => i > 0 && i < 6 ? [p[0] * k, p[1]] : p); // lip jogado mais longe

const NP = 18, NK = 11;
let T0, T1; // as duas caras do pico: parede aberta e seção cavada. Cada tabela: [chave][ponto*2] em metros + inclinações monotônicas entre as chaves
export function setWave({ h = 4.2, open, tube, ...base } = {}) { H = h; T0 = table({ ...base, ...open }); T1 = table({ ...base, ...tube }); }
function table({ hollow = 1, wide = 1, len = 1, up = 1 }) {
  const s = 1 - hollow, L = len, KEYS = [
    shape(-420, .12, 1, FOAM), shape(-90, .55, 1, FOAM), shape(-27, .95, .75, FOAM),
    shape(-18, 1, .88, lerp(CLOSING, FOAM, s)), shape(-11, 1, 1, lerp(throwLip(BARREL, wide), CRUMBLE, s)), shape(-3, 1, 1, lerp(throwLip(BARREL, wide), CRUMBLE, s)),
    shape(4, 1, 1, lerp(throwLip(PITCH, wide), CRUMBLE_IN, s)), shape(12 * L, 1, 1, lerp(STEEP, SHOULDER, s * .6)), shape(30 * L, .86, 1, SHOULDER),
    shape(75 * L, .45, 1, SHOULDER), shape(420, .12, 1, SHOULDER),
  ];
  const V = KEYS.map(k => k.p.flatMap(([z, y]) => [z * H, y * k.h * H * up]));
  const M = V.map(() => new Array(NP * 2).fill(0));
  for (let c = 0; c < NP * 2; c++) for (let i = 1; i < NK - 1; i++) {
    const h0 = KEYS[i].u - KEYS[i - 1].u, h1 = KEYS[i + 1].u - KEYS[i].u;
    const d0 = (V[i][c] - V[i - 1][c]) / h0, d1 = (V[i + 1][c] - V[i][c]) / h1;
    if (d0 * d1 > 0) M[i][c] = 3 * (h0 + h1) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1);
  }
  return { KEYS, V, M, hollow };
}

// ---------- seções: o fundo muda ao longo do pico, e a onda vai passando por cima dele ----------
// Cada trecho tem um tipo: P = parede aberta · N = normal · T = tubo · F = fecha rápido. m = quanto a onda fica cavada; v = velocidade da quebra
export const KIND = { P: { m: 0, v: .95 }, N: { m: .5, v: 1 }, T: { m: 1, v: 1.02 }, F: { m: 1, v: 1.13 } }, EDGES = 8, SOFT = 7;
const LONG = { P: 1.9, N: 1.9, T: 1.4, F: 1 }; // quanto cada trecho dura a mais que no plano do pico: dá tempo de curtir a parede antes de mudar. O que fecha não estica, senão não dá para passar
export const sec = { m0: .5, e: new Float32Array(EDGES).fill(1e4), d: new Float32Array(EDGES), now: 'N', next: 'N', gap: 99, v: 1 };
let road = [], plan = 'N40';
export function setPlan(p) { plan = p; road = []; }
// s = metros de fundo que a onda já andou. O caminho sai só do plano do pico, então é igual para todo mundo na sala
export function setSections(s) {
  const P = plan.split(' ').map(x => [x[0], +x.slice(1)]); let end = road.length ? road.at(-1).to : 0;
  while (end < s + 200) { const i = road.length, [k, n] = P[i % P.length], r = Math.sin(i * 12.9898 + 4.1) * 43758.5453, to = end + n * LONG[k] * (.8 + .4 * (r - Math.floor(r))); road.push({ k, to }); end = to; }
  let i = 0; while (road[i].to - s < -40) i++; // o que ficou lá na espuma já não aparece
  sec.m0 = KIND[road[i].k].m; let v = KIND[road[i].k].v; sec.now = road[i].k; sec.next = ''; sec.gap = 99;
  for (let j = 0; j < EDGES; j++) {
    const a = road[i + j], b = road[i + j + 1], x = b ? a.to - s : 1e4; sec.e[j] = b ? x : 1e4; sec.d[j] = b ? KIND[b.k].m - KIND[a.k].m : 0; if (!b) continue;
    v += (KIND[b.k].v - KIND[a.k].v) * ss(x - 9, x + 9, 5); if (x < 5) sec.now = b.k; else if (!sec.next) { sec.next = b.k; sec.gap = x - 5; }
  }
  sec.v = v;
}
let fix = -1; // 0 ou 1: desenha só uma das caras (para montar a malha)
export function mixAt(u) { if (fix >= 0) return fix; let m = sec.m0; for (let i = 0; i < EDGES && sec.e[i] < u + SOFT; i++) m += sec.d[i] * ss(sec.e[i] - SOFT, sec.e[i] + SOFT, u); return m; }

const P = new Float64Array(8);
function ctrl({ KEYS, V, M }, u, idx, o) {
  let i = 0; while (i < NK - 2 && u > KEYS[i + 1].u) i++;
  const h = KEYS[i + 1].u - KEYS[i].u, t = Math.min(1, Math.max(0, (u - KEYS[i].u) / h)), t2 = t * t, t3 = t2 * t;
  const a = 2 * t3 - 3 * t2 + 1, b = (t3 - 2 * t2 + t) * h, c = 3 * t2 - 2 * t3, d = (t3 - t2) * h;
  for (let k = 0; k < 2; k++) {
    const j = idx * 2 + k;
    P[o + k] = a * V[i][j] + b * M[i][j] + c * V[i + 1][j] + d * M[i + 1][j];
  }
}

export const hollowAt = u => T0.hollow + (T1.hollow - T0.hollow) * mixAt(u); // 1 = roda tubo, 0 = onda gorda
const _p1 = new THREE.Vector3();
export function point(u, q, out) {
  const m = mixAt(u); if (m < .001) return curve(T0, u, q, out); if (m > .999) return curve(T1, u, q, out);
  curve(T1, u, q, _p1); return curve(T0, u, q, out).lerp(_p1, m);
}
function curve(T, u, q, out) {
  q = Math.min(QMAX - 1e-6, Math.max(0, q));
  const i = Math.floor(q), t = q - i;
  ctrl(T, u, Math.max(0, i - 1), 0); ctrl(T, u, i, 2); ctrl(T, u, i + 1, 4); ctrl(T, u, Math.min(NP - 1, i + 2), 6);
  const L = (a, b) => Math.max(1e-3, Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1]));
  const d0 = L(0, 2), d1 = L(2, 4), d2 = L(4, 6);
  const t2 = t * t, t3 = t2 * t, r = [0, 0];
  for (let k = 0; k < 2; k++) {
    const s0 = (P[2 + k] - P[k]) / d0, s1 = (P[4 + k] - P[2 + k]) / d1, s2 = (P[6 + k] - P[4 + k]) / d2;
    const m1 = i === 0 ? s1 : (d1 * s0 + d0 * s1) / (d0 + d1), m2 = i === NP - 2 ? s1 : (d2 * s1 + d1 * s2) / (d1 + d2);
    r[k] = (2 * t3 - 3 * t2 + 1) * P[2 + k] + (t3 - 2 * t2 + t) * d1 * m1 + (3 * t2 - 2 * t3) * P[4 + k] + (t3 - t2) * d1 * m2;
  }
  return out.set(u, r[1], r[0]);
}

const a = new THREE.Vector3(), b = new THREE.Vector3();
// posição, normal, direção "descendo a parede" e metros por unidade de q
export function frame(u, q, f) {
  point(u, q, f.pos);
  const e = .02, q0 = Math.max(0, q - e), q1 = Math.min(QMAX, q + e);
  point(u, q0, a); point(u, q1, b); f.down.subVectors(b, a);
  f.len = Math.max(.05, f.down.length() / (q1 - q0)); f.down.normalize();
  point(u - .1, q, a); point(u + .1, q, b); f.along.subVectors(b, a).normalize();
  f.normal.crossVectors(f.down, f.along).normalize();
  f.down.crossVectors(f.along, f.normal).normalize();
  return f;
}
export const newFrame = () => ({ pos: new THREE.Vector3(), normal: new THREE.Vector3(), down: new THREE.Vector3(), along: new THREE.Vector3(), len: 1 });

const ft = newFrame();
// ponto mais alto da parede que ainda dá para surfar
export function topQ(u) {
  for (let q = 12; q > 8.4; q -= .1) if (frame(u, q, ft).normal.y < -.12) { let lo = q, hi = q + .1; for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (frame(u, m, ft).normal.y < -.12) lo = m; else hi = m; } return hi; } // refina para a borda não andar em degraus
  return 8.4;
}

const ss = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
export { ss };

function foamAt(u, q, z) {
  const broken = ss(-9, -22, u), fade = 1 - .6 * ss(-60, -300, u);
  let f = broken * ss(3.6, 5, q) * (1 - ss(1.9 * H, 4.2 * H, z)) * fade;
  f = Math.max(f, ss(0, -7, u) * ss(12.9, 14, q) * (1 - ss(1.7 * H, 2.7 * H, z)) * .95 * fade);     // onde o lip bate
  f = Math.max(f, .72 * ss(15, 3, u) * Math.exp(-Math.pow((q - 8) / .7, 2)));                         // borda do lip
  f = Math.max(f, .4 * ss(-12, -40, u) * ss(.8, 3, q) * (1 - ss(5, 6, q)) * fade);                    // renda atrás
  return f;
}

export function buildGeometry() {
  const seg = [3, 4, 5, 6, 7, 8, 8, 9, 8, 8, 9, 9, 8, 8, 9, 5, 4], qs = [];
  seg.forEach((n, i) => { for (let k = 0; k < n; k++) qs.push(i + k / n); }); qs.push(QMAX);
  const us = [];
  for (let u = -420; u < 420;) { us.push(u); const d = u < -24 ? -24 - u : u > 32 ? u - 32 : 0; u += Math.min(30, (u > -16 && u < 16 ? .3 : .5) + d * .12); }
  us.push(420);
  const nu = us.length, nq = qs.length, n = nu * nq;
  const idx = [], g = new THREE.BufferGeometry();
  const f = newFrame(), prev = new THREE.Vector3(), arc = new Float32Array(nq);
  const ref = qs.indexOf(14);
  for (fix = 0; fix < 2; fix++) { // a malha leva as duas caras; a placa de vídeo mistura
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), dat = new Float32Array(n * 4);
  for (let i = 0; i < nu; i++) {
    const u = us[i];
    for (let j = 0; j < nq; j++) {
      frame(u, qs[j], f);
      arc[j] = j ? arc[j - 1] + f.pos.distanceTo(prev) : 0; prev.copy(f.pos);
      const k = i * nq + j, q = qs[j];
      f.pos.toArray(pos, k * 3); f.normal.toArray(nor, k * 3);
      const lip = ss(24, 6, u) * (1 - ss(-12, -22, u));
      dat[k * 4 + 1] = foamAt(u, q, f.pos.z);
      dat[k * 4 + 2] = Math.max(Math.exp(-Math.pow((q - 7.9) / 1.7, 2)) * (.35 + .65 * lip), .45 * ss(12.6, 10, q) * ss(6, 9, q)); // água fina
      dat[k * 4 + 3] = ss(6, -3, u) * ss(8, 9.2, q) * (1 - ss(13.2, 14.4, q));                                                    // dentro do tubo
      
    }
    for (let j = 0; j < nq; j++) dat[(i * nq + j) * 4] = arc[j] - arc[ref];
  }
  for (const [name, arr, k] of [['position', pos, 3], ['normal', nor, 3], ['aData', dat, 4]]) g.setAttribute(name + (fix ? 'B' : ''), new THREE.BufferAttribute(arr, k));
  } fix = -1;
  // da base para trás: a parede desenha antes do que ela esconde, e a placa de vídeo pula o escondido
  for (let i = 0; i < nu - 1; i++) for (let j = nq - 2; j >= 0; j--) { const k = i * nq + j; idx.push(k, k + 1, k + nq, k + 1, k + nq + 1, k + nq); }
  g.setIndex(idx);
  return g;
}
setWave();
