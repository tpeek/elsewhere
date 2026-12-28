import { cameraDisplay } from './display.js'
const { canvas, play, fail } = cameraDisplay('02')
function startCamera() {
  const shaders = {
    's-common': `const vec2 BN=vec2(.30902,-.95106);           // workshop front normal (xz)
const vec2 BR=vec2(.95106,.30902);            // workshop "right" (xz)
const vec2 BC=vec2(.9,25.2);                  // workshop centre (xz)
const vec3 BH=vec3(4.9,3.3,4.5);              // half width, wall height, half depth
const float RIDGE=5.35;
const vec3 FL=vec3(1.4216,3.62,20.196);       // floodlight, world
const vec3 FAX=vec3(.2707,-.4823,-.8332);     // floodlight axis
const vec3 WIN=vec3(-2.2,1.9,.2);             // house window spilling light behind camera
const vec2 HM0=vec2(-24.,-2.); const float HMS=48.;
vec3 toL(vec3 p){vec2 r=p.xz-BC;return vec3(dot(r,BR),p.y,-dot(r,BN));}
vec2 toW2(vec2 q){return BC+BR*q.x-BN*q.y;}
vec2 rotW(vec2 v){return BR*v.x-BN*v.y;}      // local dir -> world dir
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
vec4 h44(vec4 p){p=fract(p*vec4(.1031,.1030,.0973,.1099));p+=dot(p,p.wzxy+33.33);return fract((p.xxyz+p.yzzw)*p.zywx);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
float fbm3(vec2 p){float a=.55,s=0.;for(int i=0;i<3;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
// Floodlight irradiance before extinction: beam shape, inverse square, blocked by the workshop itself
float flood(vec3 p){
  vec3 L=p-FL;float d2=dot(L,L);float ax=dot(L,FAX)/sqrt(d2+1e-4);
  float beam=.16+.84*smoothstep(-.35,.75,ax);
  float fr=dot(p.xz-FL.xz,BN)+.42;                          // distance in front of the wall plane
  float over=smoothstep(5.2,7.5,p.y-max(-fr,0.)*.2);        // light grazing past the roofline
  return beam*max(smoothstep(-.15,.35,fr),over*.18)/(d2+.7);
}`,
    's-wind': `uniform sampler3D uCurl,uNoise;
uniform sampler2D uHM;
uniform vec3 uOA,uOB,uOC,uO1,uO2,uO3,uO4;
uniform vec2 uWd;            // unit mean wind direction (xz)
uniform float uW,uTurb,uTime,uGust;
vec4 hmap(vec2 xz){return texture(uHM,(xz-HM0)/HMS);}

vec3 windAt(vec3 p,float gy){
  float h=max(p.y-gy,0.);
  float prof=clamp(log(1.+h/.08)/4.62,.3,1.1);
  vec4 a=texture(uCurl,p/36.-uOA),b=texture(uCurl,p/13.-uOB),c=texture(uCurl,p/4.6-uOC);
  float gf=clamp(1.+.55*a.w+.25*b.w,.2,2.1);                // gust cells crossing the yard
  float house=smoothstep(.2,7.5,p.z);                       // sheltered, confused air near the camera wall
  vec3 mean=vec3(uWd.x,0.,uWd.y)*uW*prof*gf;
  mean=mix(vec3(mean.x*.55,mean.y,mean.z*.15),mean,house);
  vec3 eddy=(a.xyz*vec3(.30,.17,.30)+b.xyz*vec3(.25,.20,.25)*mix(1.15,1.,house)+c.xyz*.075*mix(1.6,1.,house))*(1.2+uW)*uTurb;
  // --- workshop: blockage, corner vortices, wake, roof separation ---
  vec3 q=toL(p);
  vec2 wl=vec2(dot(uWd,BR),-dot(uWd,BN));                   // wind in building frame
  vec3 v=mean;
  float top=RIDGE-abs(q.x)*.418;
  vec3 bh=vec3(BH.x,top*.5,BH.z),bq=vec3(q.x,q.y-top*.5,q.z);
  vec3 o=max(abs(bq)-bh,0.)*sign(bq);float d=length(o);
  if(d<14.){
    vec3 n=o/max(d,1e-3);vec3 nw=vec3(rotW(n.xz),n.y).xzy;
    float near=exp(-d/1.3);
    float vnn=min(dot(v,nw),0.);
    v-=nw*vnn*near;                                         // slip along the walls
    v*=1.+.4*exp(-d/1.8)*step(.02,d)*smoothstep(.0,.6,abs(vnn)/(uW+.1)+.2);
    float ext=dot(abs(wl),bh.xz),lat=abs(q.x*wl.y-q.z*wl.x),hw=dot(abs(wl.yx),bh.xz);
    float s=dot(q.xz,wl)-ext*.35;
    float wake=smoothstep(0.,2.5,s)*exp(-max(s-ext*.65,0.)/8.)*smoothstep(hw+1.8,hw-1.2,lat)*smoothstep(7.2,4.2,p.y);
    v*=1.-.82*wake;
    eddy*=1.+1.1*wake;
    v-=vec3(uWd.x,0.,uWd.y)*uW*.16*wake*smoothstep(5.,1.,p.y);   // recirculation toward the building
    for(int i=0;i<4;i++){
      vec2 cs=vec2((i&1)==0?-1.:1.,(i&2)==0?-1.:1.);
      vec2 cc=cs*(BH.xz+.55)+wl*.9;
      float lee=smoothstep(-.35,.7,dot(normalize(cs),wl));
      vec2 r=q.xz-cc;float r2=dot(r,r);
      float pulse=.55+.75*texture(uNoise,vec3(float(i)*.23+.1,uTime*.021,uTime*.013)).r;
      float sg=sign(cs.x*wl.y-cs.y*wl.x);
      vec2 tn=vec2(-r.y,r.x)*sg*sqrt(1./(r2+.35))*exp(-r2/7.);
      float k=uW*.62*lee*pulse*smoothstep(6.,2.5,p.y);
      v.xz+=rotW(tn)*k; v.y+=k*.42*exp(-r2/1.6);            // corkscrew lift at the core
    }
    float rl=q.x*sign(wl.x);                                // flow pouring over the ridge
    float shed=exp(-pow((p.y-RIDGE-.5)/1.1,2.))*smoothstep(-2.5,.5,rl)*exp(-max(rl,0.)/3.5)*smoothstep(5.5,4.,abs(q.z));
    v.y+=uW*shed*(.12-.4*smoothstep(.8,4.5,rl)); v.xz*=1.+.3*shed;
  }
  v+=eddy;
  v.y*=smoothstep(-.05,1.1,h)*.9+.1;
  return v;
}
// Large irregular snow masses, stretched along the wind and folded by the same eddies
vec3 stretchW(vec3 q){float a=dot(q.xz,uWd);q.xz-=uWd*a*.52;return q;}
float massAt(vec3 p,out vec3 q){
  vec3 w=texture(uCurl,p/36.-uOA).xyz*vec3(2.1,1.3,2.1)+texture(uCurl,p/13.-uOB).xyz*vec3(.85,.75,.85);
  q=stretchW(p+w);
  return texture(uNoise,q/31.-uO1).r*.58+texture(uNoise,q/12.5-uO2).g*.42;
}`,
    'v-quad': `#version 300 es
precision highp float;out vec2 uv;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0,1);}`,
    's-ground': `float drv(float z){float u=clamp((20.-z)/20.,-.2,1.2);return 1.7-2.7*u*u+8.*u*(1.-u);}
float groundH(vec2 p,float acc){
  float xc=drv(p.y),dx=p.x-xc;
  float w=2.05+smoothstep(13.,18.5,p.y)*2.9;
  float edge=(fbm3(p*.55)-.5)*1.1;
  float a=abs(dx)-w+edge*.5;
  float shop=smoothstep(18.2,14.2,p.y);
  float n1=fbm(p*.17+3.1);
  // windswept surface, ridges run along the storm's prevailing direction
  vec2 wd=vec2(.94,-.342);vec2 r=vec2(dot(p,wd),dot(p,vec2(.342,.94)));
  float warp=fbm3(p*.3)*2.2;
  float sast=fbm(vec2(r.x*.42,r.y*1.5+warp))*.17+fbm3(vec2(r.x*1.5,r.y*5.+warp*2.))*.035;
  float yard=.5+(n1-.5)*.85+sast;
  float drive=.1+(fbm3(p*.8)-.5)*.1+sast*.35;
  float side=smoothstep(-.25,1.1,a);
  float h=mix(drive,yard,side);
  // ploughed banks: lumpy, uneven, slumped
  float bl=.16+.72*fbm3(vec2(p.y*.38,sign(dx)*4.+2.));
  float bk=exp(-pow((a-.85)/(.62+.55*n1),2.))*shop;
  float bank=bk*bl*mix(.55,1.,smoothstep(3.,10.,p.y));
  h=mix(h,.12+.42*side+(n1-.5)*.5*side,bk*.85);             // no wind ridges on freshly thrown snow
  float lump=abs(fbm3(p*1.25+5.)*2.2-1.1),l2=abs(vn(p*3.1+2.)*2.-1.);
  h+=bank*(.74+lump*.62+l2*.16+(fbm(p*6.)-.5)*.10*(1.-.7*acc));
  // tyre ruts, filling in with accumulation
  float rut=exp(-pow((abs(dx+.12*sin(p.y*.5))-.80)/.19,2.));
  h-=rut*.085*(1.-.85*acc)*(1.-side)*(.55+.45*vn(p*1.7));
  // drift tongues creeping across the driveway
  float tong=smoothstep(.46,.72,fbm3(vec2(r.x*.13+1.7,r.y*.42+acc*.5)+warp*.13));
  h+=tong*(.10+.42*acc)*(1.-side*.6);
  h+=acc*.16;
  // workshop: wall drifts, windward scour, long lee tail
  vec3 q=toL(vec3(p.x,0.,p.y));vec2 o=max(abs(q.xz)-BH.xz,0.);float d=length(o);
  float fr=smoothstep(-BH.z+.2,-BH.z-.1,q.z);
  float along=.22+.55*smoothstep(-.5,5.6,q.x)+.35*fbm3(vec2(q.x*.9,3.));
  h+=fr*exp(-d/(.55+.5*along))*along*(.42+.55*acc);
  float lee=smoothstep(BH.x-.6,BH.x+.6,q.x);
  h+=lee*exp(-pow((d-1.6)/2.4,2.))*(.42+.45*acc)*(.7+.6*n1);
  float wwd=smoothstep(-BH.x+.3,-BH.x-.3,q.x);
  h+=wwd*(exp(-pow((d-2.6)/1.2,2.))*.6-exp(-d/.8)*.25);
  // things that have been buried since October
  vec2 b=p-vec2(-6.1,14.6);b=mat2(.91,.41,-.41,.91)*b;
  float hump=1.-smoothstep(.0,1.,length(b/vec2(2.1,1.05)));h+=hump*1.15*(1.-.2*vn(p*1.4));
  b=p-vec2(8.6,16.8);h+=.8*exp(-dot(b,b)/1.1)*(.8+.4*vn(p*2.));
  b=p-vec2(-9.5,8.5);h+=.5*exp(-dot(b,b)/3.);
  return h;
}`,
    'f-hm': `#version 300 es
precision highp float;precision highp int;
//#common
//#ground
uniform float uAcc;in vec2 uv;out vec4 o;
void main(){vec2 p=HM0+uv*HMS;float h=groundH(p,uAcc),s=0.;
  for(int i=0;i<8;i++){float a=float(i)*.785398;s+=groundH(p+vec2(cos(a),sin(a))*1.1,uAcc);}
  o=vec4(h,h-s*.125,0,1);}`,
    'f-bake': `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
//#common
//#ground
uniform sampler2D uHM;uniform mat3 uCam;uniform vec3 uCamP;uniform vec2 uRes,uJit;uniform float uF2,uAsp,uAcc,uSeed;
layout(location=0) out vec4 o0; // hard floodlight radiance, view depth
layout(location=1) out vec4 o1; // storm-scattered floodlight radiance, house-window light
layout(location=2) out vec4 o2; // sky ambient, lamp emission
layout(location=3) out vec4 o3; // sway weight, albedo
float hm(vec2 p){return texture(uHM,(p-HM0)/HMS).r;}
float bx(vec3 p,vec3 b){vec3 d=abs(p)-b;return length(max(d,0.))+min(max(d.x,max(d.y,d.z)),0.);}
float bx2(vec2 p,vec2 b){vec2 d=abs(p)-b;return length(max(d,0.))+min(max(d.x,d.y),0.);}
float smx(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return max(a,b)+h*h*k*.25;}
float cyl(vec3 p,float r,float h){vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h);return min(max(d.x,d.y),0.)+length(max(d,0.));}
float caps(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.))-r;}
const vec2 RN=vec2(.3857,.9226);
const vec4 D1=vec4(-2.75,1.22,1.43,1.22),D2=vec4(.68,1.22,1.43,1.22),D3=vec4(3.52,1.06,.45,1.05); // doors cx,cy,hw,hh
bool gSh=false;
void add(inout vec2 r,float d,float m){if(d<r.x)r=vec2(d,m);}
void building(inout vec2 r,vec3 q){
  float ax=abs(q.x),az=abs(q.z);
  float rp=dot(vec2(ax,q.y)-vec2(0.,RIDGE),RN);
  float fz=q.z+BH.z;
  float wall=max(max(ax-BH.x,az-BH.z),rp);
  float dr=min(min(bx2(q.xy-D1.xy,D1.zw),bx2(q.xy-D2.xy,D2.zw)),bx2(q.xy-D3.xy,D3.zw));
  wall=max(wall,-max(dr,abs(fz)-.085));
  add(r,wall,2.);
  add(r,max(max(abs(dr-.06)-.055,abs(fz)-.028),-.1-q.y),5.);
  add(r,max(max(abs(ax-BH.x+.06)-.07,abs(az-BH.z)-.025),rp),5.);
  // side window (dark) and electrical bits on the near side wall
  add(r,max(abs(bx2(q.zy-vec2(-1.6,1.75),vec2(.5,.42))-.04)-.04,abs(q.x+BH.x)-.03),5.);
  add(r,bx(q-vec3(-4.96,1.7,-3.7),vec3(.09,.24,.15)),6.);
  add(r,bx(q-vec3(-4.93,2.8,-3.7),vec3(.025,1.0,.025)),6.);
  // roof metal, fascia, wind-packed roof snow with a lee cornice
  add(r,max(max(ax-5.32,az-4.92),abs(rp-.07)-.075),11.);
  float n=vn(q.xz*.55+4.)*.6+vn(q.xz*1.7)*.3+vn(q.xz*5.)*.1;
  float lee=smoothstep(-3.,4.5,q.x);
  float th=(.15+.2*n+.30*lee)*(1.+.45*uAcc);
  float ridgeScour=smoothstep(.0,1.,ax+.25);th*=mix(.55,1.,ridgeScour);
  float ov=.02+(.10+.16*lee)*vn(vec2(q.z*1.1,sign(q.x)*3.));
  float sl=smx(smx(ax-5.30-ov,az-4.94-.12*vn(vec2(q.x*1.3,9.)),.14),rp-.145-th,.20);
  add(r,max(sl,.13-rp)*.85,3.);
  // stovepipe
  vec3 s=q-vec3(2.7,5.2,1.2);
  add(r,cyl(s,.10,.95),6.);add(r,cyl(s-vec3(0,1.02,0),.19,.05),6.);add(r,length((s-vec3(0,1.1,0))/vec3(1,.55,1))*.55-.105,3.);
  // propane bottles by the man door
  vec3 g=q-vec3(4.36,.75,-4.78);add(r,cyl(g,.15,.52)-.04,10.);
  add(r,length((g-vec3(0,.62,0))/vec3(1,.6,1))*.6-.12,3.);
  // floodlight on its bracket
  if(!gSh){vec3 f=q-vec3(-1.05,3.64,-4.76);f.yz=mat2(.87,-.5,.5,.87)*f.yz;
    add(r,bx(f,vec3(.17,.115,.05)),6.);add(r,bx(f-vec3(0,0,-.055),vec3(.145,.09,.006)),7.);
    add(r,bx(q-vec3(-1.05,3.74,-4.6),vec3(.03,.03,.12)),6.);}
}
vec2 map(vec3 p){
  vec2 r=vec2((p.y-hm(p.xz))*.62,1.);
  vec3 q=toL(p);
  float bb=bx(q-vec3(0,3.4,0),vec3(5.8,3.9,5.4));
  if(bb<.6)building(r,q);else r.x=min(r.x,bb-.3);
  // fuel-oil tank on its stand beside the shop, wearing a cap of snow
  vec3 t=q-vec3(-6.25,1.75,.2);float tb=length(t)-1.7;
  if(tb<.4){float c=max(length(t.xy*vec2(1.,.82))-.40,abs(t.z)-.78);add(r,c-.03,8.);
    vec3 l=vec3(abs(t.x)-.3,t.y+.8,abs(t.z)-.55);add(r,bx(l,vec3(.03,.6,.03)),6.);
    vec3 k=t-vec3(0,.52,0);add(r,(length(k/vec3(.40,.24+.1*uAcc,.86))-1.)*.24,3.);}
  else r.x=min(r.x,tb);
  // driveway stakes
  for(int i=0;i<5;i++){float z=6.8+float(i)*2.7;float sd=(i&1)==0?1.:-1.;
    vec2 b=vec2(drv(z)+sd*(2.75+smoothstep(13.,18.5,z)*2.6+.2*h11(float(i))),z);
    float dd=length(p.xz-b);if(dd<.5){float y=hm(b);vec2 ln=(vec2(h11(float(i)+3.),h11(float(i)+8.))-.5)*.28;
      add(r,caps(p,vec3(b.x,y-.2,b.y),vec3(b.x+ln.x,y+1.02,b.y+ln.y),.0095),9.);}
    else r.x=min(r.x,dd-.2);}
  return r;
}
float shadow(vec3 p,vec3 l,float k,float mx){float t=.05,s=1.;
  for(int i=0;i<56;i++){float d=map(p+l*t).x;s=min(s,.5+.5*k*d/t);if(s<=0.)break;t+=clamp(d,.035,.9);if(t>mx)break;}
  s=clamp(s,0.,1.);return s*s*(3.-2.*s);}
float spruce(vec2 p,float H,float s,out float sn){
  sn=0.;float y=p.y/H;if(y<0.||y>1.)return 0.;
  float ax=abs(p.x),sd=p.x>0.?1.:-1.;if(ax>H*.24)return 0.;
  float R=H*(.115+.06*h11(s)),per=.30+.14*h11(s+2.);
  float yy=p.y+ax*(.35+.3*h11(s+5.))+(vn(vec2(p.y*2.,s))-.5)*.25;
  float row=floor(yy/per),f=fract(yy/per);
  float w=R*pow(1.-y,.8)*(.35+.75*h21(vec2(row,s+sd*3.7)))+.03;
  float tp=1.-ax/w;if(tp<0.)return ax<.05*(1.-y)?1.:0.;
  float n=vn(vec2(p.x*13.,p.y*19.)+s*7.),lim=.22+.8*tp+(n-.5)*.75;
  if(f>lim)return 0.;
  sn=smoothstep(lim-.38,lim-.1,f)*step(.35,vn(p*vec2(3.,5.)+s));
  return 1.;
}
float brush(vec2 p,float s){
  for(int i=0;i<18;i++){float k=float(i)+s*31.;vec3 h=vec3(h11(k),h11(k+.37),h11(k+.71));
    float H=.55+1.7*h.z*h.z+.3;if(p.y>H)continue;
    float x0=(h.x-.5)*2.4,ln=(h.y-.42)*1.0;float xs=x0+ln*p.y+.13*sin(p.y*(2.5+h.x*3.)+h.y*20.)*p.y;
    float w=.013*(1.15-p.y/H);if(abs(p.x-xs)<w)return 1.;
    float y0=H*(.35+.3*h.x),x1=x0+ln*y0+.13*sin(y0*(2.5+h.x*3.)+h.y*20.)*y0;
    float dy=p.y-y0;if(dy>0.&&abs(p.x-x1-dy*(h.x>.5?.75:-.6))<w*.75&&dy<.6)return 1.;}
  return 0.;
}
float doorRelief(vec2 u,vec4 d){ // overhead door: 4 sections of raised panels
  vec2 v=(u-d.xy+d.zw)/(2.*d.zw);vec2 c=v*vec2(4.,4.);vec2 f=abs(fract(c)-.5);
  float sec=smoothstep(.47,.492,f.y);float pn=smoothstep(.40,.36,max(f.x,f.y));return pn*.7-sec*1.4;}
void shade(float m,vec3 p,inout vec3 n,out vec3 alb,out float snow){
  vec3 q=toL(p);snow=0.;alb=vec3(.8);
  vec3 nl=vec3(dot(n.xz,BR),n.y,-dot(n.xz,BN));
  if(m<1.5){alb=vec3(.83,.86,.90)*(.93+.1*fbm3(p.xz*1.3));
    float a=abs(p.x-drv(p.z))-2.3;float dirt=smoothstep(.62,.8,fbm(p.xz*3.1))*exp(-a*a*1.2)*(1.-uAcc);alb*=1.-.35*dirt*vec3(.8,.9,1.);snow=1.;return;}
  if(m<2.5){
    bool front=abs(nl.z)>.6;float u=front?q.x:q.z+20.,v=q.y;
    float dd=min(min(bx2(q.xy-D1.xy,D1.zw),bx2(q.xy-D2.xy,D2.zw)),bx2(q.xy-D3.xy,D3.zw));
    if(front&&dd<.004&&q.z<0.){
      if(bx2(q.xy-D3.xy,D3.zw)<.004){ // man door
        vec2 e=q.xy-D3.xy;alb=vec3(.27,.30,.31)*(.8+.3*fbm3(q.xy*vec2(9.,2.)));
        float pane=bx2(e-vec2(0,.45),vec2(.24,.3));if(pane<0.)alb=vec3(.02,.025,.03);
        else if(pane<.03)alb*=.6;
        if(length(e-vec2(-.34,-.1))<.04)alb=vec3(.5);
      }else{
        vec4 D=q.x<-1.?D1:D2;float e=.012;float h0=doorRelief(q.xy,D);
        vec2 g=vec2(doorRelief(q.xy+vec2(e,0),D)-h0,doorRelief(q.xy+vec2(0,e),D)-h0)/e*.009;
        vec3 bn=normalize(vec3(-g.x,-g.y,-1.));n=normalize(vec3(rotW(bn.xz),bn.y).xzy);
        float id=q.x<-1.?0.:1.;
        alb=mix(vec3(.50,.485,.44),vec3(.44,.45,.44),id)*(.78+.34*fbm(q.xy*vec2(1.3,2.2)+id*9.));
        alb*=1.-.35*smoothstep(.9,.0,q.y)*fbm3(q.xy*5.);                       // splash dirt
        alb=mix(alb,vec3(.23,.12,.06),.65*smoothstep(.6,.78,fbm(q.xy*vec2(4.,1.1)+id*5.))*smoothstep(1.2,.1,q.y));
        vec2 dn=q.xy-vec2(-2.2,.9);n=normalize(n+vec3(BR.x,0,BR.y)*.16*dn.x*exp(-dot(dn,dn)*9.)*6.);
        alb*=1.-.55*smoothstep(-.02,.03,h0-.0)*0.-.5*step(h0,-.5);
        if(id>.5&&length(q.xy-vec2(.68,.72))<.055)alb*=.3;
      }
    }else{ // T1-11 plywood siding, stain long since given up
      float gr=abs(fract(u/.203)-.5)*2.;float groove=smoothstep(.90,.97,gr);
      float bd=h11(floor(u/1.22)+3.),pl=h11(floor(u/.203)+17.);
      float grain=fbm(vec2(u*24.,v*1.1));float big=fbm(vec2(u*.7,v*.55)+2.);
      alb=mix(vec3(.205,.125,.082),vec3(.29,.215,.165),smoothstep(.3,.75,big+.25*(grain-.5)));
      alb*=(.74+.55*grain)*(.86+.16*bd)*(.92+.16*pl);
      float bare=smoothstep(.56,.70,fbm(vec2(u*5.,v*.9)+11.)+.12*smoothstep(1.4,.2,v));alb=mix(alb,vec3(.33,.315,.295)*(.7+.5*grain),bare*.7);
      alb*=mix(1.,.55,smoothstep(1.1,.2,v+.5*(vn(vec2(u*2.,1.))-.5)));          // damp base
      float run=smoothstep(.5,.85,vn(vec2(u*7.,.0)))*smoothstep(1.6,3.2,v);alb*=1.-.35*run;
      if(front){vec2 l=q.xy-vec2(-1.05,3.5);alb*=1.-.4*exp(-abs(l.x)*14.)*smoothstep(.0,-.3,l.y)*smoothstep(-1.4,-.2,l.y);}
      alb*=1.-.7*groove;
      if(!front&&bx2(q.zy-vec2(-1.6,1.75),vec2(.5,.42))<0.&&q.x<0.)alb=vec3(.025);
      n=normalize(n+(front?vec3(BR.x,0,BR.y):vec3(-BN.x,0,-BN.y))*(fract(u/.203)-.5)*groove*.6);
    }
    // snow plastered onto the wall by the wind
    float pk=fbm(vec2(u*1.1,v*1.5)+5.)*.7+fbm3(vec2(u*9.,v*7.))*.3;
    float side=front?smoothstep(2.5,5.,abs(q.x))*.13:.13;
    float lowr=.30*smoothstep(1.5,.15,v)+.16*smoothstep(2.75,3.3,v)*(front?0.:1.);
    float isd=(front&&dd<.004)?.05:0.;
    float s=smoothstep(.60,.78,pk+side+lowr-isd+.06*uAcc);
    alb=mix(alb,vec3(.78,.81,.85),s*.85);snow=s;
  }
  else if(m<3.5){alb=vec3(.84,.87,.91)*(.94+.1*vn(q.xz*3.));snow=1.;}
  else if(m<5.5){alb=vec3(.46,.45,.42)*(.55+.7*fbm(q.xy*vec2(8.,3.)+q.z));float s=smoothstep(.62,.8,fbm3(q.xy*4.+q.z)+.35*max(n.y,0.));alb=mix(alb,vec3(.8),s);}
  else if(m<6.5)alb=vec3(.10,.105,.11);
  else if(m<7.5)alb=vec3(.9);
  else if(m<8.5){alb=mix(vec3(.24,.25,.23),vec3(.22,.10,.05),smoothstep(.5,.72,fbm(q.zy*3.)))*.9;alb=mix(alb,vec3(.8),smoothstep(.62,.8,fbm3(q.zy*6.)));}
  else if(m<9.5){float y=p.y-hm(p.xz);alb=y>.80&&y<.94?vec3(.95,.93,.9)*2.2:vec3(.50,.16,.05);if(vn(p.xy*9.)>.62)alb=vec3(.7);}
  else if(m<10.5){alb=vec3(.5,.5,.48)*(.6+.5*vn(q.xy*12.));alb=mix(alb,vec3(.25,.12,.06),smoothstep(.6,.8,vn(q.xy*7.)));}
  else {alb=vec3(.16,.17,.17)*(.7+.5*vn(q.xz*8.));if(n.y<.2&&vn(vec2(q.x*4.,q.z*4.))>.55)alb=vec3(.6);}
}
void main(){
  vec2 ndc=(gl_FragCoord.xy+uJit)/uRes*2.-1.;
  vec3 rd=normalize(uCam*vec3(ndc.x*uAsp,ndc.y,uF2)),ro=uCamP;
  float t=.4,m=0.;const float TM=62.;
  for(int i=0;i<190;i++){vec2 r=map(ro+rd*t);if(r.x<.0011*t){m=r.y;break;}t+=r.x*.92;if(t>TM)break;}
  if(t>TM){m=0.;t=TM;}
  vec3 p=ro+rd*t,n=vec3(0,1,0),alb=vec3(0);float snow=0.,sway=0.,card=0.,trans=1.;
  // vegetation cards (evaluated per sample so edges resolve by supersampling)
  float best=t;
  for(int l=0;l<4;l++){float z=31.5+float(l)*4.6;float tt=(z-ro.z)/rd.z;if(tt>best)continue;
    vec2 c=(ro+rd*tt).xy;float cw=1.9+.35*float(l);float id=floor(c.x/cw);
    for(int k=-1;k<=1;k++){float cd=id+float(k),s=cd*3.1+float(l)*57.;if(h11(s+9.)<.24)continue;
      float H=(3.0+5.4*pow(h11(s+1.),1.5))*(1.+.07*float(l));float x=(cd+.2+.6*h11(s+4.))*cw,sn;
      float gy=hm(vec2(x,min(z,45.)))-.1;
      if(spruce(vec2(c.x-x,c.y-gy),H,s,sn)>.5&&tt<best){best=tt;card=1.;snow=sn;sway=(c.y-gy)/9.;}}}
  const vec4 T[8]=vec4[8](vec4(-11.2,18.2,6.8,1.3),vec4(-13.4,20.5,9.,2.1),vec4(-9.3,24.5,8.2,3.7),vec4(12.9,24.,7.6,4.2),vec4(15.4,21.,9.4,5.9),vec4(-15.6,16.5,7.4,6.4),vec4(11.4,28.5,9.8,7.7),vec4(-7.2,29.,7.4,8.8));
  for(int i=0;i<8;i++){float tt=(T[i].y-ro.z)/rd.z;if(tt>best)continue;vec2 c=(ro+rd*tt).xy;float sn,gy=hm(T[i].xy)-.1;
    if(spruce(vec2(c.x-T[i].x,c.y-gy),T[i].z,T[i].w,sn)>.5){best=tt;card=1.;snow=sn;sway=(c.y-gy)/9.;}}
  const vec3 B[9]=vec3[9](vec3(-7.4,11.3,1.),vec3(-9.2,14.4,2.),vec3(8.5,12.6,3.),vec3(10.3,16.,4.),vec3(-6.0,19.6,5.),vec3(7.0,9.1,6.),vec3(-8.2,12.4,7.),vec3(9.6,13.6,8.),vec3(-4.4,8.3,9.));
  for(int i=0;i<9;i++){float tt=(B[i].y-ro.z)/rd.z;if(tt>best)continue;vec2 c=(ro+rd*tt).xy;c-=vec2(B[i].x,hm(B[i].xy)-.05);
    if(abs(c.x)>2.6||c.y<0.||c.y>2.6)continue;if(brush(c,B[i].z)>.5){best=tt;card=2.;snow=0.;sway=c.y/5.;}}
  float ao=1.,vis=0.,sof=0.;
  if(card>.5){t=best;p=ro+rd*t;
    n=normalize(vec3((vn(p.xy*3.)-.5)*1.4,.35+.4*snow,-.8));
    alb=card<1.5?mix(vec3(.022,.03,.024),vec3(.5,.53,.56),snow*.75):vec3(.075,.055,.045);
    ao=.65;m=20.;vis=1.;sof=.8;
  }else if(m>.5){
    float e=m<1.5?max(.02,.0012*t):.006;
    if(m<1.5){float h0=groundH(p.xz,uAcc);n=normalize(vec3(h0-groundH(p.xz+vec2(e,0),uAcc),e,h0-groundH(p.xz+vec2(0,e),uAcc)));}
    else{vec2 k=vec2(1,-1);n=normalize(k.xyy*map(p+k.xyy*e).x+k.yyx*map(p+k.yyx*e).x+k.yxy*map(p+k.yxy*e).x+k.xxx*map(p+k.xxx*e).x);}
    if(m>6.5&&m<7.5){}
    vec3 gn=n;shade(m,p,n,alb,snow);
    float o=0.,s=1.;for(int i=1;i<=5;i++){float d=.09*float(i*i)*.55;o+=(d-map(p+gn*d).x*(m<1.5?1.5:1.))*s;s*=.62;}
    ao=clamp(1.-.75*o,.12,1.);
    vec3 L=FL-p;float d=length(L);gSh=true;
    vis=shadow(p+gn*.03,L/d,26.,d-.45);
    vec3 L2=FL+vec3(.6,1.4,-1.8)-p;float d2=length(L2);sof=shadow(p+gn*.05,L2/d2,3.2,d2-.9);gSh=false;
  }
  vec3 L=FL-p;float d=length(L);L/=d;
  float wrap=mix(.02,.16,snow),nl=max((dot(n,L)+wrap)/(1.+wrap),0.);
  // snow is strongly forward scattering at grazing incidence: backlit crests light up
  float fw=snow*pow(max(dot(-L,-rd),0.),5.)*1.3*smoothstep(.0,.25,dot(n,L)+.12);
  float fl=flood(p+n*.05);
  vec3 alb0=alb;
  vec3 D=alb*(nl+fw*.35*nl+fw*.04)*fl*vis;
  if(m>.5&&m<1.5)D*=1.+1.6*smoothstep(.985,1.,h21(floor(p.xz*55.)))*nl;
  vec3 L2=FL+vec3(.6,1.2,-1.6)-p;float dd=dot(L2,L2);
  vec3 S=alb*(.45+.55*dot(n,L2/sqrt(dd)))*mix(.35,1.,sof)*ao/(dd+16.)*(dot(p.xz-FL.xz,BN)>-.5?1.:.35);
  vec3 A=alb*ao*(.55+.45*n.y);
  vec3 wv=WIN-p;float wd=dot(wv,wv);
  float W=dot(alb,vec3(.3,.6,.1))*max(dot(n,wv/sqrt(wd))+.1,0.)/(wd+3.)*ao;
  float em=(m>6.5&&m<7.5)?1.:0.;
  if(m<.5){D=S=A=vec3(0);W=0.;}
  o0=vec4(D,dot(p-ro,uCam[2]));o1=vec4(S,W);o2=vec4(A,em);o3=vec4(clamp(sway,0.,1.2),alb0);
}`,
    'v-sim': `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;
//#common
//#wind
layout(location=0) in vec4 aPos;layout(location=1) in vec4 aVel;layout(location=2) in vec4 aSeed;
out vec4 vPos;out vec4 vVel;
uniform float uDt,uSeedT;uniform vec3 uMin,uMax;uniform int uMode;
void main(){
  vec3 p=aPos.xyz,v=aVel.xyz;float w=aPos.w,k=aVel.w;
  vec4 r=h44(vec4(aSeed.xy*917.,uSeedT,aSeed.z*313.));
  if(uMode==0){
    float gy=hmap(p.xz).r;
    vec3 a=windAt(p,gy);
    float vt=mix(.45,1.55,aSeed.x*aSeed.x);                     // fluffy aggregates to dense rimed grains
    float tau=mix(.05,.42,aSeed.y*aSeed.y);                     // inertia: heavy flakes cut across eddies
    float ph=uTime*(2.5+8.*aSeed.z)+aSeed.w*6.283;
    float fl=(.15+.55*aSeed.w)*(1.-.5*aSeed.x);
    a+=vec3(cos(ph),.45*sin(ph*1.63+aSeed.x*9.),sin(ph*.87+aSeed.y*5.))*fl; // tumbling side-force
    a.y-=vt;
    v+=(a-v)*(1.-exp(-uDt/tau));
    p+=v*uDt;
    vec3 sz=uMax-uMin;
    p.xz=uMin.xz+mod(p.xz-uMin.xz,sz.xz);
    if(p.y<gy||p.y>uMax.y+.5){p=vec3(uMin.x+r.x*sz.x,p.y<gy?uMax.y-r.z*.6:uMax.y-r.z*2.,uMin.z+r.y*sz.z);v=windAt(p,hmap(p.xz).r)-vec3(0,vt,0);}
  }else{
    w+=uDt/k;
    if(w>=1.){
      w=0.;vec2 b;float y,lift;
      if(r.w<.80){ // surface: prefer exposed crests by drawing several candidates
        float bs=-9.;b=vec2(0);
        for(int i=0;i<3;i++){vec4 c=h44(vec4(aSeed.wz*713.,uSeedT+float(i)*7.7,aSeed.y*97.));
          vec2 q=vec2(mix(-15.,13.,c.x),mix(2.6,23.5,pow(c.y,.8)));vec4 g=hmap(q);
          float st=texture(uNoise,vec3(stretchW(vec3(q.x,0.,q.y)).xz/7.,.5)-uO4).g;
          float s=clamp(g.g,-.1,.16)*1.5+st*1.2+c.z*.7;if(s>bs){bs=s;b=q;}}
        y=hmap(b).r+.015+.05*r.z;lift=.05+.10*r.x;k=.7+1.7*r.y;
      }else{ // roof: ridge line, lee slope and eaves
        vec2 wl=vec2(dot(uWd,BR),-dot(uWd,BN));float sd=sign(wl.x);
        float x=r.x<.45?sd*(r.x*1.2):(r.x<.8?sd*(5.2+.3*r.y):sd*5.2*r.y);float z=mix(-5.,4.6,fract(r.z*7.3));
        if(fract(r.z*31.)<.2){z=-5.1;x=mix(-5.2,5.2,r.y);}
        b=toW2(vec2(x,z));y=RIDGE-abs(x)*.418+.42+.15*r.z;lift=.03;k=1.2+2.2*r.y;
      }
      p=vec3(b.x,y,b.y);vec3 a=windAt(p+vec3(0,.25,0),hmap(b).r);
      v=a*.6;v.y+=uW*lift;
    }else{
      vec4 g=hmap(p.xz);float h=p.y-g.r;
      vec3 a=windAt(p+vec3(0,.12,0),g.r);
      a.xz*=1.15;a.y-=mix(.35,1.1,aSeed.x);
      float e=.35;vec2 gr=vec2(hmap(p.xz+vec2(e,0)).r-g.r,hmap(p.xz+vec2(0,e)).r-g.r)/e;
      a.y+=dot(a.xz,gr)*exp(-max(h,0.)/.35)*.9;                 // hugs the terrain, launches off crests
      v+=(a-v)*(1.-exp(-uDt/mix(.05,.25,aSeed.y)));
      p+=v*uDt;
      if(p.y<g.r+.01){p.y=g.r+.012;v.y=abs(v.y)*.35+uW*.035*r.x;} // saltation bounce
    }
  }
  vPos=vec4(p,w);vVel=vec4(v,k);gl_Position=vec4(0,0,0,1);
}`,
    'f-null': `#version 300 es
precision mediump float;out vec4 o;void main(){o=vec4(0);}`,
    'v-flake': `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;
//#common
//#wind
layout(location=0) in vec4 aPos;layout(location=1) in vec4 aVel;layout(location=2) in vec4 aSeed;
uniform mat3 uCam;uniform vec3 uCamP;uniform vec2 uRes;uniform float uF2,uAsp,uExp,uSize,uFrac,uSig,uGain,uAper,uAmb,uWinI,uLamp;
uniform vec4 uFade;uniform int uMode;uniform sampler2D uVol,uDep;
out vec2 vL;flat out vec4 vS;flat out vec4 vC;flat out vec4 vX;
void main(){
  gl_Position=vec4(2,2,2,1);vL=vec2(0);vS=vec4(0);vC=vec4(0);vX=vec4(0);
  vec3 c=aPos.xyz;
  float on=1.-smoothstep(uFrac-.06,uFrac,aSeed.w*.94);if(on<=0.)return;
  // the shutter integrates the path travelled during exposure
  vec3 e=aVel.xyz*uExp*.5;
  vec3 a=(c-e-uCamP)*uCam,b=(c+e-uCamP)*uCam,m=(c-uCamP)*uCam;
  if(m.z<.14)return;a.z=max(a.z,.1);b.z=max(b.z,.1);
  vec2 hr=uRes*.5,f=vec2(uF2/uAsp,uF2);
  vec2 pa=a.xy/a.z*f*hr,pb=b.xy/b.z*f*hr,pm=(pa+pb)*.5;
  if(any(greaterThan(abs(pm),hr+260.)))return;
  float z=m.z,F=uF2*hr.y;
  float sz=uSize*mix(.55,2.5,pow(aSeed.z,6.));
  float rp=sz*F/z,coc=uAper*F*abs(1./z-1./14.);
  float r=max(sqrt(rp*rp+coc*coc),.62);
  vec2 dv=pb-pa;float len=min(length(dv),420.);vec2 dir=len>.01?normalize(dv):vec2(1,0);
  float cov=min(3.1416*rp*rp/(3.1416*r*r+2.*r*pow(len,.72)),.85);  // sub-linear: longer streaks stay legible, as they do after sharpening
  // how much light reaches this flake
  vec3 L=c-FL;float dl=length(L);
  float mu=dot(L/dl,normalize(uCamP-c));
  float g=.62,hg=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5);
  float E=flood(c)*exp(-uSig*dl*.8)*(.45+.55*hg)*uLamp;
  E+=uLamp*uSig*.055*exp(-dl*.13)*(.6+.4*hg);                    // storm glow
  vec3 col=vec3(1.,.955,.875)*E+vec3(.40,.66,1.1)*uAmb;
  vec3 w=c-WIN;col+=vec3(1.,.63,.34)*uWinI*.55/(dot(w,w)+1.4);
  vec3 q;float ms=massAt(c,q);
  float cl=mix(.16,1.75,smoothstep(.36,.66,ms));                 // flakes travel in irregular masses
  vec2 uvs=pm/uRes+.5;
  float sd=textureLod(uDep,uvs,0.).a;
  float T=pow(max(textureLod(uVol,uvs,0.).a,.001),clamp(z/max(sd,1.),0.,1.));
  float fd=smoothstep(uFade.x,uFade.y,z)*(1.-smoothstep(uFade.z,uFade.w,z));
  if(uMode==1){float ag=aPos.w;fd*=smoothstep(0.,.12,ag)*(1.-smoothstep(.45,1.,ag))*smoothstep(.30,.62,ms+.18*uGust);cl=1.;}
  float al=cov*on*fd*cl;if(al*T<.00004)return;
  vC=vec4(col*uGain*al*T*mix(.58,1.75,uGust),al*.55);
  float ex=r*1.25+1.;vec2 k=vec2(float(gl_VertexID&1)*2.-1.,float(gl_VertexID>>1)*2.-1.);
  float bend=(aSeed.w-.5)*len*.17*smoothstep(6.,40.,len);vL=k*vec2(len*.5+ex,ex+abs(bend));
  vec2 pp=pm+dir*vL.x+vec2(-dir.y,dir.x)*vL.y;
  vS=vec4(len*.5,r,aSeed.x*50.+aSeed.y,6.+26.*aSeed.z);vX=vec4(z,smoothstep(1.4,3.6,r),aSeed.w,bend);
  gl_Position=vec4(pp/hr,0,1);
}`,
    'f-flake': `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
//#common
in vec2 vL;flat in vec4 vS;flat in vec4 vC;flat in vec4 vX;uniform sampler2D uDep;uniform vec2 uRes;out vec4 o;
void main(){
  float al=vL.x/(vS.x+vS.y),ly=vL.y-vX.w*(al*al*1.6-.8);          // paths curve while the shutter is open
  float x=vL.x-clamp(vL.x,-vS.x,vS.x);float d=length(vec2(x,ly))/vS.y;
  float s=exp(-d*d*2.3);
  if(vX.y>0.){ // out of focus: uneven, slightly lopsided discs, never perfect circles
    vec2 u=vec2(x,ly)/vS.y;float an=atan(u.y,u.x);
    float ed=1.+.16*sin(an*2.+vS.z)+.10*sin(an*3.+vS.z*2.3)+.06*sin(an*5.+vS.z*3.1);
    float b=smoothstep(1.,.45,d/ed*.92)*(.62+.5*vn(u*1.7+vS.z));s=mix(s,b,vX.y);}
  // tumbling flakes glint unevenly along the streak
  float tu=vL.x/max(vS.x,3.);{float q=min(abs(al),1.);s*=mix(1.,pow(1.-q*q,1.15)*1.35,smoothstep(.6,2.2,vS.x/vS.y));}s*=mix(1.,.62+.62*vn(vec2(tu*vS.w*.16+vS.z,vS.z)),smoothstep(3.,14.,vS.x));
  float sd=texelFetch(uDep,ivec2(gl_FragCoord.xy),0).a;
  s*=smoothstep(-.12,.25,sd-vX.x);
  o=vC*s;
}`,
    'f-vol': `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;
//#common
//#wind
uniform mat3 uCam;uniform vec3 uCamP;uniform vec2 uRes;uniform float uF2,uAsp,uSig,uAmb,uWinI,uLamp,uFrame,uSteps;
uniform sampler2D uDep,uHist;uniform float uHistW;in vec2 uv;out vec4 o;
float density(vec3 p,out float m){
  vec3 q;m=massAt(p,q);
  float f=texture(uNoise,q/4.7-uO3).b;
  float mm=m+(f-.5)*.42;
  float r=uSig*(.10+3.3*pow(smoothstep(.36,.84,mm),1.35));
  r*=smoothstep(.0,5.,p.z)*.75+.25;
  vec4 g=hmap(p.xz);float h=p.y-g.r;
  // spindrift: low streamers racing over the surface, thicker over crests
  vec3 sq=vec3(p.x,0.,p.z);float al=dot(sq.xz,uWd);sq.xz-=uWd*al*.80;
  vec3 wb=texture(uCurl,p/13.-uOB).xyz;
  float st=texture(uNoise,(sq+wb*.5)/6.5-uO4+vec3(0.,h*.03,0.)).g;
  float dh=.07+.30*uGust+max(g.g,0.)*.5;
  r+=uSig*uGust*4.6*exp(-max(h,0.)/dh)*smoothstep(.44,.74,st)*(1.+2.*max(g.g,0.));
  // plume shed by the roof, and snow wound up in the lee corners
  vec3 l=toL(p);vec2 wl=vec2(dot(uWd,BR),-dot(uWd,BN));
  if(abs(l.x)<13.&&abs(l.z)<9.){
    float rl=l.x*sign(wl.x);
    float yr=RIDGE+.45-max(rl-1.,0.)*.12;
    float pl=exp(-pow((p.y-yr-wb.y*.5)/(.32+.13*max(rl,0.)),2.))*smoothstep(-.8,.4,rl)*exp(-max(rl,0.)/4.5)*smoothstep(5.6,4.6,abs(l.z));
    float ev=exp(-pow((p.y-3.75-wb.y*.4)/(.3+.2*max(rl-5.,0.)),2.))*smoothstep(4.7,5.4,rl)*exp(-max(rl-5.2,0.)/2.5)*smoothstep(5.6,4.6,abs(l.z));
    r+=uSig*uGust*(3.4*pl+3.*ev)*smoothstep(.36,.68,f*.55+st*.45);
    for(int i=0;i<4;i++){vec2 cs=vec2((i&1)==0?-1.:1.,(i&2)==0?-1.:1.);float lee=smoothstep(-.2,.75,dot(normalize(cs),wl));
      vec2 rr=l.xz-cs*(BH.xz+.55)-wl*.9;float r2=dot(rr,rr);
      float sw=.5+.5*sin(atan(rr.y,rr.x)*2.+sqrt(r2)*2.6-uTime*uW*.32*sign(cs.x*wl.y-cs.y*wl.x));
      r+=uSig*uGust*lee*2.6*exp(-r2/2.6)*smoothstep(4.6,.6,p.y)*sw*smoothstep(.3,.6,f);}
  }
  return r;
}
void main(){
  vec2 ndc=uv*2.-1.;vec3 rd=uCam*vec3(ndc.x*uAsp,ndc.y,uF2);float iz=length(rd)/uF2;rd=normalize(rd);
  float zs=min(texture(uDep,uv).a,40.),tm=zs*iz;
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*mod(uFrame,64.),vec2(.06711056,.00583715))));
  float T=1.,t0=.6;vec3 S=vec3(0);int N=int(uSteps);
  for(int i=0;i<N;i++){
    float a=(float(i))/uSteps,b=float(i+1)/uSteps;          // slightly denser sampling far away, where the lamp is
    a=pow(a,.86);b=pow(b,.86);
    float ta=mix(t0,tm,a),tb=mix(t0,tm,b),ds=tb-ta;vec3 p=uCamP+rd*(ta+ds*j);
    float m,r=density(p,m);
    vec3 L=p-FL;float dl=length(L),mu=dot(L/dl,-rd);
    float g=.52,hg=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5);
    float sg=max(uSig,.02);
    float E=flood(p)*exp(-sg*dl*.8)*(.40+.60*hg);
    float ms=(.0015+.085*sg)*exp(-dl*(.15+.55*sg))*(.55+.45*hg)*smoothstep(-7.,1.,dot(p.xz-FL.xz,BN)+p.y*.5);
    vec3 col=vec3(1.,.955,.875)*(E+ms)*uLamp;
    vec3 w=p-WIN;col+=vec3(.38,.66,1.12)*uAmb+vec3(1.,.63,.34)*uWinI*.35/(dot(w,w)+2.);
    float tr=exp(-r*ds);S+=T*(1.-tr)*col*.92;T*=tr;if(T<.004)break;
  }
  vec4 c=vec4(S,T);o=mix(c,texture(uHist,uv),uHistW);
}`,
    'f-comp': `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;
//#common
//#wind
uniform sampler2D uA0,uA1,uA2,uA3,uVol;uniform mat3 uCam;uniform vec3 uCamP;uniform float uF2,uAsp,uSig,uAmb,uWinI,uLamp;
uniform vec2 uVRes;in vec2 uv;out vec4 o;
void main(){
  vec2 u=uv;
  float s1=vn(vec2(uv.x*7.+uTime*.23,uTime*1.1))-.5,s2=vn(vec2(uv.x*23.-uTime*.3,uTime*2.7+9.))-.5;
  vec2 off=vec2((uWd.x*.35+s1*1.2+s2*.7)*.0115*uW/18.,(s2*.0012)*uW/18.);
  float sw=max(texture(uA3,uv).r,max(texture(uA3,uv-off).r,texture(uA3,uv+off).r));
  if(sw>.004){u=uv-off*min(sw,1.);}
  vec4 d=texture(uA0,u),s=texture(uA1,u),a=texture(uA2,u);
  float z=d.a;vec3 rd=uCam*vec3((u.x*2.-1.)*uAsp,u.y*2.-1.,uF2)/uF2;vec3 p=uCamP+rd*z;
  // depth-aware upsample of the volumetrics
  vec2 g=uv*uVRes-.5,f=fract(g);ivec2 b=ivec2(floor(g)),mx=ivec2(uVRes)-1;vec4 v=vec4(0);float ws=0.;
  for(int i=0;i<4;i++){ivec2 q=ivec2(i&1,i>>1);float w=(q.x==1?f.x:1.-f.x)*(q.y==1?f.y:1.-f.y);ivec2 c=clamp(b+q,ivec2(0),mx);
    float zz=texture(uA0,(vec2(c)+.5)/uVRes).a;w*=1./(.03+abs(min(zz,40.)-min(z,40.))/z)+1e-4;v+=texelFetch(uVol,c,0)*w;ws+=w;}
  v/=ws;
  float dl=distance(p,FL);
  vec3 q;float shade=massAt(mix(p,FL,.45),q);                    // passing snow masses flicker the light on the ground
  float tau=uSig*dl*(.35+1.3*smoothstep(.3,.7,shade));
  float Td=exp(-tau);
  float soft=1.-exp(-uSig*dl*1.5);
  vec3 warm=vec3(1.,.955,.875);
  vec3 c=d.rgb*warm*uLamp*Td*mix(1.,.72,soft);
  c+=s.rgb*warm*uLamp*(.10+soft*1.15)*exp(-uSig*dl*.45);
  c+=a.rgb*(vec3(.36,.64,1.12)*uAmb+warm*uLamp*uSig*.012);
  c+=s.a*vec3(1.,.63,.34)*uWinI;
  c+=a.a*warm*uLamp*16.*exp(-uSig*40.)*max(v.a,.02);
  if(z>45.)c=mix(c,vec3(.42,.6,1.)*(uAmb*2.+.00055)*(1.-.45*uv.y),smoothstep(46.,60.,z));
  o=vec4(c*v.a+v.rgb,1.);
}`,
    'f-down': `#version 300 es
precision highp float;uniform sampler2D uT;uniform vec2 uPx;in vec2 uv;out vec4 o;
void main(){vec3 c=texture(uT,uv).rgb*4.;c+=texture(uT,uv+uPx*vec2(-1,-1)).rgb+texture(uT,uv+uPx*vec2(1,-1)).rgb+texture(uT,uv+uPx*vec2(-1,1)).rgb+texture(uT,uv+uPx).rgb;
 o=vec4(min(c/8.,vec3(60.)),1);}`,
    'f-up': `#version 300 es
precision highp float;uniform sampler2D uT,uB;uniform vec2 uPx;uniform float uK;in vec2 uv;out vec4 o;
void main(){vec3 c=texture(uT,uv+uPx*vec2(-1,0)).rgb*2.+texture(uT,uv+uPx*vec2(1,0)).rgb*2.+texture(uT,uv+uPx*vec2(0,1)).rgb*2.+texture(uT,uv+uPx*vec2(0,-1)).rgb*2.;
 c+=texture(uT,uv+uPx*vec2(-.7,-.7)).rgb+texture(uT,uv+uPx*vec2(.7,-.7)).rgb+texture(uT,uv+uPx*vec2(-.7,.7)).rgb+texture(uT,uv+uPx*vec2(.7,.7)).rgb;
 o=vec4(mix(texture(uB,uv).rgb,c/12.,uK),1);}`,
    'f-ae': `#version 300 es
precision highp float;uniform sampler2D uT,uPrev;uniform float uDt,uInit;out vec4 o;
void main(){float s=0.,w=0.;for(int y=0;y<9;y++)for(int x=0;x<16;x++){vec2 u=(vec2(x,y)+.5)/vec2(16,9);
  float l=dot(texture(uT,u).rgb,vec3(.3,.6,.1));vec2 c=(u-vec2(.52,.5))*vec2(1.5,1.7);float k=exp(-dot(c,c)*1.5)+.15;s+=log(min(l,2.)+.0005)*k;w+=k;}
 float a=exp(s/w);float tg=clamp(19.*pow(.006/a,.62),7.,52.);
 float p=texelFetch(uPrev,ivec2(0),0).r;float r=tg<p?1.4:.55;
 float e=uInit>.5?tg:exp(mix(log(max(p,1e-3)),log(tg),1.-exp(-uDt*r)));o=vec4(e,a,0,1);}`,
    'f-sensor': `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
//#common
uniform sampler2D uT,uB1,uB2,uAE;uniform vec2 uRes;uniform float uAsp,uFrame,uTime,uSig;uniform vec4 uDrop[10];uniform vec4 uDrop2[10];
in vec2 uv;out vec4 o;
float n2(vec2 p,float s){vec2 a=h22(p+s*17.13),b=h22(p.yx+s*9.71+3.);return (a.x+a.y+b.x+b.y)-2.;}
void main(){
  vec2 c=uv*2.-1.,ca=c*vec2(uAsp,1.)/uAsp;float r2=dot(ca,ca),rm=1.+1./(uAsp*uAsp);
  vec2 s=c*(1.+.075*r2)/(1.+.075*rm)*.5+.5;
  // moisture and flakes stuck to the dome
  float veil=0.,blur=0.;vec2 ofs=vec2(0);
  for(int i=0;i<10;i++){vec4 d=uDrop[i];if(d.w<=.002)continue;vec2 e=(uv-d.xy)*vec2(uAsp,1.);e.y*=uDrop2[i].x;
    float an=atan(e.y,e.x),sd=uDrop2[i].y;float rr=d.z*(1.+.20*sin(an*2.+sd)+.12*sin(an*3.+sd*2.1)+.07*sin(an*5.+sd*4.7));
    float q=length(e)/rr;if(q>1.6)continue;
    float b=smoothstep(1.45,.35,q)*d.w;ofs-=e*b*uDrop2[i].z*1.4;blur=max(blur,b);veil+=b*uDrop2[i].w*(.75+.4*vn(e/d.z*2.2+sd));}
  s+=ofs/vec2(uAsp,1.);s=clamp(s,.001,.999);
  vec2 px=1./uRes;float R=1.05+r2*.8;                         // focus is a touch soft, worse toward corners
  vec3 x=texture(uT,s).rgb*2.;
  for(int i=0;i<6;i++){float a=float(i)*1.0472+.4;x+=texture(uT,s+vec2(cos(a),sin(a))*px*R).rgb;}x/=8.;
  vec3 b1=texture(uB1,s).rgb,b2=texture(uB2,s).rgb;
  x=mix(x,b1,.045+.03*r2);x+=b2*.055;
  x=mix(x,b1*.8+b2*.35,min(blur*1.05,.93));x+=veil*(b2*.55+.00035);
  float vg=1.-.40*pow(r2/rm,1.25);x*=vg;
  float ex=texelFetch(uAE,ivec2(0),0).r;x*=ex;
  // shot + read noise, partly smeared by in-camera noise reduction
  vec2 gp=gl_FragCoord.xy;float gn=ex/75.;
  float n=n2(gp,uFrame)*.55+n2(floor(gp*.5),uFrame+.5)*.45;
  float l=dot(x,vec3(.3,.6,.1));
  x+=n*(sqrt(max(l,0.))*.026+.0052*(.4+gn));
  x+=(vec3(n2(floor(gp*.25),uFrame+1.),n2(floor(gp*.25),uFrame+2.),n2(floor(gp*.25),uFrame+3.)))*.0030*(.4+gn)*vec3(1.2,.5,1.4);
  x=max(x+.0035,0.);
  // WDR-ish tone curve, long shoulder
  float L=dot(x,vec3(.3,.6,.1))+1e-5;float t=1.-exp(-L*1.15/(1.+.10*L));t=mix(t,L/(1.+L)*1.12,.35);
  t=t*t/(t+.026)*1.026;x*=t/L;x=mix(vec3(dot(x,vec3(.3,.6,.1))),x,1.05);
  x=mix(x,vec3(t),smoothstep(.7,1.,t)*.7);
  x=pow(clamp(x,0.,1.),vec3(.4545));x=x*.965+vec3(.012,.0145,.018);
  o=vec4(x,1);
}`,
    'f-nr': `#version 300 es
precision highp float;uniform sampler2D uT,uH;uniform float uK;in vec2 uv;out vec4 o;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec3 c=texelFetch(uT,p,0).rgb,h=texelFetch(uH,p,0).rgb;
 float d=abs(dot(c-h,vec3(.3,.6,.1)));float k=uK*mix(1.,.45,smoothstep(.04,.2,d));o=vec4(mix(c,h,k),1);}`,
    'f-dct': `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
uniform sampler2D uT;uniform int uPass;uniform float uQ;in vec2 uv;out vec4 o;
float C(int u,int x){return (u==0?.35355339:.5)*cos(float((2*x+1)*u)*.19634954);}
vec3 ycc(vec3 c){float y=dot(c,vec3(.299,.587,.114));return vec3(y-.5,(c.b-y)*.564,(c.r-y)*.713);}
vec3 src(ivec2 p){if(uPass!=0)return texelFetch(uT,p,0).rgb;
  return ycc(texelFetch(uT,p,0).rgb);}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);bool h=uPass==0||uPass==3;int i=h?p.x&7:p.y&7;ivec2 b=h?ivec2(p.x-i,p.y):ivec2(p.x,p.y-i);
  ivec2 mx=textureSize(uT,0)-1;vec3 s=vec3(0);
  for(int k=0;k<8;k++){ivec2 q=min(b+(h?ivec2(k,0):ivec2(0,k)),mx);s+=src(q)*(uPass<2?C(i,k):C(k,i));}
  if(uPass==1){float f=float((p.x&7)+(p.y&7));vec3 st=vec3(uQ*(.45+f*.42),uQ*vec2(1.4+f*2.6));
    vec3 a=abs(s)/st;s=sign(s)*floor(a+.36)*st;}
  if(uPass==3){float y=s.x+.5;s=vec3(y+1.403*s.z,y-.344*s.y-.714*s.z,y+1.773*s.y);}
  o=vec4(s,1);
}`,
    'f-show': `#version 300 es
precision highp float;uniform sampler2D uT;uniform float uIn;in vec2 uv;out vec4 o;
void main(){vec2 sz=vec2(textureSize(uT,0)),p=uv*sz-.5,i=floor(p),f=p-i;vec2 w=f*f*(3.-2.*f);
 // blend of smooth and linear reconstruction; also softens block seams like an in-loop deblocker
 vec3 a=texture(uT,(i+.5+mix(f,w,.35))/sz).rgb;
 vec2 e=.75/sz;vec3 b=(texture(uT,uv+e).rgb+texture(uT,uv-e).rgb+texture(uT,uv+vec2(e.x,-e.y)).rgb+texture(uT,uv+vec2(-e.x,e.y)).rgb)*.25;
 o=vec4(mix(a,b,.35)*uIn,1);}`,
    'f-xf': `#version 300 es
precision highp float;uniform sampler2D a0,a1,a2,a3,b0,b1,b2,b3;uniform float k;in vec2 uv;
layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;layout(location=2) out vec4 o2;layout(location=3) out vec4 o3;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);o0=mix(texelFetch(a0,p,0),texelFetch(b0,p,0),k);o1=mix(texelFetch(a1,p,0),texelFetch(b1,p,0),k);
o2=mix(texelFetch(a2,p,0),texelFetch(b2,p,0),k);o3=mix(texelFetch(a3,p,0),texelFetch(b3,p,0),k);}`,
  }

  const Q = new URLSearchParams(location.search)
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: Q.has('test'),
  })
  if (
    !gl ||
    (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))
  )
    return fail(
      'This simulated camera needs WebGL 2 with float render targets. Try a current version of Chrome, Edge, Firefox or Safari with hardware acceleration turned on.',
    )
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    fail('Camera signal lost. Reconnecting…')
  })
  canvas.addEventListener('webglcontextrestored', () => location.reload())

  /* ---------- small GL toolkit ---------- */
  const txt = (id) => shaders[id].trim()
  const inc = (s) => s.replace(/\/\/#(\w+)/g, (_, k) => txt('s-' + k))
  function sh(t, src) {
    const s = gl.createShader(t)
    gl.shaderSource(s, src)
    gl.compileShader(s)
    return s
  }
  function prog(v, f, tf) {
    const p = gl.createProgram(),
      vs = sh(gl.VERTEX_SHADER, inc(txt(v))),
      fs = sh(gl.FRAGMENT_SHADER, inc(txt(f)))
    gl.attachShader(p, vs)
    gl.attachShader(p, fs)
    if (tf) gl.transformFeedbackVaryings(p, tf, gl.INTERLEAVED_ATTRIBS)
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(
        f +
          '/' +
          v +
          ': ' +
          gl.getProgramInfoLog(p) +
          '\n' +
          gl.getShaderInfoLog(vs) +
          '\n' +
          gl.getShaderInfoLog(fs),
      )
    const u = {},
      n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS)
    let unit = 0
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i),
        nm = a.name.replace('[0]', '')
      u[nm] = { l: gl.getUniformLocation(p, a.name), t: a.type, s: a.size }
      if (a.type === gl.SAMPLER_2D || a.type === gl.SAMPLER_3D) u[nm].unit = unit++
    }
    return { p, u }
  }
  function use(P, vals) {
    gl.useProgram(P.p)
    for (const o of vals)
      for (const k in o) {
        const u = P.u[k]
        if (!u) continue
        const v = o[k]
        if (u.unit !== undefined) {
          gl.activeTexture(gl.TEXTURE0 + u.unit)
          gl.bindTexture(u.t === gl.SAMPLER_3D ? gl.TEXTURE_3D : gl.TEXTURE_2D, v.tex || v)
          gl.uniform1i(u.l, u.unit)
        } else
          switch (u.t) {
            case gl.FLOAT:
              gl.uniform1f(u.l, v)
              break
            case gl.INT:
              gl.uniform1i(u.l, v)
              break
            case gl.FLOAT_VEC2:
              gl.uniform2fv(u.l, v)
              break
            case gl.FLOAT_VEC3:
              gl.uniform3fv(u.l, v)
              break
            case gl.FLOAT_VEC4:
              gl.uniform4fv(u.l, v)
              break
            case gl.FLOAT_MAT3:
              gl.uniformMatrix3fv(u.l, false, v)
              break
          }
      }
  }
  function tex(w, h, fmt = gl.RGBA16F, filt = gl.LINEAR) {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return t
  }
  function target(w, h, n = 1, fmt) {
    const ts = []
    for (let i = 0; i < n; i++) ts.push(tex(w, h, fmt))
    const f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    ts.forEach((t, i) =>
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0),
    )
    gl.drawBuffers(ts.map((_, i) => gl.COLOR_ATTACHMENT0 + i))
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    return { f, tex: ts[0], ts, w, h, px: [1 / w, 1 / h] }
  }
  function free(t) {
    if (!t) return
    t.ts.forEach((x) => gl.deleteTexture(x))
    gl.deleteFramebuffer(t.f)
  }
  const vaoE = gl.createVertexArray()
  function pass(P, dst, ...vals) {
    use(P, vals)
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null)
    gl.viewport(0, 0, dst ? dst.w : canvas.width, dst ? dst.h : canvas.height)
    gl.bindVertexArray(vaoE)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /* ---------- tileable noise volumes ---------- */
  const N3 = 64
  function makeNoise() {
    let sd = (Math.random() * 2 ** 31) | 0
    const rnd = () => {
      sd = (sd + 0x6d2b79f5) | 0
      let t = Math.imul(sd ^ (sd >>> 15), 1 | sd)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    function perlin(per, amp, out) {
      // adds one octave of periodic gradient noise
      const G = new Float32Array(per ** 3 * 3)
      for (let i = 0; i < per ** 3; i++) {
        let x, y, z, l
        do {
          x = rnd() * 2 - 1
          y = rnd() * 2 - 1
          z = rnd() * 2 - 1
          l = x * x + y * y + z * z
        } while (l > 1 || l < 0.05)
        l = 1 / Math.sqrt(l)
        G[i * 3] = x * l
        G[i * 3 + 1] = y * l
        G[i * 3 + 2] = z * l
      }
      const I0 = new Int32Array(N3),
        I1 = new Int32Array(N3),
        F = new Float32Array(N3),
        S = new Float32Array(N3)
      for (let i = 0; i < N3; i++) {
        const c = ((i + 0.5) / N3) * per,
          k = Math.floor(c)
        I0[i] = k % per
        I1[i] = (k + 1) % per
        const f = c - k
        F[i] = f
        S[i] = f * f * f * (f * (f * 6 - 15) + 10)
      }
      let o = 0
      const p2 = per * per
      for (let z = 0; z < N3; z++)
        for (let y = 0; y < N3; y++)
          for (let x = 0; x < N3; x++, o++) {
            let r = 0
            for (let c = 0; c < 8; c++) {
              const cx = c & 1,
                cy = (c >> 1) & 1,
                cz = c >> 2
              const g = ((cz ? I1 : I0)[z] * p2 + (cy ? I1 : I0)[y] * per + (cx ? I1 : I0)[x]) * 3
              const w = (cx ? S[x] : 1 - S[x]) * (cy ? S[y] : 1 - S[y]) * (cz ? S[z] : 1 - S[z])
              r += w * (G[g] * (F[x] - cx) + G[g + 1] * (F[y] - cy) + G[g + 2] * (F[z] - cz))
            }
            out[o] += r * amp
          }
    }
    const n = N3 ** 3,
      mk = (os) => {
        const a = new Float32Array(n)
        os.forEach(([p, s]) => perlin(p, s, a))
        return a
      }
    const px = mk([
        [4, 1],
        [8, 0.42],
        [16, 0.12],
      ]),
      py = mk([
        [4, 1],
        [8, 0.42],
        [16, 0.12],
      ]),
      pz = mk([
        [4, 1],
        [8, 0.42],
        [16, 0.12],
      ]),
      pw = mk([
        [4, 1],
        [8, 0.5],
      ])
    const norm = (a) => {
      let m = 0,
        s = 0
      for (const v of a) m += v
      m /= n
      for (const v of a) s += (v - m) ** 2
      s = Math.sqrt(s / n)
      for (let i = 0; i < n; i++) a[i] = (a[i] - m) / s
    }
    const cu = new Float32Array(n * 4),
      w = N3 - 1,
      id = (x, y, z) => ((z & w) * N3 + (y & w)) * N3 + (x & w)
    let e = 0
    norm(pw)
    for (let z = 0, o = 0; z < N3; z++)
      for (let y = 0; y < N3; y++)
        for (let x = 0; x < N3; x++, o += 4) {
          const a =
            pz[id(x, y + 1, z)] - pz[id(x, y - 1, z)] - (py[id(x, y, z + 1)] - py[id(x, y, z - 1)])
          const b =
            px[id(x, y, z + 1)] - px[id(x, y, z - 1)] - (pz[id(x + 1, y, z)] - pz[id(x - 1, y, z)])
          const c =
            py[id(x + 1, y, z)] - py[id(x - 1, y, z)] - (px[id(x, y + 1, z)] - px[id(x, y - 1, z)])
          cu[o] = a
          cu[o + 1] = b
          cu[o + 2] = c
          cu[o + 3] = pw[o >> 2] * 0.6
          e += a * a + b * b + c * c
        }
    const k = 1 / Math.sqrt(e / n / 3)
    for (let i = 0; i < n * 4; i++) if ((i & 3) < 3) cu[i] *= k
    const r = mk([
        [4, 1],
        [8, 0.55],
        [16, 0.28],
      ]),
      g = mk([
        [5, 1],
        [10, 0.6],
        [20, 0.34],
      ]),
      b = mk([
        [8, 1],
        [16, 0.7],
      ])
    norm(r)
    norm(g)
    norm(b)
    const no = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      no[i * 4] = 0.5 + 0.17 * r[i]
      no[i * 4 + 1] = 0.5 + 0.17 * g[i]
      no[i * 4 + 2] = 0.5 + 0.17 * b[i]
      no[i * 4 + 3] = 1
    }
    const up = (d) => {
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_3D, t)
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, N3, N3, N3, 0, gl.RGBA, gl.FLOAT, d)
      for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_3D, q, gl.LINEAR)
      for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
        gl.texParameteri(gl.TEXTURE_3D, q, gl.REPEAT)
      return t
    }
    return [up(cu), up(no)]
  }

  /* ---------- weather: continuous, aperiodic, no scripted loop ---------- */
  class Drift {
    constructor(p) {
      this.p = p
      this.t = Math.random() * 1e3
      this.s = Math.random() * 1e6
    }
    h(i) {
      const x = Math.sin(i * 127.1 + this.s) * 43758.5453
      return (x - Math.floor(x)) * 2 - 1
    }
    step(dt) {
      this.t += dt / this.p
      const i = Math.floor(this.t),
        f = this.t - i,
        s = f * f * f * (f * (f * 6 - 15) + 10)
      return this.h(i) * (1 - s) + this.h(i + 1) * s
    }
  }
  const expo = (m) => -Math.log(1 - Math.random()) * m,
    rng = (a, b) => a + Math.random() * (b - a),
    clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
    sm = (x) => {
      x = clamp(x, 0, 1)
      return x * x * (3 - 2 * x)
    }
  const weather = {
    d: {
      slow: new Drift(97),
      mid: new Drift(33),
      q: new Drift(6.3),
      qq: new Drift(2.3),
      dir: new Drift(121),
      dir2: new Drift(29),
      pw: new Drift(0.9),
    },
    gusts: [],
    next: rng(5, 14),
    nextWO: rng(50, 110),
    wo: null,
    I: 0.4,
    D: 0.4,
    W: 0,
    sig: 0.06,
    dir: -0.35,
    force: null,
    lamp: 1,
    env(g) {
      const t = g.t
      return t < g.r ? sm(t / g.r) : t < g.r + g.h ? 1 : 1 - sm((t - g.r - g.h) / g.f)
    },
    step(dt) {
      const d = this.d,
        slow = d.slow.step(dt),
        mid = d.mid.step(dt),
        q = d.q.step(dt),
        qq = d.qq.step(dt),
        dr = d.dir.step(dt),
        dr2 = d.dir2.step(dt),
        pw = d.pw.step(dt)
      let base = 0.29 + 0.22 * slow + 0.12 * mid
      this.next -= dt
      if (this.next <= 0) {
        const a = rng(0.18, 0.5) * (1 + 0.4 * slow)
        this.gusts.push({
          t: 0,
          a,
          r: rng(3, 8.5),
          h: rng(1.5, 8),
          f: rng(6, 17),
          v: rng(-0.3, 0.3),
        })
        this.next = rng(5, 9) + expo(15)
      }
      let g = 0,
        veer = 0
      for (const x of this.gusts) {
        x.t += dt
        const e = this.env(x) * x.a
        g += e
        veer += e * x.v
      }
      this.gusts = this.gusts.filter((x) => x.t < x.r + x.h + x.f)
      this.nextWO -= dt
      if (this.nextWO <= 0) {
        this.wo = { t: 0, a: rng(0.6, 1), r: rng(9, 16), h: rng(5, 14), f: rng(16, 32) }
        this.nextWO = rng(110, 170) + expo(100)
      }
      let w = 0
      if (this.wo) {
        this.wo.t += dt
        w = this.env(this.wo) * this.wo.a
        if (this.wo.t > this.wo.r + this.wo.h + this.wo.f) this.wo = null
      }
      let I = clamp(base, 0.1, 0.62) + g + 0.42 * w
      I = I / (1 + Math.max(0, I - 0.72) * 0.7)
      I *= 1 + 0.13 * q + 0.07 * qq
      if (this.force) {
        I = this.force[0] * (1 + 0.1 * q + 0.05 * qq)
        w = this.force[1]
      }
      I = clamp(I, 0.06, 1.05)
      const k = this.force && this.snap ? 1 : 0
      this.I = k ? I : this.I + (I - this.I) * (1 - Math.exp(-dt / 0.7))
      const Dt = clamp(this.I * 0.92 + 0.1 * mid, 0.05, 1)
      this.D = k ? Dt : this.D + (Dt - this.D) * (1 - Math.exp(-dt / (Dt > this.D ? 3 : 5.5))) // lofted snow lags the wind
      this.wv = k ? w : (this.wv || 0) + (w - (this.wv || 0)) * (1 - Math.exp(-dt / 2.5))
      this.W = 4.5 + 16.5 * this.I
      this.sig = 0.007 + 0.06 * Math.pow(this.D, 1.6) + 0.1 * this.wv
      this.gust = sm((this.I - 0.16) / 0.75)
      this.dir = -0.36 + 0.38 * dr + 0.17 * dr2 + veer
      const dip = Math.max(0, pw - 0.82) * this.gust
      this.lamp = 1 - 0.35 * dip * dip * 6 // rural power line in a gale
    },
  }
  const presets = { calm: [0.16, 0], steady: [0.38, 0], gust: [0.86, 0.05], whiteout: [0.98, 1] }
  if (presets[Q.get('storm')]) {
    weather.force = presets[Q.get('storm')]
    weather.snap = true
    weather.step(0.03)
    weather.snap = false
  }

  /* ---------- programs ---------- */
  let P
  try {
    P = {
      hm: prog('v-quad', 'f-hm'),
      bake: prog('v-quad', 'f-bake'),
      sim: prog('v-sim', 'f-null', ['vPos', 'vVel']),
      flake: prog('v-flake', 'f-flake'),
      vol: prog('v-quad', 'f-vol'),
      comp: prog('v-quad', 'f-comp'),
      down: prog('v-quad', 'f-down'),
      up: prog('v-quad', 'f-up'),
      ae: prog('v-quad', 'f-ae'),
      sensor: prog('v-quad', 'f-sensor'),
      nr: prog('v-quad', 'f-nr'),
      dct: prog('v-quad', 'f-dct'),
      show: prog('v-quad', 'f-show'),
    }
  } catch (e) {
    console.error(e)
    window.__err = String(e)
    return fail('The simulated camera could not start on this graphics driver.')
  }
  const [tCurl, tNoise] = makeNoise()

  /* ---------- camera ---------- */
  const cam = (() => {
    const yaw = 0.035,
      pit = -0.092,
      rol = 0.01,
      cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      cp = Math.cos(pit),
      sp = Math.sin(pit)
    const f = [sy * cp, sp, cy * cp]
    let r = [cy, 0, -sy]
    const u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]]
    const c = Math.cos(rol),
      s = Math.sin(rol),
      R = r.map((v, i) => v * c + u[i] * s),
      U = u.map((v, i) => v * c - r[i] * s)
    return { uCam: new Float32Array([...R, ...U, ...f]), uCamP: [0, 2.85, 0], uF2: 2.62 }
  })()

  /* ---------- render targets (fixed 16:9 sensor) ---------- */
  const lv = [
    { H: 720, n: 1, steps: 34, vs: 3 },
    { H: 720, n: 0.7, steps: 26, vs: 3.5 },
    { H: 576, n: 0.55, steps: 22, vs: 3.5 },
    { H: 480, n: 0.35, steps: 18, vs: 4 },
  ]
  let qi = clamp(+Q.get('q') || 0, 0, 3),
    R = null
  function build() {
    if (R) {
      ;[R.comp, R.v0, R.v1, R.sen, R.h0, R.h1, R.d0, R.d1, ...R.bl, ...R.bu, ...R.bakes].forEach(
        free,
      )
    }
    const H = lv[qi].H,
      W = Math.round((H * 16) / 9 / 8) * 8
    R = { W, H, asp: W / H }
    R.comp = target(W, H)
    const vw = Math.round(W / lv[qi].vs),
      vh = Math.round(H / lv[qi].vs)
    R.v0 = target(vw, vh)
    R.v1 = target(vw, vh)
    R.sen = target(W, H, 1, gl.RGBA8)
    R.h0 = target(W, H, 1, gl.RGBA16F)
    R.h1 = target(W, H, 1, gl.RGBA16F)
    R.d0 = target(W, H)
    R.d1 = target(W, H)
    R.bl = []
    R.bu = []
    let w = W,
      h = H
    for (let i = 0; i < 6; i++) {
      w = Math.max(2, w >> 1)
      h = Math.max(2, h >> 1)
      R.bl.push(target(w, h))
      if (i < 5) R.bu.push(target(w, h))
    }
    R.bakes = [target(W, H, 4), target(W, H, 4), target(W, H, 4)] // current, next, blended view
    bake.cur = 0
    bake.start(true)
  }
  const ae = [target(1, 1), target(1, 1)]
  const HMN = 1024,
    hmT = [target(HMN, HMN), target(HMN, HMN)]

  /* ---------- scene bake; re-baked in slivers as drifts grow ---------- */
  const blendP = prog('v-quad', 'f-xf')
  const bake = {
    cur: 0,
    job: null,
    fade: 1,
    wait: 0,
    elapsed: (+Q.get('minutes') || 0) * 60,
    SPP: 16,
    ready: false,
    acc() {
      return 0.12 + 0.88 * (1 - Math.exp(-this.elapsed / 1500))
    },
    start(first) {
      const slot = first ? 0 : 1 - this.cur
      const a = this.acc()
      const hm = hmT[slot]
      gl.disable(gl.BLEND)
      pass(P.hm, hm, { uAcc: a })
      gl.bindFramebuffer(gl.FRAMEBUFFER, R.bakes[slot].f)
      gl.viewport(0, 0, R.W, R.H)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      this.job = { slot, a, i: 0, first, tiles: first ? 1 : 20 }
      if (first) {
        this.ready = false
        this.fade = 1
        this.cur = 0
      }
    },
    tile() {
      const j = this.job,
        s = Math.floor(j.i / j.tiles),
        t = j.i % j.tiles,
        D = R.bakes[j.slot]
      const rx = ((s * 0.7548776662 + 0.5) % 1) - 0.5,
        ry = ((s * 0.569840291 + 0.5) % 1) - 0.5
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE)
      gl.blendColor(0, 0, 0, 1 / this.SPP)
      gl.enable(gl.SCISSOR_TEST)
      const cw = Math.ceil(R.W / (j.tiles > 1 ? 5 : 1)),
        ch = Math.ceil(R.H / (j.tiles > 1 ? 4 : 1))
      gl.scissor((t % 5) * cw, Math.floor(t / 5) * ch, cw, ch)
      pass(P.bake, D, cam, {
        uHM: hmT[j.slot],
        uRes: [R.W, R.H],
        uJit: [rx, ry],
        uAsp: R.asp,
        uAcc: j.a,
      })
      gl.disable(gl.SCISSOR_TEST)
      gl.disable(gl.BLEND)
      if (++j.i >= j.tiles * this.SPP) {
        this.job = null
        if (j.first) {
          this.ready = true
          this.view()
        } else {
          this.fade = 0
          this.from = this.cur
          this.cur = j.slot
        }
      }
    },
    view() {
      if (this.fade >= 1) {
        this.src = R.bakes[this.cur]
        return
      }
      const a = R.bakes[this.from].ts,
        b = R.bakes[this.cur].ts
      pass(blendP, R.bakes[2], {
        a0: a[0],
        a1: a[1],
        a2: a[2],
        a3: a[3],
        b0: b[0],
        b1: b[1],
        b2: b[2],
        b3: b[3],
        k: sm(this.fade),
      })
      this.src = R.bakes[2]
    },
    step(dt) {
      this.elapsed += dt * (0.4 + 1.6 * weather.D)
      if (this.fade < 1) {
        this.fade = Math.min(1, this.fade + dt / 14)
        this.view()
        this.wait = 0
      } else if (this.job) this.tile()
      else if ((this.wait += dt) > 45 && this.acc() < 0.985) {
        this.wait = 0
        this.start(false)
      }
    },
  }

  /* ---------- particles ---------- */
  function system(n, mode, min, max, o) {
    const st = new Float32Array(n * 8),
      sd = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      const k = i * 8
      st[k] = rng(min[0], max[0])
      st[k + 1] = rng(min[1], max[1])
      st[k + 2] = rng(min[2], max[2])
      st[k + 3] = mode ? Math.random() : 0
      st[k + 4] = 6
      st[k + 7] = mode ? rng(0.7, 2.5) : 1
      for (let j = 0; j < 4; j++) sd[i * 4 + j] = Math.random()
    }
    const seed = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, seed)
    gl.bufferData(gl.ARRAY_BUFFER, sd, gl.STATIC_DRAW)
    const mk = () => {
      const b = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, b)
      gl.bufferData(gl.ARRAY_BUFFER, st, gl.DYNAMIC_COPY)
      const v = [0, 1].map((d) => {
        const a = gl.createVertexArray()
        gl.bindVertexArray(a)
        gl.bindBuffer(gl.ARRAY_BUFFER, b)
        for (let i = 0; i < 2; i++) {
          gl.enableVertexAttribArray(i)
          gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16)
          gl.vertexAttribDivisor(i, d)
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, seed)
        gl.enableVertexAttribArray(2)
        gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0)
        gl.vertexAttribDivisor(2, d)
        return a
      })
      const t = gl.createTransformFeedback()
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, t)
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, b)
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null)
      return { b, v, t }
    }
    const s = { n, mode, min, max, o, a: mk(), b: mk() }
    gl.bindVertexArray(null)
    gl.bindBuffer(gl.ARRAY_BUFFER, null)
    return s
  }
  const systems = [
    system(190000, 0, [-23, -0.3, 7.5], [23, 13, 33], {
      uFade: [7.6, 11, 29, 33],
      uSize: 0.0076,
      uGain: 5.6,
    }), // yard, lit by the flood
    system(34000, 0, [-9.5, -0.3, 2], [9.5, 7.5, 13], {
      uFade: [2.1, 3.6, 9, 12.8],
      uSize: 0.0042,
      uGain: 5.0,
    }), // mid-field
    system(2600, 0, [-3.4, 0.4, 0.15], [3.4, 4.9, 4.2], {
      uFade: [0.35, 0.7, 2.6, 4.1],
      uSize: 0.0032,
      uGain: 3.2,
    }), // close to the house
    system(150, 0, [-0.75, 2.0, 0.14], [0.75, 3.6, 1.0], {
      uFade: [0.16, 0.24, 0.62, 0.98],
      uSize: 0.0032,
      uGain: 2.0,
    }), // brushing past the lens
    system(52000, 1, [-15, 0, 2], [13, 1, 24], {
      uFade: [3, 11, 26, 32],
      uSize: 0.0064,
      uGain: 5.0,
    }), // spindrift and roof plumes
  ]

  /* ---------- wind bookkeeping ---------- */
  const off = {
    uOA: [0, 0, 0],
    uOB: [0.3, 0.1, 0.7],
    uOC: [0.6, 0.4, 0.2],
    uO1: [0, 0.5, 0],
    uO2: [0.2, 0.8, 0.4],
    uO3: [0.7, 0.1, 0.9],
    uO4: [0.1, 0.2, 0.3],
  }
  for (const k in off) off[k] = off[k].map(() => Math.random())
  const fract = (x) => x - Math.floor(x)
  let time = rng(0, 400),
    frame = 0,
    wd = [1, 0]
  function advect(dt) {
    const w = weather,
      c = Math.cos(w.dir),
      s = Math.sin(w.dir)
    wd = [c, s]
    const V = w.W
    const mv = (k, T, f, vy) => {
      const o = off[k]
      o[0] = fract(o[0] + (c * V * f * dt) / T)
      o[1] = fract(o[1] + (vy * dt) / T)
      o[2] = fract(o[2] + (s * V * f * dt) / T)
    }
    mv('uOA', 36, 0.55, 0.5)
    mv('uOB', 13, 0.68, -0.45)
    mv('uOC', 4.6, 0.78, 0.35) // eddies ride slower than the wind that carries snow through them
    mv('uO1', 31, 0.8 * 0.48, -0.5)
    mv('uO2', 12.5, 0.95 * 0.48, -0.8)
    mv('uO3', 4.7, 0.88 * 0.48, -0.9)
    mv('uO4', 6.5, 0.62 * 0.2, 0.25)
  }
  const windU = () => ({
    uCurl: tCurl,
    uNoise: tNoise,
    uHM: hmT[bake.cur],
    ...off,
    uWd: wd,
    uW: weather.W,
    uTurb: 0.86 + 0.14 * weather.gust,
    uTime: time % 4096,
    uGust: weather.gust,
  })
  function simulate(dt, wu) {
    gl.enable(gl.RASTERIZER_DISCARD)
    for (const s of systems) {
      use(P.sim, [
        wu,
        { uDt: dt, uSeedT: Math.random() * 777, uMin: s.min, uMax: s.max, uMode: s.mode },
      ])
      gl.bindVertexArray(s.a.v[0])
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, s.b.t)
      gl.beginTransformFeedback(gl.POINTS)
      gl.drawArrays(gl.POINTS, 0, Math.ceil(s.n * lv[qi].n))
      gl.endTransformFeedback()
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null)
      ;[s.a, s.b] = [s.b, s.a]
    }
    gl.disable(gl.RASTERIZER_DISCARD)
    gl.bindVertexArray(null)
  }

  /* ---------- moisture on the dome ---------- */
  const drops = Array.from({ length: 10 }, () => ({ a: 0 }))
  let nextDrop = rng(3, 12)
  const u1 = new Float32Array(40),
    u2 = new Float32Array(40)
  function lens(dt) {
    nextDrop -= dt * (0.4 + 1.5 * weather.D)
    if (nextDrop < 0) {
      nextDrop = rng(5, 10) + expo(9)
      const d = drops.find((x) => x.a <= 0)
      if (d) {
        const flake = Math.random() < 0.65
        Object.assign(d, {
          x: rng(0.03, 0.97),
          y: rng(0.04, 0.96),
          r: flake ? rng(0.012, 0.034) : rng(0.016, 0.052),
          a: 1,
          age: 0,
          life: flake ? rng(7, 20) : rng(22, 60),
          flake,
          sq: rng(0.72, 1.25),
          s: rng(0, 99),
          vy: 0,
        })
      }
    }
    drops.forEach((d, i) => {
      let k = 0
      if (d.a > 0) {
        d.age += dt
        const q = d.age / d.life
        if (q >= 1) d.a = 0
        k = sm(d.age / 0.1) * (1 - sm((q - 0.45) / 0.55))
        if (!d.flake && d.r > 0.036) {
          d.vy = Math.max(0, d.vy + rng(-0.0006, 0.0008))
          d.y -= d.vy * dt * 2
        }
        if (d.flake) d.r *= 1 - 0.012 * dt
      }
      u1.set([d.x || 0, d.y || 0, d.r || 0.01, k * 0.85], i * 4)
      u2.set([d.sq || 1, d.s || 0, d.flake ? 0.25 : 0.95, d.flake ? 0.55 : 0.16], i * 4)
    })
  }

  /* ---------- one camera frame ---------- */
  let aeInit = 1,
    intro = 1
  function tick(dt) {
    frame++
    time += dt
    weather.step(dt)
    advect(dt)
    lens(dt)
    bake.step(dt)
    const wu = windU(),
      w = weather
    const st = {
      uSig: w.sig,
      uAmb: 0.00016 + 0.00022 * w.D,
      uWinI: 0.02,
      uLamp: w.lamp,
      uAsp: R.asp,
      uF2: cam.uF2,
      uRes: [R.W, R.H],
      uDt: dt,
      uFrame: frame % 1024,
    }
    gl.disable(gl.BLEND)
    simulate(dt, wu)
    const B = bake.src
    ;[R.v0, R.v1] = [R.v1, R.v0]
    pass(P.vol, R.v0, wu, cam, st, {
      uDep: B.ts[0],
      uHist: R.v1,
      uHistW: aeInit ? 0 : 0.42,
      uSteps: lv[qi].steps,
    })
    pass(P.comp, R.comp, wu, cam, st, {
      uA0: B.ts[0],
      uA1: B.ts[1],
      uA2: B.ts[2],
      uA3: B.ts[3],
      uVol: R.v0,
      uVRes: [R.v0.w, R.v0.h],
    })
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    for (const s of systems) {
      const fr = s.mode
        ? clamp(0.12 + 1.0 * w.gust, 0, 1.07)
        : clamp(0.2 + 1.05 * w.D + 0.3 * (w.wv || 0), 0, 1.07)
      use(P.flake, [
        wu,
        cam,
        st,
        s.o,
        { uMode: s.mode, uVol: R.v0, uDep: B.ts[0], uExp: 0.019, uFrac: fr, uAper: 0.0021 },
      ])
      gl.bindVertexArray(s.a.v[1])
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.ceil(s.n * lv[qi].n))
    }
    gl.disable(gl.BLEND)
    let src = R.comp
    for (const b of R.bl) {
      pass(P.down, b, { uT: src, uPx: src.px })
      src = b
    }
    let up = R.bl[5]
    for (let i = 4; i >= 0; i--) {
      pass(P.up, R.bu[i], { uT: up, uB: R.bl[i], uPx: up.px, uK: 0.62 })
      up = R.bu[i]
    }
    ae.reverse()
    pass(P.ae, ae[0], { uT: R.bl[4], uPrev: ae[1], uDt: dt, uInit: aeInit })
    pass(P.sensor, R.sen, st, {
      uT: R.comp,
      uB1: R.bu[0],
      uB2: R.bu[2],
      uAE: ae[0],
      uTime: time % 4096,
      uDrop: u1,
      uDrop2: u2,
    })
    ;[R.h0, R.h1] = [R.h1, R.h0]
    pass(P.nr, R.h0, { uT: R.sen, uH: R.h1, uK: aeInit ? 0 : 0.3 })
    const q = 0.02 + 0.012 * w.D
    pass(P.dct, R.d0, { uT: R.h0, uPass: 0, uQ: q })
    pass(P.dct, R.d1, { uT: R.d0, uPass: 1, uQ: q })
    pass(P.dct, R.d0, { uT: R.d1, uPass: 2, uQ: q })
    pass(P.dct, R.d1, { uT: R.d0, uPass: 3, uQ: q })
    intro = Math.min(1, intro + dt / 1.2)
    pass(P.show, null, { uT: R.d1, uIn: sm(intro) })
    aeInit = 0
  }

  /* ---------- layout: fill the window near 16:9, letterbox otherwise ---------- */
  function layout() {
    const w = innerWidth,
      h = innerHeight,
      a = w / h,
      A = 16 / 9
    let cw, ch
    if (a > 1.5 && a < 2.05) {
      if (a > A) {
        cw = w
        ch = w / A
      } else {
        ch = h
        cw = h * A
      }
    } else if (a > A) {
      ch = h
      cw = h * A
    } else {
      cw = w
      ch = w / A
    }
    Object.assign(canvas.style, {
      width: cw + 'px',
      height: ch + 'px',
      left: (w - cw) / 2 + 'px',
      top: (h - ch) / 2 + 'px',
    })
    const dpr = Math.min(devicePixelRatio || 1, 2)
    const W = Math.min(Math.round(cw * dpr), 2560),
      H = Math.round(W / A)
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W
      canvas.height = H
      if (R && bake.ready) pass(P.show, null, { uT: R.d1, uIn: sm(intro) })
    }
  }
  addEventListener('resize', layout)

  /* ---------- loop: 30 fps sensor, quality steps down if the GPU can't keep up ---------- */

  let last = -40,
    slow = 0,
    okT = 0
  function loop(now) {
    if (!bake.ready) {
      bake.tile()
      return
    }
    const e = (now - last) / 1000
    if (e < 0.0295) return
    last = now
    tick(clamp(e, 1 / 60, 1 / 15))
    if (e > 0.045) slow += e
    else slow = Math.max(0, slow - e * 0.6)
    okT += e
    if (slow > 4 && okT > 6 && qi < 3 && !Q.has('q')) {
      qi++
      slow = okT = 0
      build()
    }
  }
  // Prepare the snow and terrain before scheduling the first visible frame.
  function prepare() {
    bake.tile()
    if (!bake.ready) {
      requestAnimationFrame(prepare)
      return
    }
    for (let i = 0; i < 90; i++) {
      time += 1 / 30
      weather.step(1 / 30)
      advect(1 / 30)
      simulate(1 / 30, windU())
    }
    play(loop)
  }
  layout()
  build()
  requestAnimationFrame(prepare)
}
try {
  startCamera()
} catch (error) {
  console.error(error)
  fail('The simulated camera could not start on this graphics driver.')
}
