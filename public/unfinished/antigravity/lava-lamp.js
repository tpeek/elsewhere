import { schedule } from '../../scenes/clock.js'
;(() => {
  'use strict'

  const canvas = document.getElementById('scene')
  const gl = canvas.getContext('webgl', { antialias: true, depth: false, stencil: false })

  let width = 0
  let height = 0
  let dpr = 1
  let elapsed = 0
  let lastTime = 0

  const BLOB_COUNT = 10
  const blobs = []
  for (let i = 0; i < BLOB_COUNT; i++) {
    blobs.push({
      x: (Math.random() - 0.5) * 0.16,
      y: -0.45 + (i / BLOB_COUNT) * 0.9,
      r: 0.055 + Math.random() * 0.055,
      vy: (Math.random() < 0.5 ? 1 : -1) * (0.04 + Math.random() * 0.05),
      phase: Math.random() * Math.PI * 2,
      wobble: 0.4 + Math.random() * 0.7,
    })
  }

  function updateBlobs(dt) {
    elapsed += dt
    for (const b of blobs) {
      b.phase += dt * b.wobble
      // Thermal convection: warm up near bottom, cool near top
      if (b.y < -0.35) b.vy += 0.09 * dt
      if (b.y > 0.32) b.vy -= 0.09 * dt
      b.vy = Math.max(-0.11, Math.min(0.11, b.vy))
      b.y += b.vy * dt
      b.x += Math.sin(b.phase) * 0.025 * dt
      b.x = Math.max(-0.11, Math.min(0.11, b.x))
    }
  }

  function layoutScene() {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    width = window.innerWidth
    height = window.innerHeight
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    if (gl) {
      gl.viewport(0, 0, canvas.width, canvas.height)
    }
  }

  if (!gl) {
    const ctx = canvas.getContext('2d')
    const drawFallback = (now) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05)
      lastTime = now
      updateBlobs(dt)
      ctx.fillStyle = '#100c14'
      ctx.fillRect(0, 0, width, height)
      for (const b of blobs) {
        const bx = width * 0.5 + b.x * height
        const by = height * 0.5 - b.y * height * 0.75
        ctx.fillStyle = 'rgba(255, 118, 68, 0.78)'
        ctx.beginPath()
        ctx.arc(bx, by, b.r * height * 0.5, 0, Math.PI * 2)
        ctx.fill()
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
    uniform float u_time;
    uniform vec3 u_blobs[10];

    float lampHalfWidth(float y) {
      // Tapered classic lava lamp bottle profile for y in [-0.52, 0.52]
      float t = (y + 0.52) / 1.04;
      float w = mix(0.21, 0.095, pow(clamp(t, 0.0, 1.0), 1.05));
      // Slight rounded belly near bottom
      w += 0.025 * sin(clamp(t, 0.0, 1.0) * 3.14159);
      return w;
    }

    void main() {
      float aspect = u_res.x / max(u_res.y, 1.0);
      vec2 p = vec2(v_uv.x * aspect, v_uv.y);

      // Cozy dark room background with warm ambient lamp glow
      float roomDist = length(p - vec2(0.0, -0.05));
      vec3 bg = vec3(0.055, 0.045, 0.075);
      bg += vec3(0.28, 0.09, 0.14) * exp(-roomDist * 2.1);
      bg += vec3(0.18, 0.08, 0.03) * exp(-length(p - vec2(0.0, -0.45)) * 2.8);

      // Table surface below y = -0.68
      if (p.y < -0.68) {
        bg *= 0.65;
        bg += vec3(0.12, 0.04, 0.05) * exp(-abs(p.x) * 3.0);
      }

      vec3 col = bg;

      float hw = lampHalfWidth(p.y);
      bool inBottle = abs(p.x) < hw && p.y > -0.46 && p.y < 0.44;
      bool inCap = abs(p.x) < lampHalfWidth(0.44) * 1.04 && p.y >= 0.44 && p.y <= 0.55;
      bool inBase = abs(p.x) < mix(0.22, 0.16, (p.y + 0.68) / 0.22) && p.y >= -0.68 && p.y <= -0.46;

      if (inBottle) {
        // Liquid inside bottle
        float liqT = (p.y + 0.46) / 0.90;
        vec3 liquid = mix(vec3(0.32, 0.06, 0.18), vec3(0.12, 0.04, 0.18), liqT);

        // Metaball field
        float field = 0.0;
        for (int i = 0; i < 10; i++) {
          vec3 b = u_blobs[i];
          vec2 d = p - b.xy;
          field += (b.z * b.z) / max(dot(d, d), 0.0002);
        }
        // Bottom wax pool & top meniscus
        field += 0.35 / max((p.y + 0.49) * (p.y + 0.49) * 18.0, 0.02);

        float waxMask = smoothstep(0.92, 1.15, field);
        vec3 hotWax = vec3(1.0, 0.72, 0.26);
        vec3 coolWax = vec3(0.95, 0.24, 0.34);
        vec3 waxCol = mix(hotWax, coolWax, clamp(liqT * 1.15, 0.0, 1.0));

        // Inner glow on wax
        waxCol += vec3(0.18, 0.1, 0.02) * smoothstep(1.1, 2.4, field);

        col = mix(liquid, waxCol, waxMask);

        // Glass specular highlight along left & right edges
        float edgeDist = abs(p.x) / hw;
        col += vec3(0.22, 0.2, 0.25) * smoothstep(0.84, 0.99, edgeDist);
        float spec = exp(-pow((p.x + hw * 0.58) * 32.0, 2.0));
        col += vec3(0.25, 0.25, 0.28) * spec;
      } else if (inCap || inBase) {
        // Brushed dark metal cap and base
        float shade = 0.5 + 0.5 * cos(p.x / max(hw, 0.05) * 2.2);
        col = vec3(0.14, 0.15, 0.18) * (0.6 + 0.6 * shade);
      }

      gl_FragColor = vec4(col, 1.0);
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
  const uTime = gl.getUniformLocation(prog, 'u_time')
  const uBlobs = gl.getUniformLocation(prog, 'u_blobs')
  const blobArray = new Float32Array(BLOB_COUNT * 3)

  function render() {
    for (let i = 0; i < BLOB_COUNT; i++) {
      blobArray[i * 3] = blobs[i].x
      blobArray[i * 3 + 1] = blobs[i].y
      blobArray[i * 3 + 2] = blobs[i].r
    }

    gl.uniform2f(uRes, canvas.width, canvas.height)
    gl.uniform1f(uTime, elapsed)
    gl.uniform3fv(uBlobs, blobArray)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }

  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05)
    lastTime = now
    updateBlobs(dt)
    render()
    schedule(frame)
  }

  window.addEventListener('resize', layoutScene)
  layoutScene()
  schedule(frame)
})()
