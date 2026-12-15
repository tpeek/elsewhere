import { schedule } from '../clock.js'
;(() => {
  'use strict'

  const canvas = document.getElementById('scene')
  const gl = canvas.getContext('webgl', { antialias: false, depth: false, stencil: false })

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
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    if (gl) {
      gl.viewport(0, 0, canvas.width, canvas.height)
    }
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
      const float MAX_ITER = 140.0;

      for (int i = 0; i < 140; i++) {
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

  const prog = gl.createProgram()
  gl.attachShader(prog, compileShader(gl.VERTEX_SHADER, vsSource))
  gl.attachShader(prog, compileShader(gl.FRAGMENT_SHADER, fsSource))
  gl.linkProgram(prog)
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
    const dt = Math.min((now - lastTime) / 1000, 0.05)
    lastTime = now
    elapsed += dt
    render()
    schedule(frame)
  }

  window.addEventListener('resize', layoutScene)
  layoutScene()
  schedule(frame)
})()
