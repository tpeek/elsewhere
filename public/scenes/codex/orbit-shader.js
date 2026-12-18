export const vertex = `
    attribute vec2 position;
    varying vec2 uv;
    void main(){uv=position*.5+.5;gl_Position=vec4(position,0.,1.);}
  `
export const fragment = `
    precision highp float;
    varying vec2 uv;
    uniform sampler2D dayMap;
    uniform sampler2D nightMap;
    uniform sampler2D cloudMap;
    uniform sampler2D detailMap;
    uniform vec3 tileInfo;
    uniform vec2 location;
    uniform float heading;
    uniform vec3 sun;
    uniform float cloudOffset;
    const float PI=3.14159265359;
    const float D=1.0659237;
    const float F=.5205671;
    const float ATM=1.0188;
    const float CLOUD=1.0013;
    // Local east, north and radial-up basis in Earth-fixed coordinates.
    vec3 geographic(vec3 p){
      float a=location.x,b=location.y;
      vec3 east=vec3(cos(b),0.,-sin(b));
      vec3 north=vec3(-sin(a)*sin(b),cos(a),-sin(a)*cos(b));
      vec3 up=vec3(cos(a)*sin(b),sin(a),cos(a)*cos(b));
      float e=p.x*cos(heading)+p.y*sin(heading);
      float n=-p.x*sin(heading)+p.y*cos(heading);
      return east*e+north*n+up*p.z;
    }
    vec2 mapUV(vec3 n){
      return vec2(atan(n.x,n.z)/(2.*PI)+.5,.5-asin(clamp(n.y,-1.,1.))/PI);
    }
    float hashCloud(vec2 p){
      vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
      q+=dot(q,q.yxz+33.33);return fract((q.x+q.y)*q.z);
    }
    float cloudNoise(vec2 p){
      vec2 i=floor(p), f=fract(p);
      f=f*f*(3.-2.*f);
      // Bilinear value noise adds fine structure below the satellite pixel scale.
      float a=hashCloud(i), b=hashCloud(i+vec2(1.,0.));
      float c=hashCloud(i+vec2(0.,1.)), d=hashCloud(i+vec2(1.));
      return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
    }
    float cloudDensity(vec3 n){
      vec2 p=mapUV(n);p.x=fract(p.x+cloudOffset);
      float c=texture2D(cloudMap,p).r;
      // Break up the edges of the observed cloud field.
      float wisps=cloudNoise(p*vec2(2600.,1300.))*.55
        +cloudNoise(p*vec2(6200.,3100.))*.30
        +cloudNoise(p*vec2(14000.,7000.))*.15;
      c=clamp(c+(wisps-.5)*.32*smoothstep(.015,.17,c),0.,1.);
      return smoothstep(.20,.94,c);
    }
    vec3 surfaceColor(vec2 p){
      vec3 base=texture2D(dayMap,p).rgb;
      vec2 local=p*vec2(4.,2.)-tileInfo.xy;
      vec2 edge=min(local,1.-local);
      float blend=tileInfo.z*smoothstep(0.,.025,min(edge.x,edge.y));
      vec3 detail=texture2D(detailMap,clamp(local,0.,1.)).rgb;
      return mix(base,detail,blend);
    }
    // Exponential density profiles and a curved-atmosphere approximation for sunlight.
    vec2 sunDepth(float radius,float mu){
      float tangent2=radius*radius*(1.-mu*mu);
      if(mu<0. && tangent2<1.) return vec2(1.e5);
      vec2 scale=vec2(.00126,.00019);
      vec2 density=exp(-(radius-1.)/scale);
      vec2 path=2.*scale/(max(mu,0.)+sqrt(max(mu,0.)*max(mu,0.)+2.*scale/radius));
      vec2 depth=density*path;
      if(mu<0.){
        float tangent=sqrt(max(tangent2,1.));
        vec2 tangentDepth=sqrt(2.*PI*tangent*scale)*exp(-(tangent-1.)/scale);
        depth=max(vec2(0.),tangentDepth-depth);
      }
      return depth;
    }
    vec3 transmission(vec2 depth){
      return exp(-vec3(37.,86.,211.)*depth.x-vec3(22.)*depth.y);
    }
    float hash(vec2 p){
      vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
      q+=dot(q,q.yxz+33.33);return fract((q.x+q.y)*q.z);
    }
    void main(){
      vec2 q=uv*2.-1.;
      float tilt=.9599311;
      vec3 ray=normalize(vec3(q.x*F*(1200./760.),
        q.y*F*cos(tilt)+sin(tilt),q.y*F*sin(tilt)-cos(tilt)));
      vec3 origin=vec3(0.,0.,D);
      vec3 geoRay=geographic(ray);
      float along=-dot(origin,ray);
      float impact=length(origin+along*ray);
      vec3 sky=vec3(.0004,.0007,.0015);
      vec2 cell=floor(uv*vec2(780.,494.));
      float star=step(.9991,hash(cell))*(.035+.12*hash(cell+17.));
      sky+=vec3(.82,.89,1.)*star;
      float sunDot=dot(normalize(geoRay),sun);
      sky+=vec3(1.,.78,.48)*pow(max(sunDot,0.),1200.)*.2;
      sky+=vec3(1.,.91,.75)*smoothstep(.99998,.99999,sunDot)*3.;
      vec3 radiance=sky;
      if(along>0. && impact<ATM){
        float entry=along-sqrt(max(0.,ATM*ATM-impact*impact));
        float exit=along+sqrt(max(0.,ATM*ATM-impact*impact));
        bool ground=impact<1.;
        float groundDist=along-sqrt(max(0.,1.-impact*impact));
        float end=ground?groundDist:exit;
        vec3 background=ground?vec3(0.):sky;
        if(ground){
          vec3 local=normalize(origin+groundDist*ray);
          vec3 n=normalize(geographic(local));
          vec2 tex=mapUV(n);
          vec3 srgb=surfaceColor(tex);
          float ocean=1.-smoothstep(.028,.085,max(srgb.r,max(srgb.g,srgb.b)));
          vec3 albedo=pow(max(srgb,vec3(0.)),vec3(2.2));
          albedo=mix(albedo,vec3(.008,.055,.115),ocean);
          float mu=dot(n,sun);
          vec2 depth=sunDepth(1.00001,mu);
          vec3 direct=transmission(depth)*max(mu,0.)*1.35;
          // Light from the cloud layer is projected onto the surface.
          float cloudTravel=-mu+sqrt(max(0.,mu*mu+CLOUD*CLOUD-1.));
          vec3 cloudPoint=normalize(n+sun*cloudTravel);
          float shadow=cloudDensity(cloudPoint);
          direct*=1.-shadow*.55;
          vec3 ambient=vec3(.035,.055,.095)*max(0.,1.+mu)*.65;
          background=albedo*(direct+ambient);
          vec3 view=normalize(-geoRay);
          vec3 halfV=normalize(sun+view);
          float nh=max(dot(n,halfV),0.);
          float nv=max(dot(n,view),.015);
          float fresnel=.02+.98*pow(1.-max(dot(view,halfV),0.),5.);
          // Broad wind-roughened ocean reflection, attenuated beneath clouds.
          float spec=pow(nh,180.)*.65+pow(nh,28.)*.035;
          background+=vec3(1.,.91,.73)*spec*fresnel*ocean*max(mu,0.)*(1.-shadow*.8)*2.;
          vec3 lights=texture2D(nightMap,tex).rgb;
          float urban=smoothstep(.20,.75,max(lights.r,lights.g));
          background+=vec3(1.,.55,.19)*urban*(1.-smoothstep(-.12,.04,mu))*.65*(1.-shadow*.7);
        }
        // Clouds occupy their own spherical shell, with parallax and sunlit tops.
        float cloudDist=along-sqrt(max(0.,CLOUD*CLOUD-impact*impact));
        if(impact<CLOUD && cloudDist>0. && cloudDist<end){
          vec3 cp=normalize(geographic(normalize(origin+cloudDist*ray)));
          float density=cloudDensity(cp);
          float mu=dot(cp,sun);
          float facing=max(.12,dot(normalize(origin+cloudDist*ray),-ray));
          float opacity=1.-exp(-density*1.25/facing);
          vec3 illumination=transmission(sunDepth(CLOUD,mu))*max(mu,0.)*1.5;
          // Sample toward the sun to shade the thicker sides of cloud banks.
          vec3 tangentSun=normalize(sun-cp*mu+vec3(.00001));
          float ahead=cloudDensity(normalize(cp+tangentSun*.00065));
          float selfShade=exp(-max(0.,ahead-density*.55)*1.25);
          vec3 cloudLight=vec3(.82,.86,.9)*(illumination*selfShade+
            vec3(.025,.04,.07)*max(0.,1.+mu));
          background=mix(background,cloudLight,opacity);
        }
        // Single-scattering integration along the visible atmospheric segment.
        vec2 viewDepth=vec2(0.);
        vec3 scatter=vec3(0.);
        float stepSize=(end-entry)/6.;
        float ct=dot(normalize(geoRay),sun);
        float phaseR=3./(16.*PI)*(1.+ct*ct);
        float g=.76;
        float phaseM=(1.-g*g)/(4.*PI*pow(max(.001,1.+g*g-2.*g*ct),1.5));
        for(int i=0;i<6;i++){
          float t=entry+(float(i)+.5)*stepSize;
          vec3 p=origin+t*ray;
          float radius=length(p);
          vec3 normal=normalize(geographic(p));
          vec2 rho=exp(-(radius-1.)/vec2(.00126,.00019));
          vec2 segment=rho*stepSize;
          vec2 solar=sunDepth(radius,dot(normal,sun));
          vec3 tr=transmission(viewDepth+segment*.5+solar);
          scatter+=tr*(vec3(37.,86.,211.)*segment.x*phaseR+
            vec3(22.)*segment.y*phaseM);
          viewDepth+=segment;
        }
        radiance=background*transmission(viewDepth)+scatter*1.6;
      }
      // Encode linear radiance for the sRGB canvas.
      gl_FragColor=vec4(pow(max(radiance,vec3(0.)),vec3(1./2.2)),1.);
    }
  `
