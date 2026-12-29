// Física do surfe e leitura das manobras, em cima da mesma superfície que é desenhada.
// Aqui a onda sempre corre para +x; nas direitas a imagem e o comando são espelhados fora daqui.
import * as THREE from 'three';
import { frame, newFrame, point, topQ, ss, H } from './wave.js';
import { BOARDS } from './gear.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), V = () => new THREE.Vector3();

export class Ride {
  constructor() { this.f = newFrame(); this.pos = V(); this.fwd = V(); this.up = V(); this.a = V(); this.b = V(); this.lift = V(); this.over = V(); this.tilt = 0; this.hollow = true; this.bd = BOARDS.short; this.reset(); }
  reset() {
    Object.assign(this, {
      u: 13, q: 11.2, th: .3, v: 11, turn: 0, state: 'surf', t: 0, tube: 0, inTube: false, crouch: .4, air: 0, snap: true, time: 0, events: [],
      rhythm: 0, rise: 0, ext: .45, last: .45, pose: 0,           // embalo de lip e base
      arc: null, bt: 0, btT: 0, cb: null, slide: 0,            // leitura das manobras
      eight: false, stand: false, duck: false, deep: 0, tubeRate: 0, tubePts: 0, tubeDeep: 0, tubeUp: 0, hit: false, bat: null, lock: false, nosing: false, noseT: 0, noseP: 0, ten: false, bal: 0, balV: 0, grab: 0, grabKind: '', dry: 0, sinceP: 9, sinceB: 9, heldB: false, twiceB: false, held: false, twice: false, press: false, absorb: 0, drop: null, hang: 0, lipT: 0, push: 0, pushTh: 0,                  // perigo do lip
    }); if (H > 8) Object.assign(this, { q: 10, th: .95, v: 13 }); /* onda gigante começa no drop */ this.tilt = 0; this.lift.set(0, 0, 0); this.place();
  }
  place() { frame(this.u, this.q, this.f); this.pos.copy(this.f.pos); this.setDir(this.th, this.f.normal); }
  setDir(th, up) {
    this.up.copy(up); const d = this.a.crossVectors(_X, up).normalize(), t = this.b.crossVectors(up, d).normalize();
    this.fwd.copy(t).multiplyScalar(Math.cos(th)).addScaledVector(d, Math.sin(th)).normalize();
  }
  step(dt, inp, vb) {
    this.events.length = 0; this.time += dt; this.pos.sub(this.lift); this.lift.set(0, 0, 0);
    this.press = !!inp.grab && !this.held; this.held = !!inp.grab; this.sinceP += dt; this.dry = this.state === 'surf' ? this.dry + dt : 0; // toque novo no botão de grab
    if (this.press) { this.twice = this.sinceP < .38; this.sinceP = 0; }
    else if (!this.held) this.twice = false;
    // o mesmo no outro botão, mas os dois toques têm que ser no ar: na onda ele só atrasa
    this.sinceB += dt; if (inp.brake && !this.heldB) { const fly = this.state === 'air'; this.twiceB = fly && this.sinceB < .38; this.sinceB = fly ? 0 : 9; } else if (!inp.brake) this.twiceB = false; this.heldB = !!inp.brake;
    if (this.state !== 'surf' || !this.inTube) this.stand = this.duck = false;
    if (this.state !== 'surf') { this.nosing = this.ten = false; this.noseT = this.noseP = this.bal = 0; }
    if (this.state === 'surf') this.surf(dt, inp, vb);
    else if (this.state === 'air') this.fly(dt, inp, vb);
    else if (this.state === 'float') this.float(dt, vb);
    else if (this.state === 'house') this.house(dt, vb);
    else { this.t += dt; this.u -= vb * .75 * dt; frame(this.u, 14.4, this.f); this.pos.lerp(this.f.pos, 1 - Math.exp(-dt * 4)); }
    if (this.state !== 'surf') { this.bat = null; } this.over.set(0, 0, 0); if (this.bat) this.passLip();
    this.lay(dt); this.lift.add(this.over);
  }

  // A prancha é reta e a parede é curva: levanta o bico (apoiando na rabeta) o tanto certo para ele não furar a água
  lay(dt) {
    let want = 0; const L = this.bd.len * 1.12, Ln = L * .5 + (this.bd.len - 1.9) * .336;
    if (this.state !== 'air' && this.state !== 'fall') for (const k of [.35, .6, .82, 1]) {
      const x = Ln * k, d = this.sink(x); if (d > -.02) want = Math.max(want, Math.atan2(d + .02, x + PIV));
    }
    want = Math.min(want, this.state === 'float' ? .16 : .95); this.tilt += (want - this.tilt) * (1 - Math.exp(-dt * (this.bat ? 9 : want > this.tilt ? 40 : 12))); if (this.tilt < .002) return;
    _u.crossVectors(this.fwd, this.up).normalize(); this.lift.copy(this.fwd).multiplyScalar(-PIV); _n.copy(this.lift).applyAxisAngle(_u, this.tilt); this.lift.sub(_n); // gira em volta do pé de trás
    this.fwd.applyAxisAngle(_u, this.tilt); this.up.applyAxisAngle(_u, this.tilt); this.pos.add(this.lift);
  }
  // quanto o ponto da prancha a x metros do meio está dentro da água (negativo = fora)
  sink(x) {
    _p.copy(this.pos).addScaledVector(this.fwd, x); let q = clamp(this.q + x * Math.sin(this.th) / Math.max(.4, this.f.len), 6.5, 16);
    for (let i = 0; i < 4; i++) { frame(_p.x, q, _g); _t.subVectors(_p, _g.pos); q = clamp(q + clamp(_t.dot(_g.down) / _g.len, -.5, .5), 6.5, 16); }
    frame(_p.x, q, _g); return -_t.subVectors(_p, _g.pos).dot(_g.normal);
  }

  // Velocidade como no surfe: subir ao lip e descer à base. Cada troca de direção rende
  // conforme o tamanho do sobe e desce; ficar tremendo no mesmo lugar não rende nada.
  swing(dt) {
    this.rhythm = Math.max(0, this.rhythm - dt * .28); this.pose *= Math.exp(-dt * 3.5);
    const y = this.pos.y / H;
    if (!this.rise) this.rise = 1;
    if ((y - this.ext) * this.rise > 0) { this.ext = y; return; }
    if (Math.abs(y - this.ext) < .05) return;
    const size = clamp((Math.abs(this.ext - this.last) - .1) / .4, 0, 1);
    this.v += 6.2 * this.bd.pump * size * Math.max(0, 1 - this.v / 18); this.rhythm = Math.min(1, this.rhythm + .36 * size);
    this.pose = -this.rise * size; this.last = this.ext; this.ext = y; this.rise *= -1;
  }

  surf(dt, inp, vb) {
    const f = frame(this.u, this.q, this.f), slope = Math.sqrt(Math.max(0, 1 - f.normal.y * f.normal.y)), prevTh = this.th, bd = this.bd;
    this.walk(dt, inp); if (this.state !== 'surf') return; if (inp.steer < .2) this.eight = false; const steer = this.eight ? 0 : inp.steer * (1 - .88 * this.noseP); /* fechou o oito segurando: só vira de novo depois de soltar */ // no bico a direção vira equilíbrio
    if (steer <= .35) { this.push = 0; this.pushTh = this.th; } else this.push += dt; // há quanto tempo está virando para baixo
    this.turn += (steer - this.turn) * (1 - Math.exp(-dt * 8 * bd.resp));
    // cutback segurado: aponta para a espuma, volta a subir e fica nessa linha até o lip, para inverter e fechar o oito
    const back = this.th < 0 ? this.th + Math.PI * 2 : this.th, loop = !!this.cb && steer > .2;
    this.th = wrap(this.th + this.turn * bd.turn * (this.nosing ? .6 : 1) * (2.9 - Math.min(1, this.v / 40)) * (this.turn > 0 && this.pos.y > H * .4 ? 1 + .4 * this.bt : this.turn < 0 && this.th < 0 && !this.cb ? 1 - .72 * ss(1.5, 1.95, -this.th) : 1) * (loop && back > 3.2 && back < 4.7 ? 1 - ss(3.3, 3.95, back) : loop && back < 3.3 ? 1 + .4 * (1 - ss(8, 14, this.u)) : 1) * dt); // perto da espuma o oito é mais curto // subindo de mão cheia não passa do ponto antes do lip; cavada boa dá mais estalo lá em cima
    // dentro do tubo o comando sobe e desce na parede, sem rodar a prancha: segurar não joga no lip nem vira para a espuma
    if (this.inTube && !this.bat && Math.abs(steer) >= .13) {
      const q = this.q, flow = .7 + 2.6 * slope, go = steer > 0 ? steer * 3.2 * (1 - .8 * ss(12.3, 13.1, q)) : steer * 1.9 * (.12 + .88 * ss(11.05, 11.6, q)), goal = Math.asin(clamp((flow + go) / this.v, -.4, .8));
      this.th = wrap(prevTh + wrap(this.th - prevTh) * (1 - ss(4.2, 2.6, this.u)) + wrap(goal - prevTh) * (1 - Math.exp(-dt * 7)) * ss(4.2, 2.6, this.u)); // na boca do tubo volta a ser a curva normal
    }
    if (this.bat) { this.bat.t += dt; const k = this.bat.t / this.bat.T, up = 1 - ss(.16, .36, k); // primeiro passa o lip reto, depois chicoteia
      const whip = .95 * (1 - ss(.72, 1, k)); this.turn += ((k < .3 ? .2 : Math.max(steer, whip)) - this.turn) * (1 - Math.exp(-dt * 16)); if (Math.cos(this.th) > 0) this.th += (Math.min(this.th, -1.38) - this.th) * up * (1 - Math.exp(-dt * 11)); }
    else if (Math.abs(steer) < .13) { // sem comando, a prancha se alinha sozinha
      const goal = this.inTube && inp.brake ? clamp(((this.front > 0 ? 11.85 : 12.25) - this.q) * (this.q < (this.front > 0 ? 11.7 : 12.1) ? 1.6 : .6), -.3, .5) : this.q > 13 ? -.35 : this.q < (this.inTube ? 12.35 : 10.6) ? .55 : .16;
      let d = wrap(goal - this.th); if (this.cb && d > 0 && Math.cos(this.th) < -.55) d -= Math.PI * 2; // soltou no cutback: volta pela base, nunca sobe para o lip sozinha
      this.th = wrap(this.th + d * (this.cb && Math.cos(this.th) < 0 ? 2.1 : this.inTube && inp.brake ? 4 : 1.5) * dt);
    }
    const s = Math.sin(this.th), c = Math.cos(this.th);
    this.swing(dt);
    const big = 1 + clamp((H - 5) * .05, 0, .55); // onda gigante: mais parede para descer e mais velocidade
    let acc = 9.8 * slope * ((this.inTube ? .36 : .27) + s * .85) * (1 - .55 * ss(14, 28, this.u)) - .021 / big * bd.drag * this.v * this.v - Math.abs(this.turn) * .7;
    if (inp.brake) acc -= this.inTube ? 7.5 + 7 * ss(-1.5, 2.5, this.u) : 7.5; else if (this.inTube && this.u < 2.6) acc += 11 * ss(2.8, 1, this.u) * (1 - .5 * ss(-1.5, -5, this.u)); // no tubo, atrasar morde na hora; soltou, a onda empurra para a saída
    if (this.nosing) acc -= Math.max(0, this.v - 8.5) * .9; // no bico a prancha assenta e segue junto da onda
    this.v = clamp(this.v + acc * dt, this.inTube && inp.brake ? Math.min(this.v, 6.6) : 3.2, 22 * big); // a mão na parede segura, mas não para a prancha
    let down = this.v * s - (.7 + 2.6 * slope); if (down > 0 && steer > .3) down *= 1 - .6 * ss(1, 1.7, back) * (1 - ss(3.3, 3.6, back)) * ss(.4, .8, this.turn); // cutback desenhado na parede, sem despencar até a base
    const du = this.v * c - vb, ease = c < 0 ? (loop ? .3 + .25 * ss(7, 14, this.u) : .55) : du < 0 && !inp.brake && this.u > 1 ? 1 - .38 * Math.abs(s) : 1; // manobrar na vertical custa menos terreno
    this.u += du * (this.bat && du < 0 ? .4 : ease) * dt; // no cutback a volta para a espuma é mais lenta, dá tempo de desenhar a curva
    if (this.u > 30) { this.v -= (this.u - 30) * .5 * dt; this.u = Math.min(this.u, 44); }
    this.q += down * dt / f.len;
    if (this.hollow && this.u < 5) this.q += Math.max(0, .5 - f.normal.y) * 5.5 * dt / f.len; // parede em pé: a prancha perde apoio e escorrega
    if (this.q > 14.7) { this.q = 14.7; if (s > 0) this.th = wrap(this.th - this.th * 4 * dt * (c > 0 ? 1 : 0)); }

    const top = topQ(this.u); let slam = false;
    // floater: chega no lip na diagonal, na parte que já está quebrando, sem virar para baixo
    if (!this.bat && !this.inTube && this.u < 9 && this.u > (this.hollow ? 3.6 : .5) && this.v > 7 && c > 0 && this.th < -.22 && this.th > -.88 && this.turn < .25 && (this.q - top) * f.len < 1) return this.goFloat();
    // decolar é escolha: chegou no lip com muita velocidade sem virar, ou virando só em cima do lip. Subindo na diagonal dá mais folga; subindo reto e virando antes, é batida
    const need = (this.bt ? 5.8 : 8.6) * bd.lift;
    const flies = !this.bat  && this.u > 6.5 && -down * Math.max(.55, slope) > need && s < -.3 && (this.push ? this.push < (LATE + .1 * ss(-1.15, -.85, this.pushTh)) * clamp(H / 3.4, .5, 1) : this.turn < .3) && !this.nosing;
    // batida: só onde a crista forma lip (no canto da onda, onde ela é só um morro, vira rasgada). Chega quase reto e virando.
    // É a mesma curva da rasgada, com o jogador no comando; a prancha só ganha o embalo para passar do lip
    if (!this.bat && !flies && !this.inTube && (steer > .1 || !this.cb) && this.turn > .15 && s < -.6 && this.th > -2.3 && this.u > (this.hollow ? 3.4 : 1.2) && (top > 8.6 || this.u < 10) && this.v > 5 && (this.q - top) * f.len < .14) {
      this.bat = { t: 0, T: .68, h: clamp(-down * Math.max(.55, slope) * .2, .5, .6 + H * .14), hit: false }; if (this.arc) this.arc.done = true;
    }
    // roundhouse: depois do cutback, voltando para a espuma: virou para o outro lado (ou chegou nela virando), bate. Sem comando não bate sozinho
    if (this.cb && !this.bat && !this.inTube && c < -.15 && this.cb.t > .15 && Math.abs(steer) > .35 && (this.u < 4.6 || (this.turn < -.3 && (this.u < 11 || (s < -.25 && this.q < 12.4))) || (loop && s < -.3 && (this.q - top) * f.len < Math.min(3.4, H * .85)))) return this.goHouse();
    if (this.q <= top) {
      this.q = top; const vUp = -down * Math.max(.55, slope);
      if (vUp > 4.2 && s < -.3) {
        if (flies) { this.track(dt, prevTh, top, true); return this.launch(Math.min(vUp, 13) / Math.pow(bd.lift, .35)); }
        slam = this.hollow && this.u < 3.2;                    // bateu no teto do tubo
      }
      if (s < .1) this.th = wrap(this.th + (this.th < -Math.PI / 2 ? -1 : 1) * (this.bat ? 4.6 * ss(.2, .4, this.bat.t / this.bat.T) : this.u < 6.5 || this.turn > .3 ? 8 : 5.5) * dt);
    }
    this.place(); this.track(dt, prevTh, top);

    point(this.u, 8, this.a);
    const covered = this.hollow && this.u < 4.4 && this.a.z > this.pos.z + .5 && this.a.y < H * .82;
    this.stand = covered && this.held && !inp.brake; this.duck = !!inp.brake && (covered || this.front < 0 && this.hollow && !this.bat && this.u < 6 && this.q > 10.4 && this.q < 13.4 && Math.abs(this.th) < 1.1); // de costas já entra agachado, antes de o lip cobrir
    if (covered) { // quanto mais fundo e mais exposto o corpo, mais difícil e mais pontos
      this.deep = clamp((4.2 - this.u) / 5.2, 0, 1); this.tubeRate = 120 * (1 + 2.4 * this.deep) * (this.stand ? 1.7 : this.duck ? 1 : 1.2) / (1 + Math.max(0, this.tube - 5) * .35);
      this.tube += dt; this.tubePts += this.tubeRate * dt; if (this.deep > .5) this.tubeDeep += dt; if (this.stand) this.tubeUp += dt;
    } else if (this.tube) {
      if (this.tube > .6) this.award('Tubo' + (this.tubeDeep > .8 ? ' Deep' : '') + (this.tubeUp > this.tube * .5 && this.tubeUp > .6 ? ' em Pé' : ''), 180 + this.tubePts * .45);
      this.tube = this.tubePts = this.tubeDeep = this.tubeUp = this.tubeRate = this.deep = 0;
    }
    this.inTube = covered;
    this.crouch = clamp((covered ? (this.stand ? .22 : this.duck ? .5 : .62) : (this.q > 12.9 && this.turn < -.2 ? .38 : .28) + Math.abs(this.turn) * .24 + (inp.brake ? .12 : 0)) + this.pose * -.22 + this.absorb, 0, 1);
    this.absorb = Math.max(0, this.absorb - dt * 1.7); // levanta aos poucos depois da pancada
    this.air = 0; if (this.bat && this.bat.t >= this.bat.T) this.endBat();
    if (slam || (!this.bat && this.lipHits(dt))) return this.fall('lip');
    point(this.u, 8, this.a);
    if (this.u < -12.5 || (this.u < -.5 && this.pos.z > this.a.z - .45)) this.fall('foam');
  }

  // longboard: segurando o botão na parede, anda até o bico passo a passo. Lá na ponta o corpo quer cair para a frente
  // ou para trás, e quem segura é a direção: ← joga o peso para trás, → para a frente. Quanto mais tempo, mais difícil.
  walk(dt, inp) {
    const on = !!this.bd.nose && this.held && this.dry > .25 && !this.inTube && !inp.brake && (this.noseP > .3 || Math.abs(this.turn) < .6) && this.u < 40;
    this.noseP = clamp(this.noseP + (on ? dt / WALK : -dt / WALK * 1.4), 0, 1); this.nosing = on;
    if (on && this.noseP >= 1) {
      if (!this.noseT) { this.bal = (Math.random() < .5 ? -1 : 1) * .12; this.balV = 0; }
      this.noseT += dt; this.ten = this.noseT > 1.5;                       // primeiro um pé na ponta (Five), depois os dois (Ten)
      const T = this.time, hard = Math.min(2.6, this.noseT / 7), wave = Math.sin(T * 1.9) + Math.sin(T * 3.1 + 1.3) * .8 + Math.sin(T * .8 + 4) * .7;
      this.balV += (this.bal * (3 + 4 * hard) + wave * (.55 + .9 * hard) + inp.steer * 7.5 - this.balV * 1.5) * dt; this.bal += this.balV * dt;
      if (Math.abs(this.bal) > 1) this.fall('nose');
      return;
    }
    if (this.noseT) { // voltou do bico em pé: ganha os pontos
      if (this.noseT > .7) this.award(this.ten ? 'Hang Ten' : 'Hang Five', 130 + 150 * Math.min(this.noseT, 8) + (this.ten ? 170 : 0)); this.noseT = 0; this.ten = false;
    }
    this.bal *= Math.exp(-dt * 5); this.balV = 0;
  }

  lipHits(dt) {
    if (!this.hollow || this.u > 6.5) { this.hang = this.lipT = 0; return false; }
    // pendurado na parte vertical ou de cabeça para baixo: a onda puxa por cima
    const steep = this.f.normal.y < .24 && this.u < 4.4;
    this.hang = clamp(this.hang + (steep ? dt : -dt * 2), 0, 1);
    if (this.hang > .5) return true;
    // cabeça e tronco encostando na lâmina de água
    const tall = this.stand ? 1.72 : 1.5 * (1 - .38 * this.crouch), near = this.stand ? .115 : .085, dir = _u.copy(this.up).lerp(_Y, .3).normalize(); let hit = false;
    const q1 = Math.min(9.7, this.q - 1.1);
    for (let q = 6.4; q <= q1 && !hit; q += .3) {
      point(this.u, q, this.a);
      for (const k of [.45, 1]) if (this.a.distanceToSquared(this.b.copy(this.pos).addScaledVector(dir, tall * k)) < near) hit = true;
    }
    this.lipT = hit ? this.lipT + dt : 0;
    const batida = this.arc && this.arc.s > 0 && this.arc.sweep > .3 && this.u > 2.5; // girando no lip pode encostar rapidinho
    return this.lipT > (batida ? .38 : this.stand ? .3 : .07); // em pé dá um instante para agachar
  }

  // ---------- manobras: cada curva contínua vira um "arco" e é classificada quando termina ----------
  track(dt, prevTh, top, end) {
    const d = wrap(this.th - prevTh), rate = d / dt, s = Math.sign(d);
    this.btT -= dt; if (this.btT <= 0) this.bt = 0;
    if (this.cb && (this.cb.t += dt) > 5) this.cb = null;
    let a = this.arc;
    if (a && (end || s !== a.s || Math.abs(rate) < (Math.abs(a.sweep) > 1 ? .9 : .25))) { this.finish(a); a = this.arc = null; }
    if (!a && Math.abs(rate) > .5 && !end) a = this.arc = { s, th0: prevTh, sweep: 0, t: 0, top: 99, low: 0, steep: 0, u: this.u, y: 0, done: false };
    let slide = 0;
    if (a) {
      a.sweep += d; a.t += dt; a.top = Math.min(a.top, (this.q - top) * this.f.len); a.low = Math.max(a.low, this.q); a.y = Math.max(a.y, this.pos.y / H); a.steep = Math.min(a.steep, this.th);
      const c = Math.cos(this.th);
      if (!a.done && a.s < 0) {
        if (a.low > 13.1 && a.sweep < -.75 && this.th < -.1 && c > 0) {
          a.done = true; this.bt = clamp(.35 + (a.low - 13.1) / 1.6 * .65, 0, 1) * clamp(this.v / 13, .5, 1.1); this.btT = 2.6;
          this.v += 1.4 * this.bt; this.events.push('bottom'); // cavada funda projeta para a próxima manobra
        }
      }
      if (!a.done && a.s > 0) {
        const shoulder = a.u > 11.5; // longe da espuma a curva pode virar cutback, então espera um pouco para dar o nome
        if (shoulder && a.sweep > 1.7 && c < -.3 && a.y > .35) { a.done = a.cut = true; this.cb = { t: 0 }; this.award('Cutback', 340); }
        else if (!shoulder && this.th > .5 && c > -.3) this.finish(a);
      }
      if (a.s > 0 && a.done && !a.cut && !this.cb && !this.bat && a.sweep > 1.7 && c < -.3 && a.y > .35) { a.cut = true; this.cb = { t: 0 }; } // rasgada puxada até o fim também volta para o lip e fecha o oito
      if (a.s > 0 && a.y > .45 && a.th0 < 0) slide = Math.abs(this.turn) * (.28 + .5 * this.bt);
    }
    this.slide += (slide - this.slide) * (1 - Math.exp(-dt * 9));
  }
  // Curva de cima, sempre subindo e voltando a descer:
  //   Batida  = subiu quase reto e virou no lip, passando dele (passLip)
  //   Rasgada = curva longa de borda na parte alta da parede
  //   Snap    = virada curta e seca perto do topo
  finish(a) {
    if (a.done || a.s < 0 || a.steep > -.25 || a.y < .45 || a.sweep < .9 || this.th < .1) return; a.done = true;
    if (this.cb && this.cb.t < 3.5 && this.u < 10) { this.cb = null; return this.award('Cutback Roundhouse', 700); } // voltou do cutback e virou de novo perto da espuma
    if (a.sweep > 1.45) this.award('Rasgada', 270 + 60 * Math.min(1.5, a.sweep - 1.4));
    else if (a.y > .62) this.award('Snap', 230);
  }
  award(name, base) {
    const pts = Math.round(base * (.65 + .8 * this.bt) * clamp(this.v / 11, .6, 1.6) * this.bd.pts / 10) * 10;
    this.trick = { name, pts, power: this.force(), strong: this.bt > .7 }; this.bt = 0; this.events.push('trick');
  }

  goFloat() {
    this.place(); Object.assign(this, { state: 'float', drop: null, t: 0, T: clamp(.95 + (this.v - 8) * .07, .95, 1.45), arc: null, cb: null, slide: 0, hang: 0, lipT: 0, p0: this.pos.clone(), n0: this.f.normal.clone(), th0: this.th });
    this.events.push('float');
  }
  float(dt, vb) {
    const big = clamp((H - 6) / 8, 0, 1), qd = 13.2 - 1.2 * big; // onda gigante: desliza na beira do lip e cai na parede logo abaixo (a base fica longe demais)
    this.t += dt; this.turn *= 1 - 4 * dt; this.rise = 0; this.u += (Math.max(7.8, this.u) - this.u) * 1.6 * dt;
    if (!this.drop) { // 1) desliza por cima do lip
      const k = Math.min(1, this.t / (this.T * .68)), up = ss(0, .44, k);
      frame(this.u, 6 + .75 * k + big, this.f); _u.copy(this.n0).lerp(this.f.normal, up); const z = this.pos.z;
      this.pos.copy(this.p0).lerp(this.f.pos, up); this.pos.z += Math.sin(Math.PI * up) * .5;
      _u.lerp(_Y, .35).normalize(); this.setDir(this.th0 * (1 - up), _u); this.crouch = .45 - .2 * ss(.7, 1, k); this.air = 0; // estica antes de despencar
      if (k >= 1) { this.drop = { vy: .5, vz: clamp((this.pos.z - z) / dt, 0, 2.5), t: 0, up: _u.clone(), y0: this.pos.y }; this.events.push('drop'); }
      return;
    }
    // 2) despenca com o lip: queda livre, bico apontando para onde está caindo
    const d = this.drop, G = 12.5; d.t += dt; frame(this.u, qd, this.f); const floor = this.f.pos.y;
    d.vy -= G * dt; this.pos.x += (this.f.pos.x - this.pos.x) * (1 - Math.exp(-dt * 10)); this.pos.y += d.vy * dt;
    const left = Math.max(.02, (d.vy + Math.sqrt(Math.max(0, d.vy * d.vy + 2 * G * Math.max(0, this.pos.y - floor)))) / G); // tempo que falta até a água
    d.vz += (clamp((this.f.pos.z - this.pos.z) / left, -7, 9) - d.vz) * (1 - Math.exp(-dt * 14)); this.pos.z += d.vz * dt;
    const k = clamp((d.y0 - this.pos.y) / Math.max(.5, d.y0 - floor), 0, 1);
    _u.copy(d.up).lerp(this.f.normal, ss(.35, 1, k)).normalize(); this.setDir((.42 + .45 * big) * ss(0, .8, k), _u);
    this.fwd.y += clamp(d.vy / 11, -.75, .1) * (1 - .75 * ss(.72, 1, k)); this.fwd.normalize(); // nivela a prancha na hora de encostar
    this.air = .75 * Math.sin(Math.PI * Math.min(1, k * .9)); this.crouch = .25 + .3 * ss(.7, 1, k);
    if (this.pos.y <= floor) { // 3) pancada na base: agacha para absorver e sai com a velocidade da queda
      const hit = -d.vy; this.drop = null; this.air = 0; this.absorb = clamp(hit / 8, .5, 1);
      Object.assign(this, { state: 'surf', q: qd, th: .36 + .45 * big, v: clamp(this.v * .8 + hit * .5, 9.5, 15), last: 0, ext: 0 });
      this.events.push('land', 'splat'); this.award('Floater', 240 + this.T * 160);
    }
  }
  // Batida: por cima da curva normal, a prancha segue o embalo, passa do lip e cai de volta já invertida
  passLip() {
    const b = this.bat, k = Math.min(1, b.t / b.T), out = Math.sin(Math.PI * k) * (1 - .25 * k);
    this.over.copy(this.f.down).multiplyScalar(-b.h * out).addScaledVector(this.f.normal, .16 * out); this.pos.add(this.over);
    this.air = .22 * out; this.hit = k > .1 && k < .7; this.slide = Math.max(this.slide, .4 * Math.sin(Math.PI * ss(.25, 1, k)));
    this.crouch = clamp(this.crouch - .3 * ss(0, .3, k) + .55 * ss(.35, .7, k) - .2 * ss(.8, 1, k), 0, 1); // estica subindo, recolhe na virada
    if (!b.hit && k > .28) { b.hit = true; this.power = this.force(); this.events.push('hit'); }
  }
  endBat() {
    this.bat = null; this.hit = false; if (this.arc) this.arc.done = true;
    if (this.cb) { this.cb = null; this.award('Cutback Roundhouse', 760); } else this.award('Batida', 380); // cutback que volta e fecha na batida = roundhouse
  }
  // Roundhouse: a segunda metade do oito. É uma curva de verdade: a prancha continua andando para onde o bico aponta,
  // passa o bico por cima, no lip, e vira para o lado que a onda corre. Não cai para o lado da espuma nem roda no lugar
  goHouse() {
    const th = this.th < 0 ? this.th + Math.PI * 2 : this.th;
    Object.assign(this, { state: 'house', t: 0, th, w: this.turn > 0 && th < 3.3 ? 1.6 : 0, climb: true, hitK: false, hy: 0, hv: 0, hop: false, u1: Math.min(this.u, this.hollow ? 6.4 : 2.2), arc: null, cb: null, hang: 0, lipT: 0, rise: 0 });
  }
  house(dt, vb) {
    this.t += dt; const f = frame(this.u, this.q, this.f), top = topQ(this.u), room = (this.q - top) * f.len;
    if (this.climb && ((this.th > 3.4 && room < Math.min(3.4, H * .85)) || this.t > .6)) this.climb = false; // primeiro sobe até o lip
    const want = this.climb ? clamp((3.75 - this.th) * 5, -1, 3) : Math.min(3 + 1.3 * (1 - ss(.3, 2.4, room)), .5 + Math.max(0, 6.75 - this.th) * 3);
    this.w += (want - this.w) * (1 - Math.exp(-dt * 8)); this.th += this.w * dt;
    const s = Math.sin(this.th), c = Math.cos(this.th);
    this.v += ((this.th < 4.7 ? 10 : 14.5) - this.v) * (1 - Math.exp(-dt * 3.4)); // perde um pouco subindo e ganha de volta na descida
    let down = this.v * s * (1 - .45 * ss(4.5, 5.6, this.th)) + 7.5 * ss(4.55, 5.9, this.th); /* passou do ponto mais alto: o peso já puxa para baixo enquanto o bico vem */ const du = this.v * c - vb;
    if (!this.hop && room < .5 && down < -2) { this.hop = true; this.hv = clamp(-down * .55, 1.5, Math.min(4.2, 1.2 + H)); } // o embalo que sobra passa do lip e volta, em vez de grudar nele
    if (this.hop) { this.hv -= 16 * dt; this.hy = Math.max(0, this.hy + this.hv * dt); }
    down *= down < 0 ? .25 + .75 * ss(0, .8, room) : .72 - .45 * ss(11, 13.2, this.q); // encosta no lip sem tranco
    this.u += du * (du < 0 ? .5 * ss(0, 1.2, this.u - this.u1) : 1) * dt; this.q = clamp(this.q + down * dt / f.len, topQ(this.u), 14);
    if (!this.climb && !this.hitK && (room < .5 || this.th > 4.9)) { this.hitK = true; this.power = this.force(); this.hitT = this.t; this.events.push('hit'); }
    this.turn += (clamp(this.w / 3, -1, 1) - this.turn) * (1 - Math.exp(-dt * 10)); this.slide += (.4 * ss(1, 3.4, this.w) - this.slide) * (1 - Math.exp(-dt * 9));
    this.crouch += (.38 + .2 * Math.abs(this.turn) - this.crouch) * (1 - Math.exp(-dt * 8)); this.air = 0; this.place(); this.pos.y += this.hy;
    _u.copy(this.f.normal).lerp(_Y, .6 * (1 - ss(.25, .8, this.f.normal.y)) * ss(0, .25, this.t)).normalize(); this.setDir(this.th, _u); // parede cavada: a prancha não passa por cima da cabeça
    if (!this.climb && this.th > 6.55 && this.hy < .01) { Object.assign(this, { state: 'surf', th: wrap(this.th), eight: true, hit: false, last: this.pos.y / H, ext: this.pos.y / H }); this.award('Cutback Roundhouse', 760); }
  }
  force() { return clamp(.12 + this.bt * .6 + (this.v - 7) / 18, .1, 1); }
  launch(vy) {
    Object.assign(this, { state: 'air', t: 0, lock: false, inTube: false, th0: this.th, spin: 0, spinV: 0, grab: 0, grabKind: '', grabs: {}, vx: this.v * Math.cos(this.th), T: clamp(vy * .155, .7, 1.75), h: clamp(vy * vy / 26, .7, 5), hang: 0, lipT: 0, slide: 0, arc: null, cb: null });
    if (this.th0 < -Math.PI / 2) this.th0 = -Math.PI / 2 - (-Math.PI / 2 - this.th0) * .4;
    this.p0 = this.pos.clone(); this.n0 = this.f.normal.clone(); this.events.push('launch');
  }
  fly(dt, inp, vb) {
    const sup = this.grabKind === 'Superman' ? this.grab : 0;
    this.t += dt * (1 - .35 * sup); const k = Math.min(1, this.t / this.T), arc = 4 * k * (1 - k); // esticado, plana um pouco mais: dá tempo de voltar
    const steer = this.lock ? 0 : inp.steer; // esticado no Superman não dá para girar
    this.spinV += (steer * 7.4 * this.bd.spin - this.spinV) * (1 - Math.exp(-dt * (this.lock ? 14 : 7))); this.spin += this.spinV * dt;
    const full = Math.round(this.spin / (Math.PI * 2)) * Math.PI * 2;
    if (Math.abs(steer) < .1) this.spin += (full - this.spin) * 2.6 * dt;
    this.u = Math.max(6.6, this.u + (Math.max(this.vx, 6.5) - vb) * dt);
    frame(this.u, 11.3, this.f);
    const e = ss(0, 1, k);
    this.pos.set(this.u, this.p0.y + (this.f.pos.y - this.p0.y) * e + this.h * arc, this.p0.z + (this.f.pos.z - this.p0.z) * e + arc * 1.1);
    const up = _u.copy(this.n0).lerp(this.f.normal, e).lerp(_Y, arc * .75).normalize();
    this.setDir(this.th0 + (.75 - this.th0) * e + this.spin, up);
    this.fwd.y += (1 - 2 * k) * .35 * arc; this.fwd.normalize();
    if (sup) { // Superman: prancha e corpo na vertical, bico para o céu
      const el = Math.asin(clamp(this.fwd.y, -1, 1)), ax = this.a.crossVectors(this.fwd, _Y).normalize(), g = ss(0, 1, sup) * (1.38 - el);
      this.fwd.applyAxisAngle(ax, g); this.up.applyAxisAngle(ax, g); this.pos.y += .75 * ss(0, 1, sup);
    }
    // grabs: ↑ = Indy (mão de trás) · ↓ = Slob (mão da frente) · os dois, ou ↓ duas vezes e segura = Double Grab · ↑ duas vezes e segura = Superman
    const want = k > .08 && k < .84 ? (this.twice && (this.lock || (Math.abs(this.spin) < .6 && Math.abs(this.spinV) < 3)) ? (k < .6 ? 'Superman' : '') : this.twiceB || (inp.grab && inp.brake) ? 'Double Grab' : inp.grab ? 'Indy' : inp.brake ? 'Slob' : '') : '';
    if (want && want !== this.grabKind && (this.grab < .3 || want === 'Double Grab')) this.grabKind = want;
    if (want === 'Superman') this.lock = true;
    const holding = want && want === this.grabKind; this.grab += ((holding ? 1 : 0) - this.grab) * (1 - Math.exp(-dt * (this.grabKind === 'Superman' ? 8 : 13))); if (this.grabKind === 'Superman') this.grab = Math.min(this.grab, 1 - ss(.58, .9, k)); /* solta sozinho e volta a pisar na prancha antes do pouso */ if (holding) this.grabs[want] = (this.grabs[want] || 0) + dt;
    this.turn = steer * .6; this.crouch = Math.max(.35 + arc * .4, this.grab); this.air = Math.min(1, arc * 1.5);
    if (k >= 1) {
      this.air = 0; if (Math.abs(this.spin - full) > 1.25 || Math.abs(this.spinV) > 5.8) return this.fall('spin');
      const deg = Math.abs(Math.round(full / Math.PI * 180)), n = Math.round(deg / 360), rot = n ? ['', 'Double ', 'Triple '][Math.min(2, n - 1)] + (full < 0 ? 'Alley-oop' : 'Full Rotation') : 'Aéreo'; // girar para o lado da espuma é alley-oop
      Object.assign(this, { state: 'surf', q: 11.3, th: .75, v: clamp(this.v, 10.5, 15) });
      this.events.push('land'); const g = ['Superman', 'Double Grab', 'Slob', 'Indy'].find(n => this.grabs[n] > .2), hold = Object.values(this.grabs).reduce((a, b) => a + b, 0); this.grab = 0; // vale o grab mais difícil que segurou
      this.award(rot + (g ? ' ' + g : ''), 260 + this.T * 120 + deg * 1.1 + (g ? { Superman: 230, 'Double Grab': 230 }[g] || 120 : 0) + (g ? hold * (g === 'Superman' ? 180 : 260) : 0));
    }
  }
  fall(why) { Object.assign(this, { state: 'fall', why, t: 0, inTube: false, hit: false, tube: 0, tubePts: 0, tubeDeep: 0, tubeUp: 0, tubeRate: 0, deep: 0, air: 0, grab: 0, absorb: 0, slide: 0, arc: null, hang: 0 }); this.events.push('fall'); }
}
const _X = new THREE.Vector3(1, 0, 0), _Y = new THREE.Vector3(0, 1, 0), _u = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3(), _p = new THREE.Vector3(), _g = newFrame(), PIV = .55, WALK = 1.7, LATE = .085; // PIV: do meio da prancha até o pé de trás
