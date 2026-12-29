import * as THREE from 'three';
import { point, H, ss, FLOW, sec, setSections, hollowAt } from './wave.js';
import { buildScene, shared, TILE } from './scene.js';
import { Surfer, LOOKS, DEFAULT } from './surfer.js';
import { Spray, Trail, FoamBall } from './effects.js';
import { Ride } from './ride.js';
import { BOARDS, BARS, SHAPERS, CREW, MIRROR } from './gear.js';
import { SPOTS } from './spots.js';
import { initTouch, readInput, input, resetZoom } from './input.js';
import { startAudio, setSound, sound, mix, splash } from './audio.js';
import * as music from './music.js';
import { Room, cleanCode, cleanName, TIMES, MAX } from './net.js';
import { Friend, pack, STEP } from './friends.js';

const $ = id => document.getElementById(id), body = document.body, el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const fmt = n => Math.round(n).toLocaleString('pt-BR');
const HAIR = [{ t: 'Curto', v: 'curto' }, { t: 'Longo', v: 'longo' }, { t: 'Cacheado', v: 'cacheado' }, { t: 'Black', v: 'black' }, { t: 'Rabo', v: 'rabo' }];
let save = {}; try { save = JSON.parse(localStorage.getItem('surf') || '{}'); } catch { }
const preset = k => cleanLook({ ...DEFAULT, ...CREW[k].look, who: k }), same = (a, b) => Object.keys(b).every(k => a[k] === b[k]);
const look = cleanLook(save.looks && !save.looks[save.look?.who] && Object.hasOwn(CREW, save.look?.who) ? preset(save.look.who) : save.look), looks = {}, best = save.best || {}; let spot = SPOTS.find(s => s.id === save.spot) || SPOTS[0], nick = cleanName(save.nick);
for (const k in CREW) if (save.looks?.[k]) looks[k] = cleanLook({ ...save.looks[k], who: k }); // cada personagem guarda só o que a pessoa mudou nele
const keep = () => { if (same(look, preset(look.who))) delete looks[look.who]; else looks[look.who] = { ...look }; };
const store = () => { try { localStorage.setItem('surf', JSON.stringify({ look, looks, best, spot: spot.id, sound: sound.on, nick })); } catch { } };

const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(55, 1, .15, 1500);
const world = buildScene(scene), surfer = new Surfer(scene), spray = new Spray(scene, input.touch ? 1700 : 3000), trail = new Trail(scene), ball = new FoamBall(scene), ride = new Ride(); shared.uCap = surfer.un.uCap; world.water.material.uniforms.uCap = surfer.un.uCap;

// ---------- qualidade automática: começa leve e só sobe se a máquina der conta ----------
const forPixels = n => Math.sqrt(n / Math.max(1, innerWidth * innerHeight)), dpr = devicePixelRatio || 1;
const maxPR = Math.min(dpr, input.touch ? 1.75 : 2, forPixels(2.4e6)); let pr = Math.min(maxPR, forPixels(1e6)), quality = 1, ema = 16, qT = 0;
function resize() {
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; spray.uScale.value = innerHeight * pr; frameMenu();
}
// Mira no ritmo da própria tela (60, 90, 120 Hz). Se não aguentar 120 sem ficar feio, fixa na metade: 60 redondo é mais liso que 120 falhando
let before = null, locked = false, per = 16.7, half = false, lax = false, cap = maxPR, capT = 0, capW = 40, win = [];
function adapt(ms) {
  if (ms > 250) { win.length = 0; return; } win.push(ms); if ((qT += ms) < 1500) return; qT = 0;
  const old = pr, s = win.sort((a, b) => a - b), n = s.length; win = []; ema = s.reduce((a, b) => a + b, 0) / n;
  if (!half && !lax) per = Math.min(per, Math.max(6.9, s[n * .2 | 0]));
  const goal = half ? per * 2 : lax ? 16.7 : per, high = goal < 12, low = high ? Math.min(maxPR, forPixels(8e5)) : Math.min(.6, forPixels(3e5)), slow = ema > goal * 1.2;
  if (before && ema > before.ema * .93) { if (++before.n >= 2) { pr = before.pr; quality = before.quality; before = null; locked = true; cap = Math.max(cap, pr); } } else if (before) before = null;
  if (slow && high && (locked || pr <= low * 1.01)) { half = per < 10; lax = !half; locked = false; before = null; cap = maxPR; pr = Math.min(maxPR, forPixels(1e6)); quality = 1; }
  else if (slow && !locked) {
    before ??= { ema, pr, quality, n: 0 }; const cut = ema > goal * 2.7 ? .6 : .85; pr = cap = Math.max(low, pr * cut); capT = 0; capW = Math.min(300, capW * 2);
    quality = Math.max(high ? .7 : .3, quality - (cut < .7 ? .5 : .2));
  } else if (ema < goal * 1.06) {
    locked = false; if ((capT += 1.5) > capW) { capT = 0; cap = Math.min(maxPR, cap * 1.12); } // só tenta subir de novo depois de um bom tempo liso, para não ficar indo e voltando
    pr = Math.min(cap, pr * 1.06); quality = Math.min(1, quality + .1);
  }
  if (Math.abs(old - pr) > .01) resize();
}

// ---------- estado ----------
let playing = false, paused = false, scroll = 0, road = Math.random() * 600, time = 0, vb = 8.6, flash = 0, shake = 0, tubeCam = 0, camInit = true, orbit = 0, tab = 'pico';
let frames = 0, fpsNow = 0, fpsAt = performance.now(); // quadros desenhados de verdade no último segundo
setInterval(() => { const n = performance.now(); fpsNow = Math.round(frames * 1000 / (n - fpsAt)); frames = 0; fpsAt = n; }, 1000);
let heat = false, count = 0, place = 0; // bateria com a galera
let score = 0, shown = 0, combo = [], comboT = 0, mark = 0, beat = false; const COMBO = 5;
const camP = new THREE.Vector3(), lookP = new THREE.Vector3(), want = new THREE.Vector3(), wl = new THREE.Vector3(), tmp = new THREE.Vector3(), msg = $('msg');
const mirror = () => spot.dir === 'dir';
const say = (t, s = '', big) => { if (!playing) return; msg.replaceChildren(el('b', '', t), el('span', '', s)); msg.classList.toggle('big', !!big); msg.classList.remove('go'); void msg.offsetWidth; msg.classList.add('go'); };

const frontOf = l => (l.stance === 'goofy') === (spot.dir === 'esq') ? 1 : -1; // de frente ou de costas para a onda
function applyLook() { keep(); ride.bd = BOARDS[look.board]; body.classList.toggle('nose', !!ride.bd.nose); surfer.setLook(look); surfer.front = ride.front = frontOf(look); store(); room.sendLook(look); }
function setSpot(s) {
  spot = s; world.setSpot(s); wave(0); ride.reset(); trail.clear(); camInit = true; flash = .5;
  $('c').style.transform = mirror() ? 'scaleX(-1)' : ''; MIRROR.value = mirror() ? 1 : 0; body.classList.toggle('direita', mirror()); applyLook(); frameMenu();
}

const friends = new Map(), feed = new Map(), room = new Room({
  change: () => galera(), go: fresh => enterHeat(fresh), end: rank => showEnd(rank), state: (id, d) => friends.get(id)?.push(d),
  trick: (id, name, pts) => { const f = friends.get(id); if (!f || !heat) return; feed.set(id, { x: `${name} +${fmt(pts)}`, t: performance.now() + 1600 }); if (f.surfer.group.visible) spray.blast(f.s.pos, Math.min(1, pts / 600), { x: -5, z: 0 }, quality * .6); },
  fps: () => fpsNow, joined: name => { if (!playing) status(`${name} entrou na sala.`); }, lost: code => comeBack(code),
  closed: text => { if (heat) menu(); body.classList.remove('ended'); if (text) { showTab('galera'); status(text); } },
}, l => cleanLook(l));

// ---------- o fundo do pico: na bateria sai do relógio da sala, para a galera pegar a mesma seção ----------
let told = '';
function wave(dt) {
  road += 8.6 * spot.speed * dt; let s = road; if (heat) { let h = 0; for (const c of room.code) h = (h * 31 + c.charCodeAt(0)) % 600; s = h + 8.6 * spot.speed * Math.max(0, room.gone); }
  setSections(s); shared.uM0.value = sec.m0; ride.hollow = hollowAt(Math.min(12, ride.u)) > .55;
}
const SEA = { T: ['Vai rodar!', 'Parede em pé!'], F: ['Vai fechar, acelera!', 'Vai fechar, acelera!'], P: ['Abriu a parede', 'Abriu a parede'] };
function readSea() { // avisa pouco antes de a seção chegar
  const near = playing && ride.state !== 'fall' && sec.gap < 15 && SEA[sec.next] ? sec.next : '', e = $('sea'); if (near === told) return; told = near;
  if (near) { e.textContent = SEA[near][hollowAt(sec.gap + 16) > .55 ? 0 : 1]; e.className = near + ' on'; } else e.classList.remove('on');
}
function wetLens(n) { // água na lente
  if (calm || !playing) return; const l = $('lens'), R = Math.random;
  l.style.background = Array.from({ length: n }, () => { const r = 3 + R() * R() * 22; return `radial-gradient(circle at ${(R() * 100).toFixed(1)}% ${(R() * 100).toFixed(1)}%,#ffffff55 0,#e8fbff2e ${(r * .7).toFixed(1)}px,#ffffff66 ${(r * .92).toFixed(1)}px,#fff0 ${r.toFixed(1)}px)`; }).join(',');
  l.classList.remove('go'); void l.offsetWidth; l.classList.add('go');
}

const closeUp = () => tab === 'surfista' || tab === 'prancha';
const auto = { steer: 0, brake: false };
function pilot(r) { // demonstração na tela inicial
  const goal = closeUp() ? 12.2 : 12 + Math.sin(time * 1.15) * 1.25, w = Math.max(-.95, Math.min(.95, (goal - r.q) * .75 + .14));
  auto.steer = Math.max(-1, Math.min(1, (w - r.th) * 2)); auto.brake = r.u > 15; return auto;
}

// ---------- pontos: entram na hora; a sequência só aumenta o multiplicador ----------
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, pick = a => a[Math.floor(Math.random() * a.length)];
const mult = () => Math.min(4, 1 + Math.max(0, combo.length - 1) * .5), multTxt = () => '×' + mult().toLocaleString('pt-BR');
const hype = t => { if (!playing) return; const h = $('hype'); h.textContent = t; h.classList.remove('go'); void h.offsetWidth; h.classList.add('go'); };
const saveBest = () => { if (playing && score > (best[spot.id] || 0)) { best[spot.id] = Math.round(score); store(); } };
function addScore(pts) { if (!heat || (!warming() && !room.over)) score += pts; }
function flyPoints(pts) { // o valor sai do nome da manobra e voa até o placar
  const pop = () => $('score').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.32)', color: '#ffd9a0' }, { transform: 'scale(1)' }], { duration: 340, easing: 'ease-out' });
  if (calm) return; const a = msg.getBoundingClientRect(), b = $('score').getBoundingClientRect(), f = el('div', 'fly', '+' + fmt(pts)); $('hud').append(f);
  const x0 = a.left + a.width / 2, y0 = a.top + 34, x1 = b.right - 40, y1 = b.top + 4;
  f.animate([{ transform: `translate(${x0}px,${y0}px) scale(.7)`, opacity: 0 }, { transform: `translate(${x0}px,${y0 + 6}px) scale(1.15)`, opacity: 1, offset: .22 }, { transform: `translate(${x0}px,${y0 + 6}px) scale(1)`, opacity: 1, offset: .42, easing: 'cubic-bezier(.5,0,.8,.5)' }, { transform: `translate(${x1}px,${y1}px) scale(.6)`, opacity: .3 }], { duration: 820 }).onfinish = () => { f.remove(); pop(); };
}
const CALLS = {
  strong: ['Que pancada!', 'Destruiu o lip!', 'Abriu o leque!', 'Só na pressão!', 'Jogou água no outside!'], air: ['Voou alto, brother!', 'Decolou!', 'Pousou na base!'], tube: ['Saiu seco!', 'Que canudo!', 'Tubão, moleque!', 'Botou pra dentro!'], sup: ['Já era, esquece!', 'É um pássaro? É um avião?', 'Sinistro!'], grab: ['Que grab!', 'Mão na borda, estilo puro!', 'Estilo de sobra!'], float: ['Passou por cima da espuma!', 'Surfou o lip!'], round: ['Linha clássica!', 'Fechou o oito!'], nose: ['Classe pura!', 'Dedinhos no bico!'],
  streak: { 3: 'Tá quebrando!', 5: 'Amassando a onda!', 7: 'Ninguém segura!', 10: 'Nota dez, juizada de pé!' },
};
function trick(t, r) {
  const rep = combo.slice(-3).filter(n => n === t.name).length; combo.push(t.name); comboT = COMBO; // repetir a mesma manobra vale menos
  const pts = Math.max(10, Math.round(t.pts / (1 + rep * .5) * mult() / 10) * 10); addScore(pts);
  say(t.name, combo.length > 1 ? multTxt() : '', t.strong); flyPoints(pts);
  const st = CALLS.streak[combo.length];
  if (st) hype(st); else if (/Superman/.test(t.name)) hype(pick(CALLS.sup)); else if (/Indy|Método|Double/.test(t.name)) hype(pick(CALLS.grab)); else if (/^Aéreo|Rotation|Alley/.test(t.name)) hype(pick(CALLS.air)); else if (t.name === 'Floater') hype(pick(CALLS.float)); else if (/^Tubo/.test(t.name)) hype(pick(CALLS.tube)); else if (/^Hang/.test(t.name)) hype(pick(CALLS.nose)); else if (/Roundhouse/.test(t.name)) hype(pick(CALLS.round)); else if (t.strong) hype(pick(CALLS.strong));
}
function milestones() { // comemora marcas redondas e recorde
  const old = best[spot.id] || 0; if (!beat && old > 0 && score > old) { beat = true; hype('Melhor queda da vida nesse pico!'); return; }
  const next = [2000, 5000, 10000, 20000, 35000, 50000, 75000, 100000][mark]; if (next && score >= next) { mark++; hype(`Passou dos ${next / 1000} mil!`); }
}
const REASON = { lip: ['Tomou o lip na cabeça', 'O lip te amassou'], foam: ['A espuma te engoliu', 'Ficou pra trás e tomou caldo'], spin: ['Voltou torto', 'Faltou giro'], nose: ['Escorregou do bico', 'Embicou o pranchão'] };
function onEvent(e, r) {
  if (e === 'launch') { spray.burst(r.pos, 8, 1.6, { x: -3, y: 2.4, z: -1 }); splash(.35); }
  if (e === 'float') { spray.burst(r.pos, 10, 1.4, { x: -4, y: 2, z: 1 }); splash(.4); }
  if (e === 'hit') { spray.blast(tmp.copy(r.pos).addScaledVector(r.fwd, -.5), Math.min(1.15, r.power * r.bd.water), { x: -4 - r.fwd.x * 2, z: 1.5 }, quality); splash(.25 + r.power * .75); shake = Math.max(shake, r.power * .4); }
  if (e === 'drop') splash(.4);
  if (e === 'splat') { wetLens(9); spray.burst(tmp.copy(r.pos).addScaledVector(r.fwd, -.8), 80, 3.4, { x: -6, y: 4.5, z: 2.5 }); shake = .5; splash(1); }
  if (e === 'land') { spray.burst(r.pos, 16, 1.6, { x: -4, y: 1.8, z: 1 }); shake = .2; splash(.6); }
  if (e === 'bottom') { splash(.12 + r.bt * .15); }
  if (e === 'trick') {
    const t = r.trick; if (/^Tubo/.test(t.name)) wetLens(14); else if (t.strong) wetLens(6); if (playing && (!heat || (!warming() && !room.over))) { trick(t, r); if (heat) room.sendTrick(t.name, t.pts); }
    if (/Snap|Rasgada|Cutback$/.test(t.name)) { spray.blast(tmp.copy(r.pos).addScaledVector(r.fwd, -.6), Math.min(1.15, t.power * r.bd.water), { x: -4.5 - r.fwd.x * 2.5, z: -r.fwd.z * 3 }, quality); splash(.25 + t.power * .75); shake = Math.max(shake, t.power * .36); }
  }
  if (e === 'fall') { spray.burst(r.pos, 26, 2.4, { x: -4, y: 2.6, z: 1 }); shake = .5; splash(.7); say('Vaca!', pick(REASON[r.why])); combo = []; saveBest(); }
}

function tick(dt, inp) {
  dt = Math.max(0, dt); if (!dt) return;
  time += dt; wave(dt); vb = sec.v * spot.speed * (8.6 + Math.sin(time * .23) * .9 + Math.sin(time * .61) * .5 + (playing ? Math.min(1.4, ride.time * .012) : 0)); scroll += vb * dt;
  shared.uTime.value = time % 2000; shared.uScroll.value.set(scroll % TILE, (time * FLOW) % TILE);
  const r = ride; r.step(dt, inp, vb); for (const e of [...r.events]) onEvent(e, r);
  if (playing) {
    if (combo.length && (comboT -= r.state === 'air' || r.state === 'float' || r.inTube ? 0 : dt) <= 0) { combo = []; saveBest(); }
    if (r.inTube && r.tube > .3) addScore(dt * r.tubeRate * mult()); // dentro do tubo o placar não para
    milestones();
  }
  if (r.state === 'fall' && r.t > 2.1) { r.reset(); trail.clear(); flash = .8; }

  surfer.group.visible = true; surfer.update(dt, r); wipeWater(surfer, dt); r.snap = false;
  shared.uCapC.value.set(surfer.mid.x, surfer.mid.y, surfer.mid.z, 1);
  tmp.copy(surfer.rag ? surfer.rag.f.normal : r.f.normal).multiplyScalar(.8); tmp.x += .24; tmp.y += .55; shared.uK.value.lerp(tmp.normalize(), camInit ? 1 : 1 - Math.exp(-dt * 9)).normalize(); // luz quase de frente para a parede: a sombra cai inteira logo abaixo da prancha
  trail.update(dt, vb, r.state === 'surf' ? { u: r.u - Math.cos(r.th) * .7, q: r.q - Math.sin(r.th) * .7 / r.f.len, w: .1 + Math.abs(r.turn) * .14 + r.slide * .1 } : null);
  if (r.state === 'surf') {
    // cavada e curva sem pressão deixam só um rastro leve da borda; o leque grande é da manobra de cima com pressão
    const sp = Math.max(.35, (r.v - 3) / 9), edge = Math.max(0, Math.abs(r.turn) - .15) + r.slide * 1.5, full = edge * sp * (1 + .45 * r.bt) * r.bd.water, x = Math.min(1, Math.max(0, (r.force() - .4) / .4)), force = Math.min(3, Math.min(.3, full) + (r.turn > 0 ? full * x * x * (3 - 2 * x) : 0));
    spray.carve(r.pos, r.fwd, surfer.R, r.up, r.turn, force, dt, quality);
  }
  if (r.duck && r.front > 0 && surfer.touch > .7) for (let n = spray.rate('hand', 55 * quality, dt); n-- > 0;) { const h = surfer.jp.wriL; spray.emit(h.x, h.y, h.z, -2 - Math.random() * 3, .6 + Math.random() * 2, .4 + Math.random() * 1.6, .04 + Math.random() * .14, .3 + Math.random() * .3, .8, 1.2, 9); } // a mão risca a parede
  if (r.duck && r.front < 0 && surfer.rub > .6) for (let n = spray.rate('coxa', 60 * quality, dt); n-- > 0;) { const h = surfer.jp[surfer.front > 0 ? 'hipL' : 'hipR'], g = surfer.F, w = r.f.normal; spray.emit(h.x - g.x * .1 - w.x * .1, h.y - g.y * .1 - w.y * .1, h.z - g.z * .1 - w.z * .1, -2 - Math.random() * 3, .5 + Math.random() * 1.8, .3 + Math.random() * 1.4, .04 + Math.random() * .14, .3 + Math.random() * .3, .8, 1.2, 9); } // de costas, a coxa risca a parede
  if (r.state === 'float' && !r.drop) for (let n = spray.rate('float', 70 * quality, dt); n-- > 0;) spray.emit(r.pos.x - .7, r.pos.y + .05, r.pos.z + (Math.random() - .5) * .5, -5, 1 + Math.random() * 2, (Math.random() - .3) * 3, .1 + Math.random() * .3, .6, .7, 1.8, 8);
  const fast = playing && !r.inTube && r.state === 'surf' ? ss(10, 18, r.v) : 0; // pingos passando do lado quando a prancha dispara
  if (fast && !calm) for (let n = spray.rate('fast', 70 * fast * quality, dt); n-- > 0;) spray.emit(r.pos.x + 3 + Math.random() * 9, Math.max(.3, r.pos.y + (Math.random() - .4) * 2.4), r.pos.z + .6 + Math.random() * 3.2, -vb - 5 - r.v * .5, .4 + Math.random(), .3, .03 + Math.random() * .05, .9, .55, .2, 3);
  if (r.state !== 'fall') { const f = spray.pierce(dt, surfer.board.position, surfer.F, surfer.R, surfer.bd.len * .92, quality); if (f) splash(.2 + f * .35); } // furou o lip, espirra
  ball.update(dt, playing ? r : null, cam, spray, quality);
  readSea(); spray.ambient(dt, quality); spray.update(dt); camera(dt); mix(r, !playing);
  flash = Math.max(0, flash - dt * 1.8); shake = Math.max(0, shake - dt);
}

// na tela inicial o surfista fica do lado livre da tela
function frameMenu() {
  const w = innerWidth, h = innerHeight; if (playing) return cam.clearViewOffset();
  if (w > h) cam.setViewOffset(w, h, w * (mirror() ? .2 : -.2), h * .03, w, h); else cam.setViewOffset(w, h, 0, h * .24, w, h);
}
function camera(dt) {
  const r = ride, narrow = Math.max(0, 1 - cam.aspect); let kp = 5.5, kl = 8, fov;
  if (!playing) {
    orbit += dt * .22; const close = closeUp(), deck = tab === 'prancha', a = Math.sin(orbit) * (deck ? .45 : close ? .75 : .2) + (close ? .1 : -.82), d = (deck ? 4.6 : close ? 4 : 8) * (1 + narrow * (deck ? 1.2 : .5));
    want.set(r.pos.x + Math.sin(a) * d, Math.max(1.1, r.pos.y + (deck ? 2.4 : close ? 1 : 1.7)), r.pos.z + Math.cos(a) * d); wl.copy(r.pos); wl.y += deck ? .45 : .75; kp = kl = 4; fov = 42;
  } else {
    const inT = r.inTube && r.tube > .25, was = tubeCam > .5;
    tubeCam += ((inT ? 1 : 0) - tubeCam) * (1 - Math.exp(-dt * (inT ? 3.2 : 4.5))); if (tubeCam > .5 !== was) flash = Math.max(flash, .45);
    const deep = ss(9, 1, r.u), back = 1 + narrow * .45;
    want.set(r.pos.x + (-6.4 + deep * 4.6) * back, Math.max(1.5, r.pos.y * .72 + 2.1), r.pos.z * .55 + 7.3 * back + deep * 1.6); wl.set(r.pos.x + 1.5 - deep * .5, r.pos.y * .8 + .75, r.pos.z - .5);
    if (tubeCam > .002) { const cu = Math.max(r.u - 4.1, -16.6), lip = point(cu, 8, tmp).z, wall = point(cu, 11.5, tmp).z; tmp.set(cu, H * .40, wall + (lip - wall) * .45); want.lerp(tmp, tubeCam); /* no meio do vão, seja o tubo largo ou apertado */ const side = Math.min(.85, narrow * 1.5); tmp.set(r.pos.x + 3 - side * 2.2, r.pos.y + .75, r.pos.z + .5 - side * .6); wl.lerp(tmp, tubeCam); /* tela em pé: olha mais para ele, para não cortar */ }
    const fast = ss(10, 20, r.v) * (1 - tubeCam); want.x -= .9 * fast; want.y -= .55 * fast; // disparou: a câmera fica para trás, desce e abre
    fov = 53 + narrow * 14 + Math.min(16, Math.max(0, r.v - 10) * 1.45) * (1 - narrow * .35) + tubeCam * 14;
  }
  if (H > 6 && playing) { const g = Math.min(1, (H - 6) / 8); want.x -= 5 * g; want.y += (r.pos.y * .2 + 1.6) * g; want.z += (r.pos.z * .4 + 8) * g; fov += 5 * g; } // onda gigante: a câmera abre para caber a parede
  camP.lerp(want, camInit ? 1 : 1 - Math.exp(-dt * kp)); lookP.lerp(wl, camInit ? 1 : 1 - Math.exp(-dt * kl));
  if (!playing || tubeCam < .3) for (let q = 13; q < 17; q += .5) { point(camP.x, q, tmp); if (tmp.z > camP.z) { camP.y = Math.max(camP.y, tmp.y + .8); break; } }
  cam.position.copy(camP);
  const sh = shake + (r.hang > .1 ? r.hang * .5 : 0) + (calm ? 0 : ball.k * ball.k * .22); if (sh) { cam.position.x += (Math.random() - .5) * sh * .3; cam.position.y += (Math.random() - .5) * sh * .3; }
  cam.fov += (fov - cam.fov) * (camInit ? 1 : 1 - Math.exp(-dt * 3)); camInit = false;
  cam.up.set(tubeCam * .05, 1, 0); cam.lookAt(lookP); cam.updateProjectionMatrix();
}

// água da vaca: pancada quando o corpo bate e espuma em volta enquanto ele rola
function wipeWater(s, dt) {
  const g = s.rag; if (!g) return;
  if (s.splash) { s.splash = 0; spray.burst(s.mid, Math.round(70 * (.4 + .6 * quality)), 2.4, { x: -2, y: 4.6, z: 1.5 }); if (s === surfer) splash(.9); }
  if (g.in && (g.foam = (g.foam || 0) + dt) > .06) { g.foam = 0; spray.burst(s.mid, 5, 1.1, { x: -1, y: 1.1, z: .5 }); }
}
function hud() {
  $('kmh').textContent = Math.round(ride.v * 3.6); $('rhythm').style.transform = `scaleX(${ride.rhythm.toFixed(3)})`; shown = score - shown < 1 ? score : shown + (score - shown) * .13; $('score').textContent = fmt(shown); $('left').style.transform = `scaleX(${combo.length ? Math.max(0, comboT / COMBO).toFixed(3) : 0})`;
  $('tube').classList.toggle('show', ride.inTube && ride.tube > .3); $('tube').classList.toggle('risk', ride.hang > .08 || ride.lipT > .04 || ball.k > .45); $('tubeT').textContent = ride.tube.toFixed(1).replace('.', ','); $('tubeM').textContent = '×' + (ride.tubeRate / 120).toFixed(1).replace('.', ',');
  const txt = combo.length > 1 ? combo.slice(-4).join(' + ') + '  ' + multTxt() : ''; if ($('combo').textContent !== txt) $('combo').textContent = txt;
  const nose = ride.noseT > 0 && ride.state === 'surf'; $('bal').classList.toggle('show', nose); if (nose) { const b = ride.bal * (mirror() ? -1 : 1); $('balM').style.transform = `translateX(${(b * 78).toFixed(1)}px)`; $('bal').classList.toggle('risk', Math.abs(b) > .6); $('balT').textContent = (ride.ten ? 'Hang Ten ' : 'Hang Five ') + ride.noseT.toFixed(1).replace('.', ',') + ' s'; }
  const gl = ride.state === 'air' ? 'Grab' : ride.inTube ? 'Em pé' : ride.bd.nose ? 'Bico' : 'Grab'; $('bGrab').classList.toggle('off', gl === 'Grab' && ride.state !== 'air'); if ($('bGrab').dataset.k !== gl + ride.state) { $('bGrab').dataset.k = gl + ride.state; $('bGrab').textContent = gl; $('bDown').textContent = ride.state === 'air' ? 'Slob' : 'Atrasar'; }
  $('hud').classList.toggle('ball', ball.k > .3); $('flash').style.opacity = flash;
}

// ---------- telas ----------
function start() { startAudio(); resetZoom(); body.classList.remove('ended'); playing = true; setPause(false); score = shown = 0; combo = []; mark = 0; beat = false; $('hype').classList.remove('go'); ride.reset(); trail.clear(); camInit = true; tubeCam = 0; flash = .7; msg.classList.remove('go'); body.classList.add('playing'); frameMenu(); document.activeElement?.blur(); }
function menu() { saveBest(); playing = heat = false; body.classList.remove('heat'); friends.forEach(f => f.hide()); setPause(false); body.classList.remove('playing'); camInit = true; tubeCam = 0; ride.reset(); trail.clear(); frameMenu(); spots(); $('play').focus(); }
function setPause(v) { paused = v; if (v) saveBest(); body.classList.toggle('paused', v); if (v) $('resume').focus(); }
$('play').onclick = () => !room.on ? start() : room.live ? enterHeat(false) : room.go(); $('resume').onclick = () => { setPause(false); document.activeElement?.blur(); }; $('pause').onclick = () => setPause(true); $('quit').onclick = () => { const h = heat; menu(); if (h) showTab('galera'); };
// ---------- guia de comandos: [manobra, no PC, no celular, dica]
const GUIDE = [
  ['Ler a onda', 'Fica de olho na parede lá na frente', 'Fica de olho na parede lá na frente', 'Se levantar e cavar, atrasa e entuba. Se abrir, solta as manobras. Se for fechar, acelera e passa a seção.'],
  ['Virar', '[←] [→]', 'Arrasta o polegar do lado esquerdo', 'Cava na base, sobe no lip e desce de novo: é isso que dá embalo.'],
  ['Atrasar pra entubar', 'Segura [↓]', 'Segura [Atrasar]', 'Segura a prancha e espera o lip te cobrir.'],
  ['Em pé no tubo', 'Dentro do tubo, segura [↑]', 'Dentro do tubo, segura [Em pé]', 'Vale mais, mas o lip pega mais fácil. Quanto mais fundo, mais pontos.'],
  ['Atrasar no tubo', 'Dentro do tubo, segura [↓]', 'Dentro do tubo, segura [Atrasar]', 'De front encosta a mão na parede, de back segura a borda. Te deixa mais fundo; solta antes de a espuma te pegar.'],
  ['Batida', 'Sobe reto e vira um pouco antes do lip', 'Sobe reto e vira um pouco antes do lip', 'A prancha passa do lip e volta de bico pra baixo.'],
  ['Rasgada', 'Crava a borda no alto da parede', 'Crava a borda no alto da parede', 'Vira antes de encostar no lip e joga água.'],
  ['Cutback Roundhouse (o 8)', 'Puxa a rasgada ou o cutback e continua segurando', 'Puxa a rasgada ou o cutback e continua segurando', 'Ele volta pra espuma, sobe pro lip de novo e vira na direção da onda. Soltou no meio, sai pela base.'],
  ['Hang Ten (só no longboard)', 'Na parede, segura [↑]', 'Na parede, segura [Bico]', 'Anda até o bico. Lá, vira pro lado contrário do marcador pra não cair. Solta pra voltar e ganhar os pontos.'],
  ['Floater', 'Só a direção', 'Só a direção', 'Chega no lip na diagonal, sem virar forte.'],
  ['Aéreo', 'Só a direção', 'Só a direção', 'Chega voando no lip e passa direto, ou vira só em cima dele. Na diagonal sai mais fácil.'],
  ['Full Rotation e Alley-oop', 'No ar, [←] ou [→]', 'No ar, arrasta o polegar', 'Alley-oop é girando pro lado da espuma. Solta a tempo de pousar reto.'],
  ['Indy', 'No ar, segura [↑]', 'No ar, segura [Grab]', 'Mão de trás na borda.'],
  ['Slob', 'No ar, segura [↓]', 'No ar, segura [Slob]', 'Mão da frente na borda, do lado dos dedos do pé.'],
  ['Double Grab', 'No ar, [↓] [↓] e segura, ou [↑] e [↓] juntos', 'No ar, dois toques no [Slob] e segura', 'As duas mãos na prancha.'],
  ['Superman', 'No ar, [↑] [↑] e segura', 'No ar, dois toques no [Grab] e segura', 'Esticado não dá pra girar.'],
  ['Pausar', '[Esc] ou [P]', 'Botão no canto de cima', ''],
];
let helpFrom = null;
function guide(touch) {
  document.querySelectorAll('#helpS [data-dev]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.dev === 'cel') === touch));
  $('helpL').replaceChildren(...GUIDE.map(([n, pc, cel, tip]) => { const li = el('li'), how = el('span'); for (const x of (touch ? cel : pc).split(/(\[[^\]]+\])/)) if (x) how.append(x[0] === '[' ? el('kbd', '', x.slice(1, -1)) : x); li.append(el('b', '', n), how); if (tip) li.append(el('small', '', tip)); return li; }));
}
function help(on) { body.classList.toggle('helping', on); if (on) { helpFrom = document.activeElement; guide(isTouch()); $('helpL').scrollTop = 0; $('helpX').focus(); } else helpFrom?.focus(); }
document.querySelectorAll('.helpB').forEach(b => b.onclick = () => help(true)); $('helpX').onclick = () => help(false);
document.querySelectorAll('#helpS [data-dev]').forEach(b => b.onclick = () => guide(b.dataset.dev === 'cel'));
addEventListener('keydown', e => { if (body.classList.contains('helping')) { if (e.code === 'Escape') help(false); return; } if ((e.code === 'Escape' || e.code === 'KeyP') && playing && !e.repeat) setPause(!paused); });
document.addEventListener('visibilitychange', () => { if (document.hidden && playing) setPause(true); });

function spots() {
  $('spots').replaceChildren(...SPOTS.map(s => {
    const b = el('button', 'spot'); b.setAttribute('aria-pressed', s === spot); b.append(el('strong', '', s.name), el('span', '', s.place), el('em', '', `${s.dir === 'esq' ? 'Esquerda' : 'Direita'}, ${s.size}. ${s.about}`));
    if (best[s.id]) b.append(el('i', '', 'Melhor queda: ' + fmt(best[s.id]))); b.disabled = room.on && (!room.host || room.live); b.onclick = () => { if (s !== spot) setSpot(s); room.set('spot', s.id); spots(); pickHud(); if (picking) { showTab('galera'); return $('pickB').focus(); } $('spots').querySelector('[aria-pressed=true]').focus(); }; return b;
  }));
}
function editor() {
  const row = (label, items, get, set) => { const r = el('div', 'row'), g = el('div', 'opts'); r.append(el('span', '', label)); items.forEach((it, i) => { const b = el('button', it.c != null ? 'sw' : 'seg', it.t); b.dataset.v = it.v ?? i; if (it.c != null) { b.style.background = it.c || ''; if (!it.c) b.classList.add('none'); b.setAttribute('aria-label', `${label} ${it.c ? 'cor ' + (i + 1) : 'sem'}`); } b.setAttribute('aria-pressed', get() === (it.v ?? i)); b.onclick = () => { set(it.v ?? i); applyLook(); g.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); }; g.append(b); }); r.append(g); return r; };
  const key = (k, label, items) => row(label, items, () => look[k], v => look[k] = v), sw = k => LOOKS[k].map((c, v) => ({ c, v }));
  const people = (label, ks) => row(label, ks.map(v => ({ t: CREW[v].name, v })), () => look.who, v => { keep(); Object.assign(look, looks[v] || preset(v)); editor(); $('editor').querySelector(`[data-v=${v}]`).focus(); });
  $('editor').replaceChildren(
    people('Tropa', Object.keys(CREW).filter(k => k !== 'homem' && k !== 'mulher')), people('Monta o teu', ['homem', 'mulher']), key('height', 'Altura', ['Baixo', 'Médio', 'Alto'].map((t, v) => ({ t: look.body === 'f' ? ['Baixa', 'Média', 'Alta'][v] : t }))),
    key('stance', 'Base', [{ t: 'Regular', v: 'regular' }, { t: 'Goofy', v: 'goofy' }]), key('skin', 'Pele', sw('skin')), key('hairStyle', 'Cabelo', HAIR), key('hair', 'Cor do cabelo', sw('hair')),
    key('tat', 'Tatuagem', ['Sem', 'Tribal', 'Blackwork'].map((t, v) => ({ t, v }))), key('shorts', 'Bermuda', sw('shorts')), key('top', 'Lycra', sw('top').filter(x => x.c || look.body !== 'f')));
  $('boards').replaceChildren(...Object.entries(BOARDS).map(([k, b]) => {
    const x = el('button', 'spot'), bars = el('div', 'bars'); x.setAttribute('aria-pressed', k === look.board); x.append(el('strong', '', b.name), el('span', '', b.size), el('em', '', b.about));
    BARS.forEach((n, i) => { const r = el('div', '', n), t = el('u'); t.style.setProperty('--n', b.bars[i]); r.setAttribute('aria-label', `${n}: ${b.bars[i]} de 5`); r.append(t); bars.append(r); }); x.append(bars);
    x.onclick = () => { look.board = k; applyLook(); $('boards').querySelectorAll('button').forEach(y => y.setAttribute('aria-pressed', y === x)); }; return x;
  }));
  const shp = home => Object.entries(SHAPERS).filter(([k, s]) => k && !!s.home === home).map(([v, s]) => ({ t: s.name, v }));
  const rows = [row('Da casa', shp(true), () => look.shaper, v => look.shaper = v), row('Famosos', shp(false), () => look.shaper, v => look.shaper = v), row('Outra', [{ t: 'Sem logo', v: '' }], () => look.shaper, v => look.shaper = v)];
  for (const r of rows) r.addEventListener('click', () => rows.forEach(o => o !== r && o.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === look.shaper))));
  $('shapers').replaceChildren(...rows, key('art', 'Desenho', [{ t: 'Lisa', v: 4 }, ...['Faixas', 'Diagonal', 'Sol', 'Xadrez'].map((t, v) => ({ t, v }))]), key('boardA', 'Cor da prancha', sw('boardA')), key('boardB', 'Cor do desenho', sw('boardB')));
}
function showTab(t) { tab = t; picking = false; body.classList.toggle('multi', t === 'galera'); document.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', x.dataset.tab === t)); document.querySelectorAll('.panel').forEach(p => p.hidden = p.id !== 'p-' + t); }
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => showTab(b.dataset.tab));

// ---------- bateria com a galera ----------
const warming = () => heat && room.left > room.dur, clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function cleanLook(l) { // visual que vem de outra pessoa: só aceita o que existe no editor
  const o = { ...DEFAULT }; if (!l || typeof l !== 'object') return o;
  for (const k of ['skin', 'hair', 'shorts', 'top', 'boardA', 'boardB']) if (Number.isInteger(l[k]) && LOOKS[k][l[k]] != null) o[k] = l[k];
  const has = (t, k) => typeof k === 'string' && Object.hasOwn(t, k);
  if (has(CREW, l.who)) o.who = l.who; if (has(BOARDS, l.board)) o.board = l.board; if (has(SHAPERS, l.shaper)) o.shaper = l.shaper; if (l.body === 'f') o.body = 'f'; if ([0, 1, 2].includes(l.height)) o.height = l.height; o.tat = [0, 1, 2].includes(l.tat) ? l.tat : CREW[o.who].look.tat || 0;
  if (HAIR.some(h => h.v === l.hairStyle)) o.hairStyle = l.hairStyle; if (o.body === 'f' && !o.top) o.top = 1;
  if ([0, 1, 2, 3, 4].includes(l.art)) o.art = l.art; if (l.stance === 'goofy') o.stance = 'goofy'; return o;
}
function enterHeat(fresh) {
  const s = SPOTS.find(x => x.id === room.spot); if (s && s !== spot) setSpot(s);
  const p = room.player(room.me), had = fresh ? 0 : p?.score || 0; start(); heat = true; count = 9; place = 0; score = shown = had; body.classList.add('heat'); feed.clear();
  ride.u += (p?.slot || 0) * 1.4; ride.place(); rankHud();
}
// ping em ms; se o aparelho da pessoa estiver penando, mostra os quadros por segundo no lugar
function signal(x, id, full) {
  const s = room.net.get(id), ping = s?.[1] ?? -1, fps = s?.[2] || 0, slow = fps > 0 && fps < 35, p = id === 'h' ? 'host' : ping < 0 ? '' : ping + ' ms';
  x.textContent = !s ? '' : full ? [p, fps && fps + ' fps'].filter(Boolean).join(', ') : slow ? fps + ' fps' : p; x.className = 'net' + (slow || ping > 150 ? ' bad' : ''); return x;
}
function rankHud() {
  if (!heat) return; const now = performance.now(), list = room.players.map(p => ({ ...p, score: p.id === room.me ? score : p.score })).sort((a, b) => b.score - a.score || a.slot - b.slot);
  $('rank').replaceChildren(...list.map((p, i) => { const li = el('li', p.id === room.me ? 'me' : ''), f = feed.get(p.id); const who = el('span', '', p.n); who.append(el('i', '', f && f.t > now ? f.x : '')); li.append(el('b', '', i + 1), who, signal(el('small'), p.id), el('em', '', fmt(p.score))); return li; }));
  const left = Math.min(room.dur, room.left); $('clock').textContent = room.free ? 'Livre' : clock(Math.ceil(left)); $('clock').classList.toggle('hot', !room.free && left <= 10);
  const mine = list.findIndex(p => p.id === room.me), n = Math.ceil(room.left - room.dur);
  if (n > 0) { if (n < count && n <= 3) { count = n; hype(String(n)); } return; }
  if (count > 0) { count = 0; hype('Valendo!'); } else if (room.free) { } else if (left <= 10 && count === 0) { count = -1; hype('Últimos 10 segundos!'); } else if (left <= 0 && count === -1) { count = -2; hype('Acabou!'); }
  if (list[0].score > 0 && mine !== place && count === 0) { if (mine < place && score > 0) hype(mine ? `Passou ${list[mine + 1].n}!` : 'Você tá na ponta!'); else if (mine > place) hype(`${list[mine - 1].n} te passou!`); } place = mine;
}
function showEnd(rank) {
  const mine = playing && heat; if (mine) menu(); if (!room.players.some(p => p.id === room.me)) return;
  const top = rank[0], draw = rank.length > 1 && top[1] === rank[1][1]; showTab('galera'); body.classList.add('ended');
  $('endT').textContent = draw ? 'Empatou!' : top[0] === room.me ? 'Você levou essa!' : `${room.player(top[0])?.n || 'Alguém'} levou essa!`;
  $('endL').replaceChildren(...rank.map(([id, s], i) => { const li = el('li', id === room.me ? 'me' : ''); li.append(el('b', '', i + 1), el('span', '', room.player(id)?.n || 'Saiu'), el('em', '', fmt(s))); return li; }));
  $('again').hidden = !room.host; $('endW').hidden = room.host; (room.host ? $('again') : $('endX')).focus();
}
document.querySelectorAll('.finish').forEach(b => b.onclick = () => room.finish());
$('again').onclick = () => room.go(); $('endX').onclick = () => body.classList.remove('ended');
function syncFriends() {
  const ids = new Set(room.players.map(p => p.id));
  for (const [id, f] of friends) if (id === room.me || !ids.has(id)) { f.remove(); friends.delete(id); }
  for (const p of room.players) if (p.id !== room.me) { const f = friends.get(p.id); if (!f) { const nf = new Friend(scene, $('tags'), p); friends.set(p.id, nf); renderer.compile(nf.surfer.group, cam, scene); } else f.set(p); }
}
let picking = false; // veio do "Trocar" da aba Multiplayer: depois de escolher o pico, volta para ela
function pickHud() { $('pickN').textContent = spot.name; $('pickP').textContent = `${spot.place}. ${spot.dir === 'esq' ? 'Esquerda' : 'Direita'}, ${spot.size}`; $('pickB').hidden = room.on && (!room.host || room.live); }
$('pickB').onclick = () => { showTab('pico'); picking = true; $('spots').querySelector('[aria-pressed=true]')?.focus(); };
// ---------- som da sala: o host é o DJ; cada um pode fechar ou botar o seu
let follow = true, heard = ''; const isTouch = () => body.classList.contains('touch');
function songHud() {
  const guest = room.on && !room.host;
  if (guest && room.song !== heard) { heard = room.song; if (follow) { if (!heard) music.stop(); else if (music.now !== heard) music.play(heard); } }
  const s = room.song, along = follow && music.now === s; $('songRow').hidden = guest && !s;
  $('songT').textContent = !s ? 'Sala sem som' : (guest ? 'Som do host: ' : 'Som da sala: ') + music.title(s);
  $('songB').textContent = guest ? 'Ouvir junto' : s ? 'Trocar som' : 'Escolher som'; $('songB').hidden = guest && along;
  $('songN').textContent = !room.on ? '' : guest ? 'O som que você botar aqui toca só pra você.' : 'Você é o host: o som que botar aqui toca pra sala toda.';
  $('dockX').textContent = room.host && s ? 'Tirar o som da sala' : 'Tirar o som';
}
function putSong(url) { if (!music.play(url)) return false; follow = false; if (room.host) room.setSong(music.now); songHud(); return true; }
$('songB').onclick = () => { if (room.host) return showTab('musica'); follow = true; music.play(room.song); songHud(); };
function galera() {
  songHud(); syncFriends(); $('out').hidden = room.on; $('in').hidden = !room.on;
  const b = $('play'); b.disabled = room.on && !room.host && !room.live; b.textContent = !room.on ? 'Bora dropar' : room.live ? (room.player(room.me)?.score ? 'Voltar pra bateria' : 'Entrar na bateria') : room.host ? (room.players.length > 1 ? 'Começar pra todo mundo' : 'Começar sozinho') : 'Esperando começar';
  body.classList.toggle('inRoom', room.on); if (room.on) body.classList.remove('invite');
  if (!room.on) { body.classList.remove('dono'); pickHud(); return spots(); } const s = SPOTS.find(x => x.id === room.spot); if (s && s !== spot && !playing) setSpot(s); spots(); pickHud();
  $('code').textContent = room.code; $('linkT').value = link(); $('where').textContent = room.free ? 'Bateria de tempo livre' : `Bateria de ${room.dur / 60} minutos`;
  const n = room.players.length, boss = room.player('h')?.n || 'quem criou a sala';
  $('waitT').textContent = room.live ? 'A bateria tá rolando. Entra aí!' : room.host ? (n > 1 ? 'Quando a galera toda estiver aqui, solta a bateria.' : 'Manda o link e espera a galera aparecer aqui.') : `${boss} vai soltar a bateria. Começa pra todo mundo junto.`;
  $('who').replaceChildren(...room.players.map(p => { const li = el('li'), dot = el('u'); dot.style.background = LOOKS.shorts[p.look.shorts]; li.append(dot, el('span', '', p.n)); if (p.id === room.me) li.append(el('i', '', 'você')); else if (p.id === 'h') li.append(el('i', '', 'criou a sala')); const s = el('small'); s.dataset.id = p.id; li.append(signal(s, p.id, true)); return li; }), ...(n < MAX ? [el('li', 'free', n === MAX - 1 ? '1 vaga' : `${MAX - n} vagas`)] : []));
  $('times').hidden = !room.host; $('times').replaceChildren(...TIMES.map(t => { const x = el('button', 'seg', t ? t / 60 + ' min' : 'Livre'); x.setAttribute('aria-pressed', t === room.dur); x.disabled = room.live; x.onclick = () => room.set('dur', t); return x; }));
  body.classList.toggle('dono', room.host && room.live); $('local').hidden = !/^(localhost|127\.|\[::1)/.test(location.hostname);
}
const status = t => $('netMsg').textContent = t || '', link = () => location.origin + location.pathname + '?sala=' + room.code;
async function enterRoom(fn, wait) {
  nick = cleanName($(body.classList.contains('invite') ? 'nick2' : 'nick').value); if (!nick) { status('Bota teu nome ou apelido primeiro.'); return $(body.classList.contains('invite') ? 'nick2' : 'nick').focus(); }
  $('nick').value = $('nick2').value = nick; store(); startAudio(); score = shown = 0; follow = !isTouch(); heard = ''; await connecting(fn, wait); // no celular o player cobre parte da onda: só abre se a pessoa quiser
  if (room.host) room.setSong(music.now);
}
async function connecting(fn, wait) {
  status(wait); body.classList.add('busy'); const bs = document.querySelectorAll('#out button, #enter'); bs.forEach(b => b.disabled = true);
  try { await fn(); status(''); } catch (e) { if (e.key !== 'cancel') status(e.message); } bs.forEach(b => b.disabled = false); body.classList.remove('busy');
}
const holdOn = () => status('Quem criou a sala precisa estar com o jogo aberto na tela. Deixa aberto aqui que tu entra sozinho assim que a pessoa voltar...');
function comeBack(code) { if (heat) menu(); showTab('galera'); connecting(() => room.join(code, nick, { ...look }, () => status('Tentando voltar pra sala...')), 'A conexão caiu. Voltando pra sala...'); }
let invited = '';
$('nick').value = $('nick2').value = nick; $('make').onclick = () => enterRoom(() => room.create(nick, { ...look }, spot.id), 'Abrindo a sala...');
$('joinF').onsubmit = e => { e.preventDefault(); const c = cleanCode($('codeIn').value); if (c.length < 6) return status('O código tem 6 letras e números.'); enterRoom(() => room.join(c, nick, { ...look }), 'Entrando na sala...'); };
$('inviteF').onsubmit = e => { e.preventDefault(); enterRoom(() => room.join(invited, nick, { ...look }, holdOn), 'Entrando na sala...'); };
$('alone').onclick = () => { room.leave(); body.classList.remove('invite'); history.replaceState(null, '', location.pathname); status(''); showTab('pico'); };
// Copiar o link: tenta de dois jeitos e sempre diz o que aconteceu. Se o navegador bloquear, o link está à vista para copiar na mão.
async function copyLink() {
  const box = $('linkT'), b = $('share'); let ok = false;
  try { await Promise.race([navigator.clipboard.writeText(link()), new Promise((_, no) => setTimeout(no, 700))]); ok = true; } catch { }
  if (!ok) { box.focus(); box.setSelectionRange(0, 999); try { ok = document.execCommand('copy'); } catch { } }
  b.textContent = ok ? 'Link copiado' : 'Copia o link aí embaixo'; clearTimeout(copyLink.t); copyLink.t = setTimeout(() => b.textContent = 'Chamar a galera', 2500);
}
$('share').onclick = async () => {
  if (input.touch && navigator.share) try { return await navigator.share({ title: document.title, text: 'Bora cair numa bateria?', url: link() }); } catch (e) { if (e.name === 'AbortError') return; } // fechou a janelinha: tudo certo; outro erro: copia
  copyLink();
};
$('linkT').onclick = copyLink;
$('leave').onclick = () => { if (location.search) history.replaceState(null, '', location.pathname); room.leave(); };
let beats = 0; setInterval(() => { if (room.on && (room.live || ++beats % 20 === 0)) room.sendState(pack(ride, score, !playing || paused)); }, STEP);
setInterval(() => { room.measure(); if (room.on && !playing) document.querySelectorAll('#who [data-id]').forEach(x => signal(x, x.dataset.id, true)); }, 1000);
setInterval(rankHud, 200);

$('presets').replaceChildren(...music.PRESETS.map(p => { const b = el('button', 'seg', p.name); b.onclick = () => { $('ytErr').textContent = ''; putSong(p.url); }; return b; }));
$('yt').onsubmit = e => { e.preventDefault(); $('ytErr').textContent = putSong($('ytUrl').value.trim()) ? '' : 'Esse link não rolou. Cola um vídeo ou playlist do YouTube.'; };
$('dockX').onclick = () => { music.stop(); follow = false; if (room.host) room.setSong(''); songHud(); };
const snd = v => { setSound(v); document.querySelectorAll('.snd').forEach(b => { b.textContent = v ? 'Barulho do mar: ligado' : 'Barulho do mar: desligado'; b.setAttribute('aria-pressed', v); }); };
document.querySelectorAll('.snd').forEach(b => b.onclick = () => { snd(!sound.on); store(); }); snd(save.sound !== false);

body.classList.toggle('touch', input.touch); addEventListener('pointerdown', e => { if (e.pointerType === 'touch') body.classList.add('touch'); });
initTouch($('zone'), $('knob'), $('bDown'), $('bGrab'));
setSpot(spot); spots(); editor(); addEventListener('resize', resize); resize();

let last = performance.now();
renderer.setAnimationLoop(now => {
  const ms = Math.max(0, now - last); if (half && ms < per * 1.5) return; last = now; frames++; if (window.__hold) return;
  if (!paused) { const dt = Math.min(.034, ms / 1000), mine = playing && (!heat || (!warming() && !room.over)), inp = mine ? readInput(dt) : pilot(ride); if (mine && mirror()) inp.steer *= -1; tick(dt, inp); hud(); adapt(ms); }
  const fr = shared.uFr.value; let nf = 0;
  if (heat && friends.size) { cam.updateMatrixWorld(); for (const p of room.players) { const f = friends.get(p.id); if (f) { f.surfer.front = frontOf(p.look); f.update(Math.min(.05, ms / 1000), ride.pos, cam, mirror(), innerWidth, innerHeight, spray, quality); wipeWater(f.surfer, Math.min(.05, ms / 1000)); if (nf < 5 && f.surfer.group.visible) fr[nf++].set(f.s.pos.x, f.s.pos.y, f.s.pos.z, f.s.air > .3 ? 0 : f.alpha); } } }
  while (nf < 5) fr[nf++].w = 0;
  renderer.render(scene, cam);
});
galera(); { const c = cleanCode(new URLSearchParams(location.search).get('sala')); if (c.length === 6) { invited = c; showTab('galera'); body.classList.add('invite'); $('inviteC').textContent = c; } }
{ const g = renderer.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'), name = x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : '';
  if (/swiftshader|basic render|llvmpipe|software/i.test(name)) $('warn').textContent = 'Seu navegador tá sem aceleração de vídeo e o jogo vai travar. Liga a opção "Usar aceleração gráfica" nas configurações dele, em Sistema, e abre de novo.'; }
// usado só nos testes
window.__surf = { road: v => { road = v; wave(0); }, room, friends, rankHud, ride, tick, hud, pilot, renderer, cam, scene, surfer, start, menu, setSpot, SPOTS, look, applyLook, music, render: () => renderer.render(scene, cam), ball, adapt, stats: () => ({ per, half, lax, cap, ema, pr, quality, vb, score, combo: combo.join('+'), tris: renderer.info.render.triangles }) };
