import { cameraDisplay } from './display.js'
import { soundControl } from './sound.js'
const { canvas, play, fail } = cameraDisplay('10')
function startCamera() {
  /* ============================================================ SHADERS */
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow; precision highp sampler2D;
#define PI 3.14159265
`

  /* Everything that needs to be lit shares this block. Light 0 (near streetlight)
   uses a real shadow map; every other light is occluded by the train through a
   side-on silhouette texture, which is what makes light strobe through the gaps. */
  const LIGHT = `
#define NL 12
uniform vec3 uCam; uniform float uTime,uWet,uRain;
uniform vec4 uLP[NL]; uniform vec4 uLC[NL]; uniform vec4 uLD[NL];
uniform sampler2DShadow uShadow; uniform mat4 uShVP;
uniform sampler2D uSil; uniform sampler2D uNoise;
const vec4 SIL=vec4(-32.,-.4,96.,7.2);
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float trainVis(vec3 P,vec3 L,float lod){
  if(P.z*L.z>0.) return 1.;
  float v=1.;
  for(int k=0;k<3;k++){
    float z=(float(k)-1.)*1.32, t=(z-P.z)/(L.z-P.z);
    if(t<=.01||t>=1.) continue;
    vec2 q=mix(P.xy,L.xy,t);
    v*=1.-textureLod(uSil,(q-SIL.xy)/SIL.zw,lod).r;
  }
  return v;
}
float shadow0(vec3 P,vec3 N,float rnd,int taps){
  vec4 s=uShVP*vec4(P+N*.045,1.); if(s.w<=0.) return 1.;
  vec3 c=s.xyz/s.w*.5+.5;
  if(any(lessThan(c.xy,vec2(0.)))||any(greaterThan(c.xy,vec2(1.)))||c.z>1.) return 1.;
  c.z-=.00025; float o=0., a=rnd*6.2831;
  for(int i=0;i<taps;i++){ float r=sqrt((float(i)+.5)/float(taps))*.0016; a+=2.39996;
    o+=texture(uShadow,vec3(c.xy+r*vec2(cos(a),sin(a)),c.z)); }
  return o/float(taps);
}
float pattern(int i,vec3 L){
  float kind=uLC[i].w; float c=dot(-L,uLD[i].xyz), e=uLD[i].w;
  if(kind<.5) return smoothstep(-.02,.45,c)*(.35+.65*pow(max(c,0.),e));
  if(kind<1.5) return .05+.95*pow(abs(c),e);
  if(kind<2.5) return .012+pow(max(c,0.),e);
  return 1.;
}
float D_G(float nh,float nl,float nv,float a,float al){
  float a2=al*al, d=nh*nh*(a2-1.)+1.; float D=a2/(PI*d*d); float n=a/al; D*=n*n;
  float k=a*.5+.05; return D*.25/((nl*(1.-k)+k)*(nv*(1.-k)+k));
}
vec3 sky(vec3 d){
  float y=max(d.y,0.);
  vec3 c=mix(vec3(.0062,.0058,.0062),vec3(.0011,.0015,.0026),1.-exp(-y*5.));
  float az=dot(normalize(d.xz+1e-5),normalize(vec2(.30,-1.)));
  c+=vec3(.017,.0100,.0052)*exp(-y*8.)*pow(max(az*.5+.5,0.),14.);
  float cl=texture(uNoise,d.xz/(y+.18)*.05+uTime*.0004).r;
  c*=.72+.56*smoothstep(.3,.75,cl);
  return c;
}
vec3 shadeLite(vec3 P,vec3 N,vec3 alb,float wrap){
  vec3 o=alb*vec3(.0030,.0032,.0042);
  for(int i=0;i<11;i++){ vec3 I=uLC[i].rgb; if(I.r+I.g+I.b<1e-3) continue; vec3 Lv=uLP[i].xyz-P; float d2=dot(Lv,Lv); vec3 L=Lv*inversesqrt(d2);
    float nl=(dot(N,L)+wrap)/(1.+wrap); if(nl<=0.) continue; float E=pattern(i,L)/(d2+.05)*nl; if(E*I.r<6e-4) continue;
    E*= i==0?shadow0(P,N,.4,1):trainVis(P,uLP[i].xyz,1.6); o+=I*E*alb/PI; }
  return o; }
vec3 shade(vec3 P,vec3 N,vec3 V,vec3 alb,float rough,float metal,float sk,float ao,float rnd,int taps){
  vec3 F0=mix(vec3(.04),alb,metal), dif=alb*(1.-metal)/PI; float a=max(rough*rough,.003);
  float nv=max(dot(N,V),.04); vec3 o=vec3(0.);
  for(int i=0;i<NL;i++){
    vec3 I=uLC[i].rgb; if(I.r+I.g+I.b<1e-4) continue;
    vec3 Lv=uLP[i].xyz-P; float d2=dot(Lv,Lv), d=sqrt(d2); vec3 L=Lv/d; float nl=dot(N,L);
    if(nl<=0.) continue;
    float E=pattern(i,L)/(d2+.04); if(E*max(I.r,max(I.g,I.b))<1.1e-3) continue;
    float vis= i==0 ? shadow0(P,N,rnd,taps) : trainVis(P,uLP[i].xyz, i==1?1.:1.6);
    if(vis<.004) continue;
    vec3 H=normalize(L+V); float nh=max(dot(N,H),0.), vh=max(dot(V,H),0.);
    vec3 F=F0+(1.-F0)*pow(1.-vh,5.);
    o+=I*(E*nl*vis)*(dif+F*D_G(nh,nl,nv,a,min(1.,a+uLP[i].w/(d*2.)))*sk);
  }
  /* cheap bounce: the wet ground around each lamp glows back up */
  vec3 amb=mix(vec3(.0024,.0021,.0020),vec3(.0030,.0035,.0050),N.y*.5+.5);
  for(int i=2;i<4;i++){ vec3 q=uLP[i].xyz-P; amb+=uLC[i].rgb*.010/(dot(q,q)+5.); }
  { vec3 q=vec3(12.,0.,4.)-P; amb+=vec3(1.,.62,.3)*.55/(dot(q,q)+60.)*(P.z>0.?1.:.35); }
  vec3 R=reflect(-V,N); vec3 Fe=F0+(max(vec3(1.-rough),F0)-F0)*pow(1.-nv,5.);
  o+=ao*(alb*(1.-metal)*amb*1.6+Fe*sky(R)*(1.-rough*.7)*.8*step(-.2,R.y));
  return o;
}`

  /* ---------- cars, trucks, wheels, crossing hardware */
  const VS_MESH =
    HEAD +
    `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC;
layout(location=3) in vec4 aM; layout(location=4) in vec2 aT;
uniform mat4 uVP,uM; invariant gl_Position; out vec3 vP,vN,vL,vLN; out vec4 vC; out vec4 vMt; out vec2 vT;
void main(){ vec4 w=uM*vec4(aP,1.); vP=w.xyz; vN=mat3(uM)*aN; vLN=aN; vL=aP; vC=vec4(aC.rgb*aC.rgb,aC.a); vMt=aM; vT=aT; gl_Position=uVP*w; }`

  const FS_MESH =
    HEAD +
    LIGHT +
    `
in vec3 vP,vN,vL,vLN; in vec4 vC; in vec4 vMt; in vec2 vT;
uniform sampler2D uSide; uniform vec3 uPA,uPB,uRetro; uniform vec4 uW; /* seed,dirt,rust,moving */ uniform vec4 uEm; uniform float uPass;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){
  float dist=length(vP-uCam); vec3 V=(uCam-vP)/dist, N=normalize(vN), LN=normalize(vLN);
  if(uPass>.5&&vP.y<.0) discard;
  float rnd=ign(gl_FragCoord.xy), sp=floor(vMt.a*16.+.5), metal=vMt.g, rough=vMt.r, seed=uW.x;
  vec3 alb=vC.rgb; float pt=vC.a;
  if(pt>.75) alb*=uPB; else if(pt>.25) alb*=uPA;
  if(vMt.b>.2){ vec4 t=texture(uSide,vT); if(vMt.b>.8){ if(LN.z>.25) alb=mix(alb,t.rgb,t.a); } else alb=t.rgb; }
  vec3 em=vec3(0.); float retro=0.;
  if(sp==2.){ /* perforated autorack screen */
    vec2 g=fract(vL.xy*vec2(13.,15.)+vec2(floor(vL.y*15.)*.5,0.))-.5; float hole=smoothstep(.36,.27,length(g));
    float fw=clamp(dist*.013,0.,1.); hole=mix(hole,.24,fw); if(h21(gl_FragCoord.xy+fract(uTime*7.)*61.)<hole*.9) discard;
  }
  /* weathering, all in car-local metres so it sticks to the metal */
  if(uW.w>.5){
    vec3 q=vL+vec3(seed*17.3,seed*3.1,0.); vec2 uv=abs(LN.x)>.7?q.zy+9.:abs(LN.y)>.8?q.xz:q.xy;
    vec4 a=texture(uNoise,uv*.055), b=texture(uNoise,uv*.31+.37); float st=texture(uNoise,vec2(uv.x*.62,uv.y*.035+seed)).g;
    float fine=texture(uNoise,uv*1.7).g;
    float low=smoothstep(2.7,.75,vL.y);
    float grime=clamp(uW.y*(.20+.80*low+.42*smoothstep(.35,.9,a.r)*b.g*1.6+.75*smoothstep(.50,.85,st)),0.,.90);
    alb*=.86+.28*fine; alb=mix(alb,vec3(.062,.048,.036)*(.6+.8*b.g),grime*.82);
    float ru=smoothstep(.70-.25*uW.z,.86-.17*uW.z,a.g*.30+b.r*.44+st*.24+fine*.10)*step(.02,uW.z);
    alb=mix(alb,mix(vec3(.115,.040,.016),vec3(.050,.020,.012),fine),ru*.88);
    rough=clamp(rough+grime*.25+ru*.3-uWet*.10,.12,.95); metal*=1.-max(ru,grime);
    /* sheet metal is never flat */
    vec2 e=vec2(.02,0.); float h0=b.b; vec2 gr=vec2(texture(uNoise,(uv+e.xy)*.31+.37).b-h0,texture(uNoise,(uv+e.yx)*.31+.37).b-h0);
    vec3 tx=abs(LN.x)>.7?vec3(0.,0.,1.):vec3(1.,0.,0.); vec3 ty=abs(LN.y)>.8?vec3(0.,0.,1.):vec3(0.,1.,0.);
    N=normalize(N-(tx*gr.x+ty*gr.y)*.55);
  } else { float n=texture(uNoise,vP.xy*.7+vP.zz*.3).r; alb*=.72+.5*n; rough=clamp(rough-uWet*.12,.08,.95); }
  if(sp==1.){ retro=1.; float k=uW.w>.5?h21(vec2(floor(vL.x*1.35),seed*91.)):1.;
    if(uW.w>.5){ alb=uRetro*(.35+.5*k); if(k<.2) retro=.05; retro*=.35+.65*smoothstep(.75,.3,texture(uNoise,vL.xy*.6+seed).r);} rough=.35; }
  if(sp==3.) em=vC.rgb*uEm.x; else if(sp==4.) em=vC.rgb*uEm.y; else if(sp==5.) em=vC.rgb*uEm.z; else if(sp==6.) em=vC.rgb*uEm.w;
  if(sp>=4.&&sp<=5.){ vec2 c=fract(vT*9.)-.5; em*=(.70+.5*smoothstep(.5,.1,length(c)))*(.55+1.9*exp(-dot(vT-.5,vT-.5)*22.)); alb*=.12; }
  if(dot(N,V)<0.) N=-N;
  float ao=1.; if(uW.w>.5){ ao=mix(.18,1.,smoothstep(.2,1.35,vP.y)); if(abs(vP.z)<1.15&&vP.y<1.2) ao*=.45; }
  vec3 c=em*(uPass>.5?.6:1.); if(uPass>.5) c+=shadeLite(vP,N,alb,0.)+alb*sky(reflect(-V,N))*.25; else c+=shade(vP,N,V,alb,rough,metal,1.,ao,rnd,4);
  if(retro>0.&&uPass<.5){ vec3 L=normalize(uLP[11].xyz-vP); vec3 q=uLP[11].xyz-vP; c+=(uW.w>.5?uRetro*.8:alb*1.25)*uLC[11].rgb*retro*pow(max(dot(N,L),0.),.7)*20./(dot(q,q)+4.); }
  o0=vec4(c,1.); o1=vec4(min(dist,180.),uW.w,0.,1.);
}`

  /* depth-only / silhouette */
  const FS_FLAT =
    HEAD +
    `
in vec3 vL; in vec4 vMt; out vec4 o; uniform float uPerf;
void main(){ float sp=floor(vMt.a*16.+.5); if(sp==2.&&uPerf>1.5) discard; if(sp==2.&&uPerf>.5){ vec2 g=floor(vL.xy*13.); if(fract(sin(dot(g,vec2(12.98,78.2)))*43758.5)<.2) discard; } o=vec4(1.); }`

  /* ---------- ground */
  const VS_GROUND =
    HEAD +
    `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; uniform mat4 uVP; out vec3 vP,vN;
void main(){ vP=aP; vN=aN; gl_Position=uVP*vec4(aP,1.); }`
  const FS_GROUND =
    HEAD +
    LIGHT +
    `
in vec3 vP,vN; uniform sampler2D uRefl,uGravel,uRoad; uniform vec2 uRes; uniform float uSmear,uTravel;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
vec3 ring(vec2 p,float sc,float sd){ /* rain ripples */
  vec2 g=p*sc, c=floor(g), f=fract(g)-.5; float h=h21(c+sd), t=fract(uTime*(.9+.5*h)+h*7.); if(h21(c*1.7+floor(uTime*(.9+.5*h)+h*7.))>uRain) return vec3(0.);
  vec2 q=f-(vec2(h21(c+3.1+sd),h21(c+5.7+sd))-.5)*.5; float r=length(q), w=sin((r-t*.42)*70.)*exp(-pow((r-t*.42)*16.,2.))*(1.-t); return vec3(q/(r+1e-3)*w,abs(w)); }
void main(){
  vec3 P=vP; float dist=length(P-uCam); vec3 V=(uCam-P)/dist; float rnd=ign(gl_FragCoord.xy+fract(uTime*3.7)*37.);
  vec4 nA=texture(uNoise,P.xz*.043), nB=texture(uNoise,P.xz*.21+.31), nC=texture(uNoise,P.xz*1.3);
  float ax=abs(P.x), az=abs(P.z);
  float road=1.-smoothstep(-.05,.10,ax-3.75+(nB.r-.5)*.42+(nC.r-.5)*.16);
  float cross_=(1.-smoothstep(1.96,2.02,az))*(1.-smoothstep(4.62,4.70,ax));
  float ballast=(1.-smoothstep(3.0,4.1,az+(nB.g-.5)*1.5+(nC.g-.5)*.5));
  float shoulder=1.-smoothstep(4.7,6.7,ax+(nB.g-.5)*2.2+(nA.r-.5)*1.5);
  vec4 g1=texture(uGravel,P.xz*.62), g2=texture(uGravel,P.xz*1.55+.2), g3=texture(uGravel,P.xz*3.1);
  /* verge */
  vec3 alb=mix(vec3(.030,.026,.017),vec3(.040,.040,.020),nB.r)*(.55+.9*nC.r); float rough=.85, sk=.5, pud=0., metal=0., refl=0.;
  vec3 N=normalize(vN+vec3(nC.r-.5,0.,nC.g-.5)*.55); float ao=.8;
  /* gravel shoulder */
  { float m=clamp(shoulder*(.55+.8*g2.b),0.,1.)*smoothstep(.2,.5,shoulder+g2.b*.3); vec3 ga=vec3(.115,.100,.082)*(.45+.9*g2.a)*(.35+.9*g2.b);
    alb=mix(alb,ga,m); N=normalize(mix(N,normalize(vN+vec3(g2.x*2.-1.,0.,g2.y*2.-1.)*.8),m)); rough=mix(rough,.55,m); sk=mix(sk,.8,m); }
  { vec3 ba=mix(vec3(.105,.098,.092),vec3(.150,.128,.108),g1.a)*(.30+1.05*g1.b)*(.7+.6*nB.r);
    float ctr=exp(-pow(P.z/.55,2.)); ba=mix(ba,ba*vec3(.40,.34,.30),ctr*.7); ba=mix(ba,vec3(.10,.050,.028)*g1.b,.5*exp(-pow((az-.95)/.35,2.)));
    alb=mix(alb,ba,ballast); N=normalize(mix(N,normalize(vN+vec3(g1.x*2.-1.,0.,g1.y*2.-1.)*1.25),ballast)); rough=mix(rough,.46,ballast); sk=mix(sk,1.,ballast); }
  /* asphalt */
  vec4 rm=texture(uRoad,vec2((P.x+6.)/12.,(P.z+40.)/64.));
  if(road>.002){
    float path=exp(-pow((abs(ax-1.85)-.78)/.30,2.));
    float agg=mix(g3.b,g2.b,.45); vec3 as=vec3(.031,.031,.033)*(.35+1.25*agg)*(.62+.76*nB.g)*(.8+.45*nC.b); as=mix(as,as*.72,path*.6);
    as=mix(as,vec3(.009),rm.b*.85);
    float wear=smoothstep(.30,.62,nC.g*.45+nB.r*.35+g3.b*.38+.02-path*.13);
    as=mix(as,vec3(.36,.35,.32),rm.r*wear*.80); as=mix(as,vec3(.34,.21,.035),rm.g*wear*.80);
    vec3 An=normalize(vec3((g3.x*2.-1.)*.30+(g2.x*2.-1.)*.20+(nB.b-.5)*.08,1.,(g3.y*2.-1.)*.30+(g2.y*2.-1.)*.20+(nB.a-.5)*.08));
    float basin=texture(uNoise,P.xz*vec2(.115,.052)+.37).r+.10*path+.11*smoothstep(3.0,3.65,ax)-.05*exp(-ax*ax*2.);
    pud=smoothstep(.58-.12*uWet,.86-.13*uWet,basin+(nB.r-.5)*.17+(nC.r-.5)*.09-(g3.b-.5)*.07)*(1.-rm.b*.2);
    float ar=mix(.62,.40,uWet)-.05*path; vec3 pn=vec3(0.,1.,0.);
    alb=mix(alb,mix(as*mix(1.,.62,uWet),as*.45,pud),road); rough=mix(rough,mix(ar,.055,pud),road); N=normalize(mix(N,mix(An,pn,pud),road)); sk=mix(sk,1.-pud*.85,road); refl=road; ao=1.;
  }
  /* precast crossing panels, flangeways and the railheads set into them */
  if(cross_>.002){
    float seam=smoothstep(.035,.012,abs(fract((P.x+1.2)/2.4)-.5)*2.4)+smoothstep(.022,.008,abs(az-1.42)); float d=az-.753;
    vec3 cp=vec3(.092,.088,.080)*(.55+.8*nC.g)*(.7+.6*nB.r); cp=mix(cp,vec3(.02),clamp(seam,0.,1.)*.85);
    float aw=fwidth(P.z)*.75; float fl=smoothstep(.086+aw,.086-aw,abs(d+.02))*min(1.,.14/(aw+.07)); cp=mix(cp,vec3(.004),fl);
    float rl=smoothstep(.037+aw,.037-aw,abs(d))*min(1.,.05/(aw+.02)); float cr=mix(.52,.36,uWet);
    float cpd=smoothstep(.60,.72,nA.g*.5+nB.g*.5+.10*uWet)*(1.-fl);
    alb=mix(alb,cp,cross_); rough=mix(rough,mix(cr,.12,cpd),cross_); N=normalize(mix(N,vec3((nC.r-.5)*.05,1.,(nC.b-.5)*.05),cross_)); pud=mix(pud,cpd*.7,cross_);
    refl=mix(refl,1.-fl,cross_); sk=mix(sk,1.-fl*.9,cross_);
    if(rl>.0){ alb=mix(alb,vec3(.20,.185,.17),rl*cross_); metal=rl*cross_; rough=mix(rough,.34,rl*cross_); ao*=1.-.6*rl; sk=mix(sk,1.,rl*cross_);}
  }
  vec3 rp=vec3(0.); if(uRain>.02&&refl>.01&&dist<24.) rp=ring(P.xz,3.1,0.)+ring(P.xz+7.3,4.7,2.); if(refl>.01) N=normalize(N+vec3(rp.x,0.,rp.y)*(.03+.15*pud)*smoothstep(24.,6.,dist));
  /* darkness trapped under the train */
  float sl=textureLod(uSil,(vec2(P.x,1.6)-SIL.xy)/SIL.zw,4.).r; ao*=1.-.75*sl*smoothstep(2.6,1.2,az);
  vec3 c=shade(P,N,V,alb,rough,metal,sk,ao,rnd,4);
  /* planar reflection, smeared vertically by surface roughness */
  if(refl>.01){
    vec2 uv=gl_FragCoord.xy/uRes; float cosv=max(dot(vec3(0.,1.,0.),V),.02), F=.02+.98*pow(1.-cosv,5.);
    float sv=mix(.105,.004,pud), sh=mix(.012,.0012,pud)+uSmear*.5/dist; vec3 acc=vec3(0.); float w=0.;
    vec2 dn=N.xz*vec2(.055,.11)*mix(1.,.35,pud);
    for(int k=0;k<7;k++){ float f=(float(k)+rnd)/7.*2.-1.; vec2 o=vec2((fract(float(k)*.618+rnd*1.7)*2.-1.)*sh,f*abs(f)*sv);
      float ww=1.-.6*abs(f); vec3 s=textureLod(uRefl,uv+dn+o,mix(2.2,.0,pud)).rgb; acc+=min(s,vec3(mix(1.6,30.,pud)))*ww; w+=ww; }
    c+=acc/w*F*refl*mix(.42+.42*mix(g3.b,g2.b,.5),.95,pud);
  }
  c+=rp.z*refl*.0016*uRain*smoothstep(18.,6.,dist);
  o0=vec4(c,1.); o1=vec4(min(dist,180.),0.,0.,1.);
}`

  /* ---------- sky */
  const VS_FULL =
    HEAD +
    `out vec2 vUV; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUV=p; gl_Position=vec4(p*2.-1.,.99999,1.); }`
  const FS_SKY =
    HEAD +
    LIGHT +
    `
in vec2 vUV; uniform mat4 uIVP; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ vec4 a=uIVP*vec4(vUV*2.-1.,1.,1.); vec3 d=normalize(a.xyz/a.w-uCam); o0=vec4(sky(d),1.); o1=vec4(180.,0.,0.,1.); }`

  /* ---------- tree cards */
  const VS_CARD =
    HEAD +
    `
layout(location=0) in vec3 aP; layout(location=1) in vec2 aT; layout(location=2) in float aS; uniform mat4 uVP; uniform float uTime; out vec3 vP; out vec2 vT; out float vS;
void main(){ vec3 p=aP; float k=(1.-aT.y); p.x+=sin(uTime*.7+aS*40.)*.05*k*k; vP=p; vT=aT; vS=aS; gl_Position=uVP*vec4(p,1.); }`
  const FS_CARD =
    HEAD +
    LIGHT +
    `
in vec3 vP; in vec2 vT; in float vS; uniform sampler2D uTree; uniform float uPass; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ if(uPass>.5&&vP.y<0.) discard; vec4 t=texture(uTree,vT); if(t.a<(uPass>.5?.4:.06)) discard; float dist=length(vP-uCam);
  vec3 alb=t.rgb*t.rgb*mix(vec3(.5,.42,.3),vec3(.34,.40,.26),vS), c=alb*vec3(.004,.005,.007);
  for(int i=0;i<2;i++){ vec3 q=uLP[i].xyz-vP; float d2=dot(q,q); vec3 L=q/sqrt(d2); c+=alb*uLC[i].rgb*pattern(i,L)/(d2+2.)*(.32+.4*max(L.z,0.))*.32; }
  for(int i=2;i<8;i++){ vec3 q=uLP[i].xyz-vP; float d2=dot(q,q); vec3 L=q/sqrt(d2); float e=pattern(i,L)/(d2+2.); if(e>1e-4) c+=alb*uLC[i].rgb*e*.12*trainVis(vP,uLP[i].xyz,2.); }
  o0=vec4(c,smoothstep(.06,.75,t.a)); o1=vec4(min(dist,180.),0.,0.,1.); }`

  /* ---------- grass */
  const VS_GRASS =
    HEAD +
    `
layout(location=0) in vec4 aP; layout(location=1) in vec4 aI; layout(location=2) in vec4 aJ; uniform mat4 uVP; uniform float uTime,uGust; out vec3 vP; out vec3 vC; out vec3 vN;
void main(){ float c=cos(aJ.x),s=sin(aJ.x); vec3 p=aP.xyz*aI.w*vec3(1.,aJ.y,1.); p.xz=mat2(c,s,-s,c)*p.xz; float t=aP.w;
  float w=sin(uTime*1.7+aI.x*.6+aI.z*.4)*.5+sin(uTime*3.9+aI.x*2.1+aJ.x)*.25; p.x+=(w*.10+.05+uGust*.18)*t*t*aI.w*aJ.y; p.z+=w*.05*t*t*aI.w;
  vP=p+aI.xyz; vC=mix(vec3(.038,.045,.017),vec3(.120,.092,.045),aJ.z)*(.35+.75*t); vN=normalize(vec3(p.x*.7,1.,p.z*.7)); gl_Position=uVP*vec4(vP,1.); }`
  const FS_GRASS =
    HEAD +
    LIGHT +
    `
in vec3 vP,vC,vN; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ float dist=length(vP-uCam); vec3 V=(uCam-vP)/dist; vec3 c=shadeLite(vP,normalize(vN+V*.35),vC,.25); o0=vec4(c,1.); o1=vec4(dist,0.,0.,1.); }`

  /* ---------- rain */
  const VS_RAIN =
    HEAD +
    LIGHT +
    `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 aR; uniform mat4 uVP; uniform vec2 uRes; out float vA; out vec3 vCol; out vec2 vQ;
void main(){
  if(aR.w>uRain){ gl_Position=vec4(2.,2.,2.,1.); vA=0.; vCol=vec3(0.); vQ=aQ; return; }
  vec3 box=vec3(26.,9.,17.), org=vec3(-9.,0.,-5.); vec3 vel=vec3(-1.5-.8*sin(uTime*.23),-8.6-aR.w*1.6,.5);
  vec3 p=org+mod(aR.xyz*box+vel*uTime,box); vec3 q=p-vel*.021;
  vec4 a=uVP*vec4(p,1.), b=uVP*vec4(q,1.); vec2 d=normalize((b.xy/b.w-a.xy/a.w)*uRes+1e-4), n=vec2(-d.y,d.x);
  float px=.0022*uRes.y/(.72*a.w)*.5, w=max(px,.62); vec4 c=mix(a,b,aQ.y); c.xy+=n*aQ.x*w/uRes*2.*c.w; gl_Position=c; vQ=aQ;
  vec3 V=normalize(uCam-p), col=vec3(.0016);
  for(int i=0;i<8;i++){ vec3 L=uLP[i].xyz-p; float d2=dot(L,L); L/=sqrt(d2); float e=pattern(i,L)/(d2+.4); if(e<1e-4) continue; float ph=.16+1.6*pow(max(dot(-L,V),0.),7.); col+=uLC[i].rgb*e*ph*trainVis(p,uLP[i].xyz,1.5); }
  { vec3 L=uLP[11].xyz-p; col+=uLC[11].rgb*.8/(dot(L,L)+1.); }
  vCol=col*.42; vA=min(px/w,1.)*step(aR.w,uRain)*smoothstep(.9,2.4,a.w); if(vA<=0.) gl_Position=vec4(2.,2.,2.,1.);
}`
  const FS_RAIN =
    HEAD +
    `in float vA; in vec3 vCol; in vec2 vQ; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ o1=vec4(0.); o0=vec4(vCol*vA*(1.-abs(vQ.x))*smoothstep(0.,.2,vQ.y)*smoothstep(1.,.6,vQ.y),0.); }`

  /* ---------- volumetric fog (quarter res) */
  const FS_FOG =
    HEAD +
    LIGHT +
    `
in vec2 vUV; uniform sampler2D uAux; uniform mat4 uIVP; uniform float uFog,uSpray,uTravel,uFrame; out vec4 o;
float hg(float c,float g){ float g2=g*g; return (1.-g2)/(4.*PI*pow(1.+g2-2.*g*c,1.5)); }
void main(){
  float dist=texture(uAux,vUV).r; vec4 a=uIVP*vec4(vUV*2.-1.,1.,1.); vec3 rd=normalize(a.xyz/a.w-uCam);
  float mx=min(dist,72.), rnd=fract(ign(gl_FragCoord.xy)+uFrame*.61803); vec3 acc=vec3(0.); float T=1.; const int N=20; float t0=0.;
  for(int i=0;i<N;i++){
    float t1=mx*pow(float(i+1)/float(N),1.45), dt=t1-t0, t=t0+dt*rnd; t0=t1; vec3 P=uCam+rd*t; if(P.y<-.8) break;
    float n=texture(uNoise,P.xz*.021+vec2(uTime*.0035,0.)).r*texture(uNoise,vec2(P.x+P.z*.6,P.y*2.2)*.031+vec2(uTime*.006,.4)).r;
    float den=uFog*(.30+.70*exp(-max(P.y,0.)*.24))*(.35+2.3*n);
    float sp=uSpray*exp(-max(P.y,0.)*1.5)*exp(-P.z*P.z*.16)*(.3+1.5*texture(uNoise,vec2(P.x+uTravel*.55,P.y*1.4+P.z*.5)*.11).r); den+=sp;
    vec3 S=vec3(.0040,.0044,.0058)*1.15;
    { vec3 q=uLP[0].xyz-P; float d2=dot(q,q); vec3 L=q/sqrt(d2); S+=uLC[0].rgb*.62*pattern(0,L)/(d2+1.)*hg(dot(rd,L),.45)*shadow0(P,vec3(0.),rnd,2); }
    { vec3 q=uLP[1].xyz-P; float d2=dot(q,q); vec3 L=q/sqrt(d2); S+=uLC[1].rgb*pattern(1,L)/(d2+1.2)*hg(dot(rd,L),.62)*trainVis(P,uLP[1].xyz,1.); }
    for(int k=4;k<8;k++){ if(uLC[k].r<.001) continue; vec3 q=uLP[k].xyz-P; float d2=dot(q,q); vec3 L=q/sqrt(d2); S+=uLC[k].rgb*pattern(k,L)/(d2+.8)*hg(dot(rd,L),.6)*trainVis(P,uLP[k].xyz,1.); }
    for(int k=2;k<4;k++){ vec3 q=uLP[k].xyz-P; float d2=dot(q,q); vec3 L=q/sqrt(d2); S+=uLC[k].rgb*pattern(k,L)/(d2+1.6)*.085; }
    if(uLC[10].r>.001){ vec3 q=uLP[10].xyz-P; float d2=dot(q,q); S+=uLC[10].rgb/(d2+.5)*.08; }
    float e=exp(-den*dt); acc+=T*(1.-e)*S; T*=e; if(T<.02) break;
  }
  /* tight halos integrated analytically so they never sparkle */
  for(int k=2;k<4;k++){ vec3 q=uLP[k].xyz-uCam; float b=dot(q,rd), h=sqrt(max(dot(q,q)-b*b,.0009))+.03, m=(atan((mx-b)/h)+atan(b/h))/h; acc+=uLC[k].rgb*uFog*m*.016; }
  if(dist>72.){ float r=exp(-uFog*22.); acc+=T*(1.-r)*sky(normalize(vec3(rd.x,.03,rd.z)))*.9; T*=r; }
  o=vec4(acc,T);
}`

  /* ---------- fog upsample + composite */
  const FS_COMP =
    HEAD +
    `
in vec2 vUV; uniform sampler2D uCol,uAux,uFogT; out vec4 o;
void main(){ float d=texture(uAux,vUV).r; vec2 fs=vec2(textureSize(uFogT,0)), p=vUV*fs-.5, b=floor(p), f=p-b; vec4 s=vec4(0.); float w=0.;
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){ vec2 q=(b+vec2(i,j)+.5)/fs; float dq=texture(uAux,q).r; float ww=(i==0?1.-f.x:f.x)*(j==0?1.-f.y:f.y)+.001; ww/=.05+abs(dq-d)/(d*.08+.3); s+=texture(uFogT,q)*ww; w+=ww; }
  s/=w; o=vec4(texture(uCol,vUV).rgb*s.a+s.rgb,1.); }`

  /* ---------- motion blur: the train only ever moves along x, so the blur vector is exact */
  const FS_MOTION =
    HEAD +
    `
in vec2 vUV; uniform sampler2D uCol,uAux; uniform mat4 uIVP,uVP; uniform vec3 uCam; uniform float uShut,uFrame; out vec4 o;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
  vec4 a=uIVP*vec4(vUV*2.-1.,1.,1.); vec3 rd=normalize(a.xyz/a.w-uCam); vec4 c0=texture(uCol,vUV), x0=texture(uAux,vUV);
  if(rd.z>-.05){ o=c0; return; }
  float pl=(1.62-uCam.z)/rd.z, d=x0.g>.4?min(x0.r,pl+30.):pl; if(d>150.){ o=c0; return; }
  if(x0.g<.1&&x0.r<pl-.4){ o=c0; return; }
  vec3 P=uCam+rd*d; if(P.y<-1.5||P.y>8.5){ o=c0; return; }
  vec4 q=uVP*vec4(P-vec3(uShut,0.,0.),1.); vec2 v=(q.xy/q.w*.5+.5)-vUV; float L=length(v); v*=min(1.,.09/max(L,1e-5));
  const int N=14; float r=fract(ign(gl_FragCoord.xy)+uFrame*.61803); vec3 s=vec3(0.);
  for(int i=0;i<N;i++){ vec2 u=vUV+v*((float(i)+r)/float(N)-.5); vec4 cq=texture(uCol,u), xq=texture(uAux,u);
    float fg=step(xq.g,.3)*step(xq.r,pl-.4);
    vec3 A=mix(c0.rgb,cq.rgb,xq.g*(1.-fg)), B=mix(cq.rgb,c0.rgb,fg); s+=mix(A,B,x0.g); }
  o=vec4(s/float(N),1.);
}`

  const FS_DOWN =
    HEAD +
    `in vec2 vUV; uniform sampler2D uT; uniform float uFirst; out vec4 o;
void main(){ vec2 e=1./vec2(textureSize(uT,0)); vec3 c=vec3(0.); float w=0.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec3 s=texture(uT,vUV+vec2(i,j)*e*1.25).rgb; if(uFirst>.5) s=min(s,vec3(24.)); float k=(i==0?2.:1.)*(j==0?2.:1.); if(uFirst>.5) k/=1.+max(s.r,max(s.g,s.b))*.25; c+=s*k; w+=k; } o=vec4(c/w,1.); }`
  const FS_UP =
    HEAD +
    `in vec2 vUV; uniform sampler2D uT; uniform float uK; out vec4 o;
void main(){ vec2 e=1./vec2(textureSize(uT,0)); vec3 c=vec3(0.); for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++) c+=texture(uT,vUV+vec2(i,j)*e).rgb*(i==0?2.:1.)*(j==0?2.:1.); o=vec4(c/16.*uK,1.); }`

  /* ---------- lens + sensor + temporal noise reduction */
  const FS_DEV =
    HEAD +
    `
in vec2 vUV; uniform sampler2D uT,uBloom,uPrev; uniform vec2 uRes; uniform float uFrame,uExp,uFirst; out vec4 o;
vec3 h3(vec2 p,float s){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)+s*vec3(.0713,.0517,.0931)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
vec3 lens(vec2 u){ vec2 e=1./uRes; vec3 c=texture(uT,u).rgb*2.; float w=2.; for(int i=0;i<4;i++){ float a=float(i)*1.5708+.5; c+=min(texture(uT,u+vec2(cos(a),sin(a))*e*1.05).rgb,vec3(60.)); w+=1.; } return c/w; }
void main(){
  vec2 c=vUV-.5; float asp=uRes.x/uRes.y, r2=dot(c*vec2(asp,1.),c*vec2(asp,1.)); vec3 x=lens(vUV);
  x.r=mix(x.r,texture(uT,.5+c*(1.-.0016*r2*3.)).r,.5); x.b=mix(x.b,texture(uT,.5+c*(1.+.0016*r2*3.)).b,.5);
  x=x*.95+texture(uBloom,vUV).rgb*.075;
  x*=uExp*(1.-.52*smoothstep(.10,1.15,r2));
  /* sensor saturation bleeds between colour channels: red lamps clip toward hot orange-white */
  x=mat3(.985,.0055,.0030, .030,.945,.025, .010,.040,.95)*x; float hot=max(x.r-3.,0.); x+=vec3(0.,.020,.011)*hot;
  float sd=mod(uFrame,1024.); vec2 px=gl_FragCoord.xy; vec3 n1=h3(px,sd), n2=h3(floor(px*.5)+7.,sd+11.); float ln=(n1.x+n1.y+n1.z-1.5)*.75+(n2.x+n2.y+n2.z-1.5)*.45; vec3 cn=(n2-.5)*1.5;
  x+=(sqrt(max(x,0.))*.034+.0032)*(ln+cn*.34);
  x=max(x,0.); x=x*x/(x+.0125); x=x*(1.+x/9.)/(1.+x); x=pow(x,vec3(1./2.15)); x=x*.985+.012;
  x=mix(vec3(dot(x,vec3(.3,.59,.11))),x,.93);
  vec3 p=texture(uPrev,vUV).rgb; float df=max(abs(x.r-p.r),max(abs(x.g-p.g),abs(x.b-p.b))); float w=mix(.42,1.,smoothstep(.045,.16,df)); o=vec4(mix(p,x,max(w,uFirst)),1.);
}`

  /* ---------- a genuine 8x8 DCT round trip, so the compression artefacts are real ones */
  const FS_DCT =
    HEAD +
    `
in vec2 vUV; uniform sampler2D uT; uniform int uMode; uniform float uQ; uniform vec2 uRes; out vec4 o;
float ck(int k){ return k==0?.35355339:.5; } float bs(int n,int k){ return cos(float((2*n+1)*k)*PI/16.); }
vec3 toY(vec3 c){ return vec3(dot(c,vec3(.299,.587,.114)),dot(c,vec3(-.1687,-.3313,.5)),dot(c,vec3(.5,-.4187,-.0813))); }
vec3 toR(vec3 y){ return vec3(y.x+1.402*y.z,y.x-.34414*y.y-.71414*y.z,y.x+1.772*y.y); }
vec3 src(ivec2 p){ return toY(texelFetch(uT,min(p,ivec2(uRes)-1),0).rgb); }
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy); vec3 s=vec3(0.);
  if(uMode==0){ int u=p.x&7, x=p.x-u; for(int n=0;n<8;n++) s+=src(ivec2(x+n,p.y))*bs(n,u); s*=ck(u); }
  else if(uMode==1){ int v=p.y&7, y=p.y-v, u=p.x&7; for(int n=0;n<8;n++) s+=texelFetch(uT,ivec2(p.x,y+n),0).rgb*bs(n,v); s*=ck(v);
    float f=float(u+v); vec3 q=uQ*vec3(1.+f*.62,2.6+f*2.2,2.6+f*2.2); if(u+v==0) q=vec3(.018,.03,.03)*min(uQ*40.,1.); vec3 k=s/q; vec3 hard=sign(k)*floor(abs(k)+.42)*q, soft=sign(s)*max(abs(s)-q*.62,0.); s=mix(hard,soft,smoothstep(3.,6.,f)); }
  else if(uMode==2){ int n=p.y&7, y=p.y-n; for(int k=0;k<8;k++) s+=texelFetch(uT,ivec2(p.x,y+k),0).rgb*ck(k)*bs(n,k); }
  else { int n=p.x&7, x=p.x-n; for(int k=0;k<8;k++) s+=texelFetch(uT,ivec2(x+k,p.y),0).rgb*ck(k)*bs(n,k); s=toR(s); }
  o=vec4(s,1.);
}`
  const FS_OUT =
    HEAD +
    `
in vec2 vUV; uniform sampler2D uT; uniform vec2 uRes; out vec4 o;
vec3 cr(vec2 uv){ const float A=-.85; vec2 p=uv*uRes-.5, f=fract(p), b=floor(p)+.5; vec2 w0=A*f*(1.-f)*(1.-f), w1=1.-(A+3.)*f*f+(A+2.)*f*f*f, w3=A*f*f*(1.-f), w2=1.-w0-w1-w3, w12=w1+w2, o12=w2/w12;
  vec2 t0=(b-1.)/uRes, t3=(b+2.)/uRes, t12=(b+o12)/uRes; vec3 r=texture(uT,vec2(t12.x,t0.y)).rgb*w12.x*w0.y+texture(uT,vec2(t0.x,t12.y)).rgb*w0.x*w12.y+texture(uT,t12).rgb*w12.x*w12.y+texture(uT,vec2(t3.x,t12.y)).rgb*w3.x*w12.y+texture(uT,vec2(t12.x,t3.y)).rgb*w12.x*w3.y; return r/(w12.x*(w0.y+w12.y+w3.y)+w12.y*(w0.x+w3.x)); }
void main(){ o=vec4(clamp(cr(vUV),0.,1.),1.); }`
  /* ============================================================ MATHS + GL HELPERS */
  const { sin, cos, tan, PI, abs, min, max, floor, sqrt, pow, exp, hypot, atan2, sign, round } =
    Math
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
    lerp = (a, b, t) => a + (b - a) * t,
    smooth = (a, b, x) => {
      x = clamp((x - a) / (b - a), 0, 1)
      return x * x * (3 - 2 * x)
    }
  function RNG(seed) {
    let a = seed >>> 0
    const f = () => {
      a = (a + 0x6d2b79f5) | 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    f.r = (a, b) => a + (b - a) * f()
    f.i = (a, b) => floor(f.r(a, b + 1))
    f.pick = (a) => a[floor(f() * a.length)]
    f.chance = (p) => f() < p
    f.weighted = (o) => {
      let t = 0
      for (const k in o) t += o[k]
      let x = f() * t
      for (const k in o) {
        x -= o[k]
        if (x <= 0) return k
      }
      return Object.keys(o)[0]
    }
    return f
  }
  const M4 = {
    id: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
    mul(a, b) {
      const o = new Float32Array(16)
      for (let c = 0; c < 4; c++)
        for (let r = 0; r < 4; r++)
          o[c * 4 + r] =
            a[r] * b[c * 4] +
            a[4 + r] * b[c * 4 + 1] +
            a[8 + r] * b[c * 4 + 2] +
            a[12 + r] * b[c * 4 + 3]
      return o
    },
    persp(f, as, n, fa) {
      const t = 1 / tan(f / 2),
        o = new Float32Array(16)
      o[0] = t / as
      o[5] = t
      o[10] = (fa + n) / (n - fa)
      o[11] = -1
      o[14] = (2 * fa * n) / (n - fa)
      return o
    },
    ortho(l, r, b, t, n, f) {
      const o = new Float32Array(16)
      o[0] = 2 / (r - l)
      o[5] = 2 / (t - b)
      o[10] = -2 / (f - n)
      o[12] = -(r + l) / (r - l)
      o[13] = -(t + b) / (t - b)
      o[14] = -(f + n) / (f - n)
      o[15] = 1
      return o
    },
    look(e, c, u) {
      let z = norm(sub(e, c)),
        x = norm(cross(u, z)),
        y = cross(z, x)
      return new Float32Array([
        x[0],
        y[0],
        z[0],
        0,
        x[1],
        y[1],
        z[1],
        0,
        x[2],
        y[2],
        z[2],
        0,
        -dot(x, e),
        -dot(y, e),
        -dot(z, e),
        1,
      ])
    },
    inv(m) {
      const a = Array.from(m),
        o = new Float32Array(16),
        b = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
      for (let i = 0; i < 4; i++) {
        let p = i
        for (let r = i + 1; r < 4; r++) if (abs(a[r * 4 + i]) > abs(a[p * 4 + i])) p = r
        if (p !== i)
          for (let c = 0; c < 4; c++) {
            ;[a[i * 4 + c], a[p * 4 + c]] = [a[p * 4 + c], a[i * 4 + c]]
            ;[b[i * 4 + c], b[p * 4 + c]] = [b[p * 4 + c], b[i * 4 + c]]
          }
        const d = a[i * 4 + i]
        for (let c = 0; c < 4; c++) {
          a[i * 4 + c] /= d
          b[i * 4 + c] /= d
        }
        for (let r = 0; r < 4; r++)
          if (r !== i) {
            const f = a[r * 4 + i]
            for (let c = 0; c < 4; c++) {
              a[r * 4 + c] -= f * a[i * 4 + c]
              b[r * 4 + c] -= f * b[i * 4 + c]
            }
          }
      }
      o.set(b)
      return o
    },
    /* translate · yaw · pitch(z) · roll(x) · uniform scale */
    trs(x, y, z, yaw, pit, rol, s = 1) {
      const cy = cos(yaw),
        sy = sin(yaw),
        cp = cos(pit),
        sp = sin(pit),
        cr = cos(rol),
        sr = sin(rol)
      const X = [cy * cp, sp, -sy * cp],
        Y = [-cy * sp * cr + sy * sr, cp * cr, sy * sp * cr + cy * sr],
        Z = [cy * sp * sr + sy * cr, -cp * sr, -sy * sp * sr + cy * cr]
      return new Float32Array([
        X[0] * s,
        X[1] * s,
        X[2] * s,
        0,
        Y[0] * s,
        Y[1] * s,
        Y[2] * s,
        0,
        Z[0] * s,
        Z[1] * s,
        Z[2] * s,
        0,
        x,
        y,
        z,
        1,
      ])
    },
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ],
    norm = (a) => {
      const l = hypot(a[0], a[1], a[2]) || 1
      return [a[0] / l, a[1] / l, a[2] / l]
    }

  let gl
  function program(vs, fs, name) {
    const mk = (t, s) => {
      const o = gl.createShader(t)
      gl.shaderSource(o, s)
      gl.compileShader(o)
      return o
    }
    const p = gl.createProgram(),
      v = mk(gl.VERTEX_SHADER, vs),
      f = mk(gl.FRAGMENT_SHADER, fs)
    gl.attachShader(p, v)
    gl.attachShader(p, f)
    gl.linkProgram(p)
    return { p, v, f, name, u: null }
  }
  function finish(P) {
    if (!gl.getProgramParameter(P.p, gl.LINK_STATUS))
      throw new Error(
        P.name +
          ': ' +
          (gl.getShaderInfoLog(P.v) || '') +
          (gl.getShaderInfoLog(P.f) || '') +
          (gl.getProgramInfoLog(P.p) || ''),
      )
    P.u = {}
    let unit = 0
    const n = gl.getProgramParameter(P.p, gl.ACTIVE_UNIFORMS)
    gl.useProgram(P.p)
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(P.p, i),
        k = a.name.replace('[0]', ''),
        l = gl.getUniformLocation(P.p, a.name)
      const e = { l, t: a.type, unit: -1 }
      if (a.type === gl.SAMPLER_2D || a.type === gl.SAMPLER_2D_SHADOW) {
        e.unit = unit++
        gl.uniform1i(l, e.unit)
      }
      P.u[k] = e
    }
    return P
  }
  function setU(P, o) {
    for (const k in o) {
      const e = P.u[k]
      if (!e) continue
      const v = o[k]
      switch (e.t) {
        case gl.FLOAT:
          gl.uniform1f(e.l, v)
          break
        case gl.INT:
          gl.uniform1i(e.l, v)
          break
        case gl.FLOAT_VEC2:
          gl.uniform2fv(e.l, v)
          break
        case gl.FLOAT_VEC3:
          gl.uniform3fv(e.l, v)
          break
        case gl.FLOAT_VEC4:
          gl.uniform4fv(e.l, v)
          break
        case gl.FLOAT_MAT4:
          gl.uniformMatrix4fv(e.l, false, v)
          break
        default:
          gl.activeTexture(gl.TEXTURE0 + e.unit)
          gl.bindTexture(gl.TEXTURE_2D, v)
      }
    }
  }
  function tex(w, h, ifmt, fmt, type, o = {}) {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    if (o.src) gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, fmt, type, o.src)
    else gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, o.data || null)
    const wr = o.wrap || gl.CLAMP_TO_EDGE,
      mg = o.near ? gl.NEAREST : gl.LINEAR
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mg)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mip ? gl.LINEAR_MIPMAP_LINEAR : mg)
    if (o.mip && (o.src || o.data)) gl.generateMipmap(gl.TEXTURE_2D)
    if (o.aniso && GLX.an)
      gl.texParameterf(gl.TEXTURE_2D, GLX.an.TEXTURE_MAX_ANISOTROPY_EXT, min(o.aniso, GLX.anMax))
    if (o.cmp) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL)
    }
    t.w = w
    t.h = h
    return t
  }
  function fbo(att, depth) {
    const f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    att.forEach((t, i) =>
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0),
    )
    if (depth && depth.rb)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth.rb)
    else if (depth)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0)
    if (att.length > 1) gl.drawBuffers(att.map((_, i) => gl.COLOR_ATTACHMENT0 + i))
    if (!att.length) {
      gl.drawBuffers([gl.NONE])
      gl.readBuffer(gl.NONE)
    }
    f.tex = att[0]
    return f
  }
  const GLX = {}

  /* ============================================================ MESH BUILDER
   vertex: pos f32x3 · normal i8x4 · colour u8x4 (sqrt-encoded, a = paint slot) · material u8x4 (rough, metal, decal, special) · uv f32x2 */
  class MB {
    constructor() {
      this.P = []
      this.N = []
      this.C = []
      this.M = []
      this.T = []
      this.I = []
      this.k = 0
      this.x = null
      this.set({})
    }
    set(o) {
      this.m = {
        c: o.c || [0.5, 0.5, 0.5],
        pt: o.pt || 0,
        r: o.r ?? 0.7,
        mt: o.mt || 0,
        d: o.d || 0,
        s: o.s || 0,
      }
      return this
    }
    v(p, n, uv) {
      let [x, y, z] = p,
        [a, b, c] = n
      if (this.x) {
        const t = this.x,
          cs = cos(t.yaw || 0),
          sn = sin(t.yaw || 0)
        ;[x, z] = [x * cs + z * sn, -x * sn + z * cs]
        ;[a, c] = [a * cs + c * sn, -a * sn + c * cs]
        x += t.x || 0
        y += t.y || 0
        z += t.z || 0
      }
      const m = this.m
      this.P.push(x, y, z)
      this.N.push(a, b, c)
      this.C.push(m.c[0], m.c[1], m.c[2], m.pt)
      this.M.push(m.r, m.mt, m.d, m.s / 16)
      this.T.push(uv ? uv[0] : NaN, uv ? uv[1] : NaN)
      return this.k++
    }
    quad(a, b, c, d, uv) {
      const n = norm(cross(sub(b, a), sub(d, a)))
      const i = this.v(a, n, uv && uv[0])
      this.v(b, n, uv && uv[1])
      this.v(c, n, uv && uv[2])
      this.v(d, n, uv && uv[3])
      this.I.push(i, i + 1, i + 2, i, i + 2, i + 3)
      return this
    }
    box(x0, x1, y0, y1, z0, z1) {
      if (x0 > x1) [x0, x1] = [x1, x0]
      if (y0 > y1) [y0, y1] = [y1, y0]
      if (z0 > z1) [z0, z1] = [z1, z0]
      this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1])
      this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0])
      this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1])
      this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0])
      this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0])
      this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1])
      return this
    }
    cyl(a, b, r0, r1 = r0, seg = 10, cap = true) {
      const d = norm(sub(b, a)),
        u = norm(cross(abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d)),
        w = cross(d, u)
      const s = this.k
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * 2 * PI,
          n = add([u[0] * cos(t), u[1] * cos(t), u[2] * cos(t)], w, sin(t))
        this.v(add(a, n, r0), n)
        this.v(add(b, n, r1), n)
      }
      for (let i = 0; i < seg; i++) {
        const q = s + i * 2
        this.I.push(q, q + 1, q + 3, q, q + 3, q + 2)
      }
      if (cap)
        for (const [c, r, g] of [
          [a, r0, -1],
          [b, r1, 1],
        ]) {
          if (r < 0.001) continue
          const n = [d[0] * g, d[1] * g, d[2] * g],
            o = this.v(c, n, [0.5, 0.5])
          for (let i = 0; i <= seg; i++) {
            const t = (i / seg) * 2 * PI
            this.v(add(add(c, u, cos(t) * r), w, sin(t) * r), n, [
              0.5 + 0.5 * cos(t),
              0.5 + 0.5 * sin(t),
            ])
          }
          for (let i = 0; i < seg; i++) this.I.push(o, o + 1 + i, o + 2 + i)
        }
      return this
    }
    tube(pts, r, seg = 6) {
      for (let i = 1; i < pts.length; i++) this.cyl(pts[i - 1], pts[i], r, r, seg, false)
      return this
    }
    /* polygon in (x,y) pulled along z, or (z,y) pulled along x */
    prism(poly, z0, z1, ax = 'z') {
      const f = ax === 'z' ? (p, q) => [p[0], p[1], q] : (p, q) => [q, p[1], p[0]]
      const n = poly.length
      let cx = 0,
        cy = 0
      for (const p of poly) {
        cx += p[0] / n
        cy += p[1] / n
      }
      for (let i = 0; i < n; i++) {
        const a = poly[i],
          b = poly[(i + 1) % n]
        this.quad(f(a, z0), f(b, z0), f(b, z1), f(a, z1))
      }
      for (const [z, g] of [
        [z0, -1],
        [z1, 1],
      ]) {
        const nn = ax === 'z' ? [0, 0, g] : [g, 0, 0],
          o = this.v(f([cx, cy], z), nn)
        for (const p of poly) this.v(f(p, z), nn)
        for (let i = 0; i < n; i++) this.I.push(o, o + 1 + i, o + 1 + ((i + 1) % n))
      }
      return this
    }
    beam(p, q, w, z0, z1) {
      const d = norm([q[0] - p[0], q[1] - p[1], 0]),
        n = [(-d[1] * w) / 2, (d[0] * w) / 2]
      return this.prism(
        [
          [p[0] - n[0], p[1] - n[1]],
          [q[0] - n[0], q[1] - n[1]],
          [q[0] + n[0], q[1] + n[1]],
          [p[0] + n[0], p[1] + n[1]],
        ],
        z0,
        z1,
      )
    }
    /* skin a list of cross-sections with smooth normals: secs=[{x,p:[[z,y]..]}] */
    loft(secs, cap = true) {
      const n = secs[0].p.length,
        s = this.k,
        at = (i, j) => [secs[i].x, secs[i].p[j][1], secs[i].p[j][0]]
      for (let i = 0; i < secs.length; i++)
        for (let j = 0; j < n; j++) {
          const a = at(max(i - 1, 0), j),
            b = at(min(i + 1, secs.length - 1), j),
            c = at(i, max(j - 1, 0)),
            d = at(i, min(j + 1, n - 1))
          this.v(at(i, j), norm(cross(sub(d, c), sub(b, a))))
        }
      for (let i = 0; i < secs.length - 1; i++)
        for (let j = 0; j < n - 1; j++) {
          const q = s + i * n + j
          this.I.push(q, q + n, q + n + 1, q, q + n + 1, q + 1)
        }
      if (cap)
        for (const [i, g] of [
          [0, -1],
          [secs.length - 1, 1],
        ]) {
          let cy = 0
          for (const p of secs[i].p) cy += p[1] / n
          const o = this.v([secs[i].x, cy, 0], [g, 0, 0])
          for (let j = 0; j < n; j++) this.v(at(i, j), [g, 0, 0])
          for (let j = 0; j < n; j++) this.I.push(o, o + 1 + j, o + 1 + ((j + 1) % n))
        }
      return this
    }
    /* revolve [axial,radius] about an axis through (cx,cy) */
    lathe(prof, cx, cy, cz, ax, seg = 24) {
      const s = this.k,
        n = prof.length
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * 2 * PI,
          c = cos(t),
          q = sin(t)
        for (let j = 0; j < n; j++) {
          const a = prof[max(j - 1, 0)],
            b = prof[min(j + 1, n - 1)]
          let da = b[0] - a[0],
            dr = b[1] - a[1]
          const l = hypot(da, dr) || 1
          const na = -dr / l,
            nr = da / l,
            [h, r] = prof[j]
          if (ax === 'z') this.v([cx + c * r, cy + q * r, cz + h], [c * nr, q * nr, na])
          else this.v([cx + h, cy + q * r, cz + c * r], [na, q * nr, c * nr])
        }
      }
      for (let i = 0; i < seg; i++)
        for (let j = 0; j < n - 1; j++) {
          const q = s + i * n + j
          this.I.push(q, q + 1, q + n + 1, q, q + n + 1, q + n)
        }
      return this
    }
    build(side) {
      const n = this.k,
        B = new ArrayBuffer(n * 32),
        F = new Float32Array(B),
        I8 = new Int8Array(B),
        U8 = new Uint8Array(B)
      for (let i = 0; i < n; i++) {
        const o = i * 32
        F[i * 8] = this.P[i * 3]
        F[i * 8 + 1] = this.P[i * 3 + 1]
        F[i * 8 + 2] = this.P[i * 3 + 2]
        for (let k = 0; k < 3; k++) I8[o + 12 + k] = clamp(this.N[i * 3 + k], -1, 1) * 127
        for (let k = 0; k < 3; k++) U8[o + 16 + k] = sqrt(clamp(this.C[i * 4 + k], 0, 1)) * 255
        U8[o + 19] = this.C[i * 4 + 3] * 255
        for (let k = 0; k < 4; k++) U8[o + 20 + k] = round(clamp(this.M[i * 4 + k], 0, 1) * 255)
        let u = this.T[i * 2],
          v = this.T[i * 2 + 1]
        if (u !== u) {
          u = side ? (this.P[i * 3] + side.h) / (2 * side.h) : 0
          v = side ? 1 - (this.P[i * 3 + 1] - side.y0) / (side.y1 - side.y0) : 0
        }
        F[i * 8 + 6] = u
        F[i * 8 + 7] = v
      }
      const va = gl.createVertexArray()
      gl.bindVertexArray(va)
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER, B, gl.STATIC_DRAW)
      const A = (l, s, t, nz, o) => {
        gl.enableVertexAttribArray(l)
        gl.vertexAttribPointer(l, s, t, nz, 32, o)
      }
      A(0, 3, gl.FLOAT, false, 0)
      A(1, 3, gl.BYTE, true, 12)
      A(2, 4, gl.UNSIGNED_BYTE, true, 16)
      A(3, 4, gl.UNSIGNED_BYTE, true, 20)
      A(4, 2, gl.FLOAT, false, 24)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(this.I), gl.STATIC_DRAW)
      gl.bindVertexArray(null)
      const r = { va, n: this.I.length, tris: this.I.length / 3 }
      this.P = this.N = this.C = this.M = this.T = this.I = null
      return r
    }
  }
  /* ============================================================ ROLLING STOCK (metres, y=0 at railhead, z+ faces the camera) */
  const lin = (h) => {
    const n = parseInt(h.slice(1), 16)
    return [n >> 16, (n >> 8) & 255, n & 255].map((v) => pow(v / 255, 2.2))
  }
  const S = {
    under: { c: [0.04, 0.036, 0.033], r: 0.82 },
    cast: { c: [0.06, 0.044, 0.034], r: 0.78, mt: 0.15 },
    rust: { c: [0.085, 0.04, 0.02], r: 0.85 },
    black: { c: [0.012, 0.012, 0.012], r: 0.6 },
    steel: { c: [0.3, 0.29, 0.28], r: 0.34, mt: 0.9 },
    tread: { c: [0.36, 0.34, 0.33], r: 0.24, mt: 1 },
    wheel: { c: [0.055, 0.04, 0.031], r: 0.72, mt: 0.2 },
    galv: { c: [0.24, 0.25, 0.26], r: 0.45, mt: 0.55 },
    body: { pt: 0.5, c: [1, 1, 1], r: 0.5, d: 1 },
    bodyG: { pt: 0.5, c: [1, 1, 1], r: 0.34, d: 1 },
    trim: { pt: 0.5, c: [0.92, 0.92, 0.92], r: 0.52 },
    bodyB: { pt: 1, c: [1, 1, 1], r: 0.5, d: 1 },
    trimB: { pt: 1, c: [0.92, 0.92, 0.92], r: 0.52 },
    retro: { c: [0.9, 0.8, 0.5], r: 0.3, s: 1 },
    white: { c: [0.55, 0.55, 0.53], r: 0.5 },
    rubber: { c: [0.01, 0.01, 0.01], r: 0.7 },
    yellow: { c: [0.5, 0.3, 0.03], r: 0.5 },
  }

  function couplers(m, Lc, end, y = 0.86) {
    for (const s of [-1, 1]) {
      const xe = (s * Lc) / 2
      m.set(S.cast).box(s * (end - 0.45), xe - s * 0.2, y - 0.09, y + 0.09, -0.075, 0.075)
      m.set(S.under).box(s * (end - 0.02), s * (end + 0.06), y - 0.16, y + 0.17, -0.24, 0.24)
      m.set(S.rust)
        .box(xe - s * 0.24, xe + s * 0.02, y - 0.14, y + 0.15, -0.17, 0.02)
        .box(xe - s * 0.24, xe - s * 0.05, y - 0.12, y + 0.13, -0.01, 0.13)
        .cyl([xe - s * 0.01, y - 0.17, 0.07], [xe - s * 0.01, y + 0.18, 0.07], 0.075, 0.075, 8)
      m.set(S.rubber).tube(
        [
          [s * (end - 0.05), y - 0.1, 0.36],
          [s * (end + 0.18), y - 0.22, 0.37],
          [lerp(s * end, xe, 0.55), y - 0.5, 0.3],
          [xe - s * 0.12, y - 0.6, 0.22],
          [xe, y - 0.61, 0.17],
        ],
        0.026,
        6,
      )
      m.set(S.steel).cyl(
        [xe - s * 0.06, y - 0.62, 0.17],
        [xe + s * 0.05, y - 0.6, 0.17],
        0.04,
        0.04,
        6,
      )
      m.set(S.cast).tube(
        [
          [xe - s * 0.35, y + 0.1, 0],
          [s * (end + 0.12), y + 0.13, 0.35],
          [s * (end + 0.12), y + 0.1, 1.18],
          [s * (end + 0.1), y - 0.14, 1.28],
        ],
        0.014,
        4,
      )
    }
  }
  function rungs(m, x, z, y0, y1, w, ax, step = 0.4) {
    for (let y = y0; y <= y1 + 0.01; y += step) {
      if (ax === 'x')
        m.tube(
          [
            [x - w / 2, y, z - 0.07],
            [x - w / 2, y, z],
            [x + w / 2, y, z],
            [x + w / 2, y, z - 0.07],
          ],
          0.013,
          4,
        )
      else
        m.tube(
          [
            [x - 0.07 * z, y, ax.z - w / 2],
            [x, y, ax.z - w / 2],
            [x, y, ax.z + w / 2],
            [x - 0.07 * z, y, ax.z + w / 2],
          ],
          0.013,
          4,
        )
    }
  }
  function stirrups(m, h, hw, y) {
    for (const s of [-1, 1])
      m.tube(
        [
          [s * (h - 0.1), y, hw],
          [s * (h - 0.1), y - 0.42, hw],
          [s * (h - 0.52), y - 0.42, hw],
          [s * (h - 0.52), y, hw],
        ],
        0.018,
        4,
      )
  }
  function brakeWheel(m, x, s, y, z) {
    m.set(S.cast)
    let p = []
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * 2 * PI
      p.push([x, y + cos(a) * 0.27, z + sin(a) * 0.27])
    }
    m.tube(p, 0.018, 4)
    m.tube(
      [
        [x, y - 0.27, z],
        [x, y + 0.27, z],
      ],
      0.012,
      4,
    )
      .tube(
        [
          [x, y, z - 0.27],
          [x, y, z + 0.27],
        ],
        0.012,
        4,
      )
      .cyl([x - s * 0.18, y, z], [x + s * 0.03, y, z], 0.05, 0.05, 8)
      .box(x - s * 0.22, x - s * 0.06, y - 0.16, y + 0.16, z - 0.11, z + 0.11)
  }
  function gear(m, L) {
    m.set(S.under)
      .box(-L / 2 + 0.3, L / 2 - 0.3, 0.7, 1.02, -0.22, 0.22)
      .cyl([-1.6, 0.72, 0.62], [-0.35, 0.72, 0.62], 0.17, 0.17, 10)
      .cyl([0.5, 0.76, 0.55], [1.15, 0.76, 0.55], 0.13, 0.13, 10)
      .tube(
        [
          [-L * 0.32, 0.66, 0.42],
          [-1.7, 0.7, 0.45],
          [1.8, 0.68, 0.45],
          [L * 0.32, 0.66, 0.42],
        ],
        0.022,
        4,
      )
    for (const x of [-0.27, -0.12, 0.05, 0.21])
      m.box(L * x - 0.05, L * x + 0.05, 0.78, 1.02, -1.25, 1.25)
  }
  function strips(m, h, y, z, pitch = 2.15, len = 0.46) {
    m.set(S.retro)
    for (let x = -h + 0.5; x < h - 0.4; x += pitch) m.box(x, x + len, y, y + 0.1, z, z + 0.008)
  }

  /* ---- wheelset: treads, flanges, dished plates, roller-bearing caps whose bolts betray the rotation */
  function mkWheelset(R = 0.457) {
    const m = new MB()
    for (const s of [-1, 1]) {
      m.set(S.wheel).lathe(
        [
          [s * 0.68, 0.001],
          [s * 0.67, R * 0.3],
          [s * 0.735, R * 0.42],
          [s * 0.755, R * 0.74],
          [s * 0.79, R * 0.8],
          [s * 0.79, R * 0.965],
        ],
        0,
        0,
        0,
        'z',
        28,
      )
      m.set(S.tread).lathe(
        [
          [s * 0.79, R * 0.955],
          [s * 0.79, R * 0.99],
          [s * 0.7, R],
          [s * 0.688, R * 1.055],
          [s * 0.665, R * 1.055],
          [s * 0.655, R * 0.93],
        ],
        0,
        0,
        0,
        'z',
        28,
      )
      m.set(S.cast).cyl([0, 0, s * 0.78], [0, 0, s * 1.13], 0.105, 0.105, 14)
      m.set({ c: [0.13, 0.12, 0.1], r: 0.5, mt: 0.5 }).cyl(
        [0, 0, s * 1.13],
        [0, 0, s * 1.17],
        0.088,
        0.08,
        14,
      )
      m.set({ c: [0.34, 0.32, 0.28], r: 0.35, mt: 0.8 })
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094
        m.cyl(
          [cos(a) * 0.05, sin(a) * 0.05, s * 1.165],
          [cos(a) * 0.05, sin(a) * 0.05, s * 1.195],
          0.017,
          0.017,
          6,
        )
      }
    }
    m.set(S.wheel).cyl([0, 0, -0.7], [0, 0, 0.7], 0.085, 0.085, 10)
    return m.build()
  }
  /* ---- three-piece freight truck */
  function mkTruck(wb = 1.78, R = 0.457) {
    const m = new MB(),
      a = wb / 2
    for (const s of [-1, 1]) {
      const z0 = s * 0.94,
        z1 = s * 1.1
      m.set(S.cast)
      m.beam([-a - 0.17, R + 0.17], [-0.52, 0.76], 0.13, z0, z1)
        .beam([-0.54, 0.76], [0.54, 0.76], 0.13, z0, z1)
        .beam([0.52, 0.76], [a + 0.17, R + 0.17], 0.13, z0, z1)
        .beam([-a + 0.13, R - 0.02], [-0.4, 0.21], 0.12, z0, z1)
        .beam([-0.42, 0.21], [0.42, 0.21], 0.13, z0, z1)
        .beam([0.4, 0.21], [a - 0.13, R - 0.02], 0.12, z0, z1)
      for (const q of [-1, 1]) {
        m.box(q * 0.3 - 0.05, q * 0.3 + 0.05, 0.21, 0.76, z0, z1)
          .box(q * a - 0.16, q * a + 0.16, R + 0.05, R + 0.2, z0 - 0.0, s * 1.13)
          .box(q * (a + 0.13), q * (a + 0.18), R - 0.1, R + 0.12, z0, z1)
          .box(q * (a - 0.13), q * (a - 0.18), R - 0.1, R + 0.12, z0, z1)
      }
      m.set({ c: [0.085, 0.055, 0.036], r: 0.7, mt: 0.2 })
      for (const x of [-0.17, 0, 0.17])
        for (let y = 0.29; y < 0.55; y += 0.052)
          m.cyl([x, y, s * 1.02], [x, y + 0.03, s * 1.02], 0.072, 0.072, 9, true)
      m.set(S.cast).box(-0.22, 0.22, 0.55, 0.7, s * 0.4, s * 1.15)
    }
    m.box(-0.2, 0.2, 0.5, 0.8, -0.95, 0.95)
    for (const q of [-1, 1]) m.box(q * 0.4 - 0.05, q * 0.4 + 0.05, 0.33, 0.45, -0.8, 0.8)
    return m.build()
  }
  /* ---- three-axle locomotive truck */
  function mkTruckLoco() {
    const m = new MB(),
      R = 0.53
    for (const s of [-1, 1]) {
      const z0 = s * 0.98,
        z1 = s * 1.16
      m.set(S.under)
        .beam([-2.65, 0.86], [2.65, 0.86], 0.26, z0, z1)
        .beam([-2.3, 0.6], [-1.75, 0.45], 0.1, z0, z1)
        .beam([-1.75, 0.45], [-0.45, 0.45], 0.12, z0, z1)
        .beam([0.45, 0.45], [1.75, 0.45], 0.12, z0, z1)
        .beam([1.75, 0.45], [2.3, 0.6], 0.1, z0, z1)
      for (const x of [-2.1, 0, 2.1]) {
        m.set(S.cast).box(x - 0.24, x + 0.24, R - 0.2, R + 0.24, z0, s * 1.2)
        m.set(S.black).cyl([x, R, s * 1.18], [x, R, s * 1.27], 0.15, 0.13, 12)
      }
      for (const x of [-1.05, 1.05]) {
        m.set(S.rust)
        for (let y = 0.5; y < 0.82; y += 0.07)
          m.cyl([x - 0.18, y, s * 1.08], [x - 0.18, y + 0.04, s * 1.08], 0.11, 0.11, 9).cyl(
            [x + 0.18, y, s * 1.08],
            [x + 0.18, y + 0.04, s * 1.08],
            0.11,
            0.11,
            9,
          )
        m.set(S.under).cyl(
          [x * 1.42, 0.78, s * 1.24],
          [x * 1.42 + 0.42, 0.78, s * 1.24],
          0.12,
          0.12,
          9,
        )
      }
    }
    m.box(-0.5, 0.5, 0.6, 1.05, -0.9, 0.9)
    return m.build()
  }

  /* ---- boxcars */
  function mkBox(o) {
    const m = new MB(),
      h = o.L / 2,
      y0 = 1.04,
      y1 = o.H - 0.3,
      w = 1.43,
      dw = o.door,
      dx = o.dx || 0
    m.set(S.body).box(-h, h, y0, y1, -w, w)
    if (o.post)
      for (let x = -h + 0.42; x < h - 0.3; x += o.post)
        if (abs(x - dx) > dw / 2 + 0.12)
          m.box(x - 0.052, x + 0.052, y0 + 0.02, y1 - 0.03, w - 0.02, w + 0.085)
    if (!o.post) for (const y of [y0 + 0.02, y1 - 0.1]) m.box(-h, h, y, y + 0.09, w, w + 0.03)
    m.set(S.galv).prism(
      [
        [-w - 0.09, y1 - 0.02],
        [-w - 0.05, y1 + 0.07],
        [-0.75, o.H - 0.03],
        [0, o.H],
        [0.75, o.H - 0.03],
        [w + 0.05, y1 + 0.07],
        [w + 0.09, y1 - 0.02],
      ],
      -h - 0.04,
      h + 0.04,
      'x',
    )
    m.set(S.trim)
      .box(-h, h, y0 - 0.17, y0 + 0.02, w - 0.1, w + 0.045)
      .prism(
        [
          [-5.4, y0 - 0.16],
          [5.4, y0 - 0.16],
          [4.4, y0 - 0.36],
          [-4.4, y0 - 0.36],
        ],
        w - 0.14,
        w - 0.04,
      )
    /* doors */
    const leaves = dw > 3.4 ? 2 : 1,
      lw = dw / leaves
    for (let k = 0; k < leaves; k++) {
      const a = dx - dw / 2 + k * lw + 0.02,
        b = a + lw - 0.04
      m.set(S.body).box(a, b, y0 + 0.08, y1 - 0.12, w, w + 0.065)
      for (let y = y0 + 0.42; y < y1 - 0.3; y += o.rib || 0.44)
        m.box(a + 0.1, b - 0.1, y, y + 0.055, w + 0.06, w + 0.095)
      m.set(S.galv)
      for (const f of leaves > 1 ? [0.18, 0.42, 0.58, 0.82] : [0.24, 0.76])
        m.cyl(
          [lerp(a, b, f), y0 + 0.02, w + 0.125],
          [lerp(a, b, f), y1 - 0.06, w + 0.125],
          0.019,
          0.019,
          6,
        )
      m.box(lerp(a, b, 0.3), lerp(a, b, 0.3) + 0.42, y0 + 1.05, y0 + 1.09, w + 0.12, w + 0.155)
    }
    m.set(S.trim)
      .box(dx - dw * 0.52, min(dx + dw * 1.45, h - 0.2), y0 - 0.02, y0 + 0.07, w + 0.02, w + 0.14)
      .box(dx - dw * 0.52, min(dx + dw * 1.45, h - 0.2), y1 - 0.1, y1 - 0.02, w + 0.02, w + 0.13)
    for (const s of [-1, 1]) {
      const x = s * h
      m.set(S.trim)
      for (let y = y0 + 0.2; y < y1 - 0.05; y += 0.285)
        m.cyl([x, y, -w + 0.1], [x, y, w - 0.1], 0.072, 0.072, 8, true)
      for (const z of [-w + 0.05, w - 0.05])
        m.box(x - s * 0.02, x + s * 0.085, y0, y1, z - 0.05, z + 0.05)
      m.box(x, x + s * 0.1, y0 - 0.18, y0 + 0.05, -w, w)
      m.set(S.galv)
      rungs(m, s * (h - 0.34), w + 0.15, y0 + 0.1, y0 + (s < 0 ? 1.5 : 3.0), 0.46, 'x')
      rungs(m, x + s * 0.17, s, y0 + 0.1, y0 + (s < 0 ? 3.0 : 1.5), 0.44, { z: w - 0.34 })
      m.box(x + s * 0.02, x + s * 0.4, y0 - 0.02, y0 + 0.02, -0.62, 0.62)
    }
    brakeWheel(m, h + 0.3, 1, y0 + 2.05, -0.55)
    m.set(S.trim)
    stirrups(m, h, w + 0.03, y0 - 0.1)
    gear(m, o.L)
    couplers(m, o.Lc, h)
    strips(m, h, y0 - 0.145, w + 0.047)
    return m
  }

  /* ---- covered hoppers */
  function bays(m, n, L, top, w) {
    const step = L / n
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5 - n / 2) * step,
        a = step * 0.47
      const T = [
          [x - a, top, w],
          [x + a, top, w],
          [x + a, top, -w],
          [x - a, top, -w],
        ],
        B = [
          [x - 0.36, 0.46, 0.62],
          [x + 0.36, 0.46, 0.62],
          [x + 0.36, 0.46, -0.62],
          [x - 0.36, 0.46, -0.62],
        ]
      for (let k = 0; k < 4; k++) m.quad(T[k], T[(k + 1) % 4], B[(k + 1) % 4], B[k])
      m.box(x - 0.44, x + 0.44, 0.4, 0.5, -0.68, 0.68).box(x + 0.3, x + 0.4, 0.42, 0.52, 0.6, 1.05)
    }
  }
  function hopEnds(m, h, H, w) {
    for (const s of [-1, 1]) {
      const x = s * h
      m.set(S.trim)
        .box(x - s * 0.05, x + s * 0.05, 1.02, H, w - 0.1, w)
        .box(x - s * 0.05, x + s * 0.05, 1.02, H, -w, -w + 0.1)
        .box(x - s * 2.0, x + s * 0.06, 1.02, 1.2, w - 0.12, w + 0.02)
        .box(x - s * 2, x + s * 0.06, 1.02, 1.1, -0.3, 0.3)
        .beam([x - s * 0.05, H - 0.1], [x - s * 1.75, 1.2], 0.08, w - 0.12, w - 0.05)
      m.box(x - s * 0.05, x + s * 0.05, H - 0.1, H, -w, w).box(
        x - s * 0.05,
        x + s * 0.05,
        1.02,
        1.16,
        -w,
        w,
      )
      m.set(S.galv)
      rungs(m, x + s * 0.09, s, 1.3, H + 0.05, 0.46, { z: w - 0.36 })
      rungs(m, x - s * 0.32, w + 0.08, 1.3, H - 0.05, 0.46, 'x')
      m.box(x - s * 0.9, x + s * 0.1, 1.16, 1.2, -1.3, 1.3)
      m.tube(
        [
          [x, 2.1, -w + 0.2],
          [x, 2.1, w - 0.6],
        ],
        0.017,
        4,
      )
    }
    brakeWheel(m, h + 0.24, 1, 2.3, -0.5)
  }
  function mkHopperPost(o) {
    const m = new MB(),
      h = o.L / 2,
      H = o.H,
      e = H - 0.42,
      w = 1.44
    m.set(S.body).prism(
      [
        [-h + 1.75, 1.32],
        [h - 1.75, 1.32],
        [h - 0.06, 3.05],
        [h - 0.06, e],
        [-h + 0.06, e],
        [-h + 0.06, 3.05],
      ],
      -w,
      w,
    )
    const P = o.post
    for (let x = -h + 0.5; x < h - 0.3; x += P) {
      const y = max(1.32, 1.32 + ((abs(x) - (h - 1.75)) / 1.69) * 1.73)
      m.box(x - 0.05, x + 0.05, y, e - 0.02, w - 0.01, w + 0.1)
    }
    m.set(S.trim)
      .box(-h, h, e - 0.05, e + 0.09, w - 0.02, w + 0.12)
      .box(-h, h, 1.12, 1.34, w - 0.06, w + 0.07)
    m.prism(
      [
        [-w - 0.04, e + 0.05],
        [-0.82, H - 0.06],
        [0.82, H - 0.06],
        [w + 0.04, e + 0.05],
      ],
      -h + 0.03,
      h - 0.03,
      'x',
    )
    m.set(S.galv).box(-h - 0.1, h + 0.1, H + 0.03, H + 0.06, 0.58, 1.02)
    for (let x = -h + 0.6; x < h; x += 1.5) m.box(x, x + 0.05, H - 0.12, H + 0.04, 0.55, 1.05)
    m.set(S.trim).box(-h + 0.7, h - 0.7, H - 0.05, H + 0.1, -0.3, 0.3)
    m.set(S.under)
    bays(m, o.bays, o.L - 3.6, 1.34, 1.25)
    hopEnds(m, h + 0.35, e, w, 1)
    m.set(S.trim)
    stirrups(m, h + 0.35, w, 1.05)
    m.set(S.under).box(-h, h, 0.78, 1.02, -0.2, 0.2)
    couplers(m, o.Lc, h + 0.35)
    strips(m, h, 1.17, w + 0.072, 1.9)
    return m
  }
  function mkHopperRound(o) {
    const m = new MB(),
      h = o.L / 2,
      H = o.H,
      prof = []
    const pts = [
      [0, H],
      [0.55, H - 0.02],
      [0.95, H - 0.1],
      [1.25, H - 0.27],
      [1.44, H - 0.55],
      [1.53, H - 1.0],
      [1.555, (H + 1.3) / 2 + 0.1],
      [1.53, 2.05],
      [1.45, 1.65],
      [1.3, 1.38],
      [1.0, 1.28],
      [0, 1.28],
    ]
    for (let i = pts.length - 1; i >= 0; i--) prof.push([-pts[i][0], pts[i][1]])
    for (const p of pts) prof.push(p)
    const zAt = (y) => {
      for (let i = 0; i < pts.length - 1; i++)
        if (y <= pts[i][1] && y >= pts[i + 1][1])
          return lerp(
            pts[i][0],
            pts[i + 1][0],
            (pts[i][1] - y) / max(pts[i][1] - pts[i + 1][1], 1e-4),
          )
      return 0
    }
    const sec = (x, yb) => ({
      x,
      p: prof.map(([z, y]) =>
        y >= yb ? [z, y] : [z === 0 ? 0 : sign(z) * min(abs(z), zAt(yb)), yb],
      ),
    })
    m.set(S.bodyG).loft([
      sec(-h, 3.15),
      sec(-h + 0.02, 3.1),
      sec(-h + 0.9, 2.25),
      sec(-h + 1.9, 1.28),
      sec(-h / 3, 1.28),
      sec(h / 3, 1.28),
      sec(h - 1.9, 1.28),
      sec(h - 0.9, 2.25),
      sec(h - 0.02, 3.1),
      sec(h, 3.15),
    ])
    m.set(S.trim)
    for (let i = 1; i < o.bays + 1; i++) {
      const x = (i - (o.bays + 1) / 2) * (o.L / (o.bays + 0.6))
      m.box(x - 0.03, x + 0.03, 1.5, H - 0.6, 1.515, 1.575)
    }
    m.box(-h, h, 1.08, 1.28, 1.36, 1.47)
    m.set(S.galv).box(-h - 0.2, h + 0.2, H + 0.1, H + 0.13, 0.32, 0.92)
    for (let x = -h + 0.5; x < h; x += 1.6) m.box(x, x + 0.04, H - 0.08, H + 0.11, 0.3, 0.94)
    m.set(S.trim)
    for (let i = 0; i < o.bays * 2; i++) {
      const x = ((i + 0.5 - o.bays) * (o.L - 1.6)) / (o.bays * 2)
      m.cyl([x, H - 0.05, -0.25], [x, H + 0.1, -0.25], 0.4, 0.38, 12)
    }
    m.set(S.under)
    bays(m, o.bays, o.L - 3.7, 1.31, 1.1)
    hopEnds(m, h + 0.35, H - 0.55, 1.46, 0)
    m.set(S.trim)
    stirrups(m, h + 0.35, 1.45, 1.05)
    m.set(S.under).box(-h, h, 0.78, 1.02, -0.2, 0.2)
    couplers(m, o.Lc, h + 0.35)
    strips(m, h, 1.13, 1.475, 1.9)
    return m
  }

  /* ---- open hoppers & gondolas */
  function heap(m, h, w, y, amp, R, coarse) {
    const nx = coarse ? 26 : 44,
      nz = 7,
      g = []
    const ph = [R() * 9, R() * 9, R() * 9],
      np = (o) =>
        sin(o * 1.7 + ph[0]) * 0.5 + sin(o * 0.83 + ph[1]) * 0.6 + sin(o * 3.9 + ph[2]) * 0.2
    for (let i = 0; i <= nx; i++) {
      g.push([])
      for (let j = 0; j <= nz; j++) {
        const x = lerp(-h, h, i / nx),
          z = lerp(-w, w, j / nz),
          e = min(1, (h - abs(x)) / 1.3) * (1 - pow(abs(z) / w, 2.2))
        g[i].push([
          x,
          y + e * amp * (0.78 + 0.24 * np(x)) + (R() - 0.5) * (coarse ? 0.34 : 0.07) * (e + 0.15),
          z,
        ])
      }
    }
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) m.quad(g[i][j], g[i][j + 1], g[i + 1][j + 1], g[i + 1][j])
  }
  function mkOpen(o) {
    const m = new MB(),
      h = o.L / 2,
      H = o.H,
      w = 1.46,
      R = RNG(o.seed || 5)
    if (o.gon) {
      m.set(S.body).box(-h, h, 1.08, H, -w, w)
      for (let x = -h + 0.45; x < h; x += 1.18)
        m.prism(
          [
            [x - 0.09, 1.0],
            [x + 0.09, 1.0],
            [x + 0.07, H - 0.08],
            [x - 0.07, H - 0.08],
          ],
          w - 0.01,
          w + 0.12,
        )
      m.set(S.trim)
        .box(-h - 0.02, h + 0.02, H - 0.1, H + 0.04, w - 0.05, w + 0.12)
        .box(-h - 0.02, h + 0.02, 0.92, 1.12, w - 0.1, w + 0.1)
      for (const s of [-1, 1]) {
        for (let y = 1.3; y < H - 0.1; y += 0.36)
          m.cyl([s * h, y, -w + 0.1], [s * h, y, w - 0.1], 0.07, 0.07, 7)
      }
    } else {
      m.set(S.body).prism(
        [
          [-h + 2.1, 1.3],
          [h - 2.1, 1.3],
          [h, 2.55],
          [h, H],
          [-h, H],
          [-h, 2.55],
        ],
        -w,
        w,
      )
      for (let x = -h + 0.35; x < h - 0.2; x += o.post || 0.98) {
        const y = max(1.3, 1.3 + ((abs(x) - (h - 2.1)) / 2.1) * 1.25)
        m.box(x - 0.055, x + 0.055, y, H - 0.04, w - 0.01, w + 0.11)
      }
      m.set(S.trim)
        .box(-h - 0.02, h + 0.02, H - 0.1, H + 0.05, w - 0.04, w + 0.13)
        .box(-h - 0.02, h + 0.02, H - 0.1, H + 0.05, -w - 0.1, -w + 0.04)
        .box(-h, h, 1.08, 1.31, w - 0.06, w + 0.06)
      m.set(S.under)
      bays(m, o.bays, o.L - 4.3, 1.33, 1.28)
      hopEnds(m, h + 0.3, H - 0.02, w, 0)
    }
    if (o.load === 'coal') {
      m.set({ c: [0.01, 0.01, 0.011], r: 0.42 })
      heap(m, h - 0.2, w - 0.05, H - 0.1, 0.52, R)
    } else if (o.load === 'scrap') {
      m.set({ c: [0.075, 0.05, 0.036], r: 0.6, mt: 0.4 })
      heap(m, h - 0.3, w - 0.05, H - 0.35, 0.75, R, 1)
      m.set({ c: [0.1, 0.085, 0.07], r: 0.45, mt: 0.6 })
      for (let i = 0; i < 70; i++) {
        const x = R.r(-h + 1, h - 1),
          z = R.r(-1.1, 1.1),
          a = R() * PI,
          l = R.r(0.2, 0.9)
        m.beam(
          [x - cos(a) * l, H - 0.05 + R.r(0, 0.35)],
          [x + cos(a) * l, H + 0.05 + sin(a) * l * 0.4 + R.r(0, 0.3)],
          R.r(0.04, 0.22),
          z,
          z + R.r(0.04, 0.4),
        )
      }
    } else if (o.load === 'stone') {
      m.set({ c: [0.13, 0.12, 0.105], r: 0.8 })
      heap(m, h - 0.2, w - 0.05, H - 0.25, 0.42, R)
    }
    m.set(S.galv)
    if (o.gon) {
      for (const s of [-1, 1]) {
        rungs(m, s * (h - 0.33), w + 0.17, 1.2, H - 0.1, 0.44, 'x')
        rungs(m, s * (h + 0.13), s, 1.2, H - 0.1, 0.44, { z: w - 0.34 })
      }
      brakeWheel(m, h + 0.26, 1, H - 0.35, -0.5)
      gear(m, o.L)
    } else m.set(S.under).box(-h, h, 0.78, 1.02, -0.2, 0.2)
    m.set(S.trim)
    stirrups(m, h, w + 0.02, 1.0)
    couplers(m, o.Lc, h + (o.gon ? 0 : 0.3))
    strips(m, h, o.gon ? 0.97 : 1.13, w + (o.gon ? 0.102 : 0.062), 1.8)
    return m
  }

  /* ---- tank cars */
  function mkTank(o) {
    const m = new MB(),
      r = o.R,
      h = o.L / 2,
      cy = o.cy,
      p = []
    for (let i = 0; i <= 9; i++) {
      const a = ((i / 9) * PI) / 2
      p.push([
        -h + r * 0.52 * (1 - sin(a)),
        max(0.002, r * sin(a) * 0 + r * sin((PI / 2) * (i / 9))),
      ])
    }
    const prof = []
    for (let i = 0; i <= 9; i++) {
      const a = ((i / 9) * PI) / 2
      prof.push([-h + r * 0.5 - r * 0.5 * cos(a), max(0.002, r * sin(a))])
    }
    prof.push([-h * 0.3, r], [h * 0.3, r])
    for (let i = 9; i >= 0; i--) {
      const a = ((i / 9) * PI) / 2
      prof.push([h - r * 0.5 + r * 0.5 * cos(a), max(0.002, r * sin(a))])
    }
    m.set(S.bodyG).lathe(prof, 0, cy, 0, 'x', 40)
    m.set(S.bodyG)
    if (o.bands)
      for (const x of [-0.82, -0.5, -0.17, 0.17, 0.5, 0.82])
        m.lathe(
          [
            [x * h * 0.97 - 0.05, r],
            [x * h * 0.97 - 0.045, r + 0.022],
            [x * h * 0.97 + 0.045, r + 0.022],
            [x * h * 0.97 + 0.05, r],
          ],
          0,
          cy,
          0,
          'x',
          40,
        )
    m.set(S.under)
    const e = h + 0.42
    for (const s of [-1, 1]) {
      m.box(s * (h - 3.2), s * (e + 0.1), 0.72, 1.05, -0.32, 0.32)
      m.prism(
        [
          [s * (h - 2.25), 1.0],
          [s * (h - 1.05), 1.0],
          [s * (h - 1.05), cy - r * 0.55],
          [s * (h - 2.25), cy - r * 0.55],
        ],
        -1.12,
        1.12,
      )
      m.set(S.trimB).box(s * (e - 0.95), s * (e + 0.1), 1.02, 1.08, -1.42, 1.42)
      m.set(S.under).box(s * (h - 2.4), s * (h - 1.9), 0.85, 1.05, -1.3, 1.3)
      m.set(S.galv)
        .tube(
          [
            [s * (e + 0.05), 1.05, 1.38],
            [s * (e + 0.05), 2.05, 1.38],
            [s * (e + 0.05), 2.05, 0.45],
            [s * (e + 0.05), 1.05, 0.45],
          ],
          0.02,
          5,
        )
        .tube(
          [
            [s * (e - 0.9), 1.05, 1.4],
            [s * (e - 0.9), 2.0, 1.4],
            [s * (e + 0.05), 2.05, 1.38],
          ],
          0.018,
          5,
        )
        .tube(
          [
            [s * (e + 0.05), 1.55, 1.38],
            [s * (e + 0.05), 1.55, 0.45],
          ],
          0.016,
          4,
        )
      rungs(m, s * (e - 0.4), 1.45, 0.62, 1.0, 0.42, 'x', 0.35)
    }
    m.set(S.galv).tube(
      [
        [-h + 0.7, cy - 0.3, r + 0.1],
        [h - 0.7, cy - 0.3, r + 0.1],
      ],
      0.018,
      5,
    )
    for (let x = -h + 1; x < h; x += 2.2)
      m.tube(
        [
          [x, cy - 0.3, r - 0.05],
          [x, cy - 0.3, r + 0.1],
        ],
        0.012,
        4,
      )
    /* dome, platform, ladder */
    m.set(S.trimB)
      .cyl([0, cy + r - 0.05, 0], [0, cy + r + 0.34, 0], 0.42, 0.42, 18)
      .cyl([0, cy + r + 0.34, 0], [0, cy + r + 0.4, 0], 0.46, 0.4, 18)
      .cyl([0.75, cy + r - 0.05, 0.1], [0.75, cy + r + 0.22, 0.1], 0.14, 0.14, 10)
      .cyl([-0.72, cy + r - 0.05, -0.1], [-0.72, cy + r + 0.26, -0.1], 0.11, 0.11, 10)
    m.set(S.galv)
    const yp = cy + r * 0.86
    m.box(-1.25, 1.25, yp, yp + 0.035, 0.62, 1.22)
    m.tube(
      [
        [-1.25, yp, 1.22],
        [-1.25, yp + 0.98, 1.22],
        [-0.28, yp + 0.98, 1.22],
      ],
      0.018,
      5,
    )
      .tube(
        [
          [1.25, yp, 1.22],
          [1.25, yp + 0.98, 1.22],
          [0.28, yp + 0.98, 1.22],
        ],
        0.018,
        5,
      )
      .tube(
        [
          [-1.25, yp + 0.98, 1.22],
          [-1.25, yp + 0.98, -1.2],
        ],
        0.018,
        5,
      )
      .tube(
        [
          [1.25, yp + 0.98, 1.22],
          [1.25, yp + 0.98, -1.2],
        ],
        0.018,
        5,
      )
      .tube(
        [
          [-1.25, yp + 0.5, 1.22],
          [-0.28, yp + 0.5, 1.22],
        ],
        0.014,
        4,
      )
      .tube(
        [
          [1.25, yp + 0.5, 1.22],
          [0.28, yp + 0.5, 1.22],
        ],
        0.014,
        4,
      )
    for (const x of [-0.23, 0.23])
      m.tube(
        [
          [x, 0.95, r - 0.12],
          [x, cy - 0.3, r + 0.12],
          [x, yp, 1.26],
          [x, yp + 0.98, 1.22],
        ],
        0.016,
        5,
      )
    for (let y = 1.1; y < yp; y += 0.34) {
      const z =
        y < cy - 0.3
          ? lerp(r - 0.12, r + 0.12, (y - 0.95) / (cy - 1.25))
          : lerp(r + 0.12, 1.26, (y - cy + 0.3) / (yp - cy + 0.3))
      m.tube(
        [
          [-0.23, y, z],
          [0.23, y, z],
        ],
        0.013,
        4,
      )
    }
    m.set(S.under)
      .cyl([0, cy - r - 0.28, 0], [0, cy - r + 0.05, 0], 0.17, 0.2, 12)
      .cyl([-0.9, 0.86, 0.75], [0.35, 0.86, 0.75], 0.16, 0.16, 10)
    couplers(m, o.Lc, e + 0.1)
    m.set(S.retro)
    for (let i = 0; i < 7; i++) {
      const x = lerp(-h + 0.9, h - 0.9, i / 6)
      if (abs(x) < 0.4) continue
      const z = (y) => sqrt(max(r * r - (y - cy) * (y - cy), 0)) + 0.012
      for (let k = 0; k < 3; k++) {
        const a = cy - 0.78 + k * 0.15,
          b = a + 0.15
        m.quad([x - 0.05, a, z(a)], [x + 0.05, a, z(a)], [x + 0.05, b, z(b)], [x - 0.05, b, z(b)])
      }
    }
    return m
  }

  /* ---- well cars and boxes */
  function container(m, cx, L, y0, H, slot, o = {}) {
    const h = L / 2,
      w = 1.22 + (o.wide ? 0.05 : 0),
      st = slot ? S.bodyB : S.body,
      tr = slot ? S.trimB : S.trim,
      y1 = y0 + H
    const X0 = cx - h,
      X1 = cx + h
    if (o.reefer || o.smooth) {
      m.set(st).box(X0, X1, y0 + 0.12, y1 - 0.09, -w + 0.03, w - 0.03)
      const n = round(L / (o.smooth ? 1.22 : 0.3))
      for (let i = 0; i < n; i++) {
        const x = lerp(X0 + 0.1, X1 - 0.1, (i + 0.5) / n)
        m.box(
          x - (o.smooth ? 0.02 : 0.06),
          x + (o.smooth ? 0.02 : 0.06),
          y0 + 0.14,
          y1 - 0.11,
          w - 0.032,
          w - 0.012,
        )
      }
    } else {
      m.set(st)
      const n = round((L - 0.4) / 0.276),
        pt = (L - 0.4) / n,
        d = 0.038
      for (let i = 0; i < n; i++) {
        const a = X0 + 0.2 + i * pt,
          q = [
            [a, w - 0.012],
            [a + pt * 0.27, w - 0.012],
            [a + pt * 0.5, w - 0.012 - d],
            [a + pt * 0.77, w - 0.012 - d],
            [a + pt, w - 0.012],
          ]
        for (let k = 0; k < 4; k++)
          m.quad(
            [q[k][0], y0 + 0.13, q[k][1]],
            [q[k + 1][0], y0 + 0.13, q[k + 1][1]],
            [q[k + 1][0], y1 - 0.1, q[k + 1][1]],
            [q[k][0], y1 - 0.1, q[k][1]],
          )
      }
      m.set(tr).box(X0 + 0.03, X1 - 0.03, y0 + 0.1, y1 - 0.06, -w + 0.02, w - 0.06)
    }
    m.set(st)
      .box(X0, X1, y0, y0 + 0.15, w - 0.06, w)
      .box(X0, X1, y1 - 0.115, y1, w - 0.06, w)
    m.set(tr).box(X0, X1, y1 - 0.03, y1 - 0.01, -w, w)
    for (const s of [X0, X1])
      for (const z of [-1, 1])
        m.box(s - (s > cx ? 0.16 : 0), s + (s > cx ? 0 : 0.16), y0, y1, z * w, z * (w - 0.1))
    const flip = o.flip ? -1 : 1,
      xd = cx + flip * h,
      xf = cx - flip * h /* doors + lock rods on one end, corrugated bulkhead on the other */
    m.set(tr).box(xd - flip * 0.02, xd - flip * 0.06, y0 + 0.1, y1 - 0.08, -w + 0.08, w - 0.08)
    m.set(S.galv)
    for (const z of [-0.86, -0.36, 0.36, 0.86])
      m.cyl([xd + flip * 0.03, y0 + 0.06, z], [xd + flip * 0.03, y1 - 0.05, z], 0.018, 0.018, 6)
    for (const z of [-0.6, 0.6])
      m.box(xd, xd + flip * 0.045, y0 + 1.0, y0 + 1.04, z - 0.28, z + 0.28)
    m.set(tr).box(xd - flip * 0.03, xd + flip * 0.012, y0 + 0.12, y1 - 0.1, -0.02, 0.02)
    for (let y = y0 + 0.45; y < y1 - 0.3; y += 0.5)
      for (const z of [-1.1, 1.1])
        m.box(xd - flip * 0.02, xd + flip * 0.04, y, y + 0.1, z - 0.05, z + 0.05)
    if (o.reefer) {
      m.set({ c: [0.16, 0.16, 0.16], r: 0.5, mt: 0.3 }).box(
        xf + flip * 0.02,
        xf - flip * 0.03,
        y0 + 0.2,
        y1 - 0.15,
        -1,
        1,
      )
      m.set(S.black)
        .cyl(
          [xf - flip * 0.02, y1 - 0.65, -0.35],
          [xf - flip * 0.05, y1 - 0.65, -0.35],
          0.34,
          0.34,
          18,
        )
        .box(xf, xf - flip * 0.05, y0 + 0.35, y0 + 0.95, -0.8, 0.8)
    } else {
      m.set(tr)
      for (let z = -w + 0.18; z < w - 0.1; z += 0.25)
        m.box(xf + flip * 0.02, xf - flip * 0.022, y0 + 0.12, y1 - 0.1, z - 0.055, z + 0.055)
    }
    m.set(S.cast)
    for (const s of [X0 + 0.09, X1 - 0.09])
      for (const y of [y0, y1 - 0.12])
        m.box(s - 0.092, s + 0.092, y - 0.003, y + 0.123, w - 0.12, w + 0.006)
  }
  function mkWell(o) {
    const m = new MB(),
      e = o.Lc / 2 - 0.55,
      wl = o.well / 2
    m.set(S.bodyB)
      .box(-wl - 0.3, wl + 0.3, 0.3, 0.52, 1.24, 1.5)
      .box(-wl - 0.3, wl + 0.3, 0.98, 1.16, 1.27, 1.52)
      .box(-wl - 0.3, wl + 0.3, 0.5, 1.0, 1.3, 1.4)
    for (let x = -wl; x <= wl + 0.01; x += 1.22) m.box(x - 0.05, x + 0.05, 0.45, 1.02, 1.38, 1.49)
    m.box(-wl, wl, 0.28, 0.35, -1.3, 1.3).box(-wl - 0.3, wl + 0.3, 0.3, 1.16, -1.5, -1.3)
    for (const s of [-1, 1]) {
      m.set(S.trimB).prism(
        [
          [s * (wl + 0.1), 1.16],
          [s * (wl + 0.1), 0.55],
          [s * (wl + 0.55), 0.98],
          [s * e, 0.98],
          [s * e, 1.2],
          [s * (wl + 0.6), 1.24],
        ],
        -1.45,
        1.45,
      )
      m.box(s * (e - 0.02), s * (e + 0.08), 0.72, 1.18, -1.4, 1.4)
      m.set(S.galv)
        .box(s * (wl + 0.7), s * (e - 0.05), 1.24, 1.27, -1.2, 1.2)
        .tube(
          [
            [s * e, 1.2, 1.38],
            [s * e, 2.15, 1.38],
            [s * e, 2.15, 0.6],
            [s * e, 1.2, 0.6],
          ],
          0.018,
          5,
        )
        .tube(
          [
            [s * e, 1.7, 1.38],
            [s * e, 1.7, 0.6],
          ],
          0.015,
          4,
        )
      rungs(m, s * (e - 0.35), 1.47, 0.55, 1.1, 0.4, 'x', 0.3)
    }
    for (const c of o.boxes) container(m, c.x || 0, c.L, c.y, c.H, c.slot, c)
    couplers(m, o.Lc, e + 0.05)
    strips(m, wl, 1.02, 1.523, 1.75, 0.42)
    return m
  }

  /* ---- flatcars */
  function mkFlat(o) {
    const m = new MB(),
      h = o.L / 2,
      w = 1.4,
      R = RNG(o.seed)
    m.set(S.trimB).box(-h, h, 1.02, 1.12, -w, w)
    m.set({ c: [0.075, 0.058, 0.04], r: 0.9 })
    for (let x = -h + 0.1; x < h - 0.1; x += 0.28)
      m.box(x, x + 0.25, 1.12, 1.155 + R() * 0.012, -w + 0.05, w - 0.05)
    m.set(S.bodyB)
      .prism(
        [
          [-h, 1.12],
          [-h, 0.84],
          [-h * 0.52, 0.82],
          [-h * 0.4, 0.52],
          [h * 0.4, 0.52],
          [h * 0.52, 0.82],
          [h, 0.84],
          [h, 1.12],
        ],
        w - 0.05,
        w + 0.06,
      )
      .box(-h, h, 0.62, 1.04, -0.4, 0.4)
    for (let x = -h + 0.6; x < h - 0.3; x += 1.22)
      m.box(x - 0.07, x + 0.07, 0.9, 1.1, w + 0.05, w + 0.13)
    for (const s of [-1, 1]) {
      m.box(s * h, s * (h + 0.09), 0.78, 1.16, -w, w)
    }
    m.set(S.galv)
    for (const s of [-1, 1]) rungs(m, s * (h - 0.35), w + 0.12, 0.66, 1.0, 0.42, 'x', 0.32)
    if (o.bulk)
      for (const s of [-1, 1]) {
        m.set(S.trimB)
        for (const z of [-1.3, -0.65, 0, 0.65, 1.3])
          m.box(s * h, s * (h - 0.16), 1.1, 4.25, z - 0.06, z + 0.06)
        m.box(s * (h - 0.02), s * (h - 0.08), 1.2, 4.2, -1.36, 1.36)
          .box(s * h, s * (h - 0.18), 4.15, 4.32, -1.4, 1.4)
          .beam([s * (h - 0.1), 3.4], [s * (h - 1.3), 1.15], 0.1, -1.36, -1.26)
          .beam([s * (h - 0.1), 3.4], [s * (h - 1.3), 1.15], 0.1, 1.26, 1.36)
      }
    const L = o.load,
      strap = (x, y, z = 1.36) =>
        m.set(S.yellow).tube(
          [
            [x, 1.15, z],
            [x, y - 0.15, z - 0.02],
            [x, y, z - 0.2],
            [x, y, -z + 0.2],
          ],
          0.022,
          4,
        ),
      D = 1.17
    if (L === 'pipes') {
      const r = 0.46
      m.set({ c: [0.05, 0.052, 0.05], r: 0.42, mt: 0.25 })
      for (const s of [-1, 1]) {
        const cx = s * h * 0.48,
          hl = h * 0.44
        for (let row = 0; row < 3; row++) {
          const c = row === 1 ? 2 : 3
          for (let i = 0; i < c; i++) {
            const z = (i - (c - 1) / 2) * 0.93,
              y = D + 0.12 + r + row * 0.81
            m.set({ c: [0.05, 0.052, 0.05], r: 0.42, mt: 0.25 })
              .cyl([cx - hl, y, z], [cx + hl, y, z], r, r, 20, false)
              .cyl([cx - hl + 0.01, y, z], [cx + hl - 0.01, y, z], r - 0.03, r - 0.03, 20, false)
            m.set(S.rust)
              .lathe(
                [
                  [-0.01, r],
                  [-0.01, r - 0.035],
                ],
                cx - hl,
                y,
                z,
                'x',
                20,
              )
              .lathe(
                [
                  [0.01, r],
                  [0.01, r - 0.035],
                ],
                cx + hl,
                y,
                z,
                'x',
                20,
              )
          }
        }
        for (const q of [-0.7, 0, 0.7]) {
          m.set({ c: [0.12, 0.08, 0.045], r: 0.9 })
            .box(cx + hl * q - 0.05, cx + hl * q + 0.05, D, D + 0.12, -1.38, 1.38)
            .box(cx + hl * q - 0.05, cx + hl * q + 0.05, D, D + 2.4, 1.39, 1.46)
          strap(cx + hl * q + 0.2, D + 2.66, 1.44)
        }
      }
    } else if (L === 'wrapped') {
      for (let i = 0; i < 4; i++)
        for (let k = 0; k < 2; k++) {
          const x0 = -h + 0.35 + (i * (2 * h - 0.7)) / 4,
            x1 = x0 + (2 * h - 0.7) / 4 - 0.1,
            y = D + 0.09 + k * 1.18
          m.set({ c: k ^ (i & 1) ? [0.42, 0.42, 0.4] : [0.34, 0.35, 0.36], r: 0.3, d: 1 }).box(
            x0,
            x1,
            y,
            y + 1.08,
            -1.32,
            1.32,
          )
          m.set({ c: [0.1, 0.07, 0.04], r: 0.9 })
          for (const q of [0.15, 0.5, 0.85])
            m.box(lerp(x0, x1, q) - 0.05, lerp(x0, x1, q) + 0.05, y - 0.1, y, -1.3, 1.3)
        }
      for (let x = -h + 1; x < h; x += 2.1) strap(x, D + 2.38, 1.345)
    } else if (L === 'tarp') {
      const n = 30,
        sc = []
      const bumps = [...Array(5)].map(() => [R.r(-0.7, 0.7) * h, R.r(1.2, 2.6), R.r(0.7, 1.25)])
      for (let i = 0; i <= n; i++) {
        const x = lerp(-h * 0.86, h * 0.86, i / n)
        let t = 1.15
        for (const b of bumps) t = max(t, b[2] * 2.2 * exp(-pow((x - b[0]) / b[1], 4)))
        const e = min(1, min(i, n - i) / 1.5)
        t = t * (0.25 + 0.75 * e)
        const p = []
        for (let j = 0; j <= 14; j++) {
          const a = (j / 14) * PI
          const sq = 0.62
          const z = -cos(a),
            y = sin(a)
          p.push([
            sign(z) * pow(abs(z), sq) * 1.28 * (1 + 0.03 * sin(x * 4 + j)),
            D + pow(max(y, 0), sq) * t * (1 + 0.03 * sin(x * 5 + j * 2)),
          ])
        }
        sc.push({ x, p })
      }
      m.set({ c: o.tint || [0.03, 0.042, 0.055], r: 0.4 }).loft(sc)
      for (let x = -h * 0.7; x < h * 0.75; x += 1.7)
        m.set(S.yellow).tube(
          [
            [x, 1.12, 1.42],
            [x, D + 0.7, 1.3],
            [x, D + 1.5, 1.18],
          ],
          0.02,
          4,
        )
    } else if (L === 'xfmr') {
      m.set({ c: [0.13, 0.15, 0.145], r: 0.5 })
        .box(-2.1, 2.1, D + 0.1, D + 2.75, -1.0, 1.0)
        .box(-2.3, 2.3, D + 2.75, D + 2.92, -1.12, 1.12)
      for (const q of [-1, 1])
        for (let i = 0; i < 9; i++)
          m.box(
            q * 2.15 + q * i * 0.13,
            q * 2.15 + q * (i * 0.13 + 0.05),
            D + 0.5,
            D + 2.5,
            -0.95,
            0.95,
          )
      for (let i = 0; i < 14; i++)
        m.box(-1.9 + i * 0.28, -1.87 + i * 0.28, D + 0.55, D + 2.45, 1.0, 1.3)
      m.set({ c: [0.12, 0.06, 0.04], r: 0.3 })
      for (const x of [-1.1, 0, 1.1])
        for (let k = 0; k < 6; k++)
          m.cyl([x, D + 2.92 + k * 0.11, 0], [x, D + 2.98 + k * 0.11, 0], 0.17 - 0.012 * k, 0.1, 10)
      m.set({ c: [0.16, 0.1, 0.05], r: 0.9 })
        .box(-5.6, -4.1, D, D + 1.5, -1, 1)
        .box(3.9, 5.4, D, D + 1.9, -1.1, 1.1)
        .box(5.6, 6.7, D, D + 1.1, -0.9, 0.9)
      for (const x of [-1.6, 1.6]) strap(x, D + 2.95, 1.34)
    } else if (L === 'coils') {
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * h * 0.36,
          r = 0.78 + R() * 0.16
        m.set({ c: [0.3, 0.31, 0.33], r: 0.27, mt: 0.85 }).cyl(
          [x - 0.75, D + r + 0.12, 0],
          [x + 0.75, D + r + 0.12, 0],
          r,
          r,
          28,
          false,
        )
        m.set({ c: [0.22, 0.22, 0.23], r: 0.4, mt: 0.7 }).lathe(
          [
            [-0.75, r],
            [-0.74, 0.3],
            [0.74, 0.3],
            [0.75, r],
          ],
          x,
          D + r + 0.12,
          0,
          'x',
          28,
        )
        m.set({ c: [0.12, 0.08, 0.045], r: 0.9 })
          .box(x - 0.8, x + 0.8, D, D + 0.32, 0.5, 0.8)
          .box(x - 0.8, x + 0.8, D, D + 0.32, -0.8, -0.5)
        strap(x, D + 2 * r + 0.13, 0.9)
      }
    } else if (L === 'machine') {
      for (const s of [-1, 1]) {
        const c = s * h * 0.46
        m.set(S.rubber)
          .beam([c - 1.9, D + 0.45], [c + 1.9, D + 0.45], 0.78, 0.72, 1.3)
          .cyl([c - 1.9, D + 0.45, 0.72], [c - 1.9, D + 0.45, 1.3], 0.42, 0.42, 14)
          .cyl([c + 1.9, D + 0.45, 0.72], [c + 1.9, D + 0.45, 1.3], 0.42, 0.42, 14)
          .box(c - 1.9, c + 1.9, D + 0.06, D + 0.84, -1.3, -0.72)
        m.set({ c: [0.36, 0.2, 0.02], r: 0.45 })
          .box(c - 1.7, c + 1.9, D + 0.95, D + 1.95, -1.15, 1.15)
          .box(c + 0.7, c + 2.05, D + 1.2, D + 2.15, -1.1, 1.1)
          .box(c - 1.7, c - 0.35, D + 1.95, D + 2.75, 0.1, 1.1)
        m.set({ c: [0.01, 0.012, 0.014], r: 0.08 }).box(
          c - 1.73,
          c - 0.33,
          D + 2.05,
          D + 2.66,
          0.16,
          1.12,
        )
        m.set({ c: [0.33, 0.19, 0.02], r: 0.45 })
          .beam([c - 1.2, D + 1.4], [c - 3.0, D + 2.6], 0.42, -0.3, 0.15)
          .beam([c - 3.0, D + 2.6], [c - 4.3, D + 0.8], 0.32, -0.25, 0.1)
        m.set(S.cast).beam([c - 4.4, D + 0.3], [c - 3.7, D + 0.75], 0.55, -0.6, 0.5)
        for (const q of [-1.2, 1.2]) strap(c + q, D + 1.96, 1.35)
      }
    }
    m.set(S.trimB)
    stirrups(m, h, w + 0.05, 1.0)
    couplers(m, o.Lc, h + 0.05)
    strips(m, h, 0.88, w + 0.063, 1.95)
    if (o.bulk) brakeWheel(m, h + 0.25, 1, 2.3, -0.5)
    return m
  }

  /* ---- autoracks */
  function mkRack(o) {
    const m = new MB(),
      h = o.L / 2,
      w = 1.46,
      y0 = 1.16,
      y1 = o.H - 0.52
    m.set(S.trimB)
      .box(-h, h, 0.98, 1.17, -1.42, 1.5)
      .prism(
        [
          [-h * 0.62, 1.0],
          [h * 0.62, 1.0],
          [h * 0.55, 0.52],
          [-h * 0.55, 0.52],
        ],
        1.18,
        1.36,
      )
      .box(-h, h, 0.68, 1.0, -0.35, 0.35)
    const n = o.pan,
      pw = (2 * h - 1.0) / n
    m.set({ ...S.body, s: 2 })
    for (let i = 0; i < n; i++) {
      const a = -h + 0.5 + i * pw
      m.quad(
        [a + 0.05, y0 + 0.1, w],
        [a + pw - 0.05, y0 + 0.1, w],
        [a + pw - 0.05, y1 - 0.05, w],
        [a + 0.05, y1 - 0.05, w],
      )
    }
    m.set(S.body)
    for (let i = 0; i <= n; i++) {
      const a = -h + 0.5 + i * pw
      m.box(a - 0.055, a + 0.055, y0, y1, w - 0.06, w + 0.05)
    }
    for (const y of [y0 + 0.02, y0 + 1.3, y0 + 2.62, y1 - 0.09])
      m.box(-h + 0.45, h - 0.45, y, y + 0.1, w - 0.05, w + 0.035)
    m.set(S.trim).box(-h + 0.45, h - 0.45, y0, y1, -w - 0.02, -w)
    for (const y of [y0 + 1.32, y0 + 2.66]) m.box(-h + 0.4, h - 0.4, y, y + 0.05, -w, w - 0.1)
    m.set({ c: [0.14, 0.14, 0.14], pt: 0, r: 0.5 })
    for (let i = 0; i < 6; i++)
      for (let d = 0; d < 3; d++) {
        const x = lerp(-h + 2.6, h - 2.6, i / 5),
          y = y0 + 0.12 + d * 1.33
        m.set({
          c: [
            [0.03, 0.03, 0.035],
            [0.12, 0.02, 0.015],
            [0.2, 0.2, 0.2],
            [0.02, 0.03, 0.06],
          ][(i * 3 + d) % 4],
          r: 0.2,
        })
          .box(x - 2.1, x + 2.1, y + 0.18, y + 0.62, -0.9, 0.86)
          .prism(
            [
              [x - 1.2, y + 0.62],
              [x - 0.7, y + 1.08],
              [x + 0.8, y + 1.08],
              [x + 1.5, y + 0.62],
            ],
            -0.75,
            0.75,
          )
      }
    m.set(S.trim).prism(
      [
        [-w - 0.02, y1 - 0.04],
        [-w - 0.02, y1 + 0.1],
        [-1.15, o.H - 0.14],
        [-0.5, o.H],
        [0.5, o.H],
        [1.15, o.H - 0.14],
        [w + 0.02, y1 + 0.1],
        [w + 0.02, y1 - 0.04],
      ],
      -h + 0.1,
      h - 0.1,
      'x',
    )
    for (const s of [-1, 1]) {
      m.set(S.trim)
        .box(s * (h - 0.52), s * (h - 0.04), y0, y1 + 0.02, -w + 0.06, w - 0.02)
        .box(s * (h - 0.04), s * (h + 0.02), y0, y1 + 0.02, -0.03, 0.03)
      m.set(S.galv)
      for (const z of [-0.9, 0.9])
        m.cyl([s * (h + 0.0), y0 + 0.1, z], [s * (h + 0.0), y1, z], 0.022, 0.022, 6)
      rungs(m, s * (h - 0.27), w + 0.05, 1.3, o.H - 0.6, 0.4, 'x', 0.38)
    }
    m.set(S.under).cyl([-1.2, 0.8, 0.75], [0.2, 0.8, 0.75], 0.17, 0.17, 10)
    m.set(S.trimB)
    stirrups(m, h, 1.5, 1.0)
    couplers(m, o.Lc, h + 0.05)
    brakeWheel(m, h + 0.16, 1, 2.0, -0.8)
    strips(m, h, 1.02, 1.503, 2.4)
    return m
  }

  /* ---- six-axle road unit running as a mid-train helper; nose toward -x */
  function mkLoco(o) {
    const m = new MB(),
      h = 10.55,
      D = 1.62
    m.set(S.trimB).box(-h, h, 1.34, D, -1.5, 1.5).box(-h, h, 1.18, 1.5, 1.36, 1.53)
    m.set(S.black)
      .box(-3.1, 3.3, 0.4, 1.36, -1.32, 1.32)
      .cyl([-2.9, 0.62, 1.18], [3.1, 0.62, 1.18], 0.26, 0.26, 12)
      .cyl([-2.6, 1.12, 1.3], [2.6, 1.12, 1.3], 0.16, 0.16, 10)
    m.set(S.under).box(-h, h, 0.85, 1.2, -0.4, 0.4)
    m.set(S.body)
      .box(-5.0, 9.4, D, 4.22, -0.94, 0.94)
      .prism(
        [
          [-5, 4.22],
          [9.4, 4.22],
          [9.4, 4.36],
          [-5, 4.36],
        ],
        -0.84,
        0.84,
      ) /* hood */
    m.set(S.body)
      .prism(
        [
          [5.7, 3.35],
          [9.2, 3.35],
          [9.2, 4.52],
          [5.7, 4.52],
        ],
        -1.42,
        1.42,
      )
      .box(-4.9, -3.0, 3.3, 4.42, -1.12, 1.12)
    m.set(S.black)
    for (let i = 0; i < 11; i++) {
      m.box(5.85 + i * 0.3, 6.05 + i * 0.3, 3.48, 4.38, 1.42, 1.435)
    }
    for (let i = 0; i < 8; i++) m.box(-4.75, -3.15, 3.45 + i * 0.11, 3.5 + i * 0.11, 1.12, 1.135)
    for (let i = 0; i < 7; i++) m.box(3.2, 5.2, 3.2 + i * 0.13, 3.27 + i * 0.13, 0.94, 0.955)
    m.set({ ...S.trim, c: [0.75, 0.75, 0.75] })
    for (let x = -2.7; x < 5.4; x += 0.86) m.box(x, x + 0.78, D + 0.18, 3.05, 0.94, 0.968)
    m.set(S.black)
    for (let x = -2.4; x < 5.3; x += 0.86) m.box(x + 0.52, x + 0.6, 2.3, 2.42, 0.965, 0.985)
    m.set(S.under)
      .cyl([1.2, 4.3, 0], [1.2, 4.72, 0], 0.34, 0.3, 14)
      .cyl([6.4, 4.5, 0], [6.4, 4.62, 0], 0.7, 0.7, 18)
      .cyl([8.2, 4.5, 0], [8.2, 4.62, 0], 0.7, 0.7, 18)
      .box(-2.6, 0.2, 4.3, 4.62, -0.65, 0.65)
      .box(2.2, 3.6, 4.3, 4.55, -0.5, 0.5)
    m.set(S.body).prism(
      [
        [-7.35, D],
        [-5.0, D],
        [-5.0, 4.58],
        [-5.2, 4.66],
        [-7.1, 4.66],
        [-7.45, 4.45],
        [-7.62, 3.36],
        [-7.35, 3.2],
      ],
      -1.5,
      1.5,
    )
    m.set(S.body).prism(
      [
        [-8.95, D],
        [-7.3, D],
        [-7.3, 3.35],
        [-8.55, 3.12],
        [-8.92, 2.75],
      ],
      -1.02,
      1.02,
    ) /* cab + nose */
    m.set({ c: [0.012, 0.014, 0.016], r: 0.06, s: 0 })
      .box(-6.85, -6.15, 3.38, 4.12, 1.5, 1.515)
      .box(-6.05, -5.35, 3.38, 4.12, 1.5, 1.515)
    m.quad([-7.66, 3.5, 0.12], [-7.66, 3.5, 1.28], [-7.52, 4.32, 1.24], [-7.52, 4.32, 0.12])
    m.quad([-7.66, 3.5, -1.28], [-7.66, 3.5, -0.12], [-7.52, 4.32, -0.12], [-7.52, 4.32, -1.24])
    m.set({ c: [0.6, 0.42, 0.2], r: 0.4, s: 3 }).quad(
      [-6.7, 3.44, 1.517],
      [-6.3, 3.44, 1.517],
      [-6.3, 3.52, 1.517],
      [-6.7, 3.52, 1.517],
    )
    m.set(S.black).box(-7.7, -7.5, 4.3, 4.62, -0.32, 0.32)
    m.set({ c: [0.8, 0.72, 0.5], r: 0.3, s: 3 })
    for (const z of [-0.72, 0.72]) m.box(-7.6, -7.545, 4.36, 4.56, z - 0.28, z + 0.28)
    m.box(-7.45, -7.35, 4.38, 4.56, 1.48, 1.51)
    m.set({ c: [0.06, 0.055, 0.045], r: 0.2, s: 3 })
    for (const z of [-0.14, 0.14]) m.cyl([-7.71, 4.46, z], [-7.73, 4.46, z], 0.09, 0.09, 14)
    m.set({ c: [0.5, 0.36, 0.16], r: 0.3, s: 3 })
    for (const s of [-1, 1])
      m.cyl([s * (h - 0.3), 1.12, 1.4], [s * (h - 0.26), 1.12, 1.4], 0.03, 0.03, 8)
    for (const x of [-9.5, -3.9, 0.9, 5.5, 9.7]) m.box(x, x + 0.09, 1.27, 1.31, 1.532, 1.545)
    /* plow, steps, walkway rails */
    m.set(S.trimB)
      .prism(
        [
          [-h, 1.3],
          [-h - 0.05, 1.0],
          [-h - 0.28, 0.16],
          [-h - 0.16, 0.14],
          [-h + 0.05, 1.0],
        ],
        -1.45,
        1.45,
      )
      .box(h, h + 0.08, 0.5, 1.4, -1.4, 1.4)
    m.set(S.black)
    for (const s of [-1, 1])
      for (let k = 0; k < 4; k++)
        m.box(s * (h - 0.15), s * (h - 0.85), 0.42 + k * 0.3, 0.46 + k * 0.3, 1.05, 1.5)
    m.set({ c: [0.45, 0.45, 0.42], r: 0.45 })
    for (let x = -9.0; x <= 10.3; x += 1.55) {
      if (x > -7.7 && x < -4.8) continue
      m.tube(
        [
          [x, D, 1.47],
          [x, D + 1.02, 1.47],
        ],
        0.019,
        5,
      )
    }
    m.tube(
      [
        [-10.35, D + 1.0, 1.47],
        [-7.6, D + 1.0, 1.47],
      ],
      0.018,
      5,
    )
      .tube(
        [
          [-4.9, D + 1.02, 1.47],
          [10.35, D + 1.02, 1.47],
        ],
        0.018,
        5,
      )
      .tube(
        [
          [-4.9, D + 0.55, 1.47],
          [10.35, D + 0.55, 1.47],
        ],
        0.014,
        4,
      )
    for (const s of [-1, 1]) {
      m.tube(
        [
          [s * 10.45, 0.6, 1.5],
          [s * 10.45, D + 1.0, 1.5],
          [s * 10.45, D + 1.0, 0.5],
          [s * 10.45, D, 0.5],
        ],
        0.022,
        5,
      )
        .tube(
          [
            [s * 9.65, 0.6, 1.5],
            [s * 9.65, D + 1.0, 1.47],
          ],
          0.022,
          5,
        )
        .tube(
          [
            [s * 10.45, D + 1.0, -1.4],
            [s * 10.45, D + 1.0, -0.5],
          ],
          0.02,
          5,
        )
    }
    couplers(m, o.Lc, h + 0.05, 0.88)
    m.set(S.rubber)
    for (const s of [-1, 1])
      for (const z of [0.5, 0.62, 0.74])
        m.tube(
          [
            [s * (h + 0.05), 1.0, z],
            [s * (h + 0.2), 0.75, z],
            [s * (o.Lc / 2), 0.5, z - 0.1],
          ],
          0.022,
          5,
        )
    strips(m, h, 1.22, 1.533, 2.2)
    return m
  }

  /* The catalogue. side = [y0,y1] of the painted texture; tr = truck offset; wr = wheel radius. */
  const CATALOG = {
    boxPost: {
      f: () => mkBox({ L: 15.9, Lc: 17.75, H: 4.72, door: 3.05, post: 1.02 }),
      L: 15.9,
      Lc: 17.75,
      H: 4.72,
      tr: 6.15,
      k: 'box',
    },
    boxPlug: {
      f: () => mkBox({ L: 16.1, Lc: 17.9, H: 4.66, door: 4.9, post: 0, rib: 0.62 }),
      L: 16.1,
      Lc: 17.9,
      H: 4.66,
      tr: 6.3,
      k: 'box',
    },
    boxCube: {
      f: () => mkBox({ L: 18.9, Lc: 20.7, H: 5.17, door: 3.7, post: 1.26 }),
      L: 18.9,
      Lc: 20.7,
      H: 5.17,
      tr: 7.1,
      k: 'box',
    },
    boxOld: {
      f: () => mkBox({ L: 15.5, Lc: 17.0, H: 4.55, door: 2.45, post: 0.62, dx: 0.6, rib: 0.3 }),
      L: 15.5,
      Lc: 17.0,
      H: 4.55,
      tr: 6.0,
      k: 'box',
    },
    hopPost: {
      f: () => mkHopperPost({ L: 16.6, Lc: 18.35, H: 4.72, post: 1.02, bays: 3 }),
      L: 16.6,
      Lc: 18.35,
      H: 4.72,
      tr: 6.95,
      k: 'chop',
    },
    hopPlast: {
      f: () => mkHopperPost({ L: 18.3, Lc: 20.1, H: 4.72, post: 0.8, bays: 4 }),
      L: 18.3,
      Lc: 20.1,
      H: 4.72,
      tr: 7.8,
      k: 'chop',
    },
    hopRound: {
      f: () => mkHopperRound({ L: 15.9, Lc: 17.6, H: 4.62, bays: 3 }),
      L: 15.9,
      Lc: 17.6,
      H: 4.62,
      tr: 6.6,
      k: 'chop',
    },
    hopCement: {
      f: () => mkHopperRound({ L: 10.9, Lc: 12.75, H: 4.4, bays: 2 }),
      L: 10.9,
      Lc: 12.75,
      H: 4.4,
      tr: 4.15,
      k: 'chop',
    },
    coal: {
      f: () => mkOpen({ L: 15.0, Lc: 16.2, H: 3.72, bays: 4, load: 'coal', seed: 3 }),
      L: 15,
      Lc: 16.2,
      H: 3.72,
      tr: 6.1,
      k: 'open',
    },
    coalB: {
      f: () => mkOpen({ L: 14.2, Lc: 15.5, H: 3.56, bays: 3, load: 'stone', seed: 9, post: 1.32 }),
      L: 14.2,
      Lc: 15.5,
      H: 3.56,
      tr: 5.75,
      k: 'open',
    },
    coalE: {
      f: () => mkOpen({ L: 15.0, Lc: 16.2, H: 3.72, bays: 4, post: 0.78 }),
      L: 15,
      Lc: 16.2,
      H: 3.72,
      tr: 6.1,
      k: 'open',
    },
    gon: {
      f: () => mkOpen({ L: 16.2, Lc: 17.6, H: 2.72, gon: 1, load: 'scrap', seed: 21 }),
      L: 16.2,
      Lc: 17.6,
      H: 2.72,
      tr: 6.4,
      k: 'open',
    },
    tankA: {
      f: () => mkTank({ L: 16.6, Lc: 18.4, R: 1.52, cy: 2.62, bands: 0 }),
      L: 16.6,
      Lc: 18.4,
      H: 4.14,
      tr: 7.05,
      k: 'tank',
    },
    tankB: {
      f: () => mkTank({ L: 15.3, Lc: 17.2, R: 1.47, cy: 2.58, bands: 1 }),
      L: 15.3,
      Lc: 17.2,
      H: 4.05,
      tr: 6.4,
      k: 'tank',
    },
    tankC: {
      f: () => mkTank({ L: 12.0, Lc: 13.9, R: 1.3, cy: 2.45, bands: 0 }),
      L: 12.0,
      Lc: 13.9,
      H: 3.75,
      tr: 4.75,
      k: 'tank',
    },
    well40: {
      f: () =>
        mkWell({
          Lc: 17.6,
          well: 12.6,
          boxes: [
            { L: 12.19, y: 0.36, H: 2.9, slot: 0 },
            { L: 12.19, y: 3.27, H: 2.9, slot: 1, flip: 1 },
          ],
        }),
      L: 17.0,
      Lc: 17.6,
      H: 6.17,
      tr: 7.15,
      k: 'stack',
      box: [
        [-6.1, 6.1, 0.36, 3.26],
        [-6.1, 6.1, 3.27, 6.17],
      ],
      sy: 0.3,
    },
    well53: {
      f: () =>
        mkWell({
          Lc: 21.8,
          well: 16.5,
          boxes: [
            { L: 16.15, y: 0.36, H: 2.9, slot: 0, smooth: 1, wide: 1 },
            { L: 16.15, y: 3.27, H: 2.9, slot: 1, smooth: 1, wide: 1 },
          ],
        }),
      L: 21.2,
      Lc: 21.8,
      H: 6.17,
      tr: 9.3,
      k: 'stack',
      box: [
        [-8.08, 8.08, 0.36, 3.26],
        [-8.08, 8.08, 3.27, 6.17],
      ],
      sy: 0.3,
      dom: 1,
    },
    wellMix: {
      f: () =>
        mkWell({
          Lc: 21.8,
          well: 16.5,
          boxes: [
            { L: 12.19, x: 0.5, y: 0.36, H: 2.59, slot: 0, flip: 1 },
            { L: 16.15, y: 2.96, H: 2.9, slot: 1, smooth: 1, wide: 1 },
          ],
        }),
      L: 21.2,
      Lc: 21.8,
      H: 5.86,
      tr: 9.3,
      k: 'stack',
      box: [
        [-5.6, 6.6, 0.36, 2.95],
        [-8.08, 8.08, 2.96, 5.86],
      ],
      sy: 0.3,
      dom: 2,
    },
    wellTwo: {
      f: () =>
        mkWell({
          Lc: 17.6,
          well: 12.6,
          boxes: [
            { L: 6.06, x: -3.07, y: 0.36, H: 2.59, slot: 0 },
            { L: 6.06, x: 3.07, y: 0.36, H: 2.59, slot: 0, flip: 1 },
            { L: 12.19, y: 2.96, H: 2.9, slot: 1, reefer: 1 },
          ],
        }),
      L: 17.0,
      Lc: 17.6,
      H: 5.86,
      tr: 7.15,
      k: 'stack',
      box: [
        [-6.1, -0.05, 0.36, 2.95],
        [0.05, 6.1, 0.36, 2.95],
        [-6.1, 6.1, 2.96, 5.86],
      ],
      sy: 0.3,
      reefer: 1,
    },
    wellLow: {
      f: () =>
        mkWell({ Lc: 17.6, well: 12.6, boxes: [{ L: 12.19, y: 0.36, H: 2.9, slot: 0, flip: 1 }] }),
      L: 17.0,
      Lc: 17.6,
      H: 3.26,
      tr: 7.15,
      k: 'stack',
      box: [[-6.1, 6.1, 0.36, 3.26]],
      sy: 0.3,
    },
    flatPipe: {
      f: () => mkFlat({ L: 18.3, Lc: 19.8, load: 'pipes', seed: 4, bulk: 1 }),
      L: 18.3,
      Lc: 19.8,
      H: 4.3,
      tr: 7.3,
      k: 'flat',
    },
    flatWrap: {
      f: () => mkFlat({ L: 18.3, Lc: 19.8, load: 'wrapped', seed: 5, bulk: 1 }),
      L: 18.3,
      Lc: 19.8,
      H: 4.3,
      tr: 7.3,
      k: 'flat',
      wrap: 1,
    },
    flatTarp: {
      f: () => mkFlat({ L: 18.0, Lc: 19.4, load: 'tarp', seed: 16 }),
      L: 18,
      Lc: 19.4,
      H: 4,
      tr: 7.0,
      k: 'flat',
    },
    flatTarp2: {
      f: () => mkFlat({ L: 26.4, Lc: 27.9, load: 'tarp', seed: 77, tint: [0.045, 0.045, 0.043] }),
      L: 26.4,
      Lc: 27.9,
      H: 4,
      tr: 10.3,
      k: 'flat',
    },
    flatXf: {
      f: () => mkFlat({ L: 16.6, Lc: 18, load: 'xfmr', seed: 8 }),
      L: 16.6,
      Lc: 18,
      H: 4.6,
      tr: 6.4,
      k: 'flat',
    },
    flatCoil: {
      f: () => mkFlat({ L: 15.2, Lc: 16.6, load: 'coils', seed: 12 }),
      L: 15.2,
      Lc: 16.6,
      H: 3.1,
      tr: 5.8,
      k: 'flat',
    },
    flatMach: {
      f: () => mkFlat({ L: 26.4, Lc: 27.9, load: 'machine', seed: 13 }),
      L: 26.4,
      Lc: 27.9,
      H: 4,
      tr: 10.3,
      k: 'flat',
    },
    flatBare: {
      f: () => mkFlat({ L: 18.3, Lc: 19.8, load: '', seed: 14 }),
      L: 18.3,
      Lc: 19.8,
      H: 1.3,
      tr: 7.3,
      k: 'flat',
    },
    rackA: {
      f: () => mkRack({ L: 27.3, Lc: 28.5, H: 5.78, pan: 20 }),
      L: 27.3,
      Lc: 28.5,
      H: 5.78,
      tr: 10.05,
      k: 'rack',
      wr: 0.36,
    },
    rackB: {
      f: () => mkRack({ L: 27.3, Lc: 28.5, H: 5.4, pan: 14 }),
      L: 27.3,
      Lc: 28.5,
      H: 5.4,
      tr: 10.05,
      k: 'rack',
      wr: 0.36,
    },
    loco: {
      f: () => mkLoco({ Lc: 22.3 }),
      L: 21.1,
      Lc: 22.3,
      H: 4.72,
      tr: 6.75,
      k: 'loco',
      wr: 0.53,
      ax: 3,
    },
  }
  /* ============================================================ LIVERIES — every car gets its own freshly painted side */
  const TW = 1536,
    TH = 384
  const FONTS = {
    g: '"Helvetica Neue",Arial,sans-serif',
    b: '"Arial Black","Helvetica Neue",Impact,sans-serif',
    c: '"Arial Narrow","Helvetica Neue Condensed",Arial,sans-serif',
    s: '"Rockwell","Clarendon","Georgia",serif',
  }
  const MARKS = [
    'ELWR',
    'NOWH',
    'MRDX',
    'TRNQ',
    'HLWX',
    'PRLN',
    'VSTX',
    'KRVX',
    'DUSX',
    'ONDR',
    'LNGR',
    'FARX',
    'WNTH',
    'OSWL',
    'ASHX',
    'NTDX',
  ]
  const ROADS = [
    'MERIDIAN & WESTERN',
    'PRAIRIE LINE',
    'NORTH FORK',
    'ASHLAND CENTRAL',
    'LAKE & PLAINS',
    'OSWALD VALLEY',
    'BLUE MESA',
    'TRI-RIVERS',
    'GREAT DIVIDE',
    'COLDWATER',
    'HOLLOW CREEK',
    'EASTERN SLOPE',
  ]
  const BOXCO = [
    'MERIDIA',
    'OSTLINE',
    'KORVANE',
    'NORDHAUL',
    'HALCYO',
    'ARGOSEA',
    'VANTERRA',
    'TIDEWAY',
    'SOLMARE',
    'KESTREL',
    'BRIGHTSEA',
    'OMNARA',
  ]
  const PAL = {
    box: [
      '#6b2f22',
      '#7a3a24',
      '#5a2a20',
      '#34506b',
      '#2c4a3a',
      '#8a7a52',
      '#a08c3c',
      '#4a4f55',
      '#6e7276',
      '#83452a',
      '#23405c',
      '#7c1f1c',
    ],
    chop: [
      '#9a9a94',
      '#a8a59a',
      '#8d8f8c',
      '#b4a886',
      '#7e8488',
      '#a99a74',
      '#5f6a70',
      '#8b5a3a',
      '#b0b2ae',
    ],
    open: ['#23211f', '#2e2a27', '#4a2a20', '#5c3324', '#3a3d3f', '#2a3038', '#6a3a26'],
    tank: ['#121212', '#161514', '#1b1b1c', '#0f1012', '#b9b8b0', '#c4c2ba', '#8f9290', '#a9a08a'],
    flat: ['#5a2a20', '#7a5a1c', '#3b3a38', '#6b2f22', '#7c6a2a'],
    rack: ['#8e9294', '#a0a3a3', '#7a5530', '#8a2f22', '#9a8c50', '#6f7a80'],
    box2: [
      '#8a2b1c',
      '#1f3f6b',
      '#2d5a45',
      '#a8501e',
      '#6b6e70',
      '#b0aea5',
      '#274a52',
      '#7a1f2a',
      '#c0bdb2',
      '#3a3f7a',
      '#93691f',
      '#174f63',
    ],
    dom: ['#c9c7be', '#d0cdc4', '#b8b9b6', '#1d3a63', '#8d2a20', '#c7822a'],
    loco: ['#1d2c3f', '#3a1d18', '#20382c', '#2b2b2d', '#4a3a18'],
  }
  function shadeHex(h, k) {
    const n = parseInt(h.slice(1), 16)
    return (
      'rgb(' +
      [n >> 16, (n >> 8) & 255, n & 255].map((v) => clamp(round(v * k), 0, 255)).join() +
      ')'
    )
  }
  const lum = (h) => {
    const c = lin(h)
    return c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11
  }

  function graffiti(g, x, y, w, h, R) {
    const P = R.pick([
      ['#d9d4cf', '#101014', '#8fb7c9', '#e8e8e8'],
      ['#c8412f', '#130d0d', '#e9b23a', '#f1ede2'],
      ['#5a3d8a', '#0f0b16', '#c55aa0', '#e9e2ee'],
      ['#2f8a63', '#0a120e', '#bfd650', '#edf2e4'],
      ['#2a62b0', '#0a0d18', '#6fc3d8', '#f0f3f6'],
      ['#d07a24', '#16100a', '#efd98a', '#ffffff'],
      ['#b9b9b9', '#0c0c0c', '#d6d6d6', '#ffffff'],
    ])
    const C = 'BCDFGKLMNPRSTVXZ',
      V = 'AEIOUY'
    let word = ''
    const n = clamp(round(w / (h * R.r(0.72, 1.0))), 3, 8)
    for (let i = 0; i < n; i++) word += (i & 1) ^ (R() < 0.18) ? R.pick([...V]) : R.pick([...C])
    const lw = w / n,
      L = [...word].map((ch, i) => ({
        ch,
        x: x + lw * (i + 0.5),
        y: y + h * 0.52 + R.r(-0.07, 0.07) * h,
        r: R.r(-0.2, 0.2),
        sx: R.r(1.05, 1.45),
        sy: R.r(0.95, 1.28),
        k: R.r(-0.32, 0.32),
      }))
    const each = (fn) => {
      for (const l of L) {
        g.save()
        g.translate(l.x, l.y)
        g.rotate(l.r)
        g.transform(1, 0, l.k, 1, 0, 0)
        g.scale((l.sx * lw) / (h * 0.8), l.sy)
        fn(l)
        g.restore()
      }
    }
    g.save()
    g.lineJoin = 'round'
    g.lineCap = 'round'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `900 ${h * 0.92}px ${FONTS.b}`
    g.globalAlpha = R.r(0.72, 0.95)
    if (R() < 0.6) {
      g.fillStyle = P[2]
      g.globalAlpha *= 0.75
      for (let i = 0; i < 14; i++) {
        g.beginPath()
        g.ellipse(
          x + w * R(),
          y + h * R.r(0.15, 0.9),
          lw * R.r(0.4, 0.8),
          h * R.r(0.22, 0.42),
          R() * 3,
          0,
          7,
        )
        g.fill()
      }
      g.globalAlpha /= 0.75
    }
    if (R() < 0.7) {
      g.strokeStyle = P[3]
      g.lineWidth = h * 0.3
      each((l) => g.strokeText(l.ch, 0, 0))
    }
    g.strokeStyle = P[1]
    g.lineWidth = h * 0.2
    each((l) => g.strokeText(l.ch, h * 0.025, h * 0.03))
    const gr = g.createLinearGradient(0, -h * 0.5, 0, h * 0.5)
    gr.addColorStop(0, P[2])
    gr.addColorStop(R.r(0.35, 0.65), P[0])
    gr.addColorStop(1, shadeHex(P[0], 0.55))
    each((l) => {
      g.fillStyle = g.strokeStyle = gr
      g.lineWidth = h * 0.085
      g.strokeText(l.ch, 0, 0)
      g.fillText(l.ch, 0, 0)
    })
    g.globalAlpha *= 0.8
    g.strokeStyle = P[3]
    g.lineWidth = h * 0.018
    each(() => {
      g.beginPath()
      g.moveTo(-h * 0.2, -h * 0.24)
      g.quadraticCurveTo(-h * 0.05, -h * 0.36, h * 0.12, -h * 0.3)
      g.stroke()
    })
    for (let i = 0; i < 5; i++) {
      g.fillStyle = P[1]
      g.fillRect(x + w * R(), y + h * R.r(0.8, 0.95), h * 0.018, h * R.r(0.05, 0.25))
    }
    g.restore()
  }
  function tag(g, x, y, s, R) {
    g.save()
    g.strokeStyle = R.pick(['#e8e6e0', '#0c0c0c', '#b8362a', '#cfd4d6', '#3a66a8'])
    g.lineWidth = max(1.2, s * 0.06)
    g.lineCap = g.lineJoin = 'round'
    g.globalAlpha = R.r(0.55, 0.9)
    g.translate(x, y)
    g.rotate(R.r(-0.15, 0.12))
    g.beginPath()
    let px = 0
    g.moveTo(0, 0)
    for (let i = 0; i < R.i(5, 9); i++) {
      const nx = px + s * R.r(0.1, 0.42)
      g.bezierCurveTo(
        px + s * R.r(-0.2, 0.4),
        R.r(-0.7, 0.7) * s,
        nx + s * R.r(-0.4, 0.2),
        R.r(-0.7, 0.7) * s,
        nx,
        R.r(-0.35, 0.35) * s,
      )
      px = nx
    }
    g.stroke()
    if (R() < 0.5) {
      g.beginPath()
      g.moveTo(-s * 0.1, s * 0.4)
      g.quadraticCurveTo(px * 0.5, s * R.r(0.2, 0.6), px + s * 0.2, s * 0.3)
      g.stroke()
    }
    g.restore()
  }

  function paintSide(g, car) {
    const R = RNG(car.seed * 7919 + 13),
      c = car.def,
      hl = c.L / 2,
      y0 = c.sy ?? 0.4,
      y1 = c.H,
      sx = TW / c.L,
      sy = TH / (y1 - y0),
      X = (x) => (x + hl) * sx,
      Y = (y) => (y1 - y) * sy
    const A = car.colA,
      B = car.colB
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalAlpha = 1
    g.globalCompositeOperation = 'source-over'
    g.clearRect(0, 0, TW, TH)
    /* text sized in metres; sx and sy differ so squash back to true proportion */
    const T = (s, x, y, h, o = {}) => {
      g.save()
      g.translate(X(x), Y(y))
      g.scale((sx / sy) * (o.w || 1), 1)
      g.font = `${o.b || 700} ${h * 1.38 * sy}px ${FONTS[o.f || 'g']}`
      g.textAlign = o.a || 'left'
      g.textBaseline = 'alphabetic'
      g.globalAlpha = o.o ?? car.fade
      g.fillStyle = o.c || '#ddd'
      g.fillText(s, 0, 0)
      g.restore()
    }
    const fillR = (a, b, c0, d, col, al = 1) => {
      g.globalAlpha = al
      g.fillStyle = col
      g.fillRect(X(a), Y(d), (b - a) * sx, (d - c0) * sy)
      g.globalAlpha = 1
    }
    const data = (x, y, col, k = 1) => {
      T(car.mark, x, y + 0.62 * k, 0.25 * k, { c: col })
      T(car.num, x, y + 0.27 * k, 0.25 * k, { c: col })
      const w = R.i(480, 720) * 100
      T('LD LMT  ' + (286000 - w) + ' LB', x, y + 0.1 * k, 0.085 * k, { c: col, b: 600 })
      T('LT WT   ' + w, x, y - 0.03 * k, 0.085 * k, { c: col, b: 600 })
      T('CAPY ' + R.i(4100, 6300) + ' CU FT', x, y - 0.16 * k, 0.075 * k, { c: col, b: 600 })
    }
    const stencil = (x, y) => {
      fillR(x, x + 0.62, y, y + 0.4, '#0a0a0a', 0.9)
      for (let i = 0; i < 4; i++)
        T('COTS ' + R.i(10, 99) + '-' + R.i(100, 999), x + 0.04, y + 0.3 - 0.09 * i, 0.05, {
          c: '#cfcfcf',
          b: 600,
          o: 0.8,
        })
      if (R() < 0.6) fillR(x + 0.7, x + 0.86, y, y + 0.42, '#141414', 0.9)
    }
    const patch = () => {
      for (let i = 0; i < R.i(0, 4); i++) {
        const a = R.r(-hl, hl - 1.5),
          b = R.r(y0 + 0.4, y1 - 1)
        fillR(
          a,
          a + R.r(0.6, 2.6),
          b,
          b + R.r(0.3, 1.1),
          shadeHex(A, R.r(0.72, 1.3)),
          R.r(0.35, 0.8),
        )
      }
    }
    const herald = (x, y, s, col) => {
      g.save()
      g.globalAlpha = car.fade * 0.95
      g.translate(X(x), Y(y))
      g.scale(sx, sy)
      g.strokeStyle = g.fillStyle = col
      g.lineWidth = s * 0.09
      const k = car.seed % 5
      g.beginPath()
      if (k === 0) g.arc(0, 0, s * 0.5, 0, 7)
      else if (k === 1) {
        g.moveTo(0, -s * 0.6)
        g.lineTo(s * 0.55, 0)
        g.lineTo(0, s * 0.6)
        g.lineTo(-s * 0.55, 0)
        g.closePath()
      } else if (k === 2) g.rect(-s * 0.6, -s * 0.4, s * 1.2, s * 0.8)
      else if (k === 3) {
        g.moveTo(-s * 0.5, -s * 0.45)
        g.lineTo(s * 0.5, -s * 0.45)
        g.quadraticCurveTo(s * 0.55, s * 0.3, 0, s * 0.6)
        g.quadraticCurveTo(-s * 0.55, s * 0.3, -s * 0.5, -s * 0.45)
      } else {
        g.moveTo(-s * 0.7, s * 0.35)
        g.lineTo(-s * 0.1, -s * 0.45)
        g.lineTo(s * 0.2, s * 0.02)
        g.lineTo(s * 0.34, -s * 0.18)
        g.lineTo(s * 0.7, s * 0.35)
        g.closePath()
      }
      g.stroke()
      if (k === 4) g.fill()
      g.restore()
      if (k < 4)
        T(
          car.road
            .split(/[ &-]+/)
            .map((w) => w[0])
            .join('')
            .slice(0, 3),
          x,
          y - s * 0.15,
          s * 0.32,
          { a: 'center', c: col, f: 'b', b: 900 },
        )
    }
    const ink = lum(A) > 0.18 ? '#17181a' : R.pick(['#d8d5cb', '#e4e2da', '#cfc79e'])
    if (c.k === 'box' || c.k === 'chop' || c.k === 'open' || c.k === 'rack' || c.k === 'tank') {
      g.fillStyle = A
      g.fillRect(0, 0, TW, TH)
      for (let x = -hl; x < hl; x += R.r(0.9, 1.6)) {
        fillR(x, x + 1.3, y0, y1, R() < 0.5 ? '#000' : '#fff', R.r(0, 0.055))
      }
      if (c.k !== 'tank') patch()
    }
    if (c.k === 'box') {
      const st = car.style
      if (st === 1) fillR(-hl, hl, y1 - 1.15, y1 - 0.72, shadeHex(car.accent, 1), 0.8)
      if (st === 2) fillR(-hl, hl, y0, y0 + 1.35, shadeHex(car.accent, 0.9), 0.8)
      data(-hl + 0.95, 2.62, ink)
      const nm = car.road
      if (st === 3) {
        T(nm.split(' ')[0], -hl + 1.0, 3.55, 0.62, { c: ink, f: 'b', b: 900 })
      } else {
        T(nm, hl - 0.55, 3.62, 0.3, { a: 'right', c: ink, f: R.pick(['g', 's', 'b']) })
      }
      herald(hl - 1.7, 2.75, 1.05, ink)
      stencil(hl - 1.7, 1.32)
    } else if (c.k === 'chop') {
      data(-hl + 2.1, 2.35, ink, 1.05)
      if (car.style < 3)
        T(car.road, 0.6, 3.25, R.r(0.36, 0.58), { a: 'center', c: ink, f: R.pick(['g', 's', 'b']) })
      else
        T(car.mark.slice(0, 2), 1.4, 2.5, 1.15, {
          a: 'center',
          c: R() < 0.5 ? car.accent : ink,
          f: 'b',
          b: 900,
        })
      herald(hl - 3.0, 2.7, 0.95, R() < 0.5 ? car.accent : ink)
      stencil(hl - 2.9, 1.5)
    } else if (c.k === 'open') {
      if (car.gon) {
        data(-hl + 0.8, 1.75, ink, 0.9)
        T(car.road, 0.4, 1.95, 0.34, { a: 'center', c: ink })
      } else {
        data(-hl + 2.4, 2.35, ink)
        T(car.mark.slice(0, 3), 1.2, 2.35, 0.72, { a: 'center', c: ink, f: 'b', b: 900 })
      }
      if (car.style === 1) fillR(hl - 1.6, hl, y0, y1, car.accent, 0.75)
    } else if (c.k === 'tank') {
      data(-hl + 1.5, 2.62, ink, 0.92)
      if (car.style < 2)
        T(
          R.pick(['CARGILD', 'NORVANE', 'AMERITANK', 'PENTEC', 'HOLLIS', 'BRENNAN']),
          hl * 0.42,
          2.92,
          0.48,
          { a: 'center', c: ink, f: 'b', b: 900 },
        )
      T(
        R.pick([
          'NON-ODORIZED',
          'CORN SYRUP',
          'INHIBITED',
          'FERTILIZER SOLN',
          'ETHANOL',
          'ASPHALT',
          'VEGETABLE OIL',
        ]),
        hl - 1.4,
        2.35,
        0.13,
        { a: 'right', c: ink, b: 600 },
      )
      stencil(hl - 2.6, 1.9)
      /* spill staining below the manway */ for (let i = 0; i < R.i(6, 16); i++) {
        const x = R.r(-0.75, 0.75)
        g.globalAlpha = R.r(0.15, 0.5)
        g.fillStyle = lum(A) > 0.18 ? '#1a1410' : '#4a4238'
        g.fillRect(X(x), 0, R.r(0.03, 0.16) * sx, TH * R.r(0.25, 1))
      }
      g.globalAlpha = 1
      g.save()
      g.translate(X(-1.5), Y(2.3))
      g.scale(sx, sy)
      g.rotate(PI / 4)
      g.fillStyle = R.pick(['#b8261c', '#d2d0c8', '#c9671a'])
      g.fillRect(-0.14, -0.14, 0.28, 0.28)
      g.restore()
    } else if (c.k === 'rack') {
      T(car.road, -hl + 2.2, 4.35, 0.4, { c: ink, f: 'b', b: 900 })
      data(-hl + 1.0, 1.55, ink, 0.8)
      fillR(-hl, hl, y0, 1.17, B, 1)
    } else if (c.k === 'loco') {
      g.fillStyle = A
      g.fillRect(0, 0, TW, TH)
      const a = car.accent
      if (car.style & 1) {
        g.fillStyle = a
        g.beginPath()
        g.moveTo(0, Y(2.35))
        g.lineTo(X(-3.4), Y(2.35))
        g.lineTo(X(-2.2), Y(3.0))
        g.lineTo(TW, Y(3.0))
        g.lineTo(TW, Y(2.62))
        g.lineTo(X(-1.9), Y(2.62))
        g.lineTo(X(-3.1), Y(1.95))
        g.lineTo(0, Y(1.95))
        g.fill()
      } else {
        fillR(-hl, hl, y0, 2.05, a, 1)
        fillR(-hl, hl, 2.12, 2.18, '#d8d5cb', 0.8)
      }
      T(car.road, 1.4, 3.32, 0.52, { a: 'center', c: '#dcd8cc', f: 'b', b: 900, o: 0.85 })
      T(car.num.slice(0, 4), -6.25, 2.55, 0.42, {
        a: 'center',
        c: '#dcd8cc',
        f: 'b',
        b: 900,
        o: 0.9,
      })
    } else if (c.k === 'flat') {
      const ik = lum(B) > 0.18 ? '#17181a' : '#d8d5cb'
      T(car.mark + ' ' + car.num, -hl + 2.0, 0.9, 0.16, { c: ik })
      T(car.road, 0, 0.72, 0.22, { a: 'center', c: ik })
      if (c.wrap) {
        fillR(-hl, hl, 1.2, y1, '#b9bab6', 1)
        const nm = R.pick(['TALLPINE', 'NORTHWOOD', 'CEDAR FALLS', 'STILLWATER']),
          cl = R.pick(['#1f4a34', '#27405e', '#6a2a20'])
        const w = (2 * hl - 0.7) / 4
        for (let i = 0; i < 4; i++)
          for (let k = 0; k < 2; k++) {
            const x = -hl + 0.35 + i * w,
              y = 1.26 + k * 1.18
            for (let q = 0; q < 3; q++)
              T(nm, x + 0.3 + q * 1.4, y + 0.25 + (q & 1) * 0.42, 0.19, {
                c: cl,
                f: 'b',
                b: 900,
                o: 0.7,
              })
            fillR(x + w - 0.35, x + w - 0.1, y, y + 1.08, '#55544e', R.r(0, 0.5))
          }
      }
    } else if (c.k === 'stack') {
      const ik = lum(B) > 0.18 ? '#17181a' : '#d8d5cb'
      T(car.mark + ' ' + car.num, -hl + 3.4, 0.7, 0.18, { c: ik })
      c.box.forEach((b, i) => {
        const top = i === c.box.length - 1 && c.box.length > 1
        const cc = top ? B : A
        fillR(b[0] - 0.06, b[1] + 0.06, b[2], b[3], cc, 1)
        const ik2 =
          lum(cc) > 0.18 ? R.pick(['#1d3a63', '#8d2a20', '#1b1c1e', '#1f4a34']) : '#dad7cd'
        const L = b[1] - b[0],
          nm = R.pick(BOXCO)
        const hgt = b[3] - b[2]
        for (let k = 0; k < 3; k++) {
          const a = R.r(b[0], b[1] - 1)
          fillR(
            a,
            a + R.r(0.3, 1.4),
            b[2] + R() * 1.5,
            b[2] + 1.5 + R(),
            shadeHex(cc, R.r(0.8, 1.15)),
            0.4,
          )
        }
        if (L > 8) {
          if (c.dom && L > 15) {
            T(nm, b[0] + L * 0.5, b[2] + hgt * 0.42, 0.72, { a: 'center', c: ik2, f: 'b', b: 900 })
            fillR(b[0], b[1], b[2] + 0.34, b[2] + 0.42, ik2, 0.6)
          } else
            T(
              nm,
              b[0] + L * (R() < 0.5 ? 0.5 : 0.36),
              b[2] + hgt * R.r(0.36, 0.52),
              R.r(0.55, 0.95),
              { a: 'center', c: ik2, f: R.pick(['b', 'g']), b: 900 },
            )
        } else
          T(nm.slice(0, 5), (b[0] + b[1]) / 2, b[2] + hgt * 0.42, 0.62, {
            a: 'center',
            c: ik2,
            f: 'b',
            b: 900,
          })
        const id = nm.slice(0, 3) + 'U ' + R.i(100000, 999999) + ' ' + R.i(0, 9)
        T(id, b[1] - 0.25, b[3] - 0.42, 0.12, { a: 'right', c: ik2 })
        T('45G1', b[1] - 0.25, b[3] - 0.6, 0.1, { a: 'right', c: ik2 })
        if (R() < 0.18) tag(g, X(R.r(b[0] + 0.5, b[1] - 3)), Y(b[2] + 1), 0.8 * sy, R)
      })
    }
    /* graffiti mostly lands at arm's reach on box, hopper and rack sides */
    const gp =
      { box: 0.46, chop: 0.4, open: 0.16, tank: 0.12, rack: 0.22, loco: 0, flat: 0, stack: 0 }[
        c.k
      ] || 0
    if (R() < gp) {
      const w = R.r(3.2, min(8.5, 2 * hl - 4)),
        h = min(R.r(1.0, 2.1), y1 - 1.9),
        x = R.r(-hl + 1.2, hl - 1.2 - w)
      {
        g.save()
        g.scale(sx / sy, 1)
        graffiti(g, (X(x) * sy) / sx, Y((c.k === 'tank' ? 1.9 : 1.35) + h), w * sy, h * sy, R)
        g.restore()
      }
      if (R() < 0.35) {
        const w2 = R.r(2, 3.5)
        g.save()
        g.scale(sx / sy, 1)
        graffiti(
          g,
          (X(x > 0 ? -hl + 0.8 : hl - w2 - 0.8) * sy) / sx,
          Y(1.35 + 1.1),
          w2 * sy,
          1.1 * sy,
          R,
        )
        g.restore()
      }
    }
    if (R() < gp * 1.3)
      for (let i = 0; i < R.i(1, 4); i++)
        tag(g, X(R.r(-hl + 1, hl - 2.5)), Y(R.r(1.5, 2.3)), R.r(0.35, 0.8) * sy, R)
    /* hard water runs from every seam */
    g.globalCompositeOperation = 'source-atop'
    for (let i = 0; i < 70; i++) {
      const x = R() * TW,
        y = R() < 0.6 ? 0 : R() * TH * 0.6,
        h = TH * R.r(0.1, 0.7),
        gd = g.createLinearGradient(0, y, 0, y + h),
        k = R() < 0.35 ? '70,34,14' : '8,7,6',
        al = R.r(0.05, 0.3)
      gd.addColorStop(0, `rgba(${k},${al})`)
      gd.addColorStop(1, `rgba(${k},0)`)
      g.fillStyle = gd
      g.fillRect(x, y, R.r(1.5, 9), h)
    }
    g.globalCompositeOperation = 'source-over'
  }

  /* ============================================================ CONSIST — a manifest that is composed as it arrives and never ends */
  function Consist(seed) {
    const R = RNG(seed)
    let block = [],
      since = 0,
      next = R.i(9, 18),
      last = '',
      lastDef = '',
      serial = 1
    const kinds = { box: 19, tank: 17, chop: 18, open: 12, stack: 17, flat: 12, rack: 8 }
    const pool = {
      box: { boxPost: 5, boxPlug: 3, boxCube: 4, boxOld: 2 },
      chop: { hopPost: 5, hopPlast: 3, hopRound: 4, hopCement: 2 },
      open: { coal: 4, coalB: 2, coalE: 2, gon: 4 },
      tank: { tankA: 5, tankB: 4, tankC: 2 },
      stack: { well40: 5, well53: 4, wellMix: 3, wellTwo: 2, wellLow: 2 },
      flat: {
        flatPipe: 3,
        flatWrap: 3,
        flatTarp: 3,
        flatTarp2: 2,
        flatXf: 1.4,
        flatCoil: 2.2,
        flatMach: 2,
        flatBare: 1.4,
      },
      rack: { rackA: 3, rackB: 3 },
    }
    function compose() {
      let k
      do k = R.weighted(kinds)
      while (k === last)
      last = k
      const n = {
        box: R.i(1, 4),
        tank: R.i(1, 5),
        chop: R.i(1, 4),
        open: R.i(1, 4),
        stack: R.i(1, 4),
        flat: R.i(1, 2),
        rack: R.i(1, 3),
      }[k]
      const unit = R() < 0.35 && k !== 'flat' && k !== 'box' ? R.weighted(pool[k]) : null,
        livery = unit ? R.pick(PAL[k] || PAL.box2) : null,
        mk = unit ? R.pick(MARKS) : null
      for (let i = 0; i < n; i++) {
        let d = unit || R.weighted(pool[k])
        if (k === 'flat' && d === lastDef) d = R.weighted(pool[k])
        lastDef = d
        block.push({ d, livery, mk })
      }
    }
    return () => {
      since++
      let e
      if (since > next) {
        since = 0
        next = R.i(24, 58)
        const n = R() < 0.55 ? 1 : 2,
          l = R.pick(PAL.loco),
          a = R.pick(['#c9962e', '#b8b6ad', '#a8321f', '#d0671e']),
          rd = R.pick(ROADS)
        for (let i = 0; i < n; i++) block.unshift({ d: 'loco', livery: l, acc: a, rd })
      }
      if (!block.length) compose()
      e = block.shift()
      const def = CATALOG[e.d],
        k = def.k,
        car = { id: serial++, key: e.d, def, seed: R.i(1, 1e6) }
      const P = PAL[k === 'stack' ? (def.dom ? 'dom' : 'box2') : k]
      car.colA = k === 'stack' ? R.pick(def.dom === 2 ? PAL.box2 : P) : e.livery || R.pick(P)
      car.colB =
        k === 'stack'
          ? R.pick(def.reefer ? ['#c9c7be', '#d0cdc4'] : P)
          : k === 'tank'
            ? lum(car.colA) > 0.18
              ? '#77756e'
              : '#1a1a1a'
            : k === 'flat'
              ? R.pick(PAL.flat)
              : k === 'rack'
                ? R.pick(['#5a2a20', '#7a5a1c', '#3b3a38'])
                : k === 'loco'
                  ? '#1a1a1b'
                  : shadeH(car.colA, 0.8)
      car.mark = e.mk || R.pick(MARKS)
      car.num = '' + R.i(2100, 98999) * (R() < 0.4 ? 10 : 1)
      car.road = e.rd || R.pick(ROADS)
      car.accent =
        e.acc || R.pick(['#a8321f', '#c9962e', '#2a5a8a', '#2d6a48', '#c9c7be', '#d0671e'])
      car.style = R.i(0, 4)
      car.fade = R.r(0.45, 0.92)
      car.gon = e.d === 'gon'
      car.dirt = clamp(
        R.r(0.25, 0.95) * (k === 'loco' ? 0.55 : k === 'stack' ? 0.62 : 1),
        0.12,
        0.95,
      )
      car.rust = clamp(
        pow(R(), 1.35) *
          (k === 'open'
            ? 1.15
            : k === 'tank'
              ? 0.55
              : k === 'rack'
                ? 0.7
                : k === 'loco'
                  ? 0.25
                  : k === 'stack'
                    ? 0.42
                    : 0.95),
        0,
        1,
      )
      car.retro = R() < 0.62 ? [0.95, 0.72, 0.16] : [0.86, 0.88, 0.9]
      car.loaded = k === 'open' ? e.d !== 'coalE' : R() < 0.72
      car.soft = R.r(0.85, 1.2)
      return car
    }
  }
  function shadeH(h, k) {
    const n = parseInt(h.slice(1), 16)
    return (
      '#' +
      [n >> 16, (n >> 8) & 255, n & 255]
        .map((v) =>
          clamp(round(v * k), 0, 255)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    )
  }
  /* ============================================================ PLACE */
  const CAM = {
    p: [-6.5, 1.95, 12.6],
    yaw: (39 * PI) / 180,
    pitch: (-0.6 * PI) / 180,
    vfov: (41 * PI) / 180,
  }
  const MAST = [5.15, 4.55],
    FARM = [-5.15, -4.55],
    LAMP0 = [17.2, 9.4, 8.4],
    LAMP1 = [4.3, 9.0, -25]

  function noiseTex() {
    const n = 512,
      d = new Uint8Array(n * n * 4),
      R = RNG(4711)
    const layer = (per, oct, gain) => {
      const out = new Float32Array(n * n)
      let amp = 1,
        p = per
      for (let o = 0; o < oct; o++) {
        const g = new Float32Array(p * p)
        for (let i = 0; i < g.length; i++) g[i] = R()
        for (let y = 0; y < n; y++) {
          const v = (y / n) * p,
            y0 = v | 0,
            fy = v - y0,
            sy = fy * fy * (3 - 2 * fy),
            a = y0 * p,
            b = ((y0 + 1) % p) * p
          for (let x = 0; x < n; x++) {
            const u = (x / n) * p,
              x0 = u | 0,
              fx = u - x0,
              sx = fx * fx * (3 - 2 * fx),
              x1 = (x0 + 1) % p
            out[y * n + x] +=
              amp * lerp(lerp(g[a + x0], g[a + x1], sx), lerp(g[b + x0], g[b + x1], sx), sy)
          }
        }
        amp *= gain
        p *= 2
      }
      let lo = 9,
        hi = -9
      for (const v of out) {
        lo = min(lo, v)
        hi = max(hi, v)
      }
      for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo)
      return out
    }
    const L = [layer(4, 6, 0.55), layer(8, 6, 0.62), layer(6, 4, 0.45), layer(16, 4, 0.6)]
    for (let i = 0; i < n * n; i++) for (let c = 0; c < 4; c++) d[i * 4 + c] = L[c][i] * 255
    return tex(n, n, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, {
      data: d,
      wrap: gl.REPEAT,
      mip: 1,
      aniso: 8,
    })
  }
  /* crushed stone: tileable cellular relief, xy = slope, z = height, w = per-stone tone */
  function gravelTex() {
    const n = 512,
      c = 26,
      R = RNG(99),
      px = new Float32Array(c * c),
      py = new Float32Array(c * c),
      id = new Float32Array(c * c),
      tx = new Float32Array(c * c),
      ty = new Float32Array(c * c),
      H = new Float32Array(n * n),
      I = new Float32Array(n * n)
    for (let i = 0; i < c * c; i++) {
      px[i] = R()
      py[i] = R()
      id[i] = R()
      tx[i] = R() - 0.5
      ty[i] = R() - 0.5
    }
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = (x / n) * c,
          v = (y / n) * c,
          cx = u | 0,
          cy = v | 0
        let f1 = 9,
          f2 = 9,
          b = 0,
          bx = 0,
          by = 0
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const q = ((cy + j + c) % c) * c + ((cx + i + c) % c),
              dx = cx + i + px[q] - u,
              dy = cy + j + py[q] - v,
              d = abs(dx) * 0.35 + abs(dy) * 0.35 + hypot(dx, dy) * 0.65
            if (d < f1) {
              f2 = f1
              f1 = d
              b = q
              bx = dx
              by = dy
            } else if (d < f2) f2 = d
          }
        const e = smooth(0, 0.28, f2 - f1)
        H[y * n + x] = e * (0.72 + 0.5 * (bx * tx[b] + by * ty[b]) + 0.28 * id[b])
        I[y * n + x] = id[b]
      }
    const d = new Uint8Array(n * n * 4)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = y * n + x,
          gx = H[y * n + ((x + 1) % n)] - H[y * n + ((x + n - 1) % n)],
          gy = H[((y + 1) % n) * n + x] - H[((y + n - 1) % n) * n + x]
        d[i * 4] = clamp(0.5 - gx * 2.2, 0, 1) * 255
        d[i * 4 + 1] = clamp(0.5 - gy * 2.2, 0, 1) * 255
        d[i * 4 + 2] = clamp(H[i], 0, 1) * 255
        d[i * 4 + 3] = I[i] * 255
      }
    return tex(n, n, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, {
      data: d,
      wrap: gl.REPEAT,
      mip: 1,
      aniso: 8,
    })
  }
  /* paint and tar on the road: r=white, g=yellow, b=tar */
  function roadTex() {
    const c = document.createElement('canvas')
    c.width = 768
    c.height = 4096
    const g = c.getContext('2d'),
      R = RNG(31),
      X = (x) => (x + 6) * 64,
      Y = (z) => (z + 40) * 64
    g.fillStyle = '#000'
    g.fillRect(0, 0, 768, 4096)
    g.globalCompositeOperation = 'lighter'
    g.fillStyle = '#f00'
    for (const s of [-1, 1]) {
      g.fillRect(X(s * 3.42) - 3.5, 0, 7, Y(-2.6))
      g.fillRect(X(s * 3.42) - 3.5, Y(2.6), 7, 4096)
    }
    g.fillRect(X(0.35), Y(7.15), 3.0 * 64, 0.6 * 64)
    g.fillRect(X(-3.35), Y(-7.75), 3.0 * 64, 0.6 * 64)
    g.fillStyle = '#0f0'
    for (const s of [-1, 1]) {
      g.fillRect(X(s * 0.13) - 3.2, 0, 6.4, Y(-6.2))
      g.fillRect(X(s * 0.13) - 3.2, Y(6.2), 6.4, 4096)
    }
    g.save()
    g.translate(X(1.85), Y(15.5))
    g.strokeStyle = '#f00'
    g.lineWidth = 0.32 * 64
    g.beginPath()
    g.moveTo(-1.3 * 64, -3 * 64)
    g.lineTo(1.3 * 64, 3 * 64)
    g.moveTo(1.3 * 64, -3 * 64)
    g.lineTo(-1.3 * 64, 3 * 64)
    g.stroke()
    g.restore()
    g.strokeStyle = '#00f'
    g.lineCap = 'round'
    g.lineJoin = 'round'
    const snake = (x, z, a, n, w) => {
      g.lineWidth = w
      g.beginPath()
      g.moveTo(X(x), Y(z))
      for (let i = 0; i < n; i++) {
        a += R.r(-0.45, 0.45)
        x += cos(a) * 0.28
        z += sin(a) * 0.28
        g.lineTo(X(x), Y(z))
      }
      g.stroke()
    }
    for (let i = 0; i < 34; i++) {
      const t = R() < 0.5
      snake(
        R.r(-3.6, 3.6),
        R.r(-38, 23),
        t ? R.r(-0.3, 0.3) : PI / 2 + R.r(-0.3, 0.3),
        R.i(8, 30),
        R.r(2.5, 6),
      )
    }
    for (let i = 0; i < 70; i++)
      snake(R.r(-3.6, 3.6), R.r(-38, 23), R() * 6, R.i(4, 12), R.r(0.8, 1.8))
    g.fillStyle = 'rgba(0,0,255,.45)'
    g.fillRect(X(0.5), Y(3.0), 2.2 * 64, 1.5 * 64)
    g.fillRect(X(-3.1), Y(9.0), 1.7 * 64, 3.1 * 64)
    g.fillStyle = 'rgba(0,0,255,.6)'
    g.fillRect(X(-4), Y(2.03), 8 * 64, 0.28 * 64)
    g.fillRect(X(-4), Y(-2.31), 8 * 64, 0.28 * 64)
    return tex(768, 4096, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, { src: c, mip: 1, aniso: 16 })
  }

  /* tileable-ish smooth value noise for the terrain itself */
  const vn = (() => {
    const R = RNG(8),
      g = [...Array(4096)].map(() => R())
    const at = (x, y) => g[((x & 63) << 6) | (y & 63)]
    return (x, y) => {
      const x0 = floor(x),
        y0 = floor(y),
        fx = x - x0,
        fy = y - y0,
        a = fx * fx * (3 - 2 * fx),
        b = fy * fy * (3 - 2 * fy)
      return lerp(
        lerp(at(x0, y0), at(x0 + 1, y0), a),
        lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), a),
        b,
      )
    }
  })()
  function groundH(x, z) {
    const az = abs(z),
      ax = abs(x),
      n =
        vn(x * 0.35, z * 0.35) * 0.6 + vn(x * 1.3 + 9, z * 1.3) * 0.25 + vn(x * 4, z * 4 + 3) * 0.1
    let f =
      -0.62 -
      0.3 * smooth(6.5, 4.5, az) * smooth(3, 4.5, az) +
      0.42 * smooth(5.5, 10, az) +
      (n - 0.45) * 0.42
    if (z < -22) f += (-22 - z) * 0.012
    const b = -0.15 - smooth(1.75, 3.9, az) * 0.62
    let h = lerp(b, f, smooth(3.1, 4.6, az))
    const sh = -0.02 - 0.16 * smooth(3.8, 5.6, ax) + (n - 0.45) * 0.05
    h = lerp(sh, h, smooth(4.9, 7.6, ax))
    if (ax < 3.95) h = 0
    else if (ax < 4.7) h = lerp(0, h, smooth(3.95, 4.7, ax))
    if (ax < 4.68 && az < 2.03) h = 0
    return h
  }
  function groundMesh() {
    const xs = [],
      zs = []
    for (let x = -46; x < -9; x += 1.1) xs.push(x)
    for (let x = -9; x < 14; x += 0.17) xs.push(x)
    for (let x = 14; x < 34; x += 0.42) xs.push(x)
    for (let x = 34; x < 130; x += 2.4) xs.push(x)
    for (let z = -120; z < -26; z += 3.4) zs.push(z)
    for (let z = -26; z < -6; z += 0.6) zs.push(z)
    for (let z = -6; z < 13.4; z += 0.15) zs.push(z)
    for (const v of [-4.69, -4.6, 4.6, 4.69, -3.95, 3.95]) xs.push(v)
    xs.sort((a, b) => a - b)
    const nx = xs.length,
      nz = zs.length,
      V = new Float32Array(nx * nz * 6)
    let k = 0
    for (const z of zs)
      for (const x of xs) {
        const h = groundH(x, z),
          e = 0.12,
          n = norm([
            groundH(x - e, z) - groundH(x + e, z),
            2 * e,
            groundH(x, z - e) - groundH(x, z + e),
          ])
        V[k++] = x
        V[k++] = h
        V[k++] = z
        V[k++] = n[0]
        V[k++] = n[1]
        V[k++] = n[2]
      }
    const I = new Uint32Array((nx - 1) * (nz - 1) * 6)
    k = 0
    for (let j = 0; j < nz - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i
        I[k++] = a
        I[k++] = a + 1
        I[k++] = a + nx + 1
        I[k++] = a
        I[k++] = a + nx + 1
        I[k++] = a + nx
      }
    const va = gl.createVertexArray()
    gl.bindVertexArray(va)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, V, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW)
    gl.bindVertexArray(null)
    return { va, n: I.length }
  }

  /* sign faces, sampled through explicit uvs */
  function signTex() {
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = 512
    const g = c.getContext('2d')
    g.fillStyle = '#c9c9c4'
    g.fillRect(0, 0, 1024, 256)
    g.fillStyle = '#0b0b0b'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `800 92px ${FONTS.g}`
    g.fillText('RAILROAD', 512, 66, 900)
    g.fillText('CROSSING', 512, 194, 900)
    g.strokeStyle = '#0b0b0b'
    g.lineWidth = 5
    g.strokeRect(8, 8, 1008, 112)
    g.strokeRect(8, 136, 1008, 112)
    g.fillStyle = '#16357a'
    g.fillRect(0, 256, 380, 256)
    g.fillStyle = '#e6e6e6'
    g.font = `700 34px ${FONTS.g}`
    g.fillText('REPORT PROBLEM', 190, 300)
    g.font = `700 27px ${FONTS.g}`
    g.fillText('CROSSING 000 000E', 190, 350)
    g.font = `600 22px ${FONTS.g}`
    g.fillText('ELSEWHERE SUBDIVISION', 190, 395)
    g.fillText('MP 214.6', 190, 430)
    g.fillStyle = '#a9a9a3'
    g.fillRect(400, 256, 300, 256)
    g.fillStyle = '#101010'
    g.font = `700 44px ${FONTS.g}`
    g.fillText('MP 214.6', 550, 340)
    g.font = `600 26px ${FONTS.g}`
    g.fillText('COUNTY RD 9', 550, 395)
    return tex(1024, 512, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, { src: c, mip: 1, aniso: 8 })
  }

  /* one complete signal mast, built facing +z and swung toward the approach */
  function signal(m, x, z, yaw) {
    m.x = { x, y: 0, z, yaw }
    m.set({ c: [0.09, 0.088, 0.082], r: 0.9 }).box(-0.42, 0.42, -0.25, 0.1, -0.42, 0.42)
    m.set(S.galv)
      .cyl([0, 0.1, 0], [0, 0.34, 0], 0.17, 0.11, 12)
      .cyl([0, 0.2, 0], [0, 4.25, 0], 0.058, 0.055, 12)
      .cyl([0, 4.25, 0], [0, 4.32, 0], 0.075, 0.03, 10)
    /* crossbuck */ for (const [a, v] of [
      [0.44, 0],
      [-0.44, 0.25],
    ]) {
      const c = cos(a),
        s = sin(a),
        L = 0.63,
        W = 0.115,
        zz = 0.085 + v * 0.05,
        P = (u, w) => [u * c - w * s, 3.78 + u * s + w * c, zz]
      m.set({ c: [0.55, 0.55, 0.53], r: 0.35, d: 0.5, s: 1 }).quad(
        P(-L, -W),
        P(L, -W),
        P(L, W),
        P(-L, W),
        [
          [0, v + 0.24],
          [1, v + 0.24],
          [1, v + 0.005],
          [0, v + 0.005],
        ],
      )
      m.set(S.galv)
      m.quad(P(-L, -W), P(L, -W), P(L, W), P(-L, W))
      for (let q = m.k - 4; q < m.k; q++) m.P[q * 3 + 2] -= 0.006
    }
    m.set({ c: [0.5, 0.5, 0.48], r: 0.35, d: 0.5, s: 1 }).quad(
      [-0.24, 1.62, 0.07],
      [0.24, 1.62, 0.07],
      [0.24, 1.92, 0.07],
      [-0.24, 1.92, 0.07],
      [
        [0, 1],
        [0.371, 1],
        [0.371, 0.5],
        [0, 0.5],
      ],
    )
    /* bell */ m.set(S.galv)
      .cyl([0, 4.32, 0], [0, 4.42, 0], 0.05, 0.05, 8)
      .lathe(
        [
          [-0.06, 0.001],
          [-0.055, 0.09],
          [-0.01, 0.15],
          [0.045, 0.165],
          [0.05, 0.15],
        ],
        0,
        4.46,
        0.06,
        'z',
        18,
      )
    m.set(S.galv)
      .cyl([-0.78, 2.62, 0], [0.78, 2.62, 0], 0.03, 0.03, 8)
      .box(-0.1, 0.1, 2.52, 2.74, -0.09, 0.09)
    for (const s of [-1, 1])
      for (const f of [1, -1]) {
        const cx = s * 0.7,
          cy = 2.62
        m.set(S.black)
          .cyl([cx, cy, f * 0.13], [cx, cy, f * 0.15], 0.31, 0.31, 26)
          .cyl([cx, cy, f * 0.03], [cx, cy, f * 0.13], 0.15, 0.17, 14)
        m.set({ c: [1, 0.045, 0.012], r: 0.2, s: s < 0 ? 4 : 5 }).cyl(
          [cx, cy, f * 0.15],
          [cx, cy, f * 0.172],
          0.152,
          0.15,
          24,
        )
        m.set(S.black)
        const hd = []
        for (let i = 0; i <= 12; i++) {
          const a = lerp(-0.25, PI + 0.25, i / 12)
          hd.push([cx + cos(a) * 0.175, cy + sin(a) * 0.175])
        }
        for (let i = 0; i < 12; i++) {
          const k = (j, l) => [hd[j][0], hd[j][1], f * l]
          const len = (j) => 0.15 + 0.27 * smooth(-0.3, 0.9, sin(lerp(-0.25, PI + 0.25, j / 12)))
          m.quad(k(i, 0.15), k(i + 1, 0.15), k(i + 1, len(i + 1)), k(i, len(i)))
        }
      }
    /* gate mechanism */ m.x = { x, y: 0, z, yaw: 0 }
    m.set({ c: [0.2, 0.205, 0.21], r: 0.5, mt: 0.4 })
      .box(-0.24, 0.24, 0.72, 1.34, -0.62, -0.1)
      .box(-0.27, 0.27, 1.34, 1.38, -0.65, -0.07)
    m.set(S.galv).cyl([0, 1.08, -0.72], [0, 1.08, 0.34], 0.045, 0.045, 10)
    m.x = null
  }
  function gateArm() {
    const m = new MB()
    m.set(S.cast)
      .beam([0.05, 0], [-0.75 * -1, 0.02], 0.2, 0.24, 0.3)
      .beam([0.05, 0], [1.35, 0.03], 0.13, -0.02, 0.02)
      .box(1.05, 1.62, -0.22, 0.24, -0.09, 0.09)
    for (let i = 0; i < 13; i++) {
      const a = -0.1 - i * 0.4,
        b = a - 0.4,
        w = lerp(0.066, 0.04, i / 12)
      m.set({ c: i & 1 ? [0.55, 0.55, 0.52] : [0.45, 0.02, 0.014], r: 0.32, s: 1 }).box(
        b,
        a,
        -w,
        w,
        -0.018,
        0.018,
      )
    }
    for (const [x, s] of [
      [-5.05, 6],
      [-3.05, 4],
      [-1.35, 5],
    ]) {
      m.set(S.black).box(x - 0.05, x + 0.05, 0.05, 0.12, -0.05, 0.05)
      m.set({ c: [1, 0.04, 0.012], r: 0.2, s }).cyl(
        [x, 0.12, -0.055],
        [x, 0.12, 0.055],
        0.052,
        0.052,
        12,
      )
    }
    return m.build()
  }

  function pole(m, x, z, H, arms = 1, yaw = 0) {
    m.x = { x, y: 0, z, yaw }
    const g = groundH(x, z) - 0.3
    m.set({ c: [0.06, 0.044, 0.032], r: 0.92 }).cyl([0, g, 0], [0.04, H, 0], 0.17, 0.115, 10)
    for (let k = 0; k < arms; k++) {
      const y = H - 0.35 - k * 0.95
      m.box(-0.055, 0.055, y - 0.06, y + 0.06, -1.25, 1.25).beam(
        [0, y - 0.65],
        [0, y - 0.05],
        0.03,
        -0.02,
        0.02,
      )
      m.set({ c: [0.16, 0.17, 0.18], r: 0.18 })
      for (const q of [-1.12, -0.62, 0.62, 1.12])
        m.cyl([0, y + 0.06, q], [0, y + 0.22, q], 0.045, 0.032, 8)
      m.set({ c: [0.06, 0.044, 0.032], r: 0.92 })
    }
    m.x = null
  }
  function wire(m, a, b, sag) {
    const p = []
    for (let i = 0; i <= 16; i++) {
      const t = i / 16
      p.push([
        lerp(a[0], b[0], t),
        lerp(a[1], b[1], t) - sag * 4 * t * (1 - t),
        lerp(a[2], b[2], t),
      ])
    }
    m.set({ c: [0.01, 0.01, 0.01], r: 1 }).tube(p, 0.011, 3)
  }

  function staticMesh() {
    const m = new MB(),
      R = RNG(17)
    /* running rails, tie plates and ties */
    const RP = [
      [-0.07, -0.172],
      [0.07, -0.172],
      [0.07, -0.16],
      [0.012, -0.14],
      [0.009, -0.05],
      [0.036, -0.034],
      [0.036, -0.006],
      [0.026, 0.004],
      [-0.026, 0.004],
      [-0.036, -0.006],
      [-0.036, -0.034],
      [-0.009, -0.05],
      [-0.012, -0.14],
      [-0.07, -0.16],
    ]
    for (const s of [-1, 1]) {
      const zc = s * 0.753
      for (const [a, b] of [
        [-60, -4.68],
        [4.68, 140],
      ]) {
        m.set({ c: [0.075, 0.036, 0.02], r: 0.8 }).prism(
          RP.map((p) => [p[0] + zc, p[1]]),
          a,
          b,
          'x',
        )
        m.set({ c: [0.5, 0.48, 0.46], r: 0.2, mt: 1 }).quad(
          [a, 0.0052, zc + 0.027],
          [b, 0.0052, zc + 0.027],
          [b, 0.0052, zc - 0.027],
          [a, 0.0052, zc - 0.027],
        )
      }
      for (const j of [-5.35, 7.6]) {
        m.set(S.rust).box(j - 0.32, j + 0.32, -0.13, -0.045, zc + s * 0.012, zc + s * 0.04)
      }
    }
    for (let x = -40; x < 70; x += 0.52) {
      if (abs(x) < 4.95) continue
      const j = R.r(-0.03, 0.03),
        w = R.r(0.1, 0.12)
      m.set({ c: [0.05 * R.r(0.7, 1.3), 0.04 * R.r(0.8, 1.2), 0.03], r: 0.93 }).box(
        x - w,
        x + w,
        -0.33,
        -0.165 + R.r(-0.006, 0.006),
        -1.3 + j,
        1.3 + j,
      )
      m.set(S.rust)
      for (const s of [-1, 1])
        m.box(x - 0.09, x + 0.09, -0.168, -0.152, s * 0.753 - 0.17, s * 0.753 + 0.17)
    }
    signal(m, MAST[0], MAST[1], -0.4, 1)
    signal(m, FARM[0], FARM[1], PI - 0.12, 1)
    /* relay bungalow */ {
      const x = 12.6,
        z = 5.2,
        y = groundH(x, z) + 0.02
      m.set({ c: [0.085, 0.083, 0.078], r: 0.9 }).box(
        x - 1.15,
        x + 1.15,
        y - 0.4,
        y + 0.14,
        z - 0.85,
        z + 0.85,
      )
      m.set({ c: [0.3, 0.31, 0.32], r: 0.38, mt: 0.55 })
        .box(x - 1.0, x + 1.0, y + 0.14, y + 2.32, z - 0.7, z + 0.7)
        .prism(
          [
            [-0.8, y + 2.3],
            [0.8, y + 2.3],
            [0.72, y + 2.42],
            [0, y + 2.6],
            [-0.72, y + 2.42],
          ].map((p) => [p[0] + z, p[1]]),
          x - 1.1,
          x + 1.1,
          'x',
        )
      m.box(x - 0.52, x + 0.4, y + 0.22, y + 2.16, z + 0.7, z + 0.725)
      m.set(S.black)
        .box(x + 0.24, x + 0.32, y + 1.05, y + 1.24, z + 0.725, z + 0.77)
        .box(x - 0.3, x + 0.16, y + 1.7, y + 1.95, z + 0.725, z + 0.735)
      for (const q of [-0.62, -0.14, 0.34])
        m.set(S.galv).box(x - 1.0, x - 1.012, y + 0.2, y + 2.28, z + q, z + q + 0.02)
      m.set({ c: [0.5, 0.5, 0.48], r: 0.4, d: 0.5 }).quad(
        [x + 0.5, y + 1.55, z + 0.73],
        [x + 0.92, y + 1.55, z + 0.73],
        [x + 0.92, y + 1.9, z + 0.73],
        [x + 0.5, y + 1.9, z + 0.73],
        [
          [0.391, 1],
          [0.684, 1],
          [0.684, 0.5],
          [0.391, 0.5],
        ],
      )
      m.set(S.galv).cyl([x + 1.1, y, z - 0.4], [x + 1.1, y + 3.1, z - 0.4], 0.03, 0.03, 8)
    }
    /* pole line, service drop, wires */ const pz = -9.4,
      PX = [-27, 13.2, 52, 92]
    for (const x of PX) pole(m, x, pz, 10.4, 2)
    for (let i = 0; i < 3; i++)
      for (const k of [0, 1])
        for (const q of [-1.12, -0.62, 0.62, 1.12])
          wire(
            m,
            [PX[i], 10.28 - k * 0.95, pz + q],
            [PX[i + 1], 10.28 - k * 0.95, pz + q],
            0.75 + 0.12 * k + 0.06 * q,
          )
    pole(m, 17.4, 10.2, 9.8, 1, PI / 2)
    for (const q of [-0.62, 0.62]) wire(m, [13.2, 9.3, pz + q], [17.4 + q, 9.6, 10.2], 0.42)
    m.set(S.galv).tube(
      [
        [17.4, 9.0, 10.2],
        [17.35, 9.45, 9.6],
        [17.2, 9.5, 8.6],
      ],
      0.035,
      6,
    )
    /* the streetlight on the far side */ {
      m.set(S.galv)
        .cyl([5.4, -0.6, -25], [5.4, 8.8, -25], 0.1, 0.07, 10)
        .tube(
          [
            [5.4, 8.6, -25],
            [5.1, 9.05, -25],
            [4.3, 9.12, -25],
          ],
          0.035,
          6,
        )
        .box(3.95, 4.55, 9.04, 9.16, -25.13, -24.87)
      m.set({ c: [1, 0.97, 0.86], r: 0.3, s: 3 })
      const n0 = m.k
      m.box(4.0, 4.5, 8.98, 9.04, -25.1, -24.9)
      m.lampFrom = n0
    }
    /* roadside clutter: delineators, old fence, culvert marker */ for (const [x, z] of [
      [4.35, -13],
      [4.4, -20],
      [-4.3, -16],
    ]) {
      m.set({ c: [0.3, 0.3, 0.28], r: 0.6 }).box(x - 0.04, x + 0.04, -0.2, 1.0, z - 0.01, z + 0.01)
      m.set({ c: [0.6, 0.6, 0.55], r: 0.3, s: 1 }).box(
        x - 0.035,
        x + 0.035,
        0.82,
        0.94,
        z + 0.011,
        z + 0.014,
      )
    }
    for (let x = 9; x < 70; x += 2.7) {
      const z = -13.5 + sin(x) * 0.1,
        y = groundH(x, z)
      m.set({ c: [0.07, 0.055, 0.042], r: 0.95 }).cyl(
        [x, y - 0.2, z],
        [x + R.r(-0.06, 0.06), y + 1.2, z + R.r(-0.05, 0.05)],
        0.055,
        0.045,
        6,
      )
    }
    for (const y of [0.35, 0.75, 1.05])
      m.set(S.galv).tube(
        [
          [9, groundH(9, -13.5) + y, -13.5],
          [70, groundH(70, -13.5) + y, -13.5],
        ],
        0.006,
        3,
      )
    return m.build()
  }

  /* a car waiting on the far side: mostly only ever seen as headlights strobing through the train */
  function mkCar() {
    const m = new MB(),
      w = 0.92
    const lo = [
        [-2.35, 0.34],
        [2.3, 0.34],
        [2.36, 0.62],
        [2.28, 0.86],
        [1.35, 1.02],
        [-1.9, 1.05],
        [-2.36, 0.95],
      ],
      hi = [
        [1.3, 1.0],
        [0.45, 1.58],
        [-1.35, 1.66],
        [-2.0, 1.05],
      ]
    const P = { c: [0.05, 0.055, 0.065], r: 0.22 }
    m.set(P)
      .prism(lo, -w, w, 'x')
      .prism(hi, -w * 0.86, w * 0.86, 'x')
    m.set({ c: [0.006, 0.007, 0.008], r: 0.05 })
      .quad([-0.7, 1.04, 1.285], [0.7, 1.04, 1.285], [0.64, 1.54, 0.5], [-0.64, 1.54, 0.5])
      .box(-0.8, 0.8, 1.08, 1.5, -1.3, 0.42)
    m.set(S.rubber)
    for (const s of [-1, 1])
      for (const z of [-1.42, 1.45]) m.cyl([s * 0.7, 0.33, z], [s * 0.93, 0.33, z], 0.33, 0.33, 18)
    m.set({ c: [1, 0.95, 0.84], r: 0.1, s: 4 })
    for (const s of [-1, 1]) m.cyl([s * 0.66, 0.72, 2.3], [s * 0.66, 0.72, 2.345], 0.105, 0.105, 14)
    m.set({ c: [1, 0.35, 0.04], r: 0.2, s: 6 })
    for (const s of [-1, 1]) m.box(s * 0.84, s * 0.9, 0.66, 0.74, 2.15, 2.31)
    m.set({ c: [1, 0.03, 0.01], r: 0.2, s: 5 })
    for (const s of [-1, 1]) m.box(s * 0.6, s * 0.86, 0.78, 0.88, -2.375, -2.34)
    return m.build()
  }

  /* winter trees drawn branch by branch */
  function treeAtlas() {
    const c = document.createElement('canvas')
    c.width = 2048
    c.height = 512
    const g = c.getContext('2d'),
      R = RNG(202)
    const br = (x, y, a, l, w, d) => {
      const x2 = x + cos(a) * l,
        y2 = y + sin(a) * l,
        v = (60 + R() * 90) | 0
      g.strokeStyle = `rgb(${v},${(v * 0.95) | 0},${(v * 0.88) | 0})`
      g.lineWidth = max(w, 0.55)
      g.beginPath()
      g.moveTo(x, y)
      g.quadraticCurveTo(
        (x + x2) / 2 + R.r(-0.08, 0.08) * l,
        (y + y2) / 2 + R.r(-0.08, 0.08) * l,
        x2,
        y2,
      )
      g.stroke()
      if (d <= 0 || l < 3) return
      const n = d > 5 ? 2 : R.i(2, 3)
      for (let i = 0; i < n; i++)
        br(x2, y2, a + R.r(-0.62, 0.62) - 0.04 * sign(cos(a)), l * R.r(0.66, 0.88), w * 0.64, d - 1)
      if (R() < 0.55)
        br(
          lerp(x, x2, 0.6),
          lerp(y, y2, 0.6),
          a + (R() < 0.5 ? -1 : 1) * R.r(0.5, 1),
          l * 0.6,
          w * 0.45,
          d - 2,
        )
    }
    g.lineCap = 'round'
    const cell = (i, f) => {
      g.save()
      g.beginPath()
      g.rect(i * 512 + 2, 0, 508, 512)
      g.clip()
      f(i * 512)
      g.restore()
    }
    cell(0, (o) => br(o + 256, 512, -PI / 2, 92, 15, 9))
    cell(1, (o) => {
      br(o + 236, 512, -PI / 2 - 0.12, 80, 12, 8)
      br(o + 280, 512, -PI / 2 + 0.2, 70, 9, 8)
    })
    cell(2, (o) => {
      const lean = R.r(-10, 10),
        px = (y) => o + 256 + lean * (1 - (y - 10) / 500)
      g.strokeStyle = '#3b332c'
      g.lineWidth = 6
      g.beginPath()
      g.moveTo(px(512), 512)
      g.lineTo(px(12), 12)
      g.stroke()
      /* tiers of drooping boughs, each hung with ragged foliage; some are missing */
      for (let y = 20; y < 470; y += R.r(5, 10)) {
        const t = (y - 12) / 470,
          side = [0.55 + 0.45 * vn(y * 0.05, 1), 0.55 + 0.45 * vn(y * 0.05, 9)]
        for (const k of [0, 1]) {
          if (R() < 0.13) continue
          const s = k ? 1 : -1,
            l = max(5, 158 * pow(t, 0.9) * side[k] * R.r(0.6, 1.12)),
            dr = l * R.r(0.12, 0.42),
            x0 = px(y),
            q = (u) => [x0 + s * l * u, y + dr * u * u - l * 0.1 * sin(u * PI) * (1 - t)]
          g.strokeStyle = '#4a4138'
          g.lineWidth = 1.3
          g.beginPath()
          g.moveTo(x0, y)
          for (let u = 0.2; u <= 1; u += 0.2) g.lineTo(...q(u))
          g.stroke()
          for (let i = 0; i < l * 0.85; i++) {
            const u = pow(R(), 0.75),
              [a1, b1] = q(u),
              v = (26 + R() * R() * 120) | 0,
              h = R.r(3, 13) * (1.1 - u * 0.55) * (0.5 + 0.7 * t)
            g.strokeStyle = `rgba(${v},${v},${(v * 0.92) | 0},.9)`
            g.lineWidth = R.r(0.8, 2.2)
            g.beginPath()
            g.moveTo(a1, b1 - 1)
            g.quadraticCurveTo(a1 + s * R.r(-1, 3), b1 + h * 0.5, a1 + s * R.r(-3, 5), b1 + h)
            g.stroke()
          }
        }
      }
    })
    cell(3, (o) => {
      for (let k = 0; k < 46; k++)
        br(o + R.r(120, 392), 512, -PI / 2 + R.r(-0.75, 0.75), R.r(48, 92), R.r(1.6, 3.6), 4)
      for (let k = 0; k < 900; k++) {
        const x = R.r(60, 452),
          h = 300 * (1 - pow(abs(x - 256) / 210, 2))
        if (h < 0) continue
        const v = (40 + R() * 90) | 0
        g.fillStyle = `rgb(${v},${v},${(v * 0.8) | 0})`
        g.beginPath()
        g.ellipse(o + x, 512 - R() * h, R.r(1.5, 5), R.r(1, 3), R() * 3, 0, 7)
        g.fill()
      }
    })
    return tex(2048, 512, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, { src: c, mip: 1, aniso: 4 })
  }
  function treeCards() {
    const R = RNG(77),
      V = [],
      put = (x, z, h, k, w = h) => {
        const y = groundH(x, z) - 0.25,
          a = atan2(CAM.p[0] - x, CAM.p[2] - z) + R.r(-0.35, 0.35),
          dx = (cos(a) * w) / 2,
          dz = (-sin(a) * w) / 2,
          s = R(),
          f = R() < 0.5,
          u0 = (k + (f ? 0.996 : 0.004)) / 4,
          u1 = (k + (f ? 0.004 : 0.996)) / 4
        const q = [
          [x - dx, y, z - dz, u0, 1],
          [x + dx, y, z + dz, u1, 1],
          [x + dx, y + h, z + dz, u1, 0.004],
          [x - dx, y + h, z - dz, u0, 0.004],
        ]
        for (const i of [0, 1, 2, 0, 2, 3]) V.push(...q[i], s)
      }
    const L = []
    for (let i = 0; i < 64; i++) {
      const x = R.r(-40, 95)
      if (abs(x) < 9) continue
      L.push([x, R.r(-34, -17), R.r(7, 13.5), R.pick([0, 1, 1, 0, 2])])
    }
    for (let i = 0; i < 90; i++) {
      L.push([R.r(-60, 150), R.r(-95, -42), R.r(9, 17), R.pick([0, 1, 2, 2])])
    }
    for (let i = 0; i < 70; i++) {
      const x = R.r(-24, 60)
      if (abs(x) < 6.5) continue
      L.push([x, R.r(-16, -7), R.r(1.1, 3.2), 3])
    }
    for (let i = 0; i < 16; i++) L.push([R.r(19, 60), R.r(5.5, 9), R.r(1.3, 3.4), 3])
    for (let i = 0; i < 9; i++) L.push([R.r(27, 70), R.r(8, 16), R.r(6, 11), R.pick([0, 1])])
    L.sort(
      (a, b) => hypot(b[0] - CAM.p[0], b[1] - CAM.p[2]) - hypot(a[0] - CAM.p[0], a[1] - CAM.p[2]),
    )
    for (const t of L)
      put(
        t[0],
        t[1],
        t[2],
        t[3],
        t[3] === 3 ? t[2] * 1.7 : t[2] * (t[3] === 2 ? R.r(0.62, 1.12) : R.r(0.85, 1.25)),
      )
    const va = gl.createVertexArray()
    gl.bindVertexArray(va)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW)
    for (const [l, s, o] of [
      [0, 3, 0],
      [1, 2, 12],
      [2, 1, 20],
    ]) {
      gl.enableVertexAttribArray(l)
      gl.vertexAttribPointer(l, s, gl.FLOAT, false, 24, o)
    }
    gl.bindVertexArray(null)
    return { va, n: V.length / 6 }
  }

  function grass() {
    const R = RNG(55),
      B = []
    for (let i = 0; i < 8; i++) {
      const a = R() * 6.28,
        d = R() * 0.12,
        bx = cos(a) * d,
        bz = sin(a) * d,
        h = R.r(0.45, 1),
        w = R.r(0.004, 0.0085),
        l = R.r(0.1, 0.55) * h,
        c = cos(a + R.r(-0.5, 0.5)),
        s = sin(a),
        p = (t) => [bx + c * l * t * t, h * t * (1 - 0.22 * t * l), bz + s * l * t * t]
      const S3 = [0, 0.55, 1],
        pt = S3.map(p),
        W = [1, 0.72, 0]
      for (let k = 0; k < 2; k++) {
        const t0 = S3[k],
          t1 = S3[k + 1],
          q = (j, e, t) => [pt[j][0] - s * w * W[j] * e, pt[j][1], pt[j][2] + c * w * W[j] * e, t]
        const a0 = q(k, -1, t0),
          b0 = q(k, 1, t0),
          a1 = q(k + 1, -1, t1),
          b1 = q(k + 1, 1, t1)
        if (k) B.push(...a0, ...b0, ...a1)
        else B.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1)
      }
    }
    const I = []
    let n = 0
    for (let t = 0; t < 60000 && n < 4300; t++) {
      const d = 1.6 + pow(R(), 1.7) * 27,
        a = CAM.yaw + R.r(-0.82, 0.82),
        x = CAM.p[0] + sin(a) * d,
        z = CAM.p[2] - cos(a) * d
      const ax = abs(x),
        az = abs(z)
      if (ax < 4.25 + R() * 1.7 || az < 3.3 + R() * 1.2) continue
      if (hypot(x - MAST[0], z - MAST[1]) < 0.75 || (abs(x - 12.6) < 1.3 && abs(z - 5.2) < 1))
        continue
      const den = vn(x * 0.7 + 3, z * 0.7)
      if (R() > den * 1.5) continue
      const edge = smooth(4.2, 7.5, ax) * smooth(3.3, 6, az)
      const h = R.r(0.16, 0.4) * (0.45 + 0.8 * edge) * (R() < 0.05 ? 2.1 : 1) * (0.6 + 0.9 * den)
      I.push(
        x,
        groundH(x, z) - 0.02,
        z,
        max(0.35, h * 1.6) * 1.0,
        R() * 6.28,
        (h * 2.0) / max(0.35, h * 1.6),
        R() * 0.75 + 0.25 * den,
        0,
      )
      n++
    }
    const va = gl.createVertexArray()
    gl.bindVertexArray(va)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(B), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(I), gl.STATIC_DRAW)
    for (const [l, o] of [
      [1, 0],
      [2, 16],
    ]) {
      gl.enableVertexAttribArray(l)
      gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, o)
      gl.vertexAttribDivisor(l, 1)
    }
    gl.bindVertexArray(null)
    return { va, n: B.length / 4, c: n }
  }
  function rainVA(N) {
    const R = RNG(3),
      I = new Float32Array(N * 4)
    for (let i = 0; i < I.length; i++) I[i] = R()
    for (let i = 0; i < N; i++) I[i * 4 + 3] = (i + 0.5) / N
    const va = gl.createVertexArray()
    gl.bindVertexArray(va)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, 0, 1, 0, 1, 1, -1, 0, 1, 1, -1, 1]),
      gl.STATIC_DRAW,
    )
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, I, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0)
    gl.vertexAttribDivisor(1, 1)
    gl.bindVertexArray(null)
    return { va, n: N }
  }
  /* ============================================================ SOUND — driven by the simulated axles, not by loops */
  function Sound() {
    const C = new (window.AudioContext || window.webkitAudioContext)(),
      sr = C.sampleRate
    const master = C.createGain()
    master.gain.value = 0
    const lim = C.createDynamicsCompressor()
    lim.threshold.value = -14
    lim.ratio.value = 5
    lim.attack.value = 0.004
    lim.release.value = 0.22
    master.connect(lim).connect(C.destination)
    const rnd = RNG((performance.now() * 1000) | 0 || 7)
    const noise = (sec, kind) => {
      const n = floor(sec * sr),
        b = C.createBuffer(1, n, sr),
        d = b.getChannelData(0)
      let a = 0,
        p0 = 0,
        p1 = 0,
        p2 = 0
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1
        if (kind === 'brown') {
          a = (a + 0.02 * w) / 1.02
          d[i] = a * 3.4
        } else if (kind === 'pink') {
          p0 = 0.99765 * p0 + w * 0.099046
          p1 = 0.963 * p1 + w * 0.2965164
          p2 = 0.57 * p2 + w * 1.0526913
          d[i] = (p0 + p1 + p2 + w * 0.1848) * 0.16
        } else d[i] = w
      }
      const f = min(n >> 3, sr >> 1)
      for (let i = 0; i < f; i++) {
        const t = i / f
        d[i] = d[i] * sqrt(t) + d[n - f + i] * sqrt(1 - t)
      }
      const o = C.createBuffer(1, n - f, sr)
      o.copyToChannel(d.subarray(0, n - f), 0)
      return o
    }
    const B = {
      brown: noise(23.7, 'brown'),
      pink: noise(17.3, 'pink'),
      white: noise(11.9, 'white'),
    }
    const ir = C.createBuffer(2, (sr * 1.9) | 0, sr)
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c)
      let l = 0
      for (let i = 0; i < d.length; i++) {
        const t = i / d.length
        l += (Math.random() * 2 - 1 - l) * (0.55 - 0.42 * t)
        d[i] = l * pow(1 - t, 3.2) * (i < sr * 0.012 ? 0 : 1)
      }
    }
    const rev = C.createConvolver()
    rev.buffer = ir
    const rg = C.createGain()
    rg.gain.value = 0.55
    rev.connect(rg).connect(master)
    const F = (t, f, q = 1) => {
        const b = C.createBiquadFilter()
        b.type = t
        b.frequency.value = f
        b.Q.value = q
        return b
      },
      G = (v) => {
        const g = C.createGain()
        g.gain.value = v
        return g
      },
      Pn = (v) => {
        const p = C.createStereoPanner()
        p.pan.value = v
        return p
      }
    const bed = (buf, rate, chain, out) => {
      const s = C.createBufferSource()
      s.buffer = buf
      s.loop = true
      s.playbackRate.value = rate
      let n = s
      for (const c of chain) {
        n.connect(c)
        n = c
      }
      n.connect(out)
      s.start(0, rnd() * buf.duration)
      return s
    }
    const sub_ = G(0),
      rumb = G(0),
      roll = G(0),
      rollP = Pn(0),
      hiss = G(0),
      rain = G(0),
      eng = G(0),
      engP = Pn(0),
      wind = G(0.02)
    for (const g of [sub_, rumb, hiss, rain, wind]) g.connect(master)
    roll.connect(rollP).connect(master)
    rollP.connect(rev)
    eng.connect(engP).connect(master)
    const lp = F('lowpass', 70, 0.6),
      bp = F('bandpass', 145, 0.8),
      rf = F('bandpass', 620, 0.55)
    bed(B.brown, 1, [lp], sub_)
    bed(B.brown, 0.83, [bp], rumb)
    bed(B.pink, 1, [rf], roll)
    bed(B.white, 0.9, [F('bandpass', 4300, 0.5)], hiss)
    bed(B.white, 1, [F('highpass', 1500, 0.4), F('lowpass', 8200, 0.4)], rain)
    bed(B.pink, 0.6, [F('lowpass', 330, 0.4)], wind)
    {
      const o1 = C.createOscillator(),
        o2 = C.createOscillator(),
        l = C.createOscillator(),
        lg = G(0.35),
        eg = G(0.6)
      o1.type = 'sawtooth'
      o1.frequency.value = 33.5
      o2.type = 'square'
      o2.frequency.value = 50.3
      l.frequency.value = 8.4
      l.connect(lg).connect(eg.gain)
      const f = F('lowpass', 190, 1.1)
      o1.connect(f)
      o2.connect(f)
      f.connect(eg).connect(eng)
      bed(B.brown, 1.4, [F('bandpass', 95, 1.2), G(1.6)], eg)
      for (const o of [o1, o2, l]) o.start()
    }
    const burst = (t, buf, f, q, g, dec, pan, wet = 0.5) => {
      const s = C.createBufferSource()
      s.buffer = buf
      s.playbackRate.value = rnd.r(0.8, 1.2)
      const b = F('bandpass', f, q),
        e = G(0),
        p = Pn(pan)
      e.gain.setValueAtTime(g, t)
      e.gain.exponentialRampToValueAtTime(0.0004, t + dec)
      s.connect(b).connect(e).connect(p)
      p.connect(master)
      if (wet) {
        const w = G(wet)
        p.connect(w).connect(rev)
      }
      s.start(t, rnd() * (buf.duration - 1), dec + 0.05)
    }
    const ping = (t, f, g, dec, out) => {
      const o = C.createOscillator(),
        e = G(0)
      o.frequency.value = f
      e.gain.setValueAtTime(0, t)
      e.gain.linearRampToValueAtTime(g, t + 0.0015)
      e.gain.exponentialRampToValueAtTime(0.0002, t + dec)
      o.connect(e).connect(out)
      o.start(t)
      o.stop(t + dec + 0.02)
    }
    const bellOut = G(0.46),
      bellP = Pn(0.42),
      bellLP = F('lowpass', 5200, 0.3)
    bellOut.connect(bellLP).connect(bellP).connect(master)
    {
      const w = G(0.45)
      bellP.connect(w).connect(rev)
    }
    let bellT = C.currentTime + 0.3,
      clankT = C.currentTime + 4,
      squealT = C.currentTime + 12,
      on = false
    const api = {
      ctx: C,
      out: lim,
      get on() {
        return on
      },
      toggle() {
        on = !on
        C.resume()
        master.gain.cancelScheduledValues(C.currentTime)
        master.gain.setTargetAtTime(on ? 0.85 : 0, C.currentTime, on ? 0.7 : 0.18)
        return on
      },
      /* one wheelset over one rail joint */
      axle(pan, near, v, heavy) {
        if (!on) return
        const t = C.currentTime + rnd() * 0.004,
          g = near * (0.6 + 1.15 * min(v / 11, 1)) * rnd.r(0.75, 1.15) * (heavy ? 1 : 0.78)
        burst(t, B.brown, rnd.r(78, 105), 1.6, g * 2.0, 0.17, pan * 0.6, 0.3)
        burst(t, B.white, rnd.r(340, 520) * (heavy ? 0.9 : 1.15), 2.2, g * 0.42, 0.075, pan, 0.5)
        burst(t + 0.002, B.white, rnd.r(1500, 2600), 3, g * 0.11, 0.05, pan, 0.6)
      },
      clank(k = 1) {
        if (!on) return
        const t = C.currentTime + 0.02,
          p = Pn(rnd.r(-0.8, 0.8)),
          g = G(rnd.r(0.03, 0.085) * k)
        g.connect(p).connect(master)
        const w = G(1.1)
        p.connect(w).connect(rev)
        const f = rnd.r(230, 620)
        for (const r of [1, 1.58, 2.27, 2.91, 3.83, 5.12, 6.4])
          ping(
            t + rnd() * 0.004,
            f * r * rnd.r(0.985, 1.015),
            rnd.r(0.3, 1) / sqrt(r),
            rnd.r(0.18, 0.95) / pow(r, 0.35),
            g,
          )
        burst(t, B.white, 1200, 0.8, 0.1 * k, 0.04, 0, 0.8)
        if (rnd() < 0.4) setTimeout(() => api.clank(k * 0.5), rnd.r(110, 420))
      },
      squeal() {
        const t = C.currentTime + 0.05,
          d = rnd.r(1.6, 4.6),
          f = rnd.r(1900, 3100),
          g = G(0),
          p = Pn(rnd.r(-0.6, 0.7))
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime(rnd.r(0.006, 0.017), t + d * 0.35)
        g.gain.linearRampToValueAtTime(0, t + d)
        g.connect(p).connect(master)
        p.connect(rev)
        for (const r of [1, 1.006, 1.997]) {
          const o = C.createOscillator()
          o.frequency.setValueAtTime(f * r, t)
          o.frequency.linearRampToValueAtTime(f * r * rnd.r(0.975, 1.02), t + d)
          const e = G(r > 1.5 ? 0.25 : 0.6)
          o.connect(e).connect(g)
          o.start(t)
          o.stop(t + d + 0.05)
        }
      },
      update(s) {
        const t = C.currentTime,
          q = (p, v, k = 0.12) => p.setTargetAtTime(v, t, k)
        if (!on) return
        const v = min(s.v / 12, 1.3)
        q(sub_.gain, (0.2 + 0.46 * s.mass) * v * 0.8)
        q(rumb.gain, (0.1 + 0.36 * s.near) * v)
        q(roll.gain, (0.05 + 0.62 * s.near) * v * v, 0.06)
        q(rollP.pan, clamp(s.pan, -0.8, 0.8))
        q(rf.frequency, 380 + 430 * v)
        q(hiss.gain, (0.004 + 0.022 * s.near) * v, 0.08)
        q(rain.gain, s.rain * 0.085, 0.8)
        q(eng.gain, s.loco * 0.5, 0.25)
        q(engP.pan, clamp(s.locoPan, -0.9, 0.9))
        q(wind.gain, 0.02 + 0.02 * s.gust, 1)
        /* mechanical bell: near-even strikes, never two alike */
        while (bellT < t + 0.25) {
          if (bellT < t) bellT = t + 0.02
          const a = rnd.r(0.72, 1)
          for (const [r, g, d] of [
            [1, 0.55, 0.62],
            [2.02, 0.42, 0.4],
            [2.74, 0.6, 0.5],
            [3.93, 0.3, 0.24],
            [5.41, 0.2, 0.15],
            [7.1, 0.1, 0.08],
          ])
            ping(
              bellT,
              711 * r * (1 + rnd.r(-0.0012, 0.0012)),
              g * a * rnd.r(0.8, 1.1) * 0.34,
              d * rnd.r(0.85, 1.1),
              bellOut,
            )
          burst(bellT, B.white, 3300, 1.4, 0.012 * a, 0.012, 0.42, 0)
          bellT += 0.318 + rnd.r(-0.009, 0.009)
        }
        if (t > clankT) {
          api.clank(rnd.r(0.6, 1.15))
          clankT = t + rnd.r(3.5, 17) * (s.acc > 0.03 ? 0.45 : 1)
        }
        if (t > squealT) {
          if (s.v < 11) api.squeal(s.v)
          squealT = t + rnd.r(14, 60)
        }
      },
    }
    return api
  }
  /* ============================================================ MAIN */
  const qs = new URLSearchParams(location.search)
  const K = {
    exp: 6.6,
    I0: 112,
    I1: 150,
    lamp: 14,
    head: 46,
    fog: 0.0072,
    led: 0.62,
    q: 0.024,
    shutter: 1 / 38,
    fps: 30,
  }

  function start() {
    gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: qs.has('keep'),
    })
    if (!gl)
      return fail(
        'This simulated feed needs WebGL 2, which this browser or device does not provide.',
      )
    if (
      !gl.getExtension('EXT_color_buffer_float') &&
      !gl.getExtension('EXT_color_buffer_half_float')
    )
      return fail(
        'This simulated feed needs floating-point render targets, which this GPU does not provide.',
      )
    gl.getExtension('OES_texture_float_linear')
    GLX.an = gl.getExtension('EXT_texture_filter_anisotropic')
    if (GLX.an) GLX.anMax = gl.getParameter(GLX.an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)
    const HF = [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT],
      ms = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES),
      SMP = ms && ms.length ? min(4, ms[0]) : 0

    const pr = {
        mesh: [VS_MESH, FS_MESH],
        flat: [VS_MESH, FS_FLAT],
        ground: [VS_GROUND, FS_GROUND],
        sky: [VS_FULL, FS_SKY],
        card: [VS_CARD, FS_CARD],
        grass: [VS_GRASS, FS_GRASS],
        rain: [VS_RAIN, FS_RAIN],
        fog: [VS_FULL, FS_FOG],
        comp: [VS_FULL, FS_COMP],
        motion: [VS_FULL, FS_MOTION],
        down: [VS_FULL, FS_DOWN],
        up: [VS_FULL, FS_UP],
        dev: [VS_FULL, FS_DEV],
        dct: [VS_FULL, FS_DCT],
        out: [VS_FULL, FS_OUT],
      },
      P = {}
    for (const k in pr) P[k] = program(pr[k][0], pr[k][1], k)
    for (const k in P) finish(P[k])

    const T = {
      noise: noiseTex(),
      gravel: gravelTex(),
      road: roadTex(),
      sign: signTex(),
      tree: treeAtlas(),
    }
    const ground = groundMesh(),
      stat = staticMesh(),
      arm = gateArm(),
      trees = treeCards(),
      weeds = grass(),
      rainG = rainVA(3600),
      autoMesh = mkCar(),
      truck = mkTruck(),
      truckS = mkTruck(1.68, 0.36),
      truckL = mkTruckLoco(),
      wheels = mkWheelset(),
      empty = gl.createVertexArray()
    const meshes = new Map()
    const meshOf = (key) => {
      const c = CATALOG[key]
      if (!meshes.has(key)) meshes.set(key, c.f().build({ h: c.L / 2, y0: c.sy ?? 0.4, y1: c.H }))
      return meshes.get(key)
    }

    /* fixed-size light buffers */
    const SH = 1536,
      shTex = tex(SH, SH, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, { cmp: 1 }),
      shF = fbo([], shTex)
    const SW = 1024,
      SHH = 128,
      silTex = tex(SW, SHH, gl.R8, gl.RED, gl.UNSIGNED_BYTE, { mip: 1 }),
      silF = fbo([silTex])
    gl.bindTexture(gl.TEXTURE_2D, silTex)
    gl.generateMipmap(gl.TEXTURE_2D)
    const shVP = M4.mul(
        M4.persp((104 * PI) / 180, 1, 1.4, 70),
        M4.look(LAMP0, [3, 0.4, -0.6], [0, 1, 0]),
      ),
      silVP = M4.mul(
        M4.ortho(-32, 64, -0.4, 6.8, 1, 100),
        M4.look([0, 0, 50], [0, 0, 0], [0, 1, 0]),
      )

    /* ---- render targets that follow the frame shape */
    let R = null,
      W = 0,
      H = 0,
      quality = +(qs.get('res') || 648),
      vp,
      ivp,
      rvp,
      rivp
    function sized() {
      canvas.style.margin = 'auto'
      const sw = innerWidth,
        sh = innerHeight,
        as = clamp(sw / sh, 1.1, 2.4)
      let cw = sw,
        ch = sw / as
      if (ch > sh) {
        ch = sh
        cw = sh * as
      }
      canvas.style.width = round(cw) + 'px'
      canvas.style.height = round(ch) + 'px'
      const dpr = min(devicePixelRatio || 1, 2)
      let bw = round(cw * dpr),
        bh = round(ch * dpr)
      const k = min(1, 1920 / bw)
      canvas.width = round(bw * k)
      canvas.height = round(bh * k)
      const h = quality,
        w = max(16, round((h * as) / 16) * 16)
      if (w === W && h === H) return
      W = w
      H = h
      if (R) {
        R.tx.forEach((t) => gl.deleteTexture(t))
        R.fb.forEach((f) => gl.deleteFramebuffer(f))
        R.rb.forEach((r) => gl.deleteRenderbuffer(r))
      }
      const tx = [],
        fb = [],
        rb = [],
        t = (w, h, o) => {
          const x = tex(w, h, ...HF, o)
          tx.push(x)
          return x
        },
        f = (a, d) => {
          const x = fbo(a, d)
          fb.push(x)
          return x
        },
        r = (fmt, w, h, s) => {
          const x = gl.createRenderbuffer()
          gl.bindRenderbuffer(gl.RENDERBUFFER, x)
          if (s) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, fmt, w, h)
          else gl.renderbufferStorage(gl.RENDERBUFFER, fmt, w, h)
          rb.push(x)
          return x
        }
      R = { tx, fb, rb }
      R.col = t(W, H)
      R.aux = tex(W, H, gl.RG16F, gl.RG, gl.HALF_FLOAT, { near: 1 })
      tx.push(R.aux)
      R.colF = f([R.col])
      R.auxF = f([R.aux])
      const S2 = quality < 576 ? min(2, SMP) : SMP
      R.ms = gl.createFramebuffer()
      fb.push(R.ms)
      const c0 = r(gl.RGBA16F, W, H, S2),
        c1 = r(gl.RG16F, W, H, S2),
        d0 = r(gl.DEPTH_COMPONENT24, W, H, S2)
      gl.bindFramebuffer(gl.FRAMEBUFFER, R.ms)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c0)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.RENDERBUFFER, c1)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d0)
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1])
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw new Error('framebuffer')
      R.rw = W >> 1
      R.rh = H >> 1
      R.refl = t(R.rw, R.rh, { mip: 1 })
      gl.generateMipmap(gl.TEXTURE_2D)
      R.reflF = f([R.refl], { rb: r(gl.DEPTH_COMPONENT24, R.rw, R.rh, 0) })
      R.fog = t(W >> 2, H >> 2)
      R.fogF = f([R.fog])
      R.fog.w = W >> 2
      R.fog.h = H >> 2
      R.a = t(W, H)
      R.aF = f([R.a])
      R.b = t(W, H)
      R.bF = f([R.b])
      R.bl = []
      for (let i = 1; i <= 5; i++) {
        const x = t(max(2, W >> i), max(2, H >> i))
        R.bl.push({ t: x, f: f([x]), w: max(2, W >> i), h: max(2, H >> i) })
      }
      const l = () => {
        const x = tex(W, H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE)
        tx.push(x)
        return { t: x, f: f([x]) }
      }
      R.h = [l(), l()]
      R.first = 1
      R.d = [0, 1].map(() => {
        const x = t(W, H, { near: 1 })
        return { t: x, f: f([x]) }
      })
      R.fin = tex(W, H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE)
      tx.push(R.fin)
      R.finF = f([R.fin])
      const pj = M4.persp(CAM.vfov, W / H, 0.35, 320),
        d = [sin(CAM.yaw) * cos(CAM.pitch), sin(CAM.pitch), -cos(CAM.yaw) * cos(CAM.pitch)],
        v = M4.look(CAM.p, add(CAM.p, d), [0, 1, 0])
      vp = M4.mul(pj, v)
      ivp = M4.inv(vp)
      rvp = M4.mul(vp, new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]))
      rivp = M4.inv(rvp)
    }

    /* ---- the train */
    const seed = +(qs.get('seed') || 0) || (Math.random() * 1e9) | 0,
      nextCar = Consist(seed),
      rs = RNG(seed ^ 0x5bd1),
      cars = [],
      ready = [],
      freeTex = [],
      skin = document.createElement('canvas')
    skin.width = TW
    skin.height = TH
    const sg = skin.getContext('2d')
    const only = (qs.get('only') || '')
      .split(',')
      .filter((key) => Object.hasOwn(CATALOG, key)) /* inspection aid: ?only=tankA,loco */
    function fresh() {
      const c = nextCar()
      if (only.length) {
        c.key = only[c.id % only.length]
        c.def = CATALOG[c.key]
        const k = c.def.k,
          p = PAL[k === 'stack' ? (c.def.dom ? 'dom' : 'box2') : k]
        c.colA = p[c.seed % p.length]
        c.gon = c.key === 'gon'
        if (k === 'tank') c.colB = '#222222'
      }
      c.la = lin(c.colA)
      c.lb = lin(c.colB)
      return c
    }
    function skinStep(c) {
      if (c.step === undefined) {
        paintSide(sg, c)
        c.step = 1
      } else if (c.step === 1) {
        c.tex =
          freeTex.pop() ||
          tex(TW, TH, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, { mip: 1, aniso: 4 })
        gl.bindTexture(gl.TEXTURE_2D, c.tex)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, skin)
        c.step = 2
      } else if (c.step === 2) {
        gl.bindTexture(gl.TEXTURE_2D, c.tex)
        gl.generateMipmap(gl.TEXTURE_2D)
        meshOf(c.key)
        c.step = 3
      }
      return c.step === 3
    }
    const work = () => {
      const p = ready.find((c) => c.step !== 3)
      if (p) skinStep(p)
      else if (ready.length < 3) ready.push(fresh())
    }
    function spawn(x) {
      const c = ready.length ? ready.shift() : fresh()
      while (!skinStep(c));
      const d = c.def
      c.x = x + d.Lc / 2
      const mk = (o) => ({ o, y: 0, vy: 0, r: 0, vr: 0 })
      c.tr = [mk(-d.tr), mk(d.tr)]
      cars.push(c)
      return c
    }
    const tail = () => {
      const c = cars[cars.length - 1]
      return c ? c.x + c.def.Lc / 2 : -44
    }
    /* the track has fixed low spots, so every car dips in the same places */
    const dip = (x) =>
        -0.026 * exp(-pow((x - 9.8) / 1.7, 2)) -
        0.012 * exp(-pow((x + 3.1) / 1.1, 2)) -
        0.01 * exp(-pow((x - 23) / 2.4, 2)) +
        0.0035 * sin(x * 0.91) +
        0.0025 * sin(x * 2.3 + 1),
      lean = (x) =>
        0.0062 * exp(-pow((x - 12) / 2.6, 2)) -
        0.0045 * exp(-pow((x - 1.5) / 2.2, 2)) +
        0.0016 * sin(x * 0.43 + 0.7) +
        0.001 * sin(x * 1.1)
    let D = 0,
      v = rs.r(8.6, 10.8),
      vT = v,
      vNext = rs.r(18, 40),
      acc = 0
    const JOINT = [-5.35, 7.6]
    let snd = null
    const AX = (c) =>
      c.def.ax === 3 ? [-2.1, 0, 2.1] : c.def.k === 'rack' ? [-0.84, 0.84] : [-0.89, 0.89]
    function simTrain(dt) {
      if ((vNext -= dt) < 0) {
        vT = rs() < 0.16 ? rs.r(3.8, 6) : rs.r(7.2, 13.2)
        vNext = rs.r(35, 95)
      }
      const want = clamp((vT - v) * 0.12, -0.1, 0.075)
      acc += (want - acc) * min(1, dt * 0.5)
      v += acc * dt
      const dx = v * dt
      D += dx
      for (const c of cars) {
        const px = c.x
        c.x -= dx
        for (const q of c.tr) {
          const wx = c.x + q.o,
            n = 3
          for (let i = 0; i < n; i++) {
            const h = dt / n,
              ld = c.loaded ? 1 : 1.35,
              ky = pow(2 * PI * (c.loaded ? 1.75 : 2.6), 2),
              kr = pow(2 * PI * (c.loaded ? 0.62 : 0.95), 2)
            q.vy += ((dip(wx) * ld - q.y) * ky - q.vy * 2 * 0.22 * sqrt(ky)) * h
            q.y += q.vy * h
            q.vr += ((lean(wx) * ld * c.soft - q.r) * kr - q.vr * 2 * 0.1 * sqrt(kr)) * h
            q.r += q.vr * h
          }
          if (snd && snd.on)
            for (const a of AX(c))
              for (const j of JOINT) {
                const b = px + q.o + a,
                  e = c.x + q.o + a
                if (b >= j && e < j)
                  snd.axle(clamp((j + 2) / 12, -0.8, 0.8), j < 0 ? 0.62 : 0.42, v, c.loaded)
              }
        }
      }
      while (cars.length && cars[0].x + cars[0].def.Lc / 2 < -37) {
        const c = cars.shift()
        freeTex.push(c.tex)
      }
      while (tail() < 78) spawn(tail())
    }
    while (tail() < 78) spawn(tail())

    /* ---- everything else that changes */
    const LPp = new Float32Array(48),
      LC = new Float32Array(48),
      LD = new Float32Array(48)
    const setL = (i, p, s, c, k, kind, d, e) => {
      LPp.set([p[0], p[1], p[2], s], i * 4)
      LC.set([c[0] * k, c[1] * k, c[2] * k, kind], i * 4)
      LD.set([d[0], d[1], d[2], e], i * 4)
    }
    let time = rs.r(0, 400),
      bulbA = 0,
      bulbB = 0,
      rain = 0,
      wet = 0.8,
      rainT = 0,
      rainNext = rs.r(25, 60),
      gust = 0,
      frameN = 0
    if (qs.has('rain')) {
      rain = rainT = +qs.get('rain')
      rainNext = 1e9
      wet = 1
    }
    const auto = {
      st: qs.has('auto') ? 1 : 0,
      t: 0,
      next: rs.r(12, 26),
      x: -1.85,
      z: -120,
      yaw: 0,
      on: 0,
      brake: 0,
    }
    const TURN = [
      [0, -1.85, -9.4, 0],
      [2.2, -1.85, -11.6, 0],
      [3, -1.85, -11.6, 0],
      [7.2, 1.3, -8.9, 1.25],
      [8, 1.3, -8.9, 1.25],
      [11, -1.1, -10.2, 2.05],
      [11.8, -1.1, -10.2, 2.05],
      [16, 1.85, -17, PI],
      [25, 1.85, -110, PI],
    ]
    function simAuto(dt) {
      auto.t += dt
      if (auto.st === 0) {
        auto.on = 0
        if ((auto.next -= dt) < 0) {
          auto.st = 1
          auto.t = 0
        }
      } else if (auto.st === 1) {
        const T0 = 13,
          u = min(auto.t / T0, 1)
        auto.z = lerp(-120, -9.4, 1 - pow(1 - u, 2.1))
        auto.x = -1.85
        auto.yaw = 0
        auto.on = min(1, auto.t * 0.6)
        auto.brake = u > 0.5 ? 1 : 0
        if (u >= 1) {
          auto.st = 2
          auto.t = 0
          auto.next = rs.r(55, 170)
        }
      } else if (auto.st === 2) {
        auto.brake = 1
        auto.z = -9.4
        auto.on = 1
        if (auto.t > auto.next) {
          auto.st = 3
          auto.t = 0
        }
      } else {
        const t = auto.t,
          i = TURN.findIndex((k) => k[0] > t)
        if (i < 0) {
          auto.st = 0
          auto.next = rs.r(35, 150)
          auto.on = 0
          return
        }
        const a = TURN[i - 1],
          b = TURN[i],
          u =
            i === TURN.length - 1
              ? pow((t - a[0]) / (b[0] - a[0]), 1.5)
              : smooth(0, 1, (t - a[0]) / (b[0] - a[0]))
        auto.x = lerp(a[1], b[1], u)
        auto.z = lerp(a[2], b[2], u)
        auto.yaw = lerp(a[3], b[3], u)
        auto.brake = t < 3 || (t > 7 && t < 12) ? 1 : 0.25
      }
    }
    function simWorld(dt) {
      time += dt
      if ((rainNext -= dt) < 0) {
        rainT = rainT > 0.02 ? 0 : rs.r(0.25, 1)
        rainNext = rainT ? rs.r(50, 140) : rs.r(70, 220)
      }
      rain += (rainT - rain) * min(1, dt * 0.09)
      wet = clamp(wet + (rain > 0.05 ? dt * 0.012 : -dt * 0.0012), 0.62, 1)
      gust = 0.5 + 0.5 * sin(time * 0.21) * sin(time * 0.083 + 2)
      const ph = (time / 1.32) % 1,
        a = ph < 0.5 ? 1 : 0
      bulbA += (a - bulbA) * (1 - exp(-dt / (a ? 0.045 : 0.062)))
      bulbB += (1 - a - bulbB) * (1 - exp(-dt / (a ? 0.062 : 0.045)))
      simAuto(dt)
    }
    function lights() {
      const red = [1, 0.04, 0.01],
        yaw = -0.4,
        at = (m, s, y) => [m[0] + s * 0.7 * cos(y), 2.62, m[1] - s * 0.7 * sin(y)]
      setL(0, LAMP0, 0.25, [1, 0.6, 0.27], K.I0, 0, norm([-0.3, -1, -0.22]), 1)
      setL(1, LAMP1, 0.25, [0.8, 1, 0.9], K.I1, 0, norm([0, -1, 0.25]), 0.7)
      const dn = [sin(yaw), 0, cos(yaw)]
      setL(2, at(MAST, -1, yaw), 0.15, red, K.lamp * bulbA, 1, dn, 2.2)
      setL(3, at(MAST, 1, yaw), 0.15, red, K.lamp * bulbB, 1, dn, 2.2)
      const fy = PI - 0.12,
        df = [sin(fy), 0, cos(fy)]
      setL(4, at(FARM, -1, fy), 0.15, red, K.lamp * bulbA, 1, df, 2.2)
      setL(5, at(FARM, 1, fy), 0.15, red, K.lamp * bulbB, 1, df, 2.2)
      const f = [sin(auto.yaw), 0, cos(auto.yaw)],
        hd = norm([f[0], -0.035, f[2]]),
        hp = (s) => [
          auto.x + f[0] * 2.4 + s * 0.66 * f[2],
          0.72 + groundH(clamp(auto.x, -3.9, 3.9), auto.z),
          auto.z + f[2] * 2.4 - s * 0.66 * f[0],
        ],
        hk = K.head * auto.on * (auto.z > -119 ? 1 : 0)
      setL(6, hp(-1), 0.1, [1, 0.93, 0.8], hk, 2, hd, 26)
      setL(7, hp(1), 0.1, [1, 0.93, 0.8], hk, 2, hd, 26)
      const gy = 1.22
      setL(8, [MAST[0] - 5.05, gy, MAST[1] + 0.34], 0.05, red, 0.55, 3, [0, 1, 0], 1)
      setL(9, [MAST[0] - 3.05, gy, MAST[1] + 0.34], 0.05, red, 0.55 * bulbA, 3, [0, 1, 0], 1)
      let l = null
      for (const c of cars)
        if (c.def.k === 'loco' && c.x > -24 && c.x < 50 && (!l || abs(c.x - 4) < abs(l.x - 4)))
          l = c
      if (l) setL(10, [l.x - 6.4, 3.4, 2.4], 0.2, [1, 0.72, 0.4], 0.75, 3, [0, 1, 0], 1)
      else setL(10, [0, 0, 0], 0.1, [0, 0, 0], 0, 3, [0, 1, 0], 1)
      const cd = [sin(CAM.yaw), -0.05, -cos(CAM.yaw)]
      setL(
        11,
        [CAM.p[0] + 0.08, CAM.p[1] - 0.07, CAM.p[2]],
        0.03,
        [0.86, 0.93, 1],
        K.led,
        2,
        norm(cd),
        3,
      )
    }

    const base = () => ({
      uCam: CAM.p,
      uTime: time % 5000,
      uWet: wet,
      uRain: rain,
      uLP: LPp,
      uLC: LC,
      uLD: LD,
      uShadow: shTex,
      uShVP: shVP,
      uSil: silTex,
      uNoise: T.noise,
    })
    const use = (p, u) => {
        gl.useProgram(p.p)
        setU(p, u)
      },
      full = () => {
        gl.bindVertexArray(empty)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      },
      draw = (m) => {
        gl.bindVertexArray(m.va)
        gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0)
      }
    const ID = M4.id(),
      swing = () => 0.0035 * sin(time * 1.9) * gust + 0.0012 * sin(time * 5.3)
    function drawTrain(p, x0, x1, tr = true) {
      for (const c of cars) {
        const d = c.def
        if (c.x + d.Lc / 2 < x0 || c.x - d.Lc / 2 > x1) continue
        const [a, b] = c.tr,
          y = (a.y + b.y) / 2,
          pit = atan2(b.y - a.y, 2 * d.tr),
          rol = (a.r + b.r) / 2
        setU(p, {
          uM: M4.trs(c.x, y, 0, 0, pit, rol),
          uPA: c.la,
          uPB: c.lb,
          uRetro: c.retro,
          uW: [(c.seed % 977) / 977, c.dirt, c.rust, 1],
          uEm: d.k === 'loco' ? [0.42, 0, 0, 0] : [0, 0, 0, 0],
          uSide: c.tex,
        })
        draw(meshOf(c.key))
        if (!tr) continue
        const R0 = d.wr || 0.457,
          tm = d.ax === 3 ? truckL : d.k === 'rack' ? truckS : truck
        for (const q of c.tr) {
          const tx = c.x + q.o,
            ty = q.y * 0.35
          setU(p, {
            uM: M4.trs(tx, ty, 0, 0, 0, q.r * 0.3),
            uW: [((c.seed % 977) + q.o) / 977, 0.85, 0.55, 1],
          })
          draw(tm)
          for (const e of AX(c)) {
            setU(p, {
              uM: M4.trs(
                tx + e,
                ty + R0,
                0,
                0,
                (D % (2 * PI * R0)) / R0 + c.seed + e,
                0,
                R0 / 0.457,
              ),
            })
            draw(wheels)
          }
        }
      }
    }
    function drawStatic(p) {
      setU(p, {
        uM: ID,
        uPA: [0.3, 0.3, 0.3],
        uPB: [0.3, 0.3, 0.3],
        uRetro: [1, 1, 1],
        uW: [0, 0, 0, 0],
        uEm: [24, 7 * bulbA, 7 * bulbB, 5],
        uSide: T.sign,
      })
      draw(stat)
      setU(p, {
        uM: M4.trs(MAST[0], 1.1, MAST[1] + 0.34, 0, swing(), 0),
        uEm: [0, 5 * bulbA, 5 * bulbB, 5],
      })
      draw(arm)
      setU(p, { uM: M4.trs(FARM[0], 1.1, FARM[1] - 0.34, PI, -swing(), 0) })
      draw(arm)
      if (auto.z > -118) {
        setU(p, {
          uM: M4.trs(auto.x, -0.0, auto.z, auto.yaw, 0, 0),
          uEm: [0, 26 * auto.on * (cos(auto.yaw) > -0.2 ? 1 : 0.15), 0.9 + 3.5 * auto.brake, 0],
        })
        draw(autoMesh)
      }
    }

    function render() {
      lights()
      const u = base(),
        fr = frameN++
      gl.disable(gl.BLEND)
      gl.disable(gl.CULL_FACE)
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(true)
      gl.depthFunc(gl.LEQUAL)
      /* 1 · side-on silhouette of the train */
      gl.bindFramebuffer(gl.FRAMEBUFFER, silF)
      gl.viewport(0, 0, SW, SHH)
      gl.disable(gl.DEPTH_TEST)
      gl.clearColor(0, 0, 0, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      use(P.flat, { uVP: silVP, uPerf: 1 })
      drawTrain(P.flat, -34, 66)
      gl.bindTexture(gl.TEXTURE_2D, silTex)
      gl.generateMipmap(gl.TEXTURE_2D)
      /* 2 · streetlight shadow map */
      gl.enable(gl.DEPTH_TEST)
      gl.bindFramebuffer(gl.FRAMEBUFFER, shF)
      gl.viewport(0, 0, SH, SH)
      gl.clearDepth(1)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.enable(gl.POLYGON_OFFSET_FILL)
      gl.polygonOffset(1.6, 3)
      use(P.flat, { uVP: shVP, uPerf: 0 })
      drawTrain(P.flat, -16, 44)
      setU(P.flat, { uM: ID })
      drawStaticShadow()
      gl.disable(gl.POLYGON_OFFSET_FILL)
      /* 3 · mirrored view for the wet road */
      const mc = [CAM.p[0], -CAM.p[1], CAM.p[2]],
        um = { ...u, uCam: mc }
      gl.bindFramebuffer(gl.FRAMEBUFFER, R.reflF)
      gl.viewport(0, 0, R.rw, R.rh)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      use(P.mesh, { ...um, uVP: rvp, uPass: 1 })
      drawTrain(P.mesh, -12, 40)
      drawStatic(P.mesh)
      use(P.sky, { ...um, uIVP: rivp })
      full()
      use(P.card, { ...um, uVP: rvp, uPass: 1, uTree: T.tree })
      gl.bindVertexArray(trees.va)
      gl.drawArrays(gl.TRIANGLES, 0, trees.n)
      gl.bindTexture(gl.TEXTURE_2D, R.refl)
      gl.generateMipmap(gl.TEXTURE_2D)
      /* 4 · the scene */
      gl.bindFramebuffer(gl.FRAMEBUFFER, R.ms)
      gl.viewport(0, 0, W, H)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.colorMask(false, false, false, false)
      use(P.flat, { uVP: vp, uPerf: 2 })
      drawTrain(P.flat, -12, 60)
      drawStatic(P.flat)
      gl.colorMask(true, true, true, true)
      use(P.mesh, { ...u, uVP: vp, uPass: 0 })
      drawTrain(P.mesh, -12, 60)
      drawStatic(P.mesh)
      use(P.ground, {
        ...u,
        uVP: vp,
        uRefl: R.refl,
        uGravel: T.gravel,
        uRoad: T.road,
        uRes: [W, H],
        uSmear: v * K.shutter,
        uTravel: D % 1000,
      })
      draw(ground)
      use(P.grass, { ...u, uVP: vp, uGust: gust * 0.5 + min(v / 14, 1) * 0.25 })
      gl.bindVertexArray(weeds.va)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, weeds.n, weeds.c)
      use(P.sky, { ...u, uIVP: ivp })
      full()
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
      use(P.card, { ...u, uVP: vp, uPass: 0, uTree: T.tree })
      gl.bindVertexArray(trees.va)
      gl.drawArrays(gl.TRIANGLES, 0, trees.n)
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
      if (rain > 0.01) {
        gl.enable(gl.BLEND)
        gl.blendFunc(gl.ONE, gl.ONE)
        gl.depthMask(false)
        use(P.rain, { ...u, uVP: vp, uRes: [W, H] })
        gl.bindVertexArray(rainG.va)
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, rainG.n)
        gl.disable(gl.BLEND)
        gl.depthMask(true)
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, R.ms)
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.DEPTH_ATTACHMENT])
      for (const [i, f] of [
        [0, R.colF],
        [1, R.auxF],
      ]) {
        gl.readBuffer(gl.COLOR_ATTACHMENT0 + i)
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f)
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST)
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, R.ms)
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1])
      gl.disable(gl.DEPTH_TEST)
      /* 5 · air, motion, glow */
      const to = (f, w, h) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, f)
        gl.viewport(0, 0, w, h)
      }
      to(R.fogF, R.fog.w, R.fog.h)
      use(P.fog, {
        ...u,
        uAux: R.aux,
        uIVP: ivp,
        uFog: K.fog * (1 + 0.35 * sin(time * 0.021) + 0.5 * rain),
        uSpray: 0.03 * wet * smooth(4, 12, v),
        uTravel: D % 1000,
        uFrame: fr % 64,
      })
      full()
      to(R.aF, W, H)
      use(P.comp, { uCol: R.col, uAux: R.aux, uFogT: R.fog })
      full()
      to(R.bF, W, H)
      use(P.motion, {
        uCol: R.a,
        uAux: R.aux,
        uIVP: ivp,
        uVP: vp,
        uCam: CAM.p,
        uShut: v * K.shutter,
        uFrame: fr % 64,
      })
      full()
      let s = R.b
      R.bl.forEach((b, i) => {
        to(b.f, b.w, b.h)
        use(P.down, { uT: s, uFirst: i ? 0 : 1 })
        full()
        s = b.t
      })
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      for (let i = R.bl.length - 1; i > 0; i--) {
        const b = R.bl[i - 1]
        to(b.f, b.w, b.h)
        use(P.up, { uT: R.bl[i].t, uK: 0.72 })
        full()
      }
      gl.disable(gl.BLEND)
      /* 6 · sensor, codec, screen */
      const [cur, prev] = R.h
      to(cur.f, W, H)
      use(P.dev, {
        uT: R.b,
        uBloom: R.bl[0].t,
        uPrev: prev.t,
        uRes: [W, H],
        uFrame: fr,
        uExp: K.exp,
        uFirst: R.first,
      })
      full()
      R.first = 0
      R.h.reverse()
      const q = { uRes: [W, H], uQ: K.q }
      to(R.d[0].f, W, H)
      use(P.dct, { ...q, uT: cur.t, uMode: 0 })
      full()
      to(R.d[1].f, W, H)
      use(P.dct, { ...q, uT: R.d[0].t, uMode: 1 })
      full()
      to(R.d[0].f, W, H)
      use(P.dct, { ...q, uT: R.d[1].t, uMode: 2 })
      full()
      to(R.finF, W, H)
      use(P.dct, { ...q, uT: R.d[0].t, uMode: 3 })
      full()
      to(null, canvas.width, canvas.height)
      use(P.out, { uT: R.fin, uRes: [W, H] })
      full()
      gl.bindVertexArray(null)
    }
    function drawStaticShadow() {
      draw(stat)
      setU(P.flat, { uM: M4.trs(MAST[0], 1.1, MAST[1] + 0.34, 0, swing(), 0) })
      draw(arm)
    }

    /* ---- clock: 30 fps like the recorder it imitates, with quiet quality fallback */
    const step = (dt) => {
      simWorld(dt)
      simTrain(dt, time)
      work()
      if (snd) {
        let near = 0,
          pan = 0,
          mass = 0,
          loco = 0,
          lp = 0
        for (const c of cars) {
          for (const q of c.tr) {
            const x = c.x + q.o + 4,
              k = 1 / (1 + (x * x) / 20)
            near += k
            pan += k * clamp(x / 12, -1, 1)
          }
          const k = exp(-pow((c.x + 3) / 11, 2))
          mass += k * (c.loaded ? 1 : 0.45)
          if (c.def.k === 'loco') {
            const g = exp(-pow((c.x + 3) / 17, 2))
            loco += g
            lp += g * clamp((c.x + 4) / 20, -1, 1)
          }
        }
        snd.update({
          v,
          near: min(near, 1.4),
          pan: near ? (pan / near) * 0.7 : 0,
          mass: min(mass, 1.2),
          loco: min(loco, 1.2),
          locoPan: loco ? lp / loco : 0,
          rain,
          gust,
          acc: abs(acc),
        })
      }
    }
    sized()
    const LV = [648, 576, 512, 448]
    let last = -34,
      slow = 0,
      good = 0,
      run = true,
      calm = 0,
      hold = 4
    const iv = 1000 / K.fps
    function loop(t) {
      if (!run) return
      const d = t - last
      if (d < iv - 5) return
      last = t - (d > iv * 3 ? 0 : min(d % iv, 4))
      const dt = clamp(d / 1000, 0, 0.1)
      step(dt)
      render()
      if (d > iv * 1.45 && d < 400) slow++
      else good++
      if (slow + good > 90) {
        if (!qs.has('res')) {
          const i = LV.indexOf(quality)
          if (slow > 40 && i < LV.length - 1) {
            quality = LV[i + 1]
            sized()
            calm = 0
            hold = min(hold * 2, 64)
          } else if (slow < 4 && i > 0 && ++calm >= hold) {
            quality = LV[i - 1]
            sized()
            calm = 0
          }
        }
        slow = good = 0
      }
    }
    addEventListener('resize', () => {
      if (run) {
        sized()
        render()
      }
    })
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      run = false
      fail('Feed interrupted. Reconnecting…')
    })
    canvas.addEventListener('webglcontextrestored', () => location.reload())
    for (let i = 0; i < 9; i++) step(1 / 30)
    soundControl(() => {
      if (!snd) snd = Sound()
      snd.toggle()
      return snd.ctx
    })
    play(loop)
  }
  start()
}
try {
  startCamera()
} catch (error) {
  console.error(error)
  fail('The simulated camera could not start on this graphics driver.')
}
