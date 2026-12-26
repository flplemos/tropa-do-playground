// Toca YouTube pelo player oficial, sempre visível (regra do YouTube).
export const PRESETS = [
  { name: 'Chuva Negra, Surf (punk BR)', url: 'https://www.youtube.com/watch?v=-AsnwiWEKKM' },
  { name: 'Surf punk instrumental pelo mundo', url: 'https://www.youtube.com/watch?v=MuzoFlzSrWo' },
  { name: 'Surf rock clássico', url: 'https://www.youtube.com/watch?v=enrcT-R7-Sc' },
];
// aceita qualquer link do YouTube e devolve sempre no mesmo formato, só com os códigos do vídeo e da playlist ('' se não servir)
export function clean(text) {
  let u; try { text = String(text || ''); u = new URL(/^https?:/.test(text) ? text : 'https://' + text); } catch { return ''; }
  const host = u.hostname.replace(/^(www|m|music)\./, ''), ok = s => s && /^[\w-]{1,64}$/.test(s) ? s : null; let v = null;
  if (host === 'youtu.be') v = ok(u.pathname.slice(1)); else if (host === 'youtube.com') v = ok(u.searchParams.get('v')) || ok((u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)/) || [])[1]); else return '';
  const list = ok(u.searchParams.get('list')); if (!v && !list) return '';
  return 'https://www.youtube.com/' + (v ? 'watch?v=' + v + (list ? '&list=' + list : '') : 'playlist?list=' + list);
}
export const title = url => PRESETS.find(p => clean(p.url) === url)?.name || 'link do YouTube';
export let now = ''; // o que está tocando aqui
export function play(text) {
  const url = clean(text), dock = document.getElementById('dock'); if (!url) return false;
  const q = new URL(url).searchParams, v = q.get('v'), list = q.get('list'), p = new URLSearchParams({ autoplay: 1, playsinline: 1, rel: 0 });
  if (list) p.set('list', list); else { p.set('loop', 1); p.set('playlist', v); }
  dock.querySelector('iframe')?.remove(); const f = document.createElement('iframe');
  Object.assign(f, { src: `https://www.youtube.com/embed/${v || 'videoseries'}?${p}`, title: 'Player do YouTube', allow: 'autoplay; encrypted-media; picture-in-picture', referrerPolicy: 'strict-origin-when-cross-origin' });
  dock.append(f); document.body.classList.add('music'); now = url; return true;
}
export function stop() { document.querySelector('#dock iframe')?.remove(); document.body.classList.remove('music'); now = ''; }
// clicar no player rouba o teclado do jogo: devolve logo depois
addEventListener('blur', () => setTimeout(() => { if (document.activeElement?.tagName === 'IFRAME') { document.activeElement.blur(); window.focus(); } }, 400));
