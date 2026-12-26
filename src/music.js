// Toca YouTube pelo player oficial, sempre visível (regra do YouTube).
export const PRESETS = [
  { name: 'Surf Punks, Locals Only', url: 'https://www.youtube.com/watch?v=MRfadlE_AjQ' },
  { name: 'Surf punk instrumental pelo mundo', url: 'https://www.youtube.com/watch?v=MuzoFlzSrWo' },
  { name: 'Surf rock instrumental', url: 'https://www.youtube.com/playlist?list=PL0stzd4jJM-u4zYvbn2d7OnvDqTBbBxIu' },
];
export function embed(text) {
  let u; try { u = new URL(/^https?:/.test(text) ? text : 'https://' + text); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, ''), ok = s => s && /^[\w-]+$/.test(s) ? s : null; let v = null;
  if (host === 'youtu.be') v = ok(u.pathname.slice(1)); else if (host === 'youtube.com') v = ok(u.searchParams.get('v')) || ok((u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)/) || [])[1]); else return null;
  const list = ok(u.searchParams.get('list')); if (!v && !list) return null;
  const p = new URLSearchParams({ autoplay: 1, playsinline: 1, rel: 0 }); if (list) p.set('list', list); else { p.set('loop', 1); p.set('playlist', v); }
  return `https://www.youtube.com/embed/${v || 'videoseries'}?${p}`;
}
export function play(text) {
  const src = embed(text), dock = document.getElementById('dock'); if (!src) return false;
  dock.querySelector('iframe')?.remove(); const f = document.createElement('iframe');
  Object.assign(f, { src, title: 'Player do YouTube', allow: 'autoplay; encrypted-media; picture-in-picture', referrerPolicy: 'strict-origin-when-cross-origin' });
  dock.append(f); document.body.classList.add('music'); return true;
}
export function stop() { document.querySelector('#dock iframe')?.remove(); document.body.classList.remove('music'); }
// clicar no player rouba o teclado do jogo: devolve logo depois
addEventListener('blur', () => setTimeout(() => { if (document.activeElement?.tagName === 'IFRAME') { document.activeElement.blur(); window.focus(); } }, 400));
