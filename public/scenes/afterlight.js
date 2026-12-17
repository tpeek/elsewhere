import { effectControls, postProcess, lighting, lightField } from './afterlight-effects.js'
import { schedule } from './clock.js'
const c = document.querySelector('#scene')
const play = document.querySelector('.controls button')
const paletteUI = document.createElement('select')
paletteUI.setAttribute('aria-label', 'City color scheme')
play.after(paletteUI)
paletteUI.addEventListener('change', () => {
  paletteUI.blur()
  post.reset()
  // Filter the composite so weather and atmospheric particles lose their tint too.
  c.classList.toggle('monochrome', palettes[paletteUI.selectedIndex] === monochrome)
  if (play.textContent === 'Play') gradeNow = palettes[Number(paletteUI.value)][1].slice()
  schedule(frame)
})
const keys = new Set()
let flightZ = 0,
  flightY = 75,
  flightSpeed = 12,
  verticalSpeed = 0,
  simTime = 0
const controls = [
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'KeyS',
  'KeyQ',
  'KeyE',
  'PageUp',
  'PageDown',
  'Space',
]
window.addEventListener('keydown', (e) => {
  if (
    e.target.closest?.('.afterlight-effects') ||
    e.target === paletteUI ||
    !controls.includes(e.code)
  )
    return
  e.preventDefault()
  if (e.code === 'Space') {
    if (!e.repeat) play.click()
    return
  }
  keys.add(e.code)
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => keys.clear())

const effects = { rain: false, snow: false }
// One minute of each precipitation type per ten-minute block, separated by clear minutes.
const weatherStart = 0
let weatherBlock = -1,
  weatherSchedule = []
function updateWeather(now) {
  const minute = Math.floor(Math.max(0, now - weatherStart) / 60000),
    block = Math.floor(minute / 10),
    slot = minute % 10
  if (block !== weatherBlock) {
    weatherBlock = block
    weatherSchedule = Array(10).fill('clear')
    const a = 1 + Math.floor(Math.random() * 7)
    const choices = Array.from({ length: 8 }, (_, i) => i + 1).filter((i) => Math.abs(i - a) > 1)
    const b = choices[Math.floor(Math.random() * choices.length)]
    weatherSchedule[a] = 'rain'
    weatherSchedule[b] = 'snow'
  }
  const mode = weatherSchedule[slot]
  effects.rain = mode === 'rain'
  effects.snow = mode === 'snow'
}
let wetness = 0,
  snowCover = 0
const original = [1, 0, 0, 0, 1, 0, 0, 0, 1]
const monochrome = ['Black and White', original]
const palettes = [
  ['Afterlight — Original', original],
  ['Neon Noir', [1.15, 0.02, 0.28, 0.08, 0.68, 0.08, 0.2, 0.1, 1.1]],
  ['Amber Dusk', [1.1, 0.18, 0.03, 0.22, 0.85, 0.12, 0.35, 0.22, 0.42]],
  ['Arctic Blue', [0.48, 0.2, 0.05, 0.12, 0.92, 0.23, 0.15, 0.25, 1.2]],
  ['Jade City', [0.52, 0.18, 0.08, 0.15, 1.1, 0.2, 0.08, 0.3, 0.64]],
  ['Violet Hour', [0.92, 0.12, 0.24, 0.12, 0.6, 0.16, 0.3, 0.15, 1.15]],
  ['Crimson District', [1.18, 0.04, 0.04, 0.35, 0.65, 0.1, 0.2, 0.08, 0.68]],
  monochrome,
]
for (let i = 0; i < palettes.length; i++) {
  let opt = document.createElement('option')
  opt.value = i
  opt.textContent = palettes[i][0]
  paletteUI.append(opt)
}
let gradeNow = palettes[0][1].slice()
function applyPalette(program) {
  gl.uniformMatrix3fv(gl.getUniformLocation(program, 'paletteGrade'), false, gradeNow)
}
const particles = []
let rainCredit = 0,
  snowCredit = 0
function advanceWeather(dt) {
  updateWeather(simTime * 1000)
  wetness = Math.max(0, Math.min(1, wetness + dt * (effects.rain ? 0.045 : -0.004)))
  snowCover = Math.max(
    0,
    Math.min(1, snowCover + dt * (effects.snow ? 0.018 : effects.rain ? -0.012 : -0.002)),
  )
  rainCredit += effects.rain ? dt * 1700 : 0
  snowCredit += effects.snow ? dt * 900 : 0
  for (const type of [0, 1]) {
    let count = Math.floor(type ? snowCredit : rainCredit)
    if (type) snowCredit -= count
    else rainCredit -= count
    while (count-- && particles.length < 18000) {
      let x = (Math.random() - 0.5) * 240,
        z = flightZ - 35 + Math.random() * 390
      particles.push({
        x,
        z,
        y: Math.max(flightY + 55, roofAt(x, z) + 35),
        type,
        v: type ? 5 + Math.random() * 5 : 55 + Math.random() * 30,
        phase: Math.random() * 6.28,
      })
    }
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    let p = particles[i]
    p.y -= p.v * dt
    p.x += dt * (p.type ? Math.sin(simTime + p.phase) * 1.2 : -3)
    if (p.y <= roofAt(p.x, p.z) || Math.abs(p.z - flightZ) > 650) {
      particles[i] = particles[particles.length - 1]
      particles.pop()
    }
  }
}
const gl = c.getContext('webgl2', { antialias: true, alpha: false })
if (!gl) throw Error('WebGL2 required')
const vs = `#version 300 es
precision highp float;layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in vec3 pos;layout(location=3)in vec3 scale;layout(location=4)in vec4 mat;uniform mat4 vp;uniform vec3 eye;out vec3 w,N,local;flat out vec4 m;flat out vec3 sz;flat out vec3 origin;void main(){w=p*scale+pos;N=n;local=p*scale;m=mat;sz=scale;origin=pos;gl_Position=vp*vec4(w,1.);}`
const fs = `#version 300 es
precision highp float;
${lighting}
in vec3 w,N,local;flat in vec4 m;flat in vec3 sz;flat in vec3 origin;uniform vec3 eye;uniform float time;uniform sampler2D ads;uniform sampler2D windows;uniform sampler2D reflection;uniform vec2 resolution;uniform float wetness,snowCover,reflectionPass;uniform mat3 paletteGrade;out vec4 outc;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}vec3 fog(vec3 col){float d=length(w-eye);float f=1.-exp(-d*(.0015));return mix(col,vec3(.075,.115,.18),f);}void main(){if(reflectionPass>.5 && w.y<.55)discard;vec3 col=m.rgb*(.55+.32*max(0.,dot(N,normalize(vec3(-.4,.8,.3)))));float kind=m.a; if(kind>=100.){float u=abs(N.x)>.5?local.z/sz.z:local.x/sz.x;if(N.x>0.5||N.z<-.5)u=-u;vec2 uv=vec2(u+.5,.5-local.y/sz.y);float idx=floor(kind-100.+.1);vec2 tile=vec2(mod(idx,8.),floor(idx/8.));if(abs(N.y)>.5)col=vec3(.025);else{col=texture(ads,(tile+clamp(uv,vec2(.003,.005),vec2(.997,.995)))/8.).rgb*1.35;col*=.94+.06*sin(uv.y*650.+time*2.);col+=vec3(.12,.19,.24)*exp(-pow((uv.y-fract(time*.13+idx*.17))*35.,2.));}}else if(kind>17.5 && kind<19.){col=m.rgb*(.5+1.4*pow(abs(sin(local.y*2.-time*2.+local.x*.3)),8.));}else if(kind>16.5 && kind<19.){col=m.rgb*(.65+.35*sin(time*2.+local.y));}else if(kind>15.5 && kind<19.){col=m.rgb*(.4+.6*max(N.y,0.));}else if(kind<.5 || (kind>=19. && kind<=20.)){if(abs(N.y)<.5){vec2 uv=vec2(abs(N.x)>.5?local.z:local.x,local.y)+vec2(abs(N.x)>.5?sz.z:sz.x,sz.y)*.5;float seed=hash(floor(origin.xz*.1));vec2 pitch=vec2(2.6+seed*2.3,3.4+seed*.8);vec2 tc=(uv/pitch+vec2(floor(seed*31.),floor(hash(origin.xz+17.)*31.)))/32.;vec4 win=texture(windows,tc);col=col*(.65+.35*win.a)+win.rgb;col*=.7+.3*smoothstep(0.,8.,local.y+sz.y*.5);
// Broad, static facade lighting. No separate geometry or hard thresholds.
float styleSeed=hash(floor(origin.xz*.1)+vec2(91.,37.));
float style=floor(styleSeed*20.);
float faceWidth=abs(N.x)>.5?sz.z:sz.x;
float u=clamp(abs(N.x)>.5?local.z/sz.z+.5:local.x/sz.x+.5,0.,1.);
float v=clamp(local.y/sz.y+.5,0.,1.);
float footprint=max(fwidth(u),.0001);
float visibility=1.-smoothstep(.025,.10,footprint);
float width=clamp(2.1/faceWidth,.065,.15);
float left=exp(-pow(u/width,2.));
float right=exp(-pow((1.-u)/width,2.));
vec3 cool=vec3(.08,.38,.56), warm=vec3(.57,.25,.065);
vec3 tint=mix(cool,warm,step(.55,hash(floor(origin.xz*.1)+43.)));
float heightMask=smoothstep(0.,.12,v);
vec3 glow=vec3(0.);
if(style<2.){glow=tint*(left+right)*.75;}
else if(style<4.){float band=max(.04,width*.55);float a=exp(-pow((u-.075)/band,2.));float b=exp(-pow((u-.925)/band,2.));glow=tint*(a+b)*.68;}
else if(style<6.){glow=tint*(left+right)*(.10+.95*pow(v,2.2));}
else if(style<8.){glow=(cool*left+warm*right)*.66;}
col+=glow*visibility*heightMask;

}else col*=.7;}else if(kind<1.5){col=m.rgb*2.8;}else if(kind<2.5){vec2 q=w.xz;float grain=hash(floor(q*5.));col=m.rgb*(.65+.35*grain);float lane=abs(mod(q.x+40.,80.)-40.);float cross=abs(mod(q.y+40.,80.)-40.);float line=step(lane,.15)*step(.5,fract(q.y*.12))+step(cross,.15)*step(.5,fract(q.x*.12));col+=line*vec3(.16,.12,.065);float streak=pow(hash(vec2(floor(q.x*.7),floor(q.y*.055))),12.);col+=streak*vec3(.12,.22,.29)*(.3+.7*grain);}else if(kind<3.5){vec2 uv=vec2(abs(N.x)>.5?local.z:local.x,local.y);vec2 f=fract(uv*vec2(.4,1.4));float bar=step(.13,f.x)*step(f.x,.84)*step(.2,f.y)*step(f.y,.8);col=m.rgb*(.2+bar*(1.5+.4*sin(time*.7+floor(uv.y))));}else if(kind<4.5){col=m.rgb*(.55+.45*max(N.y,0.));}else if(kind>13.5){col=m.rgb*(.2+2.8*smoothstep(.72,.92,sin(time*2.4+w.x*.11+w.z*.07)));}else{float u=abs(N.x)>.5?local.z/sz.z:local.x/sz.x; if(N.x>0.5||N.z<-.5)u=-u;vec2 uv=vec2(u+.5,.5-local.y/sz.y);float idx=floor(kind-5.+.1);if(abs(N.y)>.5)col=vec3(.025);else{col=texture(ads,vec2(clamp(uv.x,.002,.998),(idx+clamp(uv.y,.004,.996))/8.)).rgb*1.35;col*=.94+.06*sin(uv.y*650.+time*2.);col+=vec3(.12,.19,.24)*exp(-pow((uv.y-fract(time*.13+idx*.17))*35.,2.));}}if(reflectionPass<.5 && N.y>.5){float ground=1.-smoothstep(.1,1.,w.y);float snowMask=snowCover*(ground>.5?.72:1.);if(kind>=100.||kind==1.||kind==14.)snowMask=0.;float coveragePatch=smoothstep(.05,.85,hash(floor(w.xz*.35)));col=mix(col,vec3(.66,.75,.84)*(.85+.15*coveragePatch),snowMask*(.75+.25*coveragePatch));if(ground>.5){vec2 uv=gl_FragCoord.xy/resolution;vec2 ripple=vec2(sin(w.z*2.+time*4.),cos(w.x*2.-time*3.))*.0018*wetness;vec3 refl=texture(reflection,clamp(uv+ripple,vec2(.001),vec2(.999))).rgb;float fresnel=pow(1.-max(0.,normalize(eye-w).y),2.);float puddle=.35+.65*smoothstep(.15,.8,coveragePatch);col=mix(col*.8,refl,wetness*(1.-snowCover)*puddle*(.18+.62*fresnel));}}if(kind<5.) col+=cityLight(w)*(.54+.24*max(N.y,0.));
vec3 finalCol=fog(col);if(reflectionPass<.5)finalCol=paletteGrade*finalCol;outc=vec4(finalCol,1.);}`
function shader(t, s) {
  let a = gl.createShader(t)
  gl.shaderSource(a, s)
  gl.compileShader(a)
  if (!gl.getShaderParameter(a, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(a))
  return a
}
function program(v, f) {
  let p = gl.createProgram()
  gl.attachShader(p, shader(gl.VERTEX_SHADER, v))
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f))
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
  return p
}
const prog = program(vs, fs)
const adCanvas = document.createElement('canvas')
adCanvas.width = 4096
adCanvas.height = 2048
const ac = adCanvas.getContext('2d')
const campaigns = [
  ['NOVA', 'ORBITAL TRANSIT', 'THE SKY IS YOURS', '#63dfff', '#092747'],
  ['SYNAPSE', 'NEURAL SYSTEMS', 'THINK BEYOND', '#ff77bc', '#38152f'],
  ['KŌRI', '冬  /  WINTER EDITION', 'PURE BY DESIGN', '#b6edff', '#183d59'],
  ['AUREL', 'LUXURY ABOVE THE CLOUDS', 'EST. 2089', '#ffd18b', '#37241b'],
  ['VOID', 'AFTER HOURS', 'ENTER THE NIGHT', '#a59bff', '#211a49'],
  ['MIRAI', '未来都市', 'A BETTER TOMORROW', '#79ffce', '#103c36'],
  ['VECTOR', 'ELECTRIC MOBILITY', 'MOVE WITHOUT LIMITS', '#ff865c', '#47201d'],
  ['LUMEN', 'CITY NETWORK', 'STAY CONNECTED', '#e3f5ff', '#12334b'],
  ['AXIOM', 'ARTIFICIAL INTELLIGENCE', 'BEYOND HUMAN POTENTIAL', '#65e9ff', '#071e29'],
  ['ECHO', 'DIGITAL CONSCIOUSNESS', 'NEVER BE FORGOTTEN', '#65e9ff', '#071e29'],
  ['CORTEX', 'NEURAL AUGMENTATION', 'UPGRADE YOURSELF', '#65e9ff', '#071e29'],
  ['NEXUS', 'QUANTUM COMPUTING', 'IMPOSSIBLE IS OBSOLETE', '#65e9ff', '#071e29'],
  ['SENTIENT', 'PERSONAL ROBOTICS', 'SOMEONE WHO UNDERSTANDS', '#65e9ff', '#071e29'],
  ['OMNI', 'AUGMENTED REALITY', 'REALITY IS OPTIONAL', '#65e9ff', '#071e29'],
  ['MIDNIGHT RAMEN', 'OPEN 24 HOURS', 'FUEL FOR THE SLEEPLESS', '#ffb66b', '#30100c'],
  ['NEON BEAN', 'SYNTHETIC COFFEE', 'SLEEP IS OVERRATED', '#ffb66b', '#30100c'],
  ['UMAMI', 'MOLECULAR CUISINE', 'TASTE THE IMPOSSIBLE', '#ffb66b', '#30100c'],
  ['AFTERGLOW', 'ENERGY DRINK', 'OUTLAST THE NIGHT', '#ffb66b', '#30100c'],
  ['SAKURA', 'BOTANICAL TEA HOUSE', 'A MOMENT OF STILLNESS', '#ffb66b', '#30100c'],
  ['CULTURE', 'CELLULAR AGRICULTURE', 'REAL FOOD. REIMAGINED.', '#ffb66b', '#30100c'],
  ['DREAMSTATE', 'IMMERSIVE ENTERTAINMENT', 'WAKE UP SOMEWHERE ELSE', '#f0a3ff', '#28113f'],
  ['PULSE', 'UNDERGROUND NIGHTCLUB', 'FEEL EVERYTHING', '#f0a3ff', '#28113f'],
  ['PARALLAX', 'HOLOGRAPHIC CINEMA', 'BEYOND THE SCREEN', '#f0a3ff', '#28113f'],
  ['REVERIE', 'ARTIFICIAL DREAMS', 'CHOOSE WHAT YOU DREAM', '#f0a3ff', '#28113f'],
  ['STATIC', 'INDEPENDENT MUSIC', 'NOISE IS FREEDOM', '#f0a3ff', '#28113f'],
  ['EDEN', 'VIRTUAL WORLDS', 'LEAVE THIS WORLD BEHIND', '#f0a3ff', '#28113f'],
  ['ZENITH', 'INTERPLANETARY TRAVEL', 'EARTH IS ONLY THE BEGINNING', '#e5e8f4', '#101a32'],
  ['STRATOS', 'ATMOSPHERIC RESORTS', 'ABOVE IT ALL', '#e5e8f4', '#101a32'],
  ['HORIZON', 'MAGLEV EXPRESS', 'TOMORROW, TODAY', '#e5e8f4', '#101a32'],
  ['DRIFT', 'AUTONOMOUS AIR TAXIS', 'RISE ABOVE TRAFFIC', '#e5e8f4', '#101a32'],
  ['LAGRANGE', 'ORBITAL RESIDENCES', 'A HOME AMONG THE STARS', '#e5e8f4', '#101a32'],
  ['SELENE', 'LUNAR TOURISM', 'DISCOVER THE OTHER SIDE', '#e5e8f4', '#101a32'],
  ['CHROMA', 'ADAPTIVE FASHION', 'NEVER WEAR THE SAME COLOR TWICE', '#d6b778', '#151513'],
  ['OBSIDIAN', 'LUXURY TIMEPIECES', 'OWN EVERY SECOND', '#d6b778', '#151513'],
  ['HALO', 'BIOLUMINESCENT COSMETICS', 'BECOME THE LIGHT', '#d6b778', '#151513'],
  ['MONOLITH', 'ARCHITECTURAL RESIDENCES', 'LIVE ABOVE THE ORDINARY', '#d6b778', '#151513'],
  ['ELYSIUM', 'LONGEVITY CLINICS', 'TIME IS A CHOICE', '#d6b778', '#151513'],
  ['VESPER', 'FINE FRAGRANCES', 'LEAVE AN IMPRESSION', '#d6b778', '#151513'],
  ['PROVIDENCE', 'PREDICTIVE SECURITY', 'SAFE BEFORE YOU KNOW IT', '#ffdfd5', '#320e19'],
  ['CONSENSUS', 'INFORMATION SERVICES', 'ONE WORLD. ONE TRUTH.', '#ffdfd5', '#320e19'],
  ['CONTINUUM', 'MEMORY PRESERVATION', 'NOTHING HAS TO END', '#ffdfd5', '#320e19'],
  ['EQUITY', 'LIFETIME FINANCING', 'YOUR FUTURE IS OUR ASSET', '#ffdfd5', '#320e19'],
  ['HARMONY', 'EMOTIONAL REGULATION', 'HAPPINESS, GUARANTEED', '#ffdfd5', '#320e19'],
  [
    'OBLIVION',
    'SELECTIVE MEMORY REMOVAL',
    'SOME THINGS ARE BETTER FORGOTTEN',
    '#ffdfd5',
    '#320e19',
  ],
  [
    'CITY AUTHORITY',
    'PUBLIC SAFETY NOTICE',
    'YOUR COOPERATION KEEPS US SAFE',
    '#b8e9a3',
    '#102d24',
  ],
  ['ATMOS', 'MUNICIPAL AIR SERVICES', 'BREATHE WITH CONFIDENCE', '#b8e9a3', '#102d24'],
  ['VERDANT', 'URBAN REFORESTATION', 'MAKE ROOM FOR NATURE', '#b8e9a3', '#102d24'],
  ['SANCTUARY', 'UNCONNECTED SPACES', 'NO SIGNALS. NO SURVEILLANCE.', '#b8e9a3', '#102d24'],
  ['LOST SIGNAL', 'INDEPENDENT BROADCASTING', 'QUESTION THE FREQUENCY', '#b8e9a3', '#102d24'],
  [
    'AFTERLIGHT',
    'METROPOLITAN TOURISM BOARD',
    'THE CITY THAT NEVER SEES DAWN',
    '#b8e9a3',
    '#102d24',
  ],
]
function pickAd(r) {
  return r < 0.88
    ? Math.floor((r / 0.88) * 38)
    : r < 0.97
      ? 38 + Math.min(8, Math.floor(((r - 0.88) / 0.09) * 9))
      : r < 0.99
        ? 49
        : r < 0.995
          ? 47
          : 48
}
const billboardArt = [
  'M20 110 Q80 5 140 110 M80 18 L105 95 L80 82 L55 95 Z M20 125 H140',
  'M25 80 L55 30 L105 30 L135 80 L105 130 L55 130 Z M25 80 H135 M55 30 L105 130 M105 30 L55 130 M80 15 V145',
  'M80 10 V150 M19 45 L141 115 M19 115 L141 45 M65 25 L80 40 L95 25 M65 135 L80 120 L95 135 M25 62 L45 60 L42 40 M118 120 L115 100 L135 98',
  'M15 110 L40 45 L80 90 L120 45 L145 110 Z M25 120 H135 M80 20 L90 35 L80 50 L70 35 Z',
  'M110 20 A65 65 0 1 0 140 110 A58 58 0 0 1 110 20 Z M120 30 V65 M103 47 H137',
  'M15 140 V90 H40 V140 M48 140 V55 H75 V140 M83 140 V20 H110 V140 M118 140 V75 H145 V140 M96 20 V5',
  'M15 100 L35 65 H100 L140 90 L145 115 H15 Z M45 65 L65 42 H100 L120 80 M35 115 A12 12 0 1 0 59 115 M105 115 A12 12 0 1 0 129 115 M8 45 H40 M5 55 H25',
  'M80 80 m-12 0 a12 12 0 1 0 24 0 a12 12 0 1 0 -24 0 M80 68 V15 M80 92 V145 M68 80 H15 M92 80 H145 M71 71 L30 30 M89 89 L130 130 M89 71 L130 30 M71 89 L30 130',
  'M40 25 H120 V135 H40 Z M58 45 H102 V115 H58 Z M15 45 H40 M15 65 H40 M15 95 H40 M15 115 H40 M120 45 H145 M120 65 H145 M120 95 H145 M120 115 H145 M65 10 V25 M95 10 V25 M65 135 V150 M95 135 V150',
  'M80 20 A60 60 0 1 0 80 140 A60 60 0 1 0 80 20 M80 40 A40 40 0 1 0 80 120 A40 40 0 1 0 80 40 M80 60 A20 20 0 1 0 80 100 A20 20 0 1 0 80 60',
  'M80 25 C25 0 5 65 30 80 C5 115 55 150 80 125 C105 150 155 115 130 80 C155 65 135 0 80 25 Z M80 25 V125 M30 80 H55 L65 55 L80 95 L95 55 L105 80 H130',
  'M80 15 A65 25 45 1 0 80 145 A65 25 45 1 0 80 15 M15 80 A65 25 -45 1 0 145 80 A65 25 -45 1 0 15 80 M80 65 L95 80 L80 95 L65 80 Z',
  'M45 30 Q80 5 115 30 L135 65 V105 L110 130 H50 L25 105 V65 Z M45 65 H65 M95 65 H115 M60 105 Q80 115 100 105 M80 15 V5',
  'M15 45 V25 H45 M115 25 H145 V45 M145 115 V135 H115 M45 135 H15 V115 M20 80 Q80 20 140 80 Q80 140 20 80 Z M80 58 A22 22 0 1 0 80 102 A22 22 0 1 0 80 58',
  'M15 80 H145 Q130 135 80 135 Q30 135 15 80 Z M35 65 Q20 45 40 25 M75 65 Q60 45 80 15 M110 65 Q95 45 115 25 M95 75 L145 10 M105 75 L155 20',
  'M30 55 H110 V110 Q70 140 30 110 Z M110 65 Q155 60 140 95 Q130 110 110 100 M20 140 H130 M55 45 Q35 25 55 10 M85 45 Q65 25 85 10',
  'M80 80 L35 35 M80 80 L130 35 M80 80 L40 130 M80 80 L130 125 M35 20 A15 15 0 1 0 35 50 A15 15 0 1 0 35 20 M130 20 A15 15 0 1 0 130 50 A15 15 0 1 0 130 20 M65 65 H95 V95 H65 Z M25 115 H55 V145 H25 Z M115 110 H145 V140 H115 Z',
  'M50 15 H110 L120 140 H40 Z M50 30 H110 M40 125 H120 M85 45 L60 85 H82 L72 115 L105 70 H82 Z',
  'M80 80 Q15 5 55 15 Q85 20 80 80 Q145 5 105 15 Q75 20 80 80 Q155 95 130 125 Q100 145 80 80 Q5 95 30 125 Q60 145 80 80 M80 80 V150',
  'M25 125 Q20 45 80 35 Q140 45 135 125 Z M80 35 V10 M80 80 Q40 45 35 80 Q55 105 80 80 Q120 45 125 80 Q105 105 80 80 M80 80 V125',
  'M15 120 L45 35 L80 75 L115 25 L145 120 Z M30 120 L80 85 L130 120 M80 10 V35 M68 22 H92',
  'M5 80 H25 L40 45 L55 115 L75 15 L95 145 L110 55 L125 80 H155',
  'M15 35 H105 V110 H15 Z M45 55 H135 V130 H45 Z M75 75 L105 92 L75 110 Z',
  'M105 15 A60 60 0 1 0 140 100 A55 55 0 0 1 105 15 Z M115 25 L125 45 L145 50 L125 60 L115 80 L105 60 L85 50 L105 45 Z',
  'M10 95 L25 40 L40 120 L55 20 L70 135 L85 45 L100 110 L115 15 L130 130 L150 60 M10 145 H150',
  'M20 140 V65 Q80 -15 140 65 V140 Z M40 140 V75 Q80 20 120 75 V140 M50 115 L75 85 L110 115 M80 140 V110',
  'M80 10 Q115 50 100 105 H60 Q45 50 80 10 Z M60 80 L35 115 H60 M100 80 L125 115 H100 M65 115 L80 150 L95 115 M80 45 A12 12 0 1 0 80 69 A12 12 0 1 0 80 45',
  'M10 105 Q25 75 45 95 Q60 55 85 85 Q110 50 125 85 Q150 85 150 105 Z M35 70 H125 L105 45 H55 Z M80 45 V20 M60 20 H100',
  'M15 115 L35 45 Q80 20 125 45 L145 115 Z M40 55 H120 L130 85 H30 Z M35 100 H55 M105 100 H125 M50 115 L25 150 M110 115 L135 150',
  'M20 85 L55 65 L70 35 H90 L105 65 L140 85 L105 100 H55 Z M5 60 H45 M115 60 H155 M25 45 V75 M135 45 V75 M60 110 H100',
  'M80 35 A45 45 0 1 0 80 125 A45 45 0 1 0 80 35 M80 65 A15 15 0 1 0 80 95 A15 15 0 1 0 80 65 M80 5 V65 M80 95 V155 M5 80 H65 M95 80 H155',
  'M80 15 A65 65 0 1 0 80 145 A65 65 0 1 0 80 15 M50 35 A15 15 0 1 0 50 65 A15 15 0 1 0 50 35 M100 85 A22 22 0 1 0 100 129 A22 22 0 1 0 100 85 M40 105 L55 115',
  'M55 20 L25 35 L10 80 L40 95 L50 70 V145 H110 V70 L120 95 L150 80 L135 35 L105 20 Q80 55 55 20 Z M50 95 L110 55 M50 120 L110 80',
  'M60 5 H100 V35 H60 Z M60 125 H100 V155 H60 Z M80 30 A50 50 0 1 0 80 130 A50 50 0 1 0 80 30 M80 45 V80 L110 95 M45 80 H55 M105 80 H115 M80 105 V115',
  'M80 30 Q40 30 40 75 Q40 120 80 135 Q120 120 120 75 Q120 30 80 30 Z M55 75 Q65 65 75 75 M85 75 Q95 65 105 75 M65 105 Q80 115 95 105 M20 20 L35 35 M140 20 L125 35 M80 5 V20',
  'M35 145 V40 L85 10 L125 35 V145 Z M85 10 V145 M45 55 L75 40 M45 80 L75 65 M45 105 L75 90 M95 45 L115 55 M95 70 L115 80 M95 95 L115 105',
  'M45 10 C145 40 15 120 115 150 M115 10 C15 40 145 120 45 150 M55 25 H105 M45 45 H115 M60 65 H100 M60 95 H100 M45 115 H115 M55 135 H105',
  'M60 15 H100 V40 H60 Z M50 40 H110 L130 65 V140 H30 V65 Z M45 75 H115 V120 H45 Z M70 85 L90 110 M90 85 L70 110',
  'M80 10 L140 35 V85 Q130 130 80 150 Q30 130 20 85 V35 Z M35 75 Q80 35 125 75 Q80 115 35 75 Z M80 60 A15 15 0 1 0 80 90 A15 15 0 1 0 80 60',
  'M15 80 Q80 15 145 80 Q80 145 15 80 Z M80 45 A35 35 0 1 0 80 115 A35 35 0 1 0 80 45 M80 65 A15 15 0 1 0 80 95 A15 15 0 1 0 80 65 M80 5 V25 M80 135 V155',
  'M80 20 C20 20 20 140 80 140 C140 140 140 20 80 20 M80 40 C40 40 40 120 80 120 C120 120 120 40 80 40 M80 60 V100 M60 80 H100',
  'M80 15 V140 M25 140 H135 M15 45 H145 M35 45 L15 100 H55 Z M125 45 L105 100 H145 Z M80 15 L65 35 H95 Z',
  'M80 15 A65 65 0 1 0 80 145 A65 65 0 1 0 80 15 M45 60 H65 M95 60 H115 M40 90 Q80 135 120 90 M80 5 V20',
  'M25 30 H135 V130 H25 Z M45 50 H115 V110 H45 Z M15 145 L145 15 M55 65 H105 M55 85 H95',
  'M80 10 L145 45 V115 L80 150 L15 115 V45 Z M80 35 V95 M80 115 V125 M45 45 H115',
  'M80 15 V65 Q55 25 30 55 Q5 85 20 135 Q55 145 70 105 L80 80 L90 105 Q105 145 140 135 Q155 85 130 55 Q105 25 80 65 M80 80 V15',
  'M80 145 V55 M80 100 Q15 100 20 35 Q80 35 80 100 M80 75 Q145 75 140 10 Q80 10 80 75 M35 145 H125',
  'M30 145 V65 Q80 5 130 65 V145 Z M60 145 V90 H100 V145 M15 20 L145 150 M20 20 Q80 -5 140 20 M45 40 Q80 20 115 40',
  'M80 75 L35 145 H125 Z M80 75 V20 M55 55 Q30 30 55 5 M105 55 Q130 30 105 5 M20 75 Q-15 35 20 0 M140 75 Q175 35 140 0 M10 110 L150 30',
  'M10 145 V90 H30 V145 M35 145 V55 H55 V145 M60 145 V80 H80 V145 M85 145 V25 H110 V145 M115 145 V65 H150 V145 M97 25 V5 M10 45 Q40 5 70 45',
]
campaigns.forEach(([name, sub, tag, ink, bg], i) => {
  ac.save()
  ac.translate((i % 8) * 512, Math.floor(i / 8) * 256)
  ac.beginPath()
  ac.rect(0, 0, 512, 256)
  ac.clip()
  let g = ac.createLinearGradient(0, 0, 512, 256)
  g.addColorStop(0, bg)
  g.addColorStop(1, '#070c18')
  ac.fillStyle = g
  ac.fillRect(0, 0, 512, 256)
  ac.save()
  ac.translate(326, 35)
  ac.scale(1.03, 1.03)
  const graphic = new Path2D(billboardArt[i])
  ac.strokeStyle = ink
  ac.fillStyle = ink
  ac.lineJoin = 'round'
  ac.lineCap = 'round'
  ac.globalAlpha = 0.1
  ac.lineWidth = 10
  ac.stroke(graphic)
  ac.globalAlpha = 0.82
  ac.lineWidth = 2.7
  ac.shadowColor = ink
  ac.shadowBlur = 8
  ac.stroke(graphic)
  ac.restore()
  ac.fillStyle = ink
  ac.fillRect(24, 24, 45, 4)
  let fs = name.length > 12 ? 39 : name.length > 8 ? 46 : 58
  ac.font = `bold ${fs}px sans-serif`
  ac.fillText(name, 24, 106, 290)
  ac.font = 'bold 17px sans-serif'
  ac.fillText(sub, 26, 143, 290)
  ac.font = '15px sans-serif'
  ac.fillText(tag, 26, 220, 460)
  ac.globalAlpha = 0.65
  ac.strokeStyle = ink
  ac.strokeRect(8, 8, 496, 240)
  ac.restore()
})
const adTex = gl.createTexture()
gl.bindTexture(gl.TEXTURE_2D, adTex)
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, adCanvas)
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

// Prefiltered window atlas: hardware mipmaps and anisotropic filtering preserve oblique detail.
const windowTex = gl.createTexture()
gl.activeTexture(gl.TEXTURE1)
gl.bindTexture(gl.TEXTURE_2D, windowTex)
const WS = 1024,
  pixels = new Uint8Array(WS * WS * 4)
let wsSeed = 72831
function wr() {
  wsSeed = (Math.imul(wsSeed, 1664525) + 1013904223) >>> 0
  return wsSeed / 4294967296
}
for (let cy = 0; cy < 32; cy++)
  for (let cx = 0; cx < 32; cx++) {
    let r = wr(),
      mix = wr(),
      on = wr() > 0.43 && wr() > 0.12,
      bright = 0.15 + 0.85 * r
    let rgb = on
      ? [(1 - 0.74 * mix) * bright, (0.58 + 0.1 * mix) * bright, (0.23 + 0.77 * mix) * bright]
      : [0.014, 0.027, 0.044]
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++) {
        let u = (x + 0.5) / 32,
          v = (y + 0.5) / 32
        let coverage =
          u >= 0.16 && u <= 0.84 && v >= 0.19 && v <= 0.75 && Math.abs(u - 0.5) >= 0.035 ? 1 : 0
        let p = ((cy * 32 + y) * WS + cx * 32 + x) * 4
        for (let k = 0; k < 3; k++) pixels[p + k] = Math.round(255 * rgb[k] * coverage)
        pixels[p + 3] = u >= 0.09 ? 255 : 0
      }
  }
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, WS, WS, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
gl.generateMipmap(gl.TEXTURE_2D)
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT)
const aniso = gl.getExtension('EXT_texture_filter_anisotropic')
if (aniso)
  gl.texParameterf(
    gl.TEXTURE_2D,
    aniso.TEXTURE_MAX_ANISOTROPY_EXT,
    Math.min(16, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)),
  )
gl.activeTexture(gl.TEXTURE0)
const verts = []
for (const [n, u, v] of [
  [
    [1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
  ],
  [
    [-1, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
  ],
  [
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, -1],
  ],
  [
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
  [
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0],
  ],
  [
    [0, 0, -1],
    [-1, 0, 0],
    [0, 1, 0],
  ],
])
  for (const [a, b] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ])
    verts.push(...n.map((x, i) => (x + a * u[i] + b * v[i]) * 0.5), ...n)
const cube = gl.createBuffer()
gl.bindBuffer(gl.ARRAY_BUFFER, cube)
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW)
function mesh(data) {
  let vao = gl.createVertexArray(),
    buf = gl.createBuffer()
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, cube)
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12)
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW)
  for (let i = 2; i < 5; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, i === 4 ? 4 : 3, gl.FLOAT, false, 40, (i - 2) * 12)
    gl.vertexAttribDivisor(i, 1)
  }
  return { vao, buf, count: data.length / 10 }
}
function box(a, x, y, z, sx, sy, sz, r, g, b, k = 0) {
  a.push(x, y, z, sx, sy, sz, r, g, b, k)
}
let chunks = new Map(),
  roofBins = new Map()
function roofAt(x, z) {
  let list = roofBins.get(Math.floor(x / 80) + ',' + Math.floor(z / 80))
  let h = 0
  if (list)
    for (const r of list)
      if (x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3]) h = Math.max(h, r[4])
  return h
}
function registerRoofs(a) {
  for (let i = 0; i < a.length; i += 10) {
    let [x, y, z, sx, sy, sz] = a.slice(i, i + 6)
    if (y < 1 || sx < 2 || sz < 2) continue
    let r = [x - sx / 2, x + sx / 2, z - sz / 2, z + sz / 2, y + sy / 2]
    for (let ix = Math.floor(r[0] / 80); ix <= Math.floor(r[1] / 80); ix++)
      for (let iz = Math.floor(r[2] / 80); iz <= Math.floor(r[3] / 80); iz++) {
        let k = ix + ',' + iz
        if (!roofBins.has(k)) roofBins.set(k, [])
        roofBins.get(k).push(r)
      }
  }
}
function rng(x, z) {
  let s = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ 82913) >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}
const S = 240
function chunk(cx, cz) {
  let a = [],
    R = rng(cx, cz),
    X = cx * S,
    Z = cz * S
  let district = (Math.sin(cx * 0.7) + Math.cos(cz * 0.38) + 2) / 4
  box(a, X + 120, -0.8, Z + 120, 240, 1, 240, 0.025, 0.037, 0.052, 2)
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      let x = X + i * 80 + 40,
        z = Z + j * 80 + 40
      box(a, x, 0.15, z, 61, 0.6, 61, 0.05, 0.065, 0.08, 4)
      for (let b = 0; b < 4; b++) {
        let xx = x + (b % 2 ? 13 : -13),
          zz = z + (b > 1 ? 15 : -15),
          w = 15 + R() * 5,
          d = 17 + R() * 10,
          h = 18 + Math.pow(R(), 1.5) * (65 + district * 125)
        if (R() < 0.09) h += 70
        let c = 0.035 + R() * 0.045
        let color = [c * 0.8, c, c * 1.3]
        const facadeMaterial = a.length + 9
        box(a, xx, h / 2, zz, w, h, d, ...color)
        if (R() < 0.78) {
          let side = b % 2 ? 1 : -1,
            front = b > 1 ? 1 : -1,
            ay = Math.min(h - 6, Math.max(10, h * (0.45 + R() * 0.35))),
            aw = d * 0.86,
            ah = Math.min(aw * 0.5, h * 0.35),
            ad = 100 + pickAd(R())
          box(
            a,
            xx + side * (w / 2 + 0.18),
            ay,
            zz,
            0.42,
            ah + 0.8,
            aw + 0.8,
            0.045,
            0.055,
            0.07,
            4,
          )
          box(a, xx + side * (w / 2 + 0.43), ay, zz, 0.12, ah, aw, 1, 1, 1, ad)
          if (R() < 0.65) {
            let bw = w * 0.88,
              bh = bw * 0.5
            box(
              a,
              xx,
              ay,
              zz + front * (d / 2 + 0.18),
              bw + 0.8,
              bh + 0.8,
              0.42,
              0.04,
              0.05,
              0.07,
              4,
            )
            box(a, xx, ay, zz + front * (d / 2 + 0.43), bw, bh, 0.12, 1, 1, 1, 100 + pickAd(R()))
          }
        } // Architectural accents and roof terraces.
        // Rare original neon corner strips, independently selected without changing the city RNG.
        const originalCorners = rng(Math.round(xx * 13) + 7129, Math.round(zz * 17) - 3911)() < 0.05
        if (R() < 0.55 && !originalCorners) {
          a[facadeMaterial] = district > 0.55 ? 19 : 20
        }
        if (originalCorners) {
          let accent = district > 0.55 ? [0.09, 0.48, 0.68] : [0.65, 0.31, 0.12]
          for (let side of [-1, 1])
            box(
              a,
              xx + side * (w / 2 + 0.08),
              h * 0.5,
              zz + d / 2 - 0.6,
              0.14,
              h * 0.87,
              0.18,
              ...accent,
              1,
            )
        }
        if (R() < 0.24) {
          box(a, xx, h + 0.35, zz, w * 0.82, 0.7, d * 0.82, 0.12, 0.19, 0.12, 4)
          for (let k = 0; k < 5; k++) {
            let gx = xx + (k - 2) * w * 0.14
            box(a, gx, h + 1, zz + d * 0.29, 2.2, 1.2, 2.2, 0.13, 0.17, 0.12, 4)
            box(a, gx, h + 2.4, zz + d * 0.29, 2.6, 2.4, 2.6, 0.09, 0.24, 0.14, 16)
            box(a, gx, h + 1.2, zz - d * 0.29, 0.25, 2, 0.25, 0.8, 0.55, 0.24, 1)
          }
        }
        if (R() < 0.65) {
          let top = 5 + R() * 20
          box(a, xx, h + top / 2, zz, w * 0.68, top, d * 0.7, ...color)
          h += top
        }
        box(a, xx, h + 0.5, zz, w * 0.7, 1, d * 0.7, 0.075, 0.09, 0.11, 4)
        for (let k = 0; k < 3; k++)
          box(
            a,
            xx + (R() - 0.5) * w * 0.45,
            h + 1.5,
            zz + (R() - 0.5) * d * 0.45,
            2 + R() * 3,
            2,
            2 + R() * 3,
            0.09,
            0.11,
            0.13,
            4,
          )
        if (R() < 0.16) {
          for (let k = 0; k < 3; k++) {
            box(a, xx + (k - 1) * 2, h + 5, zz, 0.22, 10, 0.22, 0.18, 0.23, 0.28, 4)
            for (let q = 0; q < 3; q++)
              box(a, xx + (k - 1) * 2, h + 3 + q * 2.4, zz, 1.7, 0.18, 0.45, 0.19, 0.24, 0.3, 4)
          }
          box(a, xx, h + 10.3, zz, 0.5, 0.5, 0.5, 1, 0.1, 0.05, 14)
        }
        if (R() < 0.13) {
          for (let k = 0; k < 5; k++) {
            box(a, xx, h + 5 + k * 1.4, zz, 7 - k * 0.8, 0.22, 7 - k * 0.8, 0.12, 0.65, 0.85, 18)
          }
          box(a, xx, h + 4, zz, 8, 0.35, 8, 0.06, 0.15, 0.2, 4)
        }
        if (R() < 0.4) {
          box(a, xx, h + 6, zz, 0.35, 12, 0.35, 0.16, 0.18, 0.2, 4)
          box(a, xx, h + 12, zz, 0.65, 0.65, 0.65, 1, 0.08, 0.04, 14)
        }
        if (R() < 0.38) {
          let neon =
            R() < 0.25 ? [0.75, 0.08, 0.35] : R() < 0.5 ? [0.08, 0.55, 0.85] : [0.85, 0.43, 0.09]
          box(
            a,
            xx + w / 2 + 0.15,
            h * 0.67,
            zz,
            0.28,
            8,
            d * 0.65,
            ...neon,
            3,
          ) /* thin horizontal facade strip disabled */
        }
        if (R() < 0.4) {
          /* thin vertical facade strip disabled */
        }
      }
      if (R() < 0.65) {
        let by = 12 + R() * 3
        box(a, x, by, z - 15, 8, 3.2, 4.8, 0.12, 0.25, 0.32, 3)
        box(a, x, by - 1.8, z - 15, 9, 0.5, 5.1, 0.1, 0.13, 0.17, 4)
        box(a, x, by + 1.8, z - 15, 9, 0.5, 5.1, 0.1, 0.13, 0.17, 4)
      }
      // Twin curbside guideways leave the central car lanes uncovered.
      for (const side of [-1, 1]) {
        let rx = X + i * 80 + side * 11.5
        box(a, rx, 19, z, 3.65, 0.8, 80, 0.12, 0.15, 0.19, 4)
        box(a, rx, 19.5, z, 1.3, 0.25, 80, 0.25, 0.31, 0.38, 4)
        for (const edge of [-1, 1])
          box(a, rx + edge * 1.7, 19.12, z, 0.12, 0.12, 79.98, 0.1, 0.36, 0.49, 1)
      }
      for (const side of [-1, 1]) {
        box(a, X + i * 80 + side * 11.5, 9.3, z, 0.75, 18.6, 0.75, 0.12, 0.15, 0.19, 4)
        box(a, X + i * 80 + side * 11.5, 18.25, z, 3.65, 0.7, 1.2, 0.12, 0.15, 0.19, 4)
      }
      for (let k = 0; k < 4; k++) {
        let sx = x - 23 + k * 15
        box(a, sx, 2, z - 30.8, 10, 3.6, 1.8, 0.18, 0.12, 0.075, 3)
        box(a, sx, 4.1, z - 31.4, 10, 0.35, 1.5, 0.65, 0.34, 0.12, 1)
        box(a, sx, 2, z + 30.8, 10, 3.6, 1.8, 0.08, 0.21, 0.29, 3)
      }
      for (let k = 0; k < 4; k++) {
        let xx = x - 34 + (k % 2) * 68,
          zz = z - 34 + (k > 1) * 68
        box(a, xx, 3, zz, 0.24, 6, 0.24, 0.12, 0.14, 0.16, 4)
        box(a, xx, 6, zz, 1.3, 0.24, 0.7, 0.8, 0.57, 0.28, 1)
      }
    }
  registerRoofs(a)
  const block = mesh(a)
  block.x = X + S / 2
  block.farZ = Z + S
  block.signs = []
  for (let i = 0; i < a.length; i += 10) {
    if (a[i + 9] >= 100) block.signs.push([a[i], a[i + 1], a[i + 2], a[i + 9] - 100])
  }
  return block
}
const sky = program(
  `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`,
  `#version 300 es
precision highp float;
${lighting}
uniform vec3 eye;
uniform vec2 res;uniform mat3 paletteGrade;out vec4 c;float starHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}void main(){vec2 uv=gl_FragCoord.xy/res;float h=uv.y;vec3 col=mix(vec3(.13,.17,.24),vec3(.012,.024,.065),smoothstep(.15,1.,h));float cloud=sin(uv.x*17.+sin(uv.x*7.)*2.+h*18.)*sin(uv.x*8.-h*31.);col+=vec3(.025,.029,.043)*smoothstep(.1,.8,cloud)*smoothstep(.3,.8,h);vec2 grid=uv*vec2(res.x/res.y,1.)*145.;vec2 cell=floor(grid);float r=starHash(cell);vec2 center=vec2(.2+.6*starHash(cell+17.),.2+.6*starHash(cell+91.));float d=length(fract(grid)-center);float star=(1.-smoothstep(.025,.12,d))*step(.975,r)*smoothstep(.25,.85,h);col+=star*mix(vec3(.65,.78,1.),vec3(1.,.85,.68),starHash(cell+8.))*(.35+.65*starHash(cell+43.))*(1.-.55*smoothstep(.1,.8,cloud));if(spill){
 vec3 glow=vec3(0.);
 for(int i=1;i<=5;i++){
 float distanceZ=float(i)*56.;
 glow+=cityLight(eye+vec3((.5-uv.x)*res.x/res.y*distanceZ,32.-eye.y,distanceZ));
 }
 col+=glow*(.045+.075*smoothstep(.1,.8,cloud))*(1.-smoothstep(.5,1.,h));
}
c=vec4(paletteGrade*col,1.);}`,
)
const empty = gl.createVertexArray()
function norm(a) {
  let l = Math.hypot(...a)
  return a.map((x) => x / l)
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
function dot(a, b) {
  return a.reduce((s, x, i) => s + x * b[i], 0)
}
function matrix(e, t, aspect) {
  let z = norm(e.map((x, i) => x - t[i])),
    x = norm(cross([0, 1, 0], z)),
    y = cross(z, x),
    v = [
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
    ],
    f = 1 / Math.tan(0.95 / 2),
    p = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, -1.004008, -1, 0, 0, -8.016032, 0]
  return new Float32Array(
    Array.from({ length: 16 }, (_, i) => {
      let r = i % 4,
        k = i >> 2
      return (
        p[r] * v[k * 4] +
        p[r + 4] * v[k * 4 + 1] +
        p[r + 8] * v[k * 4 + 2] +
        p[r + 12] * v[k * 4 + 3]
      )
    }),
  )
}
const atmos = program(
  `#version 300 es
precision highp float;uniform mat4 vp;uniform vec3 eye;uniform float time;out float alpha;out float mode;void main(){int id=gl_VertexID;int group=id/24;float k=float(id%24);float g=float(group);float row=floor(eye.z/80.)+mod(g,18.)-3.;float x=(mod(floor(g/18.),8.)-4.)*80.+12.;float z=row*80.+12.;mode=mod(g,5.)<1.?1.:0.;float phase=fract(k/24.+time*.14);vec3 p=vec3(x+phase*3.,23.+phase*14.,z+sin(phase*4.+g)*2.);if(mode>0.5){float angle=time*.16+g;float d=k*3.;p=vec3(x+sin(angle)*d,24.+d*.8,z+cos(angle)*d);}gl_Position=vp*vec4(p,1.);gl_PointSize=clamp((mode>.5?900.:650.)/max(8.,gl_Position.w)*(1.+phase),2.,70.);alpha=mode>.5?.035:(1.-phase)*.11;}`,
  `#version 300 es
precision highp float;in float alpha;in float mode;out vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;c=vec4(mode>.5?vec3(.48,.72,1.):vec3(.49,.58,.65),alpha*exp(-d*d*5.)*(1.-smoothstep(.65,1.,d)));}`,
)
const reflectionTex = gl.createTexture(),
  reflectionFbo = gl.createFramebuffer(),
  reflectionDepth = gl.createRenderbuffer()
let rw = 0,
  rh = 0
function reflectionSize(W, H) {
  let w = Math.max(1, Math.floor(W * 0.65)),
    h = Math.max(1, Math.floor(H * 0.65))
  if (w === rw && h === rh) return
  rw = w
  rh = h
  gl.activeTexture(gl.TEXTURE2)
  gl.bindTexture(gl.TEXTURE_2D, reflectionTex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.bindFramebuffer(gl.FRAMEBUFFER, reflectionFbo)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, reflectionTex, 0)
  gl.bindRenderbuffer(gl.RENDERBUFFER, reflectionDepth)
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h)
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, reflectionDepth)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
}
const weatherProg = program(
  `#version 300 es
precision highp float;
${lighting}
uniform mat3 paletteGrade;
out vec3 tint;
layout(location=0)in vec3 p;layout(location=1)in float type;uniform mat4 vp;uniform float height;out float kind;void main(){kind=type;tint=spill?paletteGrade*(vec3(.72,.8,.92)+cityLight(p)*1.7):vec3(.83,.91,1.);gl_Position=vp*vec4(p,1.);gl_PointSize=clamp(height*(type>.5?.16:.09)/max(1.,gl_Position.w),1.,9.);}`,
  `#version 300 es
precision highp float;in vec3 tint;in float kind;out vec4 c;void main(){float a=kind>.5?1.-smoothstep(.1,.5,length(gl_PointCoord-.5)):.28;c=vec4(tint,a*.8);}`,
)
const weatherVAO = gl.createVertexArray(),
  weatherBuf = gl.createBuffer()
gl.bindVertexArray(weatherVAO)
gl.bindBuffer(gl.ARRAY_BUFFER, weatherBuf)
gl.enableVertexAttribArray(0)
gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0)
gl.enableVertexAttribArray(1)
gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12)
function drawWeather(vp, H) {
  let rain = [],
    snow = []
  for (const p of particles) {
    if (p.type) snow.push(p.x, p.y, p.z, 1)
    else rain.push(p.x, p.y, p.z, 0, p.x + 0.08, p.y + 1.8, p.z, 0)
  }
  gl.useProgram(weatherProg)
  applyPalette(weatherProg)
  gl.uniformMatrix4fv(gl.getUniformLocation(weatherProg, 'vp'), false, vp)
  gl.uniform1f(gl.getUniformLocation(weatherProg, 'height'), H)
  gl.bindVertexArray(weatherVAO)
  gl.bindBuffer(gl.ARRAY_BUFFER, weatherBuf)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  gl.depthMask(false)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rain), gl.DYNAMIC_DRAW)
  gl.drawArrays(gl.LINES, 0, rain.length / 4)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(snow), gl.DYNAMIC_DRAW)
  gl.drawArrays(gl.POINTS, 0, snow.length / 4)
  gl.depthMask(true)
  gl.disable(gl.BLEND)
}
const traffic = mesh(new Array(10 * 40000).fill(0))
const post = postProcess(gl, program, empty)
const light = lightField(gl, campaigns)
const { settings, resolution } = effectControls(() => {
  post.reset()
  schedule(frame)
})
let frameLast = 0
function frame(now) {
  let dt = Math.max(0, Math.min(0.05, (now - frameLast) / 1000))
  frameLast = now
  const goal = palettes[Number(paletteUI.value) || 0][1]
  for (let k = 0; k < 9; k++) gradeNow[k] += (goal[k] - gradeNow[k]) * (1 - Math.exp(-dt * 4))
  const forward = keys.has('ArrowUp') || keys.has('KeyW'),
    back = keys.has('ArrowDown') || keys.has('KeyS'),
    rise = keys.has('ArrowRight') || keys.has('KeyE') || keys.has('PageUp'),
    fall = keys.has('ArrowLeft') || keys.has('KeyQ') || keys.has('PageDown')
  let desired = forward === back ? 12 : forward ? 36 : -30
  let vy = rise === fall ? 0 : rise ? 22 : -22
  let blend = 1 - Math.exp(-dt * 7)
  flightSpeed += (desired - flightSpeed) * blend
  verticalSpeed += (vy - verticalSpeed) * blend
  flightZ += flightSpeed * dt
  flightY = Math.max(30, Math.min(350, flightY + verticalSpeed * dt))
  simTime += dt
  let t = simTime
  let z = flightZ,
    x = 0,
    y = flightY
  let e = [x, y, z],
    target = [x, y - 15, z + 110]
  let cz = Math.floor(z / S)
  for (let i = -4; i <= 4; i++)
    for (let j = cz - 3; j <= cz + 7; j++) {
      let key = i + ',' + j
      if (!chunks.has(key)) chunks.set(key, chunk(i, j))
    }
  for (let [key, m] of chunks) {
    let [i, j] = key.split(',').map(Number)
    if (j < cz - 4 || j > cz + 8) {
      gl.deleteBuffer(m.buf)
      gl.deleteVertexArray(m.vao)
      chunks.delete(key)
      for (let bx = i * 3; bx < i * 3 + 3; bx++)
        for (let bz = j * 3; bz < j * 3 + 3; bz++) roofBins.delete(bx + ',' + bz)
      continue
    }
  }
  light(chunks, z, settings.spill, [sky, prog, weatherProg])
  const playing = play.textContent === 'Pause'
  const { taa, bloom } = settings
  let ratio = Math.min(devicePixelRatio, 1.5) * resolution(playing),
    W = Math.max(1, Math.floor(innerWidth * ratio)),
    H = Math.max(1, Math.floor(innerHeight * ratio))
  if (c.width !== W || c.height !== H) {
    c.width = W
    c.height = H
  }
  reflectionSize(W, H)
  // History lives on a stable pixel grid. Only jitter the rasterization matrix.
  const stableVP = matrix(e, target, W / H)
  const vpNow = stableVP.slice()
  if (taa || bloom) post.begin(W, H, vpNow, taa)
  gl.activeTexture(gl.TEXTURE2)
  gl.bindTexture(gl.TEXTURE_2D, reflectionTex)
  gl.viewport(0, 0, W, H)
  gl.disable(gl.DEPTH_TEST)
  gl.useProgram(sky)
  applyPalette(sky)
  gl.uniform3fv(gl.getUniformLocation(sky, 'eye'), e)
  gl.uniform2f(gl.getUniformLocation(sky, 'res'), W, H)
  gl.bindVertexArray(empty)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  gl.clear(gl.DEPTH_BUFFER_BIT)
  gl.enable(gl.DEPTH_TEST)
  gl.enable(gl.CULL_FACE)
  gl.useProgram(prog)
  applyPalette(prog)
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, adTex)
  gl.uniform1i(gl.getUniformLocation(prog, 'ads'), 0)
  gl.uniform1i(gl.getUniformLocation(prog, 'windows'), 1)

  gl.uniform3fv(gl.getUniformLocation(prog, 'eye'), e)
  gl.uniform1f(gl.getUniformLocation(prog, 'time'), t)
  let a = []
  const wrap = (v, n) => ((v % n) + n) % n
  for (let i = 0; i < 210; i++) {
    let road = (i % 9) - 4,
      dir = i % 2 ? 1 : -1,
      lane = road * 80 + dir * (3 + ((i >> 1) % 2) * 3),
      zz = z - 250 + wrap(i * 73 + t * dir * (9 + (i % 11)) - z, 1600),
      len = 3.6 + (i % 7) * 0.45
    let hue = i % 5
    box(a, lane, 0.85, zz, 1.8, 1.3, len, 0.045 + hue * 0.035, 0.075, 0.12, 4)
    box(a, lane, 1.65, zz - dir * 0.25, 1.55, 0.55, len * 0.55, 0.055, 0.12, 0.17, 4)
    for (let side of [-1, 1]) {
      box(
        a,
        lane + side * 0.62,
        0.85,
        zz - dir * (len / 2 + 0.06),
        0.35,
        0.22,
        0.12,
        1,
        0.055,
        0.025,
        1,
      )
      box(
        a,
        lane + side * 0.62,
        0.85,
        zz + dir * (len / 2 + 0.06),
        0.35,
        0.22,
        0.12,
        0.7,
        0.86,
        1,
        1,
      )
    }
  }
  // Air taxis use the open street corridors, above the ground traffic.
  for (let i = 0; i < 42; i++) {
    let dir = i % 2 ? 1 : -1,
      xx = ((i % 7) - 3) * 80 + dir * 4,
      zz = z - 300 + wrap(i * 113 + t * dir * (18 + (i % 8)) - z, 1800),
      yy = 36 + (i % 4) * 14 + Math.sin(t * 0.4 + i) * 0.7
    box(a, xx, yy, zz, 3.1, 1.2, 6.4, 0.09, 0.13, 0.19, 4)
    box(a, xx, yy + 0.8, zz + dir * 0.7, 2.1, 0.65, 2.8, 0.12, 0.28, 0.39, 4)
    box(a, xx, yy - 0.35, zz, 5.2, 0.25, 2.1, 0.08, 0.11, 0.15, 4)
    box(a, xx - 2.45, yy - 0.3, zz, 0.32, 0.22, 0.6, 1, 0.08, 0.05, 14)
    box(a, xx + 2.45, yy - 0.3, zz, 0.32, 0.22, 0.6, 0.08, 1, 0.55, 14)
    box(a, xx, yy - 0.65, zz - dir * 2.7, 1.7, 0.16, 0.3, 0.18, 0.65, 1, 1)
  }
  // Passenger trains, cross traffic and sidewalk pedestrians.
  // World-space periodic trains: one direction per guideway, no camera-relative teleportation.
  for (let road = -4; road <= 4; road++)
    for (const dir of [-1, 1]) {
      const xx = road * 80 + dir * 11.5,
        period = 360,
        speed = 22 + ((road + 4) % 3) * 3
      const phase = dir * t * speed + road * 97 + (dir > 0 ? 0 : 173)
      const first = Math.floor((z - 300 - phase) / period),
        end = Math.ceil((z + 1750 - phase) / period)
      const paint = [
        [0.14, 0.27, 0.39],
        [0.32, 0.16, 0.27],
        [0.26, 0.28, 0.32],
      ][(road + 4) % 3]
      for (let n = first; n <= end; n++) {
        const zz = phase + n * period
        if (zz < z - 250 || zz > z + 1700) continue
        for (let k = 0; k < 4; k++) {
          const q = zz - k * dir * 11.5,
            nose = k === 0 ? dir : k === 3 ? -dir : 0
          box(a, xx, 21.05, q, 3.25, 2.25, 9.4, ...paint, 4)
          box(a, xx, 22.35, q, 2.8, 0.36, 8.8, 0.26, 0.32, 0.39, 4)
          box(a, xx, 19.95, q, 2.65, 0.35, 8.7, 0.045, 0.07, 0.1, 4)
          for (const side of [-1, 1]) {
            box(a, xx + side * 1.64, 20.25, q, 0.06, 0.13, 9.2, 0.1, 0.65, 0.95, 1)
            box(a, xx + side * 1.64, 22.02, q, 0.06, 0.09, 9.1, 0.85, 0.42, 0.13, 1)
            for (let w = 0; w < 5; w++) {
              let wz = q + (w - 2) * 1.65
              box(a, xx + side * 1.635, 21.45, wz, 0.045, 0.88, 1.35, 0.035, 0.08, 0.13, 4)
              box(
                a,
                xx + side * 1.665,
                21.45,
                wz,
                0.035,
                0.69,
                1.12,
                0.22 + 0.06 * ((w + k) % 3),
                0.31,
                0.38,
                1,
              )
            }
            box(a, xx + side * 1.4, 19.82, q, 0.12, 0.1, 7.9, 0.12, 0.48, 0.95, 1)
          }
          if (nose) {
            for (let step = 0; step < 4; step++) {
              let width = 3.1 - step * 0.56
              box(
                a,
                xx,
                20.95 - step * 0.12,
                q + nose * (4.85 + step * 0.43),
                width,
                1.95 - step * 0.25,
                0.48,
                ...paint,
                4,
              )
            }
            box(a, xx, 21.65, q + nose * 5.1, 2.45, 0.55, 0.12, 0.055, 0.13, 0.22, 4)
            for (const side of [-1, 1])
              box(
                a,
                xx + side * 0.55,
                20.65,
                q + nose * 6.4,
                0.48,
                0.18,
                0.08,
                ...(k === 0 ? [0.65, 0.9, 1] : [1, 0.055, 0.025]),
                1,
              )
          }
          if (k < 3) box(a, xx, 20.8, q - dir * 5.75, 2.0, 1.45, 2.2, 0.055, 0.075, 0.1, 4)
        }
      }
    }
  for (let i = 0; i < 100; i++) {
    let zz = (Math.floor(z / 80) + (i % 19) - 4) * 80 + (i % 2 ? 4 : -4),
      dir = i % 2 ? 1 : -1,
      xx = -650 + wrap(i * 79 + t * dir * (7 + (i % 6)), 1300)
    box(a, xx, 0.8, zz, 4.5, 1.3, 1.8, 0.09, 0.13, 0.19, 4)
    box(a, xx, 1.55, zz, 2.4, 0.5, 1.5, 0.08, 0.19, 0.26, 4)
    box(a, xx + dir * 2.3, 0.85, zz, 0.13, 0.25, 1.2, 0.8, 0.9, 1, 1)
    box(a, xx - dir * 2.3, 0.85, zz, 0.13, 0.25, 1.2, 1, 0.06, 0.03, 1)
  }
  for (let i = 0; i < 260; i++) {
    let xx = ((i % 9) - 4) * 80 + (i % 2 ? 15 : -15),
      zz = z - 150 + wrap(i * 31 + t * (i % 2 ? 1 : -1) * (0.7 + (i % 5) * 0.13) - z, 1000),
      stride = Math.sin(t * 7 + i) * 0.16
    box(a, xx, 1.15, zz, 0.48, 0.8, 0.34, 0.12 + (i % 4) * 0.045, 0.13, 0.18, 4)
    box(a, xx, 1.73, zz, 0.27, 0.28, 0.27, 0.35, 0.25, 0.19, 4)
    for (let side of [-1, 1])
      box(a, xx + side * 0.12, 0.43, zz + side * stride, 0.17, 0.72, 0.19, 0.065, 0.08, 0.11, 4)
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, traffic.buf)
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(a))
  advanceWeather(dt)

  gl.useProgram(prog)
  gl.uniform1f(gl.getUniformLocation(prog, 'wetness'), wetness)
  gl.uniform1f(gl.getUniformLocation(prog, 'snowCover'), snowCover)
  gl.uniform2f(gl.getUniformLocation(prog, 'resolution'), W, H)
  gl.uniform1i(gl.getUniformLocation(prog, 'reflection'), 2)
  // Flight always faces +Z. Conservatively reject entire blocks outside the
  // horizontal field of view, allowing for camera pitch and mirrored roofs.
  const visible = []
  for (const block of chunks.values()) {
    const far = block.farZ - z + 100
    if (far > 0 && Math.abs(block.x) < S / 2 + 10 + (far * 0.53 * W) / H) visible.push(block)
  }
  if (wetness > 0.005) {
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, adTex)
    gl.bindFramebuffer(gl.FRAMEBUFFER, reflectionFbo)
    gl.viewport(0, 0, rw, rh)
    gl.clearColor(0.045, 0.075, 0.12, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    let mirror = new Float32Array(vpNow)
    for (let k = 4; k < 8; k++) mirror[k] *= -1
    gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'vp'), false, mirror)
    gl.uniform1f(gl.getUniformLocation(prog, 'reflectionPass'), 1)
    gl.cullFace(gl.FRONT)
    for (const m of visible) {
      gl.bindVertexArray(m.vao)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, m.count)
    }
    gl.bindVertexArray(traffic.vao)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, a.length / 10)
    gl.cullFace(gl.BACK)
    if (taa || bloom) post.resume()
    else gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, reflectionTex)
  }
  gl.viewport(0, 0, W, H)
  gl.uniform1f(gl.getUniformLocation(prog, 'reflectionPass'), 0)
  gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'vp'), false, vpNow)
  gl.clear(gl.DEPTH_BUFFER_BIT)
  gl.depthFunc(gl.LESS)
  for (const m of visible) {
    gl.bindVertexArray(m.vao)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, m.count)
  }
  gl.bindVertexArray(traffic.vao)
  gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, a.length / 10)
  gl.depthFunc(gl.LESS)
  drawWeather(vpNow, H)
  gl.useProgram(atmos)
  gl.uniformMatrix4fv(gl.getUniformLocation(atmos, 'vp'), false, vpNow)
  gl.uniform3fv(gl.getUniformLocation(atmos, 'eye'), e)
  gl.uniform1f(gl.getUniformLocation(atmos, 'time'), t)
  gl.bindVertexArray(empty)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  gl.depthMask(false)
  gl.drawArrays(gl.POINTS, 0, 3456)
  gl.depthMask(true)
  gl.disable(gl.BLEND)
  if (taa || bloom) post.end(stableVP, taa, bloom)
  // Accumulate a few samples without advancing simulation time for paused comparisons.
  if (!playing && taa && post.samples < 4) requestAnimationFrame(() => schedule(frame))
  schedule(frame)
}
schedule(frame)
