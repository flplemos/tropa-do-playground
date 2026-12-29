// Céu, água, ilhas e a textura de ruído que dá detalhe a tudo.
import * as THREE from 'three';
import { buildGeometry, setWave, setPlan, sec, H, EDGES, SOFT } from './wave.js';

export const SUN = new THREE.Vector3(.62, .3, -.72).normalize();
export const TILE = 240; // tudo que rola na água repete a cada 240 m

function noiseTexture(S = 256) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const h = new Float32Array(S * S);
  for (let o = 0, n = 8, amp = .5; o < 5; o++, n *= 2, amp *= .5) {
    const g = Float32Array.from({ length: n * n }, rnd), sm = t => t * t * (3 - 2 * t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const fx = x / S * n, fy = y / S * n, x0 = fx | 0, y0 = fy | 0, tx = sm(fx - x0), ty = sm(fy - y0), x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
      h[y * S + x] += amp * ((g[y0 * n + x0] * (1 - tx) + g[y0 * n + x1] * tx) * (1 - ty) + (g[y1 * n + x0] * (1 - tx) + g[y1 * n + x1] * tx) * ty);
    }
  }
  const lace = new Float32Array(S * S).fill(1);
  for (const [n, w] of [[9, 1], [21, .6]]) {
    const px = Float32Array.from({ length: n * n }, rnd), py = Float32Array.from({ length: n * n }, rnd);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const k = y * S + x, fx = x / S * n + (h[k] - .5) * .9, fy = y / S * n + (h[(k + 99) % (S * S)] - .5) * .9, cx = Math.floor(fx), cy = Math.floor(fy);
      let d1 = 9, d2 = 9;
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
        const c = ((cy + j + n) % n) * n + (cx + i + n) % n, d = Math.hypot(cx + i + px[c] - fx, cy + j + py[c] - fy);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      lace[k] *= 1 - w * Math.max(0, 1 - (d2 - d1) * 2.6);
    }
  }
  const px = new Uint8Array(S * S * 4), at = (x, y) => h[((y + S) % S) * S + (x + S) % S];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, c = v => Math.max(0, Math.min(255, v * 255));
    px[k * 4] = c((h[k] - .5) * 1.5 + .5); px[k * 4 + 1] = c(1 - lace[k]);
    px[k * 4 + 2] = c(.5 + (at(x - 1, y) - at(x + 1, y)) * 4); px[k * 4 + 3] = c(.5 + (at(x, y - 1) - at(x, y + 1)) * 4);
  }
  const t = new THREE.DataTexture(px, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export const shared = {
  tN: { value: null }, uSun: { value: SUN }, uTime: { value: 0 }, uScroll: { value: new THREE.Vector2() },
  uH: { value: 4.2 }, uHor: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uZen: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
  uDeep: { value: new THREE.Color() }, uBody: { value: new THREE.Color() }, uThin: { value: new THREE.Color() }, uCloud: { value: .5 }, uGlass: { value: 0 }, // 1 = terral, água lisa
  uCap: { value: Array.from({ length: 18 }, () => new THREE.Vector4(0, -99, 0, 0)) }, uCapC: { value: new THREE.Vector4() }, uK: { value: new THREE.Vector3(0, 1, 0) }, // corpo e prancha de quem joga, para a sombra
  uE: { value: sec.e }, uDm: { value: sec.d }, uM0: { value: .5 }, // seções da onda (wave.js)
  uFr: { value: Array.from({ length: 5 }, () => new THREE.Vector4()) }, // amigos: sombra simples (w = força)
};

// Sombra suave tirada da pose: cada parte do corpo é uma cápsula (duas pontas e um raio). Quanto mais longe da água, mais borrada e fraca
export const SHADE = /* glsl */`
uniform vec4 uCap[18]; uniform vec3 uK; // uK: de onde vem a luz da sombra, acompanha a parede (main.js)
float shade(vec3 P,int n){
  float s=1.;
  for(int i=0;i<9;i++){
    if(i>=n) break;
    vec4 A=uCap[i*2]; vec3 a=A.xyz-P, b=uCap[i*2+1].xyz-A.xyz; float ak=dot(a,uK), bk=dot(b,uK); a-=uK*ak; b-=uK*bk;
    float h=clamp(-dot(a,b)/max(dot(b,b),1e-4),0.,1.), t=ak+bk*h, up=max(t,0.), w=.03+.09*up, r=A.w;
    if(i==8){ float e=2.*h-1.; r*=sqrt(max(0.,1.-e*e*e*e)); } // a prancha afina no bico e na rabeta
    s*=1.-smoothstep(-.06,.06,t)*(1.-smoothstep(r-w,r+w,length(a+b*h)))/(1.+.16*up)*(1.-smoothstep(4.,7.,up)); // as partes se somam numa silhueta só
  }
  return 1.-s;
}`;

export const SKY = /* glsl */`
uniform vec3 uSun,uHor,uMid,uZen,uGlow;
vec3 sky(vec3 d){
  float y=max(d.y,0.);
  vec3 c=mix(uHor,uMid,smoothstep(0.,.24,y));
  c=mix(c,uZen,smoothstep(.14,.8,y));
  float s=max(dot(d,uSun),0.);
  c+=uGlow*(.22*pow(s,7.)+.5*pow(s,48.));
  return c;
}`;

const waterVS = /* glsl */`
attribute vec4 aData,aDataB; attribute vec3 positionB,normalB; uniform float uE[${EDGES}],uDm[${EDGES}],uM0; varying vec4 vD; varying vec3 vP,vN; uniform vec2 uScroll; uniform sampler2D tN; uniform float uH;
void main(){
  float m=uM0, dm=0.; // mistura parede aberta e seção cavada, a mesma conta da física
  for(int i=0;i<${EDGES};i++){ float t=clamp((position.x-uE[i])/${(2 * SOFT).toFixed(1)}+.5,0.,1.); m+=uDm[i]*t*t*(3.-2.*t); dm+=uDm[i]*6.*t*(1.-t)/${(2 * SOFT).toFixed(1)}; }
  vec4 D=mix(aData,aDataB,m); vec3 p=mix(position,positionB,m), N=mix(normal,normalB,m); N.x-=dot(N,positionB-position)*dm; N=normalize(N);
  vD=D; vN=N;
  vec2 w=vec2(p.x,D.x)+uScroll;
  float n=texture2D(tN,w/6.).r*.6+texture2D(tN,w/2.4).r*.4;
  p+=N*(n-.35)*smoothstep(.45,1.,D.y)*1.15*max(1.,uH*.16)*(1.-.9*smoothstep(.2,.7,D.z));
  vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const waterFS = /* glsl */`
varying vec4 vD; varying vec3 vP,vN; uniform vec2 uScroll; uniform sampler2D tN; uniform float uTime; uniform vec4 uCapC,uFr[5]; uniform float uH; uniform vec3 uDeep,uBody,uThin; uniform float uGlass;
${SKY}
${SHADE}
void main(){
  vec3 toP=vP-cameraPosition; float dist=length(toP); vec3 I=toP/dist;
  vec2 w=vec2(vP.x,vD.x)+uScroll;
  float near=exp(-dist*.022), foamA=vD.y, thin=vD.z, tube=vD.w, up=clamp(vP.y/uH,0.,1.);
  vec3 N=normalize(vN), T=normalize(vec3(1.,0.,0.)-N*N.x), B=cross(T,N);
  vec2 n=(texture2D(tN,w/2.5+vec2(uTime*.03,0.)).ba-.5)*.38*near
        +(texture2D(tN,w.yx/10.+vec2(0.,uTime*.02)).ab-.5)*.42*(.35+.65*near)
        +(texture2D(tN,w/40.).ba-.5)*.5;
  float face=smoothstep(.03,.3,up);
  n*=mix(1.,.8,face)*(1.-.55*uGlass);
  vec3 Nd=normalize(N+T*n.x+B*n.y);
  float nv=max(dot(-I,Nd),0.), fres=.02+.98*pow(1.-nv,5.);
  vec3 R=reflect(I,Nd); vec3 refl=sky(vec3(R.x,abs(R.y),R.z)); refl=mix(refl,vec3(.02,.25,.3),.7*smoothstep(.12,-.2,R.y));
  refl=mix(refl,uThin*.55+uBody*.4,tube*.75);

  // corpo da água: escuro no fundo, turquesa onde a onda é fina e o sol atravessa
  float streak=texture2D(tN,vec2(w.x/6.,w.y/40.)).r, fine=texture2D(tN,vec2(w.x/2.,w.y/20.)).r;
  vec3 body=mix(uDeep,uBody,clamp(up*1.05+.1,0.,1.));
  body*=.45+1.1*mix(streak,fine,.45*near);
  float back=pow(max(dot(I,uSun),0.),2.);
  body+=uThin*thin*(.13+.8*back)*(.25+1.4*mix(streak,fine,.4*near));
  body+=uThin*.16*tube;
  float sun=max(dot(Nd,uSun)*.6+.4,0.);
  body*=.7+.45*sun;
  vec3 col=mix(body,refl,fres*.85);
  float sp=max(dot(R,uSun),0.);
  col+=vec3(1.,.78,.5)*(pow(sp,380.)*5.+pow(sp,50.)*.3)*(1.-tube)*(1.-foamA);

  // espuma
  float lace=texture2D(tN,w/5.).g*.65+texture2D(tN,w/1.9).g*.35, cloud=texture2D(tN,w/8.).r;
  float residual=.2*smoothstep(.62,.9,texture2D(tN,w/30.).r)*(1.-face*.5);
  residual=max(residual,.42*face*smoothstep(.5,.85,texture2D(tN,vec2(w.x/14.,w.y/50.)).r));
  residual*=1.-.6*uGlass; float f=max(foamA,residual);
  float m=smoothstep(1.02-f,1.4-f,lace*.62+cloud*.5);
  m=max(m,smoothstep(.6,.92,foamA)*(.72+.28*cloud));
  float fl=max(dot(normalize(N+(T*n.x+B*n.y)*2.4),uSun)*.55+.45,0.);
  vec3 fc=mix(vec3(.30,.47,.58),vec3(1.,.93,.84),fl*(.55+.6*cloud));
  fc=mix(fc,vec3(.25,.6,.62),tube*.5);
  col=mix(col,fc,m*.95);

  // sombra do surfista
  if(uCapC.w>0.){ vec3 c=uCapC.xyz-vP; float ck=dot(c,uK); c-=uK*ck; float dd=dot(c,c); if(ck>-2.&&dd<4.6) col*=1.-.6*uCapC.w*(1.-smoothstep(3.4,4.6,dd))*shade(vP,9); }
  for(int i=0;i<5;i++) if(uFr[i].w>0.){ vec3 c=vP-uFr[i].xyz; col*=1.-.5*uFr[i].w*exp(-dot(c,c)*2.2); }
  vec3 h=normalize(vec3(I.x,.012,I.z));
  col=mix(col,sky(h),1.-exp(-pow(dist*.0042,1.5)));
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function buildScene(scene) {
  shared.tN.value = noiseTexture();
  const water = new THREE.Mesh(buildGeometry(), new THREE.ShaderMaterial({ uniforms: shared, vertexShader: waterVS, fragmentShader: waterFS, side: THREE.DoubleSide }));
  water.frustumCulled = false; scene.add(water);

  const skyM = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), new THREE.ShaderMaterial({
    uniforms: shared, side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); }`,
    fragmentShader: /* glsl */`varying vec3 vD; uniform sampler2D tN; uniform float uTime,uCloud; ${SKY}
    void main(){
      vec3 d=normalize(vD); vec3 c=sky(d); float s=max(dot(d,uSun),0.);
      vec2 p=d.xz/(max(d.y,0.)+.16);
      float a=texture2D(tN,p*.055+uTime*.0006).r*.6+texture2D(tN,p*vec2(.12,.2)+.3).r*.4;
      float k=smoothstep(.72-uCloud*.4,1.-uCloud*.4,a)*smoothstep(.02,.16,d.y);
      c=mix(c,mix(vec3(.82,.72,.74),vec3(1.25,.95,.72),pow(s,3.)),k*.75);
      c+=vec3(1.,.85,.6)*(smoothstep(.9992,.9996,s)*6.+pow(s,700.)*1.5);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` }));
  skyM.renderOrder = 5; /* por último: só pinta onde a onda não cobre */ skyM.frustumCulled = false; scene.add(skyM);

  const land = new THREE.Group(); scene.add(land);
  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x1c8088, 1.9); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd2a0, 3); scene.add(sun);
  const fill = new THREE.DirectionalLight(0xdcecff, 1.5); fill.position.set(-20, 18, 30); scene.add(fill);

  function setSpot(sp) {
    setWave(sp.wave); setPlan(sp.plan); water.geometry.dispose(); water.geometry = buildGeometry();
    shared.uH.value = H; shared.uCloud.value = sp.cloud ?? .5; shared.uGlass.value = sp.glass || 0;
    SUN.set(...sp.sun).normalize(); sun.position.copy(SUN).multiplyScalar(50); sun.color.set(sp.sunColor || 0xffd9b0);
    for (const k of ['uHor', 'uMid', 'uZen', 'uGlow', 'uDeep', 'uBody', 'uThin']) shared[k].value.setRGB(...sp.color[k]);
    for (const m of [...land.children]) { land.remove(m); m.geometry.dispose(); m.material.dispose(); }
    sp.land.forEach(l => land.add(ridge(l, sp)));
  }
  return { water, land, setSpot };
}

// silhueta de terra no horizonte: at = direção (rad), y(t) = perfil de 0 a 1
function ridge({ at, dist, w, h, y, color }, sp) {
  const n = 160, v = [], c = [], ix = [], top = new THREE.Color(color), hz = new THREE.Color().setRGB(...sp.color.uHor).multiplyScalar(.8), mixd = new THREE.Color();
  for (let i = 0; i <= n; i++) {
    const t = i / n, e = Math.min(1, Math.sin(Math.PI * t) * 4), hh = Math.max(0, y(t)) * e * h, tone = .86 + .14 * Math.sin(t * 61) * Math.sin(t * 23);
    v.push((t - .5) * w, -4, 0, (t - .5) * w, hh, 0);
    mixd.copy(top).lerp(hz, .55); c.push(mixd.r, mixd.g, mixd.b); mixd.copy(top).multiplyScalar(tone).lerp(hz, .12); c.push(mixd.r, mixd.g, mixd.b);
    if (i < n) ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  m.position.set(Math.cos(at) * dist, 0, Math.sin(at) * dist); m.lookAt(0, 0, 0); m.frustumCulled = false; return m;
}
