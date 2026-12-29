// Gotas, névoa e o rastro da prancha.
import * as THREE from 'three';
import { shared } from './scene.js';
import { point, frame, newFrame, FLOW, H } from './wave.js';

const R = (a, b) => a + Math.random() * (b - a);

export class Spray {
  constructor(scene, n = 1500) {
    this.n = n; this.i = 0; this.acc = {};
    this.p = new Float32Array(n * 3); this.d = new Float32Array(n * 3); // d: tamanho, alfa, semente
    this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n).fill(1);
    this.size = new Float32Array(n); this.grow = new Float32Array(n); this.a = new Float32Array(n); this.grav = new Float32Array(n);
    const g = this.g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aD', new THREE.BufferAttribute(this.d, 3).setUsage(THREE.DynamicDrawUsage));
    this.uScale = { value: 500 };
    this.m = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { ...shared, uScale: this.uScale }, transparent: true, depthWrite: false,
      vertexShader: `attribute vec3 aD; varying vec3 vD; varying float vZ; uniform float uScale;
        void main(){ vD=aD; vec4 e=viewMatrix*vec4(position,1.); vZ=-e.z; gl_Position=projectionMatrix*e; gl_PointSize=aD.y<=0.?0.:min(aD.x*uScale/max(vZ,.3),320.); }`,
      fragmentShader: `varying vec3 vD; varying float vZ; uniform sampler2D tN;
        void main(){ vec2 c=gl_PointCoord-.5; float r=length(c)*2.; if(r>1.) discard;
          float n=texture2D(tN,gl_PointCoord*.22+vD.z).r; float a=smoothstep(1.,.15,r+(n-.5)*1.1)*vD.y*smoothstep(.8,4.5,vZ);
          gl_FragColor=vec4(mix(vec3(.62,.76,.84),vec3(1.,.95,.88),clamp(n*1.1-c.y*.7,0.,1.)),a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }));
    this.m.frustumCulled = false; this.m.renderOrder = 3; scene.add(this.m);
  }
  emit(x, y, z, vx, vy, vz, size, life, alpha, grow = 1, grav = 9) {
    const i = this.i = (this.i + 1) % this.n;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3);
    this.life[i] = this.max[i] = life; this.size[i] = size; this.a[i] = alpha; this.grow[i] = grow; this.grav[i] = grav; this.d[i * 3 + 2] = Math.random();
  }
  rate(key, perSec, dt) { const v = (this.acc[key] || 0) + perSec * dt, n = Math.max(0, Math.floor(v)); this.acc[key] = v - n; return n; }
  ambient(dt, q) {
    const p = _p, g = Math.pow(Math.max(1, H / 5), .8); // onda gigante espirra em escala gigante
    for (let k = this.rate('lip', 110 * q, dt); k-- > 0;) { const u = R(-10, 8); point(u, R(7.4, 8), p); this.emit(p.x, p.y, p.z, R(-4, -1), R(-1, 2), R(0, 2.5), R(.08, .3) * g, R(.4, .9) * g, .6, 1.5); }
    for (let k = this.rate('hit', 210 * q, dt); k-- > 0;) { const u = R(-20, -1); point(u, 8, p); this.emit(u, R(0, .6), p.z + H * R(-.1, .3), R(-6, -1), R(2, 8) * g, R(-1, 4) * g, R(.5, 1.8) * g, R(.6, 1.3) * g, .55, 1.8, 9); }
    for (let k = this.rate('mist', 90 * q, dt); k-- > 0;) { const u = R(-6, 22); point(u, R(4.9, 5.8), p); this.emit(p.x, p.y, p.z, R(-4, -1), R(.6, 2.6), R(-7, -3), R(.15, .6), R(.5, 1.2), .3, 2.5, 3); }
    for (let k = this.rate('mound', 80 * q, dt); k-- > 0;) { const u = -14 - Math.pow(Math.random(), 1.6) * 50; point(u, R(5, 7.6), p); this.emit(p.x, p.y, p.z, R(-6, -2), R(1, 5), R(-2, 3) * g, R(.7, 2) * g, R(.5, 1.1) * g, .38, 1.5, 9); }
  }
  burst(p, n, power, dir) { for (; n-- > 0;) this.emit(p.x + R(-.4, .4), p.y + R(0, .3), p.z + R(-.4, .4), dir.x + R(-1, 1) * power, dir.y + R(0, 1.2) * power, dir.z + R(-1, 1) * power, R(.12, .7), R(.5, 1.3), .7, 1.6); }
  // Leque da borda: nasce na rabeta e abre para fora da curva. force: 0 (reto) a ~3 (curva cravada em velocidade)
  carve(pos, fwd, right, up, turn, force, dt, q, key = 'rail') {
    if (force < .15) return; const side = Math.sign(turn) || 1, f2 = force * force;
    for (let n = this.rate(key, (150 * force + 330 * f2) * (.35 + .65 * q), dt); n-- > 0;) {
      const m = Math.random(), t = Math.random(), drop = Math.random() < .45, k = -side * (1.5 + 5.2 * m) * Math.min(1.9, .35 + force * .6), b = -.95 + t * 1.1; // sai de toda a borda de trás, não de um ponto só
      this.emit(pos.x + fwd.x * b - right.x * side * .22, pos.y + fwd.y * b + .08, pos.z + fwd.z * b - right.z * side * .22,
        -fwd.x * 1.8 - 3 + right.x * k, 1.4 + (1.6 + 5.4 * m) * Math.min(2, .35 + force * .75) - fwd.y * 1.6 + up.y, up.z * 2 * Math.min(1.5, force) + right.z * k + R(-.6, .6),
        drop ? .05 + .08 * m : .1 + m * m * (.24 + .34 * force), .4 + m * (.4 + .3 * force), drop ? 1 : .8, drop ? .3 : 1.9, 9);
    }
  }
  // Prancha furando o lip: vê onde ela atravessa a lâmina de água e abre um leque para os dois lados, conforme a velocidade da batida
  pierce(dt, o, F, side, L, q) {
    const c = this.cut ??= { p: Array.from({ length: 5 }, () => new THREE.Vector3()), dry: 9, on: false }; let first = 0; c.dry += dt;
    for (let i = 0; i < 5; i++) {
      const x = (i / 4 - .5) * L, a = _q.copy(o).addScaledVector(F, x), b = c.p[i], my = a.y - b.y, mz = a.z - b.z, jump = Math.abs(a.x - b.x) + Math.abs(my) + Math.abs(mz) > 1.2; b.copy(a);
      if (jump || a.y < H * .4) continue;
      point(a.x, 4.5, _p); let py = _p.y, pz = _p.z, best = .24, v = 0;
      for (let s = 4.8; s < 8.7; s += .3) { // pedaço do lip mais perto deste ponto da prancha
        point(a.x, s, _p); const ey = _p.y - py, ez = _p.z - pz, l2 = ey * ey + ez * ez || 1e-6, t = Math.min(1, Math.max(0, ((a.y - py) * ey + (a.z - pz) * ez) / l2)), d = Math.hypot(a.y - py - ey * t, a.z - pz - ez * t);
        if (d < best) { best = d; v = Math.abs(my * ez - mz * ey) / Math.sqrt(l2) / dt; } py = _p.y; pz = _p.z;
      }
      if (v < 1.1) continue; const f = Math.min(1.6, v / 4.5), hit = c.dry > .3; if (hit) first = Math.max(first, f);
      for (let n = hit ? Math.round((55 + 130 * f) * (.4 + .6 * q)) : this.rate('cut', 620 * f * (.35 + .65 * q), dt); n-- > 0;) {
        const m = Math.random(), w = Math.random() < .5 ? 1 : -1, big = Math.random() < .3, k = w * (.8 + 3.2 * m) * f;
        this.emit(a.x + side.x * w * .2 + R(-.15, .15), a.y + R(-.05, .15), a.z + side.z * w * .2 + R(-.15, .15), side.x * k - 2.2 + R(-.8, .8), (1.4 + 5.6 * Math.sqrt(Math.random())) * (.5 + .55 * f), side.z * k + 1.2 + R(-.8, .8), big ? R(.25, .55) : R(.06, .22), R(.45, .8 + .3 * f), big ? .4 : .9, big ? 1.4 : .7, 9);
      }
      c.on = true;
    }
    if (c.on) { c.on = false; c.dry = 0; } return first;
  }
  // Explosão no lip: manobra sem pressão só respinga; com pressão, joga muita água, mais alto e mais aberto
  blast(p, force, dir, q) {
    const x = Math.min(1, Math.max(0, (force - .3) / .6)), power = x * x * (3 - 2 * x) * Math.max(1, force), n = Math.round((16 + 520 * power) * (.4 + .6 * q)), up = 2.6 + 8.8 * power;
    for (let i = 0; i < n; i++) { const a = Math.random(), m = Math.sqrt(Math.random()), big = Math.random() < .25; this.emit(p.x + R(-.6, .6), p.y + R(-.1, .3), p.z + R(-.4, .4), dir.x + R(-1, 1) * (1.6 + 3 * power), up * (.25 + .85 * m), dir.z + R(-1, 1) * (1.2 + 2.4 * power), big ? R(.5, .8 + power) : R(.1, .4), R(.5, .8 + .8 * power), big ? .5 : .85, big ? 2 : 1.2, 9); }
  }
  update(dt) {
    const { p, v, d } = this;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { d[i * 3 + 1] = 0; continue; }
      this.life[i] -= dt; const j = i * 3, k = 1 - Math.max(0, this.life[i]) / this.max[i], drag = 1 - 1.1 * dt;
      v[j] = (v[j] + 4) * drag - 4; v[j + 1] = v[j + 1] * drag - this.grav[i] * dt; v[j + 2] = (v[j + 2] + 5) * drag - 5;
      p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
      d[j] = this.size[i] * (1 + this.grow[i] * k); d[j + 1] = this.a[i] * Math.min(1, k * 10) * (1 - k);
    }
    this.g.attributes.position.needsUpdate = this.g.attributes.aD.needsUpdate = true;
  }
}
const _p = new THREE.Vector3(), _q = new THREE.Vector3();

export class Trail {
  constructor(scene, n = 90) {
    this.n = n; this.pts = []; this.t = 0;
    const g = this.g = new THREE.BufferGeometry(), idx = [];
    this.pos = new Float32Array(n * 6); this.dat = new Float32Array(n * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aD', new THREE.BufferAttribute(this.dat, 3));
    for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: shared, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: `attribute vec3 aD; varying vec3 vD; void main(){ vD=aD; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 vD; uniform sampler2D tN;
        void main(){ float e=abs(vD.x); vec2 w=vec2(vD.x*.12,vD.y*.16);
          float n=texture2D(tN,w).g*.6+texture2D(tN,w*2.3).r*.6;
          float edge=smoothstep(.35,.85,e)*smoothstep(1.,.9,e), body=(1.-smoothstep(.75,1.,e))*pow(vD.z,4.)*.9;
          float a=smoothstep(.35,.95,n*.72+edge*.4+body*.5)*vD.z*(1.-smoothstep(.9,1.,e));
          gl_FragColor=vec4(.93,.97,.98,a*.9);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }));
    m.frustumCulled = false; m.renderOrder = 1; scene.add(m); this.f = newFrame(); this.dist = 0;
  }
  update(dt, vb, head) { // head: {u,q,w} ou null quando está no ar
    const { pts, n, f } = this; this.t += dt; this.dist += dt * 9;
    for (const p of pts) {
      p.age += dt; p.u -= vb * dt; frame(p.u, p.q, f);
      const steep = Math.sqrt(Math.max(0, 1 - f.normal.y * f.normal.y));
      p.q = Math.max(8.4, p.q - (1.2 + FLOW * .45 * steep) * dt / f.len); p.w += dt * .22;
    }
    if (this.t > .03) { this.t = 0; pts.unshift({ u: head ? head.u : 0, q: head ? head.q : 13, w: head ? head.w : 0, age: head ? 0 : 99, d: this.dist }); if (pts.length > n) pts.pop(); }
    let px, py, pz;
    for (let i = 0; i < n; i++) {
      const p = pts[Math.min(i, pts.length - 1)]; if (!p) return;
      frame(p.u, p.q, f); const nx = pts[Math.min(i + 1, pts.length - 1)], pv = pts[Math.min(Math.max(0, i - 1), pts.length - 1)];
      point(pv.u, pv.q, _a); point(nx.u, nx.q, _b); _a.sub(_b); if (_a.lengthSq() < 1e-6) _a.copy(f.along);
      _a.cross(f.normal).normalize().multiplyScalar(p.w);
      const o = f.pos.addScaledVector(f.normal, .05), al = pv.age > 50 || nx.age > 50 ? 0 : Math.max(0, 1 - p.age / 2.4) * Math.min(1, p.w * 4) * Math.min(1, p.age * 5);
      this.pos.set([o.x - _a.x, o.y - _a.y, o.z - _a.z, o.x + _a.x, o.y + _a.y, o.z + _a.z], i * 6);
      this.dat.set([-1, p.d, al, 1, p.d, al], i * 6);
    }
    this.g.attributes.position.needsUpdate = this.g.attributes.aD.needsUpdate = true;
  }
  clear() { this.pts.length = 0; this.dat.fill(0); this.g.attributes.aD.needsUpdate = true; }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3();

// Foamball: no fundo do tubo a espuma chega por trás. Fecha pela borda da tela conforme ele se aproxima do limite (u = -12,5), para dar tempo de sair
export class FoamBall {
  constructor(scene) {
    this.k = 0; this.u = { uK: { value: 0 } };
    const m = this.m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { ...shared, ...this.u }, transparent: true, depthWrite: false, depthTest: false,
      vertexShader: `varying vec2 vP; void main(){ vP=position.xy; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: `varying vec2 vP; uniform sampler2D tN; uniform float uK,uTime; uniform vec3 uThin;
        void main(){ float r=length(vP), in0=1.62-.86*uK; if(r<in0-.3) discard;
          float a=atan(vP.y,vP.x)*.15915, z=log(r+.05)*.75; // em volta da tela, correndo para o fundo do canudo
          float da=max(fwidth(z),.002);
          vec2 w=vec2(a*3.,z+uTime*.62), w2=vec2(a*6.+uTime*.05,z*1.7+uTime*1.05); vec2 gx=vec2(da,0.), gy=vec2(0.,da);
          float cloud=textureGrad(tN,w,gx,gy).r, lace=textureGrad(tN,w2,gx,gy).g, fine=textureGrad(tN,w2*2.,gx*2.,gy*2.).r;
          float f=(r-in0)*1.9+(cloud-.5)*1.5+(lace-.4)*.5+(fine-.5)*.35, al=smoothstep(.02,.34,f);
          vec3 c=mix(uThin*.55+vec3(.18,.3,.34),vec3(.95,.98,.97),clamp(.15+f*.85+(fine-.5)*.7,0.,1.));
          gl_FragColor=vec4(c,al*.94*smoothstep(0.,.12,uK));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }));
    m.frustumCulled = false; m.renderOrder = 9; m.visible = false; scene.add(m);
  }
  update(dt, r, cam, spray, q) {
    const caught = r && r.state === 'fall' && r.why === 'foam' && r.t < .35, d = !r ? 0 : caught ? Math.max(this.k, .9) : r.state === 'surf' && r.inTube ? Math.min(1, Math.max(0, (-5 - r.u) / 7)) : 0;
    this.k += (d - this.k) * (1 - Math.exp(-dt * (d > this.k ? 8 : 5))); if (this.k < .004) this.k = 0;
    this.u.uK.value = this.k; this.m.visible = this.k > 0;
    if (this.k > .1 && r.state === 'surf') for (let n = spray.rate('ball', 130 * this.k * q, dt); n-- > 0;) { // borrifo que passa por ele, vindo de trás
      const a = Math.random() * 6.283, s = .7 + Math.random() * .9; spray.emit(r.pos.x - 1.6 - Math.random(), Math.max(.2, r.pos.y + .7 + Math.sin(a) * s), r.pos.z + .5 + Math.cos(a) * s, 7 + Math.random() * 6, R(-.4, 1.4), R(-.6, .6), R(.05, .26), R(.3, .65), .75, 1.4, 5);
    }
  }
}
