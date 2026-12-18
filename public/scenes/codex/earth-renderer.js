/* Perspective view from a low-Earth-orbit camera. Textures are local NASA composites. */

'use strict'
const legacy = typeof document !== 'undefined' && document.body.classList.contains('legacy')
const PI = Math.PI,
  TAU = 2 * PI,
  DIST = 1 + 420 / 6371,
  TANGENT = Math.tan((55 * PI) / 360)
// A circular 420 km orbit in a fixed inertial plane, at real-time speed.
const ORBIT_SECONDS = 92.7 * 60
const INCLINATION = (51.6 * PI) / 180,
  ORBIT_RATE = TAU / ORBIT_SECONDS
// Sixteen revolutions close the ground track. The simulated Earth rotation
// is about 3% slower than sidereal rotation to make the loop seamless.
const LOOP_SECONDS = 16 * ORBIT_SECONDS,
  EARTH_RATE = TAU / LOOP_SECONDS
function loopTime(time) {
  return ((time % LOOP_SECONDS) + LOOP_SECONDS) % LOOP_SECONDS
}
function sunLongitude(time) {
  return 0.55 - EARTH_RATE * loopTime(time)
}
function sunDot(p, time) {
  return (
    Math.sin(p.lat) * Math.sin(0.16) +
    Math.cos(p.lat) * Math.cos(0.16) * Math.cos(p.lon - sunLongitude(time))
  )
}
function orbit(time) {
  time = loopTime(time)
  const phase = time * ORBIT_RATE + 0.48
  const si = Math.sin(INCLINATION),
    ci = Math.cos(INCLINATION)
  const lat = Math.asin(si * Math.sin(phase))
  const lon = Math.atan2(ci * Math.sin(phase), Math.cos(phase)) - 0.9 - EARTH_RATE * time
  // Earth-fixed velocity defines the camera's forward direction.
  const east = (ci * ORBIT_RATE) / Math.cos(lat) - EARTH_RATE * Math.cos(lat)
  const north = (si * Math.cos(phase) * ORBIT_RATE) / Math.cos(lat)
  return {
    lat,
    lon,
    heading: Math.atan2(east, north),
  }
}
const vertex = `
    attribute vec2 position;
    varying vec2 uv;
    void main(){uv=position*.5+.5;gl_Position=vec4(position,0.,1.);}
  `
const fragment = `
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
      #ifdef LEGACY
      float wisps=cloudNoise(p*vec2(3800.,1900.));
      #else
      float wisps=cloudNoise(p*vec2(2600.,1300.))*.55
        +cloudNoise(p*vec2(6200.,3100.))*.30
        +cloudNoise(p*vec2(14000.,7000.))*.15;
      #endif
      c=clamp(c+(wisps-.5)*.32*smoothstep(.015,.17,c),0.,1.);
      return smoothstep(.20,.94,c);
    }
    vec3 surfaceColor(vec2 p){
      vec3 base=texture2D(dayMap,p).rgb;
      #ifdef LEGACY
      return base;
      #else
      vec2 local=p*vec2(4.,2.)-tileInfo.xy;
      vec2 edge=min(local,1.-local);
      float blend=tileInfo.z*smoothstep(0.,.025,min(edge.x,edge.y));
      vec3 detail=texture2D(detailMap,clamp(local,0.,1.)).rgb;
      return mix(base,detail,blend);
      #endif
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
function makeGL(canvas, images, invalidate) {
  const options = {
    alpha: false,
    antialias: false,
    preserveDrawingBuffer: true,
  }
  const gl =
    canvas.getContext('webgl', options) ||
    (legacy && canvas.getContext('experimental-webgl', options))
  if (!gl) return null
  if (legacy) {
    const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)
    if (!precision || precision.precision < 20) return null
  }
  function shader(type, source) {
    const s = gl.createShader(type)
    gl.shaderSource(s, source)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s))
    return s
  }
  const program = gl.createProgram()
  gl.attachShader(program, shader(gl.VERTEX_SHADER, vertex))
  gl.attachShader(
    program,
    shader(gl.FRAGMENT_SHADER, legacy ? '#define LEGACY 1\n' + fragment : fragment),
  )
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const pos = gl.getAttribLocation(program, 'position')
  gl.enableVertexAttribArray(pos)
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0)
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  images.forEach((image, i) => {
    let source = image
    if (image.width > max) {
      source = document.createElement('canvas')
      source.width = max
      source.height = max / 2
      source.getContext('2d').drawImage(image, 0, 0, source.width, source.height)
    }
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.uniform1i(gl.getUniformLocation(program, ['dayMap', 'nightMap', 'cloudMap'][i]), i)
  })
  const anisotropy = !legacy && gl.getExtension('EXT_texture_filter_anisotropic')
  function sharpenSampling() {
    if (anisotropy)
      gl.texParameterf(
        gl.TEXTURE_2D,
        anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(8, gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)),
      )
  }
  gl.activeTexture(gl.TEXTURE0)
  sharpenSampling()
  gl.activeTexture(gl.TEXTURE0 + 3)
  const detailTexture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, detailTexture)
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGB,
    1,
    1,
    0,
    gl.RGB,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0]),
  )
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.uniform1i(gl.getUniformLocation(program, 'detailMap'), 3)
  const tileInfo = gl.getUniformLocation(program, 'tileInfo')
  let requested = '',
    available = ''
  function requestTile(lat, lon) {
    const u = (((lon / TAU + 0.5) % 1) + 1) % 1
    const x = Math.min(3, Math.floor(u * 4))
    const y = Math.max(0, Math.min(1, Math.floor((0.5 - lat / PI) * 2)))
    const key = x + '-' + y
    if (max >= 4096 && key !== requested) {
      requested = key
      const image = new Image()
      image.onload = () => {
        if (requested !== key || gl.isContextLost()) return
        gl.activeTexture(gl.TEXTURE0 + 3)
        gl.bindTexture(gl.TEXTURE_2D, detailTexture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image)
        gl.generateMipmap(gl.TEXTURE_2D)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
        sharpenSampling()
        available = key
        invalidate()
      }
      image.src = new URL('../earth/' + key + '.jpg', import.meta.url).href
    }
    gl.uniform3f(tileInfo, x, y, available === key ? 1 : 0)
  }
  const location = gl.getUniformLocation(program, 'location')
  const offset = gl.getUniformLocation(program, 'cloudOffset')
  const heading = gl.getUniformLocation(program, 'heading')
  const sun = gl.getUniformLocation(program, 'sun')
  return (lat, lon, time, direction) => {
    gl.viewport(0, 0, canvas.width, canvas.height)
    if (!legacy) requestTile(lat, lon)
    const solar = sunLongitude(time)
    gl.uniform1f(heading, direction)
    gl.uniform3f(
      sun,
      Math.sin(solar) * Math.cos(0.16),
      Math.sin(0.16),
      Math.cos(solar) * Math.cos(0.16),
    )
    gl.uniform2f(location, lat, lon)
    gl.uniform1f(offset, Math.sin((loopTime(time) * TAU) / LOOP_SECONDS) * 0.001)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
}
// Software projection for browsers without WebGL. Geometry is calculated once.
function makeCPU(canvas, images) {
  const w = canvas.width,
    h = canvas.height,
    ctx = canvas.getContext('2d')
  const out = ctx.createImageData(w, h),
    data = out.data
  const maps = images.map((img, index) => {
    const c = document.createElement('canvas')
    // The cloud layer fills most of the view, even over the open ocean.
    c.width = Math.min(img.width, legacy && index !== 2 ? 1024 : 4096)
    c.height = c.width / 2
    const g = c.getContext('2d')
    g.drawImage(img, 0, 0, c.width, c.height)
    return { w: c.width, h: c.height, p: g.getImageData(0, 0, c.width, c.height).data }
  })
  const samples = []
  const tilt = (55 * PI) / 180,
    ca = Math.cos(tilt),
    sa = Math.sin(tilt)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = (((x + 0.5) / w) * 2 - 1) * TANGENT * (1200 / 760),
        b = (1 - ((y + 0.5) / h) * 2) * TANGENT
      let rx = a,
        ry = b * ca + sa,
        rz = b * sa - ca
      const length = Math.sqrt(rx * rx + ry * ry + rz * rz)
      rx /= length
      ry /= length
      rz /= length
      const along = -DIST * rz,
        impact = Math.sqrt(Math.max(0, DIST * DIST - along * along))
      if (along > 0 && impact < 1) {
        const d = along - Math.sqrt(1 - impact * impact)
        const nx = d * rx,
          ny = d * ry,
          nz = DIST + d * rz
        const facing = Math.max(0, -nx * rx - ny * ry - nz * rz)
        samples.push([nx, ny, nz, Math.pow(1 - facing, 3), (y * w + x) * 4])
      } else {
        const glow = along > 0 ? Math.exp(-Math.max(0, impact - 1) / 0.0055) * 0.8 : 0
        const k = (y * w + x) * 4
        data[k] = 1 + glow * 35
        data[k + 1] = 2 + glow * 85
        data[k + 2] = 4 + glow * 150
        data[k + 3] = 255
      }
    }
  const base = new Uint8ClampedArray(data)
  function sample(map, u, v, channel) {
    const x = u * map.w - 0.5,
      y = Math.max(0, Math.min(map.h - 1, v * map.h - 0.5))
    const ix = Math.floor(x),
      iy = Math.floor(y),
      fx = x - ix,
      fy = y - iy
    const x0 = (ix + map.w) % map.w,
      x1 = (x0 + 1) % map.w,
      y1 = Math.min(iy + 1, map.h - 1)
    const a = map.p[(iy * map.w + x0) * 4 + channel],
      b = map.p[(iy * map.w + x1) * 4 + channel]
    const d = map.p[(y1 * map.w + x0) * 4 + channel],
      e = map.p[(y1 * map.w + x1) * 4 + channel]
    return (a + (b - a) * fx) * (1 - fy) + (d + (e - d) * fx) * fy
  }
  return (lat, lon, time, heading) => {
    data.set(base)
    const a = Math.sin(lat),
      b = Math.cos(lat),
      sl = Math.sin(lon),
      cl = Math.cos(lon)
    const sh = Math.sin(heading),
      ch = Math.cos(heading),
      solar = sunLongitude(time)
    const sun = [Math.sin(solar) * Math.cos(0.16), Math.sin(0.16), Math.cos(solar) * Math.cos(0.16)]
    for (const [sx, sy, z, haze, k] of samples) {
      const x = sx * ch + sy * sh,
        y = -sx * sh + sy * ch
      const nx = x * cl - y * a * sl + z * b * sl,
        ny = y * b + z * a,
        nz = -x * sl - y * a * cl + z * b * cl
      const u = (((Math.atan2(nx, nz) / TAU + 0.5) % 1) + 1) % 1,
        v = 0.5 - Math.asin(Math.max(-1, Math.min(1, ny))) / PI
      const dot = nx * sun[0] + ny * sun[1] + nz * sun[2]
      let f = Math.max(0, Math.min(1, (dot + 0.12) / 0.28))
      f = f * f * (3 - 2 * f)
      const day = maps[0],
        night = maps[1]
      const nr = sample(night, u, v, 0),
        ng = sample(night, u, v, 1)
      const red = sample(day, u, v, 0),
        green = sample(day, u, v, 1),
        blue = sample(day, u, v, 2)
      const ocean = 1 - Math.max(0, Math.min(1, (Math.max(red, green, blue) / 255 - 0.028) / 0.057))
      const cloudMap = maps[2],
        cu = (u + Math.sin((loopTime(time) * TAU) / LOOP_SECONDS) * 0.001 + 1) % 1
      let cloud = Math.max(0, Math.min(1, (sample(cloudMap, cu, v, 0) / 255 - 0.2) / 0.74))
      cloud = cloud * cloud * (3 - 2 * cloud)
      const opacity = 1 - Math.exp(-cloud * 1.25)
      const light = Math.max(0, Math.min(1, (Math.max(nr, ng) / 255 - 0.2) / 0.54))
      for (let j = 0; j < 3; j++) {
        const base = [red, green, blue][j] * (1 - ocean) + [23, 66, 95][j] * ocean
        const d =
          (base * (1 - opacity) + [219, 226, 231][j] * opacity) * (0.72 + 0.28 * Math.max(dot, 0))
        const dark =
          2 + d * [0.024, 0.036, 0.065][j] + light * [255, 176, 82][j] * 0.95 * (1 - cloud * 0.7)
        const air = [0.025, 0.055, 0.13][j] * (1 - f) + [0.24, 0.53, 0.79][j] * f
        data[k + j] = (d * f + dark * (1 - f)) * (1 - haze * 0.57) + 255 * air * haze * 0.57
      }
      data[k + 3] = 255
    }
    ctx.putImageData(out, 0, 0)
  }
}
function create(invalidate) {
  const surface = document.createElement('canvas')
  surface.width = legacy ? 600 : 1200
  surface.height = legacy ? 380 : 760
  let render = null,
    ready = false,
    last = -1,
    mode = 'loading'

  let surfaceCPU = null
  if (typeof Image !== 'undefined') {
    const images = [new Image(), new Image(), new Image()]
    let loaded = 0
    const software = () => {
      const cpu = document.createElement('canvas')
      cpu.width = legacy ? 300 : 600
      cpu.height = legacy ? 190 : 380
      try {
        render = makeCPU(cpu, images)
        surfaceCPU = cpu
        mode = 'cpu'
        ready = true
      } catch {
        render = null
        ready = false
        mode = 'unavailable'
      }
      last = -1
      invalidate()
    }
    const initialize = () => {
      try {
        render = makeGL(surface, images, () => {
          last = -1
          invalidate()
        })
        mode = render ? 'webgl' : 'cpu'
      } catch {
        render = null
        mode = 'cpu'
      }
      if (!render) {
        software()
        return
      }
      surfaceCPU = null
      ready = true
      last = -1
      invalidate()
    }
    images.forEach((img, i) => {
      img.onload = () => {
        if (++loaded === 3) initialize()
      }
      img.onerror = () => {
        mode = 'unavailable'
        invalidate()
      }
      const name = ['day', 'night', 'clouds'][i] + '.jpg'
      img.src = legacy
        ? 'scenes/earth/' + (name === 'night.jpg' ? '' : 'legacy/') + name
        : new URL('../earth/' + name, import.meta.url).href
    })
    surface.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      ready = false
      if (loaded === 3) software()
    })
    surface.addEventListener('webglcontextrestored', () => {
      if (loaded === 3) initialize()
    })
  }

  return {
    draw(c, t) {
      if (!ready) return false
      const samplesPerSecond = mode === 'webgl' ? (legacy ? 12 : 30) : legacy ? 4 : 8
      const tick = Math.floor(t * samplesPerSecond)
      if (tick !== last) {
        const time = tick / samplesPerSecond
        const p = orbit(time)
        render(p.lat, p.lon, time, p.heading)
        last = tick
      }
      c.drawImage(surfaceCPU || surface, 0, 0, 1200, 760)
      return true
    },
    get mode() {
      return mode
    },
  }
}
export { create, orbit, sunDot }
