// Os amigos na onda: recebe umas 20 posições por segundo de cada um e desenha o movimento contínuo entre elas.
import * as THREE from 'three';
import { Surfer } from './surfer.js';

const V = () => new THREE.Vector3(), r3 = x => Math.round(x * 1000) / 1000;
export const STEP = 50; // de quanto em quanto tempo cada um manda a posição (ms)

// a posição já é medida a partir de onde a onda quebra, então vale igual para todo mundo
export const pack = (r, score, away) => [Math.round(performance.now()), ...[r.pos, r.fwd, r.up].flatMap(v => [r3(v.x), r3(v.y), r3(v.z)]), r3(r.crouch), r3(r.turn), r3(r.slide), r3(r.pose), r3(r.nosing ? r.bal : r.grab), r3(r.air),
  (r.inTube ? 1 : 0) | (r.state === 'fall' ? 2 : 0) | ({ 'Slob': 4, 'Double Grab': 16, Superman: 32 }[r.grabKind] || 0) | (away ? 8 : 0) | (r.nosing ? 64 : 0) | (r.stand ? 128 : 0) | (r.hit ? 256 : 0) | (r.ten ? 512 : 0) | (r.duck ? 2048 : 0), Math.round(score)];

export class Friend {
  constructor(scene, labels, p) {
    this.scene = scene; this.id = 'rail' + p.id; this.surfer = new Surfer(scene); this.buf = []; this.off = null; this.late = 0; this.delay = 130; this.alpha = 0; this.wasDown = true;
    this.s = { pos: V(), fwd: V().set(1, 0, 0), up: V().set(0, 1, 0), crouch: .4, turn: 0, slide: 0, pose: 0, grab: 0, air: 0, inTube: false, grabKind: '', snap: true };
    this.mats = new Set(); this.surfer.group.traverse(o => { if (o.material) this.mats.add(o.material); });
    for (const m of this.mats) { m.alphaHash = true; m.needsUpdate = true; } // deixa ele sumir aos poucos quando fica em cima de você
    this.surfer.group.visible = false; this.label = document.createElement('div'); this.label.className = 'tag'; labels.append(this.label); this.set(p);
  }
  set(p) { this.look = p.look; this.surfer.setLook(p.look); this.label.textContent = p.n; }
  push(d) {
    const now = performance.now(), gap = now - d[0]; this.off = this.off == null || gap < this.off ? gap : Math.min(gap, this.off + .5); // acerta o relógio dos dois pelo pacote mais rápido
    this.late = Math.max(gap - this.off, this.late - 1.5); // quanto a rede anda oscilando
    const last = this.buf.at(-1); if (last && d[0] <= last[0]) return; this.buf.push(d); if (this.buf.length > 24) this.buf.shift(); this.at = now;
  }
  update(dt, me, cam, mirror, w, h, spray, q) {
    // rede boa: desenha quase na hora. Rede oscilando: segura um pouco mais, para o movimento não engasgar
    const goalD = Math.min(420, Math.max(90, STEP * 1.5 + this.late * 1.1)), dd = goalD - this.delay; this.delay += Math.sign(dd) * Math.min(Math.abs(dd), dt * (dd > 0 ? 250 : 40));
    const b = this.buf, t = performance.now() - this.off - this.delay; while (b.length > 2 && b[1][0] <= t) b.shift();
    const A = b[0], B = b[1] || A, g = this.surfer.group;
    if (!A || performance.now() - this.at > 3000 || A[16] & 8) return this.hide(); // saiu da água ou sem sinal
    const span = Math.max(1, B[0] - A[0]), raw = B === A ? 0 : Math.max(0, (t - A[0]) / span), k = Math.min(1, raw), far = Math.min(raw, 1 + 220 / span), m = i => A[i] + (B[i] - A[i]) * k, s = this.s;
    _t.set(A[1] + (B[1] - A[1]) * far, A[2] + (B[2] - A[2]) * far, A[3] + (B[3] - A[3]) * far); // se faltar pacote, continua na mesma direção por um instante
    if (this.wasDown || s.pos.distanceToSquared(_t) > 9) s.pos.copy(_t); else s.pos.lerp(_t, 1 - Math.exp(-dt * 28));
    s.fwd.set(m(4), m(5), m(6)); s.up.set(m(7), m(8), m(9)); if (s.fwd.lengthSq() < .01) s.fwd.set(1, 0, 0); s.fwd.normalize(); s.up.normalize();
    s.crouch = m(10); s.turn = m(11); s.slide = m(12); s.pose = m(13); s.grab = m(14); s.air = m(15); s.inTube = !!(A[16] & 1); s.grabKind = A[16] & 32 ? 'Superman' : A[16] & 16 ? 'Double Grab' : A[16] & 4 ? 'Slob' : 'Indy';
    s.nosing = !!(A[16] & 64); s.ten = !!(A[16] & 512); s.bal = s.nosing ? s.grab : 0; if (s.nosing) s.grab = 0; s.stand = !!(A[16] & 128); s.hit = !!(A[16] & 256); s.duck = !!(A[16] & 2048); const down = !!(A[16] & 2); s.snap = this.wasDown || (s.state === 'fall' && !down); s.state = down ? 'fall' : 'surf'; if (s.snap) s.pos.copy(_t); this.wasDown = false;
    const near = Math.min((s.pos.distanceTo(me) - .7) / 1.5, (s.pos.distanceTo(cam.position) - 1.6) / 1.6), goal = Math.min(1, Math.max(.16, near));
    this.alpha += (goal - this.alpha) * (1 - Math.exp(-dt * 7)); for (const x of this.mats) x.opacity = this.alpha;
    g.visible = true; this.surfer.update(dt, s); if (!down && s.air < .05 && s.pos.distanceToSquared(cam.position) > 4) spray.carve(s.pos, s.fwd, this.surfer.R, s.up, s.turn, Math.min(.3, Math.max(0, Math.abs(s.turn) - .15)) + (s.turn > 0 ? Math.max(0, s.slide - .3) * 2.4 : 0) * this.surfer.bd.water, dt, q * .5, this.id);
    const p = _p.copy(s.pos).addScaledVector(s.up, .5); p.y += 1.35; p.project(cam);
    const seen = p.z < 1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05; this.label.style.opacity = seen ? Math.max(.35, this.alpha) : 0;
    if (seen) this.label.style.transform = `translate(${((mirror ? -p.x : p.x) * .5 + .5) * w}px,${(.5 - p.y * .5) * h}px) translate(-50%,-100%)`;
  }
  hide() { this.surfer.group.visible = false; this.label.style.opacity = 0; this.wasDown = true; }
  remove() { this.scene.remove(this.surfer.group); this.surfer.skel.dispose(); for (const m of this.mats) m.dispose(); this.label.remove(); }
}
const _p = V(), _t = V();
