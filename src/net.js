// Sala da bateria. Quem cria a sala é o centro: todos se ligam a ele e ele repassa as mensagens.
// O servidor público do PeerJS só apresenta um navegador ao outro; o jogo em si vai direto entre eles.
import { clean as cleanSong } from './music.js';
const LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js', SRI = 'sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu';
const PRE = 'surf-bateria-', ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', LEN = 6;
export const MAX = 6, WARM = 3.2, TIMES = [120, 180, 300, 0]; // 0 = tempo livre

const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] }, sleep = ms => new Promise(r => setTimeout(r, ms));
const newCode = () => [...crypto.getRandomValues(new Uint8Array(LEN))].map(n => ABC[n % ABC.length]).join('');
export const cleanCode = t => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, LEN);
export const cleanName = t => String(t || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14);
const num = (x, a, b, d = 0) => Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : d;
// o que chega dos outros nunca é usado sem conferir
const cleanState = d => Array.isArray(d) && d.length === 18 && d.every(Number.isFinite) ? d : null;

// Canal rápido, só para posições: se um pacote se perde, segue para o próximo em vez de parar tudo esperando.
const fastLane = (c, on) => {
  try {
    const d = c.peerConnection.createDataChannel('pos', { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 });
    d.onmessage = e => { if (typeof e.data !== 'string' || e.data.length > 2000) return; let m; try { m = JSON.parse(e.data); } catch { return; } on(m); }; return d;
  } catch { return null; }
};
const put = (c, d, m) => { if (d?.readyState === 'open') { if (d.bufferedAmount < 8000) d.send(JSON.stringify(m)); } else if (c?.open) c.send(m); };

let lib;
const load = () => window.Peer ? Promise.resolve() : lib ??= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = LIB; s.integrity = SRI; s.crossOrigin = 'anonymous'; s.onload = ok;
  s.onerror = e => { e.stopPropagation?.(); lib = null; s.remove(); no(new Error('network')); }; document.head.append(s);
});
const WHY = {
  'peer-unavailable': 'Essa sala não existe ou já fechou. Confere o código.', full: `A sala tá cheia: cabem ${MAX} na mesma onda.`, timeout: 'A sala existe, mas a tua internet ou a de quem criou não deixou conectar. Troca do Wi-Fi pro 4G (ou o contrário) e tenta de novo.',
  closed: 'Quem criou a sala saiu, e ela fechou.', 'browser-incompatible': 'Esse navegador não abre salas. Tenta no Chrome, Edge ou Safari atualizado.',
};
const fail = k => Object.assign(new Error(why(k)), { key: k });
const why = k => WHY[k] || 'Não deu pra conectar. Dá uma olhada na internet e tenta de novo.';

export class Room {
  // on: { change, go(left), state(id, d), trick(id, name, pts), end(rank), closed(texto) }
  constructor(on, cleanLook) { this.cb = on; this.cleanLook = cleanLook; this.key = newCode() + newCode(); this.clear();
    // no celular, trocar de app derruba a ligação com o servidor: ao voltar, religa na hora
    document.addEventListener('visibilitychange', () => { const p = this.peer; if (!document.hidden && p?.disconnected && !p.destroyed) p.reconnect(); }); }
  clear() { Object.assign(this, { on: false, host: false, code: '', me: '', players: [], spot: '', song: '', dur: TIMES[1], live: false, endAt: 0, t0: 0, peer: null, hub: null, lane: null, net: new Map(), links: new Map() }); }
  get left() { return this.live ? Math.max(0, (this.endAt - performance.now()) / 1000) : 0; }
  get gone() { return (performance.now() - this.t0) / 1000; } // segundos desde a largada: é o relógio da onda, igual para todos
  get free() { return !this.dur; }
  get over() { return this.live && !this.free && this.left <= 0; }
  player(id) { return this.players.find(p => p.id === id); }

  async create(name, look, spot) {
    await this.open(async turn => {
      for (let i = 0; ; i++) {
        const code = newCode();
        try { this.peer = await this.connect(turn, PRE + code); this.code = code; break; } catch (e) { if (e.message !== 'unavailable-id' || i > 4) throw e; }
      }
      Object.assign(this, { on: true, host: true, me: 'h', spot, players: [{ id: 'h', n: name, look, slot: 0, score: 0 }] });
      this.peer.on('connection', c => this.accept(c));
    });
  }
  // wait: chamado enquanto a sala não responde (ex.: quem criou trocou de app no celular); sem ele, desiste na primeira. Insiste uns 4 minutos, que é o tempo de quem criou mandar o link e voltar pro jogo
  async join(code, name, look, wait) {
    for (let i = 0; ; i++) {
      try { return await this.open(turn => this.dial(turn, code, name, look)); }
      catch (e) { if (!wait || i >= (e.key === 'timeout' ? 8 : 80) || !['peer-unavailable', 'timeout', 'network', 'disconnected', 'server-error', 'socket-error', 'socket-closed', 'closed'].includes(e.key)) throw e; }
      const turn = this.turn = {}; wait(); await sleep(2500); if (this.turn !== turn) throw fail('cancel');
    }
  }
  async dial(turn, code, name, look) {
    this.peer = await this.connect(turn);
    await new Promise((ok, no) => {
      const c = this.hub = this.peer.connect(PRE + code, { reliable: true, serialization: 'json' }), late = setTimeout(() => no(new Error('timeout')), 15000), stop = k => { clearTimeout(late); no(new Error(k)); };
      this.peer.on('error', e => stop(e.type));
      let lane = null;
      const hear = m => {
        if (!m || typeof m !== 'object' || this.hub !== c) return;
        if (m.t === 'p') return put(c, this.lane, { t: 'q', s: m.s, f: this.cb.fps() }); // responde ao ping de quem criou
        if (m.t === 'full') return stop('full');
        if (m.t === 'bye') return this.on ? this.leave(WHY.closed) : stop('closed');
        if (m.t === 'room' && !this.on) { clearTimeout(late); Object.assign(this, { on: true, host: false, code, lane: m.f ? lane : null }); this.hear(m); return ok(); }
        if (this.on) this.hear(m);
      };
      c.on('data', hear); c.on('open', () => { lane = fastLane(c, hear); c.send({ t: 'hi', n: name, l: look, k: this.key, f: lane ? 1 : 0 }); });
      c.on('close', () => { stop('closed'); if (this.on && this.hub === c) { this.leave(); this.cb.lost(code); } }); // caiu sem querer: tenta voltar
    });
  }
  async open(fn) {
    if (this.on) this.leave(); else { this.peer?.destroy(); this.clear(); } const turn = this.turn = {};
    try { await load(); await fn(turn); this.cb.change(); } catch (e) { if (this.turn !== turn) throw fail('cancel'); this.peer?.destroy(); this.clear(); throw fail(e.message); }
  }
  connect(turn, id) {
    return new Promise((ok, no) => {
      const o = { config: ICE }, p = id ? new window.Peer(id, o) : new window.Peer(o); let ready = false;
      const late = setTimeout(() => { p.destroy(); no(new Error('network')); }, 12000);
      p.on('open', () => { if (ready) return; ready = true; clearTimeout(late); if (this.turn !== turn) { p.destroy(); return no(new Error('cancel')); } ok(p); });
      p.on('error', e => { if (ready) return; clearTimeout(late); p.destroy(); no(new Error(e.type)); }); // depois de aberta, um erro passageiro não derruba a sala
      p.on('disconnected', () => { if (!p.destroyed) setTimeout(() => { if (!p.destroyed && p.disconnected) p.reconnect(); }, 2000); });
    });
  }
  leave(text) {
    const was = this.on, p = this.peer, bye = this.host && this.links.size; if (bye) this.cast({ t: 'bye' });
    clearInterval(this.beat); this.beat = null; clearTimeout(this.endT); this.turn = null; this.clear(); if (bye) setTimeout(() => p?.destroy(), 300); else p?.destroy();
    if (was) { this.cb.closed(text || ''); this.cb.change(); }
  }

  // ---------- lado de quem criou ----------
  accept(c) {
    let id = null; const seen = () => { if (id && this.links.has(id)) this.links.get(id).at = performance.now(); };
    const hear = m => {
      if (!m || typeof m !== 'object' || !this.on) return; seen();
      if (m.t === 'hi' && !id) {
        const k = String(m.k || ''), old = k && [...this.links].find(([, l]) => l.k === k); let had = 0; // é a mesma pessoa voltando: troca a ligação e mantém os pontos
        if (old) { had = this.player(old[0])?.score || 0; this.drop(old[0]); old[1].c.close(); }
        if (this.players.length >= MAX) { c.send({ t: 'full' }); return void setTimeout(() => c.close(), 500); }
        let slot = 1; while (this.players.some(p => p.slot === slot)) slot++;
        id = 'g' + slot + '-' + newCode(); this.links.set(id, { c, k, d: m.f ? fastLane(c, hear) : null, at: performance.now() });
        this.players.push({ id, n: cleanName(m.n) || 'Sem nome', look: this.cleanLook(m.l), slot, score: had }); this.sync(); if (!old) this.cb.joined(this.player(id).n);
      } else if (!id || !this.links.has(id)) return;
      else if (m.t === 's') { const d = cleanState(m.d); if (d) { this.state(id, d); this.cast({ t: 's', id, d }, id, true); } }
      else if (m.t === 'q') { const l = this.links.get(id), ms = num(performance.now() - m.s, 0, 9999); l.ping = l.ping == null ? ms : l.ping + (ms - l.ping) * .35; l.fps = Math.round(num(m.f, 0, 999)); }
      else if (m.t === 'trick') { const k = { t: 'trick', id, n: String(m.n).slice(0, 40), p: Math.round(num(m.p, 0, 99999)) }; this.cb.trick(id, k.n, k.p); this.cast(k, id); }
      else if (m.t === 'look') { this.player(id).look = this.cleanLook(m.l); this.sync(); }
    }; c.on('data', hear);
    const bye = () => { if (id && this.drop(id) && this.on) this.sync(); };
    c.on('close', bye); c.on('error', bye); let last = performance.now();
    this.beat ||= setInterval(() => {
      const now = performance.now(), slept = now - last > 8000; last = now;
      for (const [k, l] of this.links) if (slept) l.at = now; else if (now - l.at > 25000) { this.drop(k); l.c.close(); this.sync(); } // se quem dormiu fui eu, não tira ninguém
    }, 3000);
  }
  // a cada segundo mede o ping de cada um e conta para todos
  measure() {
    if (!this.host || !this.links.size) return; const l = [['h', 0, this.cb.fps()], ...[...this.links].map(([id, x]) => [id, x.ping == null ? -1 : Math.round(x.ping), x.fps || 0])];
    this.net = new Map(l.map(x => [x[0], x])); this.cast({ t: 'net', l }, null, true); this.cast({ t: 'p', s: performance.now() }, null, true);
  }
  drop(id) { this.players = this.players.filter(p => p.id !== id); return this.links.delete(id); }
  cast(m, except, quick) { for (const [id, l] of this.links) if (id !== except && l.c.open) quick ? put(l.c, l.d, m) : l.c.send(m); }
  sync() {
    const players = this.players.map(({ id, n, look, slot, score }) => ({ id, n, look, slot, score }));
    for (const [id, l] of this.links) if (l.c.open) l.c.send({ t: 'room', f: l.d ? 1 : 0, me: id, spot: this.spot, song: this.song, dur: this.dur, live: this.live, left: this.left, gone: this.gone, players });
    this.cb.change();
  }
  set(k, v) { if (this.host && !this.live) { this[k] = v; this.sync(); } }
  setSong(url) { if (this.host && this.song !== url) { this.song = url; this.sync(); } } // pode trocar até no meio da bateria
  go() {
    if (!this.host || this.live) return; const left = this.dur + WARM;
    for (const p of this.players) p.score = 0; this.live = true; this.endAt = performance.now() + left * 1000; this.t0 = performance.now();
    this.cast({ t: 'go', left, spot: this.spot }); this.cb.go(true); this.cb.change();
    if (!this.free) this.endT = setTimeout(() => this.finish(), left * 1000 + 800); // espera um instante para chegarem os últimos pontos
  }
  finish() { // fim do tempo, ou quem criou a sala encerrou
    if (!this.host || !this.live) return; clearTimeout(this.endT);
    const rank = this.players.map(p => [p.id, p.score]).sort((a, b) => b[1] - a[1]); this.live = false; this.cast({ t: 'end', rank }); this.cb.end(rank); this.sync();
  }

  // ---------- lado de quem entrou ----------
  hear(m) {
    if (m.t === 's') { const d = cleanState(m.d); if (d) this.state(m.id, d); }
    else if (m.t === 'net' && Array.isArray(m.l)) this.net = new Map(m.l.slice(0, MAX).filter(x => Array.isArray(x)).map(x => [String(x[0]), [x[0], num(x[1], -1, 9999), num(x[2], 0, 999)]]));
    else if (m.t === 'trick') this.cb.trick(m.id, String(m.n).slice(0, 40), num(m.p, 0, 99999));
    else if (m.t === 'go') { this.live = true; this.spot = String(m.spot); this.endAt = performance.now() + num(m.left, 0, 400) * 1000; this.t0 = performance.now(); for (const p of this.players) p.score = 0; this.cb.change(); this.cb.go(true); }
    else if (m.t === 'end' && Array.isArray(m.rank)) { this.live = false; this.cb.end(m.rank.filter(r => Array.isArray(r) && this.player(r[0])).map(r => [r[0], num(r[1], 0, 1e7)])); this.cb.change(); }
    else if (m.t === 'room' && Array.isArray(m.players)) {
      this.me = String(m.me); this.spot = String(m.spot); this.song = cleanSong(m.song); this.dur = num(m.dur, 0, 600, 180);
      this.players = m.players.slice(0, MAX).map(p => ({ id: String(p.id), n: cleanName(p.n) || 'Sem nome', look: this.cleanLook(p.look), slot: num(p.slot, 0, MAX), score: num(p.score, 0, 1e7) }));
      const fresh = m.live && !this.live; this.live = !!m.live; if (fresh) { this.endAt = performance.now() + num(m.left, 0, 400) * 1000; this.t0 = performance.now() - num(m.gone, 0, 1e6, 0) * 1000; }
      this.cb.change();
    }
  }

  // ---------- dos dois lados ----------
  state(id, d) { const p = this.player(id); if (!p || id === this.me || d[0] < p.ts) return; p.ts = d[0]; p.score = num(d[17], 0, 1e7); this.cb.state(id, d); }
  send(m) { if (!this.on) return; if (this.host) this.cast({ ...m, id: this.me }); else if (this.hub?.open) this.hub.send(m); }
  sendState(d) { const p = this.player(this.me); if (p) p.score = d[17]; if (this.host) this.cast({ t: 's', d, id: this.me }, null, true); else if (this.on) put(this.hub, this.lane, { t: 's', d }); }
  sendTrick(n, p) { this.send({ t: 'trick', n, p }); }
  sendLook(l) { const p = this.player(this.me); if (!p) return; p.look = { ...l }; if (this.host) this.sync(); else this.send({ t: 'look', l }); }
}
