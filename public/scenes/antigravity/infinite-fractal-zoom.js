import { schedule } from '../clock.js'
;(() => {
  'use strict'

  const legacy = document.body.classList.contains('legacy')
  let canvas = document.getElementById('scene')
  const options = { antialias: false, depth: false, stencil: false }
  let gl = canvas.getContext('webgl', options)
  if (legacy && !gl) gl = canvas.getContext('experimental-webgl', options)
  let software

  let width = 0
  let height = 0
  let dpr = 1
  let elapsed = 0
  let lastTime = 0

  // Curated Mandelbrot landmarks with rich spiral & seahorse detail
  // Each dive stays well within float32 precision and crossfades seamlessly to the next.
  const TARGETS = [
    { x: -0.743643887037151, y: 0.13182590420533, maxZoom: 11.5, hue: 0.0 },
    { x: -0.16070135, y: 1.0375665, maxZoom: 10.5, hue: 0.22 },
    { x: -1.25066, y: 0.02012, maxZoom: 10.2, hue: 0.45 },
    { x: 0.281717921930775, y: 0.5771052841488505, maxZoom: 11.0, hue: 0.68 },
    { x: -0.7453, y: 0.1127, maxZoom: 10.8, hue: 0.85 },
  ]

  const DIVE_DURATION = 16.0

  function layoutScene() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    width = window.innerWidth
    height = window.innerHeight
    if (legacy) dpr = Math.min(1, (gl ? 512 : 224) / Math.max(width, height))
    canvas.width = Math.max(1, Math.floor(width * dpr))
    canvas.height = Math.max(1, Math.floor(height * dpr))
    if (software) software.resize()
    if (gl) {
      gl.viewport(0, 0, canvas.width, canvas.height)
    }
  }

  if (legacy && !gl) {
    useSoftware()
    return
  }

  if (!gl) {
    // Graceful 2D fallback if WebGL is unavailable
    const ctx = canvas.getContext('2d')
    const drawFallback = (now) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05)
      lastTime = now
      elapsed += dt
      ctx.fillStyle = '#080b12'
      ctx.fillRect(0, 0, width, height)
      const cx = width * 0.5
      const cy = height * 0.5
      for (let i = 0; i < 16; i++) {
        const phase = (elapsed * 0.18 + i / 16) % 1
        const r = Math.pow(phase, 2.2) * Math.max(width, height) * 0.75
        ctx.strokeStyle = `hsla(${(elapsed * 18 + i * 22) % 360}, 65%, 58%, ${(1 - phase) * 0.45})`
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.stroke()
      }
      schedule(drawFallback)
    }
    window.addEventListener('resize', layoutScene)
    layoutScene()
    schedule(drawFallback)
    return
  }

  const vsSource = `
    attribute vec2 a_pos;
    varying vec2 v_uv;
    void main() {
      v_uv = a_pos;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `

  const iterations = legacy ? 112 : 140
  const fsSource = `
    precision highp float;
    varying vec2 v_uv;

    uniform vec2 u_res;
    uniform vec2 u_centerA;
    uniform float u_scaleA;
    uniform float u_hueA;
    uniform vec2 u_centerB;
    uniform float u_scaleB;
    uniform float u_hueB;
    uniform float u_blend;
    uniform float u_time;

    vec3 palette(float t, float hueShift) {
      vec3 a = vec3(0.45, 0.48, 0.55);
      vec3 b = vec3(0.45, 0.42, 0.40);
      vec3 c = vec3(1.0, 1.0, 1.0);
      vec3 d = vec3(0.05 + hueShift, 0.25 + hueShift, 0.55 + hueShift);
      return a + b * cos(6.28318 * (c * t + d));
    }

    vec3 sampleMandelbrot(vec2 uv, vec2 center, float scale, float hueShift) {
      float aspect = u_res.x / max(u_res.y, 1.0);
      vec2 p = vec2(uv.x * aspect, uv.y) * scale + center;

      vec2 z = vec2(0.0);
      float iter = 0.0;
      const float MAX_ITER = ${iterations}.0;

      for (int i = 0; i < ${iterations}; i++) {
        float x2 = z.x * z.x;
        float y2 = z.y * z.y;
        if (x2 + y2 > 16.0) break;
        z = vec2(x2 - y2 + p.x, 2.0 * z.x * z.y + p.y);
        iter += 1.0;
      }

      if (iter >= MAX_ITER) {
        return vec3(0.02, 0.03, 0.06);
      }

      float logZn = log(dot(z, z)) * 0.5;
      float nu = log(logZn / log(2.0)) / log(2.0);
      float smoothIter = iter + 1.0 - nu;
      float t = smoothIter * 0.024 + u_time * 0.015;
      return palette(t, hueShift);
    }

    void main() {
      // Gentle slow rotation
      float ang = u_time * 0.035;
      float ca = cos(ang);
      float sa = sin(ang);
      vec2 ruv = vec2(v_uv.x * ca - v_uv.y * sa, v_uv.x * sa + v_uv.y * ca);

      vec3 colA = sampleMandelbrot(ruv, u_centerA, u_scaleA, u_hueA);
      vec3 col = colA;

      if (u_blend > 0.001) {
        vec3 colB = sampleMandelbrot(ruv, u_centerB, u_scaleB, u_hueB);
        col = mix(colA, colB, u_blend);
      }

      // Subtle vignette
      float vig = 1.0 - dot(v_uv, v_uv) * 0.22;
      gl_FragColor = vec4(col * clamp(vig, 0.4, 1.0), 1.0);
    }
  `

  function compileShader(type, src) {
    const sh = gl.createShader(type)
    gl.shaderSource(sh, src)
    gl.compileShader(sh)
    return sh
  }

  if (legacy) {
    const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)
    if (!precision || precision.precision < 20) {
      useSoftware()
      return
    }
  }
  const prog = gl.createProgram()
  gl.attachShader(prog, compileShader(gl.VERTEX_SHADER, vsSource))
  gl.attachShader(prog, compileShader(gl.FRAGMENT_SHADER, fsSource))
  gl.linkProgram(prog)
  if (legacy && !gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    useSoftware()
    return
  }
  gl.useProgram(prog)

  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  )

  const aPos = gl.getAttribLocation(prog, 'a_pos')
  gl.enableVertexAttribArray(aPos)
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

  const uRes = gl.getUniformLocation(prog, 'u_res')
  const uCenterA = gl.getUniformLocation(prog, 'u_centerA')
  const uScaleA = gl.getUniformLocation(prog, 'u_scaleA')
  const uHueA = gl.getUniformLocation(prog, 'u_hueA')
  const uCenterB = gl.getUniformLocation(prog, 'u_centerB')
  const uScaleB = gl.getUniformLocation(prog, 'u_scaleB')
  const uHueB = gl.getUniformLocation(prog, 'u_hueB')
  const uBlend = gl.getUniformLocation(prog, 'u_blend')
  const uTime = gl.getUniformLocation(prog, 'u_time')

  function render() {
    const cyclePos = elapsed / DIVE_DURATION
    const idxA = Math.floor(cyclePos) % TARGETS.length
    const idxB = (idxA + 1) % TARGETS.length
    const fracA = cyclePos - Math.floor(cyclePos)

    const targetA = TARGETS[idxA]
    const targetB = TARGETS[idxB]

    const scaleA = 1.6 * Math.exp(-fracA * targetA.maxZoom)

    // Crossfade during the last 22% of each dive into the start of the next dive
    const fadeStart = 0.78
    let blend = 0
    let scaleB = 1.6
    if (fracA > fadeStart) {
      const t = (fracA - fadeStart) / (1.0 - fadeStart)
      blend = t * t * (3 - 2 * t)
      const fracB = (fracA - fadeStart) * 0.25
      scaleB = 1.6 * Math.exp(-fracB * targetB.maxZoom)
    }

    if (software) {
      software.draw(elapsed, targetA, scaleA, targetB, scaleB, blend)
      return
    }
    gl.uniform2f(uRes, canvas.width, canvas.height)
    gl.uniform2f(uCenterA, targetA.x, targetA.y)
    gl.uniform1f(uScaleA, scaleA)
    gl.uniform1f(uHueA, targetA.hue)
    gl.uniform2f(uCenterB, targetB.x, targetB.y)
    gl.uniform1f(uScaleB, scaleB)
    gl.uniform1f(uHueB, targetB.hue)
    gl.uniform1f(uBlend, blend)
    gl.uniform1f(uTime, elapsed)

    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }

  function frame(now) {
    const dt = (now - lastTime) / 1000
    lastTime = now
    elapsed += dt
    render()
    schedule(frame)
  }

  function useSoftware() {
    if (gl) {
      // A canvas already bound to WebGL cannot acquire a 2D context.
      const replacement = canvas.cloneNode(false)
      canvas.parentNode.replaceChild(replacement, canvas)
      canvas = replacement
      gl = null
    }
    software = softwareRenderer(canvas.getContext('2d'))
    start()
  }

  function start() {
    window.addEventListener('resize', layoutScene)
    layoutScene()
    schedule(frame)
  }

  if (legacy) canvas.addEventListener('webglcontextlost', useSoftware)
  start()
})()

// Small live pixel buffer for GPUs without sufficient fragment precision.
// Reuse a cyclic palette so the inner loop needs no trigonometry per pixel.
function softwareRenderer(ctx) {
  let image
  const palette = new Uint8ClampedArray(256 * 3)
  for (let i = 0; i < 256; i++) {
    const angle = i / 256
    palette[3 * i] = 255 * (0.45 + 0.45 * Math.cos(2 * Math.PI * (angle + 0.05)))
    palette[3 * i + 1] = 255 * (0.48 + 0.42 * Math.cos(2 * Math.PI * (angle + 0.25)))
    palette[3 * i + 2] = 255 * (0.55 + 0.4 * Math.cos(2 * Math.PI * (angle + 0.55)))
  }
  function sample(px, py, offset) {
    const q = (px - 0.25) * (px - 0.25) + py * py
    if (q * (q + px - 0.25) <= 0.25 * py * py || (px + 1) * (px + 1) + py * py <= 0.0625) return -1
    let x = 0,
      y = 0
    for (let i = 0; i < 112; i++) {
      const xx = x * x,
        yy = y * y
      if (xx + yy > 16) {
        const smooth = i + 1 - Math.log((Math.log(xx + yy) * 0.5) / Math.LN2) / Math.LN2
        return 3 * ((256 * (smooth * 0.024 + offset)) & 255)
      }
      y = 2 * x * y + py
      x = xx - yy + px
    }
    return -1
  }
  return {
    resize() {
      image = ctx.createImageData(ctx.canvas.width, ctx.canvas.height)
    },
    draw(time, a, scaleA, b, scaleB, blend) {
      const { width, height, data } = image
      const ca = Math.cos(time * 0.035),
        sa = Math.sin(time * 0.035)
      let p = 0
      for (let row = 0; row < height; row++) {
        const v = 1 - (2 * row + 1) / height
        for (let col = 0; col < width; col++) {
          const u = (2 * col + 1) / width - 1
          const x = ((u * ca - v * sa) * width) / height,
            y = u * sa + v * ca
          const i = sample(a.x + x * scaleA, a.y + y * scaleA, a.hue + time * 0.015)
          const j = blend > 0 ? sample(b.x + x * scaleB, b.y + y * scaleB, b.hue + time * 0.015) : i
          const light = 1 - (u * u + v * v) * 0.22
          for (let k = 0; k < 3; k++) {
            const dark = k === 0 ? 5 : k === 1 ? 8 : 15
            const first = i < 0 ? dark : palette[i + k]
            const second = j < 0 ? dark : palette[j + k]
            data[p++] = light * (first + (second - first) * blend)
          }
          data[p++] = 255
        }
      }
      ctx.putImageData(image, 0, 0)
    },
  }
}
