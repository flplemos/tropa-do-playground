// Som do mar gerado na hora (nenhum arquivo): ruído filtrado que muda com velocidade, tubo e batidas.
let ctx, master, sea, seaF, rush, rushF, wind, windF, buf; export const sound = { on: true };
export function startAudio() {
  if (ctx) return ctx.resume(); ctx = new (window.AudioContext || window.webkitAudioContext)();
  buf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = buf.getChannelData(0); let b = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = (b + .03 * w) / 1.03; d[i] = b * 2.6 + w * .12; }
  master = ctx.createGain(); master.gain.value = sound.on ? .55 : 0; master.connect(ctx.destination);
  const loop = (type, f, q) => { const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl).connect(g).connect(master); s.start(0, Math.random() * 2); return [g, fl]; };
  [sea, seaF] = loop('lowpass', 420, .3); [rush, rushF] = loop('bandpass', 1500, .6); [wind, windF] = loop('bandpass', 700, 1.4);
}
export function setSound(v) { sound.on = v; if (ctx) master.gain.setTargetAtTime(v ? .55 : 0, ctx.currentTime, .05); }
export function mix(r, quiet) {
  if (!ctx) return; const t = ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, .12), k = quiet ? .35 : 1, ball = !quiet && r.inTube ? Math.min(1, Math.max(0, (-5 - r.u) / 7)) : 0; // foamball: ronco crescendo
  set(sea.gain, k * (r.inTube ? 1 + ball * .9 : .42 + Math.max(0, 10 - r.u) * .03)); set(seaF.frequency, r.inTube ? 260 + ball * 420 : 480);
  set(rush.gain, k * (r.state === 'surf' ? Math.min(.55, r.v * .013 + Math.abs(r.turn) * .22) : .04)); set(rushF.frequency, 900 + r.v * 70);
  const w = Math.min(1, Math.max(0, (r.v - 9) / 11)); set(wind.gain, quiet || r.state === 'fall' ? 0 : w * w * (r.inTube ? .25 : .5)); set(windF.frequency, 450 + r.v * 48); // vento no ouvido quando a prancha dispara
}
export function splash(p = .6) {
  if (!ctx || !sound.on) return; const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
  s.buffer = buf; f.type = 'bandpass'; f.Q.value = .4; f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(500, t + .6);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(p * 1.5, t + .025); g.gain.exponentialRampToValueAtTime(.001, t + .5 + p * .4); s.connect(f).connect(g).connect(master); s.start(t, Math.random() * 2, 1.2);
}
