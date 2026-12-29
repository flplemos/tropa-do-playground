// O corpo do surfista: malha humana do MakeHuman (CC0), já encaixada no esqueleto do jogo, e o cabelo feito de mechas.
import * as THREE from 'three';

async function load() {
  const at = f => new URL('../img/' + f + new URL(import.meta.url).search, import.meta.url);
  if (window.DecompressionStream) try { const r = await fetch(at('body.bin.gz')); if (r.ok) { const b = await r.arrayBuffer(), u = new Uint8Array(b); return u[0] === 31 && u[1] === 139 ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b; } } catch { }
  const r = await fetch(at('body.bin')); if (!r.ok) throw new Error('O surfista não carregou. Recarrega a página.'); return r.arrayBuffer();
}
const DATA = {}; {
  const b = await load(), n = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))); let o = 4 + n; const pad = () => o += o % 4 ? 4 - o % 4 : 0;
  for (const [k, h] of Object.entries(head)) {
    const p = new Int16Array(b, o, h.v * 3); o += h.v * 6; pad(); const si = new Uint8Array(b, o, h.v * 4); o += h.v * 4; const sw = new Uint8Array(b, o, h.v * 4); o += h.v * 4; const aux = new Uint8Array(b, o, h.v * 2); o += h.v * 2; pad(); const idx = new Uint16Array(b, o, h.i); o += h.i * 2; pad();
    DATA[k] = { pos: Float32Array.from(p, x => x / 16000), si, sw, aux, idx, eye: h.eye };
  }
}
export const EYE = { m: DATA.male.eye, f: DATA.female.eye };

// linha do cabelo (altura em relação aos olhos): testa, têmpora, orelha e nuca. A mesma conta pinta o couro cabeludo no shader
export const HAIRLINE = /* glsl */`float hairline(vec3 p,float ey){ float z=p.z; return p.y-ey-mix(mix(mix(.066,.034,smoothstep(-.1,-.066,z)),.012,smoothstep(-.066,-.03,z)),-.062,smoothstep(.0,.055,z)); }`;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const hairline = (y, z, ey) => y - ey - mix(mix(mix(.066, .034, sm(-.1, -.066, z)), .012, sm(-.066, -.03, z)), -.062, sm(0, .055, z));

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
function hair(d, nor, style, out) {
  let seed = 11; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, ey = d.eye[1], P = d.pos, tri = []; let area = 0;
  const at = (i, a) => V(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]);
  for (let t = 0; t < d.idx.length; t += 3) { // triângulos do couro cabeludo
    const [a, b, c] = d.idx.subarray(t, t + 3); if (d.aux[a * 2] || P[a * 3 + 1] < ey - .08 || Math.abs(P[a * 3]) > .083) continue;
    const y = (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, z = (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3; if (hairline(y, z, ey) < .002) continue;
    const A = at(a, P), B = at(b, P), C = at(c, P), s = B.clone().sub(A).cross(C.clone().sub(A)).length(); area += s; tri.push([area, a, b, c]);
  }
  const C = V(0, ey + .032, -.012), crown = V(.012, ey + .115, .045); // centro do crânio e redemoinho
  // mapa do crânio: distância do centro até a pele em cada direção, tirado da própria malha
  const NA = 40, NB = 20, sk = new Float32Array(NA * (NB + 1)), cell = (x, y, z, l) => [(Math.atan2(x, z) / (2 * Math.PI) + 1) % 1 * NA, Math.acos(Math.max(-1, Math.min(1, y / l))) / Math.PI * NB];
  for (let t = 0; t < d.idx.length; t += 3) { if (d.aux[d.idx[t] * 2]) continue; for (const w of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [.34, .33, .33]]) {
    let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { const i = d.idx[t + k] * 3; x += P[i] * w[k]; y += P[i + 1] * w[k]; z += P[i + 2] * w[k]; } if (y < ey - .09 || Math.abs(x) > .081) continue;
    x -= C.x; y -= C.y; z -= C.z; const l = Math.hypot(x, y, z), [a, b] = cell(x, y, z, l), i = Math.round(b) * NA + Math.round(a) % NA; sk[i] = Math.max(sk[i], l);
  } }
  for (let it = 0; it < 4; it++) for (let b = 0; b <= NB; b++) for (let a = 0; a < NA; a++) if (!sk[b * NA + a]) sk[b * NA + a] = Math.max(sk[b * NA + (a + 1) % NA], sk[b * NA + (a + NA - 1) % NA], b ? sk[(b - 1) * NA + a] : 0); // direções sem ponto copiam a vizinha
  const skull = (x, y, z, l) => { const [a, b] = cell(x, y, z, l), i = Math.floor(a), j = Math.min(NB - 1, Math.floor(b)), u = a - i, v = b - j, g = (p, q) => sk[q * NA + p % NA]; return mix(mix(g(i, j), g(i + 1, j), u), mix(g(i, j + 1), g(i + 1, j + 1), u), v); };
  const K = { curto: [1700, 5, .04, .0062], longo: [900, 12, .25, .0095], rabo: [520, 6, .1, .012], cacheado: [560, 13, .075, .0095], black: [1300, 8, .05, .0085] }[style], [N, seg, len, wid] = K;
  const strand = (p, n, dir, L, w, step) => {
    const base = out.pos.length / 3, tone = R(), cur = p.clone(), d1 = dir.clone(), pr = p.clone(), side = V(), nn = n.clone(), ph = R() * 7;
    for (let k = 0; k <= seg; k++) {
      const t = k / seg; side.crossVectors(d1, nn).normalize(); const ww = w * (k === seg ? .12 : Math.sin(Math.PI * Math.min(1, .28 + t * .72)) * .85 + .15) * .5;
      for (const s of [-1, 1]) { out.pos.push(cur.x + side.x * ww * s, cur.y + side.y * ww * s, cur.z + side.z * ww * s); const m = nn.clone().addScaledVector(side, s * .55).normalize(); out.nor.push(m.x, m.y, m.z); out.aux.push(3, Math.round(255 * Math.min(1, tone * .55 + t * .45))); const c = Math.round(115 * sm(1.52, 1.4, cur.y)); out.si.push(3, 2, 0, 0); out.sw.push(255 - c, c, 0, 0); }
      if (k < seg) { const q = base + k * 2; out.idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); pr.copy(cur); step(cur, d1, t, L / seg, ph, nn); d1.subVectors(cur, pr).normalize(); }
    }
  };
  const keep = (p, m) => { // não deixa a mecha entrar na cabeça, no pescoço nem nas costas
    const x = p.x - C.x, y = p.y - C.y, z = p.z - C.z, l = Math.hypot(x, y, z) || .01; if (p.y > ey - .085) { const g = (skull(x, y, z, l) + m) / l; if (g > 1) p.set(C.x + x * g, C.y + y * g, C.z + z * g); }
    if (p.y < ey - .06) { const r = Math.hypot(p.x, p.z - .005), g = mix(.064, .098, sm(1.47, 1.39, p.y)) * (1 - .12 * Math.min(1, Math.abs(p.x) / .06)) + m; if (r < g) { const k = g / Math.max(r, .001); p.x *= k; p.z = .005 + (p.z - .005) * k; } }
  };
  for (let i = 0; i < N; i++) {
    const g = (i + R()) / N * area; let lo = 0, hi = tri.length - 1; while (lo < hi) { const m = lo + hi >> 1; tri[m][0] < g ? lo = m + 1 : hi = m; }
    const [, a, b, c] = tri[lo]; let u = R(), v = R(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const p = at(a, P).multiplyScalar(1 - u - v).addScaledVector(at(b, P), u).addScaledVector(at(c, P), v), n = at(a, nor).normalize(), edge = sm(0, .03, hairline(p.y, p.z, ey)); p.addScaledVector(n, -.001);
    const tan = x => x.addScaledVector(n, -x.dot(n)).normalize(), jit = V(R() - .5, R() - .5, R() - .5);
    if (style === 'curto') { // jogado do redemoinho para a frente e para os lados
      const f = tan(p.clone().sub(crown).add(V(.02, -.02, -.03)).normalize().addScaledVector(jit, .7)).addScaledVector(n, .1 + .2 * R() * edge).normalize(), L = len * (.55 + .6 * R()) * (.45 + .55 * edge);
      strand(p, n, f, L, wid * (.7 + .6 * R()), (q, d, t, h, ph, nn) => { nn.subVectors(q, C).normalize(); const u = d.dot(nn); d.addScaledVector(nn, -u - .12 + .22 * edge * (1 - t)); d.y -= .12; d.normalize(); q.addScaledVector(d, h); keep(q, .0025 + .005 * edge); });
    } else if (style === 'longo') { // penteado para trás pela água, caindo na nuca
      const f = tan(V(p.x * 4.5, -.35, 1).addScaledVector(jit, .35)).addScaledVector(n, .05).normalize(), L = len * (.72 + .4 * R()), off = .003 + R() * .008;
      strand(p, n, f, L, wid * (.7 + .6 * R()), (q, d, t, h, ph, nn) => { nn.subVectors(q, C).normalize(); if (q.y > ey - .07) d.addScaledVector(nn, -d.dot(nn) - .06); const low = q.y < ey - .03; d.y -= h * (q.y > ey + .05 && q.z < .03 ? 4 : low ? 34 : 15); d.z += (q.z < .03 ? 9 : low ? 0 : -2) * h; d.x += Math.sin(ph + t * 6) * .045 - (low ? q.x * h * 260 : 0); if (low) { d.x *= .8; d.z *= .8; } d.normalize(); q.addScaledVector(d, h); keep(q, off); nn.set(q.x, (q.y - C.y) * sm(ey - .1, ey, q.y), q.z + .01).normalize(); });
    } else if (style === 'rabo') { // puxado para o elástico
      const tie = V((R() - .5) * .016, ey + .034 + (R() - .5) * .016, .104), s0 = p.clone(), D = s0.distanceTo(tie), off = .002 + R() * .004;
      strand(p, n, tan(tie.clone().sub(p)), D, wid, (q, d, t, h, ph, nn) => { q.copy(s0).lerp(tie, t + 1 / seg); keep(q, t > .8 ? 0 : off); nn.subVectors(q, C).normalize(); });
    } else { // cachos: a mecha sai para fora e desce em espiral
      const big = style === 'black', f = n.clone().multiplyScalar(big ? 1 : .75).addScaledVector(jit, big ? .5 : .7).add(V(0, big ? 0 : -.25, big ? 0 : .2)).normalize(), L = len * (.65 + .6 * R()) * (.35 + .65 * edge), e1 = V(f.y, f.z, f.x).cross(f).normalize(), e2 = f.clone().cross(e1), c0 = p.clone(), rad = (big ? .0055 : .0075) * (.8 + .5 * R()), turns = big ? 11 : 13;
      strand(p, n, f, L, wid * (.7 + .5 * R()), (q, d, t, h, ph, nn) => { const k = t + 1 / seg, a = ph + k * turns; c0.addScaledVector(f, h); c0.y -= big ? 0 : h * k * 1.3; keep(c0, .004); q.copy(c0).addScaledVector(e1, Math.cos(a) * rad).addScaledVector(e2, Math.sin(a) * rad); nn.subVectors(c0, C).normalize(); });
    }
  }
  if (style === 'rabo') for (let i = 0; i < 90; i++) {
    const a = R() * 6.28, r = Math.sqrt(R()) * .013, p = V(Math.cos(a) * r, ey + .034 + Math.sin(a) * r, .1), L = .27 * (.75 + .35 * R()), n = V(Math.cos(a), Math.sin(a) * .4, .5).normalize(), sp = V(Math.cos(a), 0, Math.sin(a));
    const S0 = seg; strand(p, n, V(0, -.1, 1).normalize(), L, .011, (q, d, t, h, ph) => { d.y -= t < .15 ? .5 : 1.3; d.addScaledVector(sp, .05 * (1 - t * 1.6)); d.normalize(); q.addScaledVector(d, h); q.z = Math.max(q.z, .1); });
  }
}

const CACHE = {};
export function bodyGeometry(style, fem) {
  return CACHE[style + fem] ??= (() => {
    const d = DATA[fem ? 'female' : 'male'], tmp = new THREE.BufferGeometry(); tmp.setAttribute('position', new THREE.BufferAttribute(d.pos, 3)); tmp.setIndex(new THREE.BufferAttribute(d.idx, 1)); tmp.computeVertexNormals(); const nor = tmp.attributes.normal.array;
    const o = { pos: [], nor: [], aux: [], si: [], sw: [], idx: [] }; hair(d, nor, style, o); const nv = d.pos.length / 3, g = new THREE.BufferGeometry(), join = (T, a, b) => { const r = new T(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
    g.setAttribute('position', new THREE.BufferAttribute(join(Float32Array, d.pos, o.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(join(Float32Array, nor, o.nor), 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(join(Uint8Array, d.si, o.si), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(join(Uint8Array, d.sw, o.sw), 4, true)); g.setAttribute('aux', new THREE.BufferAttribute(join(Uint8Array, d.aux, o.aux), 2));
    g.setIndex(new THREE.BufferAttribute(join(Uint32Array, d.idx, o.idx.map(i => i + nv)), 1)); return g;
  })();
}
