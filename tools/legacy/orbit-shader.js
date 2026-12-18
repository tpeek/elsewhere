// The orbital basis is constant across the screen. Compute it on the four
// vertices, then interpolate the camera ray instead of rotating each pixel.
export const vertex = `
  attribute vec2 position;
  uniform vec2 location;
  uniform float heading;
  varying vec3 ray;
  varying vec3 up;
  varying vec2 uv;
  void main() {
    float a = location.x, b = location.y;
    up = vec3(cos(a)*sin(b), sin(a), cos(a)*cos(b));
    vec3 east = vec3(cos(b), 0., -sin(b));
    vec3 north = cross(up, east);
    vec3 right = east*cos(heading) - north*sin(heading);
    vec3 forward = east*sin(heading) + north*cos(heading);
    float y = position.y*.5205671;
    ray = right*(position.x*.821948) + forward*(y*.573576+.819152)
        + up*(y*.819152-.573576);
    uv = position*.5+.5;
    gl_Position = vec4(position, 0., 1.);
  }
`

// One sphere intersection and a rim approximation replace the atmospheric
// integration. Sample each global map directly without regional tile uploads.
export const fragment = `
  precision highp float;
  varying vec3 ray;
  varying vec3 up;
  varying vec2 uv;
  uniform vec3 sun;
  uniform float cloudOffset;
  uniform sampler2D dayMap, nightMap, cloudMap, detailMap;
  float hash(vec2 cell) {
    vec3 h = fract(cell.xyx*vec3(.1031,.1030,.0973));
    h += dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
  }
  // Integer longitude cycles keep the seam closed. Each layer uses a
  // different orientation so the grid of the noise texture does not show.
  float wisps(vec2 point) {
    return texture2D(detailMap,point).r - .5;
  }
  void main() {
    vec3 dir = normalize(ray);
    vec3 origin = 1.0659237*up;
    float along = -dot(origin, dir);
    float disc = along*along - 0.136193334;
    vec3 color;
    if (disc < 0. || along <= 0.) {
      vec2 cell = floor(uv*vec2(480.,304.));
      float star = step(.999,hash(cell));
      float glow = exp(min(disc,0.)*103.);
      color = vec3(.014,.022,.044) + .27*star + vec3(.14,.37,.68)*glow;
    } else {
      float facing = sqrt(disc);
      vec3 n = origin + (along-facing)*dir;
      vec2 p = vec2(.5+atan(n.x,n.z)*.15915494,.5-asin(clamp(n.y,-1.,1.))*.31830989);
      float mu = dot(n,sun);
      float day = smoothstep(-.12,.16,mu);
      vec3 land = texture2D(dayMap,p).rgb;
      float water = 1.-smoothstep(.028,.085,max(land.r,max(land.g,land.b)));
      land = mix(land,vec3(.09,.23,.34),water);
      vec2 cloudUV = p+vec2(cloudOffset,0.);
      vec2 q = cloudUV*vec2(1.,.5);
      float broad = wisps(mat2(10.,6.,-6.,10.)*q);
      float mid = wisps(mat2(-12.,25.,-25.,-12.)*q);
      float fine = wisps(mat2(51.,-32.,32.,51.)*q);
      float edge = wisps(mat2(76.,93.,-93.,76.)*q);
      float density = texture2D(cloudMap,cloudUV+vec2(mid,fine)*vec2(.00042,.00084)).r;
      float detail = .13*broad+.17*mid+.14*fine+.08*edge;
      float cloud = smoothstep(.16,.9,density+detail);
      vec3 lit = mix(land,vec3(.96,.93,.88),cloud)*(.54+.46*max(mu,0.));
      float city = smoothstep(.2,.74,texture2D(nightMap,p).r);
      vec3 night = lit*vec3(.035,.05,.085)+vec3(1.,.68,.29)*city*(1.-.75*cloud);
      float rim = 1.-facing;
      vec3 air = mix(vec3(.04,.11,.21),vec3(.34,.61,.88),day);
      color = mix(mix(night,lit,day),air,rim*rim*rim*.76);
    }
    gl_FragColor = vec4(color,1.);
  }
`
