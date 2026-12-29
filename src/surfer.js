// O personagem: um corpo contínuo (malha gerada de volumes que se fundem) com ossos,
// movido por poses calculadas, e a prancha.
import * as THREE from 'three';
import { H, point, frame, newFrame } from './wave.js';
import { BOARDS, MIRROR, logo } from './gear.js';
import { bodyGeometry, EYE, HAIRLINE } from './body.js';
import { SKY, SHADE, shared } from './scene.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), S = 1.1;
const _a = V(), _b = V(), _c = V(), _u = V(), _x = V(), _y = V(), _z = V(), _s = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
const aaGLSL = `float aa(float e){ return clamp(e/max(fwidth(e),1e-5)+.5,0.,1.); }`;

// Molhado: cada parte tem a sua rugosidade (rg) e o quanto espelha (wet). O reflexo usa a mesma conta do céu do pico, sem imagem para baixar
const WET = /* glsl */`uniform sampler2D tN; uniform vec3 uDeep,uBody,uThin; uniform float uIn,uTime; float rg=.5,wet=0.,f0=.05; vec2 rip=vec2(0.);
${SKY}
vec3 around(vec3 d){
  vec3 sea=mix(uDeep,uBody,.55)+uThin*.12;
  float wall=.62*smoothstep(.1,-.7,d.z); // para o lado da onda, o que aparece é a parede e não o céu
  return mix(mix(sea,sky(d),smoothstep(wall-.12,wall+.12,d.y)),uBody*.5+uThin*.4,uIn*.8);
}`;
const GLOSS = /* glsl */`{
  vec3 I=-normalize(vViewPosition), Nv=normalize(normal+vec3(rip,0.));
  float fr=wet*(f0+(1.-f0)*pow(1.-clamp(dot(-I,Nv),0.,1.),4.));
  outgoingLight=mix(outgoingLight,around(inverseTransformDirection(reflect(I,Nv),viewMatrix)),clamp(fr*smoothstep(-.02,.16,dot(-I,Nv)),0.,.85));
}
#include <opaque_fragment>`;

// ---------- esqueleto em repouso: de pé, peito para -Z, lado direito em +X ----------
const J = {};
for (const [k, s] of [['R', 1], ['L', -1]]) Object.assign(J, {
  ['hip' + k]: V(.088 * s, .91, 0), ['knee' + k]: V(.1 * s, .49, -.012), ['ank' + k]: V(.105 * s, .08, .02), ['toe' + k]: V(.115 * s, .04, -.13),
  ['sh' + k]: V(.19 * s, 1.405, .008), ['elb' + k]: V(.39 * s, 1.215, .012), ['wri' + k]: V(.567 * s, 1.045, 0), ['fin' + k]: V(.632 * s, .98, -.006),
});
const LEN = { thigh: J.hipR.distanceTo(J.kneeR) * S, shin: J.kneeR.distanceTo(J.ankR) * S, up: J.shR.distanceTo(J.elbR) * S, fore: J.elbR.distanceTo(J.wriR) * S };
const F0 = V(0, 0, -1);
// osso: [nome, origem, ponta, frente]
const BONES = [['hips', V(0, .95, 0), V(0, 1, 0), F0], ['spine', V(0, 1.02, 0), V(0, 1.15, 0), F0], ['chest', V(0, 1.18, 0), V(0, 1.42, 0), F0], ['head', V(0, 1.5, 0), V(0, 1.65, 0), F0]];
for (const k of ['R', 'L']) BONES.push(['thigh' + k, J['hip' + k], J['knee' + k], F0], ['shin' + k, J['knee' + k], J['ank' + k], F0], ['foot' + k, J['ank' + k], V(J['ank' + k].x, .08, -.2), UP],
  ['up' + k, J['sh' + k], J['elb' + k], F0], ['fore' + k, J['elb' + k], J['wri' + k], F0], ['hand' + k, J['wri' + k], J['fin' + k], F0]);
const BI = Object.fromEntries(BONES.map((b, i) => [b[0], i]));

function basis(out, a, dir, front, sc = 1) {
  const y = _y.copy(dir).normalize(), z = _z.copy(front).addScaledVector(y, -front.dot(y)).normalize().negate(), x = _x.crossVectors(y, z);
  return out.makeBasis(x, y, z).scale(_s.set(sc, sc, sc)).setPosition(a);
}

const CORE = ['hipR', 'hipL', 'shR', 'shL'], DOLL = [...CORE, 'head', 'wriR', 'wriL', 'ankR', 'ankL']; // pontos do boneco solto na vaca
const REST = Object.fromEntries(BONES.map(([n, a, b, f]) => { const d = V().subVectors(b, a).normalize(); return [n, { d, q: new THREE.Quaternion().setFromRotationMatrix(basis(new THREE.Matrix4(), V(), d, f)) }]; }));
// Braços: giram pelo ombro e pelo cotovelo, sempre presos ao tronco. [para fora, para cima, para a frente do peito, dobra do cotovelo em graus].
// "Para a frente" nunca é negativo: a mão não passa para trás do corpo. Primeiro o braço da frente, depois o de trás
const ARMS = {
  trim: [[.46, -.74, .48, 44], [.60, -.72, .28, 46]], // na linha: caídos e soltos, a da frente perto do joelho
  low: [[.72, -.28, .60, 40], [.72, -.52, .36, 44]], // cavada: a da frente aponta o caminho e a de trás desce para a água
  lowB: [[.80, -.28, .48, 42], [.52, -.74, .34, 48]],
  cut: [[.72, -.28, .58, 44], [.68, -.52, .46, 46]], // cutback de frente para a onda: a da frente abre, a de trás desce na frente do corpo
  rasg: [[.88, -.02, .40, 28], [.08, -.80, .58, 24]], // rasgada: a da frente abre na altura do ombro e a de trás cruza baixo, perto do joelho
  cutB: [[.78, -.28, .50, 42], [.80, -.28, .40, 44]], // cutback de costas para a onda
  junto: [[.56, -.48, .60, 44], [.50, -.70, .48, 44]], // rasgada: cotovelos perto do corpo, os braços giram junto com o tronco
  asa: [[.82, -.20, .50, 26], [.90, .16, .34, 30]], // batida e rasgada de costas: peito para a água e braços abertos
  float: [[.88, -.02, .40, 30], [.92, .06, .30, 34]], // floater: abertos, equilibrando em cima do lip
  tube: [[.58, -.56, .58, 34], [.56, -.72, .42, 44]], air: [[.76, -.42, .48, 36], [.82, -.30, .32, 42]], stand: [[.42, -.86, .28, 24], [.40, -.87, .28, 26]],
};
// ---------- prancha ----------
const curve = (K, t) => { let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const a = K[Math.max(0, i - 1)], b = K[i], c = K[i + 1], d = K[Math.min(K.length - 1, i + 2)], h = c[0] - b[0], u = (t - b[0]) / h, m1 = (c[1] - a[1]) / (c[0] - a[0]) * h, m2 = (d[1] - b[1]) / (d[0] - b[0]) * h; return (2 * u ** 3 - 3 * u * u + 1) * b[1] + (u ** 3 - 2 * u * u + u) * m1 + (3 * u * u - 2 * u ** 3) * c[1] + (u ** 3 - u * u) * m2; };
const THK = [[0, .012], [.12, .024], [.45, .034], [.7, .031], [.92, .017], [1, .004]], BL = 1.9 * S; // BL: a shortboard, que serve de régua para os pés
const rocker = t => .15 * Math.pow(Math.max(0, t - .45) / .55, 2.5) + .045 * Math.pow(Math.max(0, .4 - t) / .4, 2);
const shift = b => (b.len - 1.9) * .3 * S; // prancha comprida: sobra mais para o bico do que para a rabeta
const BGEO = {};
const REST_AT = [.02, .2, .5, .78, .95], _wf = newFrame(); // pontos ao longo da prancha que têm que ficar fora da água
const _hf = newFrame();
function boardGeometry(b) {
  const nx = 64, nr = 28, pos = [], idx = [], L = b.len * S, up = Math.sqrt(b.len / 1.9);
  for (let i = 0; i <= nx; i++) for (let j = 0; j < nr; j++) {
    const t = i / nx, a = j / nr * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), w = curve(b.W, t) * S, th = curve(THK, t) * S * up;
    pos.push((t - .5) * L + shift(b), rocker(t) * up + Math.sign(s) * Math.pow(Math.abs(s), s > 0 ? .8 : .62) * th, Math.sign(c) * Math.pow(Math.abs(c), .82) * w);
    if (i < nx) { const k = i * nr + j, k2 = i * nr + (j + 1) % nr; idx.push(k, k + nr, k2, k2, k + nr, k2 + nr); }
  }
  for (const [r, f] of [[0, 1], [nx, 0]]) for (let j = 1; j < nr - 1; j++) f ? idx.push(r * nr, r * nr + j, r * nr + j + 1) : idx.push(r * nr, r * nr + j + 1, r * nr + j);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function finGeometry() {
  const s = new THREE.Shape(); s.moveTo(.06, 0); s.quadraticCurveTo(.03, .09, -.065, .125); s.quadraticCurveTo(-.03, .06, -.05, 0); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: .006, bevelEnabled: true, bevelSize: .002, bevelThickness: .002, bevelSegments: 1, curveSegments: 8 }); g.translate(0, 0, -.003); g.rotateX(Math.PI); return g;
}

export const LOOKS = {
  skin: ['#f0c39c', '#d99a6c', '#b5714a', '#8a5233', '#5b3522'], hair: ['#17110e', '#4a2c1a', '#c98f3c', '#e8d5a3', '#b5432a', '#8d6238'],
  shorts: ['#ff5a36', '#0e8c97', '#1f2a44', '#f2b632', '#e8568c', '#2f6f9f', '#5a3a3c', '#d9301c', '#15181b'], top: ['', '#12333d', '#f4f1ea', '#ff5a36', '#1d7a5c', '#2f86cc'],
  boardA: ['#f7f3ea', '#ffd84d', '#7fd6d0', '#ff8fa8', '#1c2530'], boardB: ['#ff5a36', '#0e8c97', '#1f2a44', '#e8568c', '#f2b632'],
};
export const DEFAULT = { stance: 'regular', skin: 2, hair: 1, hairStyle: 'curto', shorts: 0, top: 0, boardA: 0, boardB: 0, art: 0, who: 'homem', tat: 0, body: 'm', height: 1, board: 'short', shaper: '' };

// Rasgada quadro a quadro: [quadril (bico, altura no deck, dedos, altura), tronco, peito, olhar, braço da frente, braço de trás]; vetores em [bico, céu, dedos, deck, dobra]
const RASG = [
  [[-.14, .64, .02, 0], [.28, .4, .15, .65], [.65, .1, .75], [1, .2, -.05], [.75, -.15, .25, 0, 32], [-.3, -.5, .35, 0, 36]], // sobe
  [[-.15, .70, -.04, 0], [.12, .45, .02, .65], [.75, 0, .6], [.5, 0, -.6], [.65, .3, -.15, 0, 38], [-.25, -.45, .45, 0, 38]], // olha e abre o ombro
  [[-.42, .54, -.02, .22], [.15, .8, 0, .4], [.9, -.1, .4], [.7, -.3, -.5], [.35, -.35, -.6, .4, 28], [-.7, -.5, .15, .1, 30]], // puxa para inverter
  [[-.40, .48, -.02, .18], [.2, .68, -.18, .45], [1, -.1, -.05], [.8, -.45, -.35], [-.5, -.1, -.6, .4, 30], [.65, -.15, .1, .5, 36]], // crava
  [[-.16, .62, -.23, 0], [.1, .52, -.32, .6], [1, 0, .05], [.85, -.35, -.3], [-.15, .75, -.35, .2, 58], [.9, -.2, .05, .15, 24]], // invertido
  [[-.14, .65, -.07, 0], [.1, .42, -.08, .7], [.75, .05, .55], [.5, .1, .75], [.4, -.05, .65, .1, 36], [-.15, -.5, -.2, .1, 38]], // troca os braços
  [[-.13, .60, .04, 0], [.2, .4, .2, .65], [.6, .05, .75], [.6, .2, .7], [.5, -.4, .6, 0, 32], [-.55, -.3, -.1, .1, 38]], // puxa de volta
], RASGB = [ // de costas para a onda: a curva é para o lado dos dedos
  RASG[0],
  [[-.15, .70, .04, 0], [.12, .5, 0, .65], [.6, 0, .8], [.5, 0, .6], [.6, .25, .3, 0, 38], [-.3, -.45, -.1, 0, 38]],
  [[-.42, .54, .02, .22], [.15, .8, .05, .4], [.7, -.1, .7], [.6, -.3, .6], [.45, -.35, .6, .3, 30], [-.7, -.2, .2, .1, 34]],
  [[-.40, .48, .02, .18], [.2, .68, .18, .45], [.75, -.15, .65], [.75, -.45, .4], [.55, -.3, .5, .2, 30], [-.55, .35, .45, .2, 42]],
  [[-.16, .62, .20, 0], [.1, .35, .42, .65], [.8, -.05, .55], [.8, -.35, .35], [.75, -.15, .35, .2, 26], [-.5, .55, .35, .2, 48]],
  [[-.14, .65, .05, 0], [.12, .45, .06, .7], [.5, .05, .8], [.7, .1, -.5], [.7, -.05, .1, .2, 28], [-.55, -.1, .45, .1, 38]],
  [[-.13, .60, -.03, 0], [.2, .42, -.1, .65], [.55, .05, .75], [.8, .1, -.4], [.65, -.3, -.1, .1, 32], [-.45, -.35, .35, .1, 38]],
];
const keyAt = (L, p) => { const i = Math.min(L.length - 1, Math.max(0, Math.floor(p))), j = Math.min(L.length - 1, i + 1), t = Math.min(1, Math.max(0, p - i)); return L[i].map((v, n) => v.map((x, k) => x + (L[j][n][k] - x) * t)); };

// braços da rasgada, presos ao tronco: [para fora, para cima, para a frente, cotovelo]. A da frente puxa a curva, a de trás acompanha; nunca acima do ombro
const RARM = [
  [[.40, -.76, .48, 34], [.44, -.80, .34, 38]], [[.50, -.62, .56, 40], [.42, -.80, .40, 40]], [[.55, -.52, .60, 44], [.44, -.76, .46, 42]], [[.58, -.46, .62, 46], [.48, -.72, .48, 44]],
  [[.56, -.48, .62, 46], [.52, -.66, .50, 44]], [[.48, -.62, .56, 42], [.48, -.74, .42, 40]], [[.40, -.76, .48, 34], [.45, -.80, .30, 37]],
];

export class Surfer {
  constructor(scene) {
    const g = this.group = new THREE.Group(); scene.add(g); const C = () => ({ value: new THREE.Color() });
    this.un = { cSkin: C(), cHair: C(), uEye: { value: V() }, cShorts: C(), cTop: C(), hasTop: { value: 0 }, fem: { value: 0 }, tat: { value: 0 }, uLogo: { value: null }, uLogoOn: { value: 0 }, uDim: { value: new THREE.Vector4() }, uKind: { value: new THREE.Vector2() }, uMir: MIRROR, uIn: { value: 0 }, uCap: { value: Array.from({ length: 18 }, () => new THREE.Vector4(0, -99, 0, 0)) }, cA: C(), cB: C(), art: { value: 0 } };
    const patch = (m, decl, code) => { m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.un); for (const k of ['tN', 'uK', 'uTime', 'uSun', 'uHor', 'uMid', 'uZen', 'uGlow', 'uDeep', 'uBody', 'uThin']) sh.uniforms[k] = shared[k];
      sh.vertexShader = 'varying vec3 vB; varying float vN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vB=position; vN=normal.y;');
      sh.fragmentShader = 'varying vec3 vB; varying float vN;\n' + aaGLSL + decl + '\n' + sh.fragmentShader.replace('#include <common>', '#include <common>\n' + WET).replace('#include <color_fragment>', '#include <color_fragment>\n' + code)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rg;').replace('#include <opaque_fragment>', GLOSS);
    }; return m; };
    const skinM = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), 'varying vec2 vA; varying vec3 vNr; uniform vec3 cSkin,cHair,cShorts,cTop,uEye; uniform float hasTop,fem,tat,uMir; float skin=0.;\n' + HAIRLINE, `
      vec3 p=vB; float ax=abs(p.x), part=floor(vA.x+.5), cav=vA.y; vec3 c;
      vec2 e=vec2(ax-uEye.x,p.y-uEye.y); // rosto medido a partir do olho
      float n1=texture2D(tN,p.xy*2.3+p.z).r, n2=texture2D(tN,vec2(p.x+p.z,p.y)*9.).r, dr=texture2D(tN,vec2(p.x+p.z,p.y*.6)*1.7).r;
      if(part<.5){ // pele
        skin=1.; c=cSkin*(.93+.16*(n1-.5)+.1*(n2-.5));
        float hd=step(1.52,p.y), fr=smoothstep(-.03,-.075,p.z)*hd;
        c=mix(c,c*vec3(1.06,.8,.74),fr*(.36*exp(-dot(vec2(ax-.036,e.y+.034),vec2(ax-.036,e.y+.034))*2600.)+.5*exp(-(ax*ax+(e.y+.036)*(e.y+.036))*4200.))+.35*hd*smoothstep(.068,.078,ax)); // bochecha, nariz e orelha queimados de sol
        c*=mix(mix(vec3(.74,.62,.57),vec3(.46,.34,.3),hd),vec3(1.),smoothstep(.02,.46,cav))*(1.+.22*smoothstep(.5,.85,cav)); // dobras mais escuras, saliências mais claras
        float my=e.y+mix(.0705,.0655,fem), lip=fr*(1.-smoothstep(.75,1.05,length(vec2(ax/.0255,(my-.0008+ax*ax*4.)/(.0088+.0014*fem))))); 
        c=mix(c,cSkin*mix(vec3(.8,.5,.47),vec3(.86,.36,.38),fem),lip*.75); c*=1.-.6*fr*(1.-smoothstep(.0005,.0016,abs(my-ax*ax*2.)))*step(ax,.0235); // lábios e a linha da boca
        float st=(1.-fem)*fr*(1.-lip)*smoothstep(-.03,-.052,e.y)*smoothstep(-.135,-.11,e.y); c=mix(c,c*vec3(.74,.74,.76),st*(.35+.5*n2)); // barba por fazer
        float bx=clamp((ax-.012)/.04,0.,1.), by=e.y-.0185-.0065*sin(bx*2.3)+.004*bx, bw=mix(.0046-.001*fem,.0014,bx*bx);
        float brow=fr*(1.-smoothstep(bw*.5,bw*1.25,abs(by)))*smoothstep(.009,.014,ax)*(1.-smoothstep(.049,.054,ax)); brow*=.55+.6*texture2D(tN,vec2(ax*14.+e.y*22.,e.y*5.)).r;
        c=mix(c,mix(cHair,vec3(.05,.03,.02),.5)*.7,clamp(brow,0.,1.)*.88);
        float lash=fr*(1.-smoothstep(.0,.0042,abs(length(vec2(e.x/.0162,(e.y-.0004)/.0082))-1.)*.009))*smoothstep(-.004,.003,e.y); c=mix(c,vec3(.03,.02,.018),lash*(.6+.25*fem));
        if(tat>.5&&p.y>.03&&p.y<.47&&(uMir>.5?-p.x:p.x)>0.){ // tatuagem na panturrilha direita (nas direitas a imagem é espelhada, então troca o lado do desenho)
          float a=atan(ax-.103,p.z-.012), y=p.y; float t=0.;
          if(tat<1.5){ // tribal: faixas e dentes em volta da perna
            float z=abs(fract(a*2.228)-.5)*2.;
            t=max(aa(.0045-abs(y-.395)),aa(.0045-abs(y-.235)));
            t=max(t,aa(y-.345)*aa(.345+.036*z-y)); t=max(t,aa(.284-y)*aa(y-.284+.036*z));
            t=max(t,aa(.010-abs(y-.3145+.012*sin(a*5.))));
          } else { // blackwork geométrico: a parte de trás inteira, da dobra do joelho até o calcanhar
            a=atan(ax-.104,p.z-mix(.022,-.004,smoothstep(.06,.4,y)));
            vec2 g=vec2(a*.0385/.030,(y-.2525)/.0365), f=abs(fract(g*.5+.5)*2.-1.); float dm=f.x+f.y, k=min(dm,2.-dm);
            float neg=max(aa(.075-abs(k-.80)),aa(.07-abs(k-.46))); neg=max(neg,aa(.13-k)); // linhas de pele entre os losangos
            float edge=min(1.52-abs(a),1.)*.0385, topo=.435-.030*abs(fract(g.x*.5)*2.-1.)-y;
            t=aa(edge)*aa(topo)*(1.-neg*aa(edge-.004)*aa(topo-.005));
          }
          c=mix(c,cSkin*.12+vec3(.008,.012,.016),clamp(t,0.,1.)*.88);
        }
        float sc=hd*smoothstep(-.004,.009,hairline(p,uEye.y)+(n2-.5)*.012)*step(ax,.084); c=mix(c,cHair*.55,sc*.92); // couro cabeludo por baixo das mechas
        float arm=dot(vec2(ax,p.y)-vec2(.19,1.405),vec2(.725,-.689)), top=aa(p.y-.97)*aa(1.468-p.y)*max(aa(.17-arm),step(ax,.18))*hasTop;
        c=mix(c,cTop*(.8+.4*n2)*mix(.6,1.,smoothstep(.1,.45,cav)),top); c=mix(c,mix(cTop,vec3(1.),.75),top*step(.18,ax)*aa(.006-abs(arm-.155)));
        rg=mix(.44,.6,smoothstep(.35,.65,dr))-.1*lip; wet=mix(.62,.2,smoothstep(.35,.65,dr)); f0=.035; rip=(texture2D(tN,vec2(p.x+p.z,p.y)*16.).ba-.5)*.16;
        rg=mix(rg,.68,max(top,sc)); wet*=1.-.75*max(top,sc); skin=1.-max(top,sc);
      } else if(part<1.5){ // olho
        vec2 d=vec2(ax-uEye.x+.0012,p.y-uEye.y); float r=length(d), a=atan(d.y,d.x);
        c=vec3(.74,.7,.66)*(1.-.45*smoothstep(.004,.014,abs(e.x)))*(1.-.55*smoothstep(.001,.008,e.y));
        vec3 iris=mix(vec3(.2,.1,.045),vec3(.07,.035,.018),smoothstep(.003,.006,r))*(.8+.5*texture2D(tN,vec2(a*.6,r*20.)).r); c=mix(c,iris,1.-smoothstep(.0055,.0063,r)); c=mix(c,vec3(.006),1.-smoothstep(.0022,.0028,r));
        rg=.12; wet=.9; f0=.04; c=mix(c,vec3(.95),(1.-smoothstep(.0007,.0013,length(d-vec2(.0018,.0022))))*.9);
      } else if(part<2.5){ // bermuda: tecido molhado, com cós, costura lateral e cordão
        float hem=.612+.008*sin(atan(p.z,ax-.1)*2.), wst=.985+.012*smoothstep(-.05,.08,p.z); if(p.y<hem||p.y>wst) discard;
        float weave=texture2D(tN,vec2(p.x+p.z,p.y)*30.).r, band=aa(p.y-wst+.03), side=aa(.011-abs(p.z-.012))*step(.1,ax)*aa(wst-.03-p.y), stitch=aa(.0012-abs(p.y-hem-.014))*step(.4,fract((p.x+p.z)*160.));
        c=cShorts*(.82+.3*weave)*(.86+.28*n1); c=mix(c,cShorts*.72,band); c=mix(c,vec3(.93,.91,.87),side); c=mix(c,cShorts*1.5+.05,stitch*.6);
        float lace=max(aa(.0022-abs(abs(p.x)-.006-.22*max(0.,wst-.016-p.y)))*step(p.y,wst-.012)*step(wst-.075,p.y),aa(.0022-abs(p.y-wst+.014))*step(ax,.012))*step(p.z,0.); c=mix(c,vec3(.95),lace);
        vec2 fold=texture2D(tN,vec2(p.x*1.5+p.z*1.2,p.y*.55)*1.6).ba-.5; rip=fold*.9*smoothstep(wst,wst-.1,p.y)+(texture2D(tN,vec2(p.x+p.z,p.y)*24.).ba-.5)*.15; c*=1.+fold.x*.7;
        if(!gl_FrontFacing) c=cShorts*.8; rg=.82; wet=.06;
      } else { // mecha de cabelo: raiz escura, ponta queimada de sol
        c=cHair*mix(.45,1.25,cav)*(.85+.3*n2); rg=.5; wet=.03; f0=.035;
      }
      diffuseColor.rgb=c;`);
    { const b0 = skinM.onBeforeCompile; skinM.onBeforeCompile = sh => { b0(sh);
      sh.vertexShader = 'attribute vec2 aux; varying vec2 vA; uniform float hasTop;\n' + sh.vertexShader.replace('vB=position;', `vB=position; vA=vec2(aux.x,aux.y/255.);
        if(aux.x<.5&&hasTop>.5){ float ar=dot(vec2(abs(position.x),position.y)-vec2(.19,1.405),vec2(.725,-.689)); transformed+=normal*.0045*smoothstep(.965,.98,position.y)*smoothstep(1.472,1.455,position.y)*max(smoothstep(.175,.165,ar),step(abs(position.x),.18)); } // lycra por cima da pele`);
      sh.fragmentShader = sh.fragmentShader.replace('varying vec3 vNr;', '').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n if(vA.x>2.5) normal*=faceDirection; // mecha: os dois lados pegam a luz de fora').replace('outgoingLight=mix(outgoingLight,around', `{ float nl=dot(inverseTransformDirection(Nv,viewMatrix),uSun); outgoingLight+=diffuseColor.rgb*vec3(.34,.09,.045)*skin*smoothstep(-.45,.1,nl)*(1.-smoothstep(.1,.6,nl)); } // luz que atravessa a pele na borda da sombra
  outgoingLight=mix(outgoingLight,around`);
    }; }
    const boardM = patch(new THREE.MeshStandardMaterial({ roughness: .22, side: THREE.DoubleSide }), 'uniform vec3 cA,cB; uniform float art,uLogoOn,uMir; uniform sampler2D uLogo; uniform vec4 uDim; uniform vec2 uKind;' + SHADE, `
      vec2 b=vec2((vB.x-uDim.z)/uDim.x,vB.z/uDim.y); vec3 c=cA; float m=0.;
      if(uKind.y>.5&&b.x+.5<.075*(1.-abs(b.y)/.5)) discard; // rabeta da fish
      if(art<.5) m=max(aa(.035-abs(b.x-.2)),aa(.010-abs(b.x-.265)));
      else if(art<1.5) m=max(aa(b.x*2.2+b.y*.5-.42),aa(.05-abs(b.x*2.2+b.y*.5-.28)));
      else if(art<2.5){ vec2 r=vec2((b.x-.12)*3.6,b.y*.47); float l=length(r); m=max(aa(.16-l),aa(sin(atan(r.y,r.x)*12.))*aa(l-.21)*step(.12,b.x+.12)); }
      else if(art<3.5){ vec2 k=floor(vec2(b.x*22.,b.y*3.+50.5)); m=step(.5,mod(k.x+k.y,2.))*aa(b.x-.17); }
      c=mix(c,cB,m); c=mix(c,vec3(.45,.33,.22),aa(.012-abs(b.y))*.55*(1.-m));
      float deck=step(0.,vN), lc=deck>.5?(art>3.5?.27:.35):.02, ll=deck>.5?(art>3.5?.25:.17):.3, lh=ll*uDim.x*.5;
      vec2 lu=vec2((b.x-lc)/ll,-vB.z/lh*(deck>.5?1.:-1.)); if(uMir>.5) lu.x=-lu.x; vec4 lg=texture2D(uLogo,clamp(lu+.5,0.,1.));
      c=mix(c,lg.rgb,lg.a*uLogoOn*step(abs(lu.x),.5)*step(abs(lu.y),.5));
      float px=vB.x/${BL.toFixed(3)}, pad=uKind.x*deck*aa(-.29-px)*aa(px+.44)*aa(.62-abs(b.y)); c=mix(c,vec3(.055,.065,.075)*(1.+.7*step(.5,fract(px*95.))),pad);
      c=mix(c,cB*.9,aa(abs(b.y)-.985)*.0); diffuseColor.rgb=c;
      // resina espelha, o deck de borracha não. A água corre do bico para a rabeta em filetes
      vec4 w1=texture2D(tN,vec2(vB.x*.07+uTime*.05,vB.z*.8)), w2=texture2D(tN,vec2(vB.x*.16+uTime*.13,vB.z*1.3+.4));
      float film=smoothstep(.3,.75,w1.r*.55+w2.r*.45); rip=((w1.ba+w2.ba)-1.)*.16;
      rg=mix(mix(.2,.09,film),.95,pad); f0=mix(.08,.24,film); wet=1.-pad;
      if(deck>.5) diffuseColor.rgb*=1.-.6*shade(cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz,8); // pé, pernas e corpo fazem sombra no deck
     `);
    this.board = new THREE.Mesh(new THREE.BufferGeometry(), boardM); g.add(this.board);
    const fm = new THREE.MeshStandardMaterial({ color: 0x15202a, roughness: .3 }), fg = finGeometry();
    this.fins = [0, 1, 2].map(() => { const f = new THREE.Mesh(fg, fm); this.board.add(f); return f; });
    this.bones = BONES.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; return b; });
    const inv = BONES.map(([, a, b, f]) => basis(new THREE.Matrix4(), a, V().subVectors(b, a), f).invert());
    this.body = new THREE.SkinnedMesh(new THREE.BufferGeometry(), skinM); this.body.frustumCulled = false; this.body.bindMode = 'detached';
    this.skel = new THREE.Skeleton(this.bones, inv); this.body.bind(this.skel, new THREE.Matrix4()); g.add(this.body);
    this.crouch = .4; this.lean = 0; this.tube = 0; this.slide = 0; this.t = 0; this.q = new THREE.Quaternion(); this.qT = new THREE.Quaternion(); this.F = V(1); this.U = V(0, 1); this.R = V(0, 0, 1);
    this.vel = V(); this.pp = null; this.sw = V(); this.swv = V(); this.lag = V(); this.rz = { ph: 0, p: 1, t: 0, pk: 0, amp: 0 }; this.jp = Object.fromEntries(DOLL.map(n => [n, V()])); this.kn = { R: V(), L: V() }; this.fix = [0, 0, 0]; this.dep = []; this.wq = new Array(REST_AT.length * 2).fill(null); this.wn = V(0, 1, 0); this.rag = null; this.nose = this.tenP = this.st = this.hk = this.tw = this.twv = 0; this.size = 1; this.bs = S; this.front = 1; this.mid = V(); this.chestQ = new THREE.Quaternion(); this.hand = [V(), V()]; this.handV = [V(), V()]; this.turnD = 0; this.arc = 0; this.topT = false; this.flex = [38, 42]; this.miss = [0, 0]; this.hs = [0, 0]; this.sp = {}; this.po = 0; this.cmp = 0; this.wgt = 0; this.setLook(DEFAULT);
  }
  setLook(l) {
    const u = this.un, set = (k, c) => u[k].value.set(c);
    set('cSkin', LOOKS.skin[l.skin]); set('cHair', LOOKS.hair[l.hair]); set('cShorts', LOOKS.shorts[l.shorts]); set('cA', LOOKS.boardA[l.boardA]); set('cB', LOOKS.boardB[l.boardB]);
    u.hasTop.value = l.top ? 1 : 0; if (l.top) set('cTop', LOOKS.top[l.top]); u.art.value = l.art; u.tat.value = l.tat; u.fem.value = l.body === 'f' ? 1 : 0;
    const fem = l.body === 'f'; this.body.geometry = bodyGeometry(l.hairStyle, fem); u.uEye.value.set(...EYE[fem ? 'f' : 'm']); this.sw2 = fem ? .174 : .19; this.size = [.92, 1, 1.09][l.height]; this.bs = S * this.size;
    const b = this.bd = BOARDS[l.board], L = b.len * S; this.board.geometry = BGEO[l.board] ??= boardGeometry(b); u.uDim.value.set(L, b.wid * S, shift(b), 0); u.uKind.value.set(b.pad, l.board === 'fish' ? 1 : 0);
    const ground = u[l.art === 1 ? 'cB' : 'cA'].value; u.uLogo.value = logo(l.shaper, ground.r * .3 + ground.g * .6 + ground.b * .1 < .22); u.uLogoOn.value = l.shaper ? 1 : 0;
    const F = { 1: [[.13, 0, 0, 1.7]], 2: [[.16, .15, .05, 1.25], [.16, -.15, -.05, 1.25]], 3: [[.17, .135, .06, 1], [.17, -.135, -.06, 1], [.07, 0, 0, 1]] }[b.fins];
    this.fins.forEach((f, i) => { const p = F[i]; if (f.visible = !!p) { f.position.set((p[0] - .5) * L + shift(b), rocker(p[0]) - .015, p[1] * S); f.rotation.y = p[2]; f.scale.setScalar(p[3]); } });
  }
  swingBone(n, a, dir, q) {
    const d = _y.copy(dir).normalize().applyQuaternion(_q.copy(q).invert()); q.multiply(_q.setFromUnitVectors(REST[n].d, d));
    this.bones[BI[n]].matrixWorld.compose(a, _q.copy(q).multiply(REST[n].q), _s.set(this.bs, this.bs, this.bs));
  }
  bone(n, a, dir, front) { basis(this.bones[BI[n]].matrixWorld, a, dir, front, this.bs); }
  joint(a, b, l1, l2, pole, out) {
    const d = _y.subVectors(b, a); let len = d.length(); d.divideScalar(len || 1); const mx = (l1 + l2) * .992, mn = Math.abs(l1 - l2) + .09;
    if (len > mx) { len = mx; b.copy(a).addScaledVector(d, len); } else if (len < mn) { len = mn; b.copy(a).addScaledVector(d, len); }
    const c = (l1 * l1 + len * len - l2 * l2) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - c * c)), p = _x.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    return out.copy(a).addScaledVector(d, c).addScaledVector(p, h);
  }
  // Apoia a prancha inteira na água: mede bico, meio, rabeta e as duas bordas e corrige altura e inclinação até o deck não entrar
  rest(dt, s) {
    const o = this.board, b = this.bd, fix = this.fix, L = b.len * S, up = Math.sqrt(b.len / 1.9); let h = 0, a = 0, r = 0;
    if (s.snap) this.wq.fill(null);
    if (s.air < .02 && s.state !== 'float' && s.state !== 'air') {
      const n = REST_AT.length * 2, ix = L * L * .1, iz = .035, D = this.dep; this.wn.set(0, 0, 0);
      for (let i = 0; i < n; i++) {
        const t = REST_AT[i >> 1], z = (i & 1 ? 1 : -1) * curve(b.W, t) * S * .92, x = (t - .5) * L + shift(b), e = D[i] ??= [0, 0, 0];
        _z.set(x, rocker(t) * up + curve(THK, t) * S * up * .5 + .05, z).applyQuaternion(o.quaternion).add(o.position);
        this.wq[i] = this.water(_z, _wf, this.wq[i]); e[0] = _x.subVectors(_wf.pos, _z).dot(_wf.normal) + .012 - (z * this.lean > 0 ? .03 * Math.abs(this.lean) : 0); e[1] = x; e[2] = z; this.wn.add(_wf.normal);
      }
      this.wn.normalize();
      if (Math.min(...D.map(e => Math.abs(e[0]))) < .7) for (let it = 0; it < 16; it++) { // empurra sempre o ponto mais fundo para fora
        let w = null; for (const e of D) if (!w || e[0] > w[0]) w = e; if (w[0] < .002) break;
        const k = w[0] / (1 + w[1] * w[1] / ix + w[2] * w[2] / iz), ka = k * w[1] / ix, kr = k * w[2] / iz; h += k; a += ka; r += kr; for (const e of D) e[0] -= k + ka * e[1] + kr * e[2];
      }
    } else this.wq.fill(null);
    const go = [Math.min(h, .5), THREE.MathUtils.clamp(a, -.5, .5), THREE.MathUtils.clamp(r, -.6, .6)]; for (let i = 0; i < 3; i++) fix[i] += (go[i] - fix[i]) * (s.snap ? 1 : 1 - Math.exp(-dt * (Math.abs(go[i]) > Math.abs(fix[i]) ? 28 : 12)));
    o.position.addScaledVector(this.wn, fix[0]); o.quaternion.multiply(_q.setFromAxisAngle(_x.set(0, 0, 1), fix[1])).multiply(_q.setFromAxisAngle(_x.set(1, 0, 0), -fix[2]));
  }
  // guarda a pose em cápsulas para a sombra: tronco, cabeça, coxas, canelas, braços e prancha
  caps(P) {
    const c = this.un.uCap.value, B = this.bs, set = (i, a, b, r) => { c[i * 2].set(a.x, a.y, a.z, r * B); c[i * 2 + 1].set(b.x, b.y, b.z, 0); }, k = this.kn;
    set(0, _x.addVectors(P.hipR, P.hipL).multiplyScalar(.5), _y.addVectors(P.shR, P.shL).multiplyScalar(.5), .15); set(1, P.head, P.head, .12);
    set(2, P.hipR, k.R, .08); set(3, P.hipL, k.L, .08); set(4, k.R, P.ankR, .055); set(5, k.L, P.ankL, .055); set(6, P.shR, P.wriR, .045); set(7, P.shL, P.wriL, .045);
    const o = this.board, L = this.bd.len * S * .5 - .04; _z.set(1, 0, 0).applyQuaternion(o.quaternion); set(8, _x.copy(o.position).addScaledVector(_z, -L), _y.copy(o.position).addScaledVector(_z, L), .5 * this.bd.wid * S / B);
  }
  // em que quadro da rasgada o corpo está: a 1ª fase segue a prancha invertendo; a 2ª, ela voltando para a linha
  rasg(dt, s, th, lean, bat, tb, damp) {
    const z = this.rz, E = THREE.MathUtils.smoothstep, on = !s.air && !s.nosing && bat < .3 && tb < .3 && s.state !== 'float' && s.state !== 'air';
    if (s.snap || !on) z.ph = 0;
    else if (z.ph !== 1 && this.topT && s.pos.y > H * .6 && lean > .16 && th < .9 && th > -2 && (!z.ph || th < .2)) { if (!z.ph || z.p > 6) z.p = 1; z.ph = 1; z.t = 0; z.pk = th; z.amp = 0; }
    if (z.ph === 1) {
      z.t += dt; z.pk = Math.max(z.pk, th); z.amp = Math.max(z.amp, E(lean, .18, .8)); z.mx = Math.max(z.t < dt * 1.5 ? 0 : z.mx, lean); let g = 1; for (const [a, b] of [[-1.15, -.25], [-.25, .37], [.37, 1.07]]) g += THREE.MathUtils.clamp((th - a) / (b - a), 0, 1);
      z.p += THREE.MathUtils.clamp(g - z.p, z.p > 4 ? -9 : 0, dt * 12); if (z.t > .12 && (lean < Math.max(.1, z.mx * .55) || th < z.pk - .15)) { z.ph = z.pk > -.1 ? 2 : 0; z.t = 0; }
    } else if (z.ph === 2) {
      z.t += dt; const g = 5 + 2 * THREE.MathUtils.clamp((z.pk - th) / Math.max(.2, z.pk - .28), 0, 1); z.p += THREE.MathUtils.clamp(Math.max(g, z.t * 4.4 + 2) - z.p, 0, dt * 5.5); if (z.p > 6.95) z.ph = 0;
    }
    return damp('rz', z.ph ? z.amp * (1 - E(z.p, 6, 7)) * (1 - E(Math.abs(th), 1.6, 2.2)) : 0, 24);
  }
  // s: a volta (Ride) · this.front = +1 de frente para a onda, -1 de costas
  update(dt, s) {
    this.un.uIn.value = this.tube;
    if (s.state === 'fall') return this.wipe(dt, s);
    if (this.rag) { this.rag = null; this.pp = null; }
    this.t += dt; const k = s.snap ? 1 : 1 - Math.exp(-dt * 11), T = this.t, sg = this.front;
    // amortecedor: chega no alvo sem tranco e sem passar do ponto (serve para número e para vetor)
    const damp = (i, goal, w) => { const c = this.sp[i], t = Math.min(.034, dt) / 2; if (!c || s.snap) { this.sp[i] = { x: goal, v: 0 }; return goal; } for (let j = 0; j < 2; j++) { c.v = (c.v + (goal - c.x) * w * w * t) / (1 + 2 * w * t); c.x += c.v * t; } return c.x; };
    const gk = s.air > 0 && s.grab > .4 ? s.grabKind : '', gb = damp('gb', gk && gk !== 'Superman' ? 1 : 0, 13), gI = damp('gI', gk === 'Indy' ? 1 : 0, 13), gS = damp('gS', gk === 'Slob' ? 1 : 0, 13), gD = damp('gD', gk === 'Double Grab' ? 1 : 0, 13);
    this.po += (s.pose - this.po) * k; this.crouch += (s.crouch - this.crouch) * k; this.lean += (s.turn - this.lean) * k; this.tube += ((s.inTube ? 1 : 0) - this.tube) * k; this.slide += (s.slide - this.slide) * k;
    const lean = this.lean, cr = this.crouch, tb = this.tube, sl = this.slide;
    // o tronco segue a curva com um leve atraso e passa um tiquinho do ponto, como peso de verdade
    const goalT = lean * (1 + sl * .5); this.twv += ((goalT - this.tw) * 62 - this.twv * 15) * Math.min(dt, .034); this.tw += this.twv * Math.min(dt, .034); if (s.snap) { this.tw = goalT; this.twv = 0; }
    this.st += ((s.stand ? 1 : 0) - this.st) * (1 - Math.exp(-dt * 7)); this.hk += ((s.hit ? 1 : 0) - this.hk) * (1 - Math.exp(-dt * 11)); const tw = this.tw, st = this.st, bat = this.hk, wet = 1 - Math.min(1, s.air * 2);
    const f = _a.copy(s.fwd).normalize(), u = _b.copy(s.up).addScaledVector(f, -s.up.dot(f)).normalize(), r = _c.crossVectors(f, u);
    this.fy = f.y; this.ry = r.y; this.qT.setFromRotationMatrix(_m.makeBasis(f, u, r));
    this.qT.multiply(_q.setFromAxisAngle(_x.set(0, 1, 0), -sl * .95)) // rabeta escorrega na rasgada
      .multiply(_q.setFromAxisAngle(_x.set(1, 0, 0), lean * .58 * (1 - .75 * (this.hsv || 0)) + wet * Math.sin(T * 5.7 + 1) * .016)).multiply(_q.setFromAxisAngle(_x.set(0, 0, 1), .06 + this.po * -.05 + wet * Math.sin(T * 7.3) * .011));
    if (gb > .001) this.qT.multiply(_q.setFromAxisAngle(_x.set(1, 0, 0), sg * (.42 * gI + .36 * gS + .08 * gD))).multiply(_q.setFromAxisAngle(_x.set(0, 0, 1), .06 * gI + .16 * gS + .2 * gD)); // grab: a borda sobe até a mão
    if (s.snap) this.q.copy(this.qT); else this.q.slerp(this.qT, 1 - Math.exp(-dt * 16));
    const o = this.board; o.quaternion.copy(this.q); o.position.copy(s.pos); this.rest(dt, s); const Q = o.quaternion;
    const F = this.F.set(1, 0, 0).applyQuaternion(Q), BU = _u.set(0, 1, 0).applyQuaternion(Q), side = this.R.set(0, 0, 1).applyQuaternion(Q);
    o.position.addScaledVector(BU, .05);
    const at = (x, y, z) => V().copy(o.position).addScaledVector(F, x * S).addScaledVector(BU, y * S).addScaledVector(side, z * S);
    const U = this.U.copy(BU).lerp(UP, .3 - .14 * gb + .3 * Math.max(0, sg * side.y) * (1 - gb) * (1 - tb) * (1 - Math.min(1, s.air * 2)) * Math.max(0, 1 - Math.abs(lean) * 1.6)).addScaledVector(side, lean * .30).normalize(), toe = V().copy(side).multiplyScalar(-sg); // toe = lado dos dedos do pé
    const dk = damp('dk', s.duck && !s.stand ? 1 : 0, sg < 0 ? 9.5 : 17), dkF = sg > 0 ? dk : 0, dkB = sg < 0 ? dk : 0; // atrasando no tubo: de frente, um toque da mão de trás na parede; de costas, segura a borda
    const hs = this.hsv = THREE.MathUtils.clamp(damp('hs', s.state === 'house' ? 1 : 0, 9), 0, 1); if (hs > .01) U.lerp(UP, (sg < 0 ? .6 : .8) * hs * (1 - Math.max(0, BU.y))).normalize(); // batida do oito: a parede está em pé, o corpo procura ficar por cima da prancha
    if (tb > .01) { const an = BU.angleTo(UP), hi = 1 - THREE.MathUtils.smoothstep(BU.y, .1, .5), go = Math.min(.85, an * (.35 * hi + .42 * dkB)) * tb; if (an > .05) U.applyAxisAngle(_x.crossVectors(BU, UP).normalize(), go).normalize(); } // no tubo o corpo fica de pé ao lado da parede, em vez de sair deitado dela; quanto mais alto na onda, mais isso conta
    // agarrando de frente, só o tronco sobe e busca a parede; quadril, pernas e pés ficam na base que já estavam
    const UT = U.clone(); if (dkF > .001) { const an = U.angleTo(UP); if (an > .05) UT.applyAxisAngle(_x.crossVectors(U, UP).normalize(), Math.min(.8, an * .8) * dkF * tb).normalize(); }
    // peso do corpo: cada tranco da prancha comprime o joelho e balança tronco e braços, que voltam como mola
    const hh = Math.min(.034, Math.max(.004, dt)), w = this.sw, wv = this.swv;
    if (s.snap || !this.pp) { this.pp = (this.pp || V()).copy(s.pos); this.vel.set(0, 0, 0); w.set(0, 0, 0); wv.set(0, 0, 0); this.lag.set(0, 0, 0); }
    const v1 = V().subVectors(s.pos, this.pp).divideScalar(hh).clampLength(0, 18), ac = this.vel.clone().negate(); this.pp.copy(s.pos); this.vel.lerp(v1, 1 - Math.exp(-hh * 14)); ac.add(this.vel).divideScalar(hh).clampLength(0, 26);
    for (const [c, d, g, K, C, m] of [['x', F, .3, 55, 8.5, .13], ['y', U, .5, 85, 10, .11], ['z', side, .3, 55, 8.5, .13]]) { wv[c] += (-g * ac.dot(d) - K * w[c] - C * wv[c]) * hh; w[c] = THREE.MathUtils.clamp(w[c] + wv[c] * hh, -m, m); }
    this.lag.lerp(w, 1 - Math.exp(-hh * 8)); const lg = this.lag; // os braços chegam depois do tronco
    if (s.grabKind === 'Superman') U.lerp(BU, s.grab).normalize(); // na vertical, "para cima" é o deck da prancha
    const mixv = (...a) => { const v = V(); for (let i = 0; i < a.length; i += 2) v.addScaledVector(a[i], a[i + 1]); return v; };
    // pés: o de trás em cima das quilhas, o da frente logo depois do meio
    const kind = s.grabKind, pig = Math.max(tb, .9 * dkB) * (1 - st) * dkB, // tubo de backside: só agacha e segura a borda quando atrasa
       sup = kind === 'Superman' ? s.grab : 0, xB = this.bd.pad ? -.60 : -.42, xF = xB + (this.bd.pad ? .58 : .62), mid = (xB + xF) / 2, /* pé de trás no começo do deck e base aberta, em triângulo */ fF = at(xF, .115, .02 * sg), fB = at(xB, .125, .02 * sg), B = this.bs, hk = this.size, wide = this.bd.wid / .243, bob = Math.sin(T * 5.1) * .008 + Math.sin(T * 2.7) * .01 + wet * Math.sin(T * 11 + Math.sin(T * 3.1) * 2) * .005, fr = 1 - sup;
    if (s.snap) this.nose = this.tenP = 0; this.nose = THREE.MathUtils.clamp(this.nose + (s.nosing ? dt / 1.7 : -dt / 1.2), 0, 1); this.tenP += ((s.ten ? 1 : 0) - this.tenP) * (1 - Math.exp(-dt * 6));
    const ns = this.nose, nb = (s.bal || 0) * ns, tip = THREE.MathUtils.smoothstep(ns, .8, 1), go = Math.sin(Math.PI * ns), stp = Math.sin(ns * Math.PI * 4) * go; // longboard: anda até o bico
    if (ns > 0) { // passada cruzada: um pé por vez sai do deck, passa pela frente do outro e pisa
      const E = THREE.MathUtils.smoothstep, run = (path, foot, cross) => {
        let x = path[0][1], up = 0, z = 0; for (let i = 1; i < path.length; i++) { const [a, x1] = path[i], b = path[i][2], k = E(ns, a, b); x += (x1 - path[i - 1][1]) * k; const l = Math.sin(Math.PI * k); up += l; z += l * cross; }
        foot.copy(at(x, .115 + .14 * Math.pow(Math.max(0, x) / 1.45, 2) + up * .16, .02 * sg - sg * z)); // sg * z: desvia para o lado dos dedos para não bater na outra perna
      };
      run([[0, xB], [0, .5, .25], [.5, 1.16, .75]], fB, .13); run([[0, xF], [.25, .86, .5], [.75, 1.47, 1]], fF, .04);
      if (this.tenP > .01) fB.lerp(at(1.45, .255, .13 * sg), this.tenP).addScaledVector(BU, Math.sin(Math.PI * this.tenP) * .06); // Hang Ten: o outro pé também vai para a ponta
    }
    // jogo de corpo: comprime na cavada e estende no LIP; o peso vai para o pé de trás na curva e para o da frente na linha
    const kb = s.snap ? 1 : 1 - Math.exp(-dt * 7), al = Math.min(1, Math.abs(lean) * 1.2), end = THREE.MathUtils.smoothstep(this.arc, .3, .85), dry1 = 1 - Math.min(1, s.air * 2), calm = (1 - al) * dry1 * (1 - tb) * (1 - ns);
    this.cmp += ((al * (this.topT ? .05 - .14 * end : .08) * dry1 * (1 - tb) + calm * Math.sin(T * 2.3) * .028) - this.cmp) * kb; this.wgt += ((al * .13 + sl * .07 + bat * .05) * dry1 * (1 - tb) - calm * (.05 + .035 * Math.sin(T * 2.3 + .9)) - this.wgt) * kb;
    const snp = damp('snp', this.topT ? Math.max(THREE.MathUtils.smoothstep(sl, .06, .3), bat, .85 * THREE.MathUtils.smoothstep(this.arc, .02, .14) * THREE.MathUtils.smoothstep(Math.abs(lean), .3, .7)) * Math.min(1, Math.abs(lean) * 1.6) : 0, 18), flo = damp('flo', s.state === 'float' ? 1 : 0, 9), fs = lean * sg > 0 ? 1 : 0; // fs: curva para o calcanhar (de frente para a onda)
    // força da curva: um toquinho mal mexe nos braços; só a curva puxada de verdade abre, e devagar
    const pull = damp('pull', THREE.MathUtils.smoothstep(Math.abs(lean), .22, .95), 7);
    const heel = V().copy(toe).negate(), hB = sg < 0 ? THREE.MathUtils.clamp(-lean * 1.4, 0, 1) * (1 - tb) * (1 - .8 * hs) : 0; // hB: cavando de costas, a curva é no calcanhar e o corpo cai para dentro dela
    const run = damp('run', calm * (1 - st), 9), po = this.po; // na linha, acelerando: agachado, peito para o bico; o embalo comprime e estica
    const pel = V().copy(fF).lerp(fB, .5 + this.wgt * (1 - ns)).addScaledVector(U, (Math.max(.60, .75 - this.cmp * .7 - cr * .15 - run * .07 - pig * .1 - sl * .04 + st * .05 - Math.min(1, s.air) * .1) - .05 * gb + bob) * B).addScaledVector(side, (tw * .055 + bat * .03) * B).addScaledVector(toe, st * .09 * B).addScaledVector(toe, (-.07 - cr * .09) * B).addScaledVector(F, -cr * .03);
    pel.addScaledVector(U, (w.y + po * (.05 + run * .06) + ns * .05 + go * .07 + Math.abs(stp) * .025) * B * fr).addScaledVector(F, (w.x * .6 + Math.sin(T * .9) * .018 + nb * .13 - tip * .05) * B * fr).addScaledVector(side, w.z * .5 * B * fr);
    if (sup) { pel.lerp(at(-.52, .40, 0), sup); fF.lerp(at(-1.33, .47, .085 * sg), sup); fB.lerp(at(-1.29, .52, -.085 * sg), sup); } // Superman: corpo esticado atrás da prancha
    const tB = sg < 0 ? THREE.MathUtils.clamp(lean * 2.2, 0, 1) * (1 - tb) * (1 - st) : 0; pel.addScaledVector(toe, .2 * tB * B); // de costas virando para baixo a curva é nos dedos: o quadril entra junto, sem atrasar
    pel.addScaledVector(toe, -.44 * pig * B).addScaledVector(F, -.1 * pig * B); // de costas no tubo o quadril sai da prancha e vai para a parede
    // tronco aberto para a frente da prancha, girando junto com a curva
    const open = (sg > 0 ? .62 : .82) + tb * .12, cd = mixv(toe, Math.cos(open), F, Math.sin(open) + .45 * snp * (1 - bat), side, tw * (.42 + .2 * snp * fs) + bat * Math.sign(tw || 1) * .45, F, sl * -.12);
    const tor = mixv(UT, 1, toe, (.05 + cr * .34) * (1 - 1.5 * hB) + gI * .3 + gS * .3 + gD * .12 + pig * .22 - st * .2, F, -st * .12 + .14 + cr * .14 + gS * .16 - gI * .06 + gD * .5, F, run * (.34 - po * .16), toe, run * .1 * (1 - hB), F, pig * .3, side, tw * (.2 + .22 * hB) + w.z * 1.7, F, w.x * 1.7 + Math.sin(T * 1.3) * .025, toe, -w.y * .9, F, nb * .8 - tip * .16).normalize();
    // rasgada em duas fases: puxa para inverter e depois desinverte, passando pelos quadros RASG conforme a direção da prancha
    const wn0 = V().copy(s.up).normalize(), dn = V().crossVectors(_x.set(1, 0, 0), wn0), dir = Math.atan2(s.fwd.dot(dn), s.fwd.x), rz = this.rasg(dt, s, dir, lean, bat, tb, damp), K = keyAt(sg > 0 ? RASG : RASGB, this.rz.p), kv = a => mixv(F, a[0], UP, a[1], toe, a[2], BU, a[3] || 0);
    if (rz > .001) { const h = K[0]; pel.lerp(at(h[0] + mid + .23, (h[1] + .08) * hk, 0).addScaledVector(toe, h[2]).addScaledVector(UP, h[3] + w.y * B), rz); tor.lerp(kv(K[1]).normalize(), rz).normalize(); cd.lerp(kv(K[2]).normalize(), rz); }
    if (dk > .001) { pel.addScaledVector(U, -.04 * dkB * B).addScaledVector(toe, .16 * dkF * tb * B); tor.addScaledVector(toe, .3 * dkF).normalize(); cd.addScaledVector(F, .2 * dk + .9 * dkB); } // de costas, o peito vira para a saída do tubo
    { const loc = (n, v, w) => { const a = damp(n + 'x', v.dot(F), w), b = damp(n + 'y', v.dot(BU), w), c = damp(n + 'z', v.dot(side), w); v.set(0, 0, 0).addScaledVector(F, a).addScaledVector(BU, b).addScaledVector(side, c); return v; };
      const w0 = rz * .75, p0 = pel.clone(), t0 = tor.clone(), c0 = cd.clone(); pel.sub(o.position); loc('p', pel, 17 + rz * 20).add(o.position); loc('t', tor, 15 + rz * 22).normalize(); loc('c', cd, 14 + rz * 22); if (w0 > .01) { pel.lerp(p0, w0); tor.lerp(t0, w0).normalize(); cd.lerp(c0, w0); } /* na rasgada a prancha gira rápido: o tronco não pode ficar para trás */ }
    if (sup) tor.lerp(mixv(F, 1, U, .12), sup).normalize();
    if (sup) cd.lerp(mixv(U, -1, F, .1), sup * .97); const cd0 = cd.clone(), sx = V(); // sx: ombro direito
    const shAt = m => mixv(pel, 1, hU, .065 * B, tor, .38 * B, sx, m * this.sw2 * B), hU = mixv(U, 1, toe, .1).normalize(); if (sup) hU.lerp(F, sup * .97).normalize();
    // onde cada mão agarra: [força, punho logo acima da borda, dedos fechando por baixo]
    const rail = (x, sd) => { const zz = curve(this.bd.W, THREE.MathUtils.clamp((x * S - shift(this.bd)) / (this.bd.len * S) + .5, 0, 1)); return [at(x, .1, sd * (zz + .02)), mixv(BU, -1, side, -sd * .06)]; }, both = kind === 'Double Grab' || sup > 0;
    // a mão leva um tempinho para chegar na borda e para soltar, sempre na mesma cadência
    const reach = (i, go) => this.hs[i] = THREE.MathUtils.clamp(damp('h' + i, go * 1.03, 13), 0, 1), ga = s.grab > .4 ? 1 : 0;
    const holds = [[reach(0, both || kind === 'Slob' ? ga : 0), ...(sup ? rail(.31, sg) : both ? rail(xF + .1, sg) : rail(xF + .17, -sg))], [reach(1, both || kind === 'Indy' ? ga : pig > .5 ? 1 : 0), ...(sup ? rail(.31, -sg) : pig > .1 ? rail(xF - .16, -sg) : rail(mid - .06, -sg))]];
    if (sg > 0) { // mão na parede: o ponto da água ao lado do ombro de trás, um pouco para a rabeta
      const w = reach(2, dk * (1 - THREE.MathUtils.smoothstep(this.gap || 0, 2, 2.6))); this.touch = 0; if (dk < .01) this.gap = 0; if (dk > .01) { const sh = this.jp.shL, p = V().copy(sh).addScaledVector(F, (-.12 - .5 * Math.max(0, .85 - (this.gap || .85))) * B).addScaledVector(toe, .3 * B).addScaledVector(U, -.34 * B); this.water(p, _hf, null); p.copy(_hf.pos).addScaledVector(_hf.normal, -.02); const d = p.clone().sub(sh), l = d.length(), mx = (LEN.up + LEN.fore) * hk * .95; if (l > mx) p.copy(sh).addScaledVector(d.normalize(), mx); this.touch = l < mx * 1.08 ? w : 0; this.gap = this.gap ? this.gap + (l / mx - this.gap) * (1 - Math.exp(-hh * 14)) : l / mx; holds[1] = [Math.max(w, holds[1][0]), p, mixv(F, -.9, _hf.normal, -.2), .55]; }
    }
    if (sg < 0) { // de costas, a mão da frente acompanha a parede ao lado do ombro; ela não puxa o corpo (peso 0)
      const w = reach(2, pig > .5 ? 1 : 0); if (w > .01 && s.air < .01) { const sh = this.jp.shL && (sg > 0 ? this.jp.shR : this.jp.shL), p = V().copy(sh).addScaledVector(F, .34 * B).addScaledVector(UP, -.1 * B); this.water(p, _hf, null); p.copy(_hf.pos).addScaledVector(_hf.normal, .01); const d = p.clone().sub(sh), l = d.length(), mx = (LEN.up + LEN.fore) * hk * .95; if (l > mx) p.copy(sh).addScaledVector(d.normalize(), mx); if (holds[0][0] < .01) holds[0] = [w, p, mixv(F, .5, UP, .25, _hf.normal, -.5), 0]; }
    }
    const pel0 = pel.clone(), tor0 = tor.clone(), loc2 = (n, v, w) => { const a = damp(n + 'x', v.dot(F), w), b = damp(n + 'y', v.dot(BU), w), c = damp(n + 'z', v.dot(side), w); return v.set(0, 0, 0).addScaledVector(F, a).addScaledVector(BU, b).addScaledVector(side, c); };
    let yaw = 0; const c0 = .68 - .2 * gD - .1 * gS, turnC = y => { cd.copy(cd0).addScaledVector(tor, -cd0.dot(tor)).normalize(); sx.crossVectors(cd, tor); if (y) { const c = Math.cos(y), n = Math.sin(y), sx0 = _y.copy(sx); sx.multiplyScalar(c).addScaledVector(cd, n); cd.multiplyScalar(c).addScaledVector(sx0, -n); } };
    turnC(0); const wp = V(), wn = V();
    for (let it = 0; it < 12; it++) { // agacha, gira o ombro e inclina até o braço alcançar
      for (const [i, m] of [[0, sg], [1, -sg]]) {
        const p = holds[i][1], w = holds[i][0] * (holds[i][3] ?? 1); if (w < .01) continue; const d = _x.copy(p).sub(shAt(m)), far = d.length() - (LEN.up + LEN.fore) * hk * .94; if (far <= 0) continue;
        d.normalize(); pel.addScaledVector(d, far * .34 * w); if (sup) continue;
        yaw = THREE.MathUtils.clamp(yaw + m * d.dot(cd) * far / (this.sw2 * B) * .3 * w, -.6, .6);
        tor.addScaledVector(d, far / (.38 * B) * .45 * w).normalize(); const c = tor.dot(hU); if (c < c0) tor.addScaledVector(hU, -c).normalize().multiplyScalar(Math.sqrt(1 - c0 * c0)).addScaledVector(hU, c0); // o tronco tem limite; o resto é joelho
      }
      if (pig > .01) { // de costas no tubo: o quadril e a coxa de trás encostam na parede, sem entrar nela
        const hp = _y.copy(pel).addScaledVector(F, -.09 * B); if (it % 4 === 0) { this.water(hp, _hf, null); wp.copy(_hf.pos); wn.copy(_hf.normal); hp.copy(pel).addScaledVector(F, -.09 * B); }
        const e = hp.sub(wp).dot(wn); this.wallD = e; pel.addScaledVector(wn, THREE.MathUtils.clamp(.115 * B - e, -.12, .12) * .6 * pig);
      }
      if (!sup) { const low = pel.clone().sub(o.position).dot(BU) - .33 * B; if (low < 0) pel.addScaledVector(BU, -low * Math.min(1, gb * 1.2)); } // não senta na prancha
      turnC(yaw);
    }
    this.rub = damp('rub', pig > .5 && this.wallD < .16 ? 1 : 0, 12); // coxa encostada: espirra água (main.js)
    pel.sub(pel0); pel.copy(loc2('gp', pel, 34)).add(pel0); tor.sub(tor0); loc2('gt', tor, 34).add(tor0).normalize(); turnC(damp('gy', yaw, 30));
    for (let it = 0; it < 4; it++) for (const [i, m] of [[0, sg], [1, -sg]]) { const p = holds[i][1], w = holds[i][0] * (holds[i][3] ?? 1); if (w < .01) continue; const d = _x.copy(p).sub(shAt(m)), far = d.length() - (LEN.up + LEN.fore) * hk * .985; if (far > 0) pel.addScaledVector(d.normalize(), far * w * w * w); } // a sobrinha que faltar, o corpo acompanha a mão
    const hd0 = mixv(toe, .84, F, .5, side, lean * .16 + tw * .16); if (sup) { hd0.lerp(mixv(U, -1), sup * .97); hd0.addScaledVector(hU, -hd0.dot(hU)).normalize(); }
    // base de surf: na onda o joelho nunca estica todo
    { const w = (1 - sup) * (1 - gb) * (1 - st) * (1 - Math.min(1, ns * 4)) * (1 - Math.min(1, s.air)), hx = V().crossVectors(hd0, hU).normalize(), mx = (LEN.thigh + LEN.shin) * hk * .915;
      if (w > .01) for (let it = 0; it < 3; it++) for (const m of [1, -1]) { const d = (m === sg ? fF : fB).clone().sub(mixv(pel, 1, hx, m * .088 * B, hU, -.04 * B)), l = d.length(); if (l > mx) pel.addScaledVector(d, (l - mx) / l * w); } }
    this.bone('hips', pel, hU, hd0);
    const sp = mixv(pel, 1, hU, .065 * B), ch = mixv(sp, 1, tor, .155 * B), nk = mixv(ch, 1, tor, .31 * B);
    this.bone('spine', sp, mixv(hU, .4, tor, .6), mixv(hd0, .5, cd, .5)); this.bone('chest', ch, tor, cd);
    const look = mixv(F, 1, side, tw * .75 + bat * tw * .4, UP, -.1 - .45 * snp - (s.air ? .25 : 0) + THREE.MathUtils.clamp(this.vel.y * .05, -.3, .3), cd, .25 * (1 - sup)).normalize().lerp(kv(K[3]).normalize(), rz).normalize(), hu = mixv(U, .6, UP, .4, tor, .15); this.bone('head', nk, hu, look); this.jp.head.copy(nk).addScaledVector(hu, .2 * B);
    this.mid.copy(ch); this.chestQ.setFromRotationMatrix(_m.makeBasis(sx, tor, V().copy(cd).negate())); const tq = THREE.MathUtils.clamp(-lean * sg, -1, 1); // tq > 0: curva para o lado dos dedos
    // que curva é essa? decide quando ela começa: para baixo (cutback, batida, rasgada) ou para cima (cavada), e conta o quanto já girou
    { const d = Math.abs(lean) < .16 ? 0 : Math.sign(lean); if (d !== this.turnD) { this.turnD = d; if (d) { this.arc = 0; this.topT = F.x > -.2 ? d > 0 : this.fy > (d < 0 ? -.1 : .1); } if (bat > .5) this.topT = true; // indo para a frente, virar para baixo é curva de cima e virar para cima é cavada; voltando para a espuma, vale se está subindo
      } this.arc += d ? dt * Math.min(1, Math.abs(lean) * 1.2) : 0; }
    // pressão da invertida: cresce com o tranco do tronco e solta devagar. Toque leve quase não conta
    { const x = s.snap ? 0 : THREE.MathUtils.smoothstep(Math.abs(this.twv), 1.1, 4.2) * Math.sign(this.twv), p = this.press || 0; this.press = s.snap ? 0 : p + (x - p) * (1 - Math.exp(-dt * (Math.abs(x) > Math.abs(p) || x * p < 0 ? 11 : 5.5))); }
    const reach0 = Math.max(holds[0][0], holds[1][0]), o3 = V(), e = V(), hx = V().crossVectors(hd0, hU).normalize();
    for (const [n, m] of [['R', 1], ['L', -1]]) {
      const isF = m === sg; // direito na frente = goofy
      const hip = mixv(pel, 1, hx, m * .088 * B, hU, -.04 * B), foot = isF ? fF.clone() : fB.clone();
      // joelhos para o lado dos dedos; o de trás entra na direção da frente
      const pole = isF ? mixv(toe, .84 - .3 * dkB, F, .62, U, .12, BU, .75 * dkB) : mixv(toe, .94 - .5 * dkB, F, .42 + .6 * dkB, U, .32 - .8 * dkB), fd = mixv(toe, 1, F, isF ? .8 : .1), fu = BU.clone();
      if (sup) { pole.lerp(mixv(BU, -1), sup); fd.lerp(mixv(F, -1, BU, -.4), sup); fu.lerp(mixv(BU, -1, F, .4), sup); } // pernas juntas, joelho para a prancha e ponta do pé esticada
      this.joint(hip, foot, LEN.thigh * hk, LEN.shin * hk, pole, e);
      this.bone('thigh' + n, hip, mixv(e, 1, hip, -1), pole); this.bone('shin' + n, e, mixv(foot, 1, e, -1), pole);
      this.bone('foot' + n, foot, fd, fu); this.kn[n].copy(e);
      // braços: alvo da mão no referencial do peito (para fora, para cima, para a frente), com transição suave
      const sh = shAt(m), ai = isF ? 0 : 1, h = this.hand[ai], hv = this.handV[ai], P = ARMS.trim[ai], g = [P[0], P[1], P[2], P[3]], blend = (p, w) => { for (let i = 0; i < 4; i++) g[i] += (p[ai][i] - g[i]) * w; };
      const toeS = tq >= 0, wl = pull + (Math.min(1, Math.abs(tq) * 1.25) - pull) * Math.max(bat, flo);
      if (this.topT) { blend(toeS ? ARMS.cutB : ARMS.cut, wl); blend(ARMS.junto, wl * snp * (1 - bat)); blend(toeS ? ARMS.asa : ARMS.rasg, wl * snp * bat); } else blend(toeS ? ARMS.low : ARMS.lowB, wl);
      blend(ARMS.tube, tb); blend(ARMS.air, Math.min(1, s.air) * (1 - (this.topT ? wl * snp : 0))); blend(ARMS.float, flo); blend(ARMS.stand, st);
      g[1] += Math.sin(T * 1.7 + m) * .02 + po * (.05 + run * .16) + ns * .16 + (isF ? -1 : 1) * nb * .35 - THREE.MathUtils.clamp(lg.y, -.1, .1) * .8;
      // braço vivo: acompanha o embalo, chega depois do tronco nas trocas de curva e equilibra sozinho na linha
      { const a = (1 - rz) * (1 - dk) * (1 - st) * (1 - Math.min(1, s.air * 2)) * (1 - Math.max(holds[0][0], holds[1][0])), sw = THREE.MathUtils.clamp(this.twv * .12, -.45, .45), k = isF ? 1 : -1;
        const fl = (1 - dk) * (1 - st) * (1 - Math.min(1, s.air * 2)) * (1 - Math.max(holds[0][0], holds[1][0])) * (1 - rz * .65), j = this.press * side.dot(sx) * m, out = Math.max(0, -j) * (isF ? 1 : .6), inn = Math.max(0, j); // o braço que fica para trás abre; o que vai na frente é apertado contra o corpo
        g[0] += fl * (out * .32 - inn * .14); g[1] += fl * (out * .24 - inn * .12); g[2] += fl * (inn * .26 - out * .12); g[3] += fl * (inn * 16 - out * 8);
        g[0] += a * (Math.sin(T * 1.25 + m * 1.3) * .06 + Math.abs(sw) * .45); g[1] += a * (Math.sin(T * 2.1 + m * 1.4) * .06 + po * (isF ? .20 : -.14) + Math.abs(sw) * .5); g[2] += a * (k * (sw * .7 + po * .22) + Math.sin(T * 1.7 + m) * .05); g[3] += a * (Math.sin(T * 1.9 + m * 2) * 5 + po * k * 14); if (a > .5) g[1] = Math.min(g[1], .02); }
      const fg = Math.min(1, s.air * 2) * holds[1 - ai][0] * (1 - holds[ai][0]) * (sup ? 0 : 1);
      if (fg > .01) { const o = isF ? mixv(sx, m * .75, F, .45, UP, .2, cd, .2).normalize() : mixv(sx, m * .8, UP, .7, BU, .25, cd, .1).normalize(), w = fg * fg * (3 - 2 * fg); [m * o.dot(sx), o.dot(tor), Math.max(-.3, o.dot(cd)), isF ? 34 : 42].forEach((v, i) => { g[i] += (v - g[i]) * w; }); } // braço livre do grab: abre para o alto, do lado oposto, equilibrando
      if (fg > .01) { const l = Math.hypot(g[0], g[1], g[2]) || 1, c = (g[0] * h.x + g[1] * h.y + g[2] * h.z) / l, v = (isF ? THREE.MathUtils.smoothstep(-c, -.6, .3) * fg : 0), up = o3.copy(UP).multiplyScalar(.9).addScaledVector(BU, .5).addScaledVector(sx, m * .5); g[0] = g[0] / l + v * 1.6 * m * up.dot(sx); g[1] = g[1] / l + v * 1.6 * up.dot(tor); g[2] = g[2] / l + v * 1.6 * up.dot(cd); } // se está longe do alvo, vai por fora e por cima
      if (rz > .01) { const o = keyAt(RARM, this.rz.p)[ai]; o.forEach((v, i) => { g[i] += (v - g[i]) * rz; }); } // rasgada: braços do quadro atual
      if (dk > .01 && isF) { const o = (sg > 0 ? mixv(F, .55, tor, -.75, toe, .35) : mixv(BU, -.7, heel, .3, F, .55)).normalize(); [m * o.dot(sx), o.dot(tor), o.dot(cd), sg > 0 ? 34 : 14].forEach((v, i) => { g[i] += (v - g[i]) * dk; }); } // braço livre: de frente, dobrado apontando a saída; de costas, esticado para trás, riscando a parede
      // chega no alvo sem passar do ponto e com velocidade de braço de gente; o de trás vem um pouco depois
      if (s.snap) { h.set(g[0], g[1], g[2]).normalize(); hv.set(0, 0, 0); this.flex[ai] = g[3]; }
      else { const slow = (1 - bat) * (1 - Math.min(1, s.air * 2)) * (1 - Math.max(reach0, dk)), wn = (isF ? 10.5 : 8.5) - 2 * slow + fg * (isF ? 14 : 18); for (let i = 0; i < 2; i++) { const t = hh / 2; hv.addScaledVector(_x.set(g[0], g[1], g[2]).normalize().sub(h), wn * wn * t).multiplyScalar(1 / (1 + 2 * wn * t)).clampLength(0, 4.6 - .8 * slow + fg * 8); _y.copy(h).normalize(); h.addScaledVector(hv, t).normalize(); const an = _y.angleTo(h), mxA = (7 + fg * 5) * t; if (an > mxA) h.copy(_y.lerp(h, mxA / an)).normalize(); } this.flex[ai] += (g[3] - this.flex[ai]) * (1 - Math.exp(-hh * 7)); }
      const ud = mixv(sx, m * h.x, tor, h.y, cd, h.z).normalize();
      const bd2 = mixv(cd, 1, tor, .45, sx, -m * .15); bd2.addScaledVector(ud, -bd2.dot(ud)).normalize(); // o cotovelo só dobra para a frente e para cima
      const fx = this.flex[ai] * Math.PI / 180, el = mixv(sh, 1, ud, LEN.up * hk), hand = mixv(el, 1, ud, Math.cos(fx) * LEN.fore * hk, bd2, Math.sin(fx) * LEN.fore * hk), hd = mixv(hand, 1, el, -1).normalize();
      const hold = holds[ai][0], pl = mixv(el, 1, sh, -1);
      if (hold > .01) { const E = hold; { const d0 = hand.clone().sub(sh), d1 = holds[ai][1].clone().sub(sh), l = d0.length() * (1 - E) + d1.length() * E; d0.normalize(); d1.normalize(); hand.copy(d0).applyQuaternion(new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(d0, d1), E)).multiplyScalar(l).add(sh); } /* em arco, girando pelo ombro */ hd.lerp(holds[ai][2], E).normalize(); pl.lerp(sup ? mixv(sx, m * .35, tor, -.8, cd, -.5) : mixv(sx, m * .8, tor, -.1, cd, -.35), E * .8); } // agarrou: a mão fecha na borda
      this.joint(sh, hand, LEN.up * hk, LEN.fore * hk, pl, e); this.miss[ai] = hold > .99 ? hand.distanceTo(holds[ai][1]) : 0;
      this.jp['hip' + n].copy(hip); this.jp['ank' + n].copy(foot); this.jp['sh' + n].copy(sh); this.jp['wri' + n].copy(hand);
      // cada osso só balança a partir do osso anterior, sem rodar em torno de si: é o que evita a torção
      const q = this.chestQ.clone(); this.swingBone('up' + n, sh, mixv(e, 1, sh, -1), q); this.swingBone('fore' + n, e, mixv(hand, 1, e, -1), q); this.swingBone('hand' + n, hand, hd, q);
    }
    this.caps(this.jp);
  }

  // ---------- vaca: o corpo vira um boneco solto (pontos ligados por distâncias) e a prancha voa por conta própria ----------
  startWipe(s) {
    const B = this.bs, J = this.jp, F = this.F, why = s.why || 'lip', v = this.vel.clone().clampLength(0, 7), w = V(), R = Math.random;
    if (why === 'lip') { v.multiplyScalar(.4).add(V(0, -2.4, 2)); w.set(5, 0, 0); } // o lip joga para a frente e para baixo
    else if (why === 'spin' || why === 'nose') { v.multiplyScalar(.5).add(V(.6, 0, .8)); w.crossVectors(UP, F).multiplyScalar(4.5); } // a borda enterra e ele passa por cima do bico
    else { v.multiplyScalar(.3).add(V(-2, -.4, 1.2)); w.set(4.5, 0, 2.5); }
    v.y = Math.min(v.y, .8); // ninguém é cuspido para cima
    w.y += (R() - .5) * 4; const c = V(); for (const n of CORE) c.addScaledVector(J[n], .25);
    const P = {}; for (const n of DOLL) P[n] = { p: J[n].clone(), o: V(), v: v.clone().add(V().crossVectors(w, V().subVectors(J[n], c))) };
    const L = [], link = (a, b, d, soft) => L.push([P[a], P[b], d * B, soft]), side = Math.hypot(.485, this.sw2 - .088), dia = Math.hypot(.485, this.sw2 + .088), leg = (LEN.thigh + LEN.shin) / S, arm = (LEN.up + LEN.fore) / S;
    link('hipR', 'hipL', .176); link('shR', 'shL', this.sw2 * 2); link('hipR', 'shR', side); link('hipL', 'shL', side); link('hipR', 'shL', dia); link('hipL', 'shR', dia); link('head', 'shR', .33); link('head', 'shL', .33);
    for (const n of ['R', 'L']) { link('hip' + n, 'ank' + n, leg * .97, .42); link('sh' + n, 'wri' + n, arm * .97, .35); } // com folga: dobra, mas não estica além da conta
    link('ankR', 'ankL', 9, .16 / 9);
    const o = this.board, bv = this.vel.clone().clampLength(0, 6).multiplyScalar(.5).add(why === 'spin' ? V(.5, 1.4, .2) : V((R() - .5) * 2, 2.4, 1.2));
    return { t: 0, P, L, w, seed: R() * 9, f: newFrame(), q: null, bf: newFrame(), bq: null, bp: o.position.clone(), bv, bw: V((R() - .5) * 7, (R() - .5) * 5, (R() < .5 ? -1 : 1) * (3 + R() * 3)), bQ: o.quaternion.clone() };
  }
  // o mesmo, mas olhando a onda inteira, com a crista e as costas: é a água que o corpo encontra na vaca
  sea(p, f) {
    let q = 9, best = 1e9; const near = i => { point(p.x, i, _x); const d = _x.distanceToSquared(p); if (d < best) { best = d; q = i; } };
    for (let i = 3.6; i < 16.6; i += .4) near(i); for (let k = .2; k > .02; k *= .5) { const c = q; near(c - k); near(c + k); }
    frame(p.x, q, f); return q;
  }
  // plano da água mais perto do ponto p
  water(p, f, q) {
    if (q === null) { let best = 1e9; for (let i = 9; i < 16; i += .5) { frame(p.x, i, f); const d = f.pos.distanceToSquared(p); if (d < best) { best = d; q = i; } } }
    for (let i = 0; i < 2; i++) { frame(p.x, q, f); q = THREE.MathUtils.clamp(q + THREE.MathUtils.clamp(_x.subVectors(p, f.pos).dot(f.down) / f.len, -.5, .5), 8.6, 16.5); }
    frame(p.x, q, f); return q;
  }
  wipe(dt, s) {
    dt = Math.min(.034, dt); const g = this.rag ??= this.startWipe(s), P = g.P, B = this.bs, hk = this.size, c = V(), pull = V(), flow = V(), a = V(), h = dt / 2; g.t += dt; this.t += dt;
    const roll = Math.exp(-g.t * 1.2) * 5.5, T = g.t * 7 + g.seed, loose = Math.max(0, 1 - g.t / 2.2);
    for (const n of CORE) c.addScaledVector(P[n].p, .25); g.q = this.sea(c, g.f); const N = g.f.normal, W = g.f.pos;
    pull.subVectors(s.pos, c).multiplyScalar(3.4).clampLength(0, 11); pull.y *= .25;
    const soak = -a.subVectors(c, W).dot(N), sunk = g.in ? Math.min(1, (g.t - g.in) / 1.1) : 0, float = 23 * Math.max(.2, N.y) * (.65 + .35 * sunk); pull.addScaledVector(N, -Math.max(0, pull.dot(N))); if (soak < -.15) pull.multiplyScalar(.2); // no ar só cai; na água desce colado na parede, afunda e depois boia
    if (!g.in && a.subVectors(c, W).dot(N) < .12 && g.t > .15) { g.in = g.t; this.splash = 1; } // bateu na água
    for (let it = 0; it < 2; it++) {
      const x = this.frameOf(P);
      for (const n of DOLL) {
        const k = P[n], d = -a.subVectors(k.p, W).dot(N), wet = THREE.MathUtils.clamp(d / .16 + .2, 0, 1); k.o.copy(k.p);
        k.v.y += (d < -.15 ? -14 : -9.8 + THREE.MathUtils.clamp((d + .1) / .3, 0, 1) * float) * h; k.v.addScaledVector(pull, h * .9);
        if (wet > 0) { // dentro da água: a espuma arrasta e roda o corpo
          flow.copy(pull).add(a.subVectors(k.p, c).cross(_x.set(-roll, Math.sin(T * .5) * roll * .3, -roll * .35))); flow.x += Math.sin(T + k.p.y * 5) * .7 * loose; flow.y += Math.sin(T * 1.3 + k.p.x * 4) * .9 * loose;
          k.v.lerp(flow, 1 - Math.exp(-h * 5 * wet));
        }
      }
      if (g.in) { let out = 0; for (const n of CORE) out += P[n].v.dot(N) * .25; const up = Math.min(7, Math.max(0, soak - .35) * 7), go = out > .7 ? Math.max(up, .7) - out : out < up && soak > .35 ? (up - out) * .3 : 0; if (go) for (const n of DOLL) P[n].v.addScaledVector(N, go); } // depois que bateu, a água não solta mais o corpo nem deixa ele sumir no fundo
      for (const [n, m] of [['R', 1], ['L', -1]]) { // braços procurando apoio e pernas batendo, com pouca força
        const f1 = Math.sin(T + m * 1.6), f2 = Math.sin(T * .8 + m * 1.2);
        a.copy(P['sh' + n].p).addScaledVector(x.sx, m * .34 * B).addScaledVector(x.tor, (.14 + .26 * f1) * B).addScaledVector(x.cd, (.18 + .14 * f2) * B).sub(P['wri' + n].p); P['wri' + n].v.addScaledVector(a, h * 34);
        a.copy(P['hip' + n].p).addScaledVector(x.tor, (-.62 + .1 * f1) * B).addScaledVector(x.cd, (.2 + .22 * f2) * B).addScaledVector(x.sx, m * .1 * B).sub(P['ank' + n].p); P['ank' + n].v.addScaledVector(a, h * 26);
      }
      a.copy(P.shR.p).add(P.shL.p).multiplyScalar(.5).addScaledVector(x.tor, .28 * B).sub(P.head.p); P.head.v.addScaledVector(a, h * 90);
      for (const n of DOLL) P[n].p.addScaledVector(P[n].v, h);
      for (let i = 0; i < 6; i++) for (const [p, q, len, min] of g.L) {
        a.subVectors(q.p, p.p); const l = a.length() || 1e-4, want = min ? THREE.MathUtils.clamp(l, len * min, len) : len; if (want === l) continue;
        a.multiplyScalar((l - want) / l * .5); p.p.add(a); q.p.sub(a);
      }
      for (const n of DOLL) P[n].v.subVectors(P[n].p, P[n].o).divideScalar(h).clampLength(0, 13);
    }
    this.poseDoll(P, hk, B);
    // prancha solta: roda no ar, cai, boia deitada e a cordinha não deixa ir longe
    const bp = g.bp, bv = g.bv; g.bq = this.sea(bp, g.bf); const dep = -a.subVectors(bp, g.bf.pos).dot(g.bf.normal), bw = THREE.MathUtils.clamp(dep / .12 + .4, 0, 1), u = _u.set(0, 1, 0).applyQuaternion(g.bQ);
    bv.y -= 9.8 * dt; if (bw > 0) { bv.y += bw * 15 * Math.max(.2, g.bf.normal.y) * dt; flow.copy(pull); bv.lerp(flow, 1 - Math.exp(-dt * 3 * bw)); a.crossVectors(u, g.bf.normal).multiplyScalar(u.dot(g.bf.normal) < 0 ? -1 : 1); g.bw.addScaledVector(a, dt * 40 * bw).multiplyScalar(Math.exp(-dt * 3.5 * bw)); }
    const ank = P[this.front > 0 ? 'ankL' : 'ankR'].p; a.subVectors(bp, ank); const far = a.length(), max = 2.3; if (far > max) { bp.addScaledVector(a, (max / far - 1) * Math.min(1, dt * 9)); bv.addScaledVector(a, -(far - max) / far * 14 * dt); }
    bp.addScaledVector(bv, dt); const sp = g.bw.length(); if (sp > .01) g.bQ.premultiply(_q.setFromAxisAngle(_x.copy(g.bw).divideScalar(sp), sp * dt)).normalize();
    this.board.position.copy(bp); this.board.quaternion.copy(g.bQ); const D = {}; for (const n of DOLL) D[n] = P[n].p; this.caps(D);
  }
  frameOf(P) { // eixos do tronco: direita, para cima e para a frente do peito
    const tor = V().addVectors(P.shR.p, P.shL.p).sub(P.hipR.p).sub(P.hipL.p).normalize(), sx = V().subVectors(P.shR.p, P.shL.p); sx.addScaledVector(tor, -sx.dot(tor)).normalize();
    return { tor, sx, cd: V().crossVectors(tor, sx) };
  }
  poseDoll(P, hk, B) {
    const { tor, sx, cd } = this.frameOf(P), hm = V().addVectors(P.hipR.p, P.hipL.p).multiplyScalar(.5), hx = V().subVectors(P.hipR.p, P.hipL.p); hx.addScaledVector(tor, -hx.dot(tor)).normalize();
    const hd = V().crossVectors(tor, hx), pt = (a, d, k) => a.clone().addScaledVector(d, k * B), pel = pt(hm, tor, .04), sp = pt(pel, tor, .065), ch = pt(sp, tor, .155), nk = pt(ch, tor, .31), e = V(), pole = V();
    this.bone('hips', pel, tor, hd); this.bone('spine', sp, tor, V().addVectors(hd, cd)); this.bone('chest', ch, tor, cd); const hu = V().subVectors(P.head.p, nk).normalize(); this.bone('head', nk, hu.lerp(tor, .35), cd);
    this.mid.copy(ch); this.chestQ.setFromRotationMatrix(_m.makeBasis(sx, tor, V().copy(cd).negate()));
    for (const [n, m] of [['R', 1], ['L', -1]]) {
      const hip = P['hip' + n].p, foot = P['ank' + n].p.clone(), sh = P['sh' + n].p, hand = P['wri' + n].p.clone();
      pole.copy(hd).addScaledVector(hx, m * .25); this.joint(hip, foot, LEN.thigh * hk, LEN.shin * hk, pole, e); this.kn[n].copy(e); const shin = V().subVectors(foot, e), thigh = V().subVectors(e, hip);
      this.bone('thigh' + n, hip, thigh, pole); this.bone('shin' + n, e, shin, pole); shin.normalize(); this.bone('foot' + n, foot, V().copy(hd).addScaledVector(shin, .8 - hd.dot(shin)), V().copy(shin).negate().addScaledVector(hd, .4));
      pole.copy(cd).multiplyScalar(-.6).addScaledVector(sx, m * .5).addScaledVector(tor, -.5); this.joint(sh, hand, LEN.up * hk, LEN.fore * hk, pole, e);
      const q = this.chestQ.clone(); this.swingBone('up' + n, sh, V().subVectors(e, sh), q); const fo = V().subVectors(hand, e); this.swingBone('fore' + n, e, fo, q); this.swingBone('hand' + n, hand, fo, q);
    }
  }
}
