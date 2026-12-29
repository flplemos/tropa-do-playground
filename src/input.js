// Teclado e toque viram os mesmos comandos:
//   steer: -1 esquerda, +1 direita · brake: seta para baixo · grab: seta para cima (grab no aéreo, em pé no tubo, bico no longboard)
export const input = { steer: 0, brake: false, grab: false, touch: matchMedia('(pointer: coarse)').matches };
const keys = new Set(), MAP = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'g', KeyW: 'g', Space: 'g', ArrowDown: 'd', KeyS: 'd' };
const btn = { d: false, g: false }; let stick = 0;

addEventListener('keydown', e => {
  if (!MAP[e.code] || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || !document.body.classList.contains('playing')) return;
  keys.add(MAP[e.code] + e.code); e.preventDefault();
});
addEventListener('keyup', e => keys.delete(MAP[e.code] + e.code));
addEventListener('blur', () => { keys.clear(); btn.d = btn.g = false; stick = 0; });
const has = k => { for (const x of keys) if (x[0] === k) return true; return false; };

export function initTouch(zone, knob, down, grab) {
  let id = null, x0 = 0;
  const end = e => { if (e.pointerId === id) { id = null; stick = 0; knob.classList.remove('on'); } };
  zone.addEventListener('pointerdown', e => { if (id !== null) return; id = e.pointerId; x0 = e.clientX; zone.setPointerCapture(id); knob.style.left = e.clientX + 'px'; knob.style.top = e.clientY + 'px'; knob.style.setProperty('--x', '0px'); knob.classList.add('on'); });
  zone.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const d = Math.max(-52, Math.min(52, e.clientX - x0)); stick = Math.abs(d) < 5 ? 0 : d / 52; knob.style.setProperty('--x', d + 'px'); });
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end); // se a tela mudar com o dedo apertado, nada fica preso
  for (const [el, k] of [[down, 'd'], [grab, 'g']]) {
    el.addEventListener('pointerdown', e => { btn[k] = true; el.setPointerCapture(e.pointerId); el.classList.add('on'); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, () => { btn[k] = false; el.classList.remove('on'); });
  }
  addEventListener('contextmenu', e => e.preventDefault());
}
export function readInput() {
  input.steer = Math.max(-1, Math.min(1, (has('r') ? 1 : 0) - (has('l') ? 1 : 0) + stick));
  input.brake = has('d') || btn.d; input.grab = has('g') || btn.g;
  return input;
}

// Safari do iPhone ignora o "sem zoom" da página: dois toques rápidos ou dois dedos davam zoom e ele não voltava.
const zoomed = () => (window.visualViewport?.scale || 1) > 1.02; let lastTap = 0;
document.addEventListener('touchend', e => { const n = Date.now(), quick = n - lastTap < 400; lastTap = n; if (quick && e.cancelable && !e.target.closest?.('button,input,a')) e.preventDefault(); }, { passive: false });
document.addEventListener('dblclick', e => e.preventDefault());
for (const k of ['gesturestart', 'gesturechange']) document.addEventListener(k, e => { if (!zoomed()) e.preventDefault(); }, { passive: false }); // se já estiver com zoom, deixa a pessoa desfazer
export function resetZoom() { // se mesmo assim ficou com zoom, volta ao normal ao entrar na onda
  if (!zoomed()) return; const m = document.querySelector('meta[name=viewport]'), c = m.content; m.content = c + ',minimum-scale=1'; setTimeout(() => m.content = c, 300);
}
