// Os picos. dir: 'esq' ou 'dir' é para que lado a onda corre, na visão do surfista.
const { sin, abs, exp, max, pow } = Math;
const bump = (t, c, w, p = 2) => exp(-pow(abs(t - c) / w, p));
const rough = (t, s = 0) => .5 + .22 * sin(t * 9 + s) + .14 * sin(t * 23 + s * 2) + .07 * sin(t * 57 + s) + .04 * sin(t * 121 + s);

const GOLD = { uHor: [.86, .50, .30], uMid: [.24, .47, .68], uZen: [.025, .13, .42], uGlow: [1, .55, .25] };
const DAY = { uHor: [.50, .66, .76], uMid: [.14, .40, .74], uZen: [.012, .11, .44], uGlow: [.7, .6, .45] };

export const SPOTS = [
  { id: 'pipeline', name: 'Pipeline', place: 'Oahu, Havaí', dir: 'esq', about: 'Tubo atrás de tubo. Quem piscar toma o lip', size: '4,5 m', speed: 1.04,
    wave: { h: 4.5, hollow: 1, wide: .97, len: 1, open: { hollow: .82, wide: .85, len: .72, up: .88 }, tube: { wide: 1.1, len: 1.5, up: 1.06 } }, plan: 'N40 T66 P36 T55 F20 P38',
    sun: [.62, .3, -.72], cloud: .5,
    color: { ...GOLD, uDeep: [.004, .07, .13], uBody: [.004, .21, .27], uThin: [.05, .62, .50] },
    land: [{ at: -.16, dist: 640, w: 520, h: 74, color: 0x5f7a72, y: t => rough(t, 1) }, { at: .26, dist: 560, w: 330, h: 44, color: 0x3e5f4c, y: t => rough(t, 4) }] },
  { id: 'teahupoo', name: "Teahupo'o", place: 'Taiti, Polinésia Francesa', dir: 'esq', about: 'Lip grosso e bancada rasa. Só pra casca-grossa', size: '4,2 m', speed: 1.1,
    wave: { h: 4.2, hollow: 1, wide: 1.2, len: .85, open: { hollow: .78, wide: .9, len: .7, up: .92 }, tube: { wide: 1.3, len: 1.3, up: 1.06 } }, plan: 'T70 N34 T80 F20 N40',
    sun: [.5, .55, -.6], cloud: .72, sunColor: 0xfff0d8,
    color: { ...DAY, uDeep: [.003, .06, .16], uBody: [.004, .20, .36], uThin: [.04, .58, .62] },
    land: [{ at: -.22, dist: 660, w: 760, h: 210, color: 0x4f7c6d, y: t => .45 * bump(t, .3, .14) + .62 * bump(t, .5, .09, 1.3) + .5 * bump(t, .7, .13, 1.4) + .28 * rough(t, 3) }, { at: .3, dist: 560, w: 460, h: 96, color: 0x24573f, y: t => .7 * bump(t, .4, .2, 1.5) + .35 * rough(t * 1.6, 1) }] },
  { id: 'noronha', name: 'Cacimba do Padre', place: 'Fernando de Noronha, Brasil', dir: 'esq', about: 'Água cristal, tubo ligeiro e cavado', size: '3,2 m', speed: 1,
    wave: { h: 3.4, hollow: 1, wide: .8, len: .9, open: { hollow: .4, wide: .7, len: .7, up: .9 }, tube: { wide: .92, len: 1.35, up: 1.08 } }, plan: 'N40 T44 P50 F18 T36 P44',
    sun: [.55, .42, -.7], cloud: .4, sunColor: 0xffecc8,
    color: { ...DAY, uHor: [.60, .66, .66], uDeep: [.004, .11, .17], uBody: [.006, .32, .36], uThin: [.10, .78, .62] },
    land: [{ at: .06, dist: 560, w: 460, h: 50, color: 0x5b7a45, y: t => rough(t, 2) }, // Morro Dois Irmãos
      { at: -.27, dist: 520, w: 165, h: 92, color: 0x4a5a48, y: t => max(bump(t, .32, .15, 3.4), .84 * bump(t, .7, .14, 3.4)) * (.94 + .06 * sin(t * 70)) }] },
  { id: 'riodoce', name: 'Rio Doce', place: 'Búzios, Rio Grande do Norte', dir: 'esq', about: 'Terral, água lisinha e tubo de cinema', size: '2,5 m', speed: .98, glass: 1,
    wave: { h: 3.2, hollow: 1, wide: .76, len: 1.05, open: { hollow: .45, wide: .65, len: .75, up: .9 }, tube: { wide: .86, len: 1.6, up: 1.1 } }, plan: 'P46 T66 N38 T62 P50 F16',
    sun: [.6, .34, -.7], cloud: .22, sunColor: 0xffe2b0,
    color: { ...DAY, uHor: [.78, .64, .50], uDeep: [.004, .12, .16], uBody: [.008, .34, .34], uThin: [.13, .80, .58] },
    land: [{ at: .1, dist: 580, w: 760, h: 30, color: 0xcfa878, y: t => rough(t, 3) }, { at: -.2, dist: 540, w: 420, h: 40, color: 0x5c7a45, y: t => .8 * rough(t, 6) + .06 * sin(t * 160) }] }, // dunas e mata
  { id: 'mosca', name: 'Mosca', place: 'Perto de Tourinhos, Rio Grande do Norte', dir: 'esq', about: 'Tubo pesado e escuro, pega quem vacila', size: '3,8 m', speed: 1.1, glass: .4,
    wave: { h: 4.1, hollow: 1, wide: 1.2, len: .85, open: { hollow: .74, wide: .9, len: .7, up: .92 }, tube: { wide: 1.3, len: 1.3, up: 1.06 } }, plan: 'T60 F22 N36 T56 P36',
    sun: [.45, .26, -.78], cloud: .82, sunColor: 0xffc79a,
    color: { uHor: [.42, .42, .44], uMid: [.14, .24, .36], uZen: [.02, .07, .18], uGlow: [.75, .5, .32], uDeep: [.002, .022, .04], uBody: [.003, .055, .075], uThin: [.015, .15, .15] },
    land: [{ at: .08, dist: 580, w: 700, h: 24, color: 0x9c7a55, y: t => rough(t, 5) }, { at: -.24, dist: 520, w: 300, h: 34, color: 0x7d5a42, y: t => (t < .6 ? .8 : .5) + .08 * sin(t * 50) }] }, // falésias baixas
  { id: 'nazare', name: 'Nazaré', place: 'Praia do Norte, Portugal', dir: 'dir', about: 'Morra de verdade. Dropa e corre da espuma', size: '16 m', speed: 1.3,
    wave: { h: 16, hollow: .3, wide: 1, len: 2.4, open: { hollow: .1, len: 1.7, up: .88 }, tube: { hollow: .5, len: 3, up: 1.05 } }, plan: 'N70 F26 P60 N56 F28',
    sun: [.6, .36, -.7], cloud: .78, sunColor: 0xffe6c8,
    color: { uHor: [.62, .64, .66], uMid: [.26, .38, .52], uZen: [.05, .13, .30], uGlow: [.8, .62, .42], uDeep: [.004, .035, .06], uBody: [.008, .095, .135], uThin: [.04, .25, .26] },
    land: [{ at: .16, dist: 640, w: 700, h: 58, color: 0x6e6f62, y: t => .7 * rough(t, 3) }, // falésia do Sítio, com o forte e o farol na ponta
      { at: -.2, dist: 520, w: 330, h: 92, color: 0x8a7258, y: t => t < .72 ? .74 + .05 * sin(t * 37) + .03 * sin(t * 90) : .74 * pow(max(0, (1 - t) / .28), .55) }, { at: -.225, dist: 514, w: 26, h: 78, color: 0xd9c9a8, y: () => .95 }, { at: -.225, dist: 510, w: 4, h: 87, color: 0xc8402f, y: () => 1 }] },
  { id: 'pontanegra', name: 'Ponta Negra', place: 'Natal, Rio Grande do Norte', dir: 'esq', about: 'Merreca de beach break, só diversão', size: '1,2 m', speed: .84,
    wave: { h: 2.2, hollow: .05, wide: .95, len: 1.2, open: { hollow: 0, len: .85, up: .85 }, tube: { hollow: .5, len: 1.8, up: 1.2 } }, plan: 'P36 F16 N28 P40 F18 T26',
    sun: [.62, .5, -.6], cloud: .4, sunColor: 0xfff0d0,
    color: { ...DAY, uHor: [.60, .68, .70], uDeep: [.008, .12, .15], uBody: [.014, .30, .30], uThin: [.16, .66, .48] },
    land: [{ at: .24, dist: 640, w: 420, h: 30, color: 0x6d8a55, y: t => rough(t, 4) }, // Morro do Careca: mata dos lados e a faixa de areia no meio
      { at: -.46, dist: 520, w: 270, h: 82, color: 0x3f7040, y: t => .97 * bump(t, .5, .3, 2.6) + .025 * sin(t * 90) }, { at: -.46, dist: 512, w: 46, h: 76, color: 0xf0dcb4, y: t => bump(t, .5, .27, 2.2) }] },
  { id: 'saquarema', name: 'Itaúna', place: 'Saquarema, Brasil', dir: 'esq', about: 'Paredão em pé pra botar pressão', size: '2,8 m', speed: .95,
    wave: { h: 3.1, hollow: .12, wide: 1, len: 1.25, open: { hollow: 0, len: .95, up: .88 }, tube: { hollow: .6, len: 1.9, up: 1.12 } }, plan: 'P54 N36 F18 P46 T30',
    sun: [.66, .34, -.66], cloud: .5,
    color: { ...GOLD, uHor: [.80, .56, .40], uDeep: [.006, .08, .12], uBody: [.008, .22, .24], uThin: [.10, .56, .42] },
    land: [{ at: -.1, dist: 660, w: 620, h: 60, color: 0x6d7f86, y: t => rough(t, 6) }, // morro da igreja
      { at: -.24, dist: 520, w: 130, h: 34, color: 0x4b6148, y: t => bump(t, .5, .3, 3) * .62 }, { at: -.24, dist: 515, w: 15, h: 33, color: 0xf6efe2, y: t => t > .3 && t < .5 ? 1 : .84 }] },
  { id: 'jbay', name: 'Jeffreys Bay', place: 'África do Sul', dir: 'dir', about: 'Direita infinita, parede pra rasgar até cansar', size: '3,5 m', speed: 1.08,
    wave: { h: 3.6, hollow: 1, wide: .84, len: 1.35, open: { hollow: .4, wide: .7, len: 1, up: .9 }, tube: { wide: .95, len: 2, up: 1.08 } }, plan: 'P66 N32 T46 P74 F20',
    sun: [.6, .22, -.75], cloud: .35, sunColor: 0xffc890,
    color: { ...GOLD, uHor: [.92, .46, .30], uDeep: [.004, .06, .12], uBody: [.006, .19, .27], uThin: [.08, .54, .50] },
    land: [{ at: .2, dist: 580, w: 640, h: 26, color: 0x8a7457, y: t => rough(t, 2) }, { at: -.2, dist: 680, w: 520, h: 62, color: 0x7d7480, y: t => rough(t * .7, 5) }] },
  { id: 'chicama', name: 'Chicama', place: 'Puerto Malabrigo, Peru', dir: 'esq', about: 'Esquerda sem fim, boa pra pegar a manha', size: '2,4 m', speed: .86,
    wave: { h: 2.7, hollow: .05, wide: 1, len: 1.5, open: { hollow: 0, len: 1.2, up: .88 }, tube: { hollow: .35, len: 2.2, up: 1.1 } }, plan: 'P84 N40 P76 F16',
    sun: [.7, .4, -.58], cloud: .3, sunColor: 0xffe6c0,
    color: { ...DAY, uHor: [.74, .62, .48], uDeep: [.008, .08, .11], uBody: [.012, .22, .23], uThin: [.13, .50, .40] },
    land: [{ at: .12, dist: 560, w: 820, h: 42, color: 0xb08a5c, y: t => (t < .55 ? .85 : .55) + .1 * sin(t * 40) * .5 }, { at: -.15, dist: 680, w: 560, h: 82, color: 0xa88f78, y: t => rough(t, 7) }] },
];
