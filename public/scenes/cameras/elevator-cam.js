import { cameraDisplay } from './display.js'
import { soundControl } from './sound.js'
const { canvas, play, fail } = cameraDisplay('09')
function startCamera() {
  'use strict'
  /* =====================================================================
   SHADERS
   The feed is path traced from real 3D geometry (boxes, cylinders, mesh)
   held in a BVH. The camera is rigidly fixed to the car, so each stop can be
   traced while the car is still travelling, for eight door positions at once.
   ===================================================================== */
  const GLSL_HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`

  const GLSL_COMMON = `
const float PI=3.14159265;
const float HW=.60, DH=2.40, ZD=-.065;   // doorway half width, height, car-door face plane
uniform vec3 uCam,uCR,uCU,uCF; uniform vec3 uLens; // focal, k1, aspect
uniform sampler2D uNoise,uAtlas;
vec3 camRay(vec2 uv){
  vec2 p=(uv*2.-1.)*vec2(uLens.z,1.); float r2=dot(p,p)/(uLens.z*uLens.z+1.);
  p*=1.+uLens.y*r2+uLens.y*.35*r2*r2;
  return normalize(uCF*uLens.x+uCR*p.x+uCU*p.y);
}
vec2 project(vec3 w){
  vec3 d=w-uCam; vec3 c=vec3(dot(d,uCR),dot(d,uCU),dot(d,uCF)); vec2 q=c.xy/c.z*uLens.x; vec2 p=q;
  float n=uLens.z*uLens.z+1.;
  for(int i=0;i<6;i++){ float r2=dot(p,p)/n; p=q/(1.+uLens.y*r2+uLens.y*.35*r2*r2); }
  return p/vec2(uLens.z,1.)*.5+.5;
}
bool doorX(vec3 ro,vec3 rd,float tmax,out float td,out float u){
  td=0.;u=0.; if(abs(rd.z)<1e-5) return false;
  td=(ZD-ro.z)/rd.z; if(td<=2e-4||td>=tmax) return false;
  vec2 p=ro.xy+rd.xy*td; if(abs(p.x)>=HW||p.y<=0.||p.y>=DH) return false;
  u=abs(p.x)/HW; return true;
}
vec4 N4(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return textureLod(uNoise,(i+f+.5)/256.,0.); }
vec4 H4(vec2 i){ return texelFetch(uNoise,ivec2(i)&255,0); }
float fbm(vec2 p){ return N4(p).x*.52+N4(p*2.03+17.).y*.26+N4(p*4.1+41.).z*.14+N4(p*8.3+9.).w*.08; }
float scratch(vec2 uv,float sz,float sd,float w){
  vec2 q=uv/sz, id=floor(q); vec4 h=H4(id+vec2(sd*37.,sd*11.));
  vec2 c=id+.5+(h.xy-.5)*.4, d=q-c; float a=(h.z-.5)*3.14159; vec2 e=vec2(cos(a),sin(a));
  float l=dot(d,e), t=abs(dot(d,vec2(-e.y,e.x))+l*l*(h.w-.7)*1.4);
  return smoothstep(w,0.,t*sz)*smoothstep(.46,.25,abs(l))*step(.5,h.w);
}
// Used stainless: vertical grain, cleaning streaks, smudged hand height, scuffed base.
void steel(vec2 uv,float dirt,inout float alb,inout float ro){
  float g=N4(vec2(uv.x*240.,uv.y*2.3)).x*.55+N4(vec2(uv.x*61.,uv.y*.9)+9.).y*.45;
  float bl=fbm(uv*2.1+3.), bl2=fbm(uv*.8+31.);
  float st=N4(vec2(uv.x*11.,uv.y*.45)+5.).z*.6+N4(vec2(uv.x*31.,uv.y*.8)+15.).w*.4;
  alb*=.93+.20*(g-.5)+.16*(bl-.5)+.14*(bl2-.5);
  alb*=1.-dirt*.26*smoothstep(.52,.85,st);
  ro*=.82+.42*bl+.12*(g-.5);
  float band=smoothstep(.55,.95,uv.y)*smoothstep(1.75,1.25,uv.y);
  float sm=smoothstep(.50,.72,fbm(uv*6.3+11.))*band;
  float fp=smoothstep(.62,.80,N4(uv*31.).x*.6+N4(uv*17.+4.).y*.4)*smoothstep(.42,.62,fbm(uv*2.7+61.))*band;
  alb*=1.-dirt*(.17*sm+.30*fp); ro+=dirt*(.10*sm+.13*fp);
  float s=scratch(uv,.31,1.,.0016)+.8*scratch(uv+.13,.17,2.,.0012)+.7*scratch(uv*vec2(1.,.8)+.4,.53,3.,.0017);
  float low=smoothstep(.62,.05,uv.y);
  s+=low*(1.2*scratch(uv+.7,.12,4.,.0022)+1.2*scratch(uv+.21,.21,5.,.0026));
  alb*=1.+dirt*.38*s*(H4(floor(uv/.4)).x>.35?1.:-1.1); ro+=.08*s;
  float sc=low*smoothstep(.52,.75,fbm(uv*vec2(5.,13.)+23.));
  alb*=1.-dirt*.46*sc; ro+=.10*sc;
  alb*=1.-dirt*.25*smoothstep(.10,.0,uv.y);
}
`

  const GLSL_TRACE = `
uniform sampler2D uScene; uniform int uNodes,uOffP,uOffM;
uint st;
float rnd(){ st=st*747796405u+2891336453u; uint w=((st>>((st>>28u)+4u))^st)*277803737u; return float(((w>>22u)^w)>>8u)*(1./16777216.); }
vec4 T(int i){ return texelFetch(uScene,ivec2(i&511,i>>9),0); }
struct Hit{ float t; vec3 n; int prim; vec3 lp; vec3 ln; float ang; };

bool cyl(vec3 o,vec3 d,int ax,float r,float hl,out float t,out vec3 n){
  if(ax==0){o=o.yxz;d=d.yxz;} else if(ax==2){o=o.xzy;d=d.xzy;}
  float a=dot(d.xz,d.xz)+1e-9,b=dot(o.xz,d.xz),c=dot(o.xz,o.xz)-r*r,h=b*b-a*c; if(h<0.) return false;
  h=sqrt(h); t=(-b-h)/a; float y=o.y+t*d.y;
  if(t>1e-4&&abs(y)<hl) n=vec3(o.x+t*d.x,0.,o.z+t*d.z)/r;
  else { float s=-sign(d.y); t=(s*hl-o.y)/d.y; vec2 q=o.xz+d.xz*t; if(t<1e-4||dot(q,q)>r*r) return false; n=vec3(0.,s,0.); }
  if(ax==0) n=n.yxz; else if(ax==2) n=n.xzy;
  return true;
}
// welded wire / chain-link cut-out
bool meshHole(vec3 p,vec3 n,float cell){
  vec2 q=abs(n.x)>.5?p.zy:abs(n.y)>.5?p.xz:p.xy; q=vec2(q.x+q.y,q.x-q.y)/cell; q=abs(fract(q)-.5);
  return max(q.x,q.y)<.43;
}
// kind: 0 closest hit, 1 any hit (shadow), 2 closest without stochastic glass
bool trace(vec3 ro,vec3 rd,float tmax,int kind,out Hit h){
  rd+=vec3(1.1e-7,1.3e-7,0.9e-7); vec3 inv=1./rd; float best=tmax; h.prim=-1; h.t=tmax; int i=0, base=rd.z>0.?2*uNodes:0;
  for(int g=0;g<4096;g++){
    if(i>=uNodes) break;
    vec4 a=T(base+2*i), b=T(base+2*i+1);
    vec3 t0=(a.xyz-ro)*inv, t1=(b.xyz-ro)*inv, mn=min(t0,t1), mx=max(t0,t1);
    float tn=max(max(mn.x,mn.y),mn.z), tf=min(min(mx.x,mx.y),mx.z);
    if(tf<max(tn,0.)||tn>=best){ i=int(a.w); continue; }
    int c=int(b.w);
    if(c<0){ i++; continue; }
    i=int(a.w);
    int ty=c&7, pr=c>>3;
    if(ty==0){
      if(tn>1e-4){ if(kind==1) return true; best=tn; h.prim=pr; h.n=-sign(rd)*step(mn.yzx,mn.xyz)*step(mn.zxy,mn.xyz); h.ang=0.; }
    } else {
      vec4 P=T(uOffP+2*pr), Q=T(uOffP+2*pr+1);
      if(ty==1){ int ax=int(Q.w); float r=ax==0?Q.y:Q.x, hl=ax==0?Q.x:ax==1?Q.y:Q.z, t; vec3 n;
        if(cyl(ro-P.xyz,rd,ax,r,hl,t,n)&&t<best){ if(kind==1) return true; best=t; h.prim=pr; h.n=n; h.ang=0.; } }
      else if(ty==2){ float cs=cos(Q.w),sn=sin(Q.w); vec3 o=ro-P.xyz,d=rd; o.xz=vec2(cs*o.x-sn*o.z,sn*o.x+cs*o.z); d.xz=vec2(cs*d.x-sn*d.z,sn*d.x+cs*d.z);
        vec3 iv=1./d,u0=(-Q.xyz-o)*iv,u1=(Q.xyz-o)*iv,m0=min(u0,u1),m1=max(u0,u1); float n0=max(max(m0.x,m0.y),m0.z),f0=min(min(m1.x,m1.y),m1.z);
        if(f0>=n0&&n0>1e-4&&n0<best){ if(kind==1) return true; best=n0; h.prim=pr; vec3 n=-sign(d)*step(m0.yzx,m0.xyz)*step(m0.zxy,m0.xyz);
          h.ln=n; h.lp=o+d*n0; h.ang=Q.w; n.xz=vec2(cs*n.x+sn*n.z,-sn*n.x+cs*n.z); h.n=n; } }
      else if(ty==3){ if(tn>1e-4){ vec3 n=-sign(rd)*step(mn.yzx,mn.xyz)*step(mn.zxy,mn.xyz); if(!meshHole(ro+rd*tn,n,Q.w)){ if(kind==1) return true; best=tn; h.prim=pr; h.n=n; h.ang=0.; } } }
      else if(ty==4){ if(kind==0&&tn>1e-4){ vec3 n=-sign(rd)*step(mn.yzx,mn.xyz)*step(mn.zxy,mn.xyz); float f=.05+.9*pow(1.-abs(dot(n,rd)),5.); if(rnd()<f){ best=tn; h.prim=pr; h.n=n; h.ang=0.; } } }
    }
  }
  h.t=best; return h.prim>=0;
}

struct Mat{ vec3 alb; float ro; bool metal; vec3 emi; bool listed; vec3 n; float aB; float sp; vec3 grain; float df; };

void evalMat(Hit h,vec3 p,int depth,out Mat M){
  vec4 P=T(uOffP+2*h.prim), Q=T(uOffP+2*h.prim+1); int mi=int(P.w)>>3;
  vec4 A=T(uOffM+3*mi), B=T(uOffM+3*mi+1), C=T(uOffM+3*mi+2);
  vec3 c=A.rgb, n=h.n; float ro=A.w; int pt=int(C.x); float a=C.y,b=C.z;
  M.metal=B.w>.5; M.emi=vec3(0.); M.listed=C.w>0.; M.aB=1.; M.sp=1.; M.grain=vec3(0.,1.,0.); M.df=0.;
  vec2 uv; vec3 q=p,ln=n; if((int(P.w)&7)==2){ q=h.lp+vec3(P.x,P.y,P.z); ln=h.ln; }
  uv=abs(ln.y)>.5?q.xz:abs(ln.x)>.5?q.zy:q.xy;
  if(C.w!=0.) M.emi=c*abs(C.w);
  bool vert=abs(ln.y)<.5;
  if(pt==0){ float v=fbm(uv*3.+7.); c*=.94+.12*v; }
  else if(pt==1){ M.aB=.62; M.df=.27; if(depth>0){ vec4 k=N4(uv*2.3+3.); c*=.84+.18*k.x; ro*=.86+.42*k.y; } else { float al=1.; steel(uv,b,al,ro); c*=al; }
    vec2 w=(N4(uv*vec2(2.1,1.3)+3.).xy-.5)*.030+(N4(uv*vec2(5.,2.7)+31.).xy-.5)*.012; if(vert){ if(abs(ln.x)>.5) n=normalize(n+vec3(0.,w.y,w.x)); else n=normalize(n+vec3(w.x,w.y,0.)); } }
  else if(pt==2){ M.df=.30;  float g=N4(vec2(uv.x*2.,uv.y*240.)).x; c*=.9+.2*g; M.aB=.34; M.grain=abs(ln.x)>.5?vec3(0.,0.,1.):vec3(1.,0.,0.); }
  else if(pt==3){ // elevator floor: speckled commercial vinyl, traffic wear
    vec4 s=N4(uv*170.), s2=N4(uv*70.+9.); c*=.80+.5*smoothstep(.3,.9,s.x)*.6+.28*s2.y; c=mix(c,vec3(.34,.33,.30),.55*smoothstep(.86,.95,s2.z));
    vec2 w=(uv-vec2(0.,.55))/vec2(.72,1.05); float wear=smoothstep(1.15,.1,length(w)+.45*(fbm(uv*3.1)-.5));
    c*=mix(.74,1.22,wear); ro=mix(ro*.78,ro*1.25,wear);
    vec2 e=vec2(.95-abs(uv.x),min(uv.y,1.85-uv.y)); float dirt=smoothstep(.16,.0,min(e.x,e.y))*(.6+.8*fbm(uv*9.)); c*=1.-.55*clamp(dirt,0.,1.);
    float sc=scratch(uv,.38,7.,.006)+scratch(uv+.17,.27,8.,.005)+.7*scratch(uv+.31,.55,9.,.010); c*=1.-.45*clamp(sc*(.4+fbm(uv*30.)),0.,1.);
    c*=1.-.18*smoothstep(.55,.8,fbm(uv*2.3+50.)); c=mix(c,vec3(.42,.40,.36),.22*smoothstep(.70,.78,fbm(uv*7.7+80.)));
    vec2 g=abs(fract(uv/.61+vec2(.5,.02))-.5)*.61; c*=1.-.5*smoothstep(.004,.001,.305-max(g.x,g.y)); }
  else if(pt==4){ // carpet tile
    vec2 t=uv/.5,id=floor(t); bool r=mod(id.x+id.y,2.)<.5; vec2 k=r?uv.xy:uv.yx; float w=N4(vec2(k.x*150.,k.y*26.)).x*.6+N4(uv*230.).y*.4;
    c=mix(c,B.rgb,smoothstep(.35,.65,N4(vec2(k.x*a,k.y*a*.13)+id*7.).z)); c*=.70+.6*w; c*=.95+.1*H4(id).x; vec2 g=.5-abs(fract(t)-.5); c*=1.-.28*smoothstep(.010,.0,min(g.x,g.y)); M.sp=.12; c*=1.-.14*smoothstep(.55,.8,fbm(uv*1.3)); }
  else if(pt==5){ // patterned hotel carpet
    vec2 t=uv/a; float m;
    if(b<.5){ vec2 k=abs(fract(t)-.5); m=step(abs(k.x+k.y-.36),.05)+step(k.x+k.y,.13); vec2 k2=abs(fract(t+.5)-.5); m+=step(abs(k2.x+k2.y-.22),.035); }
    else if(b<1.5){ vec2 k=fract(t)-.5; float r=length(k); m=step(abs(r-.36),.045)+step(r,.12); vec2 k2=fract(t+.5)-.5; m+=step(abs(length(k2)-.20),.04); }
    else { vec2 k=abs(fract(t*2.)-.5), k2=abs(fract(t*2.+.5)-.5); m=step(max(k.x,k.y),.10)+.55*step(abs(max(k2.x,k2.y)-.30),.035); }
    c=mix(c,B.rgb,.8*clamp(m,0.,1.)); c*=.68+.62*(N4(uv*210.).x*.6+N4(uv*90.).y*.4); M.sp=.1; c*=1.-.12*smoothstep(.5,.8,fbm(uv*1.1+4.)); }
  else if(pt==6){ // concrete
    float f=fbm(uv*1.3), f2=fbm(uv*6.+20.); c*=.72+.34*f+.26*f2; c*=1.-a*.34*smoothstep(.46,.80,fbm(uv*.62+13.)); c*=1.-a*.26*smoothstep(.56,.84,fbm(uv*2.4+71.)); c*=1.-a*.22*smoothstep(.70,.74,fbm(uv*1.7+33.));
    c*=1.-.20*smoothstep(.75,.9,N4(uv*42.).x); float cr=abs(fbm(uv*.9+5.)-.5); c*=1.-.30*a*smoothstep(.0035,.0,cr);
    if(b>0.){ vec2 g=.5-abs(fract(uv/b+.21)-.5); c*=1.-.5*smoothstep(.006,.002,min(g.x,g.y)*b); } ro*=.85+.5*f2; M.sp=vert?.25:.6; }
  else if(pt==7){ // tile: vinyl / ceramic
    vec2 t=uv/abs(a),id=floor(t),g=.5-abs(fract(t)-.5); vec4 r=H4(id); bool ck=b<0.; if(ck&&mod(id.x+id.y,2.)<.5) c=B.rgb; float bb=abs(b);
    c*=.93+.12*r.x; c*=.90+.2*fbm(uv*9.+r.xy*9.); c*=1.-bb*smoothstep(.004,.0015,min(g.x,g.y)*abs(a)); c*=1.-.10*smoothstep(.5,.75,fbm(uv*1.7+3.)); ro*=.8+.5*fbm(uv*4.);
    n=normalize(n+(vert?vec3(0.):vec3(r.y-.5,0.,r.z-.5)*.010)+(abs(ln.y)>.5?vec3(N4(uv*1.7).x-.5,0.,N4(uv*1.7).y-.5)*.012:vec3(0.))); }
  else if(pt==8){ // suspended ceiling
    vec2 t=uv/a,id=floor(t),g=(.5-abs(fract(t)-.5))*a; float e=min(g.x,g.y); c*=.95+.06*H4(id).x; c*=1.-.30*step(.72,N4(uv*95.).x)*step(.012,e); c=mix(c,vec3(.78),step(e,.012)); c*=1.-.45*smoothstep(.004,.0,abs(e-.013)); M.sp=.1;
    c*=1.-.35*smoothstep(.93,.97,H4(id+7.).y)*smoothstep(.45,.65,fbm(uv*4.)); }
  else if(pt==9){ // painted wall, optional two-tone split at height a
    if(a>0.&&vert){ c=q.y<a?B.rgb:c; c*=1.-.35*smoothstep(.012,.0,abs(q.y-a)); }
    c*=.95+.09*fbm(uv*1.1); if(vert){ float k=smoothstep(1.1,.15,q.y); c*=1.-b*.30*k*smoothstep(.52,.72,fbm(uv*vec2(4.,9.)+9.)); c*=1.-b*.35*k*scratch(uv,.6,3.,.006); c*=1.-b*.16*smoothstep(.16,.0,q.y-.1); } M.sp=.45; }
  else if(pt==10){ // wood
    vec2 k=a>.5?uv.yx:uv; float r=fbm(vec2(k.x*7.,k.y*.7)+P.xz*3.); float g=N4(vec2(k.x*95.,k.y*2.6)).x; c=mix(c,B.rgb,smoothstep(.25,.75,fract(r*4.)*.55+g*.45)); c*=.86+.26*g; }
  else if(pt==11){ // wallpaper
    float s=step(.5,fract(uv.x/a)); vec2 k=fract(vec2(uv.x/a*1.,uv.y/a*.8+.5*s))-.5; float m=b>.5?smoothstep(.02,.0,abs(length(k*vec2(1.,.75))-.25-.07*sin(atan(k.y,k.x)*4.)))*.8+s*.3:s*.85+.15*smoothstep(.06,.03,abs(fract(uv.x/a*2.)-.5)); c=mix(c,B.rgb,m); c*=.95+.09*fbm(uv*2.); M.sp=.25; }
  else if(pt==12){ // painted block
    vec2 t=uv/vec2(.40,.20); t.x+=.5*step(.5,fract(t.y*.5)); vec2 g=(.5-abs(fract(t)-.5))*vec2(.4,.2); vec4 r=H4(floor(t)); if(b>0.&&q.y<b) c=B.rgb; c*=.90+.14*r.x; c*=.88+.22*fbm(uv*16.); float e=min(g.x,g.y); c*=1.-.38*smoothstep(.009,.004,e); c*=1.-.25*smoothstep(.5,.8,fbm(uv*.8+3.))*a; if(vert) c*=1.-.25*smoothstep(.35,.0,q.y); M.sp=.35; }
  else if(pt==13){ // taped drywall
    vec2 g=(.5-abs(fract(uv/vec2(1.22,2.44)+.1)-.5))*vec2(1.22,2.44); float e=min(g.x,g.y+.03); float m=smoothstep(.10,.06,e+.03*(fbm(uv*8.)-.5)); c=mix(c,vec3(.74,.72,.66),m*.85); vec2 k=fract(uv/vec2(.405,.31))-.5; m=smoothstep(.022,.014,length(k*vec2(.405,.31))); c=mix(c,vec3(.74,.72,.66),m*.8); c*=.94+.1*fbm(uv*3.); M.sp=.15; }
  else if(pt==14){ // stone / terrazzo
    vec2 t=uv/a,g=(.5-abs(fract(t)-.5))*a; vec2 o=H4(floor(t)).xy*31.; if(b<.5){ float v=N4(uv*70.).x; c=mix(c,B.rgb,smoothstep(.62,.72,v)); c*=.9+.2*N4(uv*120.).y; } else { vec2 k=uv*vec2(.8,1.5)+o+1.6*(vec2(fbm(uv*1.1+o),fbm(uv*1.1+o+9.))-.5); float v=abs(fbm(k)-.5), v2=abs(fbm(k*2.3+5.)-.5); c=mix(c,B.rgb,.50*smoothstep(.020,.0,v)+.22*smoothstep(.030,.0,v2)); c*=.84+.32*fbm(uv*.9+o); } c*=1.-.45*smoothstep(.0035,.001,min(g.x,g.y)); }
  else if(pt==15){ // ribbed roll-up door
    float f=fract(uv.y/a); n=normalize(n+vec3(0.,(f<.5?1.:-1.)*.45*smoothstep(.0,.12,abs(f-.5))*smoothstep(.5,.4,abs(f-.5)),0.)); c*=.80+.2*smoothstep(.02,.12,f); c*=.93+.12*fbm(uv*3.); c*=1.-.3*smoothstep(.4,.0,q.y)*fbm(uv*5.); }
  else if(pt==16){ // printed decal from the atlas
    vec3 r=p-P.xyz; vec2 k; bool on=true; if(abs(n.z)>.5) k=vec2(r.x*n.z/Q.x,r.y/Q.y); else if(abs(n.x)>.5) k=vec2(-r.z*n.x/Q.z,r.y/Q.y); else if(n.y>.5) k=vec2(r.x/Q.x,-r.z/Q.z); else on=false;
    if(on){ k=k*.5+.5; vec3 x=textureLod(uAtlas,B.rgb.xy+vec2(k.x*B.z,(1.-k.y)*a),0.).rgb; x=pow(x,vec3(2.2)); c*=x; M.emi*=x; if(M.metal) M.df=.27; } else { c*=.3; M.emi*=0.; } }
  else if(pt==17){ c*=.8+.3*N4(uv*30.).x; }
  else if(pt==18){ // galvanised
    vec4 r=N4(uv*14.); c*=.72+.5*r.x; ro*=.8+.5*r.y; if(a>0.){ float f=fract(uv.x/a); c*=1.-.5*smoothstep(.02,.0,min(f,1.-f)*a); } }
  else if(pt==19){ float s=smoothstep(.028,.024,abs(uv.x-(abs(ln.x)>.5?P.z:P.x))); c=mix(c,c*1.35+.05,s*.7); c*=.9+.15*fbm(uv*9.); M.sp=.2; }
  else if(pt==20){ c=fract((uv.x+uv.y)/a)<.5?c:B.rgb; c*=.8+.3*fbm(uv*6.); }
  else if(pt==21){ // brick
    vec2 t=uv/vec2(.225,.075); t.x+=.5*step(.5,fract(t.y*.5)); vec2 g=(.5-abs(fract(t)-.5))*vec2(.225,.075); vec4 r=H4(floor(t)); c*=.75+.5*r.x; c*=.85+.3*fbm(uv*20.); c=mix(c,B.rgb,smoothstep(.0065,.004,min(g.x,g.y))); M.sp=.2; }
  else if(pt==22){ c*=.72+.5*(N4(uv*vec2(260.,190.)).x*.6+N4(uv*60.).y*.4); M.sp=.1; }
  M.alb=clamp(c,vec3(0.),vec3(.96)); M.ro=clamp(ro,.06,1.); M.n=n;
}
`

  const FS_TRACE =
    GLSL_HEAD +
    GLSL_COMMON +
    GLSL_TRACE +
    `
uniform vec4 uL[128]; uniform vec3 uLN[32]; uniform int uNL,uPass,uMode,uSeed; uniform bool uHallPass; uniform float uS[8]; uniform vec2 uRes; uniform vec3 uLandDoor;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3;
layout(location=4) out vec4 o4; layout(location=5) out vec4 o5; layout(location=6) out vec4 o6; layout(location=7) out vec4 o7;
vec3 S[8];
void add(vec3 c,float lo,float hi){ c=min(c,vec3(24.)); for(int k=0;k<8;k++) if(uS[k]>lo&&uS[k]<=hi) S[k]+=c; }
void basis(vec3 n,out vec3 t,out vec3 b){ float s=n.z>=0.?1.:-1.,a=-1./(s+n.z),c=n.x*n.y*a; t=vec3(1.+s*n.x*n.x*a,s*c,-s*n.x); b=vec3(c,s+n.y*n.y*a,-n.y); }
vec3 vndf(vec3 V,float ax,float ay,vec2 u){
  vec3 Vh=normalize(vec3(ax*V.x,ay*V.y,V.z)); float l=Vh.x*Vh.x+Vh.y*Vh.y; vec3 T1=l>0.?vec3(-Vh.y,Vh.x,0.)/sqrt(l):vec3(1.,0.,0.),T2=cross(Vh,T1);
  float r=sqrt(u.x),ph=6.2831853*u.y,t1=r*cos(ph),t2=r*sin(ph),s=.5*(1.+Vh.z); t2=(1.-s)*sqrt(max(0.,1.-t1*t1))+s*t2;
  vec3 N=t1*T1+t2*T2+sqrt(max(0.,1.-t1*t1-t2*t2))*Vh; return normalize(vec3(ax*N.x,ay*N.y,max(1e-6,N.z)));
}
float G1(vec3 v,float ax,float ay){ vec2 a=vec2(ax*v.x,ay*v.y); return 2.*abs(v.z)/(abs(v.z)+sqrt(dot(a,a)+v.z*v.z)); }
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy); for(int k=0;k<8;k++) S[k]=vec3(0.);
  st=uint(px.x)*1973u+uint(px.y)*9277u+7u; rnd(); st^=uint(px.y)*26699u; rnd();
  vec4 sh=vec4(rnd(),rnd(),rnd(),rnd()); vec4 qs=fract(sh+float(uPass)*vec4(.8566748838545,.733891856627,.6287067210378,.5385972572236));
  st^=uint(uPass)*2654435769u+uint(uSeed)*668265263u; rnd();
  vec2 uvc=(vec2(px)+.5)/uRes; vec3 ro=uCam, rd=camRay(uvc); float td,u0; bool dw=doorX(ro,rd,1e9,td,u0);
  bool closed=uMode==1;
  float lo=-1.,hi=2.; if(!closed&&dw){ if(uHallPass) lo=u0; else hi=u0; }
  float lo0=lo,hi0=hi;
  // no pixel jitter: every sample belongs to the surface recorded in the geometry buffer
  vec3 thr=vec3(1.); bool spec=true, diffused=false;
  for(int b=0;b<6;b++){
    Hit h; bool got=trace(ro,rd,1e9,0,h); float u; bool isDoor=false;
    if(doorX(ro,rd,h.t,td,u)){
      if(closed) isDoor=true;
      else if(b==0&&dw) isDoor=!uHallPass;
      else if(lo>=u) isDoor=false; else if(hi<=u) isDoor=true;
      else { thr*=2.; if(rnd()<.5){ isDoor=true; hi=min(hi,u);} else lo=max(lo,u); }
    }
    Mat M; vec3 p;
    if(isDoor){ p=ro+rd*td; M.n=vec3(0.,0.,rd.z<0.?1.:-1.); M.emi=vec3(0.); M.listed=false; M.sp=1.; M.grain=vec3(0.,1.,0.);
      if(rd.z<0.){ float al=.93,rr=.46; if(b==0) steel(p.xy,1.,al,rr); M.alb=vec3(.56,.55,.53)*(b==0?1.:al); M.ro=rr; M.metal=true; M.aB=.62; M.df=.27; vec2 w=(N4(p.xy*vec2(2.3,1.1)+3.).xy-.5)*.026; M.n=normalize(M.n+vec3(w,0.)); }
      else { M.alb=uLandDoor; M.ro=.45; M.metal=false; M.aB=1.; M.df=0.; }
      h.n=vec3(0.,0.,rd.z<0.?1.:-1.); got=true; }
    else { if(!got) break; p=ro+rd*h.t; evalMat(h,p,b,M); }
    vec3 dem=b==0?1./max(M.alb,vec3(.03)):vec3(1.);
    if(M.emi.x+M.emi.y+M.emi.z>0.){ if(b==0){ add(M.emi*dem,lo,hi); break; } if(spec||!M.listed) add(diffused?min(thr*M.emi,vec3(1.2)):thr*M.emi,lo,hi); if(M.listed) break; }
    thr*=dem;
    vec3 n=M.n, V=-rd; float nv=dot(n,V); if(nv<.02){ n=normalize(h.n); nv=max(dot(n,V),.02); }
    vec3 tg,bt; if(M.aB<1.){ tg=normalize(cross(M.grain,n)); bt=cross(n,tg);} else basis(n,tg,bt);
    vec2 xi=b==0?qs.xy:vec2(rnd(),rnd()); float al=M.ro*M.ro; vec3 o=p+h.n*6e-4;
    float F0=M.metal?1.:.04*M.sp; float fr=F0+(max(1.-M.ro,F0)-F0)*pow(1.-nv,5.)*(M.metal?1.:M.sp); float ps=M.metal?(M.df>0.?.55:1.):clamp(fr*2.2,.04,.92); if(!M.metal&&M.sp<.2) ps=0.;
    if(rnd()<ps){
      float ax=max(al*(M.aB<1.?1.35:1.),.004), ay=max(al*(M.aB<1.?M.aB:1.),.004);
      vec3 Vl=vec3(dot(V,tg),dot(V,bt),nv), H=vndf(Vl,ax,ay,xi), L=reflect(-Vl,H); if(L.z<=1e-3) break;
      float vh=max(dot(Vl,H),0.); vec3 F=M.metal?M.alb+(1.-M.alb)*pow(1.-vh,5.)*.8:vec3(F0+(max(1.-M.ro,F0)-F0)*pow(1.-vh,5.)*M.sp);
      thr*=F*G1(L,ax,ay)*(1.-M.df)/ps; rd=normalize(tg*L.x+bt*L.y+n*L.z); if(dot(rd,h.n)<=0.) break; spec=true;
    } else {
      thr*=M.metal?M.alb*M.df/(1.-ps):M.alb*(1.-fr)/(1.-ps);
      // choose one light in proportion to its unshadowed contribution
      float sum=0.; int sel=-1; float wsel=0.; float r=rnd();
      for(int i=0;i<uNL;i++){ vec3 d=uL[4*i].xyz-p; float d2=max(dot(d,d),.02); float il=inversesqrt(d2); vec3 dn=d*il; float cl=-dot(uLN[i],dn); if(cl<=0.) continue;
        float w=uL[4*i+1].w*uL[4*i+3].w*(uL[4*i+2].w>1.?pow(cl,uL[4*i+2].w):cl)*max(dot(n,dn)+.06,.0)/d2; if(w<=0.) continue; sum+=w; float pr=w/sum; if(r<pr){ sel=i; wsel=w; r/=pr; } else r=(r-pr)/(1.-pr); }
      if(sel>=0){ vec2 x2=b==0?qs.zw:vec2(rnd(),rnd()); vec3 U=uL[4*sel+1].xyz,W=uL[4*sel+2].xyz; vec3 q=uL[4*sel].xyz+U*(x2.x*2.-1.)+W*(x2.y*2.-1.); vec3 d=q-p; float d2=max(dot(d,d),.004),ds=sqrt(d2); d/=ds; vec3 nl=uLN[sel]; float cl=-dot(nl,d),cs=dot(n,d);
        if(cl>0.&&cs>0.&&dot(h.n,d)>0.){ float sl=lo,us; bool ok=true; if(doorX(o,d,ds-.004,td,us)){ if(closed) ok=false; else sl=max(sl,us); }
          if(ok&&sl<hi){ Hit hs; if(!trace(o,d,ds-.004,1,hs)) add(thr*uL[4*sel+3].rgb*(pow(cl,uL[4*sel+2].w)*cs*uL[4*sel+1].w/(PI*d2))*sum/wsel,sl,hi); } } }
      float ph=6.2831853*xi.x,sr=sqrt(xi.y); rd=normalize(tg*cos(ph)*sr+bt*sin(ph)*sr+n*sqrt(max(1.-xi.y,1e-4))); if(dot(rd,h.n)<=0.) break; spec=false; diffused=true;
    }
    ro=o;
    if(b>=1){ float k=clamp(max(thr.x,max(thr.y,thr.z))*(b==1?1.35:1.1),.10,.97); if(rnd()>k) break; thr/=k; }
  }
  vec4 R[8]; for(int k=0;k<8;k++){ float v=uS[k]>lo0&&uS[k]<=hi0?1.:0.; vec3 c=S[k]; if(any(isnan(c))||any(isinf(c))){c=vec3(0.);} R[k]=vec4(c*v,v); }
  o0=R[0];o1=R[1];o2=R[2];o3=R[3];o4=R[4];o5=R[5];o6=R[6];o7=R[7];
}`

  // Geometry buffer: 0 = anti-aliased albedo, 1 = normal + distance
  const FS_GBUF =
    GLSL_HEAD +
    GLSL_COMMON +
    GLSL_TRACE +
    `
uniform int uWhich,uPass; uniform vec2 uRes; out vec4 o;
void main(){ vec2 px=gl_FragCoord.xy; st=uint(px.x)*1973u+uint(px.y)*9277u+uint(uPass)*26699u; rnd(); vec2 j=uWhich==0?.62*vec2(rnd()+rnd()-1.,rnd()+rnd()-1.):vec2(0.);
  vec3 rd=camRay((px+j)/uRes); Hit h; bool got=trace(uCam,rd,1e9,2,h);
  if(uWhich==1){ o=got?vec4(h.n,h.t):vec4(0.,0.,0.,1e3); return; }
  if(!got){ o=vec4(0.,0.,0.,1.); return; } Mat M; evalMat(h,uCam+rd*h.t,0,M); o=vec4(M.alb,1.); }`

  const VS =
    GLSL_HEAD +
    `void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.-1.,0.,1.); }`

  // Assemble the current door position from the traced door states.
  const FS_COMPOSE =
    GLSL_HEAD +
    GLSL_COMMON +
    `
uniform highp sampler2DArray uSt; uniform sampler2D uClosed,uGA,uGN; uniform float uS[8]; uniform float s; uniform vec2 uRes,uTR; uniform vec3 uEdge; uniform float uHave; uniform sampler2D uGL;
layout(location=0) out vec4 oD; layout(location=1) out vec4 oA; layout(location=2) out vec4 oN;
uniform ivec2 uBr; // door states either side of the current opening, plus one further out for edge pixels
bool need(int i){ return i==0||i==8||(i>=uBr.x-1&&i<=uBr.y+1); }
vec3 doorAlb(vec2 p,float side){ // p: position on the closed door panel, so marks travel with the panel
  float al=1.,r=.3; steel(p+vec2(side*3.7,0.),1.,al,r); vec3 c=vec3(.56,.55,.53)*al;
  float e=abs(p.x); c*=1.-.42*smoothstep(.026,.020,e)*smoothstep(.0,.006,e+.004); c*=1.-.35*smoothstep(.0022,.0,abs(e-.0265));
  vec2 k=(p-vec2(side*.17,1.46))/vec2(.052,.058); if(all(lessThan(abs(k),vec2(1.)))){ k=k*.5+.5; vec3 x=pow(texture(uAtlas,vec2(k.x*.0625,.94+(1.-k.y)*.0586)).rgb,vec3(2.2)); c=mix(c,x*.62,.94); }
  return c; }
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy); vec2 uv=gl_FragCoord.xy/uRes; vec3 rd=camRay(uv); float td,u0; bool dw=doorX(uCam,rd,1e9,td,u0);
  vec4 V[9];
  float K[9]; K[0]=0.; for(int i=0;i<8;i++) K[i+1]=uS[i];
  vec3 alb=texelFetch(uGA,px,0).rgb; vec4 gn=texelFetch(uGN,px,0); vec3 D=vec3(0.); float e=s*HW;
  int cls=0; float cov=0.; // 0 interior, 1 hall, 2 door face, 3 door edge / hoistway
  vec3 pd=uCam+rd*td; float ft=.0024;
  if(dw){ cls=1; float ax=abs(pd.x); cov=clamp((ax-e)/ft+.5,0.,1.); if(cov>.5) cls=2; }
  if(cls==1){ // right-hand panel: leading edge, running gap, landing panel edge
    vec3 a=uCam+rd*((-.100-uCam.z)/rd.z), b=uCam+rd*((-.175-uCam.z)/rd.z), c=uCam+rd*((-.210-uCam.z)/rd.z);
    if(rd.x>0.&&s<.995){ if(a.x>e){ cls=3; } else if(b.x>e) cls=4; else if(c.x>e) cls=5; }
    else if(rd.x<0.&&s<.995){ if(a.x<-e) cls=3; else if(b.x<-e) cls=4; else if(c.x<-e) cls=5; } }
  // gather traced light from the coarser grid, only from samples on the same surface and door layer
  vec3 Ng=cls==2?vec3(0.,0.,1.):gn.xyz; float dg=cls==2?td:gn.w; vec3 Pg=rd*dg; vec2 q=uv*uTR-.5, q0=floor(q), fq=q-q0; for(int i=0;i<9;i++) V[i]=vec4(0.); vec4 B0=vec4(0.);
  for(int j=0;j<4;j++){ vec2 o=vec2(float(j&1),float(j>>1)); ivec2 tp=clamp(ivec2(q0+o),ivec2(0),ivec2(uTR)-1); vec2 tuv=(vec2(tp)+.5)/uTR; vec3 r2=camRay(tuv); float t2,u2; bool d2=doorX(uCam,r2,1e9,t2,u2);
    vec2 bw=mix(1.-fq,fq,o); float w=bw.x*bw.y+.002; if(d2!=dw) w*=1e-4; if(cls==2){ w*=1.; } else { vec4 g=texelFetch(uGL,tp,0); w*=pow(max(dot(g.xyz,Ng),0.),6.)*exp(-abs(dot(r2*g.w-Pg,Ng))/(.0015+.0018*dg))+2e-5; }
    for(int i=0;i<9;i++){ if(!need(i)) continue; bool ok=i==0||uHave>.5; if(dw&&d2){ if(cls==2) ok=ok&&(i==0||K[i]<=u2); else ok=ok&&i>0&&K[i]>u2; } if(ok) V[i]+=w*(i==0?texelFetch(uClosed,tp,0):texelFetch(uSt,ivec3(tp,i-1),0)); } }
  int lo=-1,hi=-1;
  for(int i=0;i<9;i++){ if(!need(i)||V[i].a<1e-7) continue; if(K[i]<=s||lo<0) lo=i; if(K[i]>=s&&hi<0) hi=i; }
  if(lo<0){ lo=0; hi=0; } if(hi<0) hi=lo;
  float f=hi==lo?0.:clamp((s-K[lo])/(K[hi]-K[lo]),0.,1.);
  D=mix(V[lo].rgb/max(V[lo].a,1e-9),V[hi].rgb/max(V[hi].a,1e-9),f);
  vec3 N=gn.xyz; float dist=gn.w;
  if(cls==2){ float sd=sign(pd.x); alb=doorAlb(vec2(pd.x-sd*e,pd.y),sd); N=vec3(0.,0.,1.); dist=td;
    float gap=abs(pd.x)-e; alb*=mix(1.,.25,smoothstep(.0045,.0,gap)*step(s,.004)); }
  else if(cls>=3){ // sample light arriving at the jamb at the same height
    float z=cls==3?-.082:-.192; float t=(sign(rd.x)*e-uCam.x)/rd.x; vec3 q=uCam+rd*t; vec4 J=textureLod(uSt,vec3(project(vec3(.6,clamp(q.y,.03,2.35),z)),7.),0.);
    vec3 jl=J.rgb/max(J.a,.05)*smoothstep(.0,.6,s); vec3 cl=textureLod(uClosed,project(vec3(.6,clamp(q.y,.03,2.35),.0)),0.).rgb;
    D=jl+cl*.16; float ez=(uCam+rd*t).z; float nose=smoothstep(.0055,.0035,abs(ez+.0825)); alb=cls==3?mix(vec3(.40,.39,.37),vec3(.03),nose):cls==5?mix(uEdge,vec3(.40,.39,.37),.4):vec3(.016); N=vec3(-sign(rd.x),0.,0.); dist=t; }
  oD=vec4(max(D,0.),dw&&cls!=1?1.:0.); oA=vec4(alb,1.); oN=vec4(N,dist);
}`

  const FS_RAYS =
    GLSL_HEAD +
    `uniform vec2 uRes; uniform vec3 uCam,uCR,uCU,uCF; uniform vec3 uLens; out vec4 o;
void main(){ vec2 p=(gl_FragCoord.xy/uRes*2.-1.)*vec2(uLens.z,1.); float r2=dot(p,p)/(uLens.z*uLens.z+1.); p*=1.+uLens.y*r2+uLens.y*.35*r2*r2; o=vec4(normalize(uCF*uLens.x+uCR*p.x+uCU*p.y),1.); }`

  const FS_ATROUS =
    GLSL_HEAD +
    `
uniform sampler2D uD,uN,uRay; uniform int uStep; uniform float uSig,uDoorSig; uniform int uFire; uniform vec2 uRes; out vec4 o;
float lum(vec3 c){ return dot(c,vec3(.3,.59,.11)); }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec4 c=texelFetch(uD,p,0); vec4 n=texelFetch(uN,p,0); vec3 P=texelFetch(uRay,p,0).xyz*n.w; float lp=lum(c.rgb);
  float la=0.,lw=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 q=clamp(p+ivec2(x,y),ivec2(0),ivec2(uRes)-1); la+=lum(texelFetch(uD,q,0).rgb); lw+=1.; } la/=lw; float ref=mix(la,lp,.35), sl=uSig*(ref+.01)*(c.a>.5?uDoorSig:1.);
  if(uStep==1){ float m1=0.,m2=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) if(x!=0||y!=0){ float l=lum(texelFetch(uD,clamp(p+ivec2(x,y)*uFire,ivec2(0),ivec2(uRes)-1),0).rgb); if(l>m1){ m2=m1; m1=l; } else m2=max(m2,l); } // outliers are held to the second brightest neighbour
    float lim=m2*1.12+.02; if(lp>lim&&lp<6.){ c.rgb*=lim/lp; lp=lim; } ref=mix(min(la,lim),lp,.35); sl=uSig*(ref+.01)*(c.a>.5?uDoorSig:1.); }
  vec3 s=c.rgb; float w=1.; float h[2]; h[0]=1.; h[1]=.6;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ if(x==0&&y==0) continue; ivec2 q=p+ivec2(x,y)*uStep; if(q.x<0||q.y<0||q.x>=int(uRes.x)||q.y>=int(uRes.y)) continue;
    vec4 m=texelFetch(uN,q,0); float nd=dot(n.xyz,m.xyz); if(nd<.8) continue; vec4 d=texelFetch(uD,q,0); vec3 Q=texelFetch(uRay,q,0).xyz*m.w;
    float k=h[abs(x)]*h[abs(y)]*pow(nd,24.)*exp(-abs(dot(n.xyz,Q-P))/(.006+.0025*n.w))*exp(-abs(lum(d.rgb)-ref)/sl)*step(abs(d.a-c.a),.5); s+=d.rgb*k; w+=k; }
  o=vec4(s/w,c.a); }`

  // Radiance, plus the elements that change every frame (indicator, buttons, door-seam light).
  const FS_LIGHT =
    GLSL_HEAD +
    GLSL_COMMON +
    `
uniform sampler2D uD,uA,uN,uLed; uniform vec2 uRes; uniform float s,uLedOn,uLeakPos,uHallFlick,uCarDim; uniform vec2 uLeakGain; uniform vec4 uBtn; uniform vec4 uLeak; uniform vec2 uLantern; out vec4 o;
void main(){ vec2 uv=gl_FragCoord.xy/uRes; ivec2 px=ivec2(gl_FragCoord.xy); vec4 D=texelFetch(uD,px,0); vec3 a=texelFetch(uA,px,0).rgb; vec3 rd=camRay(uv); float td,u; bool dw=doorX(uCam,rd,1e9,td,u);
  vec3 c=D.rgb*a*uCarDim; if(dw&&D.a<.5) c=D.rgb*a*uHallFlick;
  float t=(.0125-uCam.z)/rd.z; vec3 p=uCam+rd*t; vec3 dx=uCam+camRay(uv+vec2(.5,0.)/uRes)*t-p, dy=uCam+camRay(uv+vec2(0.,.5)/uRes)*t-p;
  if(t>0.){ vec3 led=vec3(0.); for(int i=0;i<4;i++){ vec2 q=p.xy+dx.xy*(float(i&1)-.5)+dy.xy*(float(i>>1)-.5);
      vec2 k=(q-vec2(0.,2.525))/vec2(.165,.0619)*vec2(.5,-.5)+.5; if(k.x>0.&&k.x<1.&&k.y>0.&&k.y<1.) led+=texture(uLed,k).rgb*.25;
      k=(q-vec2(.775,1.845))/vec2(.062,.02325)*vec2(.5,-.5)+.5; if(k.x>0.&&k.x<1.&&k.y>0.&&k.y<1.) led+=texture(uLed,k).rgb*.25;
      float r=length(q-uBtn.xy); c+=uBtn.z*.25*vec3(2.2,1.05,.22)*smoothstep(.021,.0185,r)*(.45+.55*smoothstep(.013,.016,r));
      for(int j=0;j<2;j++){ vec2 l=(q-vec2(j==0?-.245:.245,2.525))/vec2(.020,.030); float tri=uLantern.y*l.y; c+=uLantern.x*.25*vec3(1.9,1.7,1.35)*step(abs(l.x),(.9-tri)*.5)*step(abs(l.y),.9); } }
    c+=led*led*uLedOn*vec3(2.9,.42,.09); }
  // hall light leaking through the centre seam while floors slide past
  if(s<.004&&dw){ vec3 q=uCam+rd*td; float seam=smoothstep(.0042,.0,abs(q.x+.0005)); float y=q.y+uLeakPos, lg=uLeakGain.x; if(y>3.7){ y-=3.7; lg=uLeakGain.y; } float in1=smoothstep(-.02,.05,y)*smoothstep(2.42,2.34,y); c+=uLeak.rgb*lg*in1*seam; float sill=smoothstep(.010,.0,q.y)*smoothstep(-.02,.05,y)*smoothstep(.35,.0,y); c+=uLeak.rgb*lg*.6*sill; }
  o=vec4(c,1.); }`

  const FS_METER =
    GLSL_HEAD +
    `
uniform sampler2D uT,uPrev; uniform int uWhich; uniform float uRate; uniform vec2 uKey; out vec4 o;
void main(){ if(uWhich==0){ vec2 uv=gl_FragCoord.xy/64.; vec3 c=vec3(0.); for(int i=0;i<16;i++) c+=min(textureLod(uT,uv+(vec2(float(i&3),float(i>>2))-1.5)/256.,1.).rgb,vec3(3.)); c/=16.; float w=.35+.65*smoothstep(.75,.2,length(uv-vec2(.5,.5))); o=vec4(c*w,w); return; }
  vec4 m=textureLod(uT,vec2(.5),6.); vec3 a=m.rgb/m.a; float L=dot(a,vec3(.3,.59,.11)); float e=clamp(uKey.x/pow(max(L,1e-3),.82),.25,uKey.y); vec4 p=texelFetch(uPrev,ivec2(0),0); vec3 g=clamp(L/max(a,1e-3),.6,1.6); vec4 tg=vec4(mix(vec3(1.),g,.55),e);
  if(uRate>=1.){ o=tg; return; } o=vec4(mix(p.rgb,tg.rgb,uRate*.35),exp(mix(log(p.a),log(tg.a),uRate*(tg.a<p.a?1.35:.8)))); }`

  // Lens, sensor and on-screen text -> YCbCr
  const FS_SENSOR =
    GLSL_HEAD +
    `
uniform sampler2D uT,uExp; uniform vec2 uRes,uShake; uniform float uTime,uNoiseAmt; out vec4 o;
uint st; float rnd(){ st=st*747796405u+2891336453u; uint w=((st>>((st>>28u)+4u))^st)*277803737u; return float(((w>>22u)^w)>>8u)*(1./16777216.); }
vec3 smp(vec2 u){ vec2 d=1./uRes; vec2 r=(u-.5); float e=1.+dot(r,r)*2.2; return texture(uT,u).rgb*.36+(texture(uT,u+d*vec2(.85,.35)*e).rgb+texture(uT,u+d*vec2(-.35,.85)*e).rgb+texture(uT,u+d*vec2(-.85,-.35)*e).rgb+texture(uT,u+d*vec2(.35,-.85)*e).rgb)*.16; }
void main(){ vec2 uv=gl_FragCoord.xy/uRes; vec2 u=uv+uShake/uRes; vec2 r=u-.5; float ca=.0011;
  vec3 c; vec3 g=smp(u); c.r=smp(u+r*ca).r; c.g=g.g; c.b=smp(u-r*ca).b;
  vec3 bl=vec3(0.); for(int i=2;i<6;i++){ vec2 d=exp2(float(i))/uRes*.5; bl+=(textureLod(uT,u+d*vec2(1.,.4),float(i)).rgb+textureLod(uT,u+d*vec2(-1.,-.4),float(i)).rgb+textureLod(uT,u+d*vec2(-.4,1.),float(i)).rgb+textureLod(uT,u+d*vec2(.4,-1.),float(i)).rgb)*.0625; }
  c=mix(c,bl,.055); vec4 E=texelFetch(uExp,ivec2(0),0); c*=E.a*E.rgb; float vg=1.-.34*smoothstep(.25,1.05,length(r*vec2(1.25,1.05))*1.25); c*=vg;
  float gain=clamp(E.a*.22,.5,1.9);
  st=uint(gl_FragCoord.x)*1973u+uint(gl_FragCoord.y)*9277u+uint(uTime*1000.)*26699u; rnd(); rnd();
  c=1.-exp(-c*1.06); c=pow(max(c,0.),vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),.42);
  float Y=dot(c,vec3(.299,.587,.114)); vec3 n=vec3(rnd()+rnd()+rnd(),rnd()+rnd()+rnd(),rnd()+rnd()+rnd())-1.5; float am=uNoiseAmt*gain*mix(1.35,.55,smoothstep(.05,.8,Y));
  c=mix(vec3(Y),c,.84); c=c*.945+vec3(.030,.034,.031); c*=vec3(.985,1.005,.985);
  float y=dot(c,vec3(.299,.587,.114))+(n.x*.9)*am; vec2 cc=vec2((c.b-dot(c,vec3(.299,.587,.114)))*.564,(c.r-dot(c,vec3(.299,.587,.114)))*.713)+n.yz*am*.55;
  o=vec4(y,cc,1.); }`

  // 8x8 block DCT codec working on the inter-frame residual, i.e. real macroblock artifacts.
  const FS_DCT =
    GLSL_HEAD +
    `
uniform sampler2D uT,uPrev; uniform int uWhich; uniform float uInter,uQ; out vec4 o;
float C(int k){ return k==0?.35355339:.5; }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); ivec2 b=p&7, o0=p-b; vec3 s=vec3(0.); vec2 sz=vec2(textureSize(uT,0));
  if(uWhich==0){ for(int i=0;i<8;i++){ ivec2 q=ivec2(o0.x+i,p.y); vec3 c=vec3(texelFetch(uT,q,0).x,textureLod(uT,(vec2((q>>1)<<1)+1.)/sz,0.).yz); c-=uInter*texelFetch(uPrev,q,0).xyz; s+=c*cos(float((2*i+1)*b.x)*.19634954); } o=vec4(s*C(b.x),1.); }
  else if(uWhich==1){ for(int i=0;i<8;i++) s+=texelFetch(uT,ivec2(p.x,o0.y+i),0).xyz*cos(float((2*i+1)*b.y)*.19634954); s*=C(b.y);
    float f=float(b.x+b.y); vec3 q=uQ*vec3(.020+.0105*f,.030+.030*f,.030+.030*f); float dz=mix(.5,.36,uInter); o=vec4(sign(s)*floor(abs(s)/q+dz)*q,1.); }
  else if(uWhich==2){ for(int i=0;i<8;i++) s+=texelFetch(uT,ivec2(p.x,o0.y+i),0).xyz*C(i)*cos(float((2*b.y+1)*i)*.19634954); o=vec4(s,1.); }
  else { for(int i=0;i<8;i++) s+=texelFetch(uT,ivec2(o0.x+i,p.y),0).xyz*C(i)*cos(float((2*b.x+1)*i)*.19634954); o=vec4(s+uInter*texelFetch(uPrev,p,0).xyz,1.); } }`

  const FS_FINAL =
    GLSL_HEAD +
    `
uniform sampler2D uT; uniform vec2 uOut; uniform vec4 uCrop; uniform vec4 uRect; uniform float uFade; out vec4 o;
vec4 cub(float v){ vec4 n=vec4(1.,2.,3.,4.)-v,s=n*n*n; float x=s.x,y=s.y-4.*s.x,z=s.z-4.*s.y+6.*s.x,w=6.-x-y-z; return vec4(x,y,z,w)/6.; }
vec3 bic(vec2 uv){ vec2 sz=vec2(textureSize(uT,0)); vec2 t=uv*sz-.5,f=fract(t); t-=f; vec4 x=cub(f.x),y=cub(f.y); vec4 c=t.xxyy+vec2(-.5,1.5).xyxy; vec4 s=vec4(x.xz+x.yw,y.xz+y.yw); vec4 of=(c+vec4(x.yw,y.yw)/s)/sz.xxyy; float sx=s.x/(s.x+s.y),sy=s.z/(s.z+s.w); return mix(mix(textureLod(uT,of.yw,0.).xyz,textureLod(uT,of.xw,0.).xyz,sx),mix(textureLod(uT,of.yz,0.).xyz,textureLod(uT,of.xz,0.).xyz,sx),sy); }
void main(){ vec2 q=(gl_FragCoord.xy-uRect.xy)/uRect.zw; if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.)))){ o=vec4(0.,0.,0.,1.); return; } vec2 uv=uCrop.xy+q*uCrop.zw;
  vec3 b=bic(uv), c=textureLod(uT,uv,0.).xyz; c=mix(b,c,.62); c.x+=(c.x-b.x)*.35; vec3 r=vec3(c.x+1.402*c.z,c.x-.344*c.y-.714*c.z,c.x+1.772*c.y); o=vec4(clamp(r,0.,1.)*uFade,1.); }`
  /* =====================================================================
   SCENE BUILDER: primitives, materials, lights, BVH, printed decals
   World units are metres. Car interior is z 0..1.85, landing begins at z=-0.42.
   ===================================================================== */
  const Z0 = -0.42,
    CAR = { hw: 0.95, h: 2.65, d: 1.85 }
  const lin = (h) => {
    const n = parseInt(h.slice(1), 16)
    return [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.pow(v / 255, 2.2))
  }
  const mulc = (c, k) => c.map((v) => v * k)
  function hash32(a, b) {
    let h = (a ^ Math.imul((b + 0x9e3779b9) | 0, 0x85ebca6b)) | 0
    h ^= h >>> 15
    h = Math.imul(h, 0x2c1b3c6d)
    h ^= h >>> 12
    h = Math.imul(h, 0x297a2d39)
    return (h ^ (h >>> 15)) >>> 0
  }
  function makeRng(seed) {
    let a = seed >>> 0
    const f = () => {
      a = (a + 0x6d2b79f5) | 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    f.r = (a, b) => a + (b - a) * f()
    f.i = (a, b) => Math.floor(f.r(a, b + 1))
    f.pick = (l) => l[Math.floor(f() * l.length)]
    f.c = (p) => f() < p
    return f
  }
  const PAT = {
    plain: 0,
    steel: 1,
    steelH: 2,
    carfloor: 3,
    carpet: 4,
    hotel: 5,
    conc: 6,
    tile: 7,
    ceil: 8,
    paint: 9,
    wood: 10,
    paper: 11,
    block: 12,
    drywall: 13,
    stone: 14,
    ribs: 15,
    decal: 16,
    rough: 17,
    galv: 18,
    card: 19,
    hazard: 20,
    brick: 21,
    fabric: 22,
  }

  class Atlas {
    constructor() {
      this.c = document.createElement('canvas')
      this.c.width = this.c.height = 1024
      this.g = this.c.getContext('2d', { willReadFrequently: true })
      this.reset()
    }
    reset() {
      this.x = 256
      this.y = 0
      this.row = 0
    }
    add(w, h, draw) {
      w = Math.round(w)
      h = Math.round(h)
      if (this.x + w > 1024) {
        this.x = 256
        this.y += this.row + 2
        this.row = 0
      }
      if (this.y + h > 1024) {
        this.x = 256
        this.y = 0
        this.row = 0
      }
      const g = this.g
      g.save()
      g.beginPath()
      g.rect(this.x, this.y, w, h)
      g.clip()
      g.translate(this.x, this.y)
      g.fillStyle = '#fff'
      g.fillRect(0, 0, w, h)
      draw(g, w, h)
      g.restore()
      const r = [(this.x + 1) / 1024, (this.y + 1) / 1024, (w - 2) / 1024, (h - 2) / 1024]
      this.x += w + 2
      this.row = Math.max(this.row, h)
      return r
    }
  }

  class Builder {
    constructor(atlas) {
      this.p = []
      this.m = []
      this.mk = new Map()
      this.l = []
      this.atlas = atlas
    }
    mat(c, r = 0.6, o = {}) {
      if (typeof c === 'string') c = lin(c)
      let c2 = o.c2 || c
      if (typeof c2 === 'string') c2 = lin(c2)
      const pt = o.p === undefined ? 0 : PAT[o.p]
      const e = o.e ? (o.un ? -o.e : o.e) : 0
      const v = [...c, r, ...c2, o.m ? 1 : 0, pt, o.a || 0, o.b || 0, e],
        k = v.map((x) => x.toFixed(4)).join()
      if (this.mk.has(k)) return this.mk.get(k)
      this.m.push(v)
      this.mk.set(k, this.m.length - 1)
      return this.m.length - 1
    }
    decal(w, h, draw, o = {}) {
      const r = this.atlas.add(w, h, draw)
      return this.mat(o.c || [0.92, 0.92, 0.92], o.r || 0.5, {
        p: 'decal',
        c2: r.slice(0, 3),
        a: r[3],
        e: o.e,
        un: true,
        m: o.m,
      })
    }
    raw(t, c, h, w, m) {
      for (let i = 0; i < 3; i++) if (!(h[i] > 1e-5)) return
      this.p.push({ t, c, h, w, m })
    }
    // axis-aligned box given min/max in world space
    w(x0, x1, y0, y1, z0, z1, m, t = 0, x = 0) {
      this.raw(
        t,
        [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
        [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2],
        x,
        m,
      )
    }
    // landing-space box: d = distance beyond the landing wall face
    b(x0, x1, y0, y1, d0, d1, m, t = 0, x = 0) {
      this.w(x0, x1, y0, y1, Z0 - d1, Z0 - d0, m, t, x)
    }
    rb(x, y0, y1, d, hx, hd, ang, m) {
      this.raw(2, [x, (y0 + y1) / 2, Z0 - d], [hx, (y1 - y0) / 2, hd], ang, m)
    }
    cy(x, y0, y1, d, r, m) {
      this.raw(1, [x, (y0 + y1) / 2, Z0 - d], [r, (y1 - y0) / 2, r], 1, m)
    }
    cx(x0, x1, y, d, r, m) {
      this.raw(1, [(x0 + x1) / 2, y, Z0 - d], [(x1 - x0) / 2, r, r], 0, m)
    }
    cd(x, y, d0, d1, r, m) {
      this.raw(1, [x, y, Z0 - (d0 + d1) / 2], [r, r, (d1 - d0) / 2], 2, m)
    }
    // rectangular area light (world space), radiance falls off as cos^focus. u x v points along the emitting normal
    light(c, u, v, rad, focus = 1) {
      if (this.l.length >= 32) return
      const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
        A = 4 * Math.hypot(...cr)
      this.l.push([
        ...c,
        0,
        ...u,
        A,
        ...v,
        Math.max(1, focus),
        ...rad,
        rad[0] * 0.3 + rad[1] * 0.59 + rad[2] * 0.11,
      ])
    }
    pack() {
      const P = this.p,
        n = P.length,
        lo = [],
        hi = []
      P.forEach((p) => {
        let h = p.h
        if (p.t === 2) {
          const c = Math.abs(Math.cos(p.w)),
            s = Math.abs(Math.sin(p.w))
          h = [c * h[0] + s * h[2], h[1], s * h[0] + c * h[2]]
        }
        const e = p.t === 0 || p.t === 3 || p.t === 4 ? 0 : 1e-4
        lo.push(p.c.map((v, i) => v - h[i] - e))
        hi.push(p.c.map((v, i) => v + h[i] + e))
      })
      const area = (a, b) => {
        const x = b[0] - a[0],
          y = b[1] - a[1],
          z = b[2] - a[2]
        return x * y + y * z + z * x
      }
      // surface-area-heuristic tree
      const build = (ids) => {
        const a = [1e9, 1e9, 1e9],
          b = [-1e9, -1e9, -1e9]
        for (const i of ids)
          for (let k = 0; k < 3; k++) {
            a[k] = Math.min(a[k], lo[i][k])
            b[k] = Math.max(b[k], hi[i][k])
          }
        const nd = { a, b, p: -1, z: 0 },
          m = ids.length
        if (m === 1) {
          nd.p = ids[0]
          nd.z = P[ids[0]].c[2]
          return nd
        }
        let best = 1e99,
          bs = null
        const wide = [0, 1, 2].sort((p, q) => b[q] - a[q] - (b[p] - a[p])).slice(0, m > 90 ? 1 : 3)
        for (const k of wide) {
          const key = new Map(ids.map((i) => [i, lo[i][k] + hi[i][k]])),
            s = ids.slice().sort((i, j) => key.get(i) - key.get(j)),
            Q = new Float64Array(m)
          const x = [1e9, 1e9, 1e9],
            y = [-1e9, -1e9, -1e9],
            grow = (i) => {
              const l = lo[i],
                h = hi[i]
              for (let q = 0; q < 3; q++) {
                if (l[q] < x[q]) x[q] = l[q]
                if (h[q] > y[q]) y[q] = h[q]
              }
            }
          for (let i = m - 1; i > 0; i--) {
            grow(s[i])
            Q[i] = area(x, y) * (m - i)
          }
          x.fill(1e9)
          y.fill(-1e9)
          for (let i = 0; i < m - 1; i++) {
            grow(s[i])
            const c = area(x, y) * (i + 1) + Q[i + 1]
            if (c < best) {
              best = c
              bs = [s, i + 1]
            }
          }
        }
        nd.l = build(bs[0].slice(0, bs[1]))
        nd.r = build(bs[0].slice(bs[1]))
        nd.z = (nd.l.z * bs[1] + nd.r.z * (m - bs[1])) / m
        return nd
      }
      // the tree is written out twice, so rays in either direction meet near geometry first
      const root = build(P.map((_, i) => i)),
        emit = (near) => {
          const out = []
          const go = (q) => {
            const at = out.length,
              e = { a: q.a, b: q.b, p: q.p, s: 0 }
            out.push(e)
            if (q.p < 0) {
              const f = q.l.z >= q.r.z === near
              go(f ? q.l : q.r)
              go(f ? q.r : q.l)
            }
            e.s = out.length
            return at
          }
          go(root)
          return out
        },
        n1 = emit(true),
        n2 = emit(false)
      const offP = n1.length * 4,
        offM = offP + n * 2,
        tot = offM + this.m.length * 3,
        H = Math.ceil(tot / 512),
        F = new Float32Array(512 * H * 4)
      ;[...n1, ...n2].forEach((q, i) =>
        F.set([...q.a, q.s, ...q.b, q.p < 0 ? -1 : q.p * 8 + P[q.p].t], i * 8),
      )
      P.forEach((q, i) => F.set([...q.c, q.t + 8 * q.m, ...q.h, q.w], (offP + i * 2) * 4))
      this.m.forEach((q, i) => F.set(q, (offM + i * 3) * 4))
      const U = new Float32Array(128 * 4),
        LN = new Float32Array(96)
      this.l.forEach((q, i) => {
        U.set(q, i * 16)
        const n = [
            q[5] * q[10] - q[6] * q[9],
            q[6] * q[8] - q[4] * q[10],
            q[4] * q[9] - q[5] * q[8],
          ],
          l = Math.hypot(...n)
        LN.set(
          n.map((v) => v / l),
          i * 3,
        )
      })
      return { F, H, nodes: n1.length, offP, offM, L: U, LN, nL: this.l.length, prims: n }
    }
  }

  /* ---- floor directory ---- */
  const LEVELS = []
  for (let i = 6; i >= 1; i--) LEVELS.push('B' + i)
  LEVELS.push('G')
  for (let i = 1; i <= 57; i++) LEVELS.push('' + i)
  const STOREY = 3.7
  const COP = { x0: 0.635, x1: 0.915, y0: 0.66, y1: 1.94 }
  const btnPos = (i) => {
    const c = i % 4,
      r = Math.floor(i / 4)
    return [COP.x0 + 0.047 + c * 0.062, COP.y0 + 0.225 + r * 0.0555]
  }

  /* ---- the car ---- */
  function drawCarDecals(atlas) {
    const g = atlas.g
    g.save()
    // car operating panel 224 x 940 px
    const W = 224,
      H = 940,
      sx = W / (COP.x1 - COP.x0),
      sy = H / (COP.y1 - COP.y0),
      X = (x) => (x - COP.x0) * sx,
      Y = (y) => (COP.y1 - y) * sy
    g.fillStyle = '#e9e7e2'
    g.fillRect(0, 0, W, H)
    g.strokeStyle = '#777'
    g.lineWidth = 3
    g.strokeRect(2, 2, W - 4, H - 4)
    for (const [x, y] of [
      [12, 12],
      [W - 12, 12],
      [12, H - 12],
      [W - 12, H - 12],
    ]) {
      g.fillStyle = '#555'
      g.beginPath()
      g.arc(x, y, 4, 0, 7)
      g.fill()
    }
    g.fillStyle = '#0b0b0c'
    g.fillRect(X(0.775) - 56, Y(1.845) - 23, 112, 46)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    LEVELS.forEach((n, i) => {
      const [x, y] = btnPos(i),
        px = X(x),
        py = Y(y)
      g.fillStyle = '#4c4a47'
      g.beginPath()
      g.arc(px + 1, py + 2, 18, 0, 7)
      g.fill()
      g.fillStyle = '#c8c5be'
      g.beginPath()
      g.arc(px, py, 16.5, 0, 7)
      g.fill()
      g.fillStyle = (i * 7919) % 11 < 3 ? '#8f8a80' : '#a7a298'
      g.beginPath()
      g.arc(px, py, 13, 0, 7)
      g.fill()
      g.fillStyle = '#1b1a19'
      g.font = 'bold 14px Arial, Helvetica, sans-serif'
      g.fillText(n, px, py + 1)
    })
    const lower = [
      ['◀▶', '#33312f'],
      ['▶◀', '#33312f'],
      ['☎', '#8a7a20'],
      ['!', '#9a2a1c'],
    ]
    lower.forEach(([t, c], i) => {
      const px = X(COP.x0 + 0.047 + i * 0.062),
        py = Y(COP.y0 + 0.155)
      g.fillStyle = '#4c4a47'
      g.beginPath()
      g.arc(px + 1, py + 2, 18, 0, 7)
      g.fill()
      g.fillStyle = i > 1 ? c : '#c8c5be'
      g.beginPath()
      g.arc(px, py, 16, 0, 7)
      g.fill()
      g.fillStyle = i > 1 ? '#eee' : c
      g.font = 'bold 13px Arial, sans-serif'
      g.fillText(t, px, py + 1)
    })
    g.fillStyle = '#3a3936'
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 4; j++) {
        g.beginPath()
        g.arc(62 + i * 12, Y(COP.y0 + 0.09) + j * 10, 2.6, 0, 7)
        g.fill()
      }
    g.fillStyle = '#2a2927'
    g.beginPath()
    g.arc(30, Y(COP.y0 + 0.07), 9, 0, 7)
    g.fill()
    g.beginPath()
    g.arc(198, Y(COP.y0 + 0.07), 9, 0, 7)
    g.fill()
    g.font = '11px Arial, sans-serif'
    g.fillStyle = '#2a2927'
    g.fillText('1600 KG   21 PERSONS', W / 2, Y(1.785))
    g.fillText('CAR 03', W / 2, Y(1.905))
    // door sticker, cell 64 x 60 at y=.94
    g.translate(0, 962.5)
    g.fillStyle = '#e8c62a'
    g.fillRect(0, 0, 66, 62)
    g.fillStyle = '#1a1a1a'
    g.beginPath()
    g.moveTo(32, 5)
    g.lineTo(54, 40)
    g.lineTo(10, 40)
    g.closePath()
    g.fill()
    g.fillStyle = '#e8c62a'
    g.beginPath()
    g.moveTo(32, 13)
    g.lineTo(47, 36)
    g.lineTo(17, 36)
    g.closePath()
    g.fill()
    g.fillStyle = '#1a1a1a'
    g.fillRect(30.5, 19, 3, 9)
    g.fillRect(30.5, 30, 3, 3)
    g.font = 'bold 7px Arial'
    g.fillText('MIND THE DOORS', 32, 51)
    g.restore()
  }
  function buildCar(B) {
    const steel = B.mat([0.56, 0.55, 0.53], 0.47, { p: 'steel', b: 1, m: 1 }),
      steel2 = B.mat([0.5, 0.49, 0.47], 0.48, { p: 'steel', b: 0.8, m: 1 }),
      trim = B.mat([0.42, 0.415, 0.4], 0.4, { p: 'steelH', m: 1 }),
      groove = B.mat([0.045, 0.044, 0.042], 0.45, { p: 'steel', b: 0, m: 1 }),
      rail = B.mat([0.46, 0.45, 0.435], 0.36, { p: 'steelH', m: 1 })
    const black = B.mat([0.02, 0.02, 0.021], 0.35),
      rubber = B.mat([0.028, 0.027, 0.026], 0.8),
      white = B.mat([0.6, 0.59, 0.56], 0.7, { p: 'paint', b: 0 }),
      sill = B.mat([0.4, 0.39, 0.375], 0.42, { p: 'steelH', m: 1 }),
      dark = B.mat([0.01, 0.01, 0.01], 0.9)
    const { hw, h, d } = CAR,
      t = 0.05
    B.w(-hw, hw, -0.06, 0, 0, d, B.mat([0.165, 0.155, 0.142], 0.46, { p: 'carfloor' }))
    B.w(-hw - t, hw + t, h, h + 0.05, -0.06, d + t, white)
    // walls as three pressed panels per side with shadow gaps
    for (const s of [-1, 1]) {
      const X = (a, b, y0, y1, z0, z1, m) =>
        s < 0 ? B.w(-hw - b, -hw - a, y0, y1, z0, z1, m) : B.w(hw + a, hw + b, y0, y1, z0, z1, m)
      X(0.002, 0.06, 0, h, 0, d, groove)
      const n = 3,
        g = 0.006,
        w = d / n
      for (let i = 0; i < n; i++)
        X(
          0,
          0.003,
          0.105,
          h - 0.05,
          i * w + (i ? g / 2 : 0),
          (i + 1) * w - (i < n - 1 ? g / 2 : 0),
          steel,
        )
      X(-0.012, 0.012, 0, 0.1, 0, d, steel2)
      X(-0.006, 0.02, h - 0.045, h, 0, d, trim)
      const rx = s * (hw - 0.065)
      B.raw(1, [rx, 0.92, d / 2 + 0.06], [0.019, 0.019, d / 2 - 0.2], 2, rail)
      for (const z of [0.36, d / 2 + 0.06, d - 0.24]) {
        B.raw(1, [s * (hw - 0.032), 0.92, z], [0.032, 0.011, 0.011], 0, rail)
        B.raw(1, [s * (hw - 0.004), 0.92, z], [0.004, 0.03, 0.03], 0, rail)
      }
      for (const z of [0.31, 0.93, 1.55])
        B.raw(1, [s * (hw - 0.008), 2.36, z], [0.01, 0.01, 0.01], 0, rail)
    }
    B.w(-hw, hw, 0, h, d + 0.002, d + 0.06, groove)
    for (let i = 0; i < 3; i++)
      B.w(
        -hw + i * 0.6333 + 0.004,
        -hw + (i + 1) * 0.6333 - 0.004,
        0.105,
        h - 0.05,
        d,
        d + 0.003,
        steel,
      )
    B.w(-hw, hw, 0, 0.1, d - 0.012, d, steel2)
    B.raw(1, [0, 0.92, d - 0.065], [hw - 0.2, 0.019, 0.019], 0, rail)
    // front returns, transom
    B.w(-hw, -HWID, 0, h, -0.055, 0, steel)
    B.w(HWID, hw, 0, h, -0.055, 0, steel)
    B.w(-HWID, HWID, 2.4, h, -0.055, 0, steel)
    B.w(-hw, -HWID - 0.004, 0, 0.1, 0, 0.01, steel2)
    B.w(HWID + 0.004, hw, 0, 0.1, 0, 0.01, steel2)
    B.w(-0.29, 0.29, 2.452, 2.598, 0, 0.012, black)
    B.w(-0.3, 0.3, 2.446, 2.452, 0, 0.014, trim)
    B.w(-0.3, 0.3, 2.598, 2.604, 0, 0.014, trim)
    // operating panel
    B.w(
      COP.x0,
      COP.x1,
      COP.y0,
      COP.y1,
      0,
      0.012,
      B.mat([0.55, 0.54, 0.515], 0.45, { p: 'decal', c2: [0, 0, 224 / 1024], a: 940 / 1024, m: 1 }),
    )
    // framed inspection certificate
    B.w(hw - 0.012, hw, 1.42, 1.75, 1.02, 1.26, trim)
    const cert = B.certMat
    if (cert !== undefined) B.w(hw - 0.016, hw - 0.012, 1.435, 1.735, 1.035, 1.245, cert)
    const st = B.stickMat
    if (st !== undefined) B.w(-0.87, -0.73, 1.4, 1.6, 0, 0.0015, st)
    // ceiling lights and vent
    const E = [9.6, 9.0, 7.9]
    for (const x of [-0.46, 0.46]) {
      B.w(x - 0.27, x + 0.27, h - 0.016, h, 0.3, 1.55, trim)
      B.w(x - 0.245, x + 0.245, h - 0.02, h - 0.004, 0.325, 1.525, B.mat(mulc(E, 1), 0.5, { e: 1 }))
      B.light([x, h - 0.021, 0.925], [0.245, 0, 0], [0, 0, 0.6], E)
    }
    B.w(-0.09, 0.09, h - 0.008, h, 0.55, 1.3, dark)
    for (let i = 0; i < 9; i++)
      B.w(-0.095, 0.095, h - 0.013, h - 0.005, 0.57 + i * 0.08, 0.61 + i * 0.08, trim)
    // sills, running gap, door pockets, landing frame
    B.w(-HWID - 0.1, HWID + 0.1, -0.05, 0.001, -0.125, 0, sill)
    for (const z of [-0.075, -0.092]) B.w(-HWID, HWID, 0, 0.0018, z - 0.003, z + 0.003, rubber)
    B.w(-HWID - 0.1, HWID + 0.1, -0.4, -0.05, -0.2, -0.1, dark)
    B.w(-HWID - 0.1, HWID + 0.1, -0.05, 0, -0.3, -0.155, sill)
    for (const z of [-0.185, -0.2]) B.w(-HWID, HWID, 0, 0.0012, z - 0.003, z + 0.003, rubber)
    for (const s of [-1, 1]) {
      const X = (a, b, y0, y1, z0, z1, m) =>
        s < 0 ? B.w(-b, -a, y0, y1, z0, z1, m) : B.w(a, b, y0, y1, z0, z1, m)
      X(HWID, HWID + 0.3, 0, 2.42, -0.1, -0.0655, B.mat([0.13, 0.128, 0.125], 0.5))
      X(HWID + 0.02, HWID + 0.3, 0, 2.42, -0.175, -0.1, dark)
      X(HWID, HWID + 0.3, 0, 2.42, -0.21, -0.175, steel2)
      X(HWID, HWID + 0.3, 0, 2.42, Z0, -0.22, B.jambMat ?? steel2)
    }
    B.w(-HWID - 0.3, HWID + 0.3, 2.4, 2.44, -0.22, -0.055, dark)
    B.w(-HWID - 0.3, HWID + 0.3, 2.4, 2.46, Z0, -0.22, B.jambMat ?? steel2)
  }
  const HWID = 0.6
  /* =====================================================================
   FLOOR GENERATION: each level is built from hash(building seed, level),
   so the same level always returns with the same architecture.
   ===================================================================== */
  const TINT = {
    cool: [0.92, 1, 1.04],
    neutral: [1, 0.95, 0.86],
    warm: [1, 0.83, 0.62],
    amber: [1, 0.72, 0.45],
    green: [0.9, 1, 0.86],
    sodium: [1, 0.62, 0.26],
  }
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]

  class Frame {
    // a wall plane: s runs along it, t is depth into the wall (negative = into the room)
    constructor(B, k, pos) {
      this.B = B
      this.k = k
      this.p = pos
      this.ops = []
      this.n = { R: [-1, 0, 0], L: [1, 0, 0], F: [0, 0, 1], N: [0, 0, -1] }[k]
    }
    b(s0, s1, y0, y1, t0, t1, m, ty, x) {
      const p = this.p,
        B = this.B
      if (this.k === 'R') B.b(p + t0, p + t1, y0, y1, s0, s1, m, ty, x)
      else if (this.k === 'L') B.b(p - t1, p - t0, y0, y1, s0, s1, m, ty, x)
      else if (this.k === 'F') B.b(s0, s1, y0, y1, p + t0, p + t1, m, ty, x)
      else B.b(s0, s1, y0, y1, p - t1, p - t0, m, ty, x)
    }
    pt(s, t) {
      return this.k === 'R'
        ? [this.p + t, s]
        : this.k === 'L'
          ? [this.p - t, s]
          : this.k === 'F'
            ? [s, this.p + t]
            : [s, this.p - t]
    }
    cs(s0, s1, y, t, r, m) {
      const [x, d] = this.pt(s0, t)
      if (this.k === 'R' || this.k === 'L') this.B.cd(x, y, s0, s1, r, m)
      else this.B.cx(s0, s1, y, d, r, m)
    }
    cy(s, y0, y1, t, r, m) {
      const [x, d] = this.pt(s, t)
      this.B.cy(x, y0, y1, d, r, m)
    }
    ct(s, y, t0, t1, r, m) {
      const [x0, d0] = this.pt(s, t0),
        [x1, d1] = this.pt(s, t1)
      if (this.k === 'R' || this.k === 'L')
        this.B.cx(Math.min(x0, x1), Math.max(x0, x1), y, d0, r, m)
      else this.B.cd(x0, y, Math.min(d0, d1), Math.max(d0, d1), r, m)
    }
    light(s, y, t, hs, hy, rad, f) {
      const [x, d] = this.pt(s, t),
        v = [0, hy, 0],
        u = cross([0, 1, 0], this.n).map((q) => q * hs)
      this.B.light([x, y, Z0 - d], u, v, rad, f)
    }
    free(s, w) {
      return this.ops.every((o) => Math.abs(o.s - s) > (o.w + w) / 2 + 0.1)
    }
    take(s, w) {
      this.ops.push({ s, w })
    }
  }

  function floorKit(B, R, label) {
    const K = { B, R, label }
    const M = (c, r, o) => B.mat(c, r, o)
    const steel = M('#b9b7b2', 0.32, { m: 1, p: 'steelH' }),
      chrome = M('#c4c3bf', 0.3, { m: 1, p: 'steelH' }),
      black = M('#1b1b1c', 0.45),
      dkglass = M('#101416', 0.08),
      rubber = M('#1d1c1b', 0.8),
      white = M('#dcdad3', 0.5),
      red = M('#a3201a', 0.3),
      dkmetal = M('#4a4b4c', 0.4, { m: 1 })
    Object.assign(K, { steel, chrome, black, dkglass, rubber, white, red, dkmetal, M })
    const cond = R()
    K.cond = cond < 0.72 ? 'normal' : cond < 0.9 ? 'dim' : 'emergency'
    K.force = (c) => {
      K.cond = c
    }
    K.lit = (i) =>
      K.cond === 'normal'
        ? R.c(0.965)
          ? R.r(1.45, 1.6)
          : 0
        : K.cond === 'dim'
          ? i % 2 === (label.charCodeAt(label.length - 1) & 1)
            ? R.r(0.95, 1.2)
            : 0
          : i % 4 === 1
            ? 0.62
            : 0
    K.frame = (k, p) => new Frame(B, k, p)
    K.wall = (W, s0, s1, h, m, o = {}) => {
      const ops = W.ops.filter((q) => q.hole).sort((a, b) => a.s - b.s),
        th = o.th || 0.14
      let s = s0
      const bh = o.baseH || 0.09
      const seg = (a, b) => {
        if (b - a < 0.01) return
        W.b(a, b, 0, h, 0, th, m)
        if (o.base !== undefined) W.b(a, b, 0, bh, -0.012, 0, o.base)
      }
      for (const q of ops) {
        seg(s, q.s - q.w / 2)
        W.b(q.s - q.w / 2, q.s + q.w / 2, q.h, h, 0, th, m)
        s = q.s + q.w / 2
      }
      seg(s, s1)
    }
    K.door = (W, s, o) => {
      const w = o.w || 0.92,
        h = o.h || 2.08,
        fr = o.frame,
        lf = o.leaf
      W.ops.push({ s, w: w + 0.1, h: h + 0.05, hole: 1, door: 1 })
      const a = s - w / 2,
        b = s + w / 2
      W.b(a - 0.05, a, 0, h + 0.05, -0.014, 0.14, fr)
      W.b(b, b + 0.05, 0, h + 0.05, -0.014, 0.14, fr)
      W.b(a, b, h, h + 0.05, -0.014, 0.14, fr)
      const T = o.recess ?? 0.045,
        leafs = o.double
          ? [
              [a, s - 0.002],
              [s + 0.002, b],
            ]
          : [[a + 0.002, b - 0.002]]
      leafs.forEach(([p, q], i) => {
        W.b(p, q, 0.008, h - 0.003, T, T + 0.045, lf)
        const hs = o.double ? (i ? p + 0.07 : q - 0.07) : o.flip ? q - 0.08 : p + 0.08,
          dir = (o.double ? i : !o.flip) ? 1 : -1
        if (o.push) {
          W.b(
            Math.min(hs - 0.04, hs + 0.04),
            Math.max(hs - 0.04, hs + 0.04),
            0.98,
            1.26,
            T - 0.004,
            T,
            steel,
          )
        } else {
          W.ct(hs, 1.02, T - 0.045, T, 0.012, chrome)
          W.b(
            Math.min(hs, hs + dir * 0.12),
            Math.max(hs, hs + dir * 0.12),
            1.01,
            1.03,
            T - 0.055,
            T - 0.038,
            chrome,
          )
          W.b(hs - 0.022, hs + 0.022, 0.93, 1.1, T - 0.004, T, steel)
        }
        if (o.vision)
          W.b(
            o.double ? (p + q) / 2 - 0.1 : hs + dir * 0.1,
            o.double ? (p + q) / 2 + 0.1 : hs + dir * 0.28,
            1.15,
            1.8,
            T - 0.003,
            T,
            dkglass,
          )
        if (o.kick) W.b(p + 0.02, q - 0.02, 0.02, 0.26, T - 0.003, T, steel)
        if (o.panels) {
          for (const [y0, y1] of [
            [0.18, 0.86],
            [1.12, 1.92],
          ])
            W.b(p + 0.13, q - 0.13, y0, y1, T - 0.01, T, o.panel ?? lf)
        }
      })
      W.b(a, b, -0.001, 0.006, 0, 0.14, steel)
      W.b(a, b, 0, h, T + 0.06, T + 0.09, black)
    }
    K.sign = (W, s, y, w, h, m, t = -0.012) => {
      W.b(s - w / 2, s + w / 2, y - h / 2, y + h / 2, t, 0, m)
      W.take(s, w)
    }
    K.text = (t, o = {}) =>
      B.decal(
        o.w || 128,
        o.h || 128,
        (g, w, h) => {
          g.fillStyle = o.bg || '#e8e6df'
          g.fillRect(0, 0, w, h)
          if (o.bar) {
            g.fillStyle = o.bar
            g.fillRect(0, h * 0.8, w, h * 0.2)
          }
          g.fillStyle = o.fg || '#23272b'
          g.textAlign = 'center'
          g.textBaseline = 'middle'
          let f = o.size || h * 0.62
          g.font = `${o.wt || 'bold'} ${f}px ${o.font || 'Helvetica, Arial, sans-serif'}`
          const tw = g.measureText(t).width
          if (tw > w * 0.86) {
            f *= (w * 0.86) / tw
            g.font = `${o.wt || 'bold'} ${f}px ${o.font || 'Helvetica, Arial, sans-serif'}`
          }
          g.fillText(t, w / 2, h * (o.bar ? 0.42 : o.sub ? 0.42 : 0.53))
          if (o.sub) {
            g.font = `600 ${h * 0.12}px Helvetica, Arial, sans-serif`
            g.fillText(o.sub, w / 2, h * 0.84)
          }
        },
        o,
      )
    K.exit = (W, s, y, on = 1) => {
      const g = R.pick([
        ['#0c6b35', '#eafff0'],
        ['#0c6b35', '#eafff0'],
        ['#f3f1ec', '#b01c14'],
      ])
      const m = K.text('EXIT', { w: 128, h: 56, bg: g[0], fg: g[1], e: on ? 1.5 : 0, size: 42 })
      W.b(s - 0.17, s + 0.17, y - 0.075, y + 0.075, -0.05, 0, m)
    }
    K.exitHang = (x, d, h) => {
      const m = K.text('EXIT', { w: 128, h: 56, bg: '#0c6b35', fg: '#eafff0', e: 1.5, size: 42 })
      B.b(x - 0.17, x + 0.17, h - 0.27, h - 0.12, d, d + 0.035, m)
      B.cy(x, h - 0.12, h, d + 0.017, 0.008, dkmetal)
    }
    K.art = (W, s, y, w, h, fr) => {
      const pal = R.pick([
          ['#c7b79a', '#6d7c78', '#a4583c', '#2f3b42'],
          ['#d9d3c4', '#8a9a8b', '#40544d', '#c9a25e'],
          ['#cfd3d6', '#5c7288', '#2c3c50', '#b7a58c'],
          ['#e0dacb', '#b7694a', '#6a2f28', '#d6a65b'],
        ]),
        ty = R.i(0, 2),
        sd = R.i(0, 1e6)
      const m = B.decal(120, Math.round((120 * h) / w), (g, W2, H2) => {
        const q = makeRng(sd)
        g.fillStyle = pal[0]
        g.fillRect(0, 0, W2, H2)
        if (ty === 0)
          for (let i = 0; i < 6; i++) {
            g.fillStyle = q.pick(pal)
            g.fillRect(
              q.r(0, W2 * 0.7),
              q.r(0, H2 * 0.7),
              q.r(W2 * 0.1, W2 * 0.5),
              q.r(H2 * 0.1, H2 * 0.5),
            )
          }
        else if (ty === 1)
          for (let i = 0; i < 5; i++) {
            g.fillStyle = pal[1 + (i % 3)]
            g.beginPath()
            g.moveTo(0, H2 * (0.35 + i * 0.14))
            for (let x = 0; x <= W2; x += 8)
              g.lineTo(
                x,
                H2 * (0.35 + i * 0.14 + 0.07 * Math.sin((x / W2) * q.r(3, 8) + q.r(0, 6))),
              )
            g.lineTo(W2, H2)
            g.lineTo(0, H2)
            g.fill()
          }
        else
          for (let i = 0; i < 5; i++) {
            g.fillStyle = pal[1 + (i % 3)]
            g.beginPath()
            g.arc(q.r(0.2, 0.8) * W2, q.r(0.2, 0.8) * H2, q.r(0.08, 0.3) * W2, 0, 7)
            g.fill()
          }
        g.strokeStyle = '#efece4'
        g.lineWidth = 16
        g.strokeRect(0, 0, W2, H2)
      })
      W.b(s - w / 2, s + w / 2, y - h / 2, y + h / 2, -0.022, 0, fr ?? black)
      W.b(
        s - w / 2 + 0.018,
        s + w / 2 - 0.018,
        y - h / 2 + 0.018,
        y + h / 2 - 0.018,
        -0.024,
        -0.021,
        m,
      )
      W.take(s, w)
    }
    K.notice = (W, s, y) => {
      const n = R.i(2, 5)
      const cork = M('#a98a5e', 0.9, { p: 'rough' })
      W.b(s - 0.45, s + 0.45, y - 0.32, y + 0.32, -0.02, 0, steel)
      W.b(s - 0.43, s + 0.43, y - 0.3, y + 0.3, -0.022, -0.019, cork)
      for (let i = 0; i < n; i++) {
        const sd = R.i(0, 99999),
          m = B.decal(48, 64, (g, w, h) => {
            const q = makeRng(sd)
            g.fillStyle = q.pick(['#f4f2ea', '#f2f0e2', '#e9e4b9', '#dfe8ee'])
            g.fillRect(0, 0, w, h)
            g.fillStyle = q.pick(['#333', '#234a7a', '#7a2a23'])
            g.fillRect(6, 6, w - 12, 7)
            g.fillStyle = '#888'
            for (let y = 19; y < h - 8; y += 5) g.fillRect(6, y, q.r(0.4, 0.78) * w, 2)
          })
        const cx = s - 0.32 + i * 0.16,
          cy = y + R.r(-0.1, 0.1)
        W.b(cx - 0.07, cx + 0.07, cy - 0.095, cy + 0.095, -0.0235, -0.021, m)
      }
      W.take(s, 0.95)
    }
    K.ext = (W, s) => {
      W.cy(s, 0.52, 0.98, -0.1, 0.068, red)
      W.cy(s, 0.98, 1.05, -0.1, 0.022, black)
      W.b(s - 0.05, s + 0.03, 1.04, 1.07, -0.125, -0.075, black)
      W.b(s - 0.02, s + 0.02, 0.75, 0.8, -0.1, 0, dkmetal)
      const m = K.text('FIRE', {
        w: 64,
        h: 80,
        bg: '#b3221b',
        fg: '#fff',
        sub: 'EXTINGUISHER',
        size: 22,
      })
      K.sign(W, s, 1.62, 0.16, 0.2, m, -0.004)
    }
    K.group = (x, d, ang) => {
      const c = Math.cos(ang),
        s = Math.sin(ang),
        at = (lx, lz) => [x + c * lx + s * lz, d + s * lx - c * lz]
      return {
        b(x0, x1, y0, y1, z0, z1, m) {
          const [X, D] = at((x0 + x1) / 2, (z0 + z1) / 2)
          if (Math.abs(ang) < 1e-3) B.b(x + x0, x + x1, y0, y1, d - z1, d - z0, m)
          else B.rb(X, y0, y1, D, (x1 - x0) / 2, (z1 - z0) / 2, ang, m)
        },
        cy(lx, lz, y0, y1, r, m) {
          const [X, D] = at(lx, lz)
          B.cy(X, y0, y1, D, r, m)
        },
      }
    }
    K.chair = (x, d, a, m) => {
      const g = K.group(x, d, a)
      g.b(-0.23, 0.23, 0.43, 0.48, -0.23, 0.23, m)
      g.b(-0.22, 0.22, 0.58, 0.9, -0.25, -0.215, m)
      for (const i of [-0.2, 0.2]) {
        g.cy(i, 0.2, 0, 0.43, 0.012, dkmetal)
        g.cy(i, -0.22, 0, 0.88, 0.012, dkmetal)
      }
    }
    K.officeChair = (x, d, a, m) => {
      const g = K.group(x, d, a)
      g.b(-0.24, 0.24, 0.44, 0.52, -0.24, 0.24, m)
      g.b(-0.22, 0.22, 0.6, 1.02, -0.29, -0.23, m)
      g.cy(0, 0, 0.1, 0.44, 0.028, dkmetal)
      g.b(-0.29, 0.29, 0.05, 0.09, -0.025, 0.025, black)
      g.b(-0.025, 0.025, 0.05, 0.09, -0.29, 0.29, black)
      for (const i of [-0.28, 0.28]) g.b(i - 0.025, i + 0.025, 0.62, 0.66, -0.18, 0.12, black)
    }
    K.sofa = (x, d, a, w, m) => {
      const g = K.group(x, d, a),
        h = w / 2
      g.b(-h, h, 0.12, 0.3, -0.4, 0.4, m)
      g.b(-h, h, 0.3, 0.78, -0.42, -0.22, m)
      g.b(-h, -h + 0.16, 0.3, 0.58, -0.4, 0.4, m)
      g.b(h - 0.16, h, 0.3, 0.58, -0.4, 0.4, m)
      const n = Math.round((w - 0.32) / 0.62),
        cw = (w - 0.34) / n
      for (let i = 0; i < n; i++)
        g.b(-h + 0.17 + i * cw + 0.006, -h + 0.17 + (i + 1) * cw - 0.006, 0.3, 0.45, -0.22, 0.39, m)
      for (const i of [-h + 0.08, h - 0.08])
        for (const j of [-0.34, 0.34]) g.cy(i, j, 0, 0.12, 0.018, dkmetal)
    }
    K.table = (x, d, w, l, h, m, a = 0) => {
      const g = K.group(x, d, a)
      g.b(-w / 2, w / 2, h - 0.035, h, -l / 2, l / 2, m)
      for (const i of [-w / 2 + 0.05, w / 2 - 0.05])
        for (const j of [-l / 2 + 0.05, l / 2 - 0.05]) g.cy(i, j, 0, h - 0.035, 0.016, dkmetal)
    }
    K.plant = (x, d, s = 1) => {
      const pot = M(R.pick(['#8d8a84', '#3c3d3e', '#c9c4b8', '#7a5a45']), 0.6)
      B.cy(x, 0, 0.34 * s, d, 0.17 * s, pot)
      B.cy(x, 0.34 * s, 0.345 * s, d, 0.15 * s, M('#2a211a', 0.9))
      const l1 = M('#3f5f38', 0.45),
        l2 = M('#57743f', 0.45),
        l3 = M('#2f4a30', 0.45)
      const n = 26
      for (let i = 0; i < n; i++) {
        const a = i * 2.399,
          r = (0.02 + 0.2 * Math.sqrt(i / n)) * s,
          h0 = (0.36 + 0.1 * R()) * s,
          h1 = h0 + (0.75 - (0.45 * i) / n + R.r(-0.08, 0.12)) * s
        const steps = 3
        for (let k = 0; k < steps; k++) {
          const q = r + (k * 0.035 + k * k * 0.012) * s * (0.4 + (1.6 * i) / n)
          B.rb(
            x + Math.cos(a) * q,
            h0 + ((h1 - h0) * k) / steps,
            h0 + ((h1 - h0) * (k + 1.08)) / steps,
            d + Math.sin(a) * q,
            (0.03 - 0.007 * k) * s,
            0.004,
            a + 1.4 + k * 0.15,
            [l1, l2, l3][i % 3],
          )
        }
      }
    }
    K.bin = (x, d, m) => {
      B.cy(x, 0, 0.62, d, 0.17, m ?? dkmetal)
      B.cy(x, 0.62, 0.64, d, 0.175, black)
    }
    K.cooler = (x, d, a) => {
      const g = K.group(x, d, a),
        w = M('#d7d8d6', 0.4)
      g.b(-0.16, 0.16, 0, 0.98, -0.16, 0.16, w)
      g.b(-0.12, 0.12, 0.62, 0.84, 0.155, 0.17, black)
      g.cy(0, 0, 0.98, 1.02, 0.07, w)
      B.cy(x, 1.02, 1.38, d, 0.135, M('#86a9bd', 0.12))
    }
    K.copier = (x, d, a) => {
      const g = K.group(x, d, a),
        w = M('#cfcfca', 0.5),
        k = M('#5c6064', 0.5)
      g.b(-0.32, 0.32, 0.06, 0.92, -0.3, 0.3, w)
      g.b(-0.3, 0.3, 0.14, 0.3, 0.3, 0.312, k)
      g.b(-0.3, 0.3, 0.33, 0.49, 0.3, 0.312, k)
      g.b(-0.32, 0.32, 0.94, 1.08, -0.3, 0.28, k)
      g.b(0.08, 0.3, 1.0, 1.03, 0.28, 0.4, black)
      g.b(-0.58, -0.32, 0.55, 0.6, -0.2, 0.2, w)
    }
    K.vending = (W, s) => {
      const m = B.decal(
        150,
        240,
        (g, w, h) => {
          g.fillStyle = '#11161c'
          g.fillRect(0, 0, w, h)
          g.fillStyle = '#dfe9ef'
          g.fillRect(8, 26, w * 0.68, h - 70)
          for (let r = 0; r < 6; r++) {
            g.fillStyle = '#8b979f'
            g.fillRect(8, 26 + (r + 1) * 28, w * 0.68, 3)
            for (let c = 0; c < 7; c++) {
              g.fillStyle = ['#c23b2a', '#2f6fb0', '#e0b13a', '#3f8a4e', '#d9d9d9', '#7a3f8a'][
                (r * 5 + c * 3 + r * c) % 6
              ]
              g.fillRect(12 + c * 14, 26 + r * 28 + 8, 10, 20)
            }
          }
          g.fillStyle = '#3b7fc4'
          g.fillRect(0, 0, w, 20)
          g.fillStyle = '#444c54'
          g.fillRect(w * 0.78, 60, w * 0.16, 70)
          g.fillStyle = '#7fe08a'
          g.fillRect(w * 0.8, 66, w * 0.12, 10)
          g.fillStyle = '#05070a'
          g.fillRect(12, h - 36, w * 0.62, 24)
        },
        { e: 2.1 },
      )
      W.b(s - 0.47, s + 0.47, 0.06, 1.86, -0.82, -0.02, M('#20262d', 0.35))
      W.b(s - 0.45, s + 0.45, 0.1, 1.84, -0.826, -0.819, m)
      W.take(s, 1.0)
    }
    K.boxes = (x, d, n, sp = 0.8) => {
      const cs = [
        M('#a57f55', 0.85, { p: 'card' }),
        M('#b38d61', 0.85, { p: 'card' }),
        M('#977248', 0.85, { p: 'card' }),
      ]
      for (let i = 0; i < n; i++) {
        const w = R.r(0.28, 0.55),
          h = R.r(0.22, 0.42),
          l = R.r(0.28, 0.5),
          px = x + R.r(-sp, sp),
          pd = d + R.r(-sp, sp) * 0.6,
          a = R.r(-0.35, 0.35)
        B.rb(px, 0, h, pd, w / 2, l / 2, a, cs[i % 3])
        if (R.c(0.55)) {
          const h2 = R.r(0.18, 0.34)
          B.rb(
            px + R.r(-0.04, 0.04),
            h,
            h + h2,
            pd + R.r(-0.03, 0.03),
            w * 0.42,
            l * 0.42,
            a + R.r(-0.2, 0.2),
            cs[(i + 1) % 3],
          )
        }
      }
    }
    K.cart = (x, d, a) => {
      const g = K.group(x, d, a),
        t = M('#6f7478', 0.5)
      for (const y of [0.18, 0.52, 0.86]) g.b(-0.25, 0.25, y, y + 0.025, -0.42, 0.42, t)
      for (const i of [-0.24, 0.24])
        for (const j of [-0.41, 0.41]) {
          g.cy(i, j, 0.08, 0.98, 0.012, steel)
          g.cy(i, j, 0, 0.09, 0.035, rubber)
        }
      g.b(-0.18, 0.1, 0.545, 0.7, -0.3, 0.0, white)
      g.b(-0.2, 0.16, 0.885, 1.0, -0.1, 0.32, M('#8fa3ae', 0.7))
    }
    K.mop = (x, d) => {
      const y = M('#c9a21f', 0.45)
      const g = K.group(x, d, R.r(-0.5, 0.5))
      g.b(-0.17, 0.17, 0.1, 0.42, -0.22, 0.22, y)
      g.b(-0.15, 0.15, 0.42, 0.58, -0.22, -0.04, y)
      g.cy(0.05, 0.1, 0.15, 1.42, 0.013, M('#a78b5f', 0.7))
      g.b(-0.02, 0.12, 0.18, 0.36, 0.02, 0.18, M('#cfcabd', 0.9))
      for (const i of [-0.14, 0.14]) for (const j of [-0.18, 0.18]) g.cy(i, j, 0, 0.1, 0.03, rubber)
    }
    K.wetSign = (x, d) => {
      const m = K.text('⚠', {
        w: 64,
        h: 128,
        bg: '#e2bd1c',
        fg: '#1b1b1b',
        size: 44,
        sub: 'WET FLOOR',
      })
      const g = K.group(x, d, 0)
      g.b(-0.15, 0.15, 0.0, 0.62, 0.09, 0.105, m)
      g.b(-0.15, 0.15, 0.0, 0.62, -0.105, -0.09, M('#d8b21c', 0.5))
      g.b(-0.05, 0.05, 0.6, 0.64, -0.105, 0.105, M('#d8b21c', 0.5))
    }
    K.ladder = (W, s) => {
      const a = M('#b8b6ae', 0.35, { m: 1 })
      for (const i of [-0.21, 0.21]) W.b(s + i - 0.012, s + i + 0.012, 0, 2.3, -0.1, -0.04, a)
      for (let y = 0.28; y < 2.2; y += 0.29) W.cs(s - 0.21, s + 0.21, y, -0.07, 0.014, a)
      W.take(s, 0.5)
    }
    // ceiling fixtures
    K.troffer = (x, d, w, l, y, tint, E, focus = 1.25) => {
      const on = E > 0,
        m = on ? M(mulc(tint, E), 0.5, { e: 1 }) : M('#b9b9b4', 0.5)
      B.b(
        x - w / 2 - 0.02,
        x + w / 2 + 0.02,
        y - 0.012,
        y,
        d - l / 2 - 0.02,
        d + l / 2 + 0.02,
        white,
      )
      B.b(x - w / 2, x + w / 2, y - 0.016, y - 0.004, d - l / 2, d + l / 2, m)
      if (on) B.light([x, y - 0.017, Z0 - d], [w / 2, 0, 0], [0, 0, l / 2], mulc(tint, E), focus)
    }
    K.strip = (x, d, along, len, y, tint, E, hang = 0) => {
      const on = E > 0,
        m = on ? M(mulc(tint, E), 0.5, { e: 1 }) : M('#c4c4be', 0.5),
        hx = along ? 0.035 : len / 2,
        hd = along ? len / 2 : 0.035
      B.b(x - hx - 0.03, x + hx + 0.03, y - 0.05, y, d - hd - 0.03, d + hd + 0.03, white)
      B.b(x - hx, x + hx, y - 0.085, y - 0.05, d - hd, d + hd, m)
      if (hang)
        for (const q of [-0.8, 0.8])
          B.cy(
            x + (along ? 0 : (q * len) / 2),
            y,
            y + hang,
            d + (along ? (q * len) / 2 : 0),
            0.004,
            dkmetal,
          )
      if (on) B.light([x, y - 0.086, Z0 - d], [hx, 0, 0], [0, 0, hd], mulc(tint, E), 1)
    }
    K.down = (x, d, y, tint, E, focus = 2.4, r = 0.065) => {
      const on = E > 0
      B.cy(x, y - 0.006, y, d, r + 0.02, white)
      B.cy(x, y - 0.01, y - 0.002, d, r, on ? M(mulc(tint, E), 0.5, { e: 1 }) : M('#8d8d88', 0.4))
      if (on)
        B.light([x, y - 0.011, Z0 - d], [r * 0.886, 0, 0], [0, 0, r * 0.886], mulc(tint, E), focus)
    }
    K.dome = (x, d, y, tint, E) => {
      const on = E > 0
      B.cy(x, y - 0.025, y, d, 0.19, chrome)
      B.cy(
        x,
        y - 0.1,
        y - 0.025,
        d,
        0.165,
        on ? M(mulc(tint, E), 0.5, { e: 1 }) : M('#c9c7be', 0.5),
      )
      if (on) B.light([x, y - 0.101, Z0 - d], [0.146, 0, 0], [0, 0, 0.146], mulc(tint, E), 1)
    }
    K.sconce = (W, s, y, tint, E, m) => {
      W.b(s - 0.045, s + 0.045, y - 0.14, y + 0.14, -0.012, 0, m)
      W.b(
        s - 0.06,
        s + 0.06,
        y - 0.1,
        y + 0.1,
        -0.1,
        -0.03,
        E > 0 ? M(mulc(tint, E), 0.6, { e: 1 }) : M('#cfc6b2', 0.7),
      )
      if (E > 0) {
        const [x, d] = W.pt(s, -0.065)
        W.light(s, y, -0.101, 0.06, 0.1, mulc(tint, E), 1)
        B.light([x, y + 0.101, Z0 - d], [0.045, 0, 0], [0, 0, -0.045], mulc(tint, E * 2.4), 1)
        B.light([x, y - 0.101, Z0 - d], [0.045, 0, 0], [0, 0, 0.045], mulc(tint, E * 2.4), 1)
      }
      W.take(s, 0.16)
    }
    // near wall either side of the lift
    K.front = (xl, xr, h, m, base) => {
      B.b(xl, -HWID, 0, h, -0.2, 0, m)
      B.b(HWID, xr, 0, h, -0.2, 0, m)
      B.b(-HWID, HWID, 2.42, h, -0.2, 0, m)
      if (base !== undefined) {
        B.b(xl, -HWID - 0.1, 0, 0.09, 0, 0.012, base)
        B.b(HWID + 0.1, xr, 0, 0.09, 0, 0.012, base)
      }
    }
    K.slab = (xl, xr, d0, d1, h, mf, mc) => {
      B.b(xl, xr, -0.12, 0, d0, d1, mf)
      if (mc !== undefined) B.b(xl, xr, h, h + 0.12, d0, d1, mc)
    }
    return K
  }

  /* Corridor skeletons shared by the finished floors. Returns wall frames for dressing. */
  function corridor(K, st, layout) {
    K.tag = layout
    const { B, R } = K,
      h = st.h,
      out = { frames: [], layout }
    let li = 0
    const lamp = (x, d, along) => {
      st.lamp(x, d, along, K.lit(li), li)
      li++
    }
    const F = (k, p, s0, s1, m, o = {}) => {
      const W = K.frame(k, p)
      W.s0 = s0
      W.s1 = s1
      W.m = m
      W.o = o
      out.frames.push(W)
      return W
    }
    const doors = (W, a, b, first) => {
      if (!st.door) return
      let s = first ?? a + R.r(0.9, 1.6)
      while (s < b - 0.7) {
        if (R.c(st.doorP ?? 0.9)) st.door(W, s)
        s += st.every * R.r(0.88, 1.12)
      }
    }
    if (layout === 'straight' || layout === 'elbow') {
      const xl = -(st.wl ?? R.r(0.85, 1.25)),
        xr = st.wr ?? R.r(1.35, 2.0),
        L = layout === 'elbow' ? R.r(5.2, 8) : (st.len ?? R.r(13, 28))
      Object.assign(out, { xl, xr, L })
      K.slab(xl, xr, 0, L, h, st.floor, st.ceil)
      K.front(xl, xr, h, st.wall, st.base)
      const Lw = F('L', xl, 0, L, st.wall),
        Rw = F('R', xr, 0, L, st.wall),
        E = F('F', L, xl, xr, st.end ?? st.wall)
      out.main = Rw
      out.end = E
      out.left = Lw
      if (layout === 'elbow') {
        const w = R.r(1.8, 2.3),
          X = xr + R.r(7, 12)
        Rw.ops.push({ s: L - w / 2, w, h, hole: 1 })
        K.slab(xr, X, L - w, L, h, st.floor, st.ceil)
        F('N', L - w, xr + 0.14, X, st.wall)
        const F2 = F('F', L, xr, X, st.wall),
          C = F('L', -1, 0, 0, st.wall)
        C.skip = 1
        B.b(X, X + 0.1, 0, h, L - w, L, st.wall)
        doors(F2, xr + 0.4, X)
        F2.o = {}
        for (let x = xr + st.sp * 0.4; x < X; x += st.sp) lamp(x, L - w / 2, 0)
        doors(Rw, 1.2, L - w - 0.4)
      } else doors(Rw, 1.2, L)
      doors(Lw, 0.8, L)
      if (layout === 'straight' && st.endDoor && R.c(0.75)) st.endDoor(E, (xl + xr) / 2)
      const c = (xl + xr) / 2
      for (let d = st.first ?? R.r(1.0, 1.7); d < L - 0.4; d += st.sp) lamp(c, d, 1)
    } else if (layout === 'cross') {
      const w = R.r(2.0, 2.9),
        X0 = -7,
        X1 = 10
      Object.assign(out, { xl: X0, xr: X1, L: w })
      K.slab(X0, X1, 0, w, h, st.floor, st.ceil)
      K.front(X0, X1, h, st.wall, st.base)
      const W = F('F', w, X0, X1, st.wall)
      out.main = W
      F('R', X1, 0, w, st.wall)
      F('L', X0, 0, w, st.wall)
      doors(W, X0, X1, R.r(1.2, 1.9) - 3 * st.every)
      for (let x = R.r(0.1, 1) - 3 * st.sp; x < X1; x += st.sp) if (x > X0) lamp(x, w / 2, 0)
    } else {
      // tee: lift lobby, then a corridor leading away
      const ld = R.r(2.1, 3.0),
        a = R.r(-0.05, 0.7),
        cw = st.cw ?? R.r(1.8, 2.5),
        L = ld + (st.len ?? R.r(12, 26)),
        X0 = -R.r(2.5, 5),
        X1 = R.r(4, 7)
      Object.assign(out, { xl: a, xr: a + cw, L, ld, X0, X1 })
      K.slab(X0, X1, 0, ld, h, st.floor, st.ceil)
      K.slab(a, a + cw, ld, L, h, st.floor, st.ceil)
      K.front(X0, X1, h, st.wall, st.base)
      const f1 = F('F', ld, X0, a, st.wall),
        f2 = F('F', ld, a + cw, X1, st.wall)
      F('L', X0, 0, ld, st.wall)
      F('R', X1, 0, ld, st.wall)
      const Lw = F('L', a, ld + 0.14, L, st.wall),
        Rw = F('R', a + cw, ld + 0.14, L, st.wall),
        E = F('F', L, a, a + cw, st.end ?? st.wall)
      out.main = Rw
      out.left = Lw
      out.end = E
      out.lobby = f2
      out.lobbyL = f1
      doors(Rw, ld + 0.4, L)
      doors(Lw, ld + 0.4, L)
      if (st.endDoor && R.c(0.75)) st.endDoor(E, a + cw / 2)
      lamp(R.r(-0.2, 0.4), ld / 2, 0)
      lamp(X1 - 1.6, ld / 2, 0)
      for (let d = ld + st.sp * 0.55; d < L - 0.4; d += st.sp) lamp(a + cw / 2, d, 1)
    }
    out.finish = () => {
      for (const W of out.frames)
        if (!W.skip) K.wall(W, W.s0, W.s1, h, W.m, { base: st.base, baseH: st.baseH })
    }
    return out
  }
  const spot = (R, W, a, b, w) => {
    for (let i = 0; i < 24; i++) {
      const s = R.r(a, b)
      if (W.free(s, w)) return s
    }
    return null
  }

  const FLOORS = {
    office(K) {
      const { R, M, label } = K,
        h = R.r(2.62, 2.85),
        wc = R.pick(['#d6d2c7', '#cdcfcc', '#d9d4c3', '#c6cbce', '#d0c9bc']),
        cp = R.pick([
          ['#50565e', '#3e454e'],
          ['#5d584f', '#4b473f'],
          ['#46525d', '#5b666f'],
          ['#626466', '#4b4d4f'],
          ['#54484a', '#665a58'],
        ]),
        ac = R.pick(['#5f7684', '#7e8c74', '#a98b5e', '#8c5548', '#c9c4b7', '#4c5a66'])
      const wood = R.pick([
          ['#a67c4f', '#8a6239'],
          ['#c7a77a', '#b08d5d'],
          ['#6b4a30', '#533722'],
          ['#b9b6ae', '#aaa79f'],
        ]),
        leaf = M(wood[0], 0.42, { p: 'wood', c2: wood[1] }),
        fr = M(R.pick(['#8c8d8c', '#5a5c5e', '#c5c2b8']), 0.4),
        tint = R.pick([TINT.cool, TINT.neutral, TINT.neutral, TINT.green]),
        big = R.c(0.6),
        E = R.r(5.4, 7.2)
      let n = R.i(1, 20)
      const plate = () =>
        K.text(label + String(n++).padStart(2, '0'), {
          w: 96,
          h: 56,
          bg: '#4d5358',
          fg: '#eceae4',
          size: 32,
        })
      const st = {
        h,
        wall: M(wc, 0.7, { p: 'paint', b: 0.5 }),
        end: M(R.c(0.5) ? ac : wc, 0.7, { p: 'paint', b: 0.4 }),
        floor: M(cp[0], 0.95, { p: 'carpet', c2: cp[1], a: R.r(3, 11) }),
        ceil: M('#d3d2cb', 0.9, { p: 'ceil', a: 0.6 }),
        base: M('#3b3c3d', 0.6),
        sp: big ? 2.6 : 2.2,
        every: R.r(2.8, 4.2),
        lamp: (x, d, al, k) =>
          K.troffer(
            x,
            d,
            al ? 0.58 : big ? 1.18 : 0.58,
            al ? (big ? 1.18 : 0.58) : 0.58,
            h,
            tint,
            k * E * (big ? 1 : 1.7),
          ),
        door: (W, s) => {
          K.door(W, s, { leaf, frame: fr, vision: R.c(0.35), flip: R.c(0.5) })
          if (W.free(s + 0.72, 0.2)) K.sign(W, s + 0.72, 1.52, 0.17, 0.1, plate(), -0.006)
        },
        endDoor: (W, s) => {
          K.door(W, s, { leaf, frame: fr, double: 1, w: 1.5, vision: 1 })
          K.exit(W, s, 2.34)
        },
      }
      const c = corridor(K, st, R.pick(['straight', 'tee', 'tee', 'cross', 'elbow'])),
        W = c.main
      const lv = K.text(label, { bg: ac, fg: '#f2f0ea', bar: '#2c3136' })
      const L = c.lobby && c.xr < 1.4 ? c.lobby : W,
        a = c.layout === 'cross' ? 0.1 : L === W ? (c.ld ? c.ld + 0.4 : 1.6) : c.xr + 0.3
      const s0 = spot(R, L, a, a + 1.3, 0.4)
      if (s0 !== null) K.sign(L, s0, 1.62, 0.34, 0.34, lv)
      for (let i = 0; i < 4; i++) {
        const s = spot(R, W, a + 0.5, Math.min(W.s1 - 0.5, a + 9), 0.8)
        if (s !== null)
          R.c(0.7) ? K.art(W, s, 1.5, R.r(0.5, 0.8), R.r(0.5, 0.75)) : K.notice(W, s, 1.5)
      }
      const s2 = spot(R, W, a + 0.5, Math.min(W.s1 - 0.5, a + 7), 0.4)
      if (s2 !== null)
        R.c(0.5)
          ? K.ext(W, s2)
          : (() => {
              const [x, d] = W.pt(s2, -0.24)
              K.cooler(x, d, c.layout === 'cross' ? 0 : -1.57)
              W.take(s2, 0.4)
            })()
      if (R.c(0.5) && c.end) K.plant(c.xl + 0.32, c.L - 0.35, 1.1)
      if (R.c(0.35) && c.end) {
        const s = spot(R, W, a + 1, Math.min(W.s1 - 1, a + 8), 1.2)
        if (s !== null) {
          const [x, d] = W.pt(s, -0.36)
          K.copier(x, d, -1.5708)
          W.take(s, 0.9)
        }
      }
      c.finish()
    },
    openoffice(K) {
      const { B, R, M, label } = K,
        h = R.r(2.75, 3.0),
        tint = R.pick([TINT.cool, TINT.neutral]),
        wall = M(R.pick(['#d2cfc5', '#c7cbcd']), 0.7, { p: 'paint', b: 0.4 }),
        X0 = -5,
        X1 = 13,
        D = R.r(13, 19),
        cp = R.pick([
          ['#565b61', '#474c53'],
          ['#5f5a52', '#514c45'],
          ['#4a5660', '#5a666f'],
        ])
      K.slab(
        X0,
        X1,
        0,
        D,
        h,
        M(cp[0], 0.95, { p: 'carpet', c2: cp[1], a: 6 }),
        M('#d3d2cb', 0.9, { p: 'ceil', a: 0.6 }),
      )
      K.front(X0, X1, h, wall, K.black)
      const W = K.frame('F', D),
        RW = K.frame('R', X1),
        LW = K.frame('L', X0)
      K.wall(RW, 0, D, h, wall)
      K.wall(LW, 0, D, h, wall)
      const lf = M('#a88457', 0.42, { p: 'wood', c2: '#8d6a41' })
      K.door(W, 4.2, { leaf: lf, frame: K.dkmetal, vision: 1 })
      K.exit(W, 4.2, 2.4)
      K.wall(W, X0, X1, h, wall, { base: K.black })
      let i = 0
      for (let d = 1.6; d < D; d += 3.0)
        for (let x = -1.4; x < X1 - 1; x += 3.1)
          if (i < 29) K.troffer(x, d, 0.58, 1.18, h, tint, K.lit(i++) * 6.2)
      const fab = M(R.pick(['#6d7a80', '#8a8475', '#5d6b74', '#7b7166']), 0.95, { p: 'fabric' }),
        top = M(R.pick(['#c9c4b6', '#b99c72', '#d6d4cd']), 0.5),
        chair = M(R.pick(['#26292c', '#2f4152', '#53322d']), 0.9, { p: 'fabric' }),
        x0 = R.r(1.3, 1.8),
        hp = R.r(1.12, 1.38)
      for (let r = 0; r < 4; r++) {
        const d = 3.1 + r * 3.0
        if (d + 1.6 > D) break
        for (let q = 0; q < 5; q++) {
          const x = x0 + q * 1.75
          if (R.c(0.04)) continue
          B.b(x, x + 1.72, 0.08, hp, d + 0.74, d + 0.79, fab)
          B.b(x - 0.025, x + 0.025, 0.08, hp, d, d + 1.5, fab)
          B.b(x + 1.0, x + 1.72, 0.7, 0.73, d + 0.06, d + 0.74, top)
          B.b(x + 0.03, x + 1.72, 0.7, 0.73, d + 0.14, d + 0.74, top)
          B.b(x + 0.03, x + 1.72, 0.7, 0.73, d + 0.79, d + 1.4, top)
          B.b(x + 1.3, x + 1.68, 0.06, 0.66, d + 0.2, d + 0.7, M('#8b8d8d', 0.5))
          if (R.c(0.8)) {
            B.b(x + 0.55, x + 1.05, 0.88, 1.17, d + 0.62, d + 0.645, K.black)
            B.b(x + 0.74, x + 0.86, 0.73, 0.9, d + 0.645, d + 0.67, K.black)
            B.b(x + 0.6, x + 0.98, 0.73, 0.745, d + 0.32, d + 0.45, K.black)
          }
          if (R.c(0.7)) {
            B.b(x + 0.55, x + 1.05, 0.88, 1.17, d + 0.9, d + 0.925, K.black)
            B.b(x + 0.74, x + 0.86, 0.73, 0.9, d + 0.88, d + 0.9, K.black)
          }
          if (R.c(0.3))
            B.b(x + 1.2, x + 1.45, 0.73, 0.73 + R.r(0.03, 0.14), d + 0.3, d + 0.6, K.white)
          K.officeChair(
            x + 0.8 + R.r(-0.12, 0.12),
            d - 0.22 + R.r(-0.1, 0.1),
            R.r(-0.8, 0.8),
            chair,
          )
        }
      }
      for (const [x, d] of [
        [-2, 5],
        [7.4, 5.6],
        [-2, 11],
        [7.4, 11.8],
      ])
        B.b(x - 0.25, x + 0.25, 0, h, d - 0.25, d + 0.25, wall)
      K.sign(
        K.frame('F', 5.35),
        7.4,
        1.6,
        0.34,
        0.34,
        K.text(label, { bg: '#3f5563', fg: '#f2f0ea' }),
      )
      if (R.c(0.7)) K.plant(0.75, 3.3, 1.15)
      K.bin(1.0, 2.7)
    },
    vacant(K) {
      // an unlet unit: carpet, columns, nothing else
      const { B, R, M } = K,
        h = R.r(2.7, 3.1),
        wall = M(R.pick(['#d5d1c6', '#cccdc8', '#cfc7b8']), 0.7, { p: 'paint', b: 0.9 }),
        X0 = -6,
        X1 = 14,
        D = R.r(16, 24),
        cp = R.pick([
          ['#6b655b', '#5b564e'],
          ['#53595f', '#474c52'],
          ['#5e5148', '#6d6056'],
        ]),
        tint = R.pick([TINT.neutral, TINT.green, TINT.cool])
      K.slab(
        X0,
        X1,
        0,
        D,
        h,
        M(cp[0], 0.95, { p: 'carpet', c2: cp[1], a: 4 }),
        M('#cfcec6', 0.9, { p: 'ceil', a: 0.6 }),
      )
      K.front(X0, X1, h, wall, K.white)
      const W = K.frame('F', D),
        RW = K.frame('R', X1),
        LW = K.frame('L', X0)
      K.door(W, 6.3, { leaf: M('#b7b3a8', 0.5), frame: K.white })
      K.wall(W, X0, X1, h, wall, { base: K.white })
      K.wall(RW, 0, D, h, wall, { base: K.white })
      K.wall(LW, 0, D, h, wall)
      for (let x = 2.6; x < X1; x += 5.2)
        for (let d = 4.6; d < D; d += 5.2) {
          B.b(x - 0.24, x + 0.24, 0, h, d - 0.24, d + 0.24, wall)
          B.b(x - 0.25, x + 0.25, 0, 0.09, d - 0.25, d + 0.25, K.white)
          if (R.c(0.5)) B.b(x - 0.04, x + 0.04, 0.28, 0.4, d - 0.246, d - 0.24, K.white)
        }
      let i = 0
      for (let d = 1.7; d < D; d += 3.6)
        for (let x = 0; x < X1; x += 3.4)
          if (i < 29) K.troffer(x, d, 0.58, 1.18, h, tint, K.lit(i++) * 6.4)
      if (R.c(0.6))
        K.officeChair(R.r(2, 4), R.r(5, 8), R.r(-2, 2), M('#2b2d30', 0.9, { p: 'fabric' }))
      if (R.c(0.5)) K.boxes(R.r(1.2, 3), R.r(3, 5), 3, 0.4)
      K.exit(W, 6.3, 2.38)
    },
    parking(K) {
      const { B, R, M, label } = K,
        h = R.r(2.75, 3.05),
        X0 = -11,
        X1 = 21,
        D = R.r(24, 34),
        con = M('#96938b', 0.8, { p: 'conc', a: 0.8 }),
        slab = M('#7d7a73', 0.62, { p: 'conc', a: 1, b: 5.2 }),
        cc = M('#8f8c84', 0.85, { p: 'conc', a: 0.4 }),
        band = lin(R.pick(['#c9a227', '#2f6f9c', '#a3452f', '#3f7d57', '#7d5a8c'])),
        col = M('#b5b2a9', 0.7, { p: 'paint', a: 1.25, c2: band, b: 1 }),
        line = M('#c9c5b4', 0.7, { p: 'rough' }),
        yel = M('#c8a02a', 0.7, { p: 'rough' }),
        tint = R.pick([TINT.cool, TINT.green, TINT.neutral, TINT.sodium])
      if (K.cond === 'emergency' && R.c(0.5)) K.force('dim')
      K.slab(X0, X1, 0, D, h, slab, cc)
      const wm = M('#a9a69d', 0.8, { p: 'block', a: 1, b: 1.25, c2: band })
      K.front(X0, X1, h, wm)
      const F = K.frame('F', D),
        RW = K.frame('R', X1),
        LW = K.frame('L', X0)
      for (const w of [
        [F, X0, X1],
        [RW, 0, D],
        [LW, 0, D],
      ])
        K.wall(w[0], w[1], w[2], h, wm)
      const cx = R.r(2.7, 3.6),
        gx = 7.4,
        gd = 7.8,
        d0 = R.r(4.2, 5.2)
      for (let x = cx - 2 * gx; x < X1; x += gx) {
        if (x < X0) continue
        for (let d = d0; d < D; d += gd) {
          B.b(x - 0.28, x + 0.28, 0, h, d - 0.28, d + 0.28, col)
          if (d < d0 + 1.5 || R.c(0.4))
            for (const q of [-1, 1]) {
              B.b(
                x - 0.31,
                x - 0.28,
                0.0,
                1.0,
                d + q * 0.28 - 0.03,
                d + q * 0.28 + 0.03,
                M('#c9a227', 0.6, { p: 'hazard', a: 0.28, c2: '#1c1c1c' }),
              )
            }
        }
        B.b(x - 0.22, x + 0.22, h - 0.32, h, 0, D, cc)
      }
      const S = K.text(label, {
        w: 160,
        h: 160,
        bg:
          '#' +
          band
            .map((v) =>
              Math.round(Math.pow(v, 1 / 2.2) * 255)
                .toString(16)
                .padStart(2, '0'),
            )
            .join(''),
        fg: '#f4f2ea',
      })
      K.frame('F', d0 - 0.28)
      B.b(cx - 0.25, cx + 0.25, 1.55, 2.05, d0 - 0.286, d0 - 0.28, S)
      B.b(cx - 0.286, cx - 0.28, 1.55, 2.05, d0 - 0.25, d0 + 0.25, S)
      // bays: painted lines and wheel stops
      const bayD = d0 + gd * 0.5 + 1
      for (let r = 0; r < 2; r++) {
        const bd = bayD + r * 11.5
        if (bd > D - 2) break
        for (let x = cx - 9.9; x < X1 - 1; x += 2.47) {
          if (x < X0 + 1) continue
          B.b(x - 0.05, x + 0.05, 0, 0.0025, bd - 2.4, bd + 2.6, line)
          if (R.c(0.8)) {
            B.b(x + 0.35, x + 2.1, 0, 0.11, bd + 2.0, bd + 2.16, R.c(0.85) ? con : yel)
          }
        }
      }
      B.b(-2.5, 3.0, 0, 0.0025, 1.55, 1.65, yel)
      for (let i = 0; i < 9; i++) B.rb(-2.2 + i * 0.62, 0, 0.0025, 1.0, 0.05, 0.62, 0.7, yel) // hatched keep-clear zone
      for (const x of [-1.5, 1.75]) {
        B.cy(x, 0, 1.0, 1.75, 0.06, M('#c9a227', 0.5))
        B.cy(x, 0.78, 0.88, 1.75, 0.062, K.white)
      }
      if (R.c(0.7)) {
        const ax = R.r(0.9, 1.8),
          ad = d0 + 1.6
        B.b(ax - 0.06, ax + 0.06, 0, 0.0025, ad, ad + 1.5, line)
        for (const q of [-1, 1])
          B.rb(ax + q * 0.17, 0, 0.0025, ad + 1.52, 0.05, 0.3, q * -0.65, line)
      }
      B.cd(cx - 0.75, h - 0.16, 0, D, 0.055, K.red)
      B.cd(cx - 1.05, h - 0.13, 0, D, 0.035, K.dkmetal)
      B.cx(X0, X1, h - 0.2, d0 + 1.2, 0.045, K.red)
      B.b(
        cx + 1.1,
        cx + 1.6,
        h - 0.42,
        h - 0.08,
        0,
        D,
        M('#a9adad', 0.4, { m: 1, p: 'galv', a: 1.2 }),
      )
      let i = 0
      for (let d = 2.0; d < D; d += 5.2)
        for (let x = cx - gx * 1.5 + 1.4; x < X1; x += gx * 0.5)
          if (x > -7 && i < 29) {
            K.strip(x, d, 0, 1.24, h - 0.34, tint, K.lit(i++) * 21)
          }
      K.exit(K.frame('F', D), 9, 2.3)
      if (R.c(0.35)) K.ext(K.frame('F', d0 - 0.28), cx - 7.4)
    },
    hotel(K) {
      const { B, R, M, label } = K,
        h = R.r(2.55, 2.75),
        pal = R.pick([
          { w: ['#c4b291', '#b7a37f'], c: ['#5b2a2a', '#a37a48'], d: ['#5a3a25', '#472c1a'] },
          { w: ['#a9b0a4', '#9ba397'], c: ['#2c3a3f', '#8c8464'], d: ['#4a3426', '#38261a'] },
          { w: ['#cbbfa9', '#bfb096'], c: ['#33384e', '#a08b5f'], d: ['#6d4a2e', '#5a3b22'] },
          { w: ['#b89f86', '#a88e74'], c: ['#46352c', '#8d6b45'], d: ['#d6cfbf', '#cbc3b1'] },
        ])
      const leaf = M(pal.d[0], 0.38, { p: 'wood', c2: pal.d[1] }),
        fr = M(R.c(0.5) ? pal.d[1] : '#ddd6c6', 0.45),
        brass = M('#b08d4c', 0.28, { m: 1 }),
        tint = R.pick([TINT.warm, TINT.warm, TINT.amber]),
        sc = R.c(0.65),
        E = R.r(75, 100)
      let n = R.i(1, 12)
      if (K.cond === 'emergency') K.force('dim')
      const st = {
        h,
        wall: M(pal.w[0], 0.8, {
          p: 'paper',
          c2: pal.w[1],
          a: R.pick([0.16, 0.24, 0.32]),
          b: R.i(0, 1),
        }),
        floor: M(pal.c[0], 0.95, {
          p: 'hotel',
          c2: pal.c[1],
          a: R.pick([0.45, 0.6, 0.8]),
          b: R.i(0, 2),
        }),
        ceil: M('#d9d3c5', 0.85, { p: 'paint' }),
        base: M(R.c(0.5) ? '#ded8c9' : pal.d[1], 0.5),
        baseH: 0.15,
        sp: 2.4,
        every: R.r(3.2, 4.0),
        wl: R.r(0.8, 1.0),
        wr: R.r(1.2, 1.55),
        cw: R.r(1.75, 2.0),
        lamp: (x, d, al, k) => K.down(x, d, h, tint, k * E * (sc ? 0.85 : 1.25), 2.2, 0.07),
        door: (W, s) => {
          K.door(W, s, { leaf, frame: fr, panels: 1, w: 0.94, flip: W.k === 'L' })
          const q = K.text(label + String(n).padStart(2, '0'), {
            w: 80,
            h: 56,
            bg: '#2a2622',
            fg: '#d8b978',
            font: 'Georgia, serif',
            size: 32,
          })
          n += 2
          if (W.free(s + 0.68, 0.16)) K.sign(W, s + 0.68, 1.55, 0.15, 0.105, q, -0.008)
          if (sc && W.free(s - 0.98, 0.2))
            K.sconce(W, s - 0.98, 1.78, tint, W.k === 'L' ? 0.0001 : K.lit(1) * 3.4, brass)
        },
        endDoor: null,
      }
      const c = corridor(K, st, R.pick(['straight', 'straight', 'tee', 'elbow', 'cross'])),
        W = c.main
      const cr = M('#ded8c9', 0.5)
      if (c.layout !== 'cross')
        for (const w of [c.left, c.main]) {
          w.b(w.s0, c.layout === 'elbow' && w === W ? c.L - 2.4 : w.s1, h - 0.09, h, -0.05, 0, cr)
        }
      if (c.end) {
        K.table((c.xl + c.xr) / 2, c.L - 0.25, 1.1, 0.36, 0.8, leaf)
        K.art(c.end, (c.xl + c.xr) / 2, 1.62, 0.9, 0.75, brass)
        const x = (c.xl + c.xr) / 2 - 0.35
        B.cy(x, 0.8, 1.05, c.L - 0.25, 0.05, brass)
        B.cy(x, 1.05, 1.27, c.L - 0.25, 0.12, M(mulc(tint, 3.2), 0.8, { e: 1 }))
      }
      const a = c.layout === 'cross' ? 0.1 : c.ld ? c.ld + 0.4 : 1.5,
        sg = K.text(label, {
          bg: '#2a2622',
          fg: '#d8b978',
          font: 'Georgia, serif',
          wt: 'normal',
          sub: `${label}01 – ${label}28`,
        }),
        L2 = c.lobby && c.xr < 1.5 ? c.lobby : W,
        a2 = L2 === W ? a : c.xr + 0.3
      const s0 = spot(R, L2, a2, a2 + 1.6, 0.36)
      if (s0 !== null) K.sign(L2, s0, 1.58, 0.3, 0.3, sg)
      for (let i = 0; i < 3; i++) {
        const s = spot(R, W, a + 0.6, Math.min(W.s1 - 0.5, a + 10), 0.75)
        if (s !== null) K.art(W, s, 1.52, R.r(0.45, 0.65), R.r(0.55, 0.8), R.c(0.5) ? brass : leaf)
      }
      if (c.lobby && R.c(0.7)) {
        const x = c.xr + 0.75
        if (c.lobby.free(x, 0.9))
          K.sofa(x, c.ld - 0.5, 3.14159, 1.1, M(pal.c[1], 0.95, { p: 'fabric' }))
      }
      if (R.c(0.4)) {
        const s = spot(R, W, a + 1.5, a + 7, 0.5)
        if (s !== null) {
          const [x, d] = W.pt(s, -0.2)
          B.b(x - 0.14, x + 0.14, 0, 0.015, d - 0.2, d + 0.2, steelTray(K))
          B.cy(x - 0.02, 0.015, 0.1, d - 0.06, 0.06, K.white)
          B.b(x - 0.08, x + 0.1, 0.015, 0.03, d + 0.02, d + 0.16, K.white)
        }
      }
      c.finish()
    },
    apartment(K) {
      const { B, R, M, label } = K,
        h = R.r(2.5, 2.65),
        wc = R.pick([
          ['#cfc6b1', '#a8987a'],
          ['#c5cbc4', '#7f9187'],
          ['#d3cbbf', '#9a7f6d'],
          ['#c9c8c3', '#75808a'],
        ]),
        dc = R.pick(['#5c3b2a', '#2f4a45', '#6a2b26', '#3c4656', '#7a7468', '#8a6b48']),
        vinyl = R.c(0.55),
        tint = R.pick([TINT.warm, TINT.neutral, TINT.warm]),
        leaf = M(dc, 0.4),
        fr = M('#d3cdbf', 0.45),
        E = R.r(7, 10)
      let n = R.i(0, 3)
      const AB = 'ABCDEFGHJKLMNPQRSTUV'
      const mats = ['#6b5a44', '#4a4b48', '#7c3f33', '#54624f']
      const st = {
        h,
        wall: M(wc[0], 0.7, { p: 'paint', a: R.c(0.45) ? 1.05 : 0, c2: wc[1], b: 0.8 }),
        floor: vinyl
          ? M('#a39a88', 0.34, {
              p: 'tile',
              a: 0.305,
              b: -0.35,
              c2: R.pick(['#8a7c68', '#77807c', '#93897a']),
            })
          : M(R.pick(['#5a5148', '#4d5350', '#5f4a42']), 0.95, {
              p: 'carpet',
              c2: '#4b443c',
              a: 5,
            }),
        ceil: M('#d2cdc0', 0.85, { p: 'paint' }),
        base: M('#8b7a62', 0.5),
        baseH: 0.11,
        sp: 3.0,
        every: R.r(2.9, 3.6),
        lamp: (x, d, al, k) => K.dome(x, d, h, tint, k * E * 1.9),
        door: (W, s) => {
          K.door(W, s, { leaf, frame: fr, panels: R.c(0.6) ? 1 : 0, w: 0.9, flip: R.c(0.5) })
          const q = K.text(label + AB[n++ % 20], {
            w: 80,
            h: 52,
            bg: '#c7b273',
            fg: '#2b2620',
            size: 32,
          })
          W.b(s - 0.055, s + 0.055, 1.52, 1.59, 0.037, 0.046, q)
          if (R.c(0.62)) {
            const [x, d] = W.pt(s, -0.3)
            const al = W.k === 'R' || W.k === 'L'
            B.b(
              x - (al ? 0.2 : 0.34),
              x + (al ? 0.2 : 0.34),
              0,
              0.014,
              d - (al ? 0.34 : 0.2),
              d + (al ? 0.34 : 0.2),
              M(R.pick(mats), 0.95, { p: 'fabric' }),
            )
          }
          if (R.c(0.16)) {
            const [x, d] = W.pt(s + 0.62, -0.2)
            K.boxes(x, d, 1, 0.02)
          }
        },
        endDoor: (W, s) => {
          K.door(W, s, { leaf: M('#8d8f8d', 0.45), frame: K.dkmetal, vision: 1, push: 1 })
          K.exit(W, s, 2.32)
        },
      }
      const c = corridor(K, st, R.pick(['straight', 'straight', 'tee', 'elbow', 'cross'])),
        W = c.main,
        a = c.layout === 'cross' ? 0.1 : c.ld ? c.ld + 0.4 : 1.5
      const s0 = spot(R, W, a, a + 1.8, 0.36)
      if (s0 !== null) K.sign(W, s0, 1.62, 0.26, 0.26, K.text(label, { bg: '#d9d3c4', fg: wc[1] }))
      const s1 = spot(R, W, a, a + 6, 0.4)
      if (s1 !== null) K.ext(W, s1)
      if (c.lobby && R.c(0.6)) {
        const x = spot(R, c.lobby, c.xr + 0.5, c.X1 - 0.6, 0.9)
        if (x !== null) {
          K.notice(c.lobby, x, 1.5)
          K.chair(x, c.ld - 0.35, 3.14, leaf)
        }
      }
      if (R.c(0.4) && c.end) K.plant(c.xl + 0.3, c.L - 0.3, 0.9)
      c.finish()
    },
    clinic(K) {
      const { R, M, label } = K,
        h = R.r(2.65, 2.85),
        pal = R.pick([
          ['#cfd6d0', '#8fb0a6'],
          ['#d8d5c8', '#a9b8a0'],
          ['#d3d9dc', '#8aa5b8'],
          ['#dcd6c4', '#c2a878'],
        ]),
        tint = R.pick([TINT.cool, TINT.cool, TINT.green, TINT.neutral]),
        leaf = M(R.pick(['#b89a6d', '#9fb3b5', '#c9b48e']), 0.42, {
          p: R.c(0.5) ? 'wood' : 'plain',
          c2: '#a68657',
        }),
        fr = M('#8f9696', 0.4),
        bump = M(pal[1], 0.5),
        rail = M('#b99b6b', 0.45),
        E = R.r(4.6, 5.6)
      let n = R.i(1, 30)
      const st = {
        h,
        wall: M(pal[0], 0.6, { p: 'paint', a: R.pick([1.0, 1.2, 0]), c2: pal[1], b: 0.6 }),
        floor: M(R.pick(['#b4b3a8', '#a7b0b0', '#b9b09c']), 0.2, {
          p: 'tile',
          a: R.pick([0.305, 0.61]),
          b: 0.18,
        }),
        ceil: M('#d6d6d0', 0.9, { p: 'ceil', a: 0.6 }),
        base: M('#4f5a5c', 0.5),
        baseH: 0.12,
        sp: 2.4,
        every: R.r(3.0, 4.2),
        wl: R.r(1.0, 1.35),
        wr: R.r(1.5, 2.1),
        cw: R.r(2.2, 2.7),
        lamp: (x, d, al, k) => K.troffer(x, d, al ? 0.58 : 1.18, al ? 1.18 : 0.58, h, tint, k * E),
        door: (W, s) => {
          const dbl = R.c(0.25)
          K.door(W, s, {
            leaf,
            frame: fr,
            vision: 1,
            kick: 1,
            push: dbl,
            double: dbl,
            w: dbl ? 1.5 : 1.05,
            flip: R.c(0.5),
          })
          const q = s + (dbl ? 1.02 : 0.8)
          if (W.free(q, 0.2))
            K.sign(
              W,
              q,
              1.55,
              0.18,
              0.13,
              K.text(String(n++), { w: 72, h: 52, bg: pal[1], fg: '#fff', size: 34 }),
              -0.006,
            )
        },
        endDoor: (W, s) => {
          K.door(W, s, { leaf, frame: fr, vision: 1, kick: 1, push: 1, double: 1, w: 1.7 })
          K.exit(W, s, 2.38)
        },
      }
      const c = corridor(K, st, R.pick(['straight', 'straight', 'tee', 'cross', 'elbow'])),
        W = c.main,
        a = c.layout === 'cross' ? 0.1 : c.ld ? c.ld + 0.4 : 1.4
      for (const w of [c.left, c.main])
        if (w) {
          const ds = w.ops.filter((o) => o.door).sort((p, q) => p.s - q.s),
            end = w.ops.find((o) => o.hole && !o.door),
            lim = end ? end.s - end.w / 2 : w.s1
          let s = Math.max(w.s0, c.layout === 'cross' ? -3 : w.s0) + 0.05
          for (const o of [...ds, { s: lim + 1, w: 2 }]) {
            const e = Math.min(o.s - o.w / 2 - 0.06, lim - 0.05)
            if (e - s > 0.35) {
              w.cs(s, e, 0.9, -0.055, 0.019, rail)
              w.b(s, e, 0.855, 0.885, -0.05, -0.0, fr)
              w.b(s, e, 0.3, 0.48, -0.028, 0, bump)
            }
            s = o.s + o.w / 2 + 0.06
            if (s > lim) break
          }
        }
      const L2 = c.lobby && c.xr < 1.5 ? c.lobby : W,
        a2 = L2 === W ? a : c.xr + 0.3,
        s0 = spot(R, L2, a2, a2 + 1.8, 0.5)
      if (s0 !== null)
        K.sign(
          L2,
          s0,
          1.68,
          0.42,
          0.42,
          K.text(label, { bg: '#f1f0ea', fg: pal[1], bar: pal[1], sub: '' }),
        )
      if (c.layout !== 'cross') K.exitHang((c.xl + c.xr) / 2 + 0.3, (c.ld || 0) + 5.2, h)
      if (c.end || c.layout === 'cross') {
        const gx = c.layout === 'cross' ? 1.3 : c.xr - 0.48,
          gd = c.layout === 'cross' ? c.L - 0.48 : (c.ld || 0) + R.r(4.5, 7)
        if (R.c(0.6)) {
          const g = K.group(gx, gd, c.layout === 'cross' ? 1.5708 : 0),
            wt = M('#d9dcda', 0.8, { p: 'fabric' })
          g.b(-0.32, 0.32, 0.62, 0.76, -0.95, 0.95, wt)
          g.b(-0.26, 0.26, 0.76, 0.85, 0.55, 0.92, wt)
          g.b(-0.31, 0.31, 0.56, 0.62, -0.94, 0.94, K.steel)
          for (const i of [-0.3, 0.3]) {
            g.b(i - 0.012, i + 0.012, 0.8, 0.83, -0.6, 0.5, K.chrome)
            for (const j of [-0.8, 0.8]) {
              g.cy(i * 0.9, j, 0.1, 0.56, 0.016, K.steel)
              g.cy(i * 0.9, j, 0, 0.12, 0.05, K.rubber)
            }
            for (const j of [-0.58, 0, 0.48]) g.cy(i, j, 0.62, 0.82, 0.008, K.chrome)
          }
        } else
          for (let i = 0; i < 3; i++)
            K.chair(
              c.layout === 'cross' ? 0.5 + i * 0.56 : c.xr - 0.32,
              c.layout === 'cross' ? c.L - 0.34 : gd + i * 0.56,
              c.layout === 'cross' ? 3.1416 : -1.5708,
              M(pal[1], 0.5),
            )
      }
      const s3 = spot(R, W, a, a + 5, 0.3)
      if (s3 !== null) {
        W.b(s3 - 0.06, s3 + 0.06, 1.18, 1.42, -0.1, 0, K.white)
        W.b(s3 - 0.035, s3 + 0.035, 1.14, 1.18, -0.09, -0.03, K.black)
        W.take(s3, 0.2)
      }
      const s4 = spot(R, W, a + 1, a + 8, 1)
      if (s4 !== null) K.notice(W, s4, 1.55)
      c.finish()
    },
    utility(K) {
      const { B, R, M, label } = K,
        h = R.r(3.0, 3.7),
        X0 = -4,
        X1 = R.r(6.5, 9),
        D = R.r(9, 15),
        wall = M(R.pick(['#b3b0a3', '#a5aca6', '#b8b2a0']), 0.75, {
          p: 'block',
          a: 1,
          b: R.c(0.6) ? 1.2 : 0,
          c2: R.pick(['#6f7f7a', '#7a7466', '#5f7387']),
        }),
        fl = M(R.pick(['#7e7b73', '#6d6f6a', '#75695f']), 0.48, { p: 'conc', a: 1, b: 3.6 }),
        tint = R.pick([TINT.cool, TINT.neutral, TINT.green])
      if (K.cond === 'emergency' && R.c(0.6)) K.force('dim')
      K.slab(X0, X1, 0, D, h, fl, M('#77756d', 0.9, { p: 'conc', a: 0.5 }))
      K.front(X0, X1, h, wall)
      const F = K.frame('F', D),
        RW = K.frame('R', X1),
        LW = K.frame('L', X0)
      const dl = M('#75807d', 0.45)
      K.door(F, 1.5, { leaf: dl, frame: K.dkmetal, double: 1, w: 1.6, push: 1 })
      K.exit(F, 1.5, 2.4)
      K.wall(F, X0, X1, h, wall)
      K.wall(RW, 0, D, h, wall)
      K.wall(LW, 0, D, h, wall)
      const galv = M('#aeb2b2', 0.38, { m: 1, p: 'galv', a: 1.2 }),
        pc = [K.red, M('#3f6f4d', 0.45), M('#3a6286', 0.45), M('#b5b2a8', 0.7), M('#b28a2c', 0.45)],
        ins = M('#c6c3b8', 0.75)
      B.b(1.7, 2.5, h - 0.75, h - 0.25, 0, D, galv)
      B.b(2.5, X1, h - 0.62, h - 0.3, D * 0.45, D * 0.45 + 0.5, galv)
      for (let i = 0; i < 6; i++) {
        const y = h - 0.22 - (i % 2) * 0.16,
          x = 0.35 + i * 0.17
        B.cd(x, y, 0, D, R.r(0.03, 0.065), pc[i % 5])
      }
      for (let d = 1.2; d < D; d += 2.4) {
        B.b(0.2, 1.5, h - 0.44, h - 0.415, d, d + 0.04, K.dkmetal)
        for (const x of [0.22, 1.48]) B.cy(x, h - 0.42, h, d + 0.02, 0.007, K.dkmetal)
      }
      const kind = (R.i(0, 2), K.turn % 3),
        wx = 2.35
      K.tag = ['tanks', 'pumps', 'switchgear'][kind]
      if (kind === 0) {
        for (let i = 0; i < 3; i++) {
          const d = 3.4 + i * 2.3
          if (d > D - 1) break
          const m = i === 2 ? M('#8a4a3c', 0.5) : ins
          B.cy(wx + 0.9, 0.18, 2.25, d, 0.62, m)
          B.cy(wx + 0.9, 0, 0.18, d, 0.5, K.dkmetal)
          B.cy(wx + 0.9, 2.25, 2.33, d, 0.5, m)
          B.cy(wx + 0.9, 2.33, h, d, 0.07, pc[i])
          for (const y of [0.7, 1.75]) B.cy(wx + 0.9, y, y + 0.03, d, 0.627, K.steel)
          B.cx(wx, wx + 0.4, 1.0, d, 0.055, pc[2])
          B.cy(wx, 0.3, h - 0.3, d, 0.055, pc[2])
          B.cd(wx, 0.3, d - 1, d, 0.055, pc[2])
          B.cx(wx - 0.08, wx + 0.08, 1.3, d, 0.1, K.red)
        }
      } else if (kind === 1) {
        for (let i = 0; i < 3; i++) {
          const d = 3.0 + i * 1.9
          if (d > D - 1) break
          B.b(wx - 0.3, wx + 1.7, 0, 0.14, d - 0.45, d + 0.45, M('#8f8c83', 0.8, { p: 'conc' }))
          B.cx(wx + 0.5, wx + 1.4, 0.48, d, 0.23, pc[2])
          B.cx(wx + 0.2, wx + 0.5, 0.48, d, 0.09, K.steel)
          B.cx(wx - 0.15, wx + 0.2, 0.48, d, 0.26, pc[1])
          B.b(wx + 0.55, wx + 1.3, 0.14, 0.3, d - 0.2, d + 0.2, K.dkmetal)
          B.cy(wx, 0.7, h - 0.3, d, 0.075, pc[1])
          B.b(wx + 0.8, wx + 1.1, 0.7, 0.82, d - 0.1, d + 0.1, K.dkmetal)
          B.cd(wx, h - 0.32, d - 1.9, d, 0.075, pc[1])
          B.cd(wx, 1.25, d - 0.06, d + 0.06, 0.14, K.red)
        }
      } else {
        for (let i = 0; i < 7; i++) {
          const d = 2.6 + i * 0.86
          if (d > D - 0.6) break
          B.b(
            wx + 0.4,
            wx + 1.1,
            0.08,
            2.15,
            d,
            d + 0.84,
            M(R.c(0.8) ? '#8d9290' : '#a0a49f', 0.45),
          )
          B.b(wx + 0.392, wx + 0.4, 0.16, 2.08, d + 0.03, d + 0.81, M('#9ba09d', 0.42))
          B.b(wx + 0.38, wx + 0.392, 1.0, 1.16, d + 0.08, d + 0.11, K.black)
          B.b(wx + 0.386, wx + 0.392, 1.62, 1.7, d + 0.25, d + 0.58, K.white)
          if (R.c(0.7))
            B.b(
              wx + 0.384,
              wx + 0.392,
              1.8,
              1.83,
              d + 0.3,
              d + 0.33,
              M([0.2, 2.2, 0.5], 0.5, { e: 1, un: 1 }),
            )
          if (i % 2)
            B.b(
              wx + 0.387,
              wx + 0.392,
              1.3,
              1.5,
              d + 0.3,
              d + 0.52,
              K.text('⚡', { w: 48, h: 48, bg: '#d9b51d', fg: '#111' }),
            )
        }
        B.b(wx - 0.15, wx + 1.3, h - 0.6, h - 0.5, 1, D, K.dkmetal)
        B.b(wx - 0.2, wx + 0.35, 0, 0.008, 2.4, 9, M('#26282a', 0.8))
      }
      B.b(-1.6, 1.78, 0, 0.003, 1.95, 2.03, M('#c39d2b', 0.7, { p: 'rough' }))
      B.b(1.7, 1.78, 0, 0.003, 2.0, D, M('#c39d2b', 0.7, { p: 'rough' }))
      B.cy(1.3, 0, 0.004, 4.2, 0.11, K.steel)
      const p = K.frame('L', X0)
      for (let i = 0; i < 4; i++) p.b(2 + i * 0.9, 2.7 + i * 0.9, 0.9, 1.9, -0.18, 0, dl)
      B.b(4.2, 4.7, 1.5, 2.0, D - 0.02, D, K.text(label, { bg: '#c9a227', fg: '#1d1d1d' }))
      let i = 0
      for (let d = 1.6; d < D; d += 2.9)
        for (const x of [-1.0, 3.2, 6.2])
          if (x < X1 - 0.5) K.strip(x, d, 1, 1.24, h - 0.85, tint, K.lit(i++) * 44, 0.85)
      if (R.c(0.6)) K.ladder(F, 5.4)
      if (R.c(0.5)) {
        const g = K.group(0.55, D - 1.1, 0.3)
        g.cy(0, 0, 0, 0.88, 0.29, M('#3a6286', 0.5))
        g.cy(0, 0, 0.88, 0.9, 0.3, K.dkmetal)
      }
      if (R.c(0.5)) K.mop(1.1, R.r(4, 6))
    },
    storage(K) {
      const { B, R, M, label } = K,
        v = (R.i(0, 2), K.turn % 3)
      K.tag = ['lockup', 'cages', 'racking'][v]
      const tint = R.pick([TINT.cool, TINT.neutral, TINT.green])
      const col = R.pick(['#b8562c', '#2f5f86', '#3d7358', '#c49a2c', '#8c3a34'])
      if (v === 0) {
        // self-storage corridor
        const h = R.r(2.7, 3.0),
          dr = M(col, 0.42, { p: 'ribs', a: 0.075 }),
          fr = M('#c9cac6', 0.5),
          wall = M('#d2d1c9', 0.6, { p: 'paint', b: 0.5 })
        let n = R.i(1, 80)
        const st = {
          h,
          wall,
          floor: M('#97968e', 0.36, { p: 'conc', a: 0.7, b: 4.5 }),
          ceil: M('#a7a8a4', 0.8, { p: 'conc' }),
          base: M('#5d6062', 0.5),
          sp: 3.0,
          every: 1.62,
          doorP: 1,
          wl: R.r(0.8, 1.1),
          wr: R.r(1.3, 1.6),
          len: R.r(18, 30),
          lamp: (x, d, al, k) => K.strip(x, d, al, 1.24, h, tint, k * 19),
          door: (W, s) => {
            const w = 1.32
            W.ops.push({ s, w: w + 0.1, h: 2.2, hole: 1, door: 1 })
            for (const q of [-1, 1])
              W.b(
                s + q * (w / 2 + 0.025) - 0.025,
                s + q * (w / 2 + 0.025) + 0.025,
                0,
                2.2,
                -0.01,
                0.14,
                fr,
              )
            W.b(s - w / 2, s + w / 2, 2.1, 2.2, -0.01, 0.14, fr)
            W.b(s - w / 2, s + w / 2, 0.005, 2.1, 0.05, 0.08, dr)
            W.b(s - w / 2, s + w / 2, 0.005, 0.07, 0.035, 0.05, K.dkmetal)
            W.b(s + 0.42, s + 0.54, 0.92, 1.0, 0.02, 0.05, K.steel)
            W.b(
              s - 0.05,
              s + 0.05,
              2.12,
              2.19,
              -0.014,
              -0.01,
              K.text(String(n++ + 1000).slice(1), {
                w: 64,
                h: 44,
                bg: '#e9e7df',
                fg: '#222',
                size: 28,
              }),
            )
          },
          endDoor: (W, s) => {
            K.door(W, s, { leaf: M('#8d8f8d', 0.45), frame: K.dkmetal, push: 1 })
            K.exit(W, s, 2.4)
          },
        }
        const c = corridor(K, st, R.pick(['straight', 'straight', 'tee', 'cross']))
        if (c.end && R.c(0.5)) {
          const g = K.group(c.xl + 0.45, (c.ld || 0) + R.r(4, 7), 0.1)
          g.b(-0.3, 0.3, 0.14, 0.17, -0.55, 0.55, M('#a78557', 0.7, { p: 'wood', c2: '#8c6b41' }))
          g.b(-0.3, 0.3, 0.17, 0.95, 0.53, 0.56, K.dkmetal)
          for (const i of [-0.24, 0.24])
            for (const j of [-0.45, 0.45]) g.cy(i, j, 0, 0.14, 0.05, K.rubber)
        }
        if (c.lobby)
          K.sign(c.lobby, c.xr + 0.45, 1.6, 0.4, 0.4, K.text(label, { bg: col, fg: '#fff' }))
        c.finish()
        return
      }
      const h = R.r(2.9, 3.4),
        X0 = -5,
        X1 = 10,
        D = R.r(12, 19),
        wall = M('#b7b4a8', 0.75, { p: 'block', a: 1 })
      K.slab(
        X0,
        X1,
        0,
        D,
        h,
        M('#827f77', 0.55, { p: 'conc', a: 0.9, b: 4 }),
        M('#85827a', 0.9, { p: 'conc' }),
      )
      K.front(X0, X1, h, wall)
      for (const [k, p, a, b] of [
        ['F', D, X0, X1],
        ['R', X1, 0, D],
        ['L', X0, 0, D],
      ])
        K.wall(K.frame(k, p), a, b, h, wall)
      const furn = (x, d) => {
        const q = R()
        if (q < 0.45) K.boxes(x, d, R.i(2, 4), 0.55)
        else if (q < 0.6) {
          K.boxes(x, d + 0.2, 2, 0.4)
          K.chair(x + 0.4, d - 0.4, R.r(0, 6), M('#7a5c40', 0.5))
        } else if (q < 0.75) {
          B.b(
            x - 0.6,
            x + 0.6,
            0,
            1.7,
            d - 0.1,
            d + 0.4,
            M('#7d5a3a', 0.45, { p: 'wood', c2: '#64452a' }),
          )
        } else if (q < 0.87) {
          B.rb(x, 0, 1.25, d, 0.7, 0.45, 0.15, M('#a9a59a', 0.95, { p: 'fabric' }))
        }
      }
      if (v === 1) {
        const mesh = M('#6f7472', 0.5),
          x0 = R.r(1.5, 1.9),
          x1 = -R.r(0.8, 1.1)
        for (const [x, dir] of [
          [x0, 1],
          [x1, -1],
        ]) {
          B.b(x - 0.004, x + 0.004, 0.05, 2.3, 1.7, D, mesh, 3, 0.075)
          let k = 0
          for (let d = 1.7; d < D; d += 2.1) {
            B.cy(x, 0, 2.4, d, 0.024, K.steel)
            const a = dir > 0 ? x : x - 3,
              b = dir > 0 ? x + 3.2 : x
            B.b(a, b, 0.05, 2.3, d - 0.004, d + 0.004, mesh, 3, 0.075)
            if (d + 1.6 < D) furn(x + dir * R.r(0.9, 1.4), d + 1.1)
            B.b(
              x - 0.02 - (dir > 0 ? 0.004 : -0.02),
              x + (dir > 0 ? -0.016 : 0.024),
              1.45,
              1.62,
              d + 0.95,
              d + 1.15,
              K.text(label + '-' + String(++k * 2 + (dir > 0)).padStart(2, '0'), {
                w: 80,
                h: 56,
                bg: '#e4e2d8',
                fg: '#222',
                size: 28,
              }),
            )
            B.b(x - 0.012, x + 0.012, 0.05, 2.3, d + 0.45, d + 0.49, K.steel)
            B.b(x - 0.012, x + 0.012, 0.05, 2.3, d + 1.35, d + 1.39, K.steel)
          }
          B.cd(x, 2.3, 1.7, D, 0.02, K.steel)
          B.cd(x, 1.15, 1.7, D, 0.016, K.steel)
        }
      } else {
        const up = M('#2f5f86', 0.45),
          bm = M('#c0602a', 0.45),
          dk = M('#a9a497', 0.7)
        for (let r = 0; r < 3; r++) {
          const x = 1.7 + r * 3.0
          for (let q = 0; q < 5; q++) {
            const d = 2.4 + q * 2.5
            if (d + 2.5 > D) break
            for (const X of [x, x + 0.95]) {
              B.b(X - 0.035, X + 0.035, 0, 2.55, d - 0.035, d + 0.035, up)
              if (q === 4 || d + 5 > D) B.b(X - 0.035, X + 0.035, 0, 2.55, d + 2.465, d + 2.535, up)
            }
            for (const y of [0.18, 0.95, 1.75, 2.48]) {
              for (const X of [x, x + 0.95]) B.b(X - 0.02, X + 0.02, y - 0.1, y, d, d + 2.5, bm)
              B.b(x, x + 0.95, y, y + 0.02, d + 0.04, d + 2.46, dk)
              if (y < 2.4 && B.p.length < 560)
                for (let z = d + 0.35; z < d + 2.3; z += R.r(0.48, 0.8))
                  if (R.c(0.62)) {
                    const w = R.r(0.17, 0.23),
                      hh = R.r(0.2, 0.5)
                    B.b(
                      x + 0.1,
                      x + R.r(0.5, 0.85),
                      y + 0.02,
                      y + 0.02 + hh,
                      z - w,
                      z + w,
                      R.pick([
                        M('#a57f55', 0.85, { p: 'card' }),
                        M('#b38d61', 0.85, { p: 'card' }),
                        M('#6d7f8c', 0.5),
                        M('#977248', 0.85, { p: 'card' }),
                      ]),
                    )
                  }
            }
          }
        }
      }
      let i = 0
      for (let d = 1.5; d < D; d += 3.0)
        for (const x of [0.2, 3.1, 6.2])
          if (i < 29) K.strip(x, d, 1, 1.24, h - 0.1, tint, K.lit(i++) * 18)
      const F = K.frame('F', D)
      K.exit(F, 2.0, 2.4)
      B.b(4.4, 4.9, 1.5, 2.0, D - 0.01, D, K.text(label, { bg: col, fg: '#fff' }))
      B.cd(0.9, h - 0.25, 0, D, 0.05, K.red)
    },
    reception(K) {
      const { B, R, M, label } = K,
        h = R.r(3.3, 4.2),
        X0 = -6,
        X1 = 11,
        D = R.r(10, 14),
        st = R.pick([
          ['#c9c2b3', '#a39a88', 1],
          ['#8d8f90', '#6b6e70', 1],
          ['#b9b3a6', '#d0cabd', 0],
          ['#57585a', '#8a8b8c', 1],
        ]),
        wall = M(R.pick(['#d2ccbf', '#c5c6c3', '#bfb5a5']), 0.7, { p: 'paint' }),
        wood = M('#8a6240', 0.42, { p: 'wood', c2: '#6f4b2e' }),
        tint = R.pick([TINT.warm, TINT.neutral])
      if (K.cond === 'emergency') K.force('dim')
      K.slab(
        X0,
        X1,
        0,
        D,
        h,
        M(st[0], 0.16, { p: 'stone', c2: st[1], a: 0.9, b: st[2] }),
        M('#d8d4ca', 0.85, { p: 'paint' }),
      )
      K.front(X0, X1, h, wall, K.dkmetal)
      const F = K.frame('F', D),
        RW = K.frame('R', X1)
      K.door(F, 8.8, { leaf: wood, frame: K.dkmetal, double: 1, w: 1.7 })
      K.wall(F, X0, X1, h, wall, { base: K.dkmetal })
      K.wall(RW, 0, D, h, wall)
      K.wall(K.frame('L', X0), 0, D, h, wall)
      const dx = R.r(2.2, 3.4),
        dd = R.r(5.6, 7),
        w = R.r(3.0, 4.2) // desk
      const top = M(R.pick(['#dcd8ce', '#3a3b3d', '#c8bda9']), 0.18, {
        p: 'stone',
        c2: '#a59f92',
        a: 6,
        b: 1,
      })
      B.b(dx, dx + w, 0.1, 1.06, dd, dd + 0.1, wood)
      B.b(dx + 0.04, dx + w - 0.04, 0, 0.1, dd + 0.05, dd + 0.1, K.black)
      B.b(dx - 0.03, dx + w + 0.03, 1.06, 1.1, dd - 0.04, dd + 0.34, top)
      B.b(dx, dx + 0.1, 0, 1.06, dd, dd + 1.3, wood)
      B.b(dx + w - 0.1, dx + w, 0, 1.06, dd, dd + 1.3, wood)
      B.b(dx + 0.1, dx + w - 0.1, 0.72, 0.75, dd + 0.3, dd + 1.0, wood)
      for (let i = 0; i < Math.floor(w / 0.3); i++)
        B.b(dx + 0.14 + i * 0.3, dx + 0.16 + i * 0.3, 0.12, 1.04, dd - 0.012, dd, M('#5d3f28', 0.5))
      B.b(dx + w * 0.55, dx + w * 0.55 + 0.5, 0.88, 1.2, dd + 0.6, dd + 0.625, K.black)
      K.officeChair(dx + w * 0.5, dd + 1.35, 2.9, M('#2b2d30', 0.9, { p: 'fabric' }))
      B.cy(dx + 0.5, 1.1, 1.14, dd + 0.14, 0.05, K.chrome)
      // feature wall behind the desk
      const fx0 = dx - 0.7,
        fx1 = dx + w + 0.7,
        fd = dd + 2.6
      if (fd < D) {
        B.b(fx0, fx1, 0, h - 0.3, fd, fd + 0.16, M('#4a4c4e', 0.6))
        for (let x = fx0; x < fx1; x += 0.14) B.b(x, x + 0.07, 0, h - 0.3, fd - 0.04, fd, wood)
        const nm = R.pick(['LEVEL ' + label, 'RECEPTION', 'VISITORS'])
        B.b(
          dx + w / 2 - 0.95,
          dx + w / 2 + 0.95,
          1.62,
          2.02,
          fd - 0.06,
          fd - 0.035,
          K.text(nm, { w: 300, h: 64, bg: '#2f3133', fg: '#e8dfcc', wt: 'normal', size: 40 }),
        )
      }
      K.sofa(
        1.35,
        3.5,
        R.r(1.45, 1.65),
        1.9,
        M(R.pick(['#4c5a63', '#6d4b3a', '#77756c', '#39443c']), 0.95, { p: 'fabric' }),
      )
      K.table(2.45, 3.5, 0.6, 1.0, 0.4, top)
      if (R.c(0.7)) K.chair(3.5, 3.4, -1.4, M('#8c7f6a', 0.9, { p: 'fabric' }))
      B.b(
        0.9,
        3.9,
        0,
        0.012,
        2.2,
        4.7,
        M(R.pick(['#5d5a55', '#7b6a58', '#46525b']), 0.95, { p: 'fabric' }),
      )
      K.plant(0.55, 4.95, 1.35)
      K.plant(dx + w + 0.55, dd + 0.2, 1.4)
      if (R.c(0.6)) K.plant(-1.4, 2.6, 1.3)
      B.cy(-0.2, 0, 0.95, 5.4, 0.02, K.chrome)
      for (const x of [dx - 1.0])
        for (const d of [dd - 0.4]) {
          B.b(
            x - 0.22,
            x + 0.22,
            0,
            h,
            d - 0.22,
            d + 0.22,
            M(st[0], 0.2, { p: 'stone', c2: st[1], a: 1.2, b: 1 }),
          )
        }
      let i = 0
      for (let d = 1.3; d < D - 0.5; d += 2.0)
        for (let x = -1.2; x < 8.6; x += 2.1)
          if (i < 26) K.down(x, d, h, tint, K.lit(i++) * R.r(150, 185), 1.8, 0.085)
      for (let q = 0; q < 3; q++) {
        const x = dx + w * (0.22 + 0.28 * q)
        B.cy(x, 2.32, h, dd + 0.3, 0.004, K.black)
        B.cy(x, 2.1, 2.32, dd + 0.3, 0.13, M(mulc(tint, 4.5), 0.6, { e: 1 }))
        B.light([x, 2.099, Z0 - dd - 0.3], [0.11, 0, 0], [0, 0, 0.11], mulc(tint, 4.5), 1)
      }
    },
    maintenance(K) {
      const { B, R, M, label } = K,
        h = R.r(2.7, 3.3),
        br = R.c(0.3),
        wall = br
          ? M('#9a6a54', 0.8, { p: 'brick', c2: '#a9a296' })
          : M(R.pick(['#c2bfaf', '#b1b9b0', '#c4bda4']), 0.7, {
              p: 'block',
              a: 1,
              b: R.c(0.65) ? 1.1 : 0,
              c2: R.pick(['#7d8a80', '#8c8469', '#6d7d88']),
            }),
        tint = R.pick([TINT.neutral, TINT.cool, TINT.green]),
        leaf = M(R.pick(['#7f8886', '#8a7f69', '#5f6f7a', '#94928a']), 0.45),
        E = 19
      const names = ['PLANT', 'STORE', 'RISER', 'ELEC', 'WATER', 'STAFF', 'LINEN', 'WASTE']
      const st = {
        h,
        wall,
        floor: M(
          R.pick(['#7d7b74', '#6f736f', '#8a7d6c']),
          0.42,
          R.c(0.5) ? { p: 'conc', a: 1, b: 3 } : { p: 'tile', a: 0.305, b: 0.3 },
        ),
        ceil: M('#8d8b83', 0.9, { p: 'conc', a: 0.3 }),
        base: M('#3e4142', 0.6),
        baseH: 0.12,
        sp: 3.1,
        every: R.r(2.8, 4.5),
        doorP: 0.8,
        wl: R.r(0.7, 0.9),
        wr: R.r(1.15, 1.5),
        cw: R.r(1.6, 1.9),
        len: R.r(12, 24),
        lamp: (x, d, al, k) => K.strip(x, d, al, 1.24, h - 0.28, tint, k * E, 0.28),
        door: (W, s) => {
          K.door(W, s, { leaf, frame: K.dkmetal, push: R.c(0.4), kick: 1, w: 0.95, flip: R.c(0.5) })
          const [t] = [R.pick(names)]
          W.b(
            s - 0.11,
            s + 0.11,
            1.55,
            1.64,
            0.038,
            0.045,
            K.text(t, { w: 96, h: 40, bg: '#dedbd0', fg: '#22333f', size: 24 }),
          )
        },
        endDoor: (W, s) => {
          K.door(W, s, { leaf, frame: K.dkmetal, double: 1, w: 1.4, push: 1, vision: 1 })
          K.exit(W, s, 2.36)
        },
      }
      const c = corridor(K, st, R.pick(['straight', 'straight', 'tee', 'elbow'])),
        W = c.main,
        a = c.ld ? c.ld + 0.4 : 1.4,
        e = c.layout === 'elbow' ? c.L - 2.4 : c.L,
        pcs = [K.red, M('#b5b2a8', 0.7), M('#3a6286', 0.45), K.dkmetal, M('#3f6f4d', 0.45)]
      for (let i = 0; i < 4; i++)
        W.cs(c.ld || 0, e, h - 0.16 - i * 0.13, -0.1 - (i % 2) * 0.05, R.r(0.022, 0.05), pcs[i])
      W.cs(c.ld || 0, e, 1.28, -0.016, 0.012, K.dkmetal)
      for (let i = 0; i < 5; i++) {
        const s = spot(R, W, a, Math.min(e - 0.3, a + 9), 0.3)
        if (s === null) continue
        W.b(s - 0.06, s + 0.06, 1.18, 1.36, -0.06, 0, K.dkmetal)
        W.cy(s, 1.36, h - 0.1, -0.014, 0.011, K.dkmetal)
        W.take(s, 0.14)
      }
      B.b(
        c.xl + 0.1,
        c.xl + 0.55,
        h - 0.45,
        h - 0.1,
        c.ld || 0,
        e,
        M('#a9adad', 0.4, { m: 1, p: 'galv', a: 1.2 }),
      )
      const s0 = spot(R, W, a, a + 1.6, 0.32)
      if (s0 !== null)
        K.sign(W, s0, 1.75, 0.3, 0.3, K.text(label, { bg: '#d9d6ca', fg: '#22333f' }))
      const its = [
        () => K.cart(c.xr - 0.34, a + R.r(2.2, 4), 0),
        () => K.mop(c.xr - 0.32, a + R.r(1.5, 4)),
        () => K.boxes(c.xr - 0.35, a + R.r(3, 5), 3, 0.14),
        () => K.wetSign((c.xl + c.xr) / 2 + 0.2, a + R.r(2, 4)),
        () => {
          const s = spot(R, W, a + 1, a + 7, 0.5)
          if (s !== null) K.ladder(W, s)
        },
        () => {
          const s = spot(R, W, a + 1, a + 6, 0.4)
          if (s !== null) K.ext(W, s)
        },
        () => {
          const s = spot(R, W, a + 1, a + 6, 1.1)
          if (s !== null && c.xr - c.xl > 2.2) K.vending(W, s)
        },
      ]
      for (let i = 0; i < 3; i++) {
        const q = R.i(0, its.length - 1)
        its.splice(q, 1)[0]()
      }
      c.finish()
    },
    unfinished(K) {
      const v = (K.R.i(0, 2), K.turn % 3)
      if (v === 2) {
        const { B, R, M } = K,
          h = R.r(2.9, 3.3),
          dry = M('#a9a8a2', 0.9, { p: 'drywall' }),
          fl = M('#8b887f', 0.8, { p: 'conc', a: 0.8 }),
          stud = M('#b4b7b7', 0.35, { m: 1, p: 'galv' }),
          tint = R.pick([TINT.warm, TINT.neutral, TINT.amber])
        if (K.cond === 'emergency') K.force('dim')
        const st = {
          h,
          wall: dry,
          floor: fl,
          ceil: M('#8f8c84', 0.85, { p: 'conc', a: 0.4 }),
          sp: 3.2,
          every: R.r(3.2, 4.2),
          len: R.r(14, 22),
          door: (W, s) => {
            W.ops.push({ s, w: 1.0, h: 2.12, hole: 1, door: 1 })
            W.b(s - 0.5, s - 0.46, 0, 2.12, 0.0, 0.14, stud)
            W.b(s + 0.46, s + 0.5, 0, 2.12, 0.0, 0.14, stud)
            W.b(s - 1.4, s + 1.4, 0, h, 1.7, 1.8, dry)
            W.b(s - 1.4, s + 1.4, -0.1, 0, 0.14, 1.7, fl)
          },
          lamp: (x, d, al, k) => {
            const y = h - 0.42
            B.cy(x, y, h, d, 0.006, K.black)
            B.cy(x, y - 0.05, y + 0.02, d, 0.035, K.black)
            B.cy(
              x,
              y - 0.16,
              y - 0.05,
              d,
              0.045,
              k ? M(mulc(tint, 60), 0.5, { e: 1, un: 1 }) : K.white,
            )
            if (k)
              B.light([x, y - 0.161, Z0 - d], [0.085, 0, 0], [0, 0, 0.085], mulc(tint, 190 * k), 1)
          },
        }
        const c = corridor(K, st, R.pick(['straight', 'tee', 'elbow'])),
          d = (c.ld || 0) + R.r(2.6, 3.6)
        for (let i = 0; i < 7; i++)
          c.main.b(
            d + R.r(-0.02, 0.02),
            d + 2.4,
            0.06,
            1.26,
            -0.05 - i * 0.014,
            -0.037 - i * 0.014,
            dry,
          )
        B.cy(c.xl + 0.4, 0, 0.36, d + 0.6, 0.15, K.white)
        B.cy(c.xl + 0.75, 0, 0.36, d + 0.9, 0.15, M('#c9c6ba', 0.6))
        B.b(
          (c.xl + c.xr) / 2 - 0.75,
          (c.xl + c.xr) / 2 - 0.35,
          h - 0.4,
          h - 0.06,
          c.ld || 0,
          c.L,
          M('#aeb2b2', 0.38, { m: 1, p: 'galv', a: 1.2 }),
        )
        B.cd(c.xr - 0.25, h - 0.15, c.ld || 0, c.L, 0.04, K.red)
        K.tag = 'drywalled ' + c.layout
        c.finish()
        return
      }
      K.tag = ['framing', 'open slab'][v]
      const { B, R, M, label } = K,
        h = R.r(3.2, 3.8),
        X0 = -8,
        X1 = 17,
        D = R.r(18, 28),
        con = M('#8f8c84', 0.85, { p: 'conc', a: 0.6 }),
        fl = M('#85827a', 0.8, { p: 'conc', a: 0.9, b: 0 }),
        dry = M('#a9a8a2', 0.9, { p: 'drywall' }),
        stud = M('#b4b7b7', 0.35, { m: 1, p: 'galv' }),
        wood = M('#b5905f', 0.8, { p: 'wood', c2: '#9a7647' }),
        tint = R.pick([TINT.warm, TINT.neutral, TINT.amber])
      if (K.cond === 'emergency') K.force('dim')
      K.slab(X0, X1, 0, D, h, fl, con)
      K.front(X0, X1, h, R.c(0.5) ? dry : con)
      K.wall(K.frame('R', X1), 0, D, h, con)
      K.wall(K.frame('L', X0), 0, D, h, con)
      // dark perimeter glazing
      const F = K.frame('F', D)
      F.b(X0, X1, 0, 0.55, 0, 0.2, con)
      F.b(X0, X1, h - 0.35, h, 0, 0.2, con)
      for (let x = X0; x < X1; x += 2.4) F.b(x - 0.05, x + 0.05, 0.55, h - 0.35, 0, 0.12, K.dkmetal)
      F.b(X0, X1, 0.55, h - 0.35, 0.12, 0.14, M([0.014, 0.018, 0.026], 0.08, { e: 1, un: 1 }))
      const cx = R.r(3.2, 4.4)
      for (let x = cx - 7; x < X1; x += 7)
        for (let d = 4.4; d < D; d += 7) {
          if (x > X0) B.b(x - 0.3, x + 0.3, 0, h, d - 0.3, d + 0.3, con)
        }
      const studs = (x0, x1, d, along, clad) => {
        const L = x1 - x0
        if (along) {
          B.b(x0, x1, 0, 0.04, d, d + 0.09, stud)
          B.b(x0, x1, h - 0.04, h, d, d + 0.09, stud)
        } else {
          B.b(d, d + 0.09, 0, 0.04, x0, x1, stud)
          B.b(d, d + 0.09, h - 0.04, h, x0, x1, stud)
        }
        for (let s = 0; s <= L; s += 0.41)
          along
            ? B.b(x0 + s, x0 + s + 0.04, 0.04, h - 0.04, d, d + 0.09, stud)
            : B.b(d, d + 0.09, 0.04, h - 0.04, x0 + s, x0 + s + 0.04, stud)
        if (clad)
          along
            ? B.b(x0, x0 + L * clad, 0.02, h - 0.35, d + 0.09, d + 0.105, dry)
            : B.b(d + 0.09, d + 0.105, 0.02, h - 0.35, x0, x0 + L * clad, dry)
      }
      if (v === 0) {
        const q = R.r(5.4, 9)
        studs(R.r(0.2, 2.2), 8.4, q, 1, R.r(0.2, 0.8))
        if (R.c(0.6)) studs(2.4, q, R.r(2.2, 3.1), 0, R.r(0, 0.6))
        studs(-3.5, 1.6, q + R.r(3, 5), 1, R.r(0, 1))
      } else {
        // bare slab: scaffold tower and wrapped pallets
        const sx = R.r(2.2, 3.4),
          sd = R.r(5.6, 8),
          po = K.steel
        for (const a of [0, 1.3]) for (const b of [0, 2.0]) B.cy(sx + a, 0, 2.7, sd + b, 0.024, po)
        for (const y of [0.3, 1.0, 1.85, 2.6]) {
          for (const a of [0, 1.3]) B.cd(sx + a, y, sd, sd + 2, 0.02, po)
          for (const b of [0, 2.0]) B.cx(sx, sx + 1.3, y, sd + b, 0.02, po)
        }
        B.b(sx, sx + 1.3, 1.87, 1.92, sd, sd + 2, wood)
        for (let i = 0; i < 3; i++) {
          const x = R.r(0.6, 1.6) + i * 1.9,
            d = R.r(9, 13),
            hh = R.r(0.6, 1.3)
          B.b(x, x + 1.1, 0.02, 0.14, d, d + 1.0, wood)
          B.b(
            x + 0.03,
            x + 1.07,
            0.14,
            hh,
            d + 0.03,
            d + 0.97,
            M(R.pick(['#b9bab6', '#a7a294', '#8f9da6']), 0.5),
          )
        }
      }
      const near = R.c(0.55)
      if (near)
        for (let i = 0; i < 9; i++)
          B.b(
            1.2 + R.r(-0.02, 0.02),
            2.42,
            i * 0.014,
            i * 0.014 + 0.013,
            3.6 + R.r(-0.02, 0.02),
            6.0,
            dry,
          )
      if (R.c(0.6)) {
        const g = K.group(R.r(0.6, 1.3), R.r(2.2, 3.0), R.r(-0.4, 0.4))
        g.cy(0, 0, 0, 0.36, 0.15, K.white)
        g.cy(0.35, 0.1, 0, 0.36, 0.15, M('#c9c6ba', 0.6))
      }
      K.boxes(3.6, 5.2, 2, 0.3)
      const g = K.group(R.r(2.8, 3.6), R.r(3.4, 4.2), R.r(-0.5, 0.5)),
        al = M('#c0bfb8', 0.35, { m: 1 })
      for (const i of [-0.25, 0.25])
        for (const j of [-0.35, 0.35]) g.b(i - 0.02, i + 0.02, 0, 1.75, j - 0.012, j + 0.012, al)
      for (let y = 0.3; y < 1.75; y += 0.29) g.b(-0.24, 0.24, y, y + 0.02, 0.32, 0.39, al)
      g.b(-0.26, 0.26, 1.75, 1.79, -0.36, 0.36, M('#b0432c', 0.5))
      B.b(0.6, 1.25, h - 0.62, h - 0.18, 0, D, M('#aeb2b2', 0.38, { m: 1, p: 'galv', a: 1.2 }))
      B.cx(X0, X1, h - 0.3, 5.2, 0.15, M('#b9bcbc', 0.36, { m: 1, p: 'galv' }))
      B.cd(2.2, h - 0.15, 0, D, 0.04, K.red)
      for (let i = 0; i < 3; i++)
        B.cy(3.0 + i * 0.12, 0, h, 8.4, 0.02, M('#a55a34', 0.35, { m: 1 }))
      if (R.c(0.7)) B.b(5.2, 7.9, 0.05, h - 0.1, 5.0, 5.006, M('#c4c9ca', 0.3), 4)
      let i = 0
      for (let d = 1.7; d < D; d += 3.4)
        for (const x of [0.1, 5.1, 9.6])
          if (i < 26) {
            const k = K.lit(i++),
              y = 2.62 + 0.12 * Math.sin(i * 2.1)
            B.cy(x, y + 0.06, h, d, 0.006, K.black)
            B.cy(x, y, y + 0.07, d, 0.035, K.black)
            B.cy(x, y - 0.11, y, d, 0.045, k ? M(mulc(tint, 60), 0.5, { e: 1, un: 1 }) : K.white)
            if (k)
              B.light([x, y - 0.111, Z0 - d], [0.085, 0, 0], [0, 0, 0.085], mulc(tint, 210 * k), 1)
          }
      for (const x of [0.1, 5.1]) B.cd(x, 2.8, 0, D, 0.008, K.black)
      const Q = K.text('L' + label, {
        w: 128,
        h: 128,
        bg: '#a5a29a',
        fg: '#c2401f',
        wt: 'bold',
        font: '"Marker Felt","Comic Sans MS",cursive',
        size: 70,
      })
      B.b(cx - 0.29, cx + 0.29, 1.35, 1.93, 4.4 - 0.303, 4.4 - 0.3, Q)
    },
  }
  function steelTray(K) {
    return K.M('#b9b7b2', 0.25, { m: 1 })
  }

  /* Which use sits on which level: a plausible stack for a very tall mixed-use block. */
  function floorKind(i, seed) {
    const r = makeRng(hash32(seed, 9001 + i * 77)),
      l = LEVELS[i],
      n = +l
    const w = (t) => {
      let s = 0
      for (const k in t) s += t[k]
      let q = r() * s
      for (const k in t) {
        q -= t[k]
        if (q <= 0) return k
      }
      return 'office'
    }
    if (l[0] === 'B') {
      const b = +l[1]
      return b >= 5
        ? w({ utility: 4, storage: 2, maintenance: 2 })
        : b >= 2
          ? w({ parking: 7, storage: 2, maintenance: 1 })
          : w({ parking: 3, maintenance: 3, storage: 2 })
    }
    if (l === 'G') return 'reception'
    if (n <= 2) return w({ reception: 3, clinic: 2, vacant: 1 })
    if (n <= 15)
      return w({
        office: 7,
        openoffice: 4,
        reception: 1.2,
        vacant: 1.5,
        maintenance: 0.6,
        unfinished: 0.5,
      })
    if (n <= 17) return w({ utility: 5, maintenance: 3, storage: 2 })
    if (n <= 23) return w({ clinic: 8, office: 1.2, storage: 0.8, vacant: 0.6 })
    if (n <= 35) return w({ hotel: 9, maintenance: 1, reception: 0.7, storage: 0.5 })
    if (n <= 37) return w({ utility: 4, maintenance: 3 })
    if (n <= 50) return w({ apartment: 9, storage: 1.2, maintenance: 0.8, vacant: 0.4 })
    return w({ unfinished: 6, vacant: 2, storage: 1, office: 1 })
  }
  function buildFloor(i, seed, atlas) {
    // i < 0: closed car only
    atlas.reset()
    drawCarDecals(atlas)
    const B = new Builder(atlas),
      R = makeRng(hash32(seed, 101 + i * 131))
    B.certMat = B.decal(112, 160, (g, w, h) => {
      g.fillStyle = '#ecebe2'
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#2d3a4a'
      g.font = 'bold 11px Georgia, serif'
      g.textAlign = 'center'
      g.fillText('CERTIFICATE', w / 2, 22)
      g.font = '8px Georgia, serif'
      g.fillText('OF INSPECTION', w / 2, 33)
      g.fillStyle = '#7a7a74'
      for (let y = 46; y < 120; y += 8) g.fillRect(12, y, ((y * 37) % 30) + 52, 2)
      g.fillStyle = '#9b2f27'
      g.beginPath()
      g.arc(w - 26, h - 26, 10, 0, 7)
      g.fill()
      g.strokeStyle = '#7a7a74'
      g.strokeRect(5, 5, w - 10, h - 10)
    })
    B.stickMat = B.decal(84, 120, (g, w, h) => {
      g.fillStyle = '#e8e6de'
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#a8231c'
      g.fillRect(0, 0, w, 26)
      g.fillStyle = '#fff'
      g.font = 'bold 13px Arial'
      g.textAlign = 'center'
      g.fillText('IN CASE OF', w / 2, 17)
      g.fillStyle = '#222'
      g.font = 'bold 15px Arial'
      g.fillText('FIRE', w / 2, 50)
      g.font = '10px Arial'
      g.fillText('DO NOT USE', w / 2, 70)
      g.fillText('ELEVATOR', w / 2, 82)
      g.fillText('USE STAIRS', w / 2, 98)
    })
    let kind = 'closed',
      cond = '',
      tag = ''
    let ld = [0.35, 0.35, 0.34]
    if (i >= 0) {
      kind = floorKind(i, seed)
      const K = floorKit(B, R, LEVELS[i])
      K.turn = seed % 3
      for (let j = 0; j < i; j++) if (floorKind(j, seed) === kind) K.turn++ // repeated uses take turns through their variants
      const jc = R.pick(['#8f8e8a', '#6f7274', '#a59f92', '#57595b'])
      B.jambMat = B.mat(jc, 0.45)
      ld = lin(R.pick(['#9a9994', '#7d8288', '#a39a89', '#5d6165']))
      B.edge = lin(jc)
      FLOORS[kind](K)
      cond = K.cond
      tag = K.tag || ''
    }
    buildCar(B)
    const o = B.pack()
    o.kind = kind
    o.cond = cond
    o.tag = tag
    o.landDoor = ld
    o.edge = B.edge || [0.3, 0.3, 0.3]
    o.matCount = B.m.length
    return o
  }
  /* =====================================================================
   ELEVATOR: one state machine owns position, doors, indicator and timing
   closing > closed > travelling > levelling > opening > open > closing ...
   ===================================================================== */
  const rand = (a, b) => a + (b - a) * Math.random()
  // Jerk-limited motion: a trapezoidal velocity profile averaged over a short window.
  class Trip {
    constructor(dist, vmax = 3.3, acc = 0.92, tj = 1.0) {
      this.d = dist
      this.v = Math.min(vmax, Math.sqrt(dist * acc))
      this.a = acc
      this.tj = tj
      this.ta = this.v / acc
      this.T = dist / this.v + this.ta
      this.dur = this.T + tj
    }
    P(t) {
      const { v, a, ta, T, d } = this
      return t <= 0
        ? 0
        : t < ta
          ? (a * t * t) / 2
          : t < T - ta
            ? v * (t - ta / 2)
            : t < T
              ? d - (a * (T - t) ** 2) / 2
              : d
    }
    Q(t) {
      const { v, a, ta, T, d } = this
      if (t <= 0) return 0
      if (t < ta) return (a * t ** 3) / 6
      const q1 = (a * ta ** 3) / 6
      if (t < T - ta) return q1 + v * ((t * t - ta * ta) / 2 - (ta / 2) * (t - ta))
      const tm = T - ta,
        q2 = q1 + v * ((tm * tm - ta * ta) / 2 - (ta / 2) * (tm - ta))
      if (t < T) return q2 + d * (t - tm) - (a * (ta ** 3 - (T - t) ** 3)) / 6
      return q2 + d * ta - (a * ta ** 3) / 6 + d * (t - T)
    }
    pos(t) {
      return t >= this.dur ? this.d : (this.Q(t) - this.Q(t - this.tj)) / this.tj
    }
    vel(t) {
      return (this.P(t) - this.P(t - this.tj)) / this.tj
    }
  }
  // Door travel from a velocity curve: unlock creep, acceleration, cruise, long soft landing.
  function doorCurve(keys) {
    const N = 256,
      a = new Float32Array(N + 1)
    let s = 0
    const v = (t) => {
      let i = 0
      while (i < keys.length - 2 && t > keys[i + 1][0]) i++
      const [t0, v0] = keys[i],
        [t1, v1] = keys[i + 1]
      let f = (t - t0) / (t1 - t0)
      f = f * f * (3 - 2 * f)
      return v0 + (v1 - v0) * f
    }
    for (let i = 1; i <= N; i++) {
      s += v((i - 0.5) / N)
      a[i] = s
    }
    for (let i = 0; i <= N; i++) a[i] /= s
    return (t) => {
      t = Math.max(0, Math.min(1, t)) * N
      const i = Math.min(N - 1, t | 0)
      return a[i] + (a[i + 1] - a[i]) * (t - i)
    }
  }
  const OPEN_CURVE = doorCurve([
      [0, 0],
      [0.1, 0.1],
      [0.16, 0.16],
      [0.36, 1],
      [0.6, 0.92],
      [0.82, 0.2],
      [1, 0.02],
    ]),
    CLOSE_CURVE = doorCurve([
      [0, 0],
      [0.22, 0.75],
      [0.52, 0.95],
      [0.74, 0.32],
      [0.9, 0.22],
      [0.97, 0.2],
      [1, 0],
    ])

  class Elevator {
    constructor(seed, start) {
      this.seed = seed
      this.pos = start ?? 24
      this.floor = Math.round(this.pos)
      this.target = null
      this.door = 0
      this.vel = 0
      this.dir = 1
      this.state = 'closed'
      this.t = 0
      this.dur = 0.4
      this.recent = [this.floor]
      this.kinds = []
      this.stops = 0
      this.lantern = 0
      this.minTravel = 4
      this.ready = () => true
      this.on = () => {}
    }
    choose() {
      // next destination: momentum in one direction, mostly fresh floors, occasionally a return visit
      const n = LEVELS.length,
        here = this.floor
      if (this.forced !== undefined) {
        const f = this.forced
        this.forced = undefined
        if (f !== here) return f
      }
      let best = null,
        bw = -1
      for (let k = 0; k < 18; k++) {
        let dir = Math.random() < 0.72 ? this.dir : -this.dir
        const r = Math.random(),
          d =
            r < 0.26
              ? Math.ceil(rand(0, 3))
              : r < 0.74
                ? Math.ceil(rand(3, 11))
                : Math.ceil(rand(11, 30))
        let to = here + dir * d
        if (to < 0 || to >= n) {
          to = here - dir * d
          if (to < 0 || to >= n) continue
        }
        if (new Trip(Math.abs(to - here) * STOREY).dur < this.minTravel) continue
        const back = this.recent.indexOf(to),
          kd = floorKind(to, this.seed)
        let w = Math.random()
        if (back >= 0) w -= Math.random() < 0.1 ? 0 : 1
        if (this.kinds[0] === kd) w -= 0.55
        else if (this.kinds.slice(1, 3).includes(kd)) w -= 0.22
        if (w > bw) {
          bw = w
          best = to
        }
      }
      return best ?? (here > n / 2 ? here - 12 : here + 12)
    }
    enter(s) {
      this.state = s
      this.t = 0
      if (s === 'closing') this.dur = rand(2.9, 3.3)
      else if (s === 'closed') {
        this.dur = rand(0.9, 1.7)
        this.target = this.choose()
        this.dir = Math.sign(this.target - this.floor)
        this.on('destination', this.target)
      } else if (s === 'travelling') {
        this.from = this.floor
        this.trip = new Trip(Math.abs(this.target - this.floor) * STOREY, rand(3.1, 3.5))
        this.dur = this.trip.dur
        this.chimed = false
        this.on('start')
      } else if (s === 'levelling') {
        this.floor = this.target
        this.pos = this.floor
        this.vel = 0
        this.dur = rand(0.45, 0.85)
        this.recent.unshift(this.floor)
        this.recent.length = Math.min(this.recent.length, 12)
        this.kinds.unshift(floorKind(this.floor, this.seed))
        this.kinds.length = Math.min(this.kinds.length, 4)
        this.stops++
        this.on('stop')
      } else if (s === 'opening') {
        this.dur = rand(2.4, 2.8)
        this.on('opening')
      } else if (s === 'open') {
        const r = Math.random()
        this.dur = r < 0.12 ? rand(12, 18) : rand(5.0, 9.5)
        this.on('open')
      }
    }
    step(dt) {
      this.t += dt
      const k = this.t / this.dur,
        done = k >= 1
      switch (this.state) {
        case 'closing':
          this.door = 1 - CLOSE_CURVE(k)
          if (done) {
            this.door = 0
            this.on('shut')
            this.enter('closed')
          }
          break
        case 'closed':
          if (this.target === null) this.enter('closed')
          if (done) this.enter('travelling')
          break
        case 'travelling': {
          const t = Math.min(this.t, this.dur)
          this.pos = this.from + (this.dir * this.trip.pos(t)) / STOREY
          this.vel = this.trip.vel(t)
          if (!this.chimed && t > this.dur - 1.0) {
            this.chimed = true
            this.lanternOn = true
            this.on('arrive', this.dir)
          }
          if (done) this.enter('levelling')
          break
        }
        case 'levelling':
          if (done && this.ready()) this.enter('opening')
          break
        case 'opening':
          this.door = OPEN_CURVE(k)
          if (done) {
            this.door = 1
            this.enter('open')
          }
          break
        case 'open':
          if (done) {
            this.lanternOn = false
            this.on('closing')
            this.enter('closing')
          }
          break
      }
      this.lantern += ((this.lanternOn ? 1 : 0) - this.lantern) * Math.min(1, dt * 9)
    }
    get shown() {
      return Math.max(0, Math.min(LEVELS.length - 1, Math.round(this.pos)))
    }
    get moving() {
      return this.state === 'travelling'
    }
  }

  /* =====================================================================
   RENDERER
   ===================================================================== */
  class Renderer {
    constructor(canvas, seed) {
      this.canvas = canvas
      this.seed = seed
      const gl = (this.gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'high-performance',
      }))
      if (
        !gl ||
        !gl.getExtension('EXT_color_buffer_float') ||
        gl.getParameter(gl.MAX_DRAW_BUFFERS) < 8
      )
        throw new Error('unsupported')
      gl.getExtension('OES_texture_float_linear')
      this.atlas = new Atlas()
      this.vao = gl.createVertexArray()
      gl.bindVertexArray(this.vao)
      this.S = new Float32Array([0.05, 0.13, 0.24, 0.37, 0.52, 0.68, 0.84, 1])
      this.pTrace = this.prog(FS_TRACE)
      this.pG = this.prog(FS_GBUF)
      this.pComp = this.prog(FS_COMPOSE)
      this.pAt = this.prog(FS_ATROUS)
      this.pRay = this.prog(FS_RAYS)
      this.pLight = this.prog(FS_LIGHT)
      this.pMeter = this.prog(FS_METER)
      this.pSensor = this.prog(FS_SENSOR)
      this.pDct = this.prog(FS_DCT)
      this.pFinal = this.prog(FS_FINAL)
      this.camera()
      this.noiseTex()
      this.atlasTex = this.tex(1024, 1024, gl.RGBA8, gl.LINEAR)
      this.led = document.createElement('canvas')
      this.led.width = 256
      this.led.height = 96
      this.ledTex = gl.createTexture()
    }
    sh(type, src) {
      const gl = this.gl,
        s = gl.createShader(type)
      gl.shaderSource(s, src)
      gl.compileShader(s)
      return s
    }
    prog(fs) {
      const gl = this.gl,
        p = gl.createProgram(),
        v = this.sh(gl.VERTEX_SHADER, VS),
        f = this.sh(gl.FRAGMENT_SHADER, fs)
      gl.attachShader(p, v)
      gl.attachShader(p, f)
      gl.linkProgram(p)
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const m = (gl.getShaderInfoLog(f) || '') + gl.getProgramInfoLog(p)
        console.error(m)
        throw new Error('shader: ' + m.slice(0, 400))
      }
      p.u = {}
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS)
      for (let i = 0; i < n; i++) {
        const q = gl.getActiveUniform(p, i).name.replace('[0]', '')
        p.u[q] = gl.getUniformLocation(p, q)
      }
      return p
    }
    tex(w, h, fmt, filt, mips = 1) {
      const gl = this.gl,
        t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texStorage2D(gl.TEXTURE_2D, mips, fmt, w, h)
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        mips > 1 ? gl.LINEAR_MIPMAP_LINEAR : filt,
      )
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      return t
    }
    fbo(list) {
      const gl = this.gl,
        f = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, f)
      list.forEach((t, i) =>
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0),
      )
      gl.drawBuffers(list.map((_, i) => gl.COLOR_ATTACHMENT0 + i))
      return f
    }
    target(w, h, fmt, filt, mips) {
      const t = this.tex(w, h, fmt, filt, mips)
      return { t, f: this.fbo([t]), w, h }
    }
    camera() {
      // rear left corner, just under the ceiling, looking down across the car at the doors
      const p = [-0.8, 2.36, 1.735],
        at = [0.045, 1.285, 0],
        f = [at[0] - p[0], at[1] - p[1], at[2] - p[2]],
        l = Math.hypot(...f)
      f.forEach((v, i) => (f[i] = v / l))
      const r = cross(f, [0, 1, 0]),
        rl = Math.hypot(...r)
      r.forEach((v, i) => (r[i] = v / rl))
      const u0 = cross(r, f),
        a = 0.012
      const rr = r.map((v, i) => v * Math.cos(a) + u0[i] * Math.sin(a)),
        u = u0.map((v, i) => v * Math.cos(a) - r[i] * Math.sin(a))
      this.cam = { p, f, r: rr, u, lens: [1.42, 0.31, 16 / 9] }
    }
    noiseTex() {
      const gl = this.gl,
        d = new Uint8Array(256 * 256 * 4),
        r = makeRng(4242)
      for (let i = 0; i < d.length; i++) d[i] = r() * 256
      this.noise = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, this.noise)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, d)
      for (const [k, v] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.REPEAT],
        [gl.TEXTURE_WRAP_T, gl.REPEAT],
      ])
        gl.texParameteri(gl.TEXTURE_2D, k, v)
    }
    allocate(W, H, TW, TH) {
      const gl = this.gl,
        F = gl.RGBA16F,
        L = gl.LINEAR
      if (this.owned) {
        this.owned.forEach((t) => gl.deleteTexture(t))
      }
      const keep = this.tex.bind(this),
        own = (this.owned = [])
      this.tex = (...a) => {
        const t = keep(...a)
        own.push(t)
        return t
      }
      this.W = W
      this.H = H
      this.TW = TW
      this.TH = TH
      {
        const c = this.cam,
          pj = (w) => {
            const d = w.map((q, i) => q - c.p[i]),
              dt = (a) => d[0] * a[0] + d[1] * a[1] + d[2] * a[2],
              x = (dt(c.r) / dt(c.f)) * c.lens[0],
              y = (dt(c.u) / dt(c.f)) * c.lens[0],
              n = c.lens[2] ** 2 + 1
            let p = x,
              q = y
            for (let i = 0; i < 6; i++) {
              const r = (p * p + q * q) / n,
                k = 1 + c.lens[1] * r + c.lens[1] * 0.35 * r * r
              p = x / k
              q = y / k
            }
            return (p / c.lens[2]) * 0.5 + 0.5
          }
        const xs = [-0.62, 0.62].flatMap((x) =>
          [0, 1.2, 2.42].flatMap((y) => [-0.03, -0.42].map((z) => pj([x, y, z]))),
        )
        this.doorX = [
          Math.max(0, Math.floor(Math.min(...xs) * TW) - 2),
          Math.min(TW, Math.ceil(Math.max(...xs) * TW) + 2),
        ]
      }
      {
        const t = (this.st = gl.createTexture())
        this.owned.push(t)
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, t)
        gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, F, TW, TH, 8)
        for (const [k, v] of [
          [gl.TEXTURE_MIN_FILTER, L],
          [gl.TEXTURE_MAG_FILTER, L],
          [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
          [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
        ])
          gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v)
        this.fSt = gl.createFramebuffer()
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fSt)
        const at = []
        for (let i = 0; i < 8; i++) {
          gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, t, 0, i)
          at.push(gl.COLOR_ATTACHMENT0 + i)
        }
        gl.drawBuffers(at)
      }
      this.closed = this.target(TW, TH, F, L)
      this.G = [0, 1].map(() => ({
        a: this.target(W, H, F, L),
        n: this.target(W, H, gl.RGBA32F, gl.NEAREST),
        l: this.target(TW, TH, gl.RGBA32F, gl.NEAREST),
      }))
      this.gi = 0
      this.cD = this.tex(W, H, F, L)
      this.cA = this.tex(W, H, F, L)
      this.cN = this.tex(W, H, gl.RGBA32F, gl.NEAREST)
      this.fC = this.fbo([this.cD, this.cA, this.cN])
      this.at = [this.target(W, H, F, L), this.target(W, H, F, L)]
      this.hdr = this.target(W, H, F, L, 7)
      this.met = this.target(64, 64, F, L, 7)
      this.exp = [
        this.target(1, 1, gl.RGBA32F, gl.NEAREST),
        this.target(1, 1, gl.RGBA32F, gl.NEAREST),
      ]
      this.ei = 0
      this.sen = this.target(W, H, F, L)
      this.d = [0, 1, 2].map(() => this.target(W, H, F, gl.NEAREST))
      this.dec = [this.target(W, H, F, L), this.target(W, H, F, L)]
      this.di = 0
      this.tex = keep
      this.ray = this.target(W, H, gl.RGBA32F, gl.NEAREST)
      this.use(this.pRay, this.ray.f, W, H)
      this.tri()
      this.vf = 0
      this.first = true
    }
    upload(o) {
      const gl = this.gl
      o.tex = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, o.tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 512, o.H, 0, gl.RGBA, gl.FLOAT, o.F)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
      o.F = null
      return o
    }
    sendAtlas() {
      const gl = this.gl
      gl.bindTexture(gl.TEXTURE_2D, this.atlasTex)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.atlas.c)
    }
    start() {
      this.car = this.upload(buildFloor(-1, this.seed, this.atlas))
      this.sendAtlas()
      this.closedPass = 0
      this.closedRow = 0
      this.gJob = null
      this.floorPass = 0
      this.floorRow = 0
      this.scene = null
      this.renderG(this.car, this.gi, 0, 24)
    }
    loadFloor(i) {
      if (this.scene) this.gl.deleteTexture(this.scene.tex)
      this.scene = this.upload(buildFloor(i, this.seed, this.atlas))
      this.scene.level = i
      this.sendAtlas()
      this.floorPass = 0
      this.floorRow = 0
      this.gJob = { n: 0, i: 1 - this.gi }
    }
    use(p, target, w, h) {
      const gl = this.gl
      gl.useProgram(p)
      gl.bindFramebuffer(gl.FRAMEBUFFER, target)
      gl.viewport(0, 0, w, h)
      this.unit = 0
      this.p = p
      const u = p.u,
        c = this.cam
      for (const [n, x] of [
        ['uCam', c.p],
        ['uCR', c.r],
        ['uCU', c.u],
        ['uCF', c.f],
        ['uLens', c.lens],
      ])
        if (u[n]) gl.uniform3fv(u[n], x)
      if (u.uRes) gl.uniform2f(u.uRes, w, h)
      if (u.uNoise) this.bind('uNoise', this.noise)
      if (u.uAtlas) this.bind('uAtlas', this.atlasTex)
    }
    bind(n, t) {
      const gl = this.gl
      if (!this.p.u[n]) return
      gl.activeTexture(gl.TEXTURE0 + this.unit)
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.uniform1i(this.p.u[n], this.unit++)
    }
    f(n, ...v) {
      const l = this.p.u[n]
      if (l) this.gl['uniform' + v.length + 'f'](l, ...v)
    }
    i(n, v) {
      const l = this.p.u[n]
      if (l) this.gl.uniform1i(l, v)
    }
    tri() {
      this.gl.drawArrays(this.gl.TRIANGLES, 0, 3)
    }
    sceneU(o) {
      this.bind('uScene', o.tex)
      this.i('uNodes', o.nodes)
      this.i('uOffP', o.offP)
      this.i('uOffM', o.offM)
    }
    renderG(o, gi, from, to) {
      const gl = this.gl,
        { W, H } = this
      if (from === 0)
        for (const q of [this.G[gi].n, this.G[gi].l]) {
          this.use(this.pG, q.f, q.w, q.h)
          this.sceneU(o)
          this.i('uWhich', 1)
          this.i('uPass', 0)
          this.tri()
        }
      this.use(this.pG, this.G[gi].a.f, W, H)
      this.sceneU(o)
      this.i('uWhich', 0)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA)
      for (let k = from; k < to; k++) {
        gl.blendColor(0, 0, 0, 1 / (k + 1))
        this.i('uPass', k + 1)
        this.tri()
      }
      gl.disable(gl.BLEND)
    }
    /* trace `rows` scanlines of the current sample; samples accumulate as a running mean */
    trace(rows, which) {
      const gl = this.gl,
        W = this.TW,
        H = this.TH,
        cl = which === 'closed',
        o = cl ? this.car : this.scene
      let pass = cl ? this.closedPass : this.floorPass,
        row = cl ? this.closedRow : this.floorRow
      this.use(this.pTrace, cl ? this.closed.f : this.fSt, W, H)
      this.sceneU(o)
      gl.uniform4fv(this.p.u.uL, o.L)
      gl.uniform3fv(this.p.u.uLN, o.LN)
      this.i('uNL', o.nL)
      this.i('uMode', cl ? 1 : 0)
      this.i('uSeed', cl ? 3 : 11 + o.level)
      gl.uniform1fv(this.p.u.uS, this.S)
      gl.uniform3fv(this.p.u.uLandDoor, o.landDoor)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA)
      gl.enable(gl.SCISSOR_TEST)
      const [dx0, dx1] = this.doorX,
        part = (x, w, n, p) => {
          if (w <= 0) return
          gl.scissor(x, row, w, n)
          gl.blendColor(0, 0, 0, 1 / (p + 1))
          this.i('uPass', p)
          this.i('uHallPass', p % 3 !== 2 ? 1 : 0)
          this.tri()
        }
      // the doorway columns get every sample; the plain steel either side needs only half as many
      while (rows > 0) {
        const n = Math.min(rows, H - row)
        if (cl) part(0, W, n, pass)
        else {
          part(dx0, dx1 - dx0, n, pass)
          if (pass % 2 === 0) {
            part(0, dx0, n, pass >> 1)
            part(dx1, W - dx1, n, pass >> 1)
          }
        }
        row += n
        rows -= n
        if (row >= H) {
          row = 0
          pass++
        }
      }
      gl.disable(gl.SCISSOR_TEST)
      gl.disable(gl.BLEND)
      if (cl) {
        this.closedPass = pass
        this.closedRow = row
      } else {
        this.floorPass = pass
        this.floorRow = row
      }
    }
    gStep(n = 4) {
      const j = this.gJob
      if (!j) return false
      this.renderG(this.scene, j.i, j.n, j.n + n)
      j.n += n
      if (j.n >= 24) {
        this.gi = j.i
        this.gJob = null
      }
      return true
    }
    drawLed(text, arrow, phase) {
      const key = text + arrow + phase
      if (key === this.ledKey) return
      this.ledKey = key
      const c = this.led,
        g = c.getContext('2d')
      g.fillStyle = '#000'
      g.fillRect(0, 0, 256, 96)
      const dot = (x, y, on) => {
        g.fillStyle = on ? '#fff' : '#160f0e'
        g.beginPath()
        g.arc(8 + x * 9.6, 9.5 + y * 9.6, on ? 4.5 : 3.6, 0, 7)
        g.fill()
      }
      const on = new Set()
      const put = (rows, ox, oy = 1) =>
        rows.forEach((r, y) =>
          [...r].forEach((q, x) => {
            if (q === '1') on.add(x + ox + ',' + (y + oy))
          }),
        )
      const chars = [...text]
      let x = chars.length === 1 ? 16 : 13
      for (const ch of chars) {
        put(FONT[ch], x)
        x += 6
      }
      if (arrow) {
        let a = ['0001000', '0011100', '0111110', '1111111', '0011100', '0011100', '0011100']
        if (arrow < 0) a = a.slice().reverse()
        const o = ((phase % 9) + 9) % 9
        for (let y = 0; y < 7; y++) {
          const sy = (y + arrow * o + 18) % 9
          if (sy < 7) put([a[sy]], 2, y + 1)
        }
      }
      for (let y = 0; y < 9; y++) for (let q = 0; q < 26; q++) dot(q, y, on.has(q + ',' + y))
      this.upCanvas(this.ledTex, c)
    }
    upCanvas(t, c) {
      const gl = this.gl
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    }
    layout(w, h) {
      const fa = 16 / 9,
        va = w / h,
        a = Math.max(1.22, Math.min(fa * 1.02, va))
      this.crop = a < fa ? [(1 - a / fa) * 0.46, 0, a / fa, 1] : [0, (1 - fa / a) * 0.5, 1, fa / a]
      const rw = Math.min(w, h * a),
        rh = rw / a
      this.rect = [
        Math.round((w - rw) / 2),
        Math.round((h - rh) / 2),
        Math.round(rw),
        Math.round(rh),
      ]
    }
    /* one video frame */
    frame(v) {
      const gl = this.gl,
        { W, H } = this,
        G = this.G[this.gi]
      gl.disable(gl.BLEND)
      let src
      // assembling and denoising is only repeated while the doors move or the light has refined noticeably
      const q3 = (n) => Math.floor(Math.log2(n + 1) * 2.5),
        sig = [
          v.door.toFixed(4),
          v.door > 0
            ? this.gi + '.' + q3(this.floorPass) + '.' + (this.scene && this.scene.level)
            : '',
          q3(this.closedPass),
        ].join()
      if (sig !== this.sig || this.first) {
        this.sig = sig
        this.use(this.pComp, this.fC, W, H)
        gl.activeTexture(gl.TEXTURE0 + this.unit)
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.st)
        gl.uniform1i(this.p.u.uSt, this.unit++)
        this.bind('uClosed', this.closed.t)
        this.bind('uGA', G.a.t)
        this.bind('uGN', G.n.t)
        this.bind('uGL', G.l.t)
        gl.uniform1fv(this.p.u.uS, this.S)
        this.f('s', v.door)
        this.f('uHave', this.floorPass > 0 && !this.gJob ? 1 : 0)
        const e = this.scene ? this.scene.edge : [0.3, 0.3, 0.3]
        this.f('uEdge', ...e)
        this.f('uTR', this.TW, this.TH)
        {
          let a = 0
          while (a < 7 && this.S[a] <= v.door) a++
          gl.uniform2i(this.p.u.uBr, a, a + 1)
        }
        this.tri()
        const spp =
          v.door < 0.03 ? this.closedPass : Math.min(this.closedPass * 2, this.floorPass * 0.6)
        src = this.cD
        const sg = Math.max(0.05, Math.min(1.6, (2.1 * W) / this.TW / Math.sqrt(spp + 1)))
        const its = this.its ?? (W / this.TW > 2.2 ? 5 : 4)
        for (let k = 0; k < its; k++) {
          const t = this.at[k & 1]
          this.use(this.pAt, t.f, W, H)
          this.bind('uD', src)
          this.bind('uN', this.cN)
          this.bind('uRay', this.ray.t)
          this.i('uStep', 1 << k)
          this.i('uFire', Math.ceil((2 * W) / this.TW))
          this.f('uSig', sg * Math.pow(0.72, k))
          this.f('uDoorSig', v.door > 0.001 ? 2.4 : 1)
          this.tri()
          src = t.t
        }
        this.denoised = src
      }
      src = this.denoised
      this.use(this.pLight, this.hdr.f, W, H)
      this.bind('uD', src)
      this.bind('uA', this.cA)
      this.bind('uN', this.cN)
      this.bind('uLed', this.ledTex)
      this.f('s', v.door)
      this.f('uLedOn', v.led)
      this.f('uLeakPos', v.leakPos)
      this.f('uLeakGain', ...v.leakGain)
      this.f('uLeak', 1, 0.93, 0.82, 0)
      this.f('uBtn', v.btn[0], v.btn[1], v.btn[2], 0)
      this.f('uLantern', v.lantern, v.dir)
      this.f('uHallFlick', v.flick)
      this.f('uCarDim', v.dim)
      this.tri()
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.hdr.t)
      gl.generateMipmap(gl.TEXTURE_2D)
      this.use(this.pMeter, this.met.f, 64, 64)
      this.bind('uT', this.hdr.t)
      this.i('uWhich', 0)
      this.bind('uPrev', this.exp[this.ei].t)
      this.tri()
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.met.t)
      gl.generateMipmap(gl.TEXTURE_2D)
      const ne = 1 - this.ei
      this.use(this.pMeter, this.exp[ne].f, 1, 1)
      this.bind('uT', this.met.t)
      this.bind('uPrev', this.exp[this.ei].t)
      this.i('uWhich', 1)
      this.f('uRate', this.first ? 1 : v.aeRate)
      this.f('uKey', this.key ?? 0.51, 4.6)
      this.tri()
      this.ei = ne
      this.use(this.pSensor, this.sen.f, W, H)
      this.bind('uT', this.hdr.t)
      this.bind('uExp', this.exp[this.ei].t)
      this.f('uShake', ...v.shake)
      this.f('uTime', v.time % 997)
      this.f('uNoiseAmt', 0.0125)
      this.tri()
      const key = this.first || this.vf % 38 === 0,
        pr = this.dec[this.di],
        nx = this.dec[1 - this.di]
      let s = this.sen.t
      for (let k = 0; k < 4; k++) {
        const t = k < 3 ? this.d[k] : nx
        this.use(this.pDct, t.f, W, H)
        this.bind('uT', s)
        this.bind('uPrev', pr.t)
        this.i('uWhich', k)
        this.f('uInter', key ? 0 : 1)
        this.f('uQ', key ? 1.15 : 1.0)
        this.tri()
        s = t.t
      }
      this.di = 1 - this.di
      this.vf++
      this.first = false
      this.present(v.fade)
    }
    present(fade) {
      const c = this.canvas
      this.use(this.pFinal, null, c.width, c.height)
      this.bind('uT', this.dec[this.di].t)
      this.f('uCrop', ...this.crop)
      this.f('uRect', ...this.rect)
      this.f('uFade', fade)
      this.tri()
    }
    sync(f = this.closed.f) {
      const gl = this.gl
      gl.bindFramebuffer(gl.FRAMEBUFFER, f)
      gl.readPixels(0, this.TH - 1, 1, 1, gl.RGBA, gl.FLOAT, (this.px4 ||= new Float32Array(4)))
    }
  }
  const FONT = {
    0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    2: ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
    3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    6: ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
    7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    9: ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
    B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  }

  /* =====================================================================
   AUDIO: synthesised, off until the viewer turns it on
   ===================================================================== */
  class Sound {
    constructor() {
      this.on = false
    }
    init() {
      const A = (this.ctx = new (window.AudioContext || window.webkitAudioContext)()),
        t = A.currentTime
      const m = (this.master = A.createGain())
      m.gain.value = 0
      const comp = A.createDynamicsCompressor()
      m.connect(comp)
      comp.connect(A.destination)
      const len = A.sampleRate * 5,
        buf = A.createBuffer(1, len, A.sampleRate),
        d = buf.getChannelData(0)
      let b0 = 0,
        b1 = 0,
        b2 = 0
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1
        b0 = 0.997 * b0 + w * 0.029
        b1 = 0.985 * b1 + w * 0.032
        b2 = 0.95 * b2 + w * 0.048
        d[i] = (b0 + b1 + b2 + w * 0.05) * 0.9
      }
      const fd = 4000
      for (let i = 0; i < fd; i++) {
        const k = i / fd
        d[i] = d[i] * k + d[len - fd + i] * (1 - k)
      }
      this.buf = buf
      const noise = (type, f, q, g, rate = 1) => {
        const s = A.createBufferSource()
        s.buffer = buf
        s.loop = true
        s.loopEnd = (len - fd) / A.sampleRate
        s.playbackRate.value = rate
        const fl = A.createBiquadFilter()
        fl.type = type
        fl.frequency.value = f
        fl.Q.value = q
        const G = A.createGain()
        G.gain.value = g
        s.connect(fl)
        fl.connect(G)
        G.connect(m)
        s.start(t, Math.random() * 3)
        return { g: G.gain, f: fl.frequency, s }
      }
      const osc = (type, f, g, lp) => {
        const o = A.createOscillator()
        o.type = type
        o.frequency.value = f
        const G = A.createGain()
        G.gain.value = g
        let n = o
        if (lp) {
          const l = A.createBiquadFilter()
          l.type = 'lowpass'
          l.frequency.value = lp
          o.connect(l)
          n = l
        }
        n.connect(G)
        G.connect(m)
        o.start()
        return { g: G.gain, f: o.frequency }
      }
      this.vent = noise('lowpass', 520, 0.4, 0.3)
      this.vent2 = noise('bandpass', 1350, 0.7, 0.045, 1.13)
      this.fan = osc('sine', 118, 0.012)
      this.rumble = noise('lowpass', 95, 0.8, 0, 0.7)
      this.wind = noise('bandpass', 420, 0.5, 0, 0.9)
      this.m1 = osc('sawtooth', 44, 0, 210)
      this.m2 = osc('triangle', 88.7, 0, 420)
      this.m3 = osc('sine', 262, 0)
      this.door = noise('bandpass', 780, 0.8, 0, 1.2)
      this.door2 = noise('lowpass', 210, 0.7, 0)
      this.hall = noise('bandpass', 260, 0.5, 0, 0.8)
      this.hum = osc('sawtooth', 120, 0, 380)
    }
    toggle(v) {
      this.on = v
      if (v && !this.ctx) this.init()
      if (!this.ctx) return
      if (v) this.ctx.resume()
      this.master.gain.setTargetAtTime(v ? 0.5 : 0, this.ctx.currentTime, 0.25)
    }
    hit(f, g, dur, ty = 'lowpass') {
      if (!this.on) return
      const A = this.ctx,
        t = A.currentTime,
        s = A.createBufferSource()
      s.buffer = this.buf
      const l = A.createBiquadFilter()
      l.type = ty
      l.frequency.value = f
      const G = A.createGain()
      G.gain.setValueAtTime(0, t)
      G.gain.linearRampToValueAtTime(g, t + 0.006)
      G.gain.exponentialRampToValueAtTime(0.0004, t + dur)
      s.connect(l)
      l.connect(G)
      G.connect(this.master)
      s.start(t, Math.random() * 3, dur + 0.05)
    }
    chime(dir) {
      if (!this.on) return
      const A = this.ctx,
        ding = (t, f, g) =>
          [
            [1, 1],
            [2.005, 0.32],
            [3.01, 0.1],
            [5.4, 0.035],
          ].forEach(([k, a]) => {
            const o = A.createOscillator()
            o.frequency.value = f * k
            const G = A.createGain()
            G.gain.setValueAtTime(0, t)
            G.gain.linearRampToValueAtTime(g * a, t + 0.005)
            G.gain.exponentialRampToValueAtTime(0.0002, t + 1.5 / Math.sqrt(k))
            o.connect(G)
            G.connect(this.master)
            o.start(t)
            o.stop(t + 1.7)
          })
      const t = A.currentTime + 0.02
      if (dir > 0) ding(t, 830, 0.085)
      else {
        ding(t, 830, 0.08)
        ding(t + 0.42, 659, 0.075)
      }
    }
    update(e, ds, kind) {
      if (!this.on) return
      const t = this.ctx.currentTime,
        k = 0.12,
        v = e.vel / 3.3,
        s = (p, x) => p.setTargetAtTime(x, t, k)
      s(this.rumble.g, v * 0.75)
      s(this.wind.g, v * v * 0.16)
      s(this.wind.f, 300 + v * 260)
      s(this.m1.g, e.moving ? 0.01 + 0.03 * v : 0)
      s(this.m1.f, 38 + v * 46)
      s(this.m2.g, e.moving ? 0.01 + 0.016 * v : 0)
      s(this.m2.f, 76.6 + v * 93)
      s(this.m3.g, e.moving ? 0.0035 * (1 - v * 0.4) : 0)
      s(this.m3.f, 210 + v * 330)
      const dv = Math.min(1, Math.abs(ds) * 1.4)
      this.door.g.setTargetAtTime(dv * 0.16 * (0.75 + 0.5 * Math.random()), t, 0.04)
      this.door2.g.setTargetAtTime(dv * 0.55, t, 0.05)
      const big =
        kind === 'parking' || kind === 'unfinished' || kind === 'utility' || kind === 'storage'
      s(this.hall.g, e.door * (big ? 0.3 : 0.1))
      s(this.hall.f, big ? 150 : 420)
      s(this.hum.g, e.door * (big ? 0.01 : 0.003))
    }
  }

  /* =====================================================================
   APP
   ===================================================================== */

  const Q = new URLSearchParams(location.search)
  const SEED = Number.isFinite(parseInt(Q.get('seed'))) ? parseInt(Q.get('seed')) : 7719
  let R
  const snd = new Sound()
  let lost = false
  soundControl((on) => {
    snd.toggle(on)
    return snd.ctx
  })

  function resize() {
    const aspect = Math.max(1.22, Math.min((16 / 9) * 1.02, innerWidth / innerHeight))
    const width = Math.min(innerWidth, innerHeight * aspect),
      height = width / aspect
    Object.assign(canvas.style, { margin: 'auto', width: width + 'px', height: height + 'px' })
    const d = Math.min(2, devicePixelRatio || 1, 2560 / width),
      w = Math.max(2, Math.round(width * d)),
      h = Math.max(2, Math.round(height * d))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    R.layout(w, h)
    if (!R.first) R.present(fade)
  }
  const leakOf = (i) => {
    if (i < 0 || i >= LEVELS.length) return 0.02
    const h = hash32(SEED, 555 + i) / 4294967296
    return h < 0.12 ? 0.03 : 0.1 + h * 0.5
  }
  let fade = 0,
    time = 0,
    lastDoor = 0,
    shake = 0,
    shakeT = 0,
    phase = 0,
    acc = 0,
    last = -67,
    rows = 24,
    fences = [],
    lat = 30,
    rate = 20,
    rateT = 0,
    rateN = 0,
    lastShown = -1
  const TARGET = 200,
    READY = 40,
    FPS = 15 // the recorder runs at 15 frames a second
  const E = new Elevator(SEED, 24)
  const start = LEVELS.indexOf((Q.get('floor') || '').toUpperCase())
  if (start >= 0) E.forced = start
  E.ready = () => !R.gJob && R.floorPass >= READY
  E.on = (ev, a) => {
    if (ev === 'destination') {
      if (!R.scene || R.scene.level !== a) R.loadFloor(a)
    } else if (ev === 'shut') {
      shake = 0.9
      shakeT = 0
      snd.hit(170, 1.5, 0.28)
      snd.hit(1500, 0.22, 0.07, 'bandpass')
    } else if (ev === 'opening') {
      snd.hit(900, 0.28, 0.09, 'bandpass')
      snd.hit(140, 0.7, 0.2)
    } else if (ev === 'open') snd.hit(220, 0.6, 0.16)
    else if (ev === 'closing') snd.hit(700, 0.16, 0.07, 'bandpass')
    else if (ev === 'arrive') snd.chime(a)
    else if (ev === 'start') {
      shake = 0.55
      shakeT = 0
      snd.hit(110, 0.9, 0.35)
      snd.hit(1900, 0.07, 0.05, 'bandpass')
    } else if (ev === 'stop') {
      shake = 0.5
      shakeT = 0
      snd.hit(120, 0.8, 0.3)
    }
  }
  function view(dt) {
    const i = E.shown
    if (i !== lastShown && lastShown >= 0 && E.moving) snd.hit(260, 0.22, 0.09)
    lastShown = i
    phase += dt * (E.moving ? 7 : 0)
    const arrow = E.moving ? E.dir : E.state === 'closed' && E.target !== null ? E.dir : 0
    R.drawLed(LEVELS[i], arrow, E.moving ? Math.floor(phase) : 0)
    const bi =
        E.target !== null && (E.state === 'closed' || (E.moving && !E.chimed)) ? E.target : -1,
      bp = bi >= 0 ? btnPos(bi) : [0, -9]
    const delay = E.state === 'closed' ? Math.max(0, Math.min(1, (E.t - 0.35) * 9)) : 1
    const fl = Math.floor(E.pos + 1e-4),
      fr = E.pos - fl
    shakeT += dt
    const v = E.vel / 3.3,
      q = shake * Math.exp(-shakeT * 5.5)
    return {
      door: E.door,
      led: 0.94 + 0.06 * Math.sin(time * 41),
      leakPos: Math.max(0, fr) * STOREY,
      leakGain: [leakOf(fl), leakOf(fl + 1)],
      btn: [bp[0], bp[1], bi >= 0 ? delay : 0],
      lantern: E.lantern,
      dir: E.dir,
      flick: 1 + 0.008 * Math.sin(time * 5.1) + 0.006 * Math.sin(time * 13.7),
      dim: 1 - 0.012 * v + 0.003 * Math.sin(time * 9),
      aeRate: 0.085,
      shake: [
        v * 0.16 * (Math.random() - 0.5) + q * 0.5 * Math.sin(shakeT * 47),
        v * 0.26 * (Math.random() - 0.5) + q * Math.sin(shakeT * 39),
      ],
      time,
      fade,
    }
  }
  function traceBudget() {
    const gl = R.gl // Small slices, at most three in flight. The slice size follows measured latency inside bounds set by the start-up benchmark.
    const now = performance.now(),
      base = R.TH / R.ms
    while (fences.length) {
      const q = fences[0],
        s = gl.clientWaitSync(q.s, 0, 0)
      if (s === gl.TIMEOUT_EXPIRED) break
      gl.deleteSync(q.s)
      fences.shift()
      lat = lat * 0.9 + (now - q.t) * 0.1
    }
    rows = Math.max(
      base * 4,
      Math.min(base * 15, rows * (fences.length >= 3 || lat > 62 ? 0.96 : 1.03)),
    )
    if (fences.length >= 3) return
    if (R.gStep(2)) return
    let want = 0,
      job = null
    const moving = E.state === 'opening' || E.state === 'closing',
      n = Math.max(3, Math.floor(rows * (moving ? 0.4 : 1)))
    if (R.scene && R.floorPass < TARGET) {
      job = 'floor'
      const left = (TARGET - R.floorPass) * R.TH - R.floorRow
      let tl = 4
      if (E.state === 'closed') tl = 4
      else if (E.moving) tl = E.dur - E.t + 1
      else if (E.state === 'open') tl = 5
      want = Math.min(n, Math.ceil(left / Math.max(20, tl * 60 * 0.8)))
    } else if (R.closedPass < 900) {
      job = 'closed'
      want = Math.min(n, Math.ceil(R.TH * 0.75))
    }
    if (!job) return
    R.trace(want, job)
    rateN += want / R.TH
    fences.push({ s: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t: now })
    gl.flush()
  }
  function loop(ts) {
    if (lost) return
    const dt = Math.min(0.1, (ts - last) / 1000 || 0)
    last = ts
    time += dt
    E.step(dt)
    fade = Math.min(1, fade + dt * 0.9)
    snd.update(E, (E.door - lastDoor) / Math.max(dt, 0.001), R.scene && R.scene.kind)
    lastDoor = E.door
    acc += dt
    rateT += dt
    if (rateT > 2) {
      rate = rate * 0.5 + (rateN / rateT) * 0.5
      rateT = rateN = 0
      const cap = Math.max(rate, (rows * 42) / R.TH)
      E.minTravel = Math.min(16, Math.max(4, (READY * 1.15) / cap))
    }
    if (acc >= 1 / FPS - 0.004) {
      acc = acc > 0.2 ? 0 : Math.max(0, acc - 1 / FPS)
      R.frame(view(1 / FPS))
    }
    traceBudget()
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
    fail('Signal lost. Reconnecting…')
  })
  canvas.addEventListener('webglcontextrestored', () => location.reload())
  async function boot() {
    try {
      await new Promise((r) => setTimeout(r, 30))
      R = new Renderer(canvas, SEED)
      const W = 1024,
        H = 576,
        q = Q.get('quality')
      const time2 = () => {
        let best = 1e9
        R.trace(R.TH, 'closed')
        R.sync()
        for (let i = 0; i < 3; i++) {
          const t = performance.now()
          R.trace(R.TH, 'closed')
          R.sync()
          best = Math.min(best, performance.now() - t)
        }
        return best
      }
      // light is traced at a resolution this GPU can sustain; geometry, textures and feed stay at 1024 x 576
      R.allocate(W, H, 512, 288)
      R.start()
      let ms = time2()
      const sizes = {
          low: [384, 216],
          medium: [512, 288],
          good: [640, 360],
          high: [768, 432],
          full: [1024, 576],
        },
        pick =
          sizes[q] ||
          (ms > 110
            ? sizes.low
            : ms > 58
              ? sizes.medium
              : ms > 14
                ? sizes.good
                : ms > 5
                  ? sizes.high
                  : sizes.full)
      if (pick[0] !== R.TW) {
        R.allocate(W, H, ...pick)
        R.start()
        ms = time2()
      }
      R.ms = ms
      rows = (R.TH * 9) / ms
      const need = Math.min(48, Math.max(12, 1500 / ms))
      while (R.closedPass < need) {
        R.trace(R.TH, 'closed')
        R.sync()
        await new Promise((r) => setTimeout(r, 0))
      }
      resize()
      lost = false
      fences = []
      if (E.target !== null && E.state !== 'open') R.loadFloor(E.target)
      addEventListener('resize', resize)
      play(loop)
    } catch (error) {
      console.error(error)
      fail('Elevator needs WebGL 2 and floating-point render targets.')
    }
  }
  boot()
}
try {
  startCamera()
} catch (error) {
  console.error(error)
  fail('The simulated camera could not start on this graphics driver.')
}
