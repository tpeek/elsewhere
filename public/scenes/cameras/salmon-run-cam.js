import { cameraDisplay } from './display.js'
const { canvas, play, fail } = cameraDisplay('12')
function startCamera() {
  const query = new URLSearchParams(location.search)

  /* ───────────────────────── small maths ───────────────────────── */
  let seedState = (Number(query.get('seed')) || Math.floor(Math.random() * 4294967295)) >>> 0
  function rnd() {
    // mulberry32
    seedState = (seedState + 0x6d2b79f5) >>> 0
    let t = seedState
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const range = (a, b) => a + (b - a) * rnd()
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
  const mix = (a, b, t) => a + (b - a) * t
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
  }
  const wrap = (x) => x - Math.floor(x)
  const expo = (mean) => -Math.log(1 - rnd() * 0.99999) * mean
  // Slow, never-repeating wander in about -1..1: incommensurate sines with private phases.
  function wander(rate) {
    const w = [1, 1.6180339, 2.7182818, 4.2360679].map((k, i) => [
      rate * k * range(0.85, 1.15),
      range(0, 6.283),
      1 / (1 + i * 0.8),
    ])
    return (t) => {
      let s = 0
      for (const [f, p, a] of w) s += a * Math.sin(t * f * 6.2831853 + p)
      return s / 1.7
    }
  }

  /* ───────────────────────── scene constants ───────────────────────── */
  const DMIN = [-2.8, 0, 0],
    DSIZ = [5.6, 1.36, 3.3] // sediment volume, metres
  const VW = 128,
    VH = 48,
    VD = 64 // …and its cells
  const CAM_Y = 0.31,
    PITCH = 0.135 // lens 31 cm above the bed, tipped slightly down
  const DIR = [Math.cos(0.16), 0, -Math.sin(0.16)] // current: left to right, sliding slightly toward the lens
  const BED = [1.19, -0.66, 0.26, 0],
    BED_W = 1536,
    BED_H = 592 // riverbed bake: covers every window shape at once
  const NEAR = 0.04,
    FAR = 12
  const STEP = 1 / 30

  /* ───────────────────────── GLSL ───────────────────────── */
  const f = (n) => (Number.isInteger(n) ? n + '.' : String(n))
  const v3 = (a) => `vec3(${a.map(f).join(',')})`
  const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;
#define PI 3.14159265
uint pcg(uint v){uint s=v*747796405u+2891336453u;uint w=((s>>((s>>28u)+4u))^s)*277803737u;return(w>>22u)^w;}
float h1(uint n){return float(pcg(n)>>8)/16777216.;}
`
  const FSQ =
    HEAD +
    `out vec2 vUv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`
  const CAMLIB = `
uniform vec2 uTan;
const vec3 CAM=vec3(0.,${f(CAM_Y)},0.);const float PS=${f(Math.sin(PITCH))},PC=${f(Math.cos(PITCH))};
vec3 rayTan(vec2 s){return vec3(s.x,s.y*PC-PS,s.y*PS+PC);}
vec3 rayDir(vec2 nd){return rayTan(nd*uTan);}
const vec4 BED=vec4(${BED.map(f).join(',')});                         // x half-width, y low, y high of the riverbed bake
vec3 toView(vec3 p){vec3 d=p-CAM;return vec3(d.x,d.y*PC+d.z*PS,d.z*PC-d.y*PS);}
vec4 toClip(vec3 v){return vec4(v.x/uTan.x,v.y/uTan.y,${f((FAR + NEAR) / (FAR - NEAR))}*v.z-${f((2 * FAR * NEAR) / (FAR - NEAR))},v.z);}
`
  // The one velocity field. Sediment volume, particles, weeds and drifting debris all read this.
  const FLOWLIB = `
uniform sampler3D uCurl;uniform float uU;uniform vec3 uOffA,uOffB;uniform vec4 uWake;
const vec3 DIR=${v3(DIR.map((x) => +x.toFixed(5)))};
float profile(float y){return .30+.70*pow(clamp(y/.75,0.,1.),.38);}   // bed friction
vec3 flow(vec3 p){
 float h=max(p.y,0.);
 vec3 a=textureLod(uCurl,p*vec3(.42,.6,.5)-uOffA,0.).xyz;            // 25 cm – 1 m eddies
 vec3 b=textureLod(uCurl,p.zxy*1.55-uOffB,0.).yzx;                   // hand-sized swirls
 // slack, churning pockets in the lee of the two big rocks
 vec3 d1=(p-vec3(-.12,.12,.74))/vec3(.26,.17,.2),d2=(p-vec3(.98,.16,1.02))/vec3(.32,.2,.26);
 float g1=exp(-dot(d1,d1)),g2=exp(-dot(d2,d2)),g=min(1.,g1+g2);
 float churn=.15+.20*exp(-h*4.5)+.32*g;
 vec3 v=DIR*uU*profile(h)*(1.-.72*g)+(a+b*.55)*churn*uU;
 v+=vec3(uWake.x,uWake.y,uWake.z)*g1*uU+vec3(uWake.z,uWake.x,uWake.w)*g2*uU;
 v.y*=smoothstep(0.,.10,h);
 return v;
}
`
  const VOLLIB = `
uniform sampler3D uVol;uniform vec3 uKd;uniform float uSun;
const vec3 DMIN=${v3(DMIN)},DSIZ=${v3(DSIZ)};
vec3 vuv(vec3 p){return(p-DMIN)/DSIZ;}
// Daylight reaching p: exponential loss with depth, times the shadow of the sediment above it.
vec3 daylight(float y,float b){return vec3(1.03,1.,.66)*uSun*b*exp(uKd*(min(y,1.5)-.5));} // already stained by a metre of river
const vec3 MURK=vec3(.76,.735,.66);                                  // what suspended silt sends back
`
  // Tiling noise for sediment structure.
  const NOISE_FS =
    HEAD +
    `
uniform float uZ;out vec4 o;
vec3 g3(ivec3 c,int per,uint sd){c=((c%per)+per)%per;uint n=uint(c.x)+uint(c.y)*157u+uint(c.z)*24593u+sd*7919u;return vec3(h1(n),h1(n+500009u),h1(n+900001u))*2.-1.;}
float pn(vec3 p,int per,uint sd){ivec3 i=ivec3(floor(p));vec3 r=fract(p),u=r*r*r*(r*(r*6.-15.)+10.);
 float v[8];for(int k=0;k<8;k++){ivec3 c=ivec3(k&1,(k>>1)&1,k>>2);v[k]=dot(g3(i+c,per,sd),r-vec3(c));}
 return mix(mix(mix(v[0],v[1],u.x),mix(v[2],v[3],u.x),u.y),mix(mix(v[4],v[5],u.x),mix(v[6],v[7],u.x),u.y),u.z);}
float fbm(vec3 x,int per,int oct,uint sd){float s=0.,a=1.;for(int i=0;i<oct;i++){s+=a*pn(x*float(per),per,sd+uint(i));per*=2;a*=.56;}return s;}
void main(){vec3 x=vec3(gl_FragCoord.xy/64.,uZ);
 float rg=0.,a=1.;int per=5;for(int i=0;i<3;i++){rg+=a*abs(pn(x*float(per),per,90u+uint(i)));per*=2;a*=.5;}
 o=vec4(.5+.62*fbm(x,4,4,3u),.5+.62*fbm(x,7,3,17u),.5+.62*fbm(x,3,3,41u),rg*1.5);}`
  // Tiling divergence-free turbulence: random Fourier modes with a Kolmogorov-like falloff.
  const CURL_FS =
    HEAD +
    `
uniform float uZ;out vec4 o;
void main(){vec3 x=vec3(gl_FragCoord.xy/48.,uZ),v=vec3(0.);float e=0.;
 for(int i=0;i<72;i++){uint n=uint(i)*13u+77u;float m=1.+5.*pow(h1(n),1.7);
  vec3 d=normalize(vec3(h1(n+1u),h1(n+2u),h1(n+3u))-.5);vec3 k=floor(d*m+.5);float l=length(k);if(l<.5)continue;
  vec3 a=normalize(cross(k,normalize(vec3(h1(n+4u),h1(n+5u),h1(n+6u))-.5)));
  float amp=pow(l,-1.45);v+=a*amp*cos(2.*PI*(dot(k,x)+h1(n+7u)));e+=amp*amp*.5;}
 o=vec4(v/sqrt(e/3.)*.62,1.);}`

  /* Sediment volume.  r suspended silt (mean about 1) · g coarse silt lifted off the bed
   b daylight that gets through from above · a warm/grey tint of the water mass */
  const SIM_FS =
    HEAD +
    FLOWLIB +
    VOLLIB +
    `
uniform sampler3D uNoise;uniform int uLayer;uniform float uDt,uSurge;uniform vec3 uAmbA,uAmbB;
uniform vec4 uPuff[8];uniform float uPuffS[8];uniform vec4 uRip;
layout(location=0)out vec4 o0;layout(location=1)out vec4 o1;layout(location=2)out vec4 o2;layout(location=3)out vec4 o3;
vec4 ambient(vec3 p){
 float a=texture(uNoise,p*vec3(.13,.50,.38)+uAmbA).r;
 float b=texture(uNoise,p.zyx*vec3(.80,1.05,.33)+uAmbB).g;
 float d=exp(3.7*(a-.5)+1.9*(b-.5));
 float t=texture(uNoise,p.yzx*vec3(.35,.3,.21)+uAmbB.zxy).b;
 return vec4(d*mix(1.06,.94,clamp(p.y,0.,1.))*uSurge,0.,1.,t);}
vec4 cell(int l){
 vec3 uvw=vec3(gl_FragCoord.xy/vec2(${f(VW)},${f(VH)}),(float(l)+.5)/${f(VD)});
 vec3 p=DMIN+uvw*DSIZ,v=flow(p),q=p-v*uDt;
 vec3 e=.5/vec3(${f(VW)},${f(VH)},${f(VD)}),quv=vuv(q);
 vec4 c=texture(uVol,clamp(quv,e,1.-e)),am=ambient(p);
 float inflow=smoothstep(.035,0.,quv.x);
 c.ra=mix(c.ra,am.ra,max(inflow,uDt*.10));
 // Coarse silt: settles, thins, and is torn off the bed where the turbulence reaches down.
 float dy=DSIZ.y/${f(VH)};
 c.g=texture(uVol,clamp(vuv(q+vec3(0.,.035*uDt,0.)),e,1.-e)).g*(1.-uDt*.16)*(1.-inflow);
 vec3 tv=v-DIR*uU*profile(p.y);float shear=dot(tv,tv)/(uU*uU);
 c.g+=uDt*smoothstep(.10,.0,p.y)*(.012+smoothstep(.16,.75,shear)*.62);
 for(int i=0;i<8;i++){vec3 d=(p-uPuff[i].xyz)/uPuff[i].w;c.g+=uDt*uPuffS[i]*exp(-dot(d,d));}
 c.g=min(c.g,3.);
 // Light walks down one cell per step, spreading as it goes: diffuse shadows under thick water.
 vec3 u=q+vec3(0.,dy,0.),s=vec3(DSIZ.x/${f(VW)},0.,DSIZ.z/${f(VD)});
 float b=.4*texture(uVol,vuv(u)).b+.3*texture(uVol,vuv(u+s)).b+.3*texture(uVol,vuv(u-s)).b;
 b*=exp(-dy*(1.9*(c.r-1.1)+1.8*c.g));b=mix(b,1.,.006);
 float rip=texture(uNoise,vec3(p.xz*vec2(.55,.45)+uRip.xy,uRip.z)).r*.6+texture(uNoise,vec3(p.zx*1.1+uRip.zw,uRip.x)).g*.4;
 b=mix(b,1.+1.5*(rip-.5),smoothstep(1.-1.5/${f(VH)},1.,uvw.y));
 c.b=clamp(b,.25,1.9);
 return c;}
void main(){o0=cell(uLayer);o1=cell(uLayer+1);o2=cell(uLayer+2);o3=cell(uLayer+3);}`

  /* Riverbed. The camera never moves, so the stones are raymarched once and kept
   as a G-buffer. Every frame relights them through the moving water. */
  const BED_FS =
    HEAD +
    CAMLIB +
    `
in vec2 vUv;layout(location=0)out vec4 oA;layout(location=1)out vec4 oN;
vec4 h4(vec2 c,float s){uint n=uint(int(c.x)+4096)+uint(int(c.y)+4096)*8192u+uint(s)*2654435761u;return vec4(h1(n),h1(n+11u),h1(n+23u),h1(n+37u));}
float vn(vec3 p){vec3 i=floor(p),r=fract(p);r=r*r*(3.-2.*r);float s=0.;
 for(int k=0;k<8;k++){vec3 c=vec3(k&1,(k>>1)&1,k>>2);vec3 w=mix(1.-r,r,c);ivec3 q=ivec3(i+c)+512;s+=w.x*w.y*w.z*h1(uint(q.x)+uint(q.y)*1024u+uint(q.z)*1048576u);}return s;}
float fb(vec3 p){return vn(p)*.5+vn(p*2.13+3.1)*.27+vn(p*4.31+7.7)*.15+vn(p*8.7+1.3)*.08;}
vec3 warp(vec3 p){return vec3(vn(p),vn(p+17.3),vn(p+41.9))-.5;}
float ell(vec3 q,vec3 r){float a=length(q/r),b=length(q/(r*r));return a*(a-1.)/max(b,1e-4);}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
vec2 cobbles(vec3 p,float S,float prob,float sd,float top){
 if(p.y>top+.03)return vec2(p.y-top,0.);
 p+=warp(p*1.9/S)*S*.26;
 vec2 ic=floor(p.xz/S);float best=S*.45,id=0.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
  vec2 c=ic+vec2(i,j);vec4 a=h4(c,sd);if(a.w>prob)continue;
  vec3 r;r.x=S*mix(.32,.56,a.z);if(length(p.xz-(c+.5+(a.xy-.5)*.62)*S)-r.x>best)continue;vec4 b=h4(c,sd+5.);r.y=r.x*mix(.42,.74,b.x);r.z=r.x*mix(.62,1.,b.y);
  vec3 q=p-vec3((c.x+.5+(a.x-.5)*.62)*S,r.y*mix(-.2,.5,b.z),(c.y+.5+(a.y-.5)*.62)*S);
  q.xz=rot(b.w*6.283)*q.xz;q.xy=rot((a.x-.5)*.6)*q.xy;
  float d=ell(q,r);if(d<best){best=d;id=c.x*17.13+c.y*5.71+sd*3.3;}}
 return vec2(best,id);}
float stone(vec3 p,vec3 c,vec3 r,float a,float sd){vec3 q=p-c;float b=length(q)-max(r.x,r.z)-.06;if(b>.05)return b;       // nowhere near this stone
 q.xz=rot(a)*q.xz;q+=warp(q*5.5+sd)*.085+warp(q*17.+sd)*.014;return ell(q,r);}
float cap(vec3 p,vec3 a,vec3 b,float r0,float r1){vec3 d=b-a;float t=clamp(dot(p-a,d)/dot(d,d),0.,1.);return length(p-a-d*t)-mix(r0,r1,t);}
float branch(vec3 p){
 vec3 bx=abs(p-vec3(.80,.19,1.06))-vec3(.66,.24,.30);float bd=max(bx.x,max(bx.y,bx.z));if(bd>.03)return bd;
 vec3 q=p+warp(p*14.)*.022;
 vec3 a=vec3(.22,.035,.86),b=vec3(.47,.125,.98),c=vec3(.74,.205,1.06),d=vec3(1.04,.262,1.20),e=vec3(1.38,.30,1.26);
 float r=min(min(cap(q,a,b,.0165,.0145),cap(q,b,c,.0145,.0115)),min(cap(q,c,d,.0115,.0085),cap(q,d,e,.0085,.004)));
 r=min(r,cap(q,b+vec3(.05,.015,.0),vec3(.62,.29,.93),.0075,.004));r=min(r,cap(q,vec3(.62,.29,.93),vec3(.80,.36,.90),.004,.002));
 r=min(r,cap(q,c,vec3(.93,.13,.98),.006,.0025));return r*.8;}
vec2 un(vec2 a,vec2 b){return a.x<b.x?a:b;}
vec2 map(vec3 p){
 float gy=(vn(vec3(p.xz*2.1,3.))-.5)*.05+(vn(vec3(p.xz*9.,1.))-.5)*.012;
 vec2 r=vec2((p.y-gy)*.85,1.);
 r=un(r,cobbles(p-vec3(0.,.004,0.),.044,.90,21.,.046));
 r=un(r,cobbles(p,.105,.62,41.,.085));
 r=un(r,cobbles(p,.24,.46,63.,.17));
 r=un(r,vec2(stone(p,vec3(-.47,.02,.76),vec3(.21,.135,.17),.5,1.),101.));
 r=un(r,vec2(stone(p,vec3(.63,.00,1.02),vec3(.24,.15,.19),-.3,4.),102.));
 r=un(r,vec2(stone(p,vec3(.17,-.02,.60),vec3(.115,.07,.09),.9,7.),103.));
 r=un(r,vec2(stone(p,vec3(-.17,.015,.475),vec3(.135,.092,.085),.35,19.),107.));
 r=un(r,vec2(stone(p,vec3(.345,.00,.50),vec3(.115,.105,.085),-.5,23.),108.));
 r=un(r,vec2(stone(p,vec3(.05,-.01,.43),vec3(.07,.06,.055),1.1,29.),109.));
 r=un(r,vec2(stone(p,vec3(-1.10,.03,1.42),vec3(.36,.25,.28),.2,11.),104.));
 r=un(r,vec2(stone(p,vec3(-.10,.00,1.48),vec3(.27,.15,.21),-.7,13.),105.));
 r=un(r,vec2(stone(p,vec3(1.42,.04,1.78),vec3(.42,.27,.32),.5,17.),106.));
 r=un(r,vec2(branch(p),200.));
 return vec2(r.x*.78,r.y);}
vec3 nrm(vec3 p,float e){vec3 n=vec3(0.);for(int i=0;i<4;i++){vec3 k=vec3(((i+3)>>1)&1,(i>>1)&1,i&1)*2.-1.;n+=k*map(p+k*e).x;}return normalize(n);}
void main(){
 vec3 rd=rayTan(vec2((vUv.x*2.-1.)*BED.x,mix(BED.y,BED.z,vUv.y)));oA=vec4(0.,0.,0.,50.);oN=vec4(0.,1.,0.,1.);
 float t=.10,L=length(rd);
 float id=0.;bool hit=false;
 for(int i=0;i<190;i++){vec3 p=CAM+rd*t;if(p.y>.42&&rd.y>=0.)return;if(t>4.2)return;
  vec2 m=map(p);if(m.x<.0007*t+.0002){id=m.y;hit=true;break;}t+=m.x/L;}
 if(!hit)return;
 vec3 p=CAM+rd*t,n=nrm(p,.0016),nb=nrm(p,.014);
 float ao=1.;for(int i=1;i<=5;i++){float h=.012*float(i*i)*.55;ao-=clamp(h-map(p+n*h).x/.78,0.,1.)*(1.4/float(i));}ao=clamp(ao,.08,1.);
 float sky=0.;for(int i=0;i<5;i++){float a=float(i)*1.571;vec3 d=i==0?vec3(0.,1.,0.):normalize(vec3(cos(a),1.1,sin(a)));float s=1.,w=.02;
  for(int j=0;j<5;j++){float m=map(p+nb*.006+d*w).x;s=min(s,7.*m/w);w+=max(m,.03);}sky+=clamp(s,0.,1.);}
 ao*=.25+.75*sky/5.;
 vec4 h=h4(vec2(floor(id*7.),3.),9.);vec3 alb;
 if(id==200.){alb=mix(vec3(.060,.045,.030),vec3(.13,.10,.065),fb(p*vec3(30.,90.,90.)));}
 else if(id==1.){alb=mix(vec3(.17,.14,.10),vec3(.25,.215,.155),fb(p*40.));}
 else{
  alb=h.x<.32?vec3(.17,.17,.16):h.x<.55?vec3(.24,.205,.155):h.x<.75?vec3(.15,.165,.135):h.x<.90?vec3(.095,.095,.09):vec3(.36,.345,.31);
  alb*=.72+.6*h.y;float g=fb(p*26.+id);alb*=.62+.78*g;alb*=.86+.28*vn(p*220.);
  float band=sin(dot(p,normalize(h.xyz-.5))*mix(60.,150.,h.w)+g*7.);if(h.z>.72)alb*=1.+.22*band;
  // algae film on the shoulders of the larger stones
  float al=smoothstep(.48,.72,fb(p*7.+3.))*smoothstep(-.1,.6,n.y);alb=mix(alb,vec3(.085,.10,.045),al*.6*step(60.,id));}
 // Silt settles on every surface that faces up; the muddier the river, the thicker the coat.
 float si=smoothstep(.42,.93,nb.y+(fb(p*13.+9.)-.5)*.9);
 alb=mix(alb,vec3(.185,.155,.105)*(.75+.5*vn(p*60.)),si*(id==200.?.40:.55));
 alb*=.82;if(id>100.&&id<110.)alb*=mix(.62,1.25,h.y);                     // wet stone reads darker than the lit silt around it
 oA=vec4(alb,t);oN=vec4(n,ao);}`

  const LIT = `
const float SURF=2.5;
float shade(float ny){return mix(.13,1.,pow(clamp(.5+.5*ny,0.,1.),1.35));}
`
  const SCENE_FS =
    HEAD +
    CAMLIB +
    VOLLIB +
    LIT +
    `
in vec2 vUv;uniform sampler2D uA,uN;uniform sampler3D uNoise;uniform vec4 uRip;uniform vec4 uOcc[8];out vec4 o;
void main(){vec2 s=(vUv*2.-1.)*uTan,b=vec2(s.x/BED.x*.5+.5,(s.y-BED.y)/(BED.z-BED.y));vec4 a=textureLod(uA,b,0.);if(a.a>40.||b.y>1.){gl_FragDepth=1.;o=vec4(0.,0.,0.,50.);return;}
 vec4 n=textureLod(uN,b,0.);n.xyz=normalize(n.xyz);vec3 p=CAM+rayDir(vUv*2.-1.)*a.a;vec4 V=textureLod(uVol,vuv(p+vec3(0.,.03,0.)),0.);
 float occ=1.;for(int i=0;i<8;i++){vec3 d=p-uOcc[i].xyz;float l=uOcc[i].w;if(l<=0.)continue;float hh=max(-d.y,.04);
  occ*=1.-.5*exp(-(d.x*d.x+d.z*d.z*4.)/(l*l*.10+hh*hh*.7))*(.10/(hh*.6+.10));}
 // Caustics barely survive this water: a slow, broken ripple, no bright net.
 vec2 q=p.xz*vec2(1.5,1.9);float w1=texture(uNoise,vec3(q+uRip.xy*2.3,uRip.z*1.7)).a,w2=texture(uNoise,vec3(q.yx*1.3-uRip.zw*1.9,uRip.x*1.3)).a;
 float ca=1.+.34*(smoothstep(.40,.05,w1)*smoothstep(.45,.05,w2)*2.-.35)*n.a;
 o=vec4(a.rgb*SURF*daylight(p.y,V.b)*shade(n.y)*n.a*occ*ca,a.a);
 float vz=a.a;gl_FragDepth=clamp(.5+.5*(${f((FAR + NEAR) / (FAR - NEAR))}-${f((2 * FAR * NEAR) / (FAR - NEAR))}/vz),0.,1.);}`

  /* Salmon. One lofted 3D body plus fins; the spine carries a travelling wave from head to tail. */
  const FISH_VS =
    HEAD +
    CAMLIB +
    `
layout(location=0)in vec4 aP;layout(location=1)in vec4 aN;
uniform vec3 uPos,uFwd,uUp,uLat;uniform float uL;uniform vec4 uSwim,uMorph;
out vec3 vW,vN;out vec4 vB;out float vZ,vM;
layout(location=2)in float aM;
float spine(float s,float lag){float a=uSwim.y*(.020-.080*s+.160*s*s);
 return a*sin(6.2831853*(s/uSwim.w-uSwim.x-lag))+uSwim.z*(s-.34)*abs(s-.34);}
void main(){
 float s=aP.x,y=aP.y,z=aP.z,k=aP.w;vM=aM;
 y*=uMorph.x;if(y>0.)y*=1.+uMorph.y*exp(-pow((s-.29)/.13,2.));z*=uMorph.z;
 float sn=max(0.,1.-s/.11);y-=uMorph.w*sn*sn*.020;s-=uMorph.w*sn*sn*.012;
 float lag=k==2.?abs(aP.y)*.42+(s-.9)*.25:0.;
 float h=spine(s,lag),m=(spine(s+.012,lag)-spine(s-.012,lag))/.024,q=1./sqrt(1.+m*m);
 vec3 l=vec3(s-z*m*q,y,h+z*q);
 vec3 n=vec3(aN.x*q-aN.z*m*q,aN.y/uMorph.x,aN.x*m*q+aN.z*q);
 vW=uPos+(uFwd*(.40-l.x)+uUp*l.y+uLat*l.z)*uL;
 vN=normalize(-uFwd*n.x+uUp*n.y+uLat*n.z);vB=vec4(aP.x,aN.w,k,aP.y);
 vec3 v=toView(vW);vZ=v.z;gl_Position=toClip(v);}`
  const FISH_FS =
    HEAD +
    CAMLIB +
    VOLLIB +
    LIT +
    `
in vec3 vW,vN;in vec4 vB;in float vZ;out vec4 o;
uniform sampler3D uNoise;uniform vec3 uBack,uFlank,uBelly,uHeadC;uniform vec4 uSkin;uniform float uFrame;in float vM;
void main(){
 float s=vB.x,r=vB.y,k=vB.z,y=vB.w;
 if(k>.5&&fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*uFrame,vec2(.06711056,.00583715))))>mix(1.02,k==2.?.62:.45,smoothstep(.15,1.,vM)))discard;
vec3 N=normalize(vN),V=normalize(vW-CAM);if(dot(N,V)>0.)N=-N;
 float n1=texture(uNoise,vec3(s*1.7,y*3.1,uSkin.w)).r-.5,n2=texture(uNoise,vec3(s*6.3,y*7.7,uSkin.w+.31)).g-.5;
 vec3 c;
 if(k<.5){
  float v=r+n1*.35;c=mix(uBelly,uFlank,smoothstep(-.92,-.35,v));c=mix(c,uBack,smoothstep(.05,.72,v));
  c=mix(c,uHeadC*mix(1.35,.75,smoothstep(-.6,.6,r)),smoothstep(.245,.165,s+n1*.05)*.8);
  c*=1.-.5*exp(-pow((s-.205-.035*(1.-r*r))/.007,2.))*step(abs(r),.8);        // gill cover
  c*=1.-.45*exp(-pow((y+.014+s*.05)/.0035,2.))*smoothstep(.085,.06,s);        // jaw line
  c*=1.-uSkin.x*smoothstep(.10,.17,n2)*smoothstep(-.1,.45,r)*smoothstep(.12,.25,s);// spots
  c*=1.+uSkin.z*sin(s*58.+n1*9.)*smoothstep(-.7,.1,r)*smoothstep(.3,.42,s);    // faint bars
  vec2 e=vec2(s-.068,y-.013);c=mix(c,vec3(.010),smoothstep(.0085,.006,length(e)));
 }else{
  c=mix(uBack,uFlank,.35)*(.85+.3*sin(r*70.+n1*4.));
  if(k==2.)c*=1.-uSkin.x*.8*smoothstep(.10,.17,n2);
 }
 vec4 vol=textureLod(uVol,vuv(vW),0.);vec3 E=daylight(vW.y,vol.b);
 vec3 rad=c*SURF*E*shade(N.y)*(k>.5?.85:1.);
 // Bright flanks mirror the surrounding murk, which is why a fresh fish vanishes side-on.
 vec3 R=reflect(V,N);float fr=.05+.6*pow(1.-abs(dot(N,V)),4.);
 float mir=uSkin.y*smoothstep(.55,.0,r)*smoothstep(-1.,-.6,r)*step(k,.5);
 rad=mix(rad,E*MURK*(.42+.55*smoothstep(-.5,.9,R.y)),clamp(mir+fr*.25,0.,.8));
 o=vec4(rad,vZ);}`

  /* Weed, twigs and leaves: camera-facing tapered strips with rounded shading. */
  const SEG = 14
  const STRIP_VS =
    HEAD +
    CAMLIB +
    FLOWLIB +
    `
layout(location=0)in vec4 aR;
uniform int uMode;uniform vec3 uRoot;uniform vec4 uShape;uniform mat3 uRot;uniform float uT;
out vec3 vW,vN;out float vZ,vS,vK;
vec3 spine(float t){
 vec3 r=aR.xyz-.5;float len=uShape.x*(.55+.7*aR.w);
 if(uMode==0){ // rooted, streaming downstream
  float rise=(1.-exp(-3.5*t))*(.10+.24*aR.y);vec3 b=uRoot+vec3(r.x,0.,r.z)*uShape.z;
  float ph=aR.x*6.28;vec3 w=vec3(0.,.055*sin(5.5*t-uT*3.1+ph)+.03*sin(9.*t-uT*5.3+ph*2.),.075*sin(4.6*t-uT*2.3+ph*3.));
  vec3 p=b+DIR*len*(t-.12*(1.-exp(-4.*t)))+vec3(0.,rise*len,r.z*.35*len*t)+w*t*len;
  vec3 v=flow(p);return p+(v-DIR*dot(v,DIR))*t*t*.30*len/uShape.x;}
 vec3 l=uMode==1?vec3((t-.5)*len,.07*len*sin(4.*t+aR.x*5.),.05*len*sin(6.*t+aR.y*4.))
  :vec3((t-.5)*len,len*(.22*sin(5.*t+aR.x*6.+uT*1.7)*t+r.y*.7*t),len*(.2*sin(4.*t+aR.y*6.-uT*1.3)*t+r.z*.8*t));
 if(uMode==1&&aR.w>1.5)l=vec3(0.);
 return uRoot+uRot*l;}
void main(){float t=float(gl_VertexID>>1)/${f(SEG)},sd=float(gl_VertexID&1)*2.-1.;
 vec3 p=spine(t),q=spine(min(t+.03,1.03)),d=normalize(q-p+1e-6),e=normalize(p-CAM);
 vec3 x=normalize(cross(d,e));float w=uShape.y*(uShape.w<.5?pow(1.-t*.97,.6):uShape.w<1.5?.65+.35*(1.-t):pow(max(sin(PI*clamp(t,.01,.99)),0.),.75));
 if(uShape.w>1.5)w*=.25+.75*abs(uRot[1][1]);
 p+=x*sd*w;vW=p;vS=sd;vN=x;vK=t;vec3 v=toView(p);vZ=v.z;gl_Position=toClip(v);}`
  const STRIP_FS =
    HEAD +
    CAMLIB +
    VOLLIB +
    LIT +
    `
in vec3 vW,vN;in float vZ,vS,vK;uniform vec3 uCol;out vec4 o;
void main(){vec3 V=normalize(vW-CAM),N=normalize(vN*vS-V*sqrt(max(0.,1.-vS*vS)));vec4 v=textureLod(uVol,vuv(vW),0.);
 o=vec4(uCol*(1.-.25*vK)*SURF*daylight(vW.y,v.b)*shade(N.y),vZ);}`

  /* Look through the water. March to whatever each pixel hits, scattering daylight in and
   extinguishing what lies behind; alpha keeps the optical depth for the blur that follows. */
  const WATER_FS =
    HEAD +
    CAMLIB +
    FLOWLIB +
    VOLLIB +
    `
in vec2 vUv;uniform sampler2D uScene;uniform sampler3D uNoise;uniform float uC,uFrame;uniform vec4 uPh;uniform vec3 uS0,uS1;out vec4 o;
const vec3 EXT=vec3(.93,.97,1.30);                                   // stained water eats blue first
float detail(vec3 p,vec3 v){
 const vec3 S=vec3(1.15,2.1,1.8);
 vec4 a=textureLod(uNoise,(p-v*uPh.x)*S+uS0,0.),b=textureLod(uNoise,(p-v*uPh.z)*S+uS1,0.);
 return((a.r+.7*a.g-.85)*uPh.y+(b.r+.7*b.g-.85)*uPh.w)/length(uPh.yw);}          // broad billows plus finer curdling
void main(){
 vec4 sc=texelFetch(uScene,ivec2(gl_FragCoord.xy),0);vec3 rd=rayDir(vUv*2.-1.),nd=normalize(rd);float L=length(rd);
 float zm=min(sc.a,3.5),j=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*uFrame,vec2(.06711056,.00583715))));
 vec3 T=vec3(1.),S=vec3(0.);float tau=0.,z0=.03;
 float up=1.+.62*nd.y+.35*nd.y*nd.y;                                 // brighter looking toward the surface
 const int N=22;
 for(int i=0;i<N;i++){
  float k=float(i+1)/float(N),z1=.03+(zm-.03)*k*sqrt(k),ds=(z1-z0)*L;vec3 p=CAM+rd*mix(z0,z1,j);z0=z1;
  vec4 v=textureLod(uVol,vuv(p),0.);
  vec3 u=DIR*uU*profile(p.y)+textureLod(uCurl,p*vec3(.42,.6,.5)-uOffA,0.).xyz*.13*uU;
  float n=detail(p,u);
  float silt=v.r*exp(2.*n),dirt=v.g*exp(2.6*n);
  float sg=uC*(.16+.76*silt)+dirt*1.35;
  // albedo differs between washed-out glacial silt, stained water and dirt off the bed
  vec3 al=MURK*mix(vec3(1.07,.98,.84),vec3(.93,1.02,1.08),smoothstep(.3,.7,v.a+n*.5))*(1.+1.05*n);
  al=mix(al,vec3(.60,.475,.315)*(1.+.5*n),clamp(dirt*1.35/sg,0.,1.)*.85);
  vec3 t=exp(-sg*ds*EXT);S+=T*(1.-t)*al*daylight(p.y,v.b)*up;T*=t;tau+=sg*ds;
  if(T.g<.004)break;}
 // Beyond the reach of the volume there is only more of the same water.
 if(sc.a>40.)S+=T*MURK*daylight(CAM.y+rd.y*zm,1.)*up*.9;
 o=vec4(sc.rgb*(sc.a>40.?0.:1.)*T+S,min(tau,12.));}`

  /* Forward scattering smears whatever survives, more with every optical depth. */
  const BLUR_FS =
    HEAD +
    `
in vec2 vUv;uniform sampler2D uImg;uniform vec2 uPx;uniform float uH;out vec4 o;
float rad(float t){return(.75+.85*t+.42*t*t)*uH/540.;}
void main(){float tc=textureLod(uImg,vUv,1.).a,rc=min(rad(tc),15.*uH/540.);
 float a0=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 float lod=clamp(log2(rc*.42),0.,3.);vec4 s=vec4(textureLod(uImg,vUv,max(lod-1.,0.)).rgb,1.)*.6;
 for(int i=0;i<20;i++){float r=sqrt((float(i)+.5)/20.)*rc*1.35,a=a0+float(i)*2.39996;
  vec4 c=textureLod(uImg,vUv+vec2(cos(a),sin(a))*r*uPx,lod);float w=clamp(rad(c.a)*1.35-r+1.5,.03,1.)*exp(-1.1*r*r/(rc*rc*1.8));s+=vec4(c.rgb,1.)*w;}
 vec3 veil=textureLod(uImg,vUv,5.5).rgb*.6+textureLod(uImg,vUv,7.).rgb*.4;
 o=vec4(mix(s.rgb/s.a,veil,.07),tc);}`

  /* Particles. a: xyz + random · b: class, size, random, random
   class 0 fine silt and flecks · 1 grains brushing past the lens · 2 bubbles · 3 plant litter */
  const PLIB = `
vec2 zr(float c){return c==1.?vec2(.05,.24):c==0.?vec2(.13,1.55):c==2.?vec2(.25,1.3):vec2(.16,1.4);}
float xl(float c,float z){return uTan.x*1.22*z+(c==1.?.075:.10);}
`
  const PUP_VS =
    HEAD +
    CAMLIB +
    FLOWLIB +
    PLIB +
    `
layout(location=0)in vec4 aS;layout(location=1)in vec4 aB;uniform float uDt,uT;uniform uint uTick;out vec4 oS;
void main(){vec3 p=aS.xyz;float c=aB.x,ph=aS.w*6.283;vec3 v=flow(p);
 v*=mix(.30,1.,smoothstep(.05,.42,p.z));                               // slack layer around the housing
 float lag=c==2.?.0:.10*aB.z;v*=1.-lag;                                // heavy grains trail the water
 v+=vec3(sin(uT*2.1+ph*7.),cos(uT*1.7+ph*5.),sin(uT*1.3+ph*3.))*(c==2.?.030:.012);
 v.y+=c==2.?.10+.09*aB.w:-.012*aB.z*aB.z*(c==3.?.4:1.);
 p+=v*uDt;p.y=max(p.y,.015);
 float x=xl(c,p.z);vec2 r=zr(c);float cy=CAM.y-p.z*${f(+Math.tan(PITCH).toFixed(4))},hy=uTan.y*1.22*p.z+.06;
 if(p.x>x||p.x<-x-.25||p.z<r.x-.02||p.z>r.y+.15||p.y>cy+hy||p.y<cy-hy-.05){
  uint n=uint(gl_VertexID)*9781u+uTick*26699u;float a=h1(n),b=h1(n+1u),e=h1(n+2u);
  p.z=mix(r.x,r.y,pow(a,c==1.?1.:1.35));p.x=-xl(c,p.z)-.22*e;cy=CAM.y-p.z*${f(+Math.tan(PITCH).toFixed(4))};hy=uTan.y*1.18*p.z+.05;p.y=max(.02,cy+(b*2.-1.)*hy);
  if(c==2.&&e>.35){p.x=mix(-1.,1.,a)*xl(c,p.z)*.8;p.y=max(.02,cy-hy);}}
 oS=vec4(p,aS.w);gl_Position=vec4(0.);gl_PointSize=1.;}`
  const PDR_VS =
    HEAD +
    CAMLIB +
    FLOWLIB +
    VOLLIB +
    PLIB +
    `
layout(location=0)in vec4 aS;layout(location=1)in vec4 aB;
uniform float uC,uH,uT;uniform vec2 uRes;out vec2 vL;flat out vec4 vP;flat out vec4 vC;flat out vec2 vX;
void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vec3 p=aS.xyz;float c=aB.x;vec3 vw=toView(p);
 vec4 V=textureLod(uVol,vuv(p),0.);float z=vw.z,fpx=uH*.5/uTan.y;
 vec3 vel=flow(p)*mix(.30,1.,smoothstep(.05,.42,p.z));vec3 vv=toView(p+vel*.01)-vw;
 vec2 sv=(vv.xy*100.-vw.xy/z*vv.z*100.)/z*fpx;                         // px per second
 float hl=length(sv)*.0125;                                            // half the travel in a 1/40 s shutter
 float sz=aB.y*fpx/z;float coc=.0040*uH*abs(1./z-1./.85);
 vec3 mid=mix(CAM,p,.5);float sg=uC*(.16+.76*(textureLod(uVol,vuv(mid),0.).r*.6+V.r*.4))+(V.g+textureLod(uVol,vuv(mid),0.).g)*.75;
 float tau=sg*length(p-CAM),bl=.50*uH/540.+coc+tau*.40;
 float r=sqrt(sz*sz+bl*bl);
 float cover=min(1.,(sz*sz)/(r*r))*(r*2./(r*2.+hl*1.6));
 float a=c==1.?.55*pow(cover,.38)*(.3+.7*aB.w):c==3.?.9*pow(cover,.8):c==2.?.75*pow(cover,.75):.92*pow(cover,.60)*clamp(.35+.65*V.r,.3,1.6);
 vec3 E=daylight(p.y,V.b);
 vec3 col=c==0.?E*mix(vec3(.42,.35,.20),vec3(1.36,1.30,1.08),aB.w):c==1.?E*mix(vec3(.40,.33,.20),vec3(.98,.92,.72),aB.w)
  :c==2.?E*vec3(1.55,1.6,1.4):E*mix(vec3(.10,.08,.04),vec3(.42,.34,.17),aB.w);
 if(a*exp(-tau)<.006||z<.03)a=0.;
 vec2 d=hl>.01?sv/length(sv):vec2(1.,0.),e=vec2(-d.y,d.x);
 float an=c==3.?.35+.65*abs(sin(uT*(1.5+3.*aB.z)+aS.w*30.)):1.;         // flakes flash as they tumble
 vec2 l=q*vec2(hl+r*1.5+1.,r*1.5+1.);vL=l;vP=vec4(hl,r,c,z);vC=vec4(col,a*exp(-tau*.95));vX=vec2(an,aS.w);
 vec2 s=vec2(vw.x/uTan.x,vw.y/uTan.y)/z;gl_Position=a<=0.?vec4(3.,3.,0.,1.):vec4(s+(d*l.x+e*l.y)*2./uRes,0.,1.);}`
  const PDR_FS =
    HEAD +
    `
in vec2 vL;flat in vec4 vP;flat in vec4 vC;flat in vec2 vX;uniform sampler2D uScene;out vec4 o;
void main(){float z=texelFetch(uScene,ivec2(gl_FragCoord.xy),0).a;if(z<vP.w)discard;
 vec2 p=vL;p.x=sign(p.x)*max(abs(p.x)-vP.x,0.);p.y/=mix(1.,vX.x,.8);
 float d=length(p)/vP.y,a;
 if(vP.z==1.){float g=atan(vL.y,vL.x);d*=1.+.10*sin(g*3.+vX.y*20.)+.06*sin(g*5.+vX.y*50.);a=smoothstep(1.32,.62,d)*(.82+.18*smoothstep(.4,.95,d));}
 else a=exp(-1.9*d*d);
 if(vP.z==2.)a*=.45+.9*smoothstep(.2,.8,d);
 a*=vC.a;o=vec4(vC.rgb*a,a);}`

  const AGC_FS =
    HEAD +
    `uniform sampler2D uImg,uPrev;uniform float uK;out vec4 o;
void main(){vec3 c=textureLod(uImg,vec2(.5,.52),20.).rgb;float l=max(dot(c,vec3(.25,.65,.10)),.002);
 float want=clamp(pow(.128/l,.90)*.98,.05,6.);float p=texelFetch(uPrev,ivec2(0),0).r;o=vec4(uK>=1.?want:mix(p,want,uK),0.,0.,1.);}`

  /* The camera: housing optics, grime, exposure, tone, sensor noise. Leaves Y'CbCr. */
  const CAMERA_FS =
    HEAD +
    `
in vec2 vUv;uniform sampler2D uImg,uAgc;uniform sampler3D uNoise;uniform vec2 uRes;uniform uint uTick;uniform vec4 uSpk[7],uSpq[7];uniform float uFade,uFilm;out vec4 o;
float gs(uvec2 p,uint s){uint n=pcg(p.x+pcg(p.y+pcg(s)));float a=h1(n),b=h1(n+1u);return sqrt(-2.*log(max(a,1e-6)))*cos(6.2832*b);}
void main(){
 float as=uRes.x/uRes.y;vec2 c=vUv-.5,d=vec2(c.x*as,c.y);float r2=dot(d,d)/(.25*(as*as+1.));
 vec2 u=.5+c*(1.-.07*(1.-r2));vec2 px=1./uRes;float sf=.55+1.5*r2;
 vec3 col=vec3(0.);const vec2 k[5]=vec2[5](vec2(0.),vec2(.9,.4),vec2(-.4,.9),vec2(-.9,-.4),vec2(.4,-.9));
 for(int i=0;i<5;i++){vec2 w=u+k[i]*sf*px;vec2 ca=c*.0016*r2;col+=vec3(textureLod(uImg,w+ca,0.).r,textureLod(uImg,w,0.).g,textureLod(uImg,w-ca,0.).b);}col*=.2;
 // Algal film and dried silt on the port: a faint, uneven loss of contrast.
 vec3 veil=textureLod(uImg,vec2(.5,.6),0.).rgb*.35+col*.45;
 float fm=texture(uNoise,vec3(d*.62+.21,.37)).r,f2=texture(uNoise,vec3(d*1.9+.4,.71)).g;
 float sm=smoothstep(.50,.78,fm+(f2-.5)*.3)*uFilm;col=mix(col,veil,sm*.30);
 for(int i=0;i<7;i++){float op=uSpk[i].w;if(op<=0.)continue;vec2 e=d-uSpk[i].xy;float ca=cos(uSpq[i].x),sa=sin(uSpq[i].x);e=mat2(ca,-sa,sa,ca)*e;e.y*=uSpq[i].y;
  e+=(vec2(texture(uNoise,vec3(e*4.+uSpq[i].z,.2)).r,texture(uNoise,vec3(e*4.+uSpq[i].z,.6)).r)-.5)*uSpk[i].z*.9;
  col=mix(col,col*uSpq[i].w,op*smoothstep(1.35,.25,length(e)/uSpk[i].z));}
 col*=1.-.30*r2*r2-.10*r2;
 col*=texelFetch(uAgc,ivec2(0),0).r*uFade;
 col=1.-exp(-col*1.12);                                                 // cheap sensor shoulder
 col=pow(max(col,0.),vec3(1./2.2));
 float Y=dot(col,vec3(.2126,.7152,.0722));col=mix(vec3(Y),col,.90);
 col=mix(col,col*col*(3.-2.*col),.30);col=.035+col*.94;Y=dot(col,vec3(.2126,.7152,.0722));
 uvec2 ip=uvec2(gl_FragCoord.xy);float nz=.0145*mix(1.25,.8,Y);
 float cb=(col.b-Y)/1.8556+gs(ip/3u,uTick+7u)*.0038,cr=(col.r-Y)/1.5748+gs(ip/3u,uTick+13u)*.0036;
 Y+=gs(ip,uTick)*nz*.85+gs((ip+uvec2(ip.y>>1&1u,0u))/2u,uTick+3u)*nz*.6+(h1(ip.y*31u+uTick*17u)-.5)*.0028;
 o=vec4(Y,cb,cr,1.);}`

  /* A small real codec: residual against the last decoded frame → 8×8 DCT → dead-zone
   quantiser → inverse. Blocks, smear and shimmer come from the maths, not from a filter. */
  const DCT = `
uniform sampler2D uSrc,uPrev;uniform int uAxis;out vec4 o;
float bs(int u,int x){return(u==0?.35355339:.5)*cos(float((2*x+1)*u)*PI/16.);}
`
  const FDCT_FS =
    HEAD +
    DCT +
    `uniform float uQ;uniform int uIntra;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);int a=uAxis==0?p.x:p.y,b=a&~7,u=a&7;vec3 s=vec3(0.);
 for(int x=0;x<8;x++){ivec2 q=uAxis==0?ivec2(b+x,p.y):ivec2(p.x,b+x);vec3 c=texelFetch(uSrc,q,0).rgb;if(uAxis==0)c-=texelFetch(uPrev,q,0).rgb;s+=c*bs(u,x);}
 if(uAxis==1){int ux=p.x&7,k=ux+u;float ql=uQ*(k==0?.55:.72+.40*float(k)),qc=uQ*(k==0?.8:1.6+.9*float(k));
  ivec2 bl=p>>3;if(((bl.x*7+bl.y*3)&63)==uIntra)ql*=.35;               // rolling refresh
  vec3 st=vec3(ql,qc,qc)/255.;s=sign(s)*floor(abs(s)/st+.36)*st;}
 o=vec4(s,1.);}`
  const IDCT_FS =
    HEAD +
    DCT +
    `
void main(){ivec2 p=ivec2(gl_FragCoord.xy);int a=uAxis==0?p.x:p.y,b=a&~7,x=a&7;vec3 s=vec3(0.);
 for(int u=0;u<8;u++){ivec2 q=uAxis==0?ivec2(b+u,p.y):ivec2(p.x,b+u);s+=texelFetch(uSrc,q,0).rgb*bs(u,x);}
 if(uAxis==1)s+=texelFetch(uPrev,p,0).rgb;o=vec4(s,1.);}`
  const SHOW_FS =
    HEAD +
    `
in vec2 vUv;uniform sampler2D uImg;uniform vec2 uPx;out vec4 o;
void main(){vec3 c=texture(uImg,vUv).rgb,n=vec3(0.);
 // round, slightly turned kernel: hides the pixel grid while deblocking and upsampling chroma
 for(int i=0;i<8;i++){float a=.32+float(i)*.785398,r=(i&1)==0?1.45:.85;n+=texture(uImg,vUv+vec2(cos(a),sin(a))*r*uPx).rgb;}n*=.125;
 c.x=mix(c.x,n.x,.68);c.yz=mix(c.yz,n.yz,.88);
 vec3 g=vec3(c.x+1.5748*c.z,c.x-.1873*c.y-.4681*c.z,c.x+1.8556*c.y);
 g+=(h1(uint(gl_FragCoord.x)+uint(gl_FragCoord.y)*4096u)-.5)/255.;o=vec4(g,1.);}`

  /* ───────────────────────── salmon mesh ───────────────────────── */
  function buildSalmon() {
    // fractions of body length, snout at 0, tail tips at 1:   s, top, bottom, half width
    const P = [
      [0, 0.003, -0.009, 0.004],
      [0.01, 0.014, -0.017, 0.012],
      [0.04, 0.033, -0.033, 0.025],
      [0.09, 0.052, -0.051, 0.038],
      [0.15, 0.069, -0.068, 0.048],
      [0.21, 0.082, -0.081, 0.055],
      [0.3, 0.095, -0.095, 0.061],
      [0.39, 0.099, -0.1, 0.062],
      [0.48, 0.095, -0.097, 0.059],
      [0.57, 0.084, -0.086, 0.051],
      [0.66, 0.068, -0.069, 0.04],
      [0.74, 0.053, -0.052, 0.03],
      [0.81, 0.042, -0.041, 0.021],
      [0.86, 0.036, -0.035, 0.015],
      [0.9, 0.036, -0.036, 0.01],
      [0.93, 0.04, -0.04, 0.004],
    ]
    const at = (s, k) => {
      let i = 0
      while (i < P.length - 2 && P[i + 1][0] < s) i++
      const a = P[Math.max(i - 1, 0)],
        b = P[i],
        c = P[i + 1],
        d = P[Math.min(i + 2, P.length - 1)],
        h = c[0] - b[0],
        t = clamp((s - b[0]) / h, 0, 1)
      const m0 = ((c[k] - a[k]) / (c[0] - a[0] || 1)) * h,
        m1 = ((d[k] - b[k]) / (d[0] - b[0] || 1)) * h,
        t2 = t * t,
        t3 = t2 * t
      return (
        (2 * t3 - 3 * t2 + 1) * b[k] +
        (t3 - 2 * t2 + t) * m0 +
        (-2 * t3 + 3 * t2) * c[k] +
        (t3 - t2) * m1
      )
    }
    const pos = [],
      nor = [],
      mem = [],
      idx = []
    function grid(nu, nv, fn, kind, rel, closed) {
      const base = pos.length / 4
      for (let i = 0; i <= nu; i++)
        for (let j = 0; j <= nv; j++) {
          const u = i / nu,
            v = j / nv,
            p = fn(u, v),
            e = 1e-3
          const u0 = fn(Math.max(u - e, 0), v),
            u1 = fn(Math.min(u + e, 1), v),
            w0 = closed ? fn(u, v - e) : fn(u, Math.max(v - e, 0)),
            w1 = closed ? fn(u, v + e) : fn(u, Math.min(v + e, 1))
          const a = [u1[0] - u0[0], u1[1] - u0[1], u1[2] - u0[2]],
            b = [w1[0] - w0[0], w1[1] - w0[1], w1[2] - w0[2]]
          let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
          const l = Math.hypot(...n) || 1
          n = n.map((x) => x / l)
          if (kind === 0 && n[1] * p[1] + n[2] * p[2] < 0) n = n.map((x) => -x)
          pos.push(p[0], p[1], p[2], kind)
          nor.push(n[0], n[1], n[2], rel(u, v))
          mem.push(v)
        }
      for (let i = 0; i < nu; i++)
        for (let j = 0; j < nv; j++) {
          const a = base + i * (nv + 1) + j,
            b = a + nv + 1
          idx.push(a, b, a + 1, a + 1, b, b + 1)
        }
    }
    const sp = (x, p) => Math.sign(x) * Math.pow(Math.abs(x), p)
    grid(
      52,
      28,
      (u, v) => {
        const s = 0.93 * Math.pow(u, 1.25),
          t = v * Math.PI * 2,
          T = at(s, 1),
          B = at(s, 2)
        return [
          s,
          (T + B) / 2 + ((T - B) / 2) * sp(Math.sin(t), 0.96),
          at(s, 3) * sp(Math.cos(t), 0.9),
        ]
      },
      0,
      (u, v) => Math.sin(v * Math.PI * 2),
      true,
    )
    // fins: root line → tip line, bowed a little so the edges stay round
    const fin = (kind, nu, nv, root, tip, bow = 0) =>
      grid(
        nu,
        nv,
        (u, v) => {
          const a = root(u),
            b = tip(u),
            k = Math.pow(v, 0.9)
          return [
            mix(a[0], b[0], k) + bow * Math.sin(v * Math.PI) * 0.5,
            mix(a[1], b[1], kind === 2 ? Math.pow(v, 0.74) : v),
            mix(a[2], b[2], v),
          ]
        },
        kind,
        (u) => u,
      )
    // dorsal, adipose, anal: raked leading edge, rounded tip, shorter trailing edge
    const tip = (u, h, back) =>
      h *
      (1 - (1 - back) * Math.pow(u, 1.15)) *
      Math.pow(1 - Math.pow(1 - u, 9), 0.6) *
      Math.pow(1 - Math.pow(u, 14), 0.5)
    fin(
      1,
      16,
      7,
      (u) => [0.432 + 0.138 * u, at(0.432 + 0.138 * u, 1) - 0.008, 0],
      (u) => [
        0.486 + 0.09 * u + 0.012 * u * u,
        at(0.432 + 0.138 * u, 1) - 0.006 + tip(u, 0.078, 0.34),
        0,
      ],
      -0.012,
    )
    fin(
      1,
      8,
      4,
      (u) => [0.75 + 0.02 * u, at(0.76, 1) - 0.005, 0],
      (u) => [0.778 + 0.02 * u, at(0.77, 1) - 0.002 + tip(u, 0.022, 0.6), 0],
      -0.006,
    )
    fin(
      1,
      14,
      7,
      (u) => [0.672 + 0.112 * u, at(0.672 + 0.112 * u, 2) + 0.008, 0],
      (u) => [0.722 + 0.082 * u, at(0.672 + 0.112 * u, 2) + 0.006 - tip(u, 0.06, 0.3), 0],
      -0.01,
    )
    fin(
      2,
      26,
      10,
      (u) => [0.862, (u * 2 - 1) * 0.034, 0],
      (u) => {
        const a = Math.abs(u * 2 - 1)
        return [
          0.992 - 0.03 * (1 - Math.pow(a, 1.8)) - 0.02 * Math.pow(a, 14),
          (u * 2 - 1) * (0.112 - 0.01 * Math.pow(a, 12)),
          0,
        ]
      },
      0.004,
    )
    for (const z of [-1, 1]) {
      fin(
        3,
        5,
        5,
        (u) => [0.5 + 0.026 * u, at(0.51, 2) * 0.88, z * 0.026],
        (u) => [0.572 + 0.022 * u, at(0.51, 2) - 0.03 + 0.016 * u, z * (0.052 - 0.01 * u)],
        -0.005,
      )
      fin(
        3,
        6,
        6,
        (u) => [0.206 + 0.018 * u, -0.046, z * 0.045],
        (u) => [0.3 + 0.026 * u, -0.092 + 0.03 * u, z * (0.088 - 0.018 * u)],
        -0.008,
      )
    }
    return {
      pos: new Float32Array(pos),
      nor: new Float32Array(nor),
      mem: new Float32Array(mem),
      idx: new Uint16Array(idx),
    }
  }

  /* ───────────────────────── river state ───────────────────────── */
  const river = {
    t: 0,
    U: 0.36,
    off: {
      a: [rnd(), rnd(), rnd()],
      b: [rnd(), rnd(), rnd()],
      A: [rnd(), rnd(), rnd()],
      B: [rnd(), rnd(), rnd()],
      r: [rnd(), rnd(), rnd(), rnd()],
    },
    gust: wander(0.021),
    clar: wander(0.0031),
    wk: [wander(0.31), wander(0.27), wander(0.36), wander(0.24)],
    cloud: wander(0.013),
    flick: wander(0.21),
    day: wander(0.0016),
    wake: [0, 0, 0, 0],
    surge: 1,
    sun: 1,
    c: 2.5,
    preset: Number(query.get('turbidity')) || 0,
    event: null,
    nextEvent: range(35, 80),
    puffs: [],
    nextPuff: 2,
    ph: 0.0,
    seeds: [
      [rnd(), rnd(), rnd()],
      [rnd(), rnd(), rnd()],
    ],
    profile(y) {
      return 0.3 + 0.7 * Math.pow(clamp(y / 0.75, 0, 1), 0.38)
    },
    step(dt) {
      this.t += dt
      const t = this.t,
        o = this.off
      this.U = 0.36 * (1 + 0.14 * this.gust(t))
      const U = this.U
      const adv = (v, s, k, dy, dz) => {
        v[0] = wrap(v[0] + DIR[0] * U * k * s[0] * dt)
        v[1] = wrap(v[1] + dy * dt)
        v[2] = wrap(v[2] + DIR[2] * U * k * s[2] * dt + dz * dt)
      }
      // Eddies travel a little slower than the water carrying them, and the slice drifts, so no pattern returns.
      adv(o.a, [0.42, 0.6, 0.5], 0.78, 0.0113, 0.0171)
      o.b[1] = wrap(o.b[1] + U * 0.86 * 1.55 * dt)
      o.b[0] = wrap(o.b[0] + 0.0531 * dt)
      o.b[2] = wrap(o.b[2] + 0.0377 * dt)
      o.A[0] = wrap(o.A[0] - U * 0.9 * 0.13 * dt)
      o.A[1] = wrap(o.A[1] + 0.0217 * dt)
      o.A[2] = wrap(o.A[2] + 0.0313 * dt)
      o.B[2] = wrap(o.B[2] - U * 0.9 * 0.33 * dt)
      o.B[0] = wrap(o.B[0] + 0.0471 * dt)
      o.B[1] = wrap(o.B[1] + 0.0389 * dt)
      o.r[0] = wrap(o.r[0] - 0.061 * dt)
      o.r[1] = wrap(o.r[1] + 0.023 * dt)
      o.r[2] = wrap(o.r[2] + 0.031 * dt)
      o.r[3] = wrap(o.r[3] - 0.043 * dt)
      for (let i = 0; i < 4; i++) this.wake[i] = this.wk[i](t) * 0.42
      // Turbid pulses (bank slumps, rain upstream) and the odd clearer slug of water.
      if (!this.event && t > this.nextEvent)
        this.event = {
          t0: t,
          len: range(12, 34),
          amp: rnd() < 0.25 ? -range(0.25, 0.45) : range(0.5, 1.5),
        }
      let ev = 0
      if (this.event) {
        const e = this.event,
          x = t - e.t0
        ev = e.amp * smooth(0, 5, x) * (1 - smooth(e.len - 6, e.len, x))
        if (x > e.len) {
          this.event = null
          this.nextEvent = t + range(40, 140)
        }
      }
      this.surge = Math.max(0.35, 1 + 0.2 * this.cloud(t) + ev)
      const level = this.preset || Math.exp(0.24 * this.clar(t))
      this.c = 1.24 * level
      this.sun = (1 + 0.028 * this.flick(t)) * (1 + 0.16 * this.day(t))
      if (t > this.nextPuff) {
        const big = rnd() < 0.12
        this.puff(
          range(-1.5, 0.8),
          range(0.02, 0.07),
          range(0.45, 1.7),
          big ? range(0.16, 0.26) : range(0.06, 0.13),
          big ? range(4, 8) : range(2, 6),
          big ? range(0.9, 1.8) : range(0.35, 1),
        )
        this.nextPuff = t + expo(5.5)
      }
      for (const p of this.puffs) {
        p.age += dt
        p.x += DIR[0] * U * 0.4 * dt
      }
      this.puffs = this.puffs.filter((p) => p.age < p.life)
      this.ph += dt / 2.6
      if (this.ph >= 1) {
        this.ph -= 1
        this.seeds[0] = [rnd(), rnd(), rnd()]
      }
      const q = wrap(this.ph + 0.5)
      if (this.lastQ !== undefined && q < this.lastQ) this.seeds[1] = [rnd(), rnd(), rnd()]
      this.lastQ = q
    },
    puff(x, y, z, r, s, life) {
      if (this.puffs.length < 8) this.puffs.push({ x, y, z, r, s, life, age: 0 })
    },
  }

  /* ───────────────────────── salmon behaviour ───────────────────────── */
  const SPECIES = [
    // weight, length range, colours are linear reflectance
    {
      name: 'sockeye',
      w: 0.4,
      L: [0.54, 0.68],
      depth: 1.05,
      back: [0.045, 0.05, 0.03],
      flank: [0.245, 0.11, 0.068],
      pale: [0.26, 0.25, 0.2],
      belly: [0.42, 0.33, 0.25],
      head: [0.085, 0.1, 0.055],
      spot: 0.1,
      mir: 0.1,
      bar: 0,
    },
    {
      name: 'chum',
      w: 0.2,
      L: [0.6, 0.76],
      depth: 1.03,
      back: [0.05, 0.055, 0.036],
      flank: [0.17, 0.145, 0.085],
      pale: [0.25, 0.25, 0.2],
      belly: [0.4, 0.38, 0.29],
      head: [0.08, 0.085, 0.055],
      spot: 0.1,
      mir: 0.12,
      bar: 0.16,
    },
    {
      name: 'coho',
      w: 0.15,
      L: [0.56, 0.74],
      depth: 1.02,
      back: [0.042, 0.048, 0.036],
      flank: [0.2, 0.11, 0.08],
      pale: [0.29, 0.29, 0.25],
      belly: [0.46, 0.45, 0.38],
      head: [0.065, 0.07, 0.05],
      spot: 0.4,
      mir: 0.26,
      bar: 0,
    },
    {
      name: 'chinook',
      w: 0.13,
      L: [0.76, 0.98],
      depth: 1.1,
      back: [0.036, 0.035, 0.023],
      flank: [0.125, 0.09, 0.052],
      pale: [0.22, 0.21, 0.17],
      belly: [0.34, 0.3, 0.23],
      head: [0.05, 0.05, 0.034],
      spot: 0.6,
      mir: 0.1,
      bar: 0,
    },
    {
      name: 'pink',
      w: 0.12,
      L: [0.42, 0.53],
      depth: 1.06,
      back: [0.06, 0.062, 0.042],
      flank: [0.2, 0.18, 0.115],
      pale: [0.29, 0.29, 0.24],
      belly: [0.5, 0.48, 0.4],
      head: [0.085, 0.085, 0.06],
      spot: 0.45,
      mir: 0.16,
      bar: 0,
    },
  ]
  function pickSpecies() {
    let r = rnd()
    for (const s of SPECIES) {
      r -= s.w
      if (r < 0) return s
    }
    return SPECIES[0]
  }
  const view = { tx: 0.72, ty: 0.404, W: 960, H: 544 }
  // A height that sits in frame at distance z: v runs from 0, just under centre, to 1, near the top.
  const lane = (z, v) => CAM_Y - z * Math.tan(PITCH) + z * view.ty * mix(-0.1, 0.66, v)
  const edge = (z, L) => view.tx * z * 1.04 + L * 0.62 + 0.04

  class Salmon {
    constructor(o = {}) {
      const S = o.species || pickSpecies(),
        male = rnd() < 0.5,
        ripe = rnd() ** 1.3
      this.S = S
      this.L = range(...S.L) * (male ? 1.03 : 0.98)
      this.ripe = ripe
      const col = (a, b) => a.map((x, i) => mix(x, b[i], ripe) * this.tone)
      this.tone = range(0.82, 1.15)
      this.back = S.back.map((x) => x * this.tone)
      this.flank = col(S.pale, S.flank)
      this.belly = S.belly.map((x) => x * mix(1, 0.7, ripe))
      this.head = S.head.map((x) => x * this.tone)
      this.skin = [S.spot, S.mir * (1 - ripe * 0.8), S.bar * ripe, rnd()]
      this.morph = [
        S.depth * range(0.94, 1.07),
        male ? (S.name === 'pink' ? 0.55 : S.name === 'sockeye' ? 0.24 : 0.09) * ripe : 0,
        range(0.94, 1.06),
        male ? ripe * range(0.4, 1) : ripe * 0.15,
      ]
      // How far off the lens it chooses to pass. Most stay where the water can hide them.
      const r = rnd()
      this.z0 =
        o.z ?? (r < 0.13 ? range(0.7, 0.92) : r < 0.7 ? range(0.92, 1.38) : range(1.38, 2.05))
      this.z1 = this.z0 + range(-0.1, 0.34)
      this.y0 = o.y ?? lane(this.z0, rnd())
      this.hw = [wander(0.05), wander(0.043), wander(0.09), wander(0.11), wander(0.13)]
      this.p = [edge(this.z0, this.L) + (o.dx || 0) + 0.02, this.y0, this.z0]
      this.cruise = o.cruise ?? range(0.13, 0.44)
      this.mode = 'cruise'
      this.until = range(1, 4)
      this.age = 0
      this.us = this.cruise + this.water()
      this.yaw = 0
      this.pitch = 0
      this.roll = 0
      this.bend = 0
      this.phase = rnd()
      this.amp = 0.8
      this.vy = 0
      this.seen = false
      this.side = o.side || 0
    }
    water() {
      return river.U * river.profile(this.p[1]) * (this.p[1] < 0.24 ? 0.86 : 1)
    }
    think() {
      const r = rnd(),
        x = this.p[0] / edge(this.p[2], 0)
      if (this.mode === 'cruise') {
        if (r < 0.4) {
          this.mode = 'cruise'
          this.until = range(1.5, 5)
          this.vary = range(0.75, 1.3)
        } else if (r < 0.66 && Math.abs(x) < 0.9) {
          this.mode = 'hold'
          this.until = range(1.8, 8.5)
        } else {
          this.mode = 'burst'
          this.until = range(0.45, 1.15)
          if (this.p[1] < 0.3 && rnd() < 0.5)
            river.puff(this.p[0] + this.L * 0.4, 0.05, this.p[2], 0.11, range(3, 7), 0.45)
        }
      } else if (this.mode === 'hold') {
        if (r < 0.17) {
          this.mode = 'slip'
          this.until = range(0.7, 2)
        } else if (r < 0.62) {
          this.mode = 'burst'
          this.until = range(0.5, 1.2)
        } else {
          this.mode = 'cruise'
          this.until = range(2, 6)
          this.vary = range(0.7, 1.2)
        }
      } else {
        this.mode = 'cruise'
        this.until = range(2, 6)
        this.vary = range(0.8, 1.25)
      }
    }
    step(dt) {
      this.age += dt
      this.until -= dt
      if (this.until <= 0) this.think()
      const t = river.t,
        W = this.water(),
        [a, b, c, d, e] = this.hw
      const over = {
        cruise: this.cruise * (this.vary || 1),
        hold: 0.02 * a(t * 2),
        burst: this.cruise + 0.62 / Math.sqrt(this.L / 0.6),
        slip: -0.13,
      }[this.mode]
      const want = W + over,
        rate = this.mode === 'burst' ? 3.4 : this.mode === 'slip' ? 1.0 : 1.5
      const du = (want - this.us) * Math.min(1, rate * dt)
      this.us += du
      // Steer: hold a lane, yaw to correct, lean into turns.
      const prog = clamp(0.5 - this.p[0] / (2 * edge(this.p[2], 0)), 0, 1),
        zt = mix(this.z0, this.z1, prog) + 0.07 * b(t)
      const yawT = clamp((zt - this.p[2]) * 1.1, -0.3, 0.3) + 0.16 + 0.055 * c(t) // +.16 rad: nose into the slanted current
      const dyaw = (yawT - this.yaw) * Math.min(1, 1.6 * dt)
      this.yaw += dyaw
      this.bend += (clamp((dyaw / dt) * 0.55, -0.35, 0.35) - this.bend) * Math.min(1, 4 * dt)
      const yt = Math.max(
          0.13 + this.L * 0.115,
          this.y0 + 0.055 * d(t) + (this.mode === 'hold' ? -0.035 : 0),
        ),
        vyT = clamp((yt - this.p[1]) * 1.2, -0.1, 0.1)
      this.vy += (vyT - this.vy) * Math.min(1, 2.2 * dt)
      this.pitch +=
        (Math.atan2(this.vy, Math.max(this.us, 0.25)) * 0.8 - this.pitch) * Math.min(1, 3 * dt)
      this.roll += (0.05 * e(t) - this.bend * 0.35 - this.roll) * Math.min(1, 3 * dt)
      const fx = -Math.cos(this.yaw),
        fz = Math.sin(this.yaw)
      this.p[0] += (fx * this.us + DIR[0] * W) * dt
      this.p[2] += (fz * this.us + DIR[2] * W) * dt
      this.p[1] += this.vy * dt
      this.p[2] = Math.max(this.p[2], 0.58)
      // Stride length sets the beat: about 0.65 body lengths of water per tail beat.
      const bl = this.us / this.L,
        beat = clamp(bl / 0.65, 0.55, 6),
        effort = clamp((du / dt) * 0.35, 0, 0.6)
      const ampT = clamp(0.5 + 0.26 * bl, 0.55, 1.15) + effort * 0.35
      this.amp += ((this.mode === 'slip' ? 0.5 : ampT) - this.amp) * Math.min(1, 4 * dt)
      this.phase = wrap(this.phase + beat * dt)
      this.beat = beat
      return (
        this.p[0] > -edge(this.p[2], this.L) - 0.03 &&
        this.p[0] < edge(this.p[2], this.L) + 3.5 &&
        this.age < 140
      )
    }
    basis() {
      const cy = Math.cos(this.yaw),
        sy = Math.sin(this.yaw),
        cp = Math.cos(this.pitch),
        sp = Math.sin(this.pitch)
      const F = [-cy * cp, sp, sy * cp]
      let U = [cy * sp, cp, -sy * sp],
        L = [U[1] * F[2] - U[2] * F[1], U[2] * F[0] - U[0] * F[2], U[0] * F[1] - U[1] * F[0]]
      const c = Math.cos(this.roll),
        s = Math.sin(this.roll)
      return { F, U: U.map((x, i) => x * c + L[i] * s), L: L.map((x, i) => x * c - U[i] * s) }
    }
  }
  /* Run timing. Mostly waiting. */
  const run = {
    fish: [],
    regime: 'trickle',
    until: range(70, 130),
    next: range(13, 24),
    total: 0,
    table: {
      quiet: { w: 0.46, len: [80, 270], gap: 0, group: 0 },
      trickle: { w: 0.4, len: [70, 200], gap: 36, group: 0.22 },
      push: { w: 0.115, len: [25, 60], gap: 9, group: 0.45 },
      surge: { w: 0.025, len: [30, 75], gap: 3.4, group: 0.55 },
    },
    pick() {
      let r = rnd()
      for (const k in this.table) {
        r -= this.table[k].w
        if (r < 0) return k === 'quiet' && this.regime === 'quiet' ? 'trickle' : k
      }
      return 'trickle'
    }, // never two quiet spells in a row
    send(n = 1, o = {}) {
      let x = 0
      const z = o.z ?? (rnd() < 0.6 ? range(0.9, 1.4) : range(1.2, 1.9)),
        v = range(0.2, 0.8),
        sp = n > 1 && rnd() < 0.8 ? pickSpecies() : undefined,
        cr = range(0.17, 0.38)
      for (let i = 0; i < n && this.fish.length < 26; i++) {
        const zi = clamp(z + range(-0.3, 0.3), 0.68, 2.2)
        this.fish.push(
          new Salmon(
            n > 1
              ? {
                  dx: x,
                  z: zi,
                  y: lane(zi, clamp(v + range(-0.4, 0.4), 0, 1)),
                  species: sp,
                  cruise: cr * range(0.85, 1.18),
                }
              : o,
          ),
        )
        x += range(0.22, 0.85)
        this.total++
      }
    },
    step(dt) {
      this.until -= dt
      if (this.until <= 0) {
        this.regime = this.pick()
        const r = this.table[this.regime]
        this.until = range(...r.len)
        this.next = r.gap ? expo(r.gap) : Infinity
      }
      this.next -= dt
      if (this.next <= 0) {
        const r = this.table[this.regime]
        this.send(rnd() < r.group ? 2 + Math.floor(rnd() * rnd() * 5) : 1)
        this.next = 2.5 + expo(r.gap)
      }
      this.fish = this.fish.filter((s) => s.step(dt))
      // Schoolmates give each other room.
      for (let i = 0; i < this.fish.length; i++)
        for (let j = i + 1; j < this.fish.length; j++) {
          const a = this.fish[i],
            b = this.fish[j],
            dx = a.p[0] - b.p[0],
            dy = a.p[1] - b.p[1],
            dz = a.p[2] - b.p[2],
            d2 = dx * dx * 0.35 + dy * dy * 3 + dz * dz * 3
          if (d2 < 0.09) {
            const k = (0.09 - d2) * 1.6 * dt,
              q = Math.sqrt(d2) + 0.05
            a.p[1] += (dy / q) * k
            b.p[1] -= (dy / q) * k
            a.p[2] += (dz / q) * k
            b.p[2] -= (dz / q) * k
          }
        }
      for (const s of this.fish) s.p[1] = clamp(s.p[1], 0.11 + s.L * 0.11, 1.05)
    },
  }
  /* Twigs, leaves and torn weed riding the current: the shadows that turn out not to be fish. */
  const drift = {
    items: [],
    next: range(5, 14),
    add(kind) {
      const z = range(0.45, 1.75),
        k = kind ?? (rnd() < 0.42 ? 1 : rnd() < 0.62 ? 2 : 3)
      const it = {
        k,
        p: [-(view.tx * z * 1.1 + 0.25), range(0.1, 0.75), z],
        a: [range(0, 6), range(0, 6), range(0, 6)],
        w: [range(-0.9, 0.9), range(-0.7, 0.7), range(-1.1, 1.1)],
        n: k === 3 ? 2 + Math.floor(rnd() * 6) : 1,
        off: Math.floor(rnd() * 40),
        wob: wander(0.12),
        wy: wander(0.09),
        shape:
          k === 1
            ? [range(0.07, 0.26), range(0.0016, 0.0045), 0, 1]
            : k === 2
              ? [range(0.03, 0.062), range(0.007, 0.014), 0, 2]
              : [range(0.09, 0.24), range(0.0015, 0.0035), 0, 0],
        col:
          k === 1
            ? [0.075, 0.055, 0.034]
            : k === 2
              ? rnd() < 0.5
                ? [0.15, 0.105, 0.045]
                : [0.12, 0.13, 0.055]
              : [0.075, 0.09, 0.036],
      }
      this.items.push(it)
    },
    step(dt) {
      this.next -= dt
      if (this.next <= 0) {
        this.add()
        this.next = 4 + expo(17)
      }
      for (const i of this.items) {
        const v = river.U * river.profile(i.p[1]) * 0.95
        i.p[0] += (DIR[0] * v + 0.05 * i.wob(river.t)) * dt
        i.p[1] = Math.max(0.05, i.p[1] + (0.05 * i.wy(river.t) - 0.006) * dt)
        i.p[2] = Math.max(0.3, i.p[2] + (DIR[2] * v + 0.03 * i.wob(river.t * 1.3 + 9)) * dt)
        for (let k = 0; k < 3; k++) i.a[k] += i.w[k] * dt * (1 + 0.6 * i.wy(river.t * 1.7 + k))
      }
      this.items = this.items.filter((i) => i.p[0] < view.tx * i.p[2] * 1.1 + 0.4)
    },
  }
  /* Things stuck to the port. */
  const lens = {
    spots: [],
    next: range(20, 50),
    init() {
      for (let i = 0; i < 3; i++)
        this.spots.push({
          x: range(-0.8, 0.8),
          y: range(-0.42, 0.42),
          r: range(0.018, 0.045),
          o: range(0.1, 0.22),
          rot: range(0, 6),
          asp: range(1, 1.8),
          s: rnd(),
          tone: rnd() < 0.7 ? range(0.55, 0.75) : range(1.12, 1.25),
          life: 1e9,
          age: 99,
          fixed: true,
        })
    },
    step(dt) {
      this.next -= dt
      if (this.next <= 0 && this.spots.length < 7) {
        this.next = range(40, 120)
        const as = view.W / view.H,
          leaf = rnd() < 0.35
        this.spots.push({
          x: range(-0.42, 0.42) * as,
          y: range(-0.4, 0.4),
          r: leaf ? range(0.05, 0.09) : range(0.012, 0.04),
          o: leaf ? range(0.35, 0.55) : range(0.25, 0.5),
          rot: range(0, 6),
          asp: leaf ? range(2, 3.2) : range(1, 1.6),
          s: rnd(),
          tone: range(0.3, 0.6),
          life: range(7, 45),
          age: 0,
          fl: wander(1.7),
        })
      }
      for (const s of this.spots) {
        s.age += dt
        if (s.fixed) continue
        if (s.age > s.life) {
          s.v = (s.v || 0.05) + dt * 2.6
          s.x += s.v * dt
          s.rot += s.v * dt * 1.2
          s.y += Math.sin(s.s * 50) * s.v * dt * 0.25
        } else if (s.fl) {
          s.rot += s.fl(river.t) * 0.1 * dt
          s.x += 0.0006 * s.fl(river.t * 1.3) * dt
        }
      }
      this.spots = this.spots.filter((s) => s.x < (view.W / view.H) * 0.5 + 0.2)
    },
  }
  lens.init()

  /* ───────────────────────── GL plumbing ───────────────────────── */
  let gl,
    G = {}
  function program(vs, fs, tf) {
    const make = (type, src) => {
      const s = gl.createShader(type)
      gl.shaderSource(s, src)
      gl.compileShader(s)
      return s
    }
    const p = gl.createProgram(),
      a = make(gl.VERTEX_SHADER, vs),
      b = make(gl.FRAGMENT_SHADER, fs)
    gl.attachShader(p, a)
    gl.attachShader(p, b)
    if (tf) gl.transformFeedbackVaryings(p, tf, gl.INTERLEAVED_ATTRIBS)
    gl.linkProgram(p)
    return { p, a, b, u: null }
  }
  function finish(q) {
    if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) {
      const why = [
        gl.getShaderInfoLog(q.a),
        gl.getShaderInfoLog(q.b),
        gl.getProgramInfoLog(q.p),
      ].join('\n')
      throw new Error('shader: ' + why)
    }
    q.u = {}
    const n = gl.getProgramParameter(q.p, gl.ACTIVE_UNIFORMS)
    for (let i = 0; i < n; i++) {
      const s = gl.getActiveUniform(q.p, i),
        nm = s.name.replace('[0]', '')
      q.u[nm] = gl.getUniformLocation(q.p, s.name)
    }
  }
  let cur
  const use = (q) => {
    gl.useProgram(q.p)
    cur = q.u
  }
  const u1 = (n, x) => gl.uniform1f(cur[n], x),
    i1 = (n, x) => gl.uniform1i(cur[n], x),
    ui = (n, x) => gl.uniform1ui(cur[n], x)
  const u2 = (n, a, b) => gl.uniform2f(cur[n], a, b),
    u3 = (n, a) => gl.uniform3fv(cur[n], a),
    u4 = (n, a) => gl.uniform4fv(cur[n], a)
  function tex2(unit, name, t) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.uniform1i(cur[name], unit)
  }
  function tex3(unit, name, t) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_3D, t)
    gl.uniform1i(cur[name], unit)
  }
  function make3(w, h, d, wrapMode) {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_3D, t)
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA16F, w, h, d)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    for (const a of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D, a, wrapMode)
    return t
  }
  function make2(w, h, filter, levels = 1) {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA16F, w, h)
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter,
    )
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return t
  }
  function fbo(texs, depth) {
    const b = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, b)
    texs.forEach((t, i) =>
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0),
    )
    if (depth)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
    gl.drawBuffers(texs.map((_, i) => gl.COLOR_ATTACHMENT0 + i))
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('framebuffer incomplete')
    return b
  }
  const quad = () => {
    gl.bindVertexArray(G.empty)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  const target = (b, w, h) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, b)
    gl.viewport(0, 0, w, h)
  }

  const NP = [9000, 46, 22, 120] // particles per class
  function initGL() {
    G = { vi: 0, pi: 0, di: 0 }
    gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    })
    if (!gl)
      return (
        fail(
          'This simulated camera needs WebGL 2 with float render targets. Try a current version of Chrome, Edge, Firefox or Safari with hardware acceleration turned on.',
        ),
        false
      )
    if (
      !gl.getExtension('EXT_color_buffer_float') &&
      !gl.getExtension('EXT_color_buffer_half_float')
    )
      return (
        fail(
          'This simulated camera needs floating-point render targets, which this graphics hardware does not provide.',
        ),
        false
      )
    G.empty = gl.createVertexArray()
    const P = (G.P = {
      noise: program(FSQ, NOISE_FS),
      curl: program(FSQ, CURL_FS),
      sim: program(FSQ, SIM_FS),
      bed: program(FSQ, BED_FS),
      scene: program(FSQ, SCENE_FS),
      fish: program(FISH_VS, FISH_FS),
      strip: program(STRIP_VS, STRIP_FS),
      water: program(FSQ, WATER_FS),
      blur: program(FSQ, BLUR_FS),
      pup: program(PUP_VS, HEAD + 'out vec4 o;void main(){o=vec4(0.);}', ['oS']),
      pdr: program(PDR_VS, PDR_FS),
      agc: program(FSQ, AGC_FS),
      camera: program(FSQ, CAMERA_FS),
      fdct: program(FSQ, FDCT_FS),
      idct: program(FSQ, IDCT_FS),
      show: program(FSQ, SHOW_FS),
    })
    for (const k in P) finish(P[k])
    // tiling noise and turbulence
    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    G.noise = make3(64, 64, 64, gl.REPEAT)
    G.curl = make3(48, 48, 48, gl.REPEAT)
    const bake = gl.createFramebuffer()
    for (const [q, t, n] of [
      [P.noise, G.noise, 64],
      [P.curl, G.curl, 48],
    ]) {
      use(q)
      target(bake, n, n)
      for (let z = 0; z < n; z++) {
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, z)
        u1('uZ', (z + 0.5) / n)
        quad()
      }
    }
    // sediment volume, ping-pong, four slices per pass
    G.vol = [0, 1].map(() => make3(VW, VH, VD, gl.CLAMP_TO_EDGE))
    G.volF = G.vol.map((t) => {
      const a = []
      for (let l = 0; l < VD; l += 4) {
        const b = gl.createFramebuffer()
        gl.bindFramebuffer(gl.FRAMEBUFFER, b)
        for (let i = 0; i < 4; i++)
          gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, t, 0, l + i)
        gl.drawBuffers([0, 1, 2, 3].map((i) => gl.COLOR_ATTACHMENT0 + i))
        gl.clearColor(1, 0, 1, 0.5)
        gl.clear(gl.COLOR_BUFFER_BIT)
        a.push(b)
      }
      return a
    })
    // particles
    const n = NP.reduce((a, b) => a + b),
      st = new Float32Array(n * 4),
      pr = new Float32Array(n * 4)
    let i = 0
    NP.forEach((m, c) => {
      const zr = [
        [0.13, 1.55],
        [0.05, 0.24],
        [0.25, 1.3],
        [0.16, 1.4],
      ][c]
      for (let k = 0; k < m; k++, i++) {
        const z = mix(zr[0], zr[1], rnd() ** 1.35),
          h = rnd()
        st.set(
          [
            (rnd() * 2 - 1) * (view.tx * 1.2 * z + 0.1),
            Math.max(0.02, CAM_Y - z * Math.tan(PITCH) + (rnd() * 2 - 1) * view.ty * 1.2 * z),
            z,
            rnd(),
          ],
          i * 4,
        )
        pr.set(
          [
            c,
            [
              0.0003 + 0.0014 * h ** 7,
              0.0005 + 0.0016 * h ** 2,
              0.0005 + 0.0012 * h ** 2,
              0.0011 + 0.0042 * h ** 2.5,
            ][c],
            rnd(),
            rnd(),
          ],
          i * 4,
        )
      }
    })
    G.pn = n
    const pb = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, pb)
    gl.bufferData(gl.ARRAY_BUFFER, pr, gl.STATIC_DRAW)
    G.part = [0, 1].map(() => {
      const b = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, b)
      gl.bufferData(gl.ARRAY_BUFFER, st, gl.DYNAMIC_COPY)
      return b
    })
    const pvao = (b, div) => {
      const v = gl.createVertexArray()
      gl.bindVertexArray(v)
      ;[b, pb].forEach((x, k) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, x)
        gl.enableVertexAttribArray(k)
        gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 0, 0)
        gl.vertexAttribDivisor(k, div)
      })
      return v
    }
    G.pU = G.part.map((b) => pvao(b, 0))
    G.pD = G.part.map((b) => pvao(b, 1))
    G.tf = G.part.map((b) => {
      const t = gl.createTransformFeedback()
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, t)
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, b)
      return t
    })
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null)
    // salmon
    const m = buildSalmon()
    G.fv = gl.createVertexArray()
    gl.bindVertexArray(G.fv)
    ;[m.pos, m.nor, m.mem].forEach((a, k) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW)
      gl.enableVertexAttribArray(k)
      gl.vertexAttribPointer(k, k === 2 ? 1 : 4, gl.FLOAT, false, 0, 0)
    })
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW)
    G.fn = m.idx.length
    // strips
    const sr = new Float32Array(64 * 4).map(() => rnd())
    G.sv = gl.createVertexArray()
    gl.bindVertexArray(G.sv)
    G.sb = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, G.sb)
    gl.bufferData(gl.ARRAY_BUFFER, sr, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0)
    gl.vertexAttribDivisor(0, 1)
    gl.bindVertexArray(null)
    G.agc = [0, 1].map(() => make2(1, 1, gl.NEAREST))
    G.agcF = G.agc.map((t) => fbo([t]))
    G.agcFresh = true
    const e = gl.getError()
    if (e) throw new Error('gl error ' + e)
    G.bedA = make2(BED_W, BED_H, gl.LINEAR)
    G.bedN = make2(BED_W, BED_H, gl.LINEAR)
    G.bedF = fbo([G.bedA, G.bedN])
    G.bedRow = 0
    G.res = null
    resize(true)
    return true
  }
  let quality = 544
  function resize(force) {
    const cw = Math.max(1, canvas.clientWidth),
      ch = Math.max(1, canvas.clientHeight),
      as = clamp(cw / ch, 0.42, 2.9)
    const dpr = Math.min(devicePixelRatio || 1, 2),
      w = Math.min(2560, Math.round(cw * dpr)),
      h = Math.min(2560, Math.round(ch * dpr))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    let H = quality,
      W = H * as
    if (as < 1) {
      W = quality * 0.72
      H = W / as
    }
    W = Math.round(W / 8) * 8
    H = Math.round(H / 8) * 8
    view.ty = 0.404 * clamp(Math.pow(1.35 / as, 0.55), 1, 1.6)
    view.tx = (view.ty * W) / H
    view.W = W
    view.H = H
    if (!force && G.res && G.res.W === W && G.res.H === H) return
    if (G.res) {
      G.res.tex.forEach((t) => gl.deleteTexture(t))
      G.res.fb.forEach((b) => gl.deleteFramebuffer(b))
      gl.deleteRenderbuffer(G.res.depth)
    }
    const lv = Math.floor(Math.log2(Math.max(W, H))) + 1,
      R = (G.res = { W, H, tex: [], fb: [] })
    const T = (f, l) => {
        const t = make2(W, H, f, l)
        R.tex.push(t)
        return t
      },
      B = (t, d) => {
        const b = fbo(t, d)
        R.fb.push(b)
        return b
      }
    R.depth = gl.createRenderbuffer()
    gl.bindRenderbuffer(gl.RENDERBUFFER, R.depth)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H)
    R.scene = T(gl.NEAREST)
    R.sceneF = B([R.scene], R.depth)
    R.water = T(gl.LINEAR, lv)
    R.waterF = B([R.water])
    R.img = T(gl.LINEAR)
    R.imgF = B([R.img])
    R.raw = T(gl.NEAREST)
    R.rawF = B([R.raw])
    R.ca = T(gl.NEAREST)
    R.caF = B([R.ca])
    R.cb = T(gl.NEAREST)
    R.cbF = B([R.cb])
    R.dec = [T(gl.LINEAR), T(gl.LINEAR)]
    R.decF = R.dec.map((t) => B([t]))
    for (const b of R.decF) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, b)
      gl.clearColor(0.05, 0, 0, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
  }
  // The stones, once, a few rows per frame so no GPU is ever handed seconds of work in one go.
  function bakeBed(rows) {
    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    use(G.P.bed)
    target(G.bedF, BED_W, BED_H)
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(0, G.bedRow, BED_W, rows)
    quad()
    gl.disable(gl.SCISSOR_TEST)
    G.bedRow += rows
  }

  /* ───────────────────────── one tick of the river ───────────────────────── */
  let tick = 0,
    fade = 0
  function flowUniforms() {
    tex3(4, 'uCurl', G.curl)
    u1('uU', river.U)
    u3('uOffA', river.off.a)
    u3('uOffB', river.off.b)
    u4('uWake', river.wake)
  }
  function lightUniforms() {
    tex3(3, 'uVol', G.vol[G.vi])
    const k = 0.42 + river.c * 0.36
    u3('uKd', [k * 0.98, k, k * 1.3])
    u1('uSun', river.sun)
  }
  function simulate(dt, life = true) {
    river.step(dt)
    if (life) {
      run.step(dt)
      drift.step(dt)
      lens.step(dt)
    }
    tick++
    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    use(G.P.sim)
    flowUniforms()
    tex3(3, 'uVol', G.vol[G.vi])
    tex3(5, 'uNoise', G.noise)
    u1('uDt', dt)
    u1('uSurge', river.surge)
    u3('uAmbA', river.off.A)
    u3('uAmbB', river.off.B)
    u4('uRip', river.off.r)
    const p = new Float32Array(32).fill(1),
      s = new Float32Array(8)
    river.puffs.forEach((q, i) => {
      p.set([q.x, q.y, q.z, q.r], i * 4)
      s[i] = q.s * Math.sin((Math.PI * q.age) / q.life)
    })
    gl.uniform4fv(cur.uPuff, p)
    gl.uniform1fv(cur.uPuffS, s)
    const out = G.volF[1 - G.vi]
    for (let i = 0; i < out.length; i++) {
      target(out[i], VW, VH)
      i1('uLayer', i * 4)
      quad()
    }
    G.vi = 1 - G.vi
    use(G.P.pup)
    flowUniforms()
    u2('uTan', view.tx, view.ty)
    u1('uDt', dt)
    u1('uT', river.t % 6283.1853)
    ui('uTick', tick >>> 0)
    gl.bindVertexArray(G.pU[G.pi])
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, G.tf[1 - G.pi])
    gl.enable(gl.RASTERIZER_DISCARD)
    gl.beginTransformFeedback(gl.POINTS)
    gl.drawArrays(gl.POINTS, 0, G.pn)
    gl.endTransformFeedback()
    gl.disable(gl.RASTERIZER_DISCARD)
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null)
    gl.bindVertexArray(null)
    G.pi = 1 - G.pi
  }
  const WEEDS = [
    // rooted growth: position, [length, half width, spread, profile], strands, first random row
    [[0.4, 0.12, 0.95], [0.3, 0.0024, 0.05, 0], 15, 0],
    [[-0.4, 0.125, 0.8], [0.15, 0.0018, 0.07, 0], 16, 9],
    [[0.92, 0.235, 1.14], [0.24, 0.002, 0.1, 0], 10, 21],
    [[-1.02, 0.24, 1.36], [0.34, 0.003, 0.2, 0], 16, 5],
    [[0.2, 0.03, 0.63], [0.1, 0.0014, 0.08, 0], 9, 33],
    [[-0.06, 0.12, 1.46], [0.26, 0.0028, 0.18, 0], 13, 17],
  ]
  function strips(offset) {
    gl.bindBuffer(gl.ARRAY_BUFFER, G.sb)
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, offset * 16)
  }
  function render() {
    const R = G.res,
      { W, H } = R,
      P = G.P
    // 1 solid things, lit through the water above them
    target(R.sceneF, W, H)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.ALWAYS)
    gl.depthMask(true)
    use(P.scene)
    tex2(0, 'uA', G.bedA)
    tex2(1, 'uN', G.bedN)
    tex3(5, 'uNoise', G.noise)
    lightUniforms()
    u2('uTan', view.tx, view.ty)
    u4('uRip', river.off.r)
    const near = run.fish
        .filter((s) => Math.abs(s.p[0]) < 3)
        .sort((a, b) => a.p[2] - b.p[2])
        .slice(0, 8),
      oc = new Float32Array(32)
    near.forEach((s, i) => oc.set([s.p[0], s.p[1], s.p[2], s.L], i * 4))
    gl.uniform4fv(cur.uOcc, oc)
    quad()
    gl.depthFunc(gl.LESS)
    use(P.strip)
    flowUniforms()
    lightUniforms()
    u2('uTan', view.tx, view.ty)
    u1('uT', river.t % 6283.1853)
    gl.bindVertexArray(G.sv)
    i1('uMode', 0)
    u3('uCol', [0.062, 0.078, 0.03])
    gl.uniformMatrix3fv(cur.uRot, false, [1, 0, 0, 0, 1, 0, 0, 0, 1])
    for (const [r, s, n, o] of WEEDS) {
      strips(o)
      u3('uRoot', r)
      u4('uShape', s)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, SEG * 2 + 2, n)
    }
    for (const d of drift.items) {
      const [a, b, c] = d.a,
        ca = Math.cos(a),
        sa = Math.sin(a),
        cb = Math.cos(b),
        sb = Math.sin(b),
        cc = Math.cos(c),
        sc = Math.sin(c)
      gl.uniformMatrix3fv(cur.uRot, false, [
        cb * cc,
        sa * sb * cc + ca * sc,
        -ca * sb * cc + sa * sc,
        -cb * sc,
        -sa * sb * sc + ca * cc,
        ca * sb * sc + sa * cc,
        sb,
        -sa * cb,
        ca * cb,
      ])
      strips(d.off)
      i1('uMode', d.k === 3 ? 2 : 1)
      u3('uRoot', d.p)
      u4('uShape', d.shape)
      u3('uCol', d.col)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, SEG * 2 + 2, d.n)
    }
    if (run.fish.length) {
      use(P.fish)
      u1('uFrame', tick % 64)
      lightUniforms()
      tex3(5, 'uNoise', G.noise)
      u2('uTan', view.tx, view.ty)
      gl.bindVertexArray(G.fv)
      for (const s of run.fish) {
        if (s.p[0] > edge(s.p[2], s.L) + 0.1) continue
        const b = s.basis()
        u3('uPos', s.p)
        u3('uFwd', b.F)
        u3('uUp', b.U)
        u3('uLat', b.L)
        u1('uL', s.L)
        u4('uSwim', [s.phase, s.amp, s.bend, 1.02])
        u4('uMorph', s.morph)
        u3('uBack', s.back)
        u3('uFlank', s.flank)
        u3('uBelly', s.belly)
        u3('uHeadC', s.head)
        u4('uSkin', s.skin)
        gl.drawElements(gl.TRIANGLES, G.fn, gl.UNSIGNED_SHORT, 0)
      }
    }
    gl.disable(gl.DEPTH_TEST)
    // 2 the water between them and the lens
    target(R.waterF, W, H)
    use(P.water)
    tex2(0, 'uScene', R.scene)
    tex3(5, 'uNoise', G.noise)
    flowUniforms()
    lightUniforms()
    u2('uTan', view.tx, view.ty)
    u1('uC', river.c)
    u1('uFrame', tick % 64)
    const a = river.ph,
      b = wrap(river.ph + 0.5)
    u4('uPh', [
      (a - 0.5) * 2.6,
      1 - Math.abs(2 * a - 1) + 0.001,
      (b - 0.5) * 2.6,
      1 - Math.abs(2 * b - 1) + 0.001,
    ])
    u3('uS0', river.seeds[0])
    u3('uS1', river.seeds[1])
    quad()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, R.water)
    gl.generateMipmap(gl.TEXTURE_2D)
    // 3 forward-scatter blur, then grains with their own focus and motion blur
    target(R.imgF, W, H)
    use(P.blur)
    tex2(0, 'uImg', R.water)
    u2('uPx', 1 / W, 1 / H)
    u1('uH', Math.min(W, H))
    quad()
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    use(P.pdr)
    flowUniforms()
    lightUniforms()
    tex2(0, 'uScene', R.scene)
    u2('uTan', view.tx, view.ty)
    u1('uC', river.c)
    u1('uH', H)
    u1('uT', river.t % 6283.1853)
    u2('uRes', W, H)
    gl.bindVertexArray(G.pD[G.pi])
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, G.pn)
    gl.disable(gl.BLEND)
    // 4 slow auto-exposure
    use(P.agc)
    target(G.agcF[1], 1, 1)
    tex2(0, 'uImg', R.water)
    tex2(1, 'uPrev', G.agc[0])
    u1('uK', G.agcFresh ? 1 : 0.012)
    quad()
    G.agc.reverse()
    G.agcF.reverse()
    G.agcFresh = false
    // 5 lens, sensor
    target(R.rawF, W, H)
    use(P.camera)
    tex2(0, 'uImg', R.img)
    tex2(1, 'uAgc', G.agc[0])
    tex3(5, 'uNoise', G.noise)
    u2('uRes', W, H)
    ui('uTick', tick >>> 0)
    u1('uFade', fade)
    u1('uFilm', 1)
    const sa = new Float32Array(28),
      sb = new Float32Array(28)
    lens.spots.forEach((s, i) => {
      sa.set([s.x, s.y, s.r, s.o * smooth(0, 0.25, s.age)], i * 4)
      sb.set([s.rot, s.asp, s.s, s.tone], i * 4)
    })
    gl.uniform4fv(cur.uSpk, sa)
    gl.uniform4fv(cur.uSpq, sb)
    quad()
    // 6 codec
    const o = G.di,
      n = 1 - o
    use(P.fdct)
    tex2(0, 'uSrc', R.raw)
    tex2(1, 'uPrev', R.dec[o])
    u1('uQ', 5.2)
    i1('uIntra', tick & 63)
    i1('uAxis', 0)
    target(R.caF, W, H)
    quad()
    tex2(0, 'uSrc', R.ca)
    i1('uAxis', 1)
    target(R.cbF, W, H)
    quad()
    use(P.idct)
    tex2(0, 'uSrc', R.cb)
    tex2(1, 'uPrev', R.dec[o])
    i1('uAxis', 0)
    target(R.caF, W, H)
    quad()
    tex2(0, 'uSrc', R.ca)
    i1('uAxis', 1)
    target(R.decF[n], W, H)
    quad()
    G.di = n
    // 7 screen
    target(null, canvas.width, canvas.height)
    use(P.show)
    tex2(0, 'uImg', R.dec[n])
    u2('uPx', 1 / W, 1 / H)
    quad()
  }

  /* ───────────────────────── loop ───────────────────────── */
  let last,
    acc = 0,
    alive = false,
    warm = 0,
    slow = 0,
    frames = 0,
    late = 0,
    fences = []
  // Never run more than two frames ahead of the GPU: a queue that only grows ends in a driver reset.
  function gpuBusy() {
    while (fences.length) {
      const s = gl.getSyncParameter(fences[0], gl.SYNC_STATUS)
      if (s !== gl.SIGNALED && !gl.isContextLost()) break
      gl.deleteSync(fences.shift())
    }
    return fences.length >= 2
  }
  function fence() {
    const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    if (f) fences.push(f)
    gl.flush()
  }

  // Finish the riverbed and settle the sediment before starting the playback clock.
  function prepare() {
    if (!alive) return
    if (!gpuBusy()) {
      if (G.bedRow < BED_H) bakeBed(8)
      if (warm > 0) {
        for (let i = 0; i < 4; i++) simulate(STEP * 2, false)
        warm -= 4
      }
      fence()
      if (warm <= 0 && G.bedRow >= BED_H) {
        fade = 1
        render()
        play(loop)
        return
      }
    }
    requestAnimationFrame(prepare)
  }
  function loop(ms) {
    if (!alive) return
    const busy = gpuBusy()
    if (last === undefined) {
      last = ms
      return
    }
    acc += Math.min((ms - last) / 1000, 0.12)
    last = ms
    if (acc < STEP - 0.004) return
    if (busy) {
      late++
      acc = Math.min(acc, STEP * 3)
    } else {
      let n = 0
      while (acc >= STEP - 0.004 && n < 3) {
        simulate(STEP)
        acc -= STEP
        n++
      }
      acc = clamp(acc, -0.01, STEP)
      render()
      fence()
    }
    // If the GPU cannot keep up, drop resolution before dropping time.
    if (++frames >= 60) {
      slow = late / frames > 0.4 ? slow + 1 : 0
      frames = late = 0
      if (slow >= 2 && quality > 368) {
        quality -= 88
        slow = 0
        resize()
      }
    }
  }
  function start() {
    alive = false
    try {
      if (!initGL()) return
    } catch (e) {
      console.error(e)
      return fail('The simulated camera could not start on this graphics driver.')
    }

    warm = 240
    alive = true
    requestAnimationFrame(prepare)
  }
  let rz
  new ResizeObserver(() => {
    if (!alive) return
    clearTimeout(rz)
    rz = setTimeout(() => {
      if (alive) {
        resize()
        if (warm <= 0 && G.bedRow >= BED_H) render()
      }
    }, 80)
  }).observe(canvas)
  document.addEventListener('visibilitychange', () => {
    last = undefined
    acc = 0
    frames = late = 0
  })
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    alive = false
    fail('Reconnecting to simulated feed…')
  })
  canvas.addEventListener('webglcontextrestored', () => location.reload())
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
    const k = e.key.toLowerCase(),
      p = { 0: 0, 1: 0.62, 2: 1, 3: 1.5, 4: 2.2 }
    if (k in p) river.preset = p[k]
    else if (k === 's') run.send(1)
    else if (k === 'g') run.send(2 + Math.floor(rnd() * 4))
  })
  start()
}
try {
  startCamera()
} catch (error) {
  console.error(error)
  fail('The simulated camera could not start on this graphics driver.')
}
