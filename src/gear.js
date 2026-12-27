// Pranchas, shapers e a tropa.
import * as THREE from 'three';

// len/wid/fins: desenho da prancha · o resto muda a física (1 = shortboard):
//   turn: quanto vira · resp: rapidez para responder · drag: quanto segura (menor = mais veloz) · pump: ganho no sobe e desce
//   lift: velocidade que precisa para decolar · spin: giro · water: água que joga · pts: compensação nos pontos · nose: anda até o bico
export const BOARDS = {
  short: { name: 'Shortboard', size: "6'0", about: 'Leve e solta. Pra manobra forte e aéreo.', len: 1.9, wid: .243, fins: 3, pad: 1, turn: 1, resp: 1, drag: 1, pump: 1, lift: 1, spin: 1, water: 1, pts: 1,
    W: [[0, .13], [.03, .152], [.18, .205], [.42, .243], [.58, .243], [.76, .2], [.89, .122], [.97, .042], [1, .003]], bars: [3, 5, 5] },
  fish: { name: 'Fish', size: "5'6", about: 'Curtinha e larga. Voa na parede e pega embalo fácil.', len: 1.72, wid: .264, fins: 2, pad: 1, turn: .95, resp: .9, drag: .82, pump: 1.2, lift: 1.06, spin: 1.05, water: .9, pts: 1,
    W: [[0, .17], [.03, .192], [.18, .238], [.42, .264], [.58, .262], [.76, .224], [.89, .147], [.97, .056], [1, .003]], bars: [5, 4, 4] },
  fun: { name: 'Funboard', size: "7'4", about: 'Meio termo: estável, desliza bem e ainda manobra.', len: 2.28, wid: .272, fins: 3, pad: 0, turn: .8, resp: .72, drag: .86, pump: .9, lift: 1.4, spin: .88, water: 1.15, pts: 1.08,
    W: [[0, .1], [.03, .14], [.18, .222], [.45, .272], [.6, .27], [.78, .232], [.91, .155], [.98, .065], [1, .003]], bars: [4, 3, 2] },
  long: { name: 'Longboard', size: "9'1", about: 'Pesada, curva longa e muita água. Dá pra andar até o bico: Hang Ten!', len: 2.8, wid: .288, fins: 1, pad: 0, turn: .64, resp: .52, drag: .74, pump: .85, lift: 2.55, spin: .78, water: 1.35, pts: 1.18, nose: true,
    W: [[0, .12], [.03, .16], [.18, .242], [.45, .288], [.62, .286], [.8, .256], [.92, .182], [.98, .088], [1, .003]], bars: [3, 2, 1] },
};
export const BARS = ['Velocidade', 'Manobra', 'Aéreo'];

// Logos na pasta img. As das marcas famosas vêm dos sites oficiais e são marcas registradas delas.
//   ink: logo de uma cor só, clareia em prancha escura · halo: ganha contorno branco em prancha escura
export const SHAPERS = {
  '': { name: 'Sem logo' }, v6: { name: 'V6', img: 'v6', home: 1 }, aig: { name: 'AIG', img: 'aig', ink: 1, home: 1 }, ik: { name: 'Index Krown', img: 'ik', home: 1 },
  rm: { name: 'RM Ricardo Martins', img: 'rm', ink: 1 }, lost: { name: 'Lost Mayhem', img: 'lost', halo: 1 }, js: { name: 'JS Industries', img: 'js', ink: 1 },
  ci: { name: 'Al Merrick', img: 'ci', halo: 1 }, pyzel: { name: 'Pyzel', img: 'pyzel', ink: 1 }, dhd: { name: 'DHD', img: 'dhd', ink: 1 }, sharp: { name: 'Sharp Eye', img: 'sharp', ink: 1 },
};

const white = { art: 4, boardA: 0, boardB: 2, board: 'short' };
export const CREW = {
  jotinha: { name: 'Jotinha', look: { ...white, stance: 'goofy', height: 2, skin: 1, hair: 2, hairStyle: 'longo', shorts: 5, top: 0, shaper: 'v6' } },
  pekinhas: { name: 'Pekinhas', look: { ...white, stance: 'goofy', height: 2, skin: 1, hair: 5, hairStyle: 'curto', shorts: 6, top: 0, tat: 1, shaper: 'aig' } },
  felps: { name: 'Felps', look: { ...white, stance: 'goofy', height: 1, skin: 2, hair: 0, hairStyle: 'curto', shorts: 2, top: 0, tat: 2, shaper: 'aig' } },
  gromet: { name: 'Gromet', look: { ...white, stance: 'regular', height: 0, skin: 3, hair: 0, hairStyle: 'black', shorts: 7, top: 5, shaper: 'ik' } },
  lirinho: { name: 'Lirinho', look: { ...white, stance: 'goofy', height: 0, skin: 2, hair: 2, hairStyle: 'cacheado', shorts: 8, top: 0, boardA: 4, boardB: 0, shaper: 'ik' } },
  guilermin: { name: 'Guilermin', look: { ...white, stance: 'regular', height: 1, skin: 2, hair: 0, hairStyle: 'longo', shorts: 3, top: 0, shaper: 'sharp' } },
  neubas: { name: 'Neubas', look: { ...white, stance: 'regular', height: 1, skin: 0, hair: 2, hairStyle: 'longo', shorts: 1, top: 0, shaper: 'js' } },
  homem: { name: 'Homem', look: {} },
  mulher: { name: 'Mulher', look: { body: 'f', hairStyle: 'longo', hair: 1, skin: 1, top: 1, shorts: 1, boardA: 0, boardB: 3, board: 'short' } },
};

export const MIRROR = { value: 0 }; // nas direitas a imagem é espelhada, então a logo é desenhada ao contrário para sair certa
const texs = {}, blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
for (const k of ['v6', 'aig', 'ik']) new Image().src = `img/${k}.png`; // já deixa carregando
export function logo(id, dark) { // dark: a prancha é escura, então a tinta é clara
  const s = SHAPERS[id]; if (!id || !s) return blank; const key = id + (dark && (s.ink || s.halo) ? 1 : 0); if (texs[key]) return texs[key];
  const c = document.createElement('canvas'), x = c.getContext('2d'), im = new Image(); c.width = 512; c.height = 256;
  const t = texs[key] = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  im.onload = () => {
    const put = (dx = 0, dy = 0) => x.drawImage(im, 256 - im.width / 2 + dx, 128 - im.height / 2 + dy), tint = k => { x.globalCompositeOperation = 'source-in'; x.fillStyle = k; x.fillRect(0, 0, 512, 256); x.globalCompositeOperation = 'source-over'; };
    if (s.halo && dark) { for (let a = 0; a < 16; a++) put(Math.cos(a * Math.PI / 8) * 5, Math.sin(a * Math.PI / 8) * 5); tint('#fff'); }
    put(); if (s.ink) tint(dark ? '#f6f3ea' : '#12161a'); t.needsUpdate = true;
  }; im.src = `img/${s.img}.png`;
  return t;
}
