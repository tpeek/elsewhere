import {
  airTaxis,
  campaigns,
  wrap,
  cityBlock,
  palettes,
  monochrome,
  rng,
  S,
} from '../../public/scenes/afterlight-city.js'
import { schedule } from '../../public/scenes/clock.js'

const canvas = document.getElementById('scene')
const options = { alpha: false, antialias: false }
const gl = canvas.getContext('webgl', options) || canvas.getContext('experimental-webgl', options)
if (!gl) throw Error('Afterlight requires WebGL. Try another scene.')

const palette = document.createElement('select')
palette.setAttribute('aria-label', 'City color scheme')
for (const [name] of palettes) {
  const option = document.createElement('option')
  option.textContent = name
  palette.appendChild(option)
}
document.querySelector('.controls').appendChild(palette)
palette.onchange = () => {
  palette.blur()
  schedule(frame)
}

const program = gl.createProgram()
function shader(type, source) {
  const part = gl.createShader(type)
  gl.shaderSource(part, source)
  gl.compileShader(part)
  if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(part))
  gl.attachShader(program, part)
  gl.deleteShader(part)
}

// The camera looks along the avenue, pitched down toward the road.
shader(
  gl.VERTEX_SHADER,
  `
attribute vec3 position;
attribute vec3 material;
attribute vec3 tint;
attribute vec3 facade;
varying mediump vec3 wall;
uniform float aspect, altitude, offset;
varying mediump vec3 uv;
varying lowp vec3 color;
varying mediump float haze;
void main(){
  vec3 p = position-vec3(0.,altitude,offset);
  float depth = .99083*p.z-.13511*p.y;
  gl_Position=vec4(-1.945*p.x/aspect,1.945*(.99083*p.y+.13511*p.z),depth*1.004-4.01,depth);
  uv=material;
  wall=facade;
  color=tint;
  haze=smoothstep(0.,910.,depth);
}`,
)
shader(
  gl.FRAGMENT_SHADER,
  `
precision mediump float;
uniform sampler2D windows, signs;
uniform mat3 grade;
uniform float snow, wet, panelPhase;
varying vec3 wall;
varying vec3 uv;
varying lowp vec3 color;
varying float haze;
void main(){
  vec3 light=color;
  if(uv.z<.5) {
    light+=texture2D(windows,uv.xy).rgb;
    // Signed style selects cool or warm light. Fade distant edges to avoid shimmer.
    float style=abs(wall.z);
    if(style>.5){
      vec2 edge=vec2(wall.x,1.-wall.x);
      vec2 dist=style>1.5 && style<2.5 ? (edge-.075)*17. : edge*9.;
      vec2 glow=exp(-dist*dist);
      vec3 cool=vec3(.08,.38,.56), warm=vec3(.57,.25,.065);
      vec3 tint=wall.z>0. ? cool : warm;
      vec3 wash=style>3.5 ? cool*glow.x+warm*glow.y : tint*(glow.x+glow.y);
      float power=style>2.5 && style<3.5 ? .10+.95*wall.y*wall.y : .70;
      light+=wash*power*smoothstep(0.,.12,wall.y)*(1.-smoothstep(.12,.65,haze));
    }
  }
  else if(uv.z<1.5) light=texture2D(signs,uv.xy).rgb;
  else if(uv.z>3.5) {
    // Illuminated panels have pulsing rows of cells, separate from printed signs.
    vec2 f=fract(uv.xy*vec2(.4,1.4));
    vec2 cell=step(vec2(.13,.2),f)*step(f,vec2(.84,.8));
    light*=.2+cell.x*cell.y*(1.5+.4*sin(panelPhase+floor(uv.y)));
  }
  else if(uv.z>2.5) light+=vec3(.16,.19,.23)*snow+vec3(.02,.035,.06)*wet;
  gl_FragColor=vec4(grade*mix(light,vec3(.072,.108,.17),haze),1.);
}`,
)
gl.linkProgram(program)
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
gl.useProgram(program)
gl.enable(gl.DEPTH_TEST)
const uniform = (name) => gl.getUniformLocation(program, name)
const offset = uniform('offset')
const altitude = uniform('altitude')
const grade = uniform('grade')
const wet = uniform('wet')
const snow = uniform('snow')
const panelPhase = uniform('panelPhase')
const attributes = ['position', 'material', 'tint', 'facade'].map((name) =>
  gl.getAttribLocation(program, name),
)
for (const index of attributes) gl.enableVertexAttribArray(index)

function texture(name, unit, w, h, draw) {
  const image = document.createElement('canvas')
  image.width = w
  image.height = h
  draw(image.getContext('2d'))
  gl.activeTexture(gl.TEXTURE0 + unit)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.uniform1i(uniform(name), unit)
}

texture('windows', 0, 512, 512, (c) => {
  c.fillStyle = '#000'
  c.fillRect(0, 0, 512, 512)
  const random = rng(83, 12)
  for (let y = 0; y < 512; y += 16)
    for (let x = 0; x < 512; x += 16) {
      const lit = random() < 0.44
      c.fillStyle = lit
        ? ['#ffad62', '#cde2ff', '#65afff', '#ffdab0'][Math.floor(random() * 4)]
        : '#132039'
      c.globalAlpha = lit ? 0.18 + 0.82 * random() : 0.28
      c.fillRect(x + 3, y + 3, 4, 9)
      c.fillRect(x + 8, y + 3, 5, 9)
    }
})
texture('signs', 1, 1024, 512, (c) => {
  campaigns.forEach(([name, sub, tag, ink, bg], i) => {
    c.save()
    c.translate((i % 8) * 128, Math.floor(i / 8) * 64)
    c.fillStyle = bg
    c.fillRect(0, 0, 128, 64)
    c.strokeStyle = ink
    c.fillStyle = ink
    c.strokeRect(3, 3, 122, 58)
    c.font = 'bold 17px sans-serif'
    c.fillText(name, 8, 29, 86)
    c.font = '7px sans-serif'
    c.fillText(sub, 8, 41, 86)
    c.fillText(tag, 8, 55, 110)
    c.beginPath()
    for (let n = 0; n <= 6; n++) {
      const a = (n * Math.PI) / 3 + i
      c.lineTo(108 + 12 * Math.cos(a), 24 + 12 * Math.sin(a))
    }
    c.stroke()
    c.restore()
  })
})

// Expand the shared boxes into just the faces visible from the flight corridor.
// UVs, material type and tint are interleaved, so each block takes one draw.
const stride = 12
function quad(out, a, b, c, d, color, kind = 2, u = 0, v = 0, w = 0, h = 0, style = 0) {
  function point(p, s, t) {
    const panel = kind === 4
    const x = panel ? (s - 0.5) * w : u + s * w
    const y = panel ? (0.5 - t) * h : v + t * h
    out.push(p[0], p[1], p[2], x, y, kind, color[0], color[1], color[2], s, 1 - t, style)
  }
  point(a, 0, 0)
  point(b, 1, 0)
  point(c, 1, 1)
  point(a, 0, 0)
  point(c, 1, 1)
  point(d, 0, 1)
}

// Choose a stable style once per building, outside the fragment shader.
function cornerStyle(x, z) {
  const random = rng(Math.floor(x * 0.1) + 91, Math.floor(z * 0.1) + 37)
  const style = Math.floor(random() * 10)
  if (style >= 4) return 0
  return (style + 1) * (random() < 0.55 ? 1 : -1)
}
function flat(out, x, y, z, w, d, color, kind = 2) {
  quad(out, [x, y, z], [x + w, y, z], [x + w, y, z + d], [x, y, z + d], color, kind)
}
function block(cx, cz) {
  const boxes = cityBlock(cx, cz)
  const out = []
  for (let i = 0; i < boxes.length; i += 10) {
    const [x, y, z, w, h, d, r, g, b, k] = boxes.slice(i, i + 10)
    const building = k === 0 || k === 19 || k === 20
    const ad = k >= 100
    // Omit rooftop fittings and small props outside the central avenue.
    if (!building && !ad && k !== 2 && (Math.abs(x) > 90 || (Math.max(w, h, d) < 3 && k !== 14)))
      continue
    if (Math.abs(x) > 240 && (ad || y > h)) continue
    const l = x - w / 2,
      right = x + w / 2,
      near = z - d / 2,
      far = z + d / 2,
      top = y + h / 2,
      bottom = y - h / 2
    const color = k === 1 ? [r * 2.8, g * 2.8, b * 2.8] : [r, g, b]
    const style = building ? cornerStyle(x, z) : 0
    const kind = building ? 0 : ad ? 1 : k === 3 ? 4 : 2
    const u = ad ? ((k - 100) % 8) / 8 + 0.001 : Math.abs(x % 31) / 32
    const v = ad ? Math.floor((k - 100) / 8) / 8 + 0.002 : Math.abs(z % 31) / 32
    const dv = k === 3 ? h : ad ? 0.121 : Math.max(1, Math.round(h / 3.6)) / 32
    if (!ad)
      flat(
        out,
        l,
        top,
        near,
        w,
        d,
        building ? [0.058, 0.074, 0.1] : k === 3 ? [r * 0.2, g * 0.2, b * 0.2] : color,
        building || k === 2 ? 3 : 2,
      )
    if (h < 0.5 || k === 2) continue
    if (!ad || w > d)
      quad(
        out,
        [right, top, near],
        [l, top, near],
        [l, bottom, near],
        [right, bottom, near],
        color,
        kind,
        u,
        v,
        k === 3 ? w : ad ? 0.123 : Math.round(w / 3.1) / 32,
        dv,
        style,
      )
    if (!ad || d > w) {
      const side = x < 0 ? right : l
      const start = x < 0 ? far : near,
        end = x < 0 ? near : far
      quad(
        out,
        [side, top, start],
        [side, top, end],
        [side, bottom, end],
        [side, bottom, start],
        building ? [r * 0.63, g * 0.63, b * 0.63] : color,
        kind,
        u,
        v,
        k === 3 ? d : ad ? 0.123 : Math.round(d / 3.1) / 32,
        dv,
        style,
      )
    }
  }
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW)
  return { buffer, count: out.length / stride }
}
function draw(buffer, count) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  for (let i = 0; i < attributes.length; i++)
    gl.vertexAttribPointer(attributes[i], 3, gl.FLOAT, false, stride * 4, i * 12)
  gl.drawArrays(gl.TRIANGLES, 0, count)
}

const blocks = Object.create(null)
const moving = gl.createBuffer()
const random = rng(61, 3)
// The modern avenue has 23 cars per 1600 units, or about 11 in view.
// One speed per lane preserves gaps even as cars wrap around the block.
const roadLength = 760
const cars = []
const traffic = rng(94, 17)
for (let lane = 0; lane < 4; lane++) {
  const direction = lane % 2 ? 1 : -1
  const count = lane === 3 ? 2 : 3
  const spacing = roadLength / count
  const phase = traffic() * spacing
  for (let i = 0; i < count; i++) {
    cars.push({
      x: direction * (lane < 2 ? 3 : 6),
      start: phase + (i + 0.6 * traffic()) * spacing,
      speed: direction * (lane < 2 ? 17 : 10),
    })
  }
}
const drops = []
for (let i = 0; i < 240; i++) drops.push([random(), random(), random()])
let weatherBlock = -1,
  rainMinute,
  snowMinute
function motion(time, height, distance) {
  const out = []
  const minute = Math.floor(time / 60)
  if (weatherBlock !== Math.floor(minute / 10)) {
    weatherBlock = Math.floor(minute / 10)
    rainMinute = 1 + Math.floor(random() * 7)
    snowMinute = 1 + ((rainMinute + 3) % 8)
  }
  const raining = minute % 10 === rainMinute,
    snowing = minute % 10 === snowMinute
  gl.uniform1f(panelPhase, (time * 0.7) % (2 * Math.PI))
  gl.uniform1f(wet, raining ? 1 : 0)
  gl.uniform1f(snow, snowing ? 0.4 : 0)
  for (const car of cars) {
    const z = wrap(car.start + car.speed * time - distance, roadLength)
    const x = car.x
    flat(out, x - 0.9, 1.5, z, 1.8, 4, [0.12, 0.14, 0.18])
    const lamps = car.speed > 0 ? [1, 0.08, 0.03] : [1, 0.9, 0.7]
    for (const dx of [-0.8, 0.43]) {
      flat(out, x + dx, 1.52, z, 0.39, 0.74, lamps)
      flat(out, x + dx, 0.1, z - 2, 0.39, raining ? 2 : 1, [
        lamps[0] * 0.31,
        lamps[1] * 0.31,
        lamps[2] * 0.31,
      ])
    }
  }
  // Traffic is drawn in camera-relative coordinates. Keep the original flight
  // paths and draw only the three faces of each part facing the camera.
  airTaxis(out, time, distance, (vertices, x, y, worldZ, w, h, d, r, g, b) => {
    const z = worldZ - distance
    if (z + d / 2 < 2 || z - d / 2 > 910) return
    const left = x - w / 2,
      right = x + w / 2,
      top = y + h / 2,
      bottom = y - h / 2,
      near = z - d / 2,
      far = z + d / 2
    const color = [r, g, b]
    const side = x < 0 ? right : left
    flat(vertices, left, height >= y ? top : bottom, near, w, d, color)
    quad(
      vertices,
      [left, top, near],
      [right, top, near],
      [right, bottom, near],
      [left, bottom, near],
      color,
    )
    quad(
      vertices,
      [side, top, near],
      [side, top, far],
      [side, bottom, far],
      [side, bottom, near],
      color,
    )
  })
  if (raining || snowing)
    for (const [a, b, c] of drops) {
      const z = 4 + c * 26
      const y =
        height +
        (((b - time * (raining ? 1.25 : 0.095) + Math.ceil(time * 1.25)) % 1) - 0.6) * z * 1.25
      const x = (a - 0.5) * z * 2 + Math.sin(time * 1.2 + b * 32) * 0.38
      const w = snowing ? 0.055 : 0.022,
        h = snowing ? 0.055 : 0.63
      const drift = snowing ? 0 : 0.095
      quad(
        out,
        [x, y, z],
        [x + w, y, z],
        [x + w + drift, y - h, z],
        [x + drift, y - h, z],
        snowing ? [0.79, 0.86, 1] : [0.27, 0.35, 0.46],
      )
    }
  gl.bindBuffer(gl.ARRAY_BUFFER, moving)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STREAM_DRAW)
  return out.length / stride
}

function resize() {
  const scale = Math.min(1, 1024 / Math.max(innerWidth, innerHeight))
  canvas.width = Math.round(innerWidth * scale)
  canvas.height = Math.round(innerHeight * scale)
  gl.viewport(0, 0, canvas.width, canvas.height)
  gl.uniform1f(uniform('aspect'), canvas.width / canvas.height)
  schedule(frame)
}
const keys = Object.create(null)
window.addEventListener('keydown', (e) => {
  if (e.target === palette || e.altKey || e.ctrlKey || e.metaKey) return
  if (e.code === 'Space' && !e.repeat) {
    e.preventDefault()
    document.getElementById('play').click()
  }
  keys[e.code] = true
})
window.addEventListener('keyup', (e) => {
  delete keys[e.code]
})
window.addEventListener('blur', () => {
  for (const key in keys) delete keys[key]
})
let distance = 0,
  height = 75,
  previous = 0
function frame(now) {
  const dt = (now - previous) / 1000
  previous = now
  distance += dt * (keys.ArrowUp || keys.KeyW ? 36 : keys.ArrowDown || keys.KeyS ? -30 : 12)
  const rise = keys.ArrowRight || keys.KeyE || keys.PageUp
  const fall = keys.ArrowLeft || keys.KeyQ || keys.PageDown
  height = Math.min(350, Math.max(30, height + dt * (rise ? 22 : fall ? -22 : 0)))
  const selected = palettes[palette.selectedIndex]
  gl.uniformMatrix3fv(
    grade,
    false,
    selected === monochrome
      ? [0.299, 0.299, 0.299, 0.587, 0.587, 0.587, 0.114, 0.114, 0.114]
      : selected[1],
  )
  gl.uniform1f(altitude, height)
  gl.clearColor(0.025, 0.041, 0.079, 1)
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
  const count = motion(now / 1000, height, distance)
  const row = Math.floor(distance / S)
  gl.uniform1f(offset, distance)
  for (const key in blocks)
    if (blocks[key].row > row + 4 || blocks[key].row < row) {
      gl.deleteBuffer(blocks[key].buffer)
      delete blocks[key]
    }
  for (let j = row; j <= row + 4; j++) {
    for (let x = -2; x <= 1; x++) {
      if ((x === -2 || x === 1) && (j + 1) * S - distance < 400 / (canvas.width / canvas.height))
        continue
      const key = x + ',' + j
      if (!blocks[key]) blocks[key] = { ...block(x, j), row: j }
      draw(blocks[key].buffer, blocks[key].count)
    }
  }
  gl.uniform1f(offset, 0)
  draw(moving, count)
  schedule(frame)
}
window.addEventListener('resize', resize)
resize()
