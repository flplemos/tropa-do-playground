// Sala da bateria. Quem cria a sala é o centro: todos se ligam a ele e ele repassa as mensagens.
// O servidor público do PeerJS só apresenta um navegador ao outro; o jogo em si vai direto entre eles.
const LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js', SRI = 'sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu';
const PRE = 'surf-bateria-', ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', LEN = 6;
export const MAX = 6, WARM = 3.2, TIMES = [120, 180, 300, 0]; // 0 = tempo livre

const newCode = () => [...crypto.getRandomValues(new Uint8Array(LEN))].map(n => ABC[n % ABC.length]).join('');
export const cleanCode = t => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, LEN);
export const cleanName = t => String(t || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14);
const num = (x, a, b, d = 0) => Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : d;
// o que chega dos outros nunca é usado sem conferir
const cleanState = d => Array.isArray(d) && d.length === 18 && d.every(Number.isFinite) ? d : null;

let lib;
const load = () => window.Peer ? Promise.resolve() : lib ??= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = LIB; s.integrity = SRI; s.crossOrigin = 'anonymous'; s.onload = ok;
  s.onerror = e => { e.stopPropagation?.(); lib = null; s.remove(); no(new Error('network')); }; document.head.append(s);
});
const WHY = {
  'peer-unavailable': 'Essa sala não existe ou já fechou. Confere o código.', full: `A sala tá cheia: cabem ${MAX} na mesma onda.`, timeout: 'Não deu pra conectar com a sala. Tenta de novo ou troca de internet.',
  closed: 'A sala fechou: quem criou saiu ou caiu a conexão.', 'browser-incompatible': 'Esse navegador não abre salas. Tenta no Chrome, Edge ou Safari atualizado.',
};
const why = k => WHY[k] || 'Não deu pra conectar. Dá uma olhada na internet e tenta de novo.';

export class Room {
  // on: { change, go(left), state(id, d), trick(id, name, pts), end(rank), closed(texto) }
  constructor(on, cleanLook) { this.cb = on; this.cleanLook = cleanLook; this.clear(); }
  clear() { Object.assign(this, { on: false, host: false, code: '', me: '', players: [], spot: '', dur: TIMES[1], live: false, endAt: 0, peer: null, hub: null, links: new Map() }); }
  get left() { return this.live ? Math.max(0, (this.endAt - performance.now()) / 1000) : 0; }
  get free() { return !this.dur; }
  get over() { return this.live && !this.free && this.left <= 0; }
  player(id) { return this.players.find(p => p.id === id); }

  async create(name, look, spot) {
    await this.open(name, look, async () => {
      for (let i = 0; ; i++) {
        const code = newCode();
        try { this.peer = await this.connect(PRE + code); this.code = code; break; } catch (e) { if (e.message !== 'unavailable-id' || i > 4) throw e; }
      }
      Object.assign(this, { on: true, host: true, me: 'h', spot, players: [{ id: 'h', n: name, look, slot: 0, score: 0 }] });
      this.peer.on('connection', c => this.accept(c));
    });
  }
  async join(code, name, look) {
    await this.open(name, look, async () => {
      this.peer = await this.connect();
      await new Promise((ok, no) => {
        const c = this.hub = this.peer.connect(PRE + code, { reliable: true, serialization: 'json' }), late = setTimeout(() => no(new Error('timeout')), 15000);
        this.peer.on('error', e => { clearTimeout(late); no(new Error(e.type)); });
        c.on('open', () => c.send({ t: 'hi', n: name, l: look }));
        c.on('data', m => {
          if (!m || typeof m !== 'object') return;
          if (m.t === 'full') { clearTimeout(late); return no(new Error('full')); }
          if (m.t === 'room' && !this.on) { clearTimeout(late); Object.assign(this, { on: true, host: false, code }); this.hear(m); return ok(); }
          if (this.on) this.hear(m);
        });
        c.on('close', () => { clearTimeout(late); no(new Error('closed')); if (this.on && this.hub === c) this.leave(WHY.closed); });
      });
    });
  }
  async open(name, look, fn) {
    this.leave(); const turn = this.turn = {};
    try { await load(); await fn(); if (this.turn !== turn) return; this.cb.change(); } catch (e) { this.peer?.destroy(); this.clear(); throw new Error(why(e.message)); }
  }
  connect(id) {
    return new Promise((ok, no) => {
      const p = id ? new window.Peer(id) : new window.Peer(), late = setTimeout(() => { p.destroy(); no(new Error('timeout')); }, 12000);
      p.on('open', () => { clearTimeout(late); ok(p); }); p.on('error', e => { clearTimeout(late); if (!p.open) p.destroy(); no(new Error(e.type)); });
      p.on('disconnected', () => { if (!p.destroyed) setTimeout(() => { if (!p.destroyed && p.disconnected) p.reconnect(); }, 2000); }); // volta a aceitar gente nova
    });
  }
  leave(text) {
    const was = this.on, p = this.peer; clearInterval(this.beat); clearTimeout(this.endT); this.turn = null; this.clear(); p?.destroy();
    if (was) { this.cb.closed(text || ''); this.cb.change(); }
  }

  // ---------- lado de quem criou ----------
  accept(c) {
    let id = null; const seen = () => { if (id && this.links.has(id)) this.links.get(id).at = performance.now(); };
    c.on('data', m => {
      if (!m || typeof m !== 'object' || !this.on) return; seen();
      if (m.t === 'hi' && !id) {
        if (this.players.length >= MAX) { c.send({ t: 'full' }); return void setTimeout(() => c.close(), 500); }
        let slot = 1; while (this.players.some(p => p.slot === slot)) slot++;
        id = 'g' + slot + '-' + newCode(); this.links.set(id, { c, at: performance.now() });
        this.players.push({ id, n: cleanName(m.n) || 'Sem nome', look: this.cleanLook(m.l), slot, score: 0 }); this.sync();
      } else if (!id) return;
      else if (m.t === 's') { const d = cleanState(m.d); if (d) { this.state(id, d); this.cast({ t: 's', id, d }, id); } }
      else if (m.t === 'trick') { const k = { t: 'trick', id, n: String(m.n).slice(0, 40), p: Math.round(num(m.p, 0, 99999)) }; this.cb.trick(id, k.n, k.p); this.cast(k, id); }
      else if (m.t === 'look') { this.player(id).look = this.cleanLook(m.l); this.sync(); }
    });
    const bye = () => { if (!id || !this.links.delete(id)) return; this.players = this.players.filter(p => p.id !== id); if (this.on) this.sync(); };
    c.on('close', bye); c.on('error', bye);
    this.beat ||= setInterval(() => { for (const [k, l] of this.links) if (performance.now() - l.at > 12000) { this.links.delete(k); this.players = this.players.filter(p => p.id !== k); l.c.close(); this.sync(); } }, 3000);
  }
  cast(m, except) { for (const [id, l] of this.links) if (id !== except && l.c.open) l.c.send(m); }
  sync() {
    const players = this.players.map(({ id, n, look, slot, score }) => ({ id, n, look, slot, score }));
    for (const [id, l] of this.links) if (l.c.open) l.c.send({ t: 'room', me: id, spot: this.spot, dur: this.dur, live: this.live, left: this.left, players });
    this.cb.change();
  }
  set(k, v) { if (this.host && !this.live) { this[k] = v; this.sync(); } }
  go() {
    if (!this.host || this.live) return; const left = this.dur + WARM;
    for (const p of this.players) p.score = 0; this.live = true; this.endAt = performance.now() + left * 1000;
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
    else if (m.t === 'trick') this.cb.trick(m.id, String(m.n).slice(0, 40), num(m.p, 0, 99999));
    else if (m.t === 'go') { this.live = true; this.spot = String(m.spot); this.endAt = performance.now() + num(m.left, 0, 400) * 1000; for (const p of this.players) p.score = 0; this.cb.change(); this.cb.go(true); }
    else if (m.t === 'end' && Array.isArray(m.rank)) { this.live = false; this.cb.end(m.rank.filter(r => Array.isArray(r) && this.player(r[0])).map(r => [r[0], num(r[1], 0, 1e7)])); this.cb.change(); }
    else if (m.t === 'room' && Array.isArray(m.players)) {
      this.me = String(m.me); this.spot = String(m.spot); this.dur = num(m.dur, 0, 600, 180);
      this.players = m.players.slice(0, MAX).map(p => ({ id: String(p.id), n: cleanName(p.n) || 'Sem nome', look: this.cleanLook(p.look), slot: num(p.slot, 0, MAX), score: num(p.score, 0, 1e7) }));
      const fresh = m.live && !this.live; this.live = !!m.live; if (fresh) this.endAt = performance.now() + num(m.left, 0, 400) * 1000;
      this.cb.change(); if (fresh) this.cb.go(false);
    }
  }

  // ---------- dos dois lados ----------
  state(id, d) { const p = this.player(id); if (!p || id === this.me) return; p.score = num(d[17], 0, 1e7); this.cb.state(id, d); }
  send(m) { if (!this.on) return; if (this.host) this.cast({ ...m, id: this.me }); else if (this.hub?.open) this.hub.send(m); }
  sendState(d) { const p = this.player(this.me); if (p) p.score = d[17]; this.send({ t: 's', d }); }
  sendTrick(n, p) { this.send({ t: 'trick', n, p }); }
  sendLook(l) { const p = this.player(this.me); if (!p) return; p.look = { ...l }; if (this.host) this.sync(); else this.send({ t: 'look', l }); }
}
