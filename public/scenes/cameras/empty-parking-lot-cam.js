import { cameraDisplay } from './display.js'
const { canvas, play, fail } = cameraDisplay('01')
function startCamera() {
  'use strict'
  /* =====================================================================================
   EMPTY PARKING LOT CAM: procedural, simulated CCTV feed. No external assets.

   1. BAKE      The camera never moves, so the static lot is path traced progressively in a
                fragment shader (soft shadows, one diffuse/glossy bounce, fog). Results are
                kept in three layers so two of the lamps can flicker independently.
                A second bake stores what a perfect mirror lying on the pavement would see.
   2. LIVE      Each video frame composites the bake with rippling puddles, ray-marched
                vehicles and their headlights, debris, and rain lit by the real lamps.
   3. CAMERA    Lens water, glare, exposure, sensor noise, temporal noise reduction, then a
                DCT codec with inter-frame prediction, which yields genuine block artefacts.

   ===================================================================================== */

  const QS = new URLSearchParams(location.search)
  const FEED_ASPECT = 848 / 480
  const D2R = Math.PI / 180

  /* ------------------------------------------------------------------ scene description */
  // left-handed: x right (away from our building), y up, z away. Metres.
  const CAMPOS = [0.55, 5.4, 0],
    YAW = 36 * D2R,
    PITCH = -12.4 * D2R,
    ROLL = 1.1 * D2R,
    VFOV = 50 * D2R,
    LENS_K = 1.5

  const M = {
    GROUND: 1,
    CONC: 2,
    WALL: 3,
    METALTRIM: 4,
    POLE: 5,
    HEAD: 6,
    FACADE: 7,
    CAR: 8,
    ISLAND: 9,
    BLACK: 10,
    LEAF: 11,
    BOLLARD: 12,
    TRUNK: 13,
    CABINET: 18,
    SIGN: 19,
  }

  const boxes = [] // [cx,cy,cz,mat, hx,hy,hz,yaw]
  const box = (cx, cy, cz, hx, hy, hz, mat, yaw = 0) =>
    boxes.push([cx, cy, cz, mat, hx, hy, hz, yaw])
  box(1, 0.075, 3, 1, 0.075, 23, M.CONC) // sidewalk along our building
  box(-15, 3.15, -2, 15, 3.15, 28, M.WALL) // our building
  box(0.12, 6.43, -1.7, 1.13, 0.17, 28.3, M.METALTRIM) // roof overhang
  box(1.31, 6.47, -1.7, 0.06, 0.27, 28.35, M.METALTRIM) // fascia / gutter
  box(20.3, 0.075, 25.65, 5.1, 0.075, 1.25, M.ISLAND)
  box(20.3, 0.075, 54.4, 5.3, 0.075, 1.2, M.ISLAND)
  box(38.6, 0.075, 54.4, 5.3, 0.075, 1.2, M.ISLAND)
  box(59.5, 0.075, 17, 2.4, 0.075, 47.4, M.ISLAND)
  box(13.9, 0.075, 66.9, 11.9, 0.075, 2.8, M.ISLAND)
  box(47.5, 0.075, 66.9, 14.4, 0.075, 2.8, M.ISLAND)
  const stopJit = [0.02, -0.015, 0.0, 0.05, -0.03, 0.11, 0.0, -0.02, 0.03, -0.06, 0.01]
  ;[0, 1, 2, 4, 5, 6, 7, 9, 10, 12, 13].forEach((k, i) =>
    box(
      3.05 + (i % 3) * 0.04,
      0.06,
      1.35 + 2.7 * (k + 1) + stopJit[i] * 2,
      0.075,
      0.06,
      0.88,
      M.CONC,
      stopJit[i],
    ),
  )
  box(58.7, 0.75, 25.2, 0.7, 0.7, 0.95, M.CABINET)
  box(52.8, 1.0, 61.8, 2.6, 1.0, 0.1, M.WALL) // dumpster enclosure
  box(50.2, 1.0, 60.4, 0.1, 1.0, 1.5, M.WALL)
  box(53.2, 0.75, 60.7, 1.1, 0.62, 0.75, M.CABINET)
  box(2.32, 1.75, 14.6, 0.015, 0.23, 0.16, M.SIGN, 0.08)
  // far buildings
  box(3, 3.6, 99, 25, 3.6, 14, M.FACADE)
  box(-4, 7.7, 95, 1.6, 0.6, 1.2, M.CABINET)
  box(56, 2.7, 97, 17, 2.7, 10, M.FACADE)
  box(61, 5.8, 92, 1.1, 0.45, 0.9, M.CABINET)
  box(88, 4.6, 20, 16, 4.6, 31, M.FACADE)
  box(114, 6, 99, 20, 6, 14, M.FACADE)
  box(21, 8, 152, 16, 8, 10, M.FACADE)

  const cyls = [] // [x,y0,z,r, h,mat]
  const cyl = (x, z, r, h, mat, y0 = 0) => cyls.push([x, y0, z, r, h, mat, 0, 0])
  const lampPost = (x, z, dirs) => {
    cyl(x, z, 0.29, 0.78, M.CONC)
    cyl(x, z, 0.075, 8.55, M.POLE)
    for (const [dx, dz] of dirs) {
      box(
        x + dx * 0.42,
        8.52,
        z + dz * 0.42,
        Math.abs(dx) * 0.4 + 0.035,
        0.035,
        Math.abs(dz) * 0.4 + 0.035,
        M.POLE,
      )
      box(
        x + dx * 1.05,
        8.5,
        z + dz * 1.05,
        Math.abs(dx) * 0.2 + 0.19,
        0.075,
        Math.abs(dz) * 0.2 + 0.19,
        M.HEAD,
      )
    }
  }
  lampPost(20.3, 13.5, [[-1, 0]])
  lampPost(20.3, 40.5, [[-1, 0]])
  lampPost(38.6, 32.4, [
    [-1, 0],
    [1, 0],
  ])
  lampPost(38.6, 54.4, [[0, -1]])
  lampPost(57.9, 30, [[-1, 0]])
  lampPost(57.9, 56, [[-1, 0]]) // dead lamp
  cyl(24, 79.2, 0.1, 8.8, M.POLE)
  box(24, 8.8, 78.3, 0.05, 0.05, 0.95, M.POLE)
  box(24, 8.78, 77.3, 0.16, 0.07, 0.34, M.HEAD)
  cyl(67, 79.2, 0.1, 8.8, M.POLE)
  box(67, 8.8, 78.3, 0.05, 0.05, 0.95, M.POLE)
  box(67, 8.78, 77.3, 0.16, 0.07, 0.34, M.HEAD)
  box(0.2, 3.35, 10.9, 0.17, 0.14, 0.2, M.HEAD) // wall pack on our building
  cyl(2.45, 9.0, 0.085, 1.02, M.BOLLARD)
  cyl(2.43, 10.75, 0.085, 1.0, M.BOLLARD)
  cyl(2.47, 12.5, 0.085, 1.03, M.BOLLARD)
  cyl(57.6, 23.8, 0.085, 1.0, M.BOLLARD)
  cyl(57.6, 26.6, 0.085, 1.0, M.BOLLARD)
  cyl(0.11, 14.9, 0.055, 6.2, M.METALTRIM) // downspout
  cyl(2.35, 14.6, 0.025, 1.98, M.POLE)
  cyl(12, 79.8, 0.14, 10.5, M.TRUNK)
  cyl(48, 79.8, 0.14, 10.5, M.TRUNK)
  cyl(84, 79.8, 0.14, 10.5, M.TRUNK)
  cyl(18, 54.4, 0.09, 3, M.TRUNK)
  cyl(8, 67.4, 0.11, 3, M.TRUNK)
  cyl(41, 67.2, 0.11, 3.2, M.TRUNK)
  cyl(53.5, 67.5, 0.1, 3, M.TRUNK)
  cyl(60.2, 8, 0.1, 3, M.TRUNK)
  cyl(60.1, 38, 0.11, 3, M.TRUNK)
  cyl(60.3, 47.5, 0.1, 3, M.TRUNK)

  const leaf = [] // [x,y,z,density, rx,ry,rz,type(0 ellipsoid,1 hedge)]
  const crown = (x, y, z, rx, ry, rz, d = 1, t = 0) => leaf.push([x, y, z, d, rx, ry, rz, t])
  crown(20.6, 0.7, 25.7, 1.7, 0.95, 1.1)
  crown(17.6, 0.45, 25.5, 1.1, 0.65, 0.9)
  crown(23.7, 0.42, 25.8, 1.2, 0.6, 0.8)
  crown(18, 4.1, 54.4, 2.6, 2.7, 2.5)
  crown(35.6, 0.5, 54.4, 1.3, 0.8, 0.9)
  crown(42.2, 0.45, 54.3, 1.2, 0.7, 0.9)
  const tree = (x, z, h, r, k) => {
    crown(x - 0.35 * r, h * 0.6, z, r * 0.95, h * 0.3, r * 0.9)
    crown(x + 0.55 * r, h * 0.74, z + 0.2 * r, r * 0.8, h * 0.27, r * 0.8)
    if (k) crown(x + k * r, h * 0.45, z - 0.2 * r, r * 0.62, h * 0.2, r * 0.7)
  }
  const fir = (x, z, h, r) => crown(x, h * 0.52, z, r, h * 0.5, r, 1, 2)
  tree(8, 67.4, 7.6, 3.3, -0.9)
  tree(41, 67.2, 8.4, 3.5, 0.95)
  fir(47, 68.2, 8.8, 2.2)
  tree(54, 67.5, 6.4, 2.8, 0)
  fir(2.5, 68, 7.4, 1.9)
  fir(14.5, 68.4, 6.1, 1.7)
  tree(60.2, 8, 7, 2.9, 0)
  tree(60.3, 38, 7.9, 3.2, -0.8)
  fir(60.6, 45.5, 8.2, 2.0)
  fir(61.2, 50, 6.6, 1.8)
  crown(12.8, 0.62, 66.4, 10.6, 0.58, 0.65, 1, 1)
  crown(46.5, 0.62, 66.4, 12.6, 0.58, 0.65, 1, 1)
  crown(60.4, 0.55, 12, 0.65, 0.5, 17, 1, 1)
  tree(-9, 86, 10.5, 7, 0.9)
  tree(33, 87, 8.6, 4.8, -0.9)
  tree(80, 60.5, 10, 6, 0.8)
  fir(73, 58, 10.5, 2.8)
  fir(37.5, 88, 9.5, 2.6)

  // lights: pos, peak intensity | rgb, type(0 shoebox,1 wall pack,2 far wall light). Last two are the flicker layers.
  const lights = [
    [19.25, 8.4, 13.5, 112, 0.86, 1.0, 0.88, 0],
    [38.6, 8.4, 53.35, 55, 1.0, 0.6, 0.27, 0],
    [56.85, 8.4, 30, 95, 0.86, 1.0, 0.92, 0],
    [24, 8.68, 77.3, 70, 1.0, 0.56, 0.22, 0],
    [67, 8.68, 77.3, 75, 1.0, 0.56, 0.22, 0],
    [0.42, 3.3, 10.9, 7, 1.0, 0.8, 0.55, 1],
    [71.7, 4.6, 27, 9, 1.0, 0.7, 0.42, 2],
    [37.55, 8.4, 32.4, 100, 0.98, 0.98, 0.84, 0],
    [19.25, 8.4, 40.5, 104, 1.0, 0.84, 0.58, 0],
  ]
  const NL = lights.length
  // order primitives [near solid | near lamp parts | far solid | far lamp parts] so rays that stay on the lot skip the rest
  const isFar = (x, z) => x > 56.95 || z > 64.0
  const bKey = (b) =>
    (isFar(b[0] + b[4], b[2] + b[6]) ? 2 : 0) + (b[3] === M.HEAD || b[3] === M.POLE ? 1 : 0)
  boxes
    .map((b, i) => [bKey(b), i, b])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .forEach((e, i) => (boxes[i] = e[2]))
  const cKey = (c) => (isFar(c[0] + c[3], c[2] + c[3]) ? 1 : 0)
  cyls
    .map((c, i) => [cKey(c), i, c])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .forEach((e, i) => (cyls[i] = e[2]))
  const lKey = (l) => (isFar(l[0] + l[4], l[2] + l[6]) ? 1 : 0)
  leaf
    .map((c, i) => [lKey(c), i, c])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .forEach((e, i) => (leaf[i] = e[2]))
  const cnt = (a, k, n) => a.filter((e) => k(e) < n).length

  const cars = [
    // x,z,fx,fz | paint, type(0 sedan,1 suv,2 pickup,3 van)
    [23.15, 39.15, -1, 0, 0.1, 0.1, 0.11, 0],
    [41.2, 22.9, 1, 0.02, 0.035, 0.045, 0.06, 1],
    [54.0, 36.5, 1, -0.015, 0.34, 0.34, 0.33, 3],
    [35.75, 46.9, 1, 0.01, 0.09, 0.02, 0.02, 2],
    [54.2, 19.0, -1, 0.02, 0.05, 0.05, 0.052, 0],
  ]

  /* ------------------------------------------------------------------ shader source */
  const sceneFloats = []
  const pad4 = (a) => {
    for (const r of a)
      for (let i = 0; i < r.length; i += 4) sceneFloats.push(r[i], r[i + 1], r[i + 2], r[i + 3])
  }

  const SCENE = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
#define NB ${boxes.length}
#define NB1 ${cnt(boxes, bKey, 1)}
#define NB2 ${cnt(boxes, bKey, 2)}
#define NB3 ${cnt(boxes, bKey, 3)}
#define NC1 ${cnt(cyls, cKey, 1)}
#define NF1 ${cnt(leaf, lKey, 1)}
#define NC ${cyls.length}
#define NF ${leaf.length}
#define NL ${NL}
#define NS ${cars.length}
#define PI 3.14159265
#define SIGT .0062
#define SIGS .0015
layout(std140) uniform Scene{
  vec4 BX[NB*2]; vec4 CY[NC*2]; vec4 LF[NF*2]; vec4 LT[NL*2]; vec4 SC[NS*2];
};
uniform sampler2D uNoise; uniform sampler3D uCar;
uniform vec3 uF,uR,uU; uniform vec2 uRes; uniform vec2 uLens; // aspect, tan(vfov/2/K)
const vec3 CAM=vec3(${CAMPOS.map((v) => v.toFixed(3)).join(',')});
const float LK=${LENS_K.toFixed(3)};
const mat2 R2=mat2(.8,-.6,.6,.8);
float lum(vec3 c){return dot(c,vec3(.25,.65,.10));}
float sq(float x){return x*x;}
float rng(float x,float a,float b){return step(a,x)*step(x,b);}

// mild barrel lens with a closed-form inverse
vec3 camDir(vec2 px){vec2 q=(px/uRes*2.-1.)*vec2(uLens.x,1.);float r=length(q);float th=LK*atan(r*uLens.y);
  vec2 u=r>1e-5?q/r:vec2(0);return normalize(cos(th)*uF+sin(th)*(u.x*uR+u.y*uU));}
vec2 camProj(vec3 d){float c=dot(d,uF),x=dot(d,uR),y=dot(d,uU),s=length(vec2(x,y));float th=atan(s,c);
  float r=tan(min(th,2.)/LK)/uLens.y;vec2 q=s>1e-6?vec2(x,y)/s*r:vec2(0);return (q/vec2(uLens.x,1.)*.5+.5)*uRes;}

vec4 nz(ivec2 i){return texelFetch(uNoise,i&255,0);}
float vn(vec2 p){vec2 f=fract(p);ivec2 i=ivec2(floor(p));f=f*f*(3.-2.*f);
  return mix(mix(nz(i).x,nz(i+ivec2(1,0)).x,f.x),mix(nz(i+ivec2(0,1)).x,nz(i+ivec2(1,1)).x,f.x),f.y);}
vec2 vn2(vec2 p){vec2 f=fract(p);ivec2 i=ivec2(floor(p));f=f*f*(3.-2.*f);
  return mix(mix(nz(i).zw,nz(i+ivec2(1,0)).zw,f.x),mix(nz(i+ivec2(0,1)).zw,nz(i+ivec2(1,1)).zw,f.x),f.y);}
float vn3(vec3 p){vec3 f=fract(p);ivec3 i=ivec3(floor(p));f=f*f*(3.-2.*f);ivec2 b=i.xy+ivec2(37,17)*i.z;
  vec2 a=mix(mix(nz(b).xy,nz(b+ivec2(1,0)).xy,f.x),mix(nz(b+ivec2(0,1)).xy,nz(b+ivec2(1,1)).xy,f.x),f.y);return mix(a.x,a.y,f.z);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=R2*p*2.03+17.3;a*=.5;}return s/.9375;}
float fbm3(vec2 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*vn(p);p=R2*p*2.03+11.7;a*=.5;}return s/.875;}

struct Hit{float t;vec3 n;int m;vec3 q;vec3 nl;float id;vec3 pc;};
struct Mat{vec3 alb;vec3 n;float f0,a1,c1,a2,c2,pud;vec3 em;};

/* ---- vehicles: signed distance volume built from side, plan and section silhouettes ---- */
float carMap(vec3 q,float ty){float w=clamp(abs(q.z)/1.2*32.,.5,31.5);
  vec3 u=vec3((q.x+3.)/6.,(q.y+.05)/2.3,(ty*32.+w)/128.);return textureLod(uCar,u,0.).r;}
bool carHit(vec3 ro,vec3 rd,vec4 pose,float ty,float tmax,out float tt,out vec3 q,out vec3 nl){
  vec2 f=pose.zw,r=vec2(f.y,-f.x);vec2 o=ro.xz-pose.xy;
  vec3 lo=vec3(dot(o,f),ro.y,dot(o,r)),ld=vec3(dot(rd.xz,f),rd.y,dot(rd.xz,r));
  vec3 h=vec3(ty>1.5&&ty<2.5?2.9:2.62,1.06,1.17),c=vec3(0,1.06,0);
  vec3 m=1./ld,n=m*(lo-c),k=abs(m)*h,a=-n-k,b=-n+k;float tn=max(max(a.x,a.y),a.z),tf=min(min(b.x,b.y),b.z);
  if(tn>tf||tf<0.||tn>tmax)return false;
  float t=max(tn,0.)+.002;tf=min(tf,tmax);
  for(int i=0;i<52;i++){q=lo+ld*t;float d=carMap(q,ty);
    if(d<.006){tt=t;vec2 e=vec2(.05,0);
      nl=normalize(vec3(carMap(q+e.xyy,ty)-carMap(q-e.xyy,ty),carMap(q+e.yxy,ty)-carMap(q-e.yxy,ty),carMap(q+e.yyx,ty)-carMap(q-e.yyx,ty))+1e-6);
      return true;}
    t+=max(d*.92,.012);if(t>tf)return false;}
  return false;}
vec3 carN(vec3 nl,vec4 pose){vec2 f=pose.zw,r=vec2(f.y,-f.x);vec2 h=f*nl.x+r*nl.z;return normalize(vec3(h.x,nl.y,h.y));}
Mat carMat(vec3 q,vec3 nl,vec3 n,vec3 paint,float ty){
  Mat m;m.n=n;m.em=vec3(0);m.pud=0.;m.alb=paint*.85;m.f0=.045;m.a1=.07;m.c1=.8;m.a2=.35;m.c2=.2;
  float belt=ty<.5?.95:ty<1.5?1.08:ty<2.5?1.15:1.18,roof=ty<.5?1.46:ty<1.5?1.74:ty<2.5?1.84:2.03;
  float fr=ty<1.5?2.36:ty<2.5?2.84:2.55,w=abs(q.z);
  bool g=q.y>belt+.03&&q.y<roof-.07&&nl.y<.965;if(ty<.5&&(q.x>1.14||q.x<-1.64))g=false;
  if(g&&abs(nl.z)>.34&&abs(nl.z)<.62)g=false;
  if(g&&abs(nl.z)>.6){if(ty>2.5&&q.x<.62)g=false;if(abs(q.x+.12)<.05||abs(q.x+1.12)<.06)g=false;}
  if(g&&ty>2.5&&q.x<-1.)g=false;
  if(g){m.alb=vec3(.006,.007,.008);m.a1=.035;m.c1=1.;m.c2=0.;}
  if(q.y<.36){m.alb=vec3(.018);m.c1=.1;m.a1=.3;m.c2=.3;}
  if(w>.5&&q.y<.72&&nl.y<.3&&abs(nl.z)>.4){float ax=ty<.5?1.38:ty<1.5?1.36:ty<2.5?1.75:1.57;float d=length(vec2(abs(q.x)-ax,q.y-.34));
    if(d<.37){m.alb=vec3(.016);m.c1=.05;m.c2=.3;}if(d<.21){m.alb=vec3(.16);m.a2=.3;m.c2=1.;}}
  if(q.x>fr-.34&&q.y>.56&&q.y<.80&&w>.42){m.alb=vec3(.22);m.f0=.12;m.a1=.12;}
  if(q.x<-fr+.16&&q.y>.68&&q.y<.96&&w>.5){m.alb=vec3(.20,.008,.006);m.f0=.07;m.a1=.12;}
  if(q.x<-fr+.10&&w<.25&&q.y>.52&&q.y<.65)m.alb=vec3(.34);
  return m;}

/* ---- ray / scene ---- */
bool bx(vec3 ro,vec3 rd,int i,float tmax,out float t,out vec3 n){
  vec4 A=BX[i*2],B=BX[i*2+1];vec3 o=ro-A.xyz,d=rd;float cs=1.,sn=0.;
  if(B.w!=0.){cs=cos(B.w);sn=sin(B.w);o.xz=vec2(cs*o.x+sn*o.z,-sn*o.x+cs*o.z);d.xz=vec2(cs*d.x+sn*d.z,-sn*d.x+cs*d.z);}
  vec3 m=1./d,k=abs(m)*B.xyz,a=-m*o-k,b=-m*o+k;t=max(max(a.x,a.y),a.z);float tf=min(min(b.x,b.y),b.z);
  if(t>tf||t<1e-4||t>tmax)return false;
  n=-sign(d)*step(a.yzx,a.xyz)*step(a.zxy,a.xyz);
  if(B.w!=0.)n.xz=vec2(cs*n.x-sn*n.z,sn*n.x+cs*n.z);return true;}
bool cy(vec3 ro,vec3 rd,int i,float tmax,out float t,out vec3 n){
  vec4 A=CY[i*2],B=CY[i*2+1];vec2 o=ro.xz-A.xz;float a=dot(rd.xz,rd.xz),tc=-dot(o,rd.xz)/a;vec2 oc=o+rd.xz*tc;float h=A.w*A.w-dot(oc,oc);
  if(h<0.)return false;h=sqrt(h/a);t=tc-h;float y=ro.y+rd.y*t;
  if(t>1e-4&&t<tmax&&y>A.y&&y<A.y+B.x){n=vec3((oc-rd.xz*h)/A.w,0).xzy;return true;}
  if(rd.y<0.){t=(A.y+B.x-ro.y)/rd.y;vec2 p=o+rd.xz*t;if(t>1e-4&&t<tmax&&dot(p,p)<A.w*A.w){n=vec3(0,1,0);return true;}}
  return false;}
bool lfSeg(vec3 ro,vec3 rd,int i,out float a,out float b,out vec3 o,out vec3 d){
  vec4 A=LF[i*2],B=LF[i*2+1];o=(ro-A.xyz)/B.xyz;d=rd/B.xyz;
  if(B.w<.5){float aa=dot(d,d),bb=dot(o,d),c=dot(o,o)-1.,h=bb*bb-aa*c;if(h<0.)return false;h=sqrt(h);a=(-bb-h)/aa;b=(-bb+h)/aa;}
  else{vec3 m=1./d,k=abs(m),p=-m*o-k,q=-m*o+k;a=max(max(p.x,p.y),p.z);b=min(min(q.x,q.y),q.z);if(a>b)return false;}
  return b>0.;}
float lfD(vec3 q,vec3 p,float ty){float big=vn3(p*.85+3.)-.5,md=vn3(p*2.3)-.5;float s=ty<.5?.62-dot(q,q)+big*1.15+md*.55:min(1.,(1.-max(max(abs(q.x)*1.02,abs(q.y)+.22+md*.5+big*.3),abs(q.z)+.1+big*.4))*2.2);
  if(ty>1.5){float k=.5-.5*q.y;s=k*.92-.04-length(q.xz)+(md*.55+big*.25)*(.35+k)+.10*sin(p.y*5.5+big*9.)*k;s*=.9;}
  return vn3(p*6.3+9.)*.75+md*.25+.12-mix(.86,.22,clamp(s*1.7,0.,1.));}

bool isFar(vec3 p){return p.x>56.95||p.z>64.;}
Hit trace(vec3 ro,vec3 rd,float tmax,float jit){
  Hit h;h.t=tmax;h.m=0;h.n=vec3(0,1,0);h.q=vec3(0);h.nl=vec3(0);h.id=0.;h.pc=vec3(0);float t;vec3 n;
  if(rd.y<0.){t=-ro.y/rd.y;if(t>1e-4&&t<h.t){h.t=t;h.m=1;}}
  for(int i=0;i<NB2;i++)if(bx(ro,rd,i,h.t,t,n)){h.t=t;h.n=n;h.m=int(BX[i*2].w);h.id=float(i);}
  for(int i=0;i<NC1;i++)if(cy(ro,rd,i,h.t,t,n)){h.t=t;h.n=n;h.m=int(CY[i*2+1].y);h.id=float(i);}
  for(int i=0;i<NS;i++){vec3 q,nl;if(carHit(ro,rd,SC[i*2],SC[i*2+1].w,h.t,t,q,nl)){h.t=t;h.q=q;h.nl=nl;h.n=carN(nl,SC[i*2]);h.m=${M.CAR};h.pc=SC[i*2+1].xyz;h.id=SC[i*2+1].w;}}
  bool far=isFar(ro)||isFar(ro+rd*h.t);
  if(far){for(int i=NB2;i<NB;i++)if(bx(ro,rd,i,h.t,t,n)){h.t=t;h.n=n;h.m=int(BX[i*2].w);h.id=float(i);}
    for(int i=NC1;i<NC;i++)if(cy(ro,rd,i,h.t,t,n)){h.t=t;h.n=n;h.m=int(CY[i*2+1].y);h.id=float(i);}}
  int nf=far?NF:NF1;
  if(jit<-1.5){for(int i=0;i<nf;i++){float a,b;vec3 o,d;if(lfSeg(ro,rd,i,a,b,o,d)&&a>0.&&a<h.t){vec3 q=o+d*(a+b)*.5;if(dot(q,q)<.42){h.t=mix(a,b,.25);h.m=11;h.n=normalize(o+d*h.t+vec3(0,.3,0));}}}}
  else if(jit>=0.)for(int i=0;i<nf;i++){float a,b;vec3 o,d;if(lfSeg(ro,rd,i,a,b,o,d)){a=max(a,0.);if(a<h.t){b=min(b,h.t);float s=(b-a)/8.;
    for(int k=0;k<8;k++){float tk=a+(float(k)+jit)*s;vec3 q=o+d*tk;if(lfD(q,ro+rd*tk,LF[i*2+1].w)>0.){h.t=tk;h.m=${M.LEAF};h.n=normalize(q/LF[i*2+1].xyz*.8+vec3(0,.4,0)+(vec3(vn3((ro+rd*tk)*7.),vn3((ro+rd*tk)*7.+40.),vn3((ro+rd*tk)*7.+80.))-.5)*2.);break;}}}}}
  return h;}
float shadow(vec3 ro,vec3 rd,float tmax){float t;vec3 n;
  bool far=isFar(ro)||isFar(ro+rd*tmax);int nf=far?NF:NF1;
  for(int i=0;i<NB1;i++)if(bx(ro,rd,i,tmax,t,n))return 0.;
  for(int i=0;i<NC1;i++)if(cy(ro,rd,i,tmax,t,n))return 0.;
  if(far){for(int i=NB2;i<NB3;i++)if(bx(ro,rd,i,tmax,t,n))return 0.;
    for(int i=NC1;i<NC;i++)if(cy(ro,rd,i,tmax,t,n))return 0.;}
  for(int i=0;i<NS;i++){vec3 q,nl;if(carHit(ro,rd,SC[i*2],SC[i*2+1].w,tmax,t,q,nl))return 0.;}
  float T=1.;for(int i=0;i<nf;i++){float a,b;vec3 o,d;if(lfSeg(ro,rd,i,a,b,o,d)){a=max(a,0.);b=min(b,tmax);if(b>a)T*=exp(-(b-a)*1.1);}}
  return T;}

/* ---- lights ---- */
float lampI(int i,vec3 d){float ty=LT[i*2+1].w;
  if(ty<.5){float c=-d.y;return smoothstep(.14,.62,c)*(.62+.38*smoothstep(1.,.5,c))+.03*smoothstep(-.12,.05,c);}
  if(ty<1.5)return pow(max(dot(d,normalize(vec3(.75,-1.,0.))),0.),1.6)+.02*step(0.,d.x);
  return pow(max(dot(d,normalize(vec3(-.8,-1.,0.))),0.),1.5)+.05*step(d.x,0.);}
float ggx(float nh,float nl,float nv,float a){float a2=a*a,d=nh*nh*(a2-1.)+1.;
  return a2/(PI*d*d)*.5/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2)+1e-5);}
vec3 brdf(Mat m,vec3 V,vec3 L){float nl=dot(m.n,L);if(nl<=0.)return vec3(0);float nv=max(dot(m.n,V),.03);vec3 H=normalize(V+L);
  float nh=max(dot(m.n,H),0.),F=m.f0+(1.-m.f0)*pow(1.-max(dot(V,H),0.),5.);
  float s=0.;if(m.c1>0.)s+=m.c1*ggx(nh,nl,nv,m.a1);if(m.c2>0.)s+=m.c2*ggx(nh,nl,nv,m.a2);
  return (m.alb/PI*(1.-F)+F*s)*nl;}

/* ---- sky glow and far city points ---- */
vec3 env(vec3 d,bool pts){float e=max(d.y,0.),az=atan(d.x,d.z);
  float g=exp(-e*6.5)*(.62+.38*cos((az-.30)*1.3));
  vec3 c=vec3(.00034,.00034,.00038)+vec3(.0021,.00150,.00102)*g;
  c*=.72+.56*fbm(d.xz/(e+.22)*1.15+4.);
  if(pts){const vec4 P[9]=vec4[9](vec4(-.03,.021,.9,0),vec4(.115,.030,.7,1),vec4(.17,.024,1.6,0),vec4(.335,.034,.5,1),vec4(.49,.027,1.2,0),vec4(.62,.022,.6,2),vec4(.93,.040,.9,0),vec4(1.02,.031,.5,1),vec4(1.22,.036,1.1,0));
    for(int i=0;i<9;i++){vec3 p=vec3(sin(P[i].x)*cos(P[i].y),sin(P[i].y),cos(P[i].x)*cos(P[i].y));vec3 q=d-p;
      c+=P[i].z*1.4*exp(-dot(q,q)/(2.*sq(.0009)))*(P[i].w<.5?vec3(1,.6,.28):P[i].w<1.5?vec3(.8,.95,1.):vec3(1.,.12,.08));}}
  return c;}

/* ---- pavement ---- */
const vec2 GR[4]=vec2[4](vec2(11.3,11.2),vec2(29.6,24.5),vec2(12.0,36.),vec2(47.6,40.));
float gHeight(vec2 p){
  vec2 w=p+(vec2(fbm3(p*.19),fbm3(p*.19+31.))-.5)*4.2;
  float h=(fbm(w*vec2(.21,.125)+3.1)-.5)*1.05;
  h+=(vn(p*.93+7.)-.5)*.13+(vn(R2*p*2.7)-.5)*.065+(vn(p*7.7)-.5)*.034+(vn(R2*p*19.)-.5)*.018;
  for(int i=0;i<3;i++){float c=11.15+18.3*float(i),d=abs(abs(p.x-c+.25*sin(p.y*.11+float(i)))-.86);
    h-=.17*exp(-d*d/.10)*smoothstep(.38,.72,vn(vec2(c+.5,p.y*.17)));}
  for(int i=0;i<4;i++){vec2 d=p-GR[i];h-=.17*exp(-dot(d,d*vec2(1.,.5))/3.6);}
  h-=.20*exp(-sq((p.x-2.28)/.34))*smoothstep(.3,.6,vn(vec2(3.,p.y*.21)));
  h-=.20*exp(-sq((p.x-56.6)/.5))+.16*exp(-sq((p.y-63.6)/.5));
  h-=.10*exp(-sq((p.y-27.4)/.3))*rng(p.x,15.,25.5);
  return h;}
vec2 voro(vec2 p){ivec2 b=ivec2(floor(p));vec2 f=fract(p);float a=9.,c=9.;float id=0.;
  for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ivec2 g=ivec2(x,y);vec4 r=nz(b+g+91);vec2 o=vec2(g)+r.xz-f;float d=dot(o,o);if(d<a){c=a;a=d;id=r.w;}else if(d<c)c=d;}
  return vec2((sqrt(c)-sqrt(a))*.5,id);}
float seg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,r=b-a;return length(q-r*clamp(dot(q,r)/dot(r,r),0.,1.));}
float ln(float d,float w){return 1.-smoothstep(w-.012,w+.012,abs(d));}
float paint(vec2 p,out float fade){
  float wob=(vn(p*1.3)-.5)*.035,k=floor(p.y/2.7+.5),dz=p.y-k*2.7+wob;
  float row=p.x<10.?0.:p.x<27.?1.:p.x<46.?2.:3.;
  float inx=rng(p.x,2.75,7.45)+rng(p.x,14.85,25.75)+rng(p.x,33.15,44.05)+rng(p.x,51.45,56.7);
  float inz=row<.5?rng(p.y,-12.,57.):row<2.5?rng(p.y,-12.,53.2):rng(p.y,-12.,59.6);
  float m=inx*inz*ln(dz,.052);fade=nz(ivec2(int(k)+40,int(row)*2+(p.x>20.3&&row<1.5||p.x>38.6?1:0))).w;
  float sp=max(ln(p.x-20.3+wob,.052)*rng(p.y,-12.,53.2),ln(p.x-38.6+wob,.052)*rng(p.y,-12.,53.2));if(sp>m){m=sp;fade=.45;}
  if(row<.5&&p.y>8.1&&p.y<10.8&&p.x>2.75&&p.x<7.45){float h=(p.x+p.y)*.7071;h=(fract(h/.92)-.5)*.92;float a=ln(h,.05);if(a>m){m=a;fade=.5;}}
  for(int i=0;i<4;i++){vec2 c=i==0?vec2(11.2,20.5):i==1?vec2(29.4,45.):i==2?vec2(29.5,14.):vec2(47.8,28.);float s=i==2?1.:-1.;vec2 q=(p-c)*vec2(1,s);
    float a=max(ln(q.x,.075)*rng(q.y,-1.1,.55),rng(q.y,.45,1.25)*step(abs(q.x),(1.25-q.y)*.42));if(a>m){m=a;fade=.35;}}
  return clamp(m,0.,1.);}
Mat ground(vec2 p){
  Mat m;m.em=vec3(0);m.f0=.022;m.pud=0.;m.n=vec3(0,1,0);
  bool lot=p.x<57.&&p.y<64.1||p.x>25.8&&p.x<33.1&&p.y>63.&&p.y<70.5;bool road=p.y>70.&&p.y<78.;
  float big=fbm(p*.16+12.),med=fbm(p*.9),fin=vn(p*13.)*.5+vn(R2*p*37.)*.5;
  if(!lot&&!road){m.alb=mix(vec3(.030,.036,.016),vec3(.052,.042,.028),smoothstep(.4,.7,med))*(.55+.9*fin);m.a1=.5;m.c1=0.;m.a2=.55;m.c2=.35;
    if(p.x<2.)m.alb=vec3(.12);m.n=normalize(vec3((vn2(p*9.)-.5)*.7,1).xzy);return m;}
  float h=gHeight(p),lev=road?-.33:-.172,d=lev-h;
  float pud=smoothstep(-.004,.030,d),film=smoothstep(-.24,.0,d);
  // aged asphalt: oxidation, traffic polish, aggregate
  vec3 a=vec3(.088,.087,.084)*(.42+1.10*big)*(.62+.76*med);
  a*=mix(vec3(1.03,1.,.95),vec3(.95,1.,1.05),vn(p*.31+50.));
  a*=.40+1.20*fin;float grit=vn(R2*p*61.);a*=.62+.76*grit;a+=.07*smoothstep(.84,.97,vn(p*41.+9.));
  float rut=0.;for(int i=0;i<3;i++){float c=11.15+18.3*float(i);rut+=exp(-sq((abs(p.x-c+.25*sin(p.y*.11+float(i)))-.86)/.34));}
  a*=1.-.42*rut*(.35+.65*vn(vec2(p.x*.6,p.y*.1)));film=max(film,.55*rut*smoothstep(.25,.6,vn(vec2(p.x*1.1,p.y*.22)+40.)));
  float rough=0.,tar=0.;
  // repairs
  for(int i=0;i<11;i++){vec4 b=i==0?vec4(9.4,16.8,1.5,2.3):i==1?vec4(13.2,7.6,1.15,.85):i==2?vec4(26.6,33.,1.7,3.1):i==3?vec4(17.2,21.4,2.1,1.1):i==4?vec4(30.8,17.2,1.2,1.9):i==5?vec4(8.2,31.,1.2,3.6):i==6?vec4(46.,30.,1.6,2.4):i==7?vec4(10.6,24.9,9.6,.33):i==8?vec4(17.1,8.9,1.5,2.6):i==9?vec4(28.4,9.2,2.2,1.3):vec4(13.3,14.6,.36,9.);
    float an=(nz(ivec2(i*7+3,11)).x-.5)*.09;vec2 q=p-b.xy;q=vec2(q.x+an*q.y,q.y-an*q.x);vec2 e=abs(q)-b.zw;if(max(e.x,e.y)>.16)continue;q+=(vn2(p*1.9)-.5)*.10;e=abs(q)-b.zw;float s=max(e.x,e.y);
    if(s<0.){float k=nz(ivec2(i*5+2,29)).x;a=mix(a,vec3(.034,.035,.038)*(.7+.6*fin)*(.8+.4*med)*(k>.62?2.9:1.),.90);rough=.5;}
    tar=max(tar,(1.-smoothstep(.03,.07,abs(s+.02)))*smoothstep(.25,.5,vn(p*1.1+float(i)*9.)));}
  // cracks: thermal, paving joints, alligator, and sealed ones
  vec2 wq=p+(vec2(fbm3(p*.55),fbm3(p*.55+60.))-.5)*2.6;vec2 v=voro(wq*.145+2.);float e=v.x/.145;
  float cm=smoothstep(.30,.46,vn(p*.22+80.));float crack=(1.-smoothstep(.008,.034,e))*cm;
  float seal=(1.-smoothstep(.040,.072,abs(e+(vn(p*3.)-.5)*.04)))*step(.50,vn(p*.10+33.));tar=max(tar,seal);
  for(int i=0;i<4;i++){float jx=i==0?9.25:i==1?13.1:i==2?27.6:31.3;float dj=abs(p.x-jx+(fbm3(vec2(p.y*.6,float(i)*7.))-.5)*.34);
    crack=max(crack,(1.-smoothstep(.006,.030,dj))*smoothstep(.30,.46,vn(vec2(p.y*.31,float(i)*5.))));}
  float tz=abs(p.y-19.2+(fbm3(vec2(p.x*.5,3.))-.5)*1.3+.05*p.x);crack=max(crack,(1.-smoothstep(.008,.034,tz))*rng(p.x,2.,26.));
  float ag=smoothstep(.60,.68,fbm3(p*.17+70.));if(ag>0.){vec2 g=voro(p*4.1+(vn2(p*3.)-.5)*.8);crack=max(crack,ag*(1.-smoothstep(.02,.07,g.x)));a*=1.-.30*ag;}
  a*=1.-.80*crack;film=max(film,crack*.7);
  // oil in the stalls and random staining
  float sk=floor(p.y/2.7),rowc=p.x<10.?4.9:p.x<20.3?17.3:p.x<27.?23.3:p.x<38.6?35.6:p.x<46.?41.6:54.;
  vec4 os=nz(ivec2(int(sk)+7,int(rowc)+100));vec2 od=p-vec2(rowc+(os.x-.5)*1.6,(sk+.5)*2.7+(os.z-.5)*.5);
  float oil=step(.36,os.w)*smoothstep(.95,.1,length(od*vec2(.75,1.25))+(vn(p*3.3)-.5)*.75);a*=1.-.45*oil;film=max(film,oil*.45);
  a*=1.-.28*smoothstep(.55,.78,fbm3(p*.47+21.));
  a=mix(a,vec3(.018,.018,.020),tar*.88);
  // markings
  if(lot){float fd;float pt=paint(p,fd);
    if(pt>0.){float wear=smoothstep(.30,.66,fbm(p*2.3+5.)*.62+vn(p*15.)*.38+fd*.26-.10)*(1.-.75*crack)*(1.-.5*tar);
      wear*=.45+.55*smoothstep(0.,1.6,min(abs(p.x-14.85),abs(p.x-25.75)));a=mix(a,vec3(.52,.51,.47)*(.75+.35*fin),pt*wear*(.48+.50*fd));}
    float gz=p.y+.42+.02*p.x,gd=gz-floor(gz/2.7+.5)*2.7;a=mix(a,vec3(.024),ln(gd,.055)*rng(p.x,3.,7.2)*.5*smoothstep(.4,.6,vn(p*.8)));}
  else if(road){float y=max(ln(p.y-73.9,.06),ln(p.y-74.15,.06));a=mix(a,vec3(.40,.28,.06),y*.7*smoothstep(.3,.6,fbm3(p*1.1)));a=mix(a,vec3(.42),max(ln(p.y-70.7,.06),ln(p.y-77.4,.06))*.55);}
  // drains with concrete collars
  for(int i=0;i<4;i++){vec2 q=p-GR[i];q=vec2(q.x+.05*q.y,q.y-.05*q.x);vec2 ab=abs(q);float s=max(ab.x,ab.y);
    if(s<.78){a=mix(a,vec3(.17,.165,.15)*(.6+.8*med)*(.8+.4*fin),.9*step(s,.74));rough=.3;}
    if(s<.40){a=vec3(.045,.043,.040);pud=0.;film=.3;if(s<.35&&fract(q.x/.075)<.56){a=vec3(.001);film=0.;}}}
  // litter: leaves and grit collected along edges
  float edge=exp(-abs(p.x-2.3)*.9)+exp(-abs(p.y-24.1)*1.2)*rng(p.x,14.,26.);
  float lit=step(.965-.05*edge,vn(p*8.7+3.))*step(.45,vn(p*.7));a=mix(a,vec3(.075,.052,.026),lit*.8);
  // water
  a*=mix(.72,.46,film);a=mix(a,a*.55+.0015,pud);
  float r=(1.-film)*(1.+rough);
  vec2 s1=(vn2(p*2.3)-.5)*.030+(vn2(p*7.1+5.)-.5)*.055+(vn2(p*23.)-.5)*.11+(vn2(p*67.)-.5)*.20;
  m.n=normalize(vec3(s1*(1.-.72*film)*(1.-pud),1.).xzy);
  float gr=vn(p*11.+3.)*.45+vn(R2*p*29.)*.55;float dry=smoothstep(.36,.70,fbm3(p*vec2(.85,.24)+90.)*.46+vn(p*vec2(5.,2.4))*.20+gr*.34);
  m.alb=a;m.a1=mix(.20,.085,film)+.04*(grit-.5);m.c1=mix(.17,.76,film)*(1.-.62*dry*(1.-film));m.a2=.40;m.c2=mix(.62,.40,film);
  m.c1=mix(m.c1,.85,tar*.7);m.c1*=.55+.90*gr;m.c2*=.7+.6*grit;m.c1*=1.-pud;m.c2*=1.-pud;m.pud=pud;
  return m;}

/* ---- everything that is not pavement ---- */
Mat surf(Hit h,vec3 P,vec3 rd,bool cheap){
  Mat m;m.n=h.n;m.f0=.03;m.a1=.2;m.c1=0.;m.a2=.45;m.c2=.35;m.pud=0.;m.em=vec3(0);m.alb=vec3(.1);
  if(h.m==1){if(!cheap)return ground(P.xz);m.alb=vec3(.038);if(P.x>57.||P.z>64.&&(P.x<25.8||P.x>33.1))m.alb=vec3(.03,.032,.02);return m;}
  if(h.m==${M.CAR})return carMat(h.q,h.nl,h.n,h.pc,h.id);
  vec2 w=abs(h.n.y)>.5?P.xz:abs(h.n.x)>.5?P.zy:P.xy;float f=fbm(w*1.7+h.id*3.);
  if(h.m==${M.CONC}){m.alb=vec3(.20,.195,.18)*(.45+.9*f)*(.8+.4*vn(w*23.));
    m.alb*=.56;m.c1=.25;m.a1=.16;m.c2=.5;
    if(h.id<.5&&h.n.y>.5){float j=abs(fract(P.z/1.52)-.5)*1.52;m.alb*=1.-.75*(1.-smoothstep(.010,.03,.76-j));float wt=smoothstep(.46,.60,fbm(P.xz*vec2(1.1,.42)+8.)+.10*smoothstep(.5,.0,P.x));m.alb*=mix(1.15,.55,wt);m.c1=mix(.12,.8,wt);m.a1=.10;m.alb*=.75+.5*smoothstep(.35,.6,vn(P.xz*.6+3.));}m.n=normalize(h.n+vec3((vn2(w*17.)-.5)*.16,(vn(w*13.)-.5)*.16).xzy);}
  else if(h.m==${M.ISLAND}){vec4 A=BX[int(h.id)*2],B=BX[int(h.id)*2+1];vec2 e=B.xz-abs(P.xz-A.xz);float s=min(e.x,e.y);
    if(h.n.y>.5&&s>.16){m.alb=mix(vec3(.040,.030,.020),vec3(.028,.040,.016),smoothstep(.4,.6,fbm3(w*.8)))*(.4+1.2*vn(w*17.));m.n=normalize(vec3((vn2(w*11.)-.5)*1.,1.).xzy);}
    else{m.alb=vec3(.30,.29,.265)*(.55+.7*f)*.78;m.c1=.25;m.a1=.15;if(vn(vec2(floor(P.x+P.z),3.))>.8)m.alb*=.7;}}
  else if(h.m==${M.WALL}){vec2 b=vec2(w.x/.4,w.y/.2);b.x+=.5*mod(floor(b.y),2.);vec2 g=abs(fract(b)-.5);
    m.alb=vec3(.25,.225,.185)*(.72+.42*f)*(.92+.16*nz(ivec2(floor(b))).x);
    m.alb*=1.-.35*max(smoothstep(.44,.49,g.y),smoothstep(.47,.495,g.x));m.alb*=.55+.45*smoothstep(0.,1.1,w.y+.6*vn(vec2(w.x*2.,1.)));
    if(h.id<1.5&&w.x>10.3&&w.x<11.5&&w.y<2.3){m.alb=vec3(.05,.055,.06);}}
  else if(h.m==${M.METALTRIM}){m.alb=vec3(.12,.118,.11)*(.7+.5*f);if(h.n.y<-.5)m.alb*=.8+.3*step(.06,fract(P.z/.31));m.c1=.3;m.a1=.22;}
  else if(h.m==${M.POLE}){m.alb=vec3(.020,.019,.018);m.c1=.04;m.a1=.30;m.c2=.05;}
  else if(h.m==${M.HEAD}){m.alb=vec3(.07);m.c1=.4;}
  else if(h.m==${M.FACADE}){float s=nz(ivec2(int(h.id)*3,5)).x;
    m.alb=mix(vec3(.17,.155,.13),vec3(.12,.125,.13),s)*(.75+.35*f)*(.8+.3*vn(vec2(w.x*1.3,w.y*.12)));
    m.alb*=1.-.35*(1.-smoothstep(.02,.09,abs(fract(w.x/6.1)-.5)*6.1));if(h.n.y>.5)m.alb=vec3(.05);
    float cx=floor(w.x/7.3),fx=fract(w.x/7.3);vec4 r=nz(ivec2(int(cx)+int(h.id)*13,71));
    if(r.x>.45&&fx>.2&&fx<.72&&w.y<3.5){m.alb=vec3(.15)*(.7+.3*step(.35,fract(w.y/.3)));}
    else if(r.x<.3&&fx>.12&&fx<.86&&w.y>.7&&w.y<2.7){m.alb=vec3(.012);m.c1=1.;m.a1=.05;m.f0=.05;if(abs(fract(fx*5.)-.5)>.45)m.alb=vec3(.07);
      else if(r.z>.62)m.em=vec3(1.,.80,.52)*.020*(.4+.9*vn(vec2(w.x*2.1,w.y*1.6)))*smoothstep(.6,2.6,w.y);}
    if(w.y>4.1&&w.y<4.75&&r.w>.86&&fx>.3&&fx<.62)m.em+=vec3(.9,.16,.10)*.035*step(.42,vn(vec2(w.x*7.,3.)));}
  else if(h.m==${M.BLACK}){m.alb=vec3(.01);}
  else if(h.m==${M.LEAF}){m.alb=vec3(.036,.047,.018)*(.5+vn3(P*3.));m.c2=.6;m.a2=.4;}
  else if(h.m==${M.BOLLARD}){m.alb=vec3(.42,.30,.045)*(.55+.6*f);if(P.y>.72&&P.y<.86)m.alb=vec3(.5);if(vn(vec2(P.y*9.,h.id*7.+P.x*9.))>.75)m.alb=vec3(.07,.05,.04);m.c1=.5;m.a1=.2;}
  else if(h.m==${M.TRUNK}){m.alb=vec3(.045,.036,.028)*(.6+.8*f);}
  else if(h.m==${M.CABINET}){m.alb=vec3(.045,.062,.05)*(.7+.5*f);m.c1=.35;m.a1=.2;}
  else if(h.m==${M.SIGN}){m.alb=h.n.x>.4?vec3(.05,.10,.26):vec3(.2);if(abs(P.y-1.84)<.05)m.alb=vec3(.5);m.c1=.4;}
  return m;}
`

  /* progressive path tracer: one sample per pixel per draw */
  const BAKE_FS =
    SCENE +
    `
layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;layout(location=2) out vec4 o2;
uniform sampler2D uP0,uP1,uP2;uniform float uN,uBn;uniform int uMirror;uniform uint uSeed;
uint rs;float rnd(){rs=rs*747796405u+2891336453u;uint w=((rs>>((rs>>28u)+4u))^rs)*277803737u;w=(w>>22u)^w;return float(w>>8)/16777216.;}
vec2 rn2(){float a=rnd();return vec2(a,rnd());}
const int G0=NL-2;
vec3 LL[3];float E0=0.;
void add(int i,vec3 c){if(i<G0)LL[0]+=c;else if(i==G0)LL[1]+=c;else LL[2]+=c;}
vec3 lp(int i,vec2 j){float ty=LT[i*2+1].w;return LT[i*2].xyz+(ty<.5?vec3(j.x*.36,0,j.y*.30):vec3(0,j.x*.1,j.y*.16));}
vec3 lightC(int i,vec3 P,Mat m,vec3 V,vec2 j,out vec3 wi,out float ds){
  vec3 d=lp(i,j)-P;float d2=dot(d,d);ds=sqrt(d2);wi=d/ds;return LT[i*2+1].xyz*(LT[i*2].w*lampI(i,-wi)/d2*exp(-SIGT*ds))*brdf(m,V,wi);}
void direct(vec3 P,Mat m,vec3 V,vec3 T){
  vec2 j=rn2()-.5;vec3 c[G0];float tot=0.;vec3 wi;float ds;
  for(int i=0;i<G0;i++){c[i]=lightC(i,P,m,V,j,wi,ds);tot+=lum(c[i]);}
  float r=rnd()*tot,acc=0.;int k=-1;for(int i=0;i<G0;i++){acc+=lum(c[i]);if(r<=acc&&k<0)k=i;}
  if(tot>1e-9&&k>=0){vec3 cc=lightC(k,P,m,V,j,wi,ds);float s=shadow(P+m.n*.004+wi*.003,wi,ds-.35);LL[0]+=T*cc*s*(tot/max(lum(cc),1e-12));}
  for(int i=G0;i<NL;i++){vec3 cc=lightC(i,P,m,V,j,wi,ds);if(lum(cc)>1.5e-5){float s=shadow(P+m.n*.004+wi*.003,wi,ds-.35);add(i,T*cc*s);}}
  for(int i=0;i<NL;i++){vec3 d=LT[i*2].xyz-P;float d2=dot(d,d);vec3 w=d/sqrt(d2);E0+=LT[i*2].w*lampI(i,-w)/d2*max(w.y,0.)/PI;}}
void scatter(vec3 ro,vec3 rd,float tS,float T0){
  for(int g=0;g<3;g++){int i=g==0?int(rnd()*float(G0)):G0+g-1;float pk=g==0?float(G0):1.;i=min(i,NL-1);
    vec3 l=LT[i*2].xyz;float del=dot(l-ro,rd),D=max(length(ro+rd*del-l),.10),a=atan(-del,D),b=atan(tS-del,D),th=mix(a,b,rnd()),t=D*tan(th);
    vec3 x=ro+rd*(del+t),wi=l-x;float ds=length(wi);wi/=ds;float mu=dot(wi,rd),g2=.62;
    float ph=mix(.0796,.0796*(1.-g2*g2)/pow(1.+g2*g2-2.*g2*mu,1.5),.55);
    vec3 c=LT[i*2+1].xyz*(LT[i*2].w*lampI(i,-wi)*SIGS*ph*(b-a)/D*exp(-SIGT*(del+t+ds))*pk);add(i,c*T0);}}
vec3 basis(vec3 n,vec3 v){vec3 a=abs(n.y)<.99?vec3(0,1,0):vec3(1,0,0);vec3 t=normalize(cross(a,n));return t*v.x+cross(n,t)*v.y+n*v.z;}
void bounce(vec3 P,Mat m,vec3 V,vec3 T,vec3 gn){
  float cs=m.c1+m.c2,pS=cs>.02?.5:0.;vec3 wi,w;
  if(rnd()<pS){float a=rnd()<m.c1/cs?m.a1:m.a2;
    vec3 up=abs(m.n.y)<.99?vec3(0,1,0):vec3(1,0,0),t=normalize(cross(up,m.n)),b=cross(m.n,t);vec3 v=vec3(dot(V,t),dot(V,b),max(dot(V,m.n),.02));
    vec3 vh=normalize(vec3(a*v.xy,v.z));float l2=dot(vh.xy,vh.xy);vec3 T1=l2>0.?vec3(-vh.y,vh.x,0)/sqrt(l2):vec3(1,0,0),T2=cross(vh,T1);
    vec2 u=rn2();float r=sqrt(u.x),ph=2.*PI*u.y,t1=r*cos(ph),t2=r*sin(ph),s=.5*(1.+vh.z);t2=(1.-s)*sqrt(1.-t1*t1)+s*t2;
    vec3 nh=t1*T1+t2*T2+sqrt(max(0.,1.-t1*t1-t2*t2))*vh;vec3 hh=normalize(vec3(a*nh.xy,max(0.,nh.z)));vec3 H=t*hh.x+b*hh.y+m.n*hh.z;
    wi=reflect(-V,H);float nl=dot(m.n,wi);if(nl<=0.||dot(gn,wi)<=0.)return;float F=m.f0+(1.-m.f0)*pow(1.-max(dot(V,H),0.),5.);
    float G1=2.*nl/(nl+sqrt(a*a+(1.-a*a)*nl*nl));w=vec3(F*G1*cs/pS);
  }else{vec2 u=rn2();float r=sqrt(u.x),ph=2.*PI*u.y;wi=basis(m.n,vec3(r*cos(ph),r*sin(ph),sqrt(1.-u.x)));if(dot(gn,wi)<=0.)return;w=m.alb/(1.-pS);}
  w*=T;Hit h=trace(P+gn*.004+wi*.003,wi,260.,-2.);
  if(h.m==0){LL[0]+=w*env(wi,false);return;}
  vec3 Q=P+wi*h.t;w*=exp(-SIGT*h.t);Mat q=surf(h,Q,wi,true);LL[0]+=w*(q.em+q.alb*.0011);
  float tot=0.;float c[NL];for(int i=0;i<NL;i++){vec3 d=LT[i*2].xyz-Q;float d2=dot(d,d);vec3 u=d/sqrt(d2);c[i]=LT[i*2].w*lampI(i,-u)/d2*max(dot(q.n,u),0.);tot+=c[i];}
  if(tot<1e-7)return;float r=rnd()*tot,acc=0.;int k=-1;for(int i=0;i<NL;i++){acc+=c[i];if(r<=acc&&k<0)k=i;}if(k<0)return;
  vec3 d=LT[k*2].xyz-Q;float ds=length(d);d/=ds;vec3 rad=q.alb/PI*LT[k*2+1].xyz*tot*w*exp(-SIGT*ds);float ml=lum(rad);rad*=min(1.,.6/max(ml,1e-6));
  add(k,rad*shadow(Q+q.n*.004+d*.003,d,ds-.35));}
void main(){
  ivec2 ip=ivec2(gl_FragCoord.xy);rs=uint(ip.x)*1973u+uint(ip.y)*9277u*4096u+uSeed*26699u;rnd();rnd();
  float r=sqrt(-2.*log(max(rnd(),1e-6)))*.62,ph=6.2832*rnd();            // optical defocus + anti-aliasing
  vec3 rd=camDir(gl_FragCoord.xy+vec2(cos(ph),sin(ph))*r),ro=CAM;
  {float a=6.2832*rnd(),q=.0032*sqrt(rnd());vec3 f=ro+rd*28.;ro+=(uR*cos(a)+uU*sin(a))*q;rd=normalize(f-ro);}
  LL[0]=LL[1]=LL[2]=vec3(0);float pw=0.,veg=0.;
  if(uMirror==1){rd.y=min(rd.y,-.0012);ro+=rd*(-ro.y/rd.y);ro.y=.003;rd.y=-rd.y;}
  Hit h=trace(ro,rd,420.,rnd());
  if(uMirror==0||rd.y>0.){float tw=(79.8-ro.z)/rd.z;if(tw>0.&&tw<h.t){vec3 w=ro+rd*tw;float s=fract((w.x-12.)/36.);   // overhead lines
    for(int i=0;i<3;i++)if(abs(w.y-(8.9+float(i)*.62-3.4*s*(1.-s)))<.022){h.t=tw;h.m=${M.BLACK};h.n=vec3(0,0,-1);}}}
  float tS=min(h.t,300.),T=exp(-SIGT*tS);scatter(ro,rd,tS,1.);
  LL[0]+=vec3(.00095,.00078,.00062)*(1.-T);                                  // haze lit by the city
  if(h.m==0)LL[0]+=env(rd,true);
  else{vec3 P=ro+rd*h.t;Mat m=surf(h,P,rd,false);vec3 V=-rd;LL[0]+=T*m.em;
    if(h.m==${M.LEAF})veg=1.;
    if(h.m==${M.HEAD}&&h.n.y<-.5||h.m==${M.HEAD}&&h.n.x>.5&&P.x<1.){int k=-1;float b=1.4;for(int i=0;i<NL;i++){float d=distance(P,LT[i*2].xyz);if(d<b){b=d;k=i;}}
      if(k>=0){float I=LT[k*2].w*lampI(k,-rd),A=LT[k*2+1].w<.5?.40*max(-rd.y*sign(rd.y)*-1.,.06):.05;A=LT[k*2+1].w<.5?.40*max(abs(rd.y),.06):.05;add(k,T*min(I/A,900.)*LT[k*2+1].xyz);}}
    direct(P,m,V,vec3(T));if(uBn>0.)bounce(P,m,V,vec3(T*uBn),h.n);
    if(m.pud>0.){float F=.02+.98*pow(1.-max(-rd.y,0.),5.);pw=m.pud*F*T;}}
  float k=1./(uN+1.);
  for(int i=0;i<3;i++){float l=lum(LL[i]);if(!(l<1e5))LL[i]=vec3(0);}
  o0=mix(texelFetch(uP0,ip,0),vec4(LL[0],pw),k);o1=mix(texelFetch(uP1,ip,0),vec4(LL[1],h.m==1?min(E0,8.):0.),k);o2=mix(texelFetch(uP2,ip,0),vec4(LL[2],veg),k);
}`

  const GBUF_FS =
    SCENE +
    `
layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;layout(location=2) out vec4 o2;
void main(){vec3 al=vec3(0);float a1=0.,c1=0.,pd=0.;vec3 nn=vec3(0);Hit h;Mat m;float t0=0.;int m0=0;
  for(int i=0;i<9;i++){vec2 j=vec2(float(i%3)-1.,float(i/3)-1.)*.4;vec3 rd=camDir(gl_FragCoord.xy+j);h=trace(CAM,rd,420.,.5);
    if(h.m==0){m.alb=vec3(0);m.n=-rd;m.a1=1.;m.c1=0.;m.pud=0.;}else m=surf(h,CAM+rd*h.t,rd,false);
    al+=m.alb;a1+=m.a1;c1+=m.c1;pd+=m.pud;nn+=m.n;if(i==4){t0=h.t;m0=h.m;}}
  o0=vec4(normalize(nn),t0);o1=vec4(al/9.,a1/9.);o2=vec4(pd/9.,c1/9.,float(m0),0);}`

  /* per-frame composite */
  const COMP_FS =
    SCENE +
    `
layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;
uniform sampler2D uB0,uB1,uB2,uM0,uM1,uM2,uGA,uGB,uGC;
uniform vec3 uW;uniform float uT,uSeedF,uBlow;uniform vec2 uWind;
uniform int uNC;uniform vec4 uCA[3],uCB[3],uCC[3];   // x,z,fx,fz | type,head,tail,pitch | paint,speed
uniform int uNSp;uniform vec4 uSA[12],uSB[12];       // splats: px,py,r | rgb
uniform vec4 uDA[2],uDB[2];                           // debris: pos,size | normal,rot
float h1(ivec3 p){uint n=uint(p.x)*1597334677u^uint(p.y)*3812015801u^uint(p.z)*2798796415u;n=(n^(n>>15))*2246822519u;n^=n>>13;n*=3266489917u;n^=n>>16;return float(n>>8)/16777216.;}
float seedR(float k){return h1(ivec3(ivec2(gl_FragCoord.xy),int(uSeedF)*7+int(k)));}
vec2 ripple(vec2 p,float T){vec2 s=vec2(0);
  for(int l=0;l<3;l++){float cs=.23+.10*float(l);vec2 q=(l==1?R2*p:p)/cs+float(l)*17.3;ivec2 c=ivec2(floor(q));float per=.62+.75*h1(ivec3(c,l));float ph=T/per+h1(ivec3(c,l+9));float cyc=floor(ph),tau=(ph-cyc)*per;
    ivec3 k=ivec3(c,int(cyc)*5+l+31);if(h1(k)>.62)continue;vec2 o=.32+.36*vec2(h1(k+7),h1(k+13));vec2 d=(q-vec2(c)-o)*cs;float r=length(d)+1e-4;
    float w=.013+.012*tau,x=(r-.24*tau)/w;s+=d/r*sin(x*2.6)*exp(-x*x*.55)*.19*exp(-tau*4.6)*smoothstep(0.,.03,tau);}
  return s;}
float beam(vec3 d,vec2 f,float pitch){float fx=dot(d.xz,f);if(fx<=0.)return 0.;float sd=dot(d.xz,vec2(f.y,-f.x)),az=atan(sd,fx),el=atan(d.y,length(d.xz))-pitch;
  float hh=.5*exp(-sq(az/.46))+exp(-sq(az/.17));float v=el<-.012?exp(-sq((el+.03)/.12))+.13*exp(el*3.):exp(-(el+.012)/.010);
  return 270.*hh*v+3.2*exp(-sq(az/.8))*exp(-abs(el)/.22);}
vec3 carShade(vec3 q,vec3 nl,vec3 n,vec3 P,vec3 rd,int i){
  Mat m=carMat(q,nl,n,uCC[i].xyz,uCB[i].x);vec3 c=vec3(0),V=-rd;
  for(int k=0;k<NL;k++){vec3 d=LT[k*2].xyz-P;float d2=dot(d,d),ds=sqrt(d2);d/=ds;float w=k<NL-2?uW.x:k==NL-2?uW.y:uW.z;c+=w*LT[k*2+1].xyz*(LT[k*2].w*lampI(k,-d)/d2)*min(brdf(m,V,d),vec3(6.));}
  vec3 r=reflect(rd,n);float F=m.f0+(1.-m.f0)*pow(1.-max(dot(n,V),0.),5.);vec3 e=r.y>0.?env(r,false):vec3(.0035,.0033,.003)*(1.-.5*exp(r.y*4.));
  c+=m.alb*(.0011+.0016*max(-n.y,0.))+F*e*(m.c1+m.c2*.5);
  float fr=uCB[i].x<1.5?2.36:uCB[i].x<2.5?2.84:2.55,w=abs(q.z);
  if(q.x<-fr+.18&&q.y>.68&&q.y<.96&&w>.5)c+=vec3(1.,.035,.02)*uCB[i].z*.55;
  if(q.x>fr-.34&&q.y>.56&&q.y<.80&&w>.42)c+=vec3(1.,.93,.78)*uCB[i].y*.35;
  return c;}
void main(){
  vec2 px=gl_FragCoord.xy,uv=px/uRes;ivec2 ip=ivec2(px);vec4 ga=texelFetch(uGA,ip,0),gb=texelFetch(uGB,ip,0),gc=texelFetch(uGC,ip,0);
  int mat=int(gc.z+.5);vec3 rd=camDir(px);float t=ga.w;if(mat==1)t=-CAM.y/rd.y;vec3 P=CAM+rd*t;
  float vg=textureLod(uB2,uv,1.5).a;vec2 sway=vec2(0);
  if(vg>.02)sway=vg*uBlow*vec2(vn(P.xz*.45+vec2(uT*.9,3.))-.5+(vn(P.xz*1.7+vec2(9.,uT*2.1))-.5)*.5,(vn(P.zx*.6+uT*1.1)-.5)*.5)*2.6/uRes;
  vec4 b0=textureLod(uB0,uv+sway,0.),b1=textureLod(uB1,uv+sway,0.),b2=textureLod(uB2,uv+sway,0.);
  vec3 base=b0.rgb*uW.x+b1.rgb*uW.y+b2.rgb*uW.z;float T=exp(-SIGT*min(t,300.));vec3 N=ga.xyz,V=-rd;
  Mat gm;gm.alb=gb.rgb;gm.n=N;gm.f0=.022;gm.a1=gb.w;gm.c1=gc.y;gm.a2=.40;gm.c2=mat==1?.4*(1.-gc.x):.3;gm.pud=gc.x;gm.em=vec3(0);
  // moving vehicles block lamp light and sit in contact shadow
  float keep=1.;
  for(int i=0;i<uNC;i++){vec2 d=P.xz-uCA[i].xy;if(mat!=0&&dot(d,d)<700.){float a=0.,b=0.;
      for(int k=0;k<NL;k++){vec3 l=LT[k*2].xyz-P;float d2=dot(l,l),ds=sqrt(d2);l/=ds;float I=LT[k*2].w*lampI(k,-l)/d2*max(dot(N,l),0.);if(I<.004)continue;a+=I;float tt;vec3 q,nl;if(!carHit(P+N*.01,l,uCA[i],uCB[i].x,ds,tt,q,nl))b+=I;}
      if(a>0.)keep*=mix(1.,b/a,a/(a+.02));vec2 f=uCA[i].zw;vec2 e=max(abs(vec2(dot(d,f),dot(d,vec2(f.y,-f.x))))-vec2(1.9,.55),0.);if(P.y<.3)keep*=1.-.8*exp(-dot(e,e)/.09);}}
  base*=keep;
  vec3 col=base,glint=vec3(0);
  // reflections in standing water, disturbed by raindrops
  vec3 rN=vec3(0,1,0);vec2 mean=vec2(0);
  if(b0.a>.0008&&mat==1){vec3 s=vec3(0);float foot=t*.0019;
    float lod=clamp(t*.03,0.,1.2),rot=fract(uSeedF*.6180339)*6.2832;
    float res=1.-smoothstep(.022,.060,foot);vec2 vdir=normalize(rd.xz);
    const int NT=16;
    for(int k=0;k<NT;k++){float u=(float(k)+.5)/float(NT),kk=(fract(float(k)*.6180339+.31)-.5)*6.4,an=float(k)*2.399963+rot;
      vec2 j=sqrt(-2.*log(1.-u*.97))*.80*vec2(cos(an),sin(an));vec3 r0=camDir(px+j);vec2 g=(CAM+r0*(-CAM.y/r0.y)).xz;
      vec2 sl=ripple(g,uT-fract(float(k)*.7548777)*.033)*res+vdir*kk*mix(.0022,.0085,1.-res)+(vn2(g*3.1+uWind*uT*.35)-.5)*.0075*(.4+uBlow)+(vn2(g*17.-uWind*uT*.8)-.5)*.008*res;mean+=sl;
      vec3 r=reflect(r0,normalize(vec3(-sl.x,1.,-sl.y)));r.y=max(r.y,.0015);vec2 q=camProj(normalize(vec3(r.x,-r.y,r.z)))/uRes;q=clamp(q,vec2(.001),vec2(.999));
      vec3 v=textureLod(uM0,q,lod).rgb*uW.x+textureLod(uM1,q,lod).rgb*uW.y+textureLod(uM2,q,lod).rgb*uW.z;s+=v*min(1.,18./max(max(v.r,v.g),max(v.b,1e-4)));}
    mean/=float(NT);rN=normalize(vec3(-mean.x,1.,-mean.y));vec3 rf=s/float(NT);
    for(int i=0;i<uNC;i++){float tt;vec3 q,nl;vec3 r=reflect(rd,rN);r.y=max(r.y,.002);if(carHit(P+vec3(0,.01,0),r,uCA[i],uCB[i].x,90.,tt,q,nl))rf=carShade(q,nl,carN(nl,uCA[i]),P+r*tt,r,i);}
    vec3 hi=rf*max(0.,1.-.030/max(lum(rf),1e-5));glint=b0.a*hi;col+=b0.a*(rf-hi);}
  // drops striking the wet surface
  if(mat==1&&b1.a>.004&&t<60.){float s=0.;for(int l=0;l<2;l++){float cs=.15+.09*float(l);vec2 q=P.xz/cs+float(l)*31.7;ivec2 c=ivec2(floor(q));int fr=int(floor(uT*11.));
      float h=h1(ivec3(c,fr*2+l));if(h>.972){vec2 o=.2+.6*vec2(h1(ivec3(c,fr+77)),h1(ivec3(c,fr+177)));vec2 d=(q-vec2(c)-o)*cs;d.y*=max(-rd.y,.25);float r=.0065+t*.0011;s+=exp(-dot(d,d)/(r*r))*min(1.,sq(.0085/r))*(h-.972)*50.;}}
    glint+=s*b1.a*.50*vec3(.96,.98,1.)*T;}
  // headlights and tail lights on the static world
  for(int i=0;i<uNC;i++){vec2 f=uCA[i].zw,sd=vec2(f.y,-f.x);float fr=uCB[i].x<1.5?2.36:uCB[i].x<2.5?2.84:2.55,hy=uCB[i].x<.5?.66:.78;
    vec3 c0=vec3(uCA[i].x,hy,uCA[i].y)+vec3(f.x,0,f.y)*(fr+.06);
    if(uCB[i].y>0.&&mat!=0){vec3 d=P-c0;float d2=dot(d,d),ds=sqrt(d2);if(ds<95.&&dot(d.xz,f)>-1.){vec3 e=vec3(0);
        for(int s=0;s<2;s++){vec3 l=c0+vec3(sd.x,0,sd.y)*(s==0?.62:-.62)-P;float q2=dot(l,l)+.05,qs=sqrt(q2);l/=qs;e+=beam(-l,f,uCB[i].w)/q2*min(brdf(gm,V,l),vec3(9.));
          if(gc.x>.01){vec3 r=reflect(rd,rN);float a=max(0.,1.-dot(r,l));e+=beam(-l,f,uCB[i].w)/q2*b0.a/T*exp(-a/.0010)*160.;}}
        if(lum(e)>1e-6){vec3 l=(c0-P)/ds;e*=shadow(P+N*.02,l,ds-.1);col+=e*vec3(1.,.92,.76)*uCB[i].y*T*exp(-SIGT*ds);}}}
    if(uCB[i].z>0.&&mat!=0){vec3 b=vec3(uCA[i].x,.84,uCA[i].y)-vec3(f.x,0,f.y)*(fr+.05);for(int s=0;s<2;s++){vec3 l=b+vec3(sd.x,0,sd.y)*(s==0?.68:-.68)-P;float q2=dot(l,l)+.08;l/=sqrt(q2);float I=max(-dot(-l.xz,f),0.);
        if(q2<2500.)col+=vec3(1.,.035,.015)*uCB[i].z*2.1*I/q2*min(brdf(gm,V,l),vec3(9.))*T;
        if(gc.x>.01){vec3 r=reflect(rd,rN);col+=vec3(1.,.03,.01)*uCB[i].z*2.1*I/q2*b0.a*exp(-max(0.,1.-dot(r,l))/.0012)*120.;}}}
    if(uCB[i].y>0.){float del=dot(c0-CAM,rd),D=max(length(CAM+rd*del-c0),.12),a=atan(-del,D),b=atan(min(t,250.)-del,D);
      for(int s=0;s<3;s++){float x=D*tan(mix(a,b,(float(s)+seedR(float(s+i*3)+50.))/3.));vec3 q=CAM+rd*(del+x)-c0;float ds=length(q);col+=vec3(1.,.92,.76)*uCB[i].y*beam(q/ds,f,uCB[i].w)*SIGS*.07*(b-a)/D/3.*exp(-SIGT*(del+x+ds));}}}
  // debris
  for(int i=0;i<2;i++){if(uDA[i].w<=0.)continue;vec3 n=uDB[i].xyz;float tq=dot(uDA[i].xyz-CAM,n)/dot(rd,n);vec3 q=CAM+rd*tq-uDA[i].xyz;
    vec3 u=normalize(cross(n,vec3(cos(uDB[i].w),.13,sin(uDB[i].w)))),v=cross(n,u);vec2 z=vec2(dot(q,u),dot(q,v))/uDA[i].w;float r=length(z*vec2(1.,1.35))*(1.+.35*(vn(vec2(atan(z.y,z.x)*1.6+float(i)*9.,3.))-.5));
    if(mat==1){vec2 g=P.xz-uDA[i].xz;col*=1.-.55*exp(-dot(g,g)/sq(uDA[i].w*1.05))*exp(-uDA[i].y*9.);}
    if(tq>0.&&tq<t+.05){float a=1.-smoothstep(.86,1.1,r);if(a>0.){vec3 Q=CAM+rd*tq,c=vec3(.0010);Mat m;m.alb=i==0?vec3(.30,.29,.26):vec3(.10,.062,.028);m.n=dot(n,rd)<0.?n:-n;m.f0=.03;m.a1=.2;m.c1=.3;m.a2=.4;m.c2=.3;
      for(int k=0;k<NL;k++){vec3 d=LT[k*2].xyz-Q;float d2=dot(d,d);d/=sqrt(d2);float w=k<NL-2?uW.x:k==NL-2?uW.y:uW.z;c+=w*LT[k*2+1].xyz*LT[k*2].w*lampI(k,-d)/d2*(brdf(m,V,d)+m.alb*.10);}
      col=mix(col,c,a);glint*=1.-a;}}}
  // vehicles
  for(int i=0;i<uNC;i++){vec3 c=vec3(0);float cv=0.,tc=t;for(int s=0;s<3;s++){vec2 j=vec2(seedR(float(s)+80.),seedR(float(s)+90.))*1.4-.7;vec3 r=camDir(px+j);float tt;vec3 q,nl;vec4 ps=uCA[i];ps.xy+=ps.zw*uCC[i].w*(float(s)-1.)*.024;
      if(carHit(CAM,r,ps,uCB[i].x,t,tt,q,nl)){cv+=1.;tc=min(tc,tt);c+=min(carShade(q,nl,carN(nl,uCA[i]),CAM+r*tt,r,i),vec3(20.));}}
    if(cv>0.){float Tc=exp(-SIGT*tc);vec3 fog=vec3(.00125,.001,.0008)*(1.-Tc)+base*.04;vec3 cc=c/cv*Tc+fog;
      if(vg>.05&&tc>60.)cv*=1.-vg*.9;col=mix(col,cc,cv/3.);glint*=1.-cv/3.;t=mix(t,tc,step(1.5,cv));}}
  for(int i=0;i<uNSp;i++){vec2 d=px-uSA[i].xy;float r2=dot(d,d)/(uSA[i].z*uSA[i].z);if(r2<16.)col+=uSB[i].rgb*exp(-.5*r2);}
  // slow drift in the haze
  float hz=fbm3(rd.xz*vec2(5.,3.)+vec2(uT*.013,uT*.006));col+=vec3(.0010,.00085,.0007)*(hz-.42)*(1.-T)*1.6;
  o0=vec4(max(col,0.),1);o1=vec4(t,max(glint,0.));}`

  /* rain streaks: stateless, re-hashed on every fall so no pattern ever recurs */
  const RAIN_VS =
    SCENE +
    `
uniform float uT,uExp,uAmt;uniform vec2 uWind;uniform vec3 uW;uniform int uNC;uniform vec4 uCA[3],uCB[3],uCC[3];
out vec2 vq;out float vt;out vec3 vc;
const int NLA=${900};const int LV[5]=int[5](0,1,2,7,8);
float h1(ivec3 p){uint n=uint(p.x)*1597334677u^uint(p.y)*3812015801u^uint(p.z)*2798796415u;n=(n^(n>>15))*2246822519u;n^=n>>13;n*=3266489917u;n^=n>>16;return float(n>>8)/16777216.;}
void main(){int id=gl_InstanceID,vi=gl_VertexID;vec3 c,sz;bool near=false;
  if(id<NLA*5){int l=LV[id/NLA];c=LT[l*2].xyz+vec3(0,-3.0,0);sz=vec3(5.2,4.3,5.2);if(l==0)sz=vec3(6.5,4.6,6.5);}else if(id<NLA*5+900){c=CAM+vec3(uF.x,0,uF.z)*17.+vec3(0,-1.2,0);sz=vec3(12.,4.2,12.);}
  else{c=CAM+uF*4.2;sz=vec3(3.4,3.4,3.4);near=true;}
  float dm=mix(.9,2.3,pow(h1(ivec3(id,3,1)),2.2)),v=3.7*sqrt(dm)+1.2,per=2.*sz.y/v,ph=uT/per+h1(ivec3(id,5,2)),cyc=floor(ph),fr=ph-cyc;ivec3 k=ivec3(id,int(cyc),11);
  vec2 r=vec2(h1(k),h1(k+17))*2.-1.;if(h1(k+29)>uAmt){gl_Position=vec4(2,2,2,1);return;}
  if(id<NLA*5)r*=mix(.45,1.,h1(k+5));vec3 vel=vec3(uWind.x,-v,uWind.y)+vec3(h1(k+3)-.5,0,h1(k+4)-.5)*.5;
  vec3 p=c+vec3(r.x*sz.x,sz.y,r.y*sz.z)+vel*(fr*per);if(p.y<.02){gl_Position=vec4(2,2,2,1);return;}vec3 p1=p-vel*uExp;
  vec3 d0=p-CAM,d1=p1-CAM;float l0=length(d0),l1=length(d1);if(dot(d0,uF)<.25||dot(d1,uF)<.25||l0<.5){gl_Position=vec4(2,2,2,1);return;}
  vec2 a=camProj(d0/l0),b=camProj(d1/l1);vec3 mid=(p+p1)*.5,vd=normalize(mid-CAM);vc=vec3(0);
  for(int i=0;i<NL;i++){vec3 d=LT[i*2].xyz-mid;float d2=dot(d,d)+.10;d=normalize(d);float w=i<NL-2?uW.x:i==NL-2?uW.y:uW.z;float mu=dot(d,vd);
    vc+=w*LT[i*2+1].xyz*LT[i*2].w*lampI(i,-d)/d2*(.10+1.1*exp(-(1.-mu)*3.2));}
  for(int i=0;i<uNC;i++)if(uCB[i].y>0.){vec2 f=uCA[i].zw;vec3 d=mid-vec3(uCA[i].x+f.x*2.4,.7,uCA[i].y+f.y*2.4);float d2=dot(d,d)+.3;d/=sqrt(d2);float x=dot(d.xz,f);
    vc+=vec3(1.,.92,.78)*uCB[i].y*(x>0.?120.*exp(-sq(acos(min(x,1.))/.35))*exp(-sq((d.y+.03)/.12)):0.)/d2*.35;}
  float D=distance(mid,CAM),pxa=.00182*480./uRes.y,w=max(1.05,dm*.001/(D*pxa)+(near||D<5.?.0030/(D*pxa)*1.1:0.)),cov=dm*.001/(D*pxa)/w,len=max(length(b-a),.5);
  vc*=cov*(dm*.001/(v*uExp))*9.5*exp(-SIGT*D);vt=D;
  vec2 dir=(b-a)/max(length(b-a),1e-4);if(length(b-a)<1.)dir=vec2(0,1);vec2 nn=vec2(-dir.y,dir.x);
  vec2 q=vec2(vi==0||vi==2||vi==3?-1.:1.,vi==0||vi==1||vi==4?0.:1.);vq=q;
  vec2 pt=mix(a-dir*.6,b+dir*.6,q.y)+nn*q.x*w*1.5;gl_Position=vec4(pt/uRes*2.-1.,0,1);}`
  const RAIN_FS = `#version 300 es
precision highp float;in vec2 vq;in float vt;in vec3 vc;out vec4 o;uniform sampler2D uZ;
void main(){if(texelFetch(uZ,ivec2(gl_FragCoord.xy),0).r<vt)discard;float a=exp(-vq.x*vq.x*2.6)*smoothstep(0.,.12,vq.y)*smoothstep(1.,.7,vq.y);o=vec4(min(vc,vec3(3.))*a,0);}`

  const QUAD_VS = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`

  const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;out vec4 o;\n`
  const COPY_FS =
    HEAD + `uniform sampler2D uA;void main(){o=texelFetch(uA,ivec2(gl_FragCoord.xy),0);}`
  const GLINT_FS =
    HEAD +
    `uniform sampler2D uA;void main(){ivec2 p=ivec2(gl_FragCoord.xy),m=textureSize(uA,0)-1;vec3 c=vec3(0);float w=0.;
  for(int y=-3;y<4;y++)for(int x=-3;x<4;x++){float g=exp(-float(x*x+y*y)/(2.*1.05*1.05));c+=texelFetch(uA,clamp(p+ivec2(x,y),ivec2(0),m),0).gba*g;w+=g;}o=vec4(c/w,0);}`
  const DOWN_FS =
    HEAD +
    `uniform sampler2D uA;uniform vec2 uPx;uniform float uClamp;
vec3 s(vec2 u){return min(textureLod(uA,u,0.).rgb,vec3(uClamp));}
void main(){vec2 u=gl_FragCoord.xy*uPx*2.,p=uPx;vec3 c=s(u)*4.+s(u+p)+s(u-p)+s(u+vec2(p.x,-p.y))+s(u+vec2(-p.x,p.y));
  c+=(s(u+vec2(2.*p.x,0))+s(u-vec2(2.*p.x,0))+s(u+vec2(0,2.*p.y))+s(u-vec2(0,2.*p.y)))*.5;o=vec4(c/10.,1);}`
  const UP_FS =
    HEAD +
    `uniform sampler2D uA,uB;uniform vec2 uPx;uniform float uMix;
void main(){vec2 u=gl_FragCoord.xy*uPx,p=uPx*2.;vec3 c=textureLod(uA,u,0.).rgb*4.;
  c+=(textureLod(uA,u+vec2(p.x,0),0.).rgb+textureLod(uA,u-vec2(p.x,0),0.).rgb+textureLod(uA,u+vec2(0,p.y),0.).rgb+textureLod(uA,u-vec2(0,p.y),0.).rgb)*2.;
  c+=textureLod(uA,u+p,0.).rgb+textureLod(uA,u-p,0.).rgb+textureLod(uA,u+vec2(p.x,-p.y),0.).rgb+textureLod(uA,u+vec2(-p.x,p.y),0.).rgb;
  o=vec4(c/16.*uMix+textureLod(uB,u,0.).rgb,1);}`

  /* lens water, glare, exposure, sensor, temporal noise reduction */
  const SENSOR_FS =
    HEAD +
    `
uniform sampler2D uH,uBl,uB2,uPrev;uniform vec2 uRes;uniform float uEx,uGain,uSd,uFirst,uFade,uNs;uniform vec4 uDr[14];uniform float uLv;
uint hs(uvec3 p){uint n=p.x*1597334677u^p.y*3812015801u^p.z*2798796415u;n=(n^(n>>15))*2246822519u;n^=n>>13;n*=3266489917u;return n^(n>>16);}
vec3 rn(ivec2 p,int k){uint a=hs(uvec3(uint(p.x+9000),uint(p.y+9000),uint(k)));uint b=hs(uvec3(a,7u,3u)),c=hs(uvec3(b,5u,1u));return vec3(a>>8,b>>8,c>>8)/16777216.;}
vec3 gs(ivec2 p,int k){vec3 a=rn(p,k),b=rn(p,k+5000);return (a+b+rn(p,k+9000)-1.5)*2.;}
vec3 soft(vec2 u){vec2 p=.75/uRes;return textureLod(uH,u,0.).rgb*.36+(textureLod(uH,u+vec2(p.x,p.y*.4),0.).rgb+textureLod(uH,u-vec2(p.x,p.y*.4),0.).rgb+textureLod(uH,u+vec2(-p.x*.4,p.y),0.).rgb+textureLod(uH,u-vec2(-p.x*.4,p.y),0.).rgb)*.16;}
vec3 wide(vec2 q){vec2 h=.5/vec2(textureSize(uB2,0));vec3 a=vec3(0);     // smooth wide blur, no texel edges
  for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)a+=textureLod(uB2,q+vec2(x,y)*h*1.3,0.).rgb*(x==0?2.:1.)*(y==0?2.:1.);return a/16.;}
void main(){vec2 px=gl_FragCoord.xy,uv=px/uRes;ivec2 ip=ivec2(px);int sd=int(uSd);vec2 cc=uv-.5;
  vec3 c=min(soft(uv),vec3(30.));                                  // photosites clip
  c.r=min(soft(uv-cc*.0011).r,30.);c.b=min(soft(uv+cc*.0013).b,30.);  // lateral colour
  float cov=0.;vec3 w=vec3(0);
  for(int i=0;i<14;i++){vec4 D=uDr[i];if(D.w<=0.)continue;vec2 d=(px-D.xy)*480./uRes.y/D.z;float an=atan(d.y,d.x);float r=length(d*vec2(1.12,.92))*(1.+.17*sin(an*2.+float(i)*1.7)+.11*sin(an*3.+float(i)*4.1));if(r>1.25)continue;
    float k=(1.-smoothstep(.15,1.25,r))*D.w;vec2 q=(D.xy-d*D.z*2.6*uRes.y/480.)/uRes;q=clamp(q,.01,.99);vec3 v=wide(q)*.8;v=min(v,vec3(.075));
    v*=1.+.45*smoothstep(.3,1.,r)*(d.y<0.?1.:-.5);w+=v*k;cov+=k;}
  if(cov>0.)c=mix(c,w/cov,min(cov,.80));
  c=c*.93+textureLod(uBl,uv,0.).rgb*uGain;                         // glare from scattered light
  float r2=dot(cc*vec2(uRes.x/uRes.y,1.),cc*vec2(uRes.x/uRes.y,1.));c*=1./sq2(1.+r2*.34);
  c*=uEx*uFade;
  // sensor: shot + read noise, colour blotches from cheap demosaicing, faint row noise, a few hot pixels
  float l=dot(c,vec3(.3,.6,.1));vec3 g=gs(ip,sd)*.62+gs(ip>>1,sd+31)*.40;vec3 cb=gs((ip+1)>>2,sd+77)*.55;float gy=g.g;
  c+=(vec3(gy)*.72+g*.30+cb*vec3(.55,.18,.75))*sqrt(l*.00105+.0000105)*uNs;c+=gs(ivec2(3,ip.y),sd+3).x*.00045;
  if(rn(ip,1).x>.99997)c+=vec3(rn(ip,2))*.05;
  c=max(c,0.);float y=dot(c,vec3(.27,.63,.10));c=mix(vec3(y),c,.92);c*=vec3(.985,1.01,.97);
  vec3 t=mix(c,.62+.40*(1.-exp(-(c-.62)/.40)),step(.62,c));t=min(t,1.);
  t=pow(t,vec3(1./2.15));t=t*.945+.040;
  vec3 p=texelFetch(uPrev,ip,0).rgb;float df=max(max(abs(t.r-p.r),abs(t.g-p.g)),abs(t.b-p.b));float a=mix(.42,1.,smoothstep(.05,.16,df));a=max(a,uFirst);
  o=vec4(mix(p,t,a),1);}`.replace('void main()', 'float sq2(float x){return x*x;}\nvoid main()')

  /* split to Y / CbCr */
  const YCC_FS =
    HEAD +
    `uniform sampler2D uA;uniform vec2 uRes;uniform int uC;
vec3 g(ivec2 p){p=clamp(p,ivec2(0),ivec2(uRes)-1);return texelFetch(uA,p,0).rgb;}
vec3 px(ivec2 p){vec3 c=g(p);
  float y=dot(c,vec3(.299,.587,.114)),b=0.;b+=dot(g(p+ivec2(1,0))+g(p-ivec2(1,0))+g(p+ivec2(0,1))+g(p-ivec2(0,1)),vec3(.299,.587,.114))*.25;
  c+=clamp((y-b)*.42,-.05,.07);return c;}   // in-camera sharpening
void main(){ivec2 p=ivec2(gl_FragCoord.xy);
  if(uC==0){vec3 c=px(p);o=vec4(dot(c,vec3(.299,.587,.114)),0,0,1);}
  else{vec3 c=(px(p*2)+px(p*2+ivec2(1,0))+px(p*2+ivec2(0,1))+px(p*2+1))*.25;float y=dot(c,vec3(.299,.587,.114));o=vec4((c.b-y)*.564+.5,(c.r-y)*.713+.5,0,1);}}`

  /* 8x8 DCT codec: predict from last decoded frame, transform residual, quantise, reconstruct */
  const DCT_FS =
    HEAD +
    `uniform sampler2D uA,uP;uniform int uS;uniform float uI,uQ;
float C(int u,int k){return u==0?.35355339:.5*cos(float((2*k+1)*u)*.19634954);}
vec2 pred(ivec2 p){if(uI>.5)return vec2(.5);ivec2 m=textureSize(uP,0)-1;vec2 c=texelFetch(uP,p,0).rg;
  vec2 n=texelFetch(uP,clamp(p+ivec2(1,0),ivec2(0),m),0).rg+texelFetch(uP,clamp(p-ivec2(1,0),ivec2(0),m),0).rg+texelFetch(uP,clamp(p+ivec2(0,1),ivec2(0),m),0).rg+texelFetch(uP,clamp(p-ivec2(0,1),ivec2(0),m),0).rg;
  bvec2 e=bvec2((p.x&7)==0||(p.x&7)==7,(p.y&7)==0||(p.y&7)==7);return mix(c,n*.25,e.x||e.y?.05:.010);}
void main(){ivec2 p=ivec2(gl_FragCoord.xy),b=p&~7,f=p&7;vec2 s=vec2(0);
  if(uS==0){for(int k=0;k<8;k++){ivec2 q=ivec2(b.x+k,p.y);s+=(texelFetch(uA,q,0).rg-pred(q))*C(f.x,k);}}
  else if(uS==1){for(int k=0;k<8;k++)s+=texelFetch(uA,ivec2(p.x,b.y+k),0).rg*C(f.y,k);
    float w=float(f.x+f.y),q=uQ*(.55+.17*w+.018*w*w);float dz=uI>.5?.42:.30;s=sign(s)*floor(abs(s)/q+dz)*q;}
  else if(uS==2){for(int v=0;v<8;v++)s+=texelFetch(uA,ivec2(p.x,b.y+v),0).rg*C(v,f.y);}
  else{for(int u=0;u<8;u++)s+=texelFetch(uA,ivec2(b.x+u,p.y),0).rg*C(u,f.x);s=clamp(s+pred(p),0.,1.);}
  o=vec4(s,0,1);}`

  const SHOW_FS =
    HEAD +
    `uniform sampler2D uY,uC;uniform vec2 uOut,uRes;uniform vec4 uCrop;
float cub(vec2 uv){vec2 q=uv*uRes-.5,i=floor(q),f=q-i;const float B=.75;vec4 wx,wy;          // soft bicubic scaler
  vec2 f2=f*f,f3=f2*f;vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f2+3.*f3)/6.,w2=(1.+3.*f+3.*f2-3.*f3)/6.,w3=f3/6.;
  vec2 c0=-.5*f+f2-.5*f3,c1=1.-2.5*f2+1.5*f3,c2=.5*f+2.*f2-1.5*f3,c3=-.5*f2+.5*f3;w0=mix(c0,w0,B);w1=mix(c1,w1,B);w2=mix(c2,w2,B);w3=mix(c3,w3,B);
  float s=0.;ivec2 m=ivec2(uRes)-1,b=ivec2(i);for(int y=0;y<4;y++){float ly=y==0?w0.y:y==1?w1.y:y==2?w2.y:w3.y;for(int x=0;x<4;x++){float lx=x==0?w0.x:x==1?w1.x:x==2?w2.x:w3.x;s+=lx*ly*texelFetch(uY,clamp(b+ivec2(x-1,y-1),ivec2(0),m),0).r;}}
  return s;}
void main(){vec2 uv=uCrop.xy+gl_FragCoord.xy/uOut*uCrop.zw;float y=cub(uv);vec2 c=textureLod(uC,uv,0.).rg-.5;
  vec3 r=vec3(y+1.403*c.y,y-.344*c.x-.714*c.y,y+1.773*c.x);o=vec4(clamp(r,0.,1.),1);}`

  /* ------------------------------------------------------------------ vehicle volumes */
  function buildCars() {
    const X = 160,
      Y = 64,
      Z = 32,
      T = 4,
      out = new Float32Array(X * Y * Z * T)
    const V = [
      {
        p: [
          [-2.3, 0.36],
          [-2.36, 0.6],
          [-2.31, 0.93],
          [-2.1, 1.02],
          [-1.62, 1.06],
          [-0.86, 1.41],
          [-0.2, 1.465],
          [0.32, 1.41],
          [1.1, 1.01],
          [1.95, 0.88],
          [2.26, 0.74],
          [2.36, 0.52],
          [2.3, 0.27],
          [1.9, 0.2],
          [-1.9, 0.2],
        ],
        w: 0.9,
        belt: 0.95,
        roof: 1.46,
        tum: 0.19,
        ax: [1.41, -1.35],
        r: 0.325,
      },
      {
        p: [
          [-2.28, 0.42],
          [-2.36, 0.7],
          [-2.33, 1.08],
          [-2.1, 1.6],
          [-1.85, 1.7],
          [-0.3, 1.745],
          [0.28, 1.67],
          [0.98, 1.14],
          [1.98, 1.01],
          [2.28, 0.84],
          [2.36, 0.52],
          [2.3, 0.3],
          [1.9, 0.25],
          [-1.9, 0.25],
        ],
        w: 0.94,
        belt: 1.08,
        roof: 1.74,
        tum: 0.15,
        ax: [1.4, -1.32],
        r: 0.365,
      },
      {
        p: [
          [-2.8, 0.52],
          [-2.84, 1.06],
          [-0.8, 1.09],
          [-0.74, 1.76],
          [-0.45, 1.84],
          [0.42, 1.83],
          [1.12, 1.19],
          [2.45, 1.08],
          [2.76, 0.92],
          [2.84, 0.55],
          [2.74, 0.36],
          [2.2, 0.32],
          [-2.2, 0.34],
        ],
        w: 0.98,
        belt: 1.15,
        roof: 1.84,
        tum: 0.14,
        ax: [1.8, -1.7],
        r: 0.395,
      },
      {
        p: [
          [-2.5, 0.4],
          [-2.56, 1.1],
          [-2.52, 1.92],
          [-2.38, 2.02],
          [0.85, 2.03],
          [1.22, 1.93],
          [1.9, 1.2],
          [2.42, 1.0],
          [2.55, 0.62],
          [2.48, 0.32],
          [2.0, 0.27],
          [-2.1, 0.27],
        ],
        w: 0.97,
        belt: 1.18,
        roof: 2.03,
        tum: 0.08,
        ax: [1.66, -1.48],
        r: 0.345,
      },
    ]
    const poly = (p, x, y) => {
      let d = 1e9,
        s = 1
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const ex = p[j][0] - p[i][0],
          ey = p[j][1] - p[i][1],
          wx = x - p[i][0],
          wy = y - p[i][1]
        const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey))),
          bx = wx - ex * t,
          by = wy - ey * t
        d = Math.min(d, bx * bx + by * by)
        const a = y >= p[i][1],
          b = y < p[j][1],
          c = ex * wy > ey * wx
        if ((a && b && c) || (!a && !b && !c)) s = -s
      }
      return s * Math.sqrt(d)
    }
    const smax = (a, b, k) => {
      const h = Math.max(k - Math.abs(a - b), 0) / k
      return Math.max(a, b) + h * h * k * 0.25
    }
    for (let ty = 0; ty < T; ty++) {
      const v = V[ty],
        L = Math.abs(v.p[1][0])
      for (let j = 0; j < Y; j++)
        for (let i = 0; i < X; i++) {
          const x = ((i + 0.5) / X) * 6 - 3,
            y = ((j + 0.5) / Y) * 2.3 - 0.05
          const s = poly(v.p, x, y) + 0.035
          let hw =
            v.w *
            (1 -
              0.17 * Math.pow(Math.min(1.05, Math.abs(x) / L), 7) -
              0.05 * Math.pow(Math.min(1, Math.abs(x) / L), 2))
          hw -=
            y > v.belt
              ? v.tum * Math.min(1.1, (y - v.belt) / (v.roof - v.belt)) + 0.035
              : 0.05 * Math.pow(Math.max(0, (v.belt - 0.25 - y) / 0.6), 2)
          if (ty === 2 && x < -0.8 && y > 1.0) hw = v.w * 0.93
          for (let k = 0; k < Z; k++) {
            const w = ((k + 0.5) / Z) * 1.2
            let d = smax(s, w - hw, 0.14) - 0.012
            let wh = 1e9
            for (const a of v.ax) {
              const r = Math.hypot(x - a, y - v.r)
              d = Math.max(d, -Math.max(r - v.r - 0.055, v.w - 0.3 - w))
              wh = Math.min(wh, Math.max(r - v.r, Math.abs(w - (v.w - 0.14)) - 0.105))
            }
            d = Math.min(d, wh)
            const mx = ty === 2 ? 0.95 : ty === 3 ? 1.35 : 0.82
            const e = Math.hypot(
              (x - mx) / 0.1,
              (y - v.belt - 0.09) / 0.085,
              (w - v.w - 0.09) / 0.11,
            )
            d = Math.min(d, (e - 1) * 0.085)
            out[(ty * Z + k) * X * Y + j * X + i] = Math.max(-0.4, Math.min(0.6, d))
          }
        }
    }
    return { data: out, X, Y, Z: Z * T }
  }

  let gl,
    EXT = null,
    W = 848,
    H = 480,
    P = {},
    TX = {},
    ubo,
    vao,
    acc32 = true

  function program(vs, fs, name) {
    const mk = (t, s) => {
      const o = gl.createShader(t)
      gl.shaderSource(o, s)
      gl.compileShader(o)
      return o
    }
    const v = mk(gl.VERTEX_SHADER, vs),
      f = mk(gl.FRAGMENT_SHADER, fs),
      p = gl.createProgram()
    gl.attachShader(p, v)
    gl.attachShader(p, f)
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const e = [gl.getShaderInfoLog(v), gl.getShaderInfoLog(f), gl.getProgramInfoLog(p)].join('\n')
      console.error('shader ' + name + '\n' + e)
      throw new Error('shader ' + name + ': ' + e.slice(0, 400))
    }
    const u = {}
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS)
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i),
        k = a.name.replace('[0]', '')
      u[k] = gl.getUniformLocation(p, a.name)
    }
    const bi = gl.getUniformBlockIndex(p, 'Scene')
    if (bi !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, bi, 0)
    return { p, u }
  }
  function tex(w, h, ifmt, filter, levels = 1) {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texStorage2D(gl.TEXTURE_2D, levels, ifmt, w, h)
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter,
    )
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    t.w = w
    t.h = h
    return t
  }
  function fbo(...ts) {
    const f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    ts.forEach((t, i) =>
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0),
    )
    gl.drawBuffers(ts.map((_, i) => gl.COLOR_ATTACHMENT0 + i))
    f.w = ts[0].w
    f.h = ts[0].h
    f.t = ts
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('framebuffer incomplete')
    return f
  }
  let cur = null
  function use(pr) {
    cur = pr
    gl.useProgram(pr.p)
    pr.unit = 0
  }
  function T2(name, t, target = gl.TEXTURE_2D) {
    const l = cur.u[name]
    if (l === undefined) return
    gl.activeTexture(gl.TEXTURE0 + cur.unit)
    gl.bindTexture(target, t)
    gl.uniform1i(l, cur.unit++)
  }
  const U1 = (n, x) => {
      const l = cur.u[n]
      if (l !== undefined) gl.uniform1f(l, x)
    },
    Ui = (n, x) => {
      const l = cur.u[n]
      if (l !== undefined) gl.uniform1i(l, x)
    },
    U2 = (n, x, y) => {
      const l = cur.u[n]
      if (l !== undefined) gl.uniform2f(l, x, y)
    },
    U3 = (n, a) => {
      const l = cur.u[n]
      if (l !== undefined) gl.uniform3f(l, a[0], a[1], a[2])
    },
    U4 = (n, a) => {
      const l = cur.u[n]
      if (l !== undefined) gl.uniform4fv(l, a)
    }
  function draw(f) {
    if (f) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f)
      gl.viewport(0, 0, f.w, f.h)
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  // camera frame
  const cam = (() => {
    const s = Math.sin(YAW),
      c = Math.cos(YAW),
      sp = Math.sin(PITCH),
      cp = Math.cos(PITCH)
    const F = [s * cp, sp, c * cp],
      R = [c, 0, -s],
      Up = [-s * sp, cp, -c * sp]
    const cr = Math.cos(ROLL),
      sr = Math.sin(ROLL)
    return { F, R: R.map((v, i) => v * cr + Up[i] * sr), U: Up.map((v, i) => v * cr - R[i] * sr) }
  })()
  const LENSY = Math.tan(VFOV / 2 / LENS_K)
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  function project(p) {
    const d = p.map((v, i) => v - CAMPOS[i]),
      l = Math.hypot(...d),
      n = d.map((v) => v / l),
      c = dot(n, cam.F),
      x = dot(n, cam.R),
      y = dot(n, cam.U),
      s = Math.hypot(x, y),
      r = Math.tan(Math.min(Math.atan2(s, c), 2) / LENS_K) / LENSY
    return {
      x: ((((x / s) * r) / FEED_ASPECT) * 0.5 + 0.5) * W,
      y: ((y / s) * r * 0.5 + 0.5) * H,
      d: l,
      front: c > 0.1,
      dir: n,
    }
  }
  function sceneU() {
    U3('uF', cam.F)
    U3('uR', cam.R)
    U3('uU', cam.U)
    U2('uRes', W, H)
    U2('uLens', FEED_ASPECT, LENSY)
    T2('uNoise', TX.noise)
    T2('uCar', TX.car, gl.TEXTURE_3D)
  }

  /* ---- occlusion test on the CPU, for lamps of moving vehicles ---- */
  function visible(a, b) {
    const d = b.map((v, i) => v - a[i])
    const L = Math.hypot(...d)
    for (const B of boxes) {
      const o = a.map((v, i) => v - B[i])
      let tn = 0,
        tf = 0.995
      for (let i = 0; i < 3 && tn <= tf; i++) {
        const h = B[4 + i]
        if (Math.abs(d[i]) < 1e-9) {
          if (Math.abs(o[i]) > h) {
            tn = 2
          }
          continue
        }
        let p = (-h - o[i]) / d[i],
          q = (h - o[i]) / d[i]
        if (p > q) [p, q] = [q, p]
        tn = Math.max(tn, p)
        tf = Math.min(tf, q)
      }
      if (tn <= tf) return 0
    }
    for (const C of cyls) {
      const ox = a[0] - C[0],
        oz = a[2] - C[2],
        A = d[0] * d[0] + d[2] * d[2],
        b2 = ox * d[0] + oz * d[2],
        c = ox * ox + oz * oz - C[3] * C[3],
        h = b2 * b2 - A * c
      if (h < 0) continue
      const t = (-b2 - Math.sqrt(h)) / A
      if (t < 0 || t > 0.995) continue
      const y = a[1] + d[1] * t
      if (y > C[1] && y < C[1] + C[4]) return 0
    }
    let T = 1
    for (const F of leaf) {
      const o = [0, 1, 2].map((i) => (a[i] - F[i]) / F[4 + i]),
        e = [0, 1, 2].map((i) => d[i] / F[4 + i])
      let t0, t1
      if (F[7]) {
        t0 = 0
        t1 = 0.995
        for (let i = 0; i < 3; i++) {
          let p = (-1 - o[i]) / e[i],
            q = (1 - o[i]) / e[i]
          if (p > q) [p, q] = [q, p]
          t0 = Math.max(t0, p)
          t1 = Math.min(t1, q)
        }
      } else {
        const A = dot(e, e),
          B2 = dot(o, e),
          c = dot(o, o) - 1,
          h = B2 * B2 - A * c
        if (h < 0) continue
        t0 = (-B2 - Math.sqrt(h)) / A
        t1 = (-B2 + Math.sqrt(h)) / A
        t0 = Math.max(t0, 0)
        t1 = Math.min(t1, 0.995)
      }
      if (t1 > t0) T *= Math.exp(-(t1 - t0) * L * 1.3)
    }
    return T
  }

  /* ------------------------------------------------------------------ simulation */
  const rand = (a, b) => a + Math.random() * (b - a),
    pick = (a) => a[(Math.random() * a.length) | 0],
    clamp = (x, a, b) => Math.max(a, Math.min(b, x))
  const paints = [
    [0.045, 0.045, 0.05],
    [0.1, 0.1, 0.105],
    [0.025, 0.035, 0.06],
    [0.07, 0.013, 0.013],
    [0.075, 0.07, 0.06],
    [0.018, 0.018, 0.02],
    [0.05, 0.055, 0.05],
  ]
  // polyline with filleted corners, sampled every ~0.25 m; heading smoothed so steering is gradual
  function path(pts, rad) {
    const o = []
    const push = (x, z) => {
      const l = o[o.length - 1]
      if (!l || Math.hypot(x - l[0], z - l[1]) > 0.02) o.push([x, z])
    }
    const line = (a, b) => {
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25))
      for (let i = 0; i <= n; i++)
        push(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)
    }
    let prev = pts[0]
    for (let i = 1; i < pts.length; i++) {
      if (i === pts.length - 1) {
        line(prev, pts[i])
        break
      }
      const A = prev,
        B = pts[i],
        C = pts[i + 1],
        u = [A[0] - B[0], A[1] - B[1]],
        v = [C[0] - B[0], C[1] - B[1]],
        lu = Math.hypot(...u),
        lv = Math.hypot(...v)
      u[0] /= lu
      u[1] /= lu
      v[0] /= lv
      v[1] /= lv
      const ang = Math.acos(clamp(u[0] * v[0] + u[1] * v[1], -1, 1)),
        t = Math.min(rad / Math.tan(ang / 2), lu * 0.95, lv * 0.95),
        r = t * Math.tan(ang / 2),
        p0 = [B[0] + u[0] * t, B[1] + u[1] * t],
        p1 = [B[0] + v[0] * t, B[1] + v[1] * t]
      line(A, p0)
      const bis = [u[0] + v[0], u[1] + v[1]],
        bl = Math.hypot(...bis),
        cd = r / Math.sin(ang / 2),
        c = [B[0] + (bis[0] / bl) * cd, B[1] + (bis[1] / bl) * cd]
      let a0 = Math.atan2(p0[1] - c[1], p0[0] - c[0]),
        a1 = Math.atan2(p1[1] - c[1], p1[0] - c[0])
      while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI
      while (a1 - a0 < -Math.PI) a1 += 2 * Math.PI
      const n = Math.ceil((Math.abs(a1 - a0) * r) / 0.25)
      for (let k = 1; k <= n; k++) {
        const a = a0 + ((a1 - a0) * k) / n
        push(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r)
      }
      prev = p1
    }
    const s = [0],
      h = []
    for (let i = 1; i < o.length; i++)
      s.push(s[i - 1] + Math.hypot(o[i][0] - o[i - 1][0], o[i][1] - o[i - 1][1]))
    for (let i = 0; i < o.length; i++) {
      const a = o[Math.max(0, i - 1)],
        b = o[Math.min(o.length - 1, i + 1)]
      h.push(Math.atan2(b[0] - a[0], b[1] - a[1]))
    }
    for (let i = 1; i < h.length; i++) {
      while (h[i] - h[i - 1] > Math.PI) h[i] -= 2 * Math.PI
      while (h[i] - h[i - 1] < -Math.PI) h[i] += 2 * Math.PI
    }
    let hs = h
    for (let k = 0; k < 2; k++) {
      hs = hs.map((_, i) => {
        let q = 0,
          w = 0
        for (let j = -5; j <= 5; j++) {
          const m = clamp(i + j, 0, hs.length - 1)
          q += hs[m]
          w++
        }
        return q / w
      })
    }
    return { pts: o, s, h: hs, len: s[s.length - 1] }
  }
  function at(p, s) {
    s = clamp(s, 0, p.len)
    let a = 0,
      b = p.s.length - 1
    while (b - a > 1) {
      const m = (a + b) >> 1
      if (p.s[m] <= s) a = m
      else b = m
    }
    const f = (s - p.s[a]) / Math.max(1e-6, p.s[b] - p.s[a])
    const L = (u, v) => u + (v - u) * f
    return {
      x: L(p.pts[a][0], p.pts[b][0]),
      z: L(p.pts[a][1], p.pts[b][1]),
      h: L(p.h[a], p.h[b]),
      k: (p.h[b] - p.h[a]) / Math.max(1e-6, p.s[b] - p.s[a]),
    }
  }

  const sim = {
    t: 0,
    w: [1, 1, 1],
    cars: [],
    flick: null,
    wind: [0.3, 0.15],
    gust: 0,
    gustT: 0,
    debris: [],
    drops: [],
    next: {},
    ex: 1,
    drift: rand(0, 99),
  }
  const WHEEL = [1.38, 1.36, 1.75, 1.57]
  function addCar(legs, type, o = {}) {
    sim.cars.push({
      legs,
      leg: 0,
      s: 0,
      v: o.v || 0,
      type,
      paint: pick(paints),
      head: o.head ?? 1,
      brake: 0,
      wait: 0,
      phase: rand(0, 9),
      lot: !!o.lot,
      x: 0,
      z: 0,
      fx: 0,
      fz: 1,
      tail: 0.25,
    })
  }
  function evPass() {
    const r = Math.random() < 0.5,
      z = r ? 72.2 : 76.0,
      a = r ? -75 : 170,
      b = r ? 170 : -75,
      v = rand(10.5, 15)
    const go = () =>
      addCar(
        [
          {
            p: path(
              [
                [a, z],
                [b, z],
              ],
              1,
            ),
            dir: 1,
            v,
          },
        ],
        pick([0, 0, 1, 1, 2, 3]),
        { v },
      )
    go()
    if (Math.random() < 0.16)
      setTimeout(
        () => {
          if (sim.cars.length < 3) go()
        },
        rand(1800, 3600),
      )
  }
  const lotBusy = () => sim.cars.some((c) => c.lot)
  function evThrough() {
    if (lotBusy() || sim.cars.length > 1) return false
    const w = Math.random() < 0.5
    const sx = w ? -70 : 165,
      z = w ? 72.2 : 76,
      far = Math.random() < 0.35,
      xi = 28.4,
      xo = 30.6,
      ai = far ? 46.8 : xi,
      ao = far ? 48.8 : xo,
      ex = Math.random() < 0.5
    const pts = [
        [sx, z],
        [xi, z],
      ],
      out = [[ao, -26]]
    if (far) {
      pts.push([xi, 58.6], [ai, 58.6])
      out.push([ao, 60.6], [xo, 60.6])
    }
    pts.push([ai, -26])
    out.push([xo, ex ? 72.2 : 76], [ex ? 165 : -70, ex ? 72.2 : 76])
    addCar(
      [
        { p: path(pts, 6.2), dir: 1, v: rand(4.2, 5.6), fast: 11 },
        { p: path(out, 6.2), dir: 1, v: rand(4.2, 5.4), fast: 10, delay: rand(12, 45) },
      ],
      pick([0, 1, 1, 2]),
      { v: 10, lot: true },
    )
    return true
  }
  function evIdle() {
    if (lotBusy() || sim.cars.length > 1) return false
    const w = Math.random() < 0.5,
      sx = w ? -70 : 165,
      z = w ? 72.2 : 76,
      zc = 2.7 * pick([12, 13, 14]) + 1.35
    const xs = 34.6
    const a = path(
        [
          [sx, z],
          [28.9, z],
          [28.9, zc],
          [xs, zc],
        ],
        4.4,
      ),
      b = path(
        [
          [xs, zc],
          [29.6, zc],
          [29.6, zc - 7.5],
        ],
        4.2,
      ),
      ex = Math.random() < 0.5,
      c = path(
        [
          [29.6, zc - 7.5],
          [29.6, ex ? 72.2 : 76],
          [ex ? 165 : -70, ex ? 72.2 : 76],
        ],
        6.2,
      )
    addCar(
      [
        { p: a, dir: 1, v: 4.6, fast: 11, stop: 1 },
        { p: b, dir: -1, v: 1.3, stop: 1, delay: rand(22, 70) },
        { p: c, dir: 1, v: 4.6, fast: 10, delay: 1.4 },
      ],
      pick([0, 1]),
      { v: 10, lot: true },
    )
    return true
  }
  function evFlicker() {
    const g = Math.random() < 0.5 ? 1 : 2,
      n = []
    let t = 0
    const N = rand(4, 13) | 0
    for (let i = 0; i < N; i++) {
      n.push([t, Math.random() < 0.55 ? rand(0.03, 0.35) : rand(0.55, 0.95)])
      t += Math.random() < 0.7 ? rand(0.05, 0.16) : rand(0.25, 0.9)
    }
    sim.flick = { g, seq: n, t: 0, end: t, back: rand(0.3, 1.8) }
  }
  function evGust() {
    sim.gustT = rand(3.5, 8)
    const d = sim.debris[(Math.random() * 2) | 0]
    d.live = true
    if (d.x < 3 || d.x > 22 || d.z < 4 || d.z > 40 || d.p.dist > 26) {
      d.x = rand(5, 9)
      d.z = rand(7, 13)
    }
  }
  function resetNext(k) {
    const r = { pass: [45, 230], lot: [420, 1150], flicker: [280, 900], gust: [90, 320] }[k]
    sim.next[k] = sim.t + rand(...r)
  }
  for (let i = 0; i < 2; i++) {
    const d = {
      x: i ? rand(5, 11) : rand(7, 12),
      y: 0.02,
      z: i ? rand(10, 18) : rand(9, 15),
      vx: 0,
      vz: 0,
      vy: 0,
      n: [rand(-0.15, 0.15), 1, rand(-0.15, 0.15)],
      r: rand(0, 6),
      sp: 0,
      size: i ? 0.055 : 0.115,
      live: true,
    }
    d.p = project([d.x, 0.02, d.z])
    d.p.dist = d.p.d
    sim.debris.push(d)
  }
  ;['pass', 'lot', 'flicker', 'gust'].forEach(resetNext)
  sim.next.pass = rand(20, 70)
  sim.next.lot = rand(150, 420)

  function newDrop(first) {
    const big = Math.random() < 0.22
    return {
      x: Math.random(),
      y: Math.pow(Math.random(), 0.8),
      r: big ? rand(38, 62) : rand(16, 34),
      a: 0,
      ta: rand(0.14, 0.42),
      life: rand(60, 320),
      age: first ? rand(5, 60) : 0,
      slide: 0,
    }
  }
  for (let i = 0; i < 7; i++) {
    const d = newDrop(true)
    d.a = d.ta
    sim.drops.push(d)
  }

  function stepCar(c, dt) {
    const L = c.legs[c.leg]
    if (!L) return false
    if (L.delay > 0) {
      L.delay -= dt
      c.v = 0
      c.brake += ((L.delay < 0.9 ? 1 : 0) - c.brake) * Math.min(1, dt * 9)
    } else {
      const p = L.p,
        rem = p.len - c.s
      const on = at(p, c.s)
      let vt = on.z > 69 || (at(p, c.s + 3).z > 69 && L.dir > 0) ? L.fast || L.v : L.v
      for (let q = 0; q < 16; q += 1.5) {
        const k = Math.abs(at(p, c.s + q).k),
          vk = Math.sqrt(1.7 / Math.max(k, 1e-3))
        vt = Math.min(vt, Math.sqrt(vk * vk + 2 * 1.15 * Math.max(0, q - 1)))
      }
      if (L.stop) vt = Math.min(vt, Math.sqrt(Math.max(0.03, 2 * 1.0 * rem)))
      const dv = clamp(vt - c.v, -2.0 * dt, 1.15 * dt)
      c.v += dv
      c.brake += ((dv < -0.35 * dt || (L.stop && rem < 2) ? 1 : 0) - c.brake) * Math.min(1, dt * 8)
      c.s += c.v * dt
      if (c.s >= p.len - 0.03) {
        if (++c.leg >= c.legs.length) return false
        c.s = 0
        if (L.stop) c.v = 0
      }
    }
    const N = c.legs[c.leg],
      q = at(N.p, c.s),
      h = q.h + (N.dir < 0 ? Math.PI : 0)
    c.fx = Math.sin(h)
    c.fz = Math.cos(h)
    const wb = WHEEL[c.type]
    c.x = q.x + c.fx * wb
    c.z = q.z + c.fz * wb
    c.pitch =
      (-0.006 +
        0.0035 * Math.sin(sim.t * 5.1 + c.phase) +
        0.0025 * Math.sin(sim.t * 11.3 + c.phase * 2)) *
        clamp(c.v / 4, 0, 1) -
      0.004
    c.tail = 0.16 + 0.95 * c.brake
    return true
  }

  function step(dt) {
    sim.t += dt
    const t = sim.t
    for (const k in sim.next)
      if (t > sim.next[k]) {
        if (k === 'pass' && sim.cars.length < 2) evPass()
        if (k === 'lot' && !(Math.random() < 0.6 ? evThrough() : evIdle())) {
          sim.next.lot = t + 20
          continue
        }
        if (k === 'flicker' && !sim.flick) evFlicker()
        if (k === 'gust') evGust()
        resetNext(k)
      }
    // lamps: imperceptible supply wander plus the occasional failing ballast
    const wob = (i) => 1 + 0.006 * Math.sin(t * 0.7 + i * 2) + 0.004 * Math.sin(t * 2.3 + i * 5)
    sim.w = [wob(0), wob(1), wob(2)]
    if (sim.flick) {
      const f = sim.flick
      f.t += dt
      let v = 1
      if (f.t < f.end) {
        for (const [a, b] of f.seq) if (f.t >= a) v = b
      } else {
        const q = (f.t - f.end) / f.back
        v = 0.72 + 0.28 * Math.min(1, q)
        if (q >= 1) sim.flick = null
      }
      sim.w[f.g] *= v
    }
    // wind
    sim.gustT -= dt
    sim.gust += ((sim.gustT > 0 ? 1 : 0) - sim.gust) * dt * 0.8
    const g =
      0.45 + 0.55 * Math.sin(t * 0.113 + sim.drift) * Math.sin(t * 0.047 + 1.3) + sim.gust * 1.9
    sim.blow = 0.5 + 0.6 * Math.max(0, g)
    const dirw = 0.5 + 0.35 * Math.sin(t * 0.021 + sim.drift)
    const sp = 0.55 + 1.05 * Math.max(0, g) + 0.25 * Math.sin(t * 1.9) * sim.gust
    sim.wind = [Math.cos(dirw) * sp, Math.sin(dirw) * sp]
    for (const d of sim.debris) {
      const push =
        sim.gust > 0.35 && d.live
          ? Math.max(0, sim.gust - 0.3) * (1 + 0.8 * Math.sin(t * 2.7 + d.r))
          : 0
      d.vx += (sim.wind[0] * 1.0 * push - d.vx * (push > 0.05 ? 0.9 : 3.2)) * dt
      d.vz += (sim.wind[1] * 1.0 * push - d.vz * (push > 0.05 ? 0.9 : 3.2)) * dt
      const s = Math.hypot(d.vx, d.vz)
      if (s < 0.03) {
        d.vx = d.vz = 0
      }
      if (s > 0.4 && d.y < 0.03 && Math.random() < dt * 2.2) d.vy = rand(0.3, 0.9)
      d.vy -= 3.6 * dt
      d.y += d.vy * dt
      if (d.y < 0.02) {
        d.y = 0.02
        d.vy = 0
      }
      d.x += d.vx * dt
      d.z += d.vz * dt
      d.r += s * 2.6 * dt
      if (s > 0.15) {
        d.sp += s * 7 * dt
        d.n = [
          Math.sin(d.sp) * 0.75,
          0.5 + 0.5 * Math.abs(Math.cos(d.sp * 0.7)),
          Math.cos(d.sp * 1.1) * 0.75,
        ]
      } else {
        d.n[0] *= 1 - 2 * dt
        d.n[2] *= 1 - 2 * dt
      }
      d.p = project([d.x, d.y, d.z])
      d.p.dist = d.p.d
    }
    sim.cars = sim.cars.filter((c) => stepCar(c, dt))
    // moisture on the housing window
    if (sim.drops.length < 12 && Math.random() < dt / 38) sim.drops.push(newDrop(false))
    for (const d of sim.drops) {
      d.age += dt
      const out = d.age > d.life
      d.a += ((out ? 0 : d.ta) - d.a) * Math.min(1, dt * (out ? 0.12 : 5))
      if (d.r > 40 && !d.slide && Math.random() < dt / 240) d.slide = 0.001
      if (d.slide) {
        d.slide = Math.min(0.1, d.slide + dt * 0.03)
        d.y -= d.slide * dt * (0.6 + 0.6 * Math.sin(d.age * 3))
        d.x += Math.sin(d.age * 1.7) * 0.002 * dt
        d.r *= 1 - 0.05 * dt
      }
    }
    sim.drops = sim.drops.filter((d) => d.y > -0.12 && !(d.age > d.life && d.a < 0.01))
  }

  let view = { crop: [0, 0, 1, 1] }
  /* ------------------------------------------------------------------ GL setup */
  let bake,
    FB = {},
    frameNo = 0,
    ready = false,
    first = true
  function setup() {
    gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    })
    if (!gl) {
      fail('This simulated feed needs WebGL 2, which this browser does not provide.')
      return false
    }
    EXT = gl.getExtension('EXT_color_buffer_float')
    acc32 = !!EXT
    if (!EXT && !gl.getExtension('EXT_color_buffer_half_float')) {
      fail(
        'This simulated feed needs floating point render targets, which this device does not provide.',
      )
      return false
    }
    const rw = +QS.get('w')
    if (rw >= 320 && rw <= 1280) {
      W = Math.round(rw / 16) * 16
      H = Math.round(W / FEED_ASPECT / 16) * 16
    }
    vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.disable(gl.DEPTH_TEST)
    P = {
      bake: program(QUAD_VS, BAKE_FS, 'bake'),
      gbuf: program(QUAD_VS, GBUF_FS, 'gbuf'),
      comp: program(QUAD_VS, COMP_FS, 'comp'),
      rain: program(RAIN_VS, RAIN_FS, 'rain'),
      copy: program(QUAD_VS, COPY_FS, 'copy'),
      glint: program(QUAD_VS, GLINT_FS, 'glint'),
      down: program(QUAD_VS, DOWN_FS, 'down'),
      up: program(QUAD_VS, UP_FS, 'up'),
      sensor: program(QUAD_VS, SENSOR_FS, 'sensor'),
      ycc: program(QUAD_VS, YCC_FS, 'ycc'),
      dct: program(QUAD_VS, DCT_FS, 'dct'),
      show: program(QUAD_VS, SHOW_FS, 'show'),
    }
    sceneFloats.length = 0
    ;[boxes, cyls, leaf, lights, cars].forEach(pad4)
    ubo = gl.createBuffer()
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo)
    gl.bufferData(gl.UNIFORM_BUFFER, new Float32Array(sceneFloats), gl.STATIC_DRAW)
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo)
    // noise lattice (seeded, so the lot itself is the same place every visit)
    {
      let s = 20431
      const r = () => {
        s = (s + 0x6d2b79f5) | 0
        let t = Math.imul(s ^ (s >>> 15), 1 | s)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
      const n = 256,
        d = new Uint8Array(n * n * 4)
      for (let i = 0; i < n * n; i++) {
        d[i * 4] = r() * 256
        d[i * 4 + 2] = r() * 256
        d[i * 4 + 3] = r() * 256
      }
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++)
          d[(y * n + x) * 4 + 1] = d[(((y + 17) & 255) * n + ((x + 37) & 255)) * 4]
      TX.noise = tex(n, n, gl.RGBA8, gl.NEAREST)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, d)
    }
    {
      const c = buildCars(),
        t = (TX.car = gl.createTexture())
      gl.bindTexture(gl.TEXTURE_3D, t)
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.R16F, c.X, c.Y, c.Z, 0, gl.RED, gl.FLOAT, c.data)
      for (const [k, v] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE],
      ])
        gl.texParameteri(gl.TEXTURE_3D, k, v)
    }
    targets()
    if (!QS.has('w')) {
      const px = new Float32Array(4),
        fin = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px)
      bakeOne(bake.base, 0)
      fin()
      const t0 = performance.now()
      bakeOne(bake.base, 0)
      fin()
      if (performance.now() - t0 > 260) {
        for (const k in FB) delete FB[k]
        W = 640
        H = 368
        targets()
      }
    }
    return true
  }
  function targets() {
    const A = acc32 ? gl.RGBA32F : gl.RGBA16F,
      F = gl.RGBA16F,
      L = gl.LINEAR,
      N = gl.NEAREST
    const trio = (f, flt, l) => [0, 1, 2].map(() => tex(W, H, f, flt, l))
    const mkAcc = () => ({ n: 0, i: 0, f: [fbo(...trio(A, N)), fbo(...trio(A, N))] })
    bake = {
      base: mkAcc(),
      mir: mkAcc(),
      max: acc32 ? 560 : 200,
      batch: 1,
      fence: null,
      seed: 1,
      rb: trio(F, L, 4),
      rm: trio(F, L, 5),
      dirty: 0,
    }
    bake.rbf = bake.rb.map((t) => fbo(t))
    bake.rmf = bake.rm.map((t) => fbo(t))
    FB.g = fbo(...trio(F, N))
    FB.hdrC = tex(W, H, F, L)
    FB.z = tex(W, H, F, N)
    FB.comp = fbo(FB.hdrC, FB.z)
    FB.hdr = fbo(FB.hdrC)
    FB.down = []
    FB.up = []
    let w = W,
      h = H
    for (let i = 0; i < 6; i++) {
      w = Math.max(2, w >> 1)
      h = Math.max(2, h >> 1)
      FB.down.push(fbo(tex(w, h, F, L)))
      FB.up.push(fbo(tex(w, h, F, L)))
    }
    FB.sen = [fbo(tex(W, H, F, L)), fbo(tex(W, H, F, L))]
    FB.y = fbo(tex(W, H, F, N))
    const cw = W >> 1,
      ch = H >> 1
    FB.c = fbo(tex(cw, ch, F, N))
    FB.dy = [0, 1, 2].map(() => fbo(tex(W, H, F, N)))
    FB.dc = [0, 1, 2].map(() => fbo(tex(cw, ch, F, N)))
    FB.ry = [0, 1].map(() => fbo(tex(W, H, F, N)))
    FB.rc = [0, 1].map(() => fbo(tex(cw, ch, F, L)))
    first = true
    ready = false
    use(P.gbuf)
    sceneU()
    draw(FB.g)
  }

  /* ---- progressive bake, throttled by GPU fences so playback never stalls ---- */
  function bakeOne(a, mirror) {
    use(P.bake)
    sceneU()
    const s = a.f[a.i],
      d = a.f[a.i ^ 1]
    T2('uP0', s.t[0])
    T2('uP1', s.t[1])
    T2('uP2', s.t[2])
    U1('uN', a.n)
    U1('uBn', a.n & 1 ? 0 : 2)
    Ui('uMirror', mirror)
    gl.uniform1ui(P.bake.u.uSeed, bake.seed++)
    draw(d)
    a.i ^= 1
    a.n++
  }
  function resolve() {
    for (const [a, f, t] of [
      [bake.base, bake.rbf, bake.rb],
      [bake.mir, bake.rmf, bake.rm],
    ])
      for (let i = 0; i < 3; i++) {
        use(P.copy)
        T2('uA', a.f[a.i].t[i])
        draw(f[i])
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, t[i])
        gl.generateMipmap(gl.TEXTURE_2D)
      }
  }
  let bakeT0 = 0
  function bakeStep(slot) {
    if (bake.base.n >= bake.max && !bake.fence) return
    if (bake.fence) {
      const s = gl.clientWaitSync(bake.fence, 0, 0)
      if (s === gl.TIMEOUT_EXPIRED) return
      gl.deleteSync(bake.fence)
      bake.fence = null
      const ms = performance.now() - bakeT0
      const goal = ready ? 22 : 45
      if (ms < goal * 0.6) bake.batch = Math.min(ready ? 6 : 16, bake.batch + 1)
      else if (ms > goal * 1.3) bake.batch = Math.max(1, bake.batch - 1)
    }
    if ((ready && !slot) || bake.base.n >= bake.max) return // once live, refine only in the gap after a video frame
    bakeT0 = performance.now()
    for (let i = 0; i < bake.batch; i++) {
      bakeOne(bake.base, 0)
      if (bake.mir.n < bake.base.n * 0.6) bakeOne(bake.mir, 1)
    }
    bake.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
    const n = bake.base.n
    if (!ready && n >= 40) {
      resolve()
      bake.dirty = n
      ready = true
      first = true
    } else if (ready && n > bake.dirty * 1.35) {
      resolve()
      bake.dirty = n
    }
    if (n >= bake.max) resolve()
  }

  /* ---- one video frame ---- */
  let sIdx = 0,
    rIdx = 0,
    gop = 0
  function beamI(d, fx, fz, pitch) {
    const f = d[0] * fx + d[2] * fz
    if (f <= 0) return 0
    const az = Math.atan2(d[0] * fz - d[2] * fx, f),
      el = Math.atan2(d[1], Math.hypot(d[0], d[2])) - pitch
    const g = (x, s) => Math.exp(-(x / s) * (x / s))
    const hh = 0.5 * g(az, 0.46) + g(az, 0.17),
      v =
        el < -0.012 ? g(el + 0.03, 0.12) + 0.13 * Math.exp(el * 3) : Math.exp(-(el + 0.012) / 0.01)
    return 270 * hh * v + 3.2 * g(az, 0.8) * Math.exp(-Math.abs(el) / 0.22)
  }
  function render() {
    const seed = (Math.random() * 65536) | 0,
      t = sim.t % 4096
    frameNo++
    if (ready) {
      const ca = new Float32Array(12),
        cb = new Float32Array(12),
        cc = new Float32Array(12),
        sa = new Float32Array(48),
        sb = new Float32Array(48)
      let ns = 0,
        glare = 0
      const nc = Math.min(3, sim.cars.length)
      const EXT_X = [2.36, 2.36, 2.84, 2.55]
      const omega = Math.pow(VFOV / H, 2)
      for (let i = 0; i < nc; i++) {
        const c = sim.cars[i]
        ca.set([c.x, c.z, c.fx, c.fz], i * 4)
        cb.set([c.type, c.head, c.tail, c.pitch || 0], i * 4)
        cc.set([...c.paint, c.v * (c.legs[c.leg]?.dir ?? 1)], i * 4)
        for (const e of [1, -1])
          for (const s of [0.62, -0.62]) {
            if (ns >= 12) break
            const f = e > 0 ? EXT_X[c.type] + 0.05 : -EXT_X[c.type] - 0.05,
              hy = e > 0 ? (c.type ? 0.78 : 0.66) : 0.84,
              p = [c.x + c.fx * f + c.fz * s, hy, c.z + c.fz * f - c.fx * s],
              q = project(p)
            if (!q.front || q.x < -40 || q.x > W + 40) continue
            const to = q.dir.map((v) => -v)
            let I
            if (e > 0)
              I =
                beamI(to, c.fx, c.fz, c.pitch || 0) * c.head +
                0.25 * Math.max(0, to[0] * c.fx + to[2] * c.fz) * c.head
            else I = 2.1 * Math.max(0, -(to[0] * c.fx + to[2] * c.fz)) * c.tail
            if (I < 0.002) continue
            let vis = 0
            for (let k = 0; k < 4; k++)
              vis +=
                visible(CAMPOS, [
                  p[0] + rand(-0.12, 0.12),
                  p[1] + rand(-0.08, 0.08),
                  p[2] + rand(-0.12, 0.12),
                ]) / 4
            if (vis <= 0) continue
            const sg = 1.15,
              flux = ((I / (q.d * q.d)) * Math.exp(-0.0062 * q.d) * vis) / omega / (6.283 * sg * sg)
            sa.set([q.x, q.y, sg, 0], ns * 4)
            const col = e > 0 ? [1, 0.92, 0.76] : [1, 0.035, 0.015]
            sb.set([flux * col[0], flux * col[1], flux * col[2], 0], ns * 4)
            if (e > 0) glare += (I / (q.d * q.d)) * vis
            ns++
          }
      }
      sim.ex += (1 / (1 + glare * 7) - sim.ex) * 0.12
      use(P.comp)
      sceneU()
      ;['uB0', 'uB1', 'uB2'].forEach((n, i) => T2(n, bake.rb[i]))
      ;['uM0', 'uM1', 'uM2'].forEach((n, i) => T2(n, bake.rm[i]))
      ;['uGA', 'uGB', 'uGC'].forEach((n, i) => T2(n, FB.g.t[i]))
      U3('uW', sim.w)
      U1('uT', t)
      U1('uSeedF', seed)
      U1('uBlow', sim.blow)
      U2('uWind', ...sim.wind)
      Ui('uNC', nc)
      U4('uCA', ca)
      U4('uCB', cb)
      U4('uCC', cc)
      Ui('uNSp', ns)
      U4('uSA', sa)
      U4('uSB', sb)
      U4(
        'uDA',
        new Float32Array(sim.debris.flatMap((d) => [d.x, d.y + d.size * 0.35, d.z, d.size])),
      )
      U4(
        'uDB',
        new Float32Array(
          sim.debris.flatMap((d) => {
            const l = Math.hypot(...d.n)
            return [...d.n.map((v) => v / l), d.r]
          }),
        ),
      )
      draw(FB.comp)
      // rain
      use(P.rain)
      sceneU()
      T2('uZ', FB.z)
      U3('uW', sim.w)
      U1('uT', t)
      U1('uExp', 1 / 32)
      U1('uAmt', 0.62 + 0.22 * Math.sin(sim.t * 0.031 + sim.drift))
      U2('uWind', ...sim.wind)
      Ui('uNC', nc)
      U4('uCA', ca)
      U4('uCB', cb)
      U4('uCC', cc)
      gl.bindFramebuffer(gl.FRAMEBUFFER, FB.hdr)
      gl.viewport(0, 0, W, H)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, 900 * 5 + 900 + 260)
      use(P.glint)
      T2('uA', FB.z)
      draw(FB.hdr)
      gl.disable(gl.BLEND)
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, FB.hdr)
      gl.clearColor(0, 0, 0, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
    // glare pyramid
    let src = FB.hdrC
    for (let i = 0; i < 6; i++) {
      use(P.down)
      T2('uA', src)
      U2('uPx', 1 / src.w, 1 / src.h)
      U1('uClamp', i ? 1e4 : 34)
      draw(FB.down[i])
      src = FB.down[i].t[0]
    }
    const mixes = [0, 0.95, 1.0, 1.05, 1.0, 0.85]
    for (let i = 4; i >= 0; i--) {
      use(P.up)
      T2('uA', i === 4 ? FB.down[5].t[0] : FB.up[i + 1].t[0])
      T2('uB', FB.down[i].t[0])
      U2('uPx', 1 / FB.up[i].w, 1 / FB.up[i].h)
      U1('uMix', mixes[i + 1])
      draw(FB.up[i])
    }
    // sensor
    const dr = new Float32Array(56)
    sim.drops.slice(0, 14).forEach((d, i) => dr.set([d.x * W, d.y * H, d.r, d.a], i * 4))
    use(P.sensor)
    T2('uH', FB.hdrC)
    T2('uBl', FB.up[0].t[0])
    T2('uB2', FB.down[4].t[0])
    T2('uPrev', FB.sen[sIdx].t[0])
    U2('uRes', W, H)
    U1('uEx', CFG.ex * sim.ex)
    U1('uGain', CFG.glare)
    U1('uSd', seed)
    U1('uNs', CFG.noise)
    U1('uFirst', first ? 1 : 0)
    U1('uFade', ready ? 1 : 0)
    U4('uDr', dr)
    sIdx ^= 1
    draw(FB.sen[sIdx])
    // encode + decode
    for (const [f, c] of [
      [FB.y, 0],
      [FB.c, 1],
    ]) {
      use(P.ycc)
      T2('uA', FB.sen[sIdx].t[0])
      U2('uRes', W, H)
      Ui('uC', c)
      draw(f)
    }
    const intra = first || ++gop >= 50
    if (intra) gop = 0
    for (const [inp, d, r, q] of [
      [FB.y, FB.dy, FB.ry, CFG.qy],
      [FB.c, FB.dc, FB.rc, CFG.qc],
    ]) {
      let a = inp.t[0]
      for (let s = 0; s < 4; s++) {
        use(P.dct)
        T2('uA', a)
        T2('uP', r[rIdx].t[0])
        Ui('uS', s)
        U1('uI', intra ? 1 : 0)
        U1('uQ', ((intra ? 0.85 : 1) * q) / 255)
        const o = s < 3 ? d[s] : r[rIdx ^ 1]
        draw(o)
        a = o.t[0]
      }
    }
    rIdx ^= 1
    first = false
    present()
  }
  function present() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, canvas.width, canvas.height)
    use(P.show)
    T2('uY', FB.ry[rIdx].t[0])
    T2('uC', FB.rc[rIdx].t[0])
    U2('uOut', canvas.width, canvas.height)
    U2('uRes', W, H)
    U4('uCrop', view.crop)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  const CFG = { ex: 6.3, glare: 0.045, qy: 9, qc: 13, noise: 1 }

  /* ------------------------------------------------------------------ layout */
  function layout() {
    const ww = Math.max(1, innerWidth),
      wh = Math.max(1, innerHeight),
      a = clamp(ww / wh, 1.25, 2.12),
      w = Math.min(ww, wh * a),
      h = w / a
    const dpr = Math.min(devicePixelRatio || 1, 2),
      s = Math.min(1, 1920 / (w * dpr))
    canvas.style.left = (ww - w) / 2 + 'px'
    canvas.style.top = (wh - h) / 2 + 'px'
    canvas.style.width = w + 'px'
    canvas.style.height = h + 'px'
    const cw = Math.max(2, Math.round(w * dpr * s)),
      ch = Math.max(2, Math.round(h * dpr * s))
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw
      canvas.height = ch
    }
    if (a < FEED_ASPECT) {
      const k = a / FEED_ASPECT
      view = { crop: [(1 - k) * 0.42, 0, k, 1] }
    } else {
      const k = FEED_ASPECT / a
      view = { crop: [0, (1 - k) * 0.5, 1, k] }
    }
    if (gl && FB.ry && frameNo) {
      first = true
      present()
    }
  }
  addEventListener('resize', layout)

  /* ------------------------------------------------------------------ main loop: ~12.5 fps with network jitter */

  let lastF = 0,
    nextF = 0,
    dead = false
  function loop(now) {
    if (dead) return
    bakeStep(false)
    if (now < nextF) return
    const dt = Math.min(0.25, lastF ? (now - lastF) / 1000 : 0.08)
    lastF = now
    let gap = 80 + rand(-5, 5)
    if (Math.random() < 0.0009) gap += rand(160, 420)
    nextF = now + gap - Math.min(12, now - nextF > 40 ? 0 : now - nextF)
    let r = dt
    while (r > 1e-4) {
      const s = Math.min(r, 0.05)
      step(s)
      r -= s
    }
    render()
    bakeStep(true)
  }
  // Finish the static light maps even if the viewer starts paused.
  function prepare() {
    if (dead) return
    bakeStep(false)
    if (ready) play(loop)
    else requestAnimationFrame(prepare)
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    dead = true
    fail('Camera signal lost. Reconnecting…')
  })
  canvas.addEventListener('webglcontextrestored', () => location.reload())
  layout()
  if (setup()) requestAnimationFrame(prepare)
}
try {
  startCamera()
} catch (error) {
  console.error(error)
  fail('The simulated camera could not start on this graphics driver.')
}
