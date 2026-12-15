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

  // Cellular sand grid inside a framed glass panel
  const COLS = 200
  const ROWS = 130
  const grid = new Uint8Array(COLS * ROWS)
  const offscreen = document.createElement('canvas')
  offscreen.width = COLS
  offscreen.height = ROWS
  const offCtx = offscreen.getContext('2d')
  const imgData = offCtx.createImageData(COLS, ROWS)

  const PALETTE = [
    [12, 18, 26], // 0: empty liquid
    [224, 182, 118], // 1: warm ochre
    [186, 102, 74], // 2: terracotta
    [232, 224, 206], // 3: ivory quartz
    [72, 92, 104], // 4: slate mineral
    [126, 148, 122], // 5: sage sand
  ]

  let activeColor = 1
  let flipAngle = 0
  let flipping = false
  let flipTimer = 0
  let cycleTimer = 0
  let emitterX = Math.floor(COLS * 0.5)

  function layoutScene() {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    width = window.innerWidth
    height = window.innerHeight
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  function resetSand() {
    grid.fill(0)
    activeColor = 1
    cycleTimer = 0
  }

  function stepSand() {
    // Emit gentle stream of sand grains from drifting top nozzles
    emitterX = Math.floor(
      COLS * 0.5 + Math.sin(elapsed * 0.55) * COLS * 0.34 + Math.cos(elapsed * 1.2) * COLS * 0.08,
    )

    for (let dx = -2; dx <= 2; dx++) {
      const ex = emitterX + dx
      if (ex >= 1 && ex < COLS - 1 && Math.random() < 0.55) {
        if (grid[ex] === 0) grid[ex] = activeColor
      }
    }

    // Secondary delicate stream
    const ex2 = Math.floor(COLS * 0.5 - Math.sin(elapsed * 0.38) * COLS * 0.28)
    if (ex2 >= 1 && ex2 < COLS - 1 && Math.random() < 0.35 && grid[ex2] === 0) {
      grid[ex2] = ((activeColor + 1) % 5) + 1
    }

    // Cellular automata falling + avalanche
    for (let y = ROWS - 2; y >= 0; y--) {
      const leftToRight = (y + Math.floor(elapsed * 60)) % 2 === 0
      for (let i = 0; i < COLS; i++) {
        const x = leftToRight ? i : COLS - 1 - i
        const idx = y * COLS + x
        const val = grid[idx]
        if (val === 0) continue

        const below = (y + 1) * COLS + x
        if (grid[below] === 0) {
          grid[below] = val
          grid[idx] = 0
        } else {
          const dir = Math.random() < 0.5 ? -1 : 1
          const nx1 = x + dir
          const nx2 = x - dir
          if (nx1 >= 0 && nx1 < COLS && grid[(y + 1) * COLS + nx1] === 0) {
            grid[(y + 1) * COLS + nx1] = val
            grid[idx] = 0
          } else if (nx2 >= 0 && nx2 < COLS && grid[(y + 1) * COLS + nx2] === 0) {
            grid[(y + 1) * COLS + nx2] = val
            grid[idx] = 0
          }
        }
      }
    }
  }

  function update(dt) {
    elapsed += dt

    if (flipping) {
      flipTimer += dt
      const p = Math.min(1, flipTimer / 1.4)
      flipAngle = p * Math.PI
      if (p >= 1) {
        flipping = false
        flipAngle = 0
        resetSand()
      }
      return
    }

    cycleTimer += dt
    activeColor = (Math.floor(cycleTimer / 5.5) % 5) + 1

    stepSand()
    stepSand()

    // Flip frame smoothly after dunes build up
    if (cycleTimer > 28) {
      flipping = true
      flipTimer = 0
    }
  }

  function render() {
    // Dark studio backdrop
    const bg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      20,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.7,
    )
    bg.addColorStop(0, '#171c24')
    bg.addColorStop(1, '#0a0d12')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, width, height)

    // Update offscreen sand image
    const data = imgData.data
    for (let i = 0; i < grid.length; i++) {
      const c = PALETTE[grid[i]]
      const o = i * 4
      data[o] = c[0]
      data[o + 1] = c[1]
      data[o + 2] = c[2]
      data[o + 3] = 255
    }
    offCtx.putImageData(imgData, 0, 0)

    const frameW = Math.min(width * 0.76, height * 1.15)
    const frameH = frameW * (ROWS / COLS)

    ctx.save()
    ctx.translate(width * 0.5, height * 0.5)
    ctx.rotate(flipAngle)

    // Wooden/brass frame shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
    ctx.beginPath()
    ctx.roundRect(-frameW * 0.5 - 10, -frameH * 0.5 - 4, frameW + 20, frameH + 20, 14)
    ctx.fill()

    // Draw sand canvas
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(-frameW * 0.5, -frameH * 0.5, frameW, frameH, 8)
    ctx.clip()
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(offscreen, -frameW * 0.5, -frameH * 0.5, frameW, frameH)

    // Subtle glass sheen
    const sheen = ctx.createLinearGradient(-frameW * 0.5, -frameH * 0.5, frameW * 0.3, frameH * 0.5)
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)')
    sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.01)')
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = sheen
    ctx.fillRect(-frameW * 0.5, -frameH * 0.5, frameW, frameH)
    ctx.restore()

    // Outer frame border
    ctx.strokeStyle = '#3c3128'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.roundRect(-frameW * 0.5 - 3, -frameH * 0.5 - 3, frameW + 6, frameH + 6, 10)
    ctx.stroke()

    ctx.restore()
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
  // Seed a few initial layers so it looks interesting immediately
  for (let i = 0; i < 90; i++) {
    elapsed += 0.03
    stepSand()
  }
  schedule(frame)
})()
