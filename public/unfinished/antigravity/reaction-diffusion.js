import { schedule } from '../../scenes/clock.js'
;(() => {
  'use strict'

  const canvas = document.getElementById('scene')
  const ctx = canvas.getContext('2d')

  let width = 0
  let height = 0
  let dpr = 1
  let elapsed = 0
  let lastTime = 0

  // Gray-Scott simulation on an efficient 160x100 grid, upscaled smoothly
  const GW = 160
  const GH = 100
  const N = GW * GH
  let A = new Float32Array(N)
  let B = new Float32Array(N)
  let nextA = new Float32Array(N)
  let nextB = new Float32Array(N)

  const offscreen = document.createElement('canvas')
  offscreen.width = GW
  offscreen.height = GH
  const offCtx = offscreen.getContext('2d')
  const imgData = offCtx.createImageData(GW, GH)

  function seedChemical() {
    A.fill(1.0)
    B.fill(0.0)
    for (let s = 0; s < 14; s++) {
      const cx = Math.floor(20 + Math.random() * (GW - 40))
      const cy = Math.floor(15 + Math.random() * (GH - 30))
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          if (dx * dx + dy * dy <= 16) {
            B[(cy + dy) * GW + (cx + dx)] = 1.0
          }
        }
      }
    }
  }

  function layoutScene() {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    width = window.innerWidth
    height = window.innerHeight
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  function stepGrayScott(f, k) {
    const dA = 1.0
    const dB = 0.5
    const dtSim = 1.0

    for (let y = 0; y < GH; y++) {
      const ym = y === 0 ? GH - 1 : y - 1
      const yp = y === GH - 1 ? 0 : y + 1
      const row = y * GW
      const rowM = ym * GW
      const rowP = yp * GW

      for (let x = 0; x < GW; x++) {
        const xm = x === 0 ? GW - 1 : x - 1
        const xp = x === GW - 1 ? 0 : x + 1
        const i = row + x

        const a = A[i]
        const b = B[i]

        const lapA =
          A[row + xm] * 0.2 +
          A[row + xp] * 0.2 +
          A[rowM + x] * 0.2 +
          A[rowP + x] * 0.2 +
          A[rowM + xm] * 0.05 +
          A[rowM + xp] * 0.05 +
          A[rowP + xm] * 0.05 +
          A[rowP + xp] * 0.05 -
          a

        const lapB =
          B[row + xm] * 0.2 +
          B[row + xp] * 0.2 +
          B[rowM + x] * 0.2 +
          B[rowP + x] * 0.2 +
          B[rowM + xm] * 0.05 +
          B[rowM + xp] * 0.05 +
          B[rowP + xm] * 0.05 +
          B[rowP + xp] * 0.05 -
          b

        const abb = a * b * b
        let na = a + (dA * lapA - abb + f * (1 - a)) * dtSim
        let nb = b + (dB * lapB + abb - (k + f) * b) * dtSim

        nextA[i] = na < 0 ? 0 : na > 1 ? 1 : na
        nextB[i] = nb < 0 ? 0 : nb > 1 ? 1 : nb
      }
    }

    const tmpA = A
    A = nextA
    nextA = tmpA
    const tmpB = B
    B = nextB
    nextB = tmpB
  }

  function update(dt) {
    elapsed += dt

    // Smoothly drift between coral (0.0545, 0.062), mitosis (0.0367, 0.0649), and labyrinth (0.042, 0.060)
    const wave = (Math.sin(elapsed * 0.08) + 1) * 0.5
    const f = 0.038 + wave * 0.017
    const k = 0.06 + (1 - wave) * 0.0045

    for (let s = 0; s < 8; s++) {
      stepGrayScott(f, k)
    }

    // Occasionally drop a tiny fresh seed to keep patterns lively
    if (Math.random() < dt * 0.45) {
      const cx = Math.floor(10 + Math.random() * (GW - 20))
      const cy = Math.floor(10 + Math.random() * (GH - 20))
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          B[(cy + dy) * GW + (cx + dx)] = 0.9
        }
      }
    }
  }

  function render() {
    const data = imgData.data
    for (let i = 0; i < N; i++) {
      const v = Math.max(0, Math.min(1, (B[i] - A[i] * 0.15) * 1.9))
      const o = i * 4
      // Deep midnight teal to warm ivory-gold ridges
      data[o] = Math.round(10 + v * 225)
      data[o + 1] = Math.round(18 + Math.pow(v, 0.85) * 198)
      data[o + 2] = Math.round(28 + (1 - Math.abs(v - 0.45) * 1.6) * 125)
      data[o + 3] = 255
    }
    offCtx.putImageData(imgData, 0, 0)

    ctx.imageSmoothingEnabled = true
    ctx.drawImage(offscreen, 0, 0, width, height)
  }

  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05)
    lastTime = now
    update(dt)
    render()
    schedule(frame)
  }

  window.addEventListener('resize', layoutScene)
  layoutScene()
  seedChemical()
  // Warm up 120 steps so organic structures are visible immediately
  for (let i = 0; i < 120; i++) {
    stepGrayScott(0.0545, 0.062)
  }
  schedule(frame)
})()
