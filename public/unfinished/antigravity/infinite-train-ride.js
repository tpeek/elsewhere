import { schedule } from '../../scenes/clock.js'
;(() => {
  'use strict'

  const canvas = document.getElementById('scene')
  const ctx = canvas.getContext('2d')

  let width = 0
  let height = 0
  let dpr = 1
  let elapsed = 0
  let distance = 0
  let lastTime = 0

  const stars = []
  const clouds = []
  const trees = []
  const houses = []

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function lerp(a, b, t) {
    return a + (b - a) * t
  }

  function lerpColor(c1, c2, t) {
    const r = Math.round(lerp(c1[0], c2[0], t))
    const g = Math.round(lerp(c1[1], c2[1], t))
    const b = Math.round(lerp(c1[2], c2[2], t))
    return `rgb(${r}, ${g}, ${b})`
  }

  function initWorld() {
    stars.length = 0
    for (let i = 0; i < 110; i++) {
      stars.push({
        x: Math.random(),
        y: Math.random() * 0.52,
        r: rand(0.6, 1.6),
        phase: rand(0, Math.PI * 2),
      })
    }

    clouds.length = 0
    for (let i = 0; i < 9; i++) {
      clouds.push({
        x: rand(0, 1.3),
        y: rand(0.12, 0.36),
        w: rand(90, 210),
        h: rand(22, 44),
        speed: rand(8, 18),
      })
    }

    trees.length = 0
    for (let i = 0; i < 38; i++) {
      trees.push({
        x: rand(0, 1.2),
        scale: rand(0.65, 1.35),
        kind: Math.random() < 0.7 ? 'pine' : 'deciduous',
      })
    }

    houses.length = 0
    for (let i = 0; i < 6; i++) {
      houses.push({
        x: rand(0, 1.5),
        w: rand(22, 34),
        h: rand(16, 24),
      })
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

  function update(dt) {
    elapsed += dt
    const trainSpeed = 240 // px/sec foreground reference
    distance += trainSpeed * dt

    for (const c of clouds) {
      c.x -= (c.speed * dt) / Math.max(width, 800)
      if (c.x < -0.25) c.x = 1.25
    }

    for (const t of trees) {
      t.x -= (trainSpeed * 0.72 * dt) / Math.max(width, 800)
      if (t.x < -0.1) t.x = 1.1 + rand(0, 0.15)
    }

    for (const h of houses) {
      h.x -= (trainSpeed * 0.42 * dt) / Math.max(width, 800)
      if (h.x < -0.15) h.x = 1.2 + rand(0, 0.4)
    }
  }

  function getDayPhase() {
    // 0 = golden afternoon, 0.5 = twilight/night, 1 = morning
    const wave = (Math.sin(elapsed * 0.035 - 0.5) + 1) * 0.5
    return wave // 0 = day/golden, 1 = deep night
  }

  function drawRidge(offset, speed, baseY, amp, freq1, freq2, color) {
    const scroll = distance * speed
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, height)
    for (let x = 0; x <= width + 24; x += 24) {
      const wx = x + scroll + offset
      const y = baseY + Math.sin(wx * freq1) * amp + Math.cos(wx * freq2) * amp * 0.45
      ctx.lineTo(x, y)
    }
    ctx.lineTo(width, height)
    ctx.closePath()
    ctx.fill()
  }

  function render() {
    const night = getDayPhase()
    const skyTop = lerpColor([62, 102, 146], [10, 16, 32], night)
    const skyMid = lerpColor([154, 174, 184], [24, 34, 58], night)
    const skyLow = lerpColor([232, 188, 134], [46, 52, 78], night)

    // Subtle train carriage vertical sway
    const swayY = Math.sin(elapsed * 5.6) * 1.4 + Math.sin(elapsed * 11.2) * 0.6

    ctx.save()
    ctx.translate(0, swayY)

    const skyGrad = ctx.createLinearGradient(0, 0, 0, height * 0.72)
    skyGrad.addColorStop(0, skyTop)
    skyGrad.addColorStop(0.55, skyMid)
    skyGrad.addColorStop(1, skyLow)
    ctx.fillStyle = skyGrad
    ctx.fillRect(0, -10, width, height + 20)

    // Stars at dusk/night
    if (night > 0.3) {
      const starVis = (night - 0.3) / 0.7
      for (const s of stars) {
        const tw = 0.6 + 0.4 * Math.sin(elapsed * 2 + s.phase)
        ctx.fillStyle = `rgba(235, 242, 255, ${starVis * tw * 0.85})`
        ctx.beginPath()
        ctx.arc(s.x * width, s.y * height, s.r, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Sun / Moon
    const orbY = lerp(height * 0.36, height * 0.2, night)
    const orbX = width * 0.74
    if (night < 0.65) {
      const sunAlpha = 1 - night / 0.65
      ctx.fillStyle = `rgba(255, 224, 162, ${0.75 * sunAlpha})`
      ctx.beginPath()
      ctx.arc(orbX, orbY, 26, 0, Math.PI * 2)
      ctx.fill()
    } else {
      const moonAlpha = (night - 0.65) / 0.35
      ctx.fillStyle = `rgba(226, 236, 252, ${0.82 * moonAlpha})`
      ctx.beginPath()
      ctx.arc(orbX - width * 0.14, orbY, 18, 0, Math.PI * 2)
      ctx.fill()
    }

    // Drifting clouds
    const cloudAlpha = lerp(0.32, 0.08, night)
    ctx.fillStyle = `rgba(240, 236, 230, ${cloudAlpha})`
    for (const c of clouds) {
      const cx = c.x * width
      const cy = c.y * height
      ctx.beginPath()
      ctx.ellipse(cx, cy, c.w * 0.5, c.h * 0.5, 0, 0, Math.PI * 2)
      ctx.ellipse(cx - c.w * 0.25, cy + 4, c.w * 0.32, c.h * 0.4, 0, 0, Math.PI * 2)
      ctx.ellipse(cx + c.w * 0.25, cy + 5, c.w * 0.3, c.h * 0.38, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    // Distant mountains
    drawRidge(
      0,
      0.08,
      height * 0.54,
      height * 0.07,
      0.0045,
      0.011,
      lerpColor([88, 102, 118], [20, 26, 44], night),
    )

    // Midground hills
    drawRidge(
      400,
      0.22,
      height * 0.63,
      height * 0.045,
      0.006,
      0.015,
      lerpColor([64, 86, 74], [18, 28, 30], night),
    )

    // Distant cottages / warm lit windows at dusk/night
    const houseBaseY = height * 0.69
    const houseColor = lerpColor([72, 62, 58], [18, 20, 26], night)
    for (const h of houses) {
      const hx = h.x * width
      const hy = houseBaseY
      ctx.fillStyle = houseColor
      ctx.fillRect(hx, hy - h.h, h.w, h.h)
      ctx.beginPath()
      ctx.moveTo(hx - 3, hy - h.h)
      ctx.lineTo(hx + h.w * 0.5, hy - h.h - 10)
      ctx.lineTo(hx + h.w + 3, hy - h.h)
      ctx.closePath()
      ctx.fill()

      if (night > 0.35) {
        const glow = (night - 0.35) / 0.65
        ctx.fillStyle = `rgba(255, 198, 105, ${0.85 * glow})`
        ctx.fillRect(hx + 5, hy - h.h + 5, 5, 6)
        ctx.fillRect(hx + h.w - 10, hy - h.h + 5, 5, 6)
      }
    }

    // Foreground meadow
    drawRidge(
      900,
      0.52,
      height * 0.73,
      height * 0.022,
      0.008,
      0.02,
      lerpColor([46, 68, 44], [12, 20, 18], night),
    )

    // Foreground trees
    const treeBaseY = height * 0.78
    const treeColor = lerpColor([32, 52, 34], [10, 16, 15], night)
    ctx.fillStyle = treeColor
    for (const t of trees) {
      const tx = t.x * width
      const th = 56 * t.scale
      const tw = 24 * t.scale
      if (t.kind === 'pine') {
        ctx.beginPath()
        ctx.moveTo(tx, treeBaseY - th)
        ctx.lineTo(tx - tw * 0.5, treeBaseY)
        ctx.lineTo(tx + tw * 0.5, treeBaseY)
        ctx.closePath()
        ctx.fill()
      } else {
        ctx.fillRect(tx - 2, treeBaseY - th * 0.45, 4, th * 0.45)
        ctx.beginPath()
        ctx.arc(tx, treeBaseY - th * 0.6, tw * 0.48, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Trackside ballast embankment
    ctx.fillStyle = lerpColor([38, 36, 34], [12, 12, 14], night)
    ctx.fillRect(0, height * 0.78, width, height * 0.25)

    // Passing utility poles & catenary wire
    const poleSpacing = 360
    const poleOffset = (distance * 1.15) % poleSpacing
    ctx.strokeStyle = lerpColor([28, 28, 30], [8, 10, 14], night)
    ctx.lineWidth = 4
    const wireY = height * 0.34
    let prevPoleX = -poleOffset - poleSpacing
    for (let px = -poleOffset; px < width + poleSpacing; px += poleSpacing) {
      ctx.beginPath()
      ctx.moveTo(px, height * 0.26)
      ctx.lineTo(px, height * 0.85)
      ctx.stroke()

      // Catenary sag
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(prevPoleX, wireY)
      ctx.quadraticCurveTo((prevPoleX + px) * 0.5, wireY + 18, px, wireY)
      ctx.stroke()
      ctx.lineWidth = 4
      prevPoleX = px
    }

    ctx.restore()

    // Train carriage window frame
    const padX = Math.max(22, width * 0.05)
    const padTop = Math.max(18, height * 0.05)
    const padBot = Math.max(36, height * 0.09)

    ctx.fillStyle = '#121010'
    ctx.fillRect(0, 0, width, padTop)
    ctx.fillRect(0, height - padBot, width, padBot)
    ctx.fillRect(0, 0, padX, height)
    ctx.fillRect(width - padX, 0, padX, height)

    // Rounded window bezel
    ctx.strokeStyle = '#241d18'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.roundRect(padX, padTop, width - padX * 2, height - padTop - padBot, 18)
    ctx.stroke()

    // Subtle warm carriage lamp reflection on the lower-right glass
    const lampGlow = ctx.createRadialGradient(
      width - padX - 40,
      height - padBot - 24,
      4,
      width - padX - 40,
      height - padBot - 24,
      140,
    )
    lampGlow.addColorStop(0, `rgba(255, 196, 118, ${0.12 + night * 0.14})`)
    lampGlow.addColorStop(1, 'rgba(255, 196, 118, 0)')
    ctx.fillStyle = lampGlow
    ctx.fillRect(0, 0, width, height)
  }

  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05)
    lastTime = now
    update(dt)
    render()
    schedule(frame)
  }

  window.addEventListener('resize', layoutScene)
  initWorld()
  layoutScene()
  schedule(frame)
})()
