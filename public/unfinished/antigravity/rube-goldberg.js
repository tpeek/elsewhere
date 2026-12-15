import { schedule } from '../../scenes/clock.js'
;(() => {
  'use strict'

  const canvas = document.getElementById('scene')
  const ctx = canvas.getContext('2d')

  let width = 0
  let height = 0
  let dpr = 1
  let lastTime = 0

  // Normalized 1000x620 stage coordinates scaled cleanly to any viewport
  const STAGE_W = 1000
  const STAGE_H = 620
  const CYCLE_DURATION = 11.5

  let cycleTime = 0
  const soundRings = []

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v))
  }

  function lerp(a, b, t) {
    return a + (b - a) * t
  }

  function easeInOut(t) {
    t = clamp(t, 0, 1)
    return t * t * (3 - 2 * t)
  }

  function easeIn(t) {
    t = clamp(t, 0, 1)
    return t * t
  }

  function layoutScene() {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    width = window.innerWidth
    height = window.innerHeight
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  function spawnRing(x, y, color) {
    if (soundRings.length > 12) soundRings.shift()
    soundRings.push({ x, y, r: 8, alpha: 0.8, color })
  }

  // Reusable module state computed cleanly from cycleTime
  function getMachineState(t) {
    // Timeline (seconds):
    // 0.0 - 2.0 : Brass elevator lifts marble A from bottom-left (140, 490) to top chute (140, 130)
    // 2.0 - 4.0 : Marble A rolls down Ramp 1 (140,130 -> 450,215), rings chime at t=3.1
    // 4.0 - 5.6 : Marble A hits 6 dominoes (465..605, y=225) which topple sequentially
    // 5.6 - 6.8 : Last domino tips seesaw (650,245), launching marble B up into funnel (775, 195)
    // 6.8 - 8.4 : Marble B drops through spiral/zigzag chute (775,195 -> 845,355 -> 690,415)
    // 8.4 - 9.8 : Marble B strikes pendulum hammer (660,350), knocking marble A/B along return rail (650,490 -> 140,490)
    // 9.8 - 11.5: Reset bar smoothly stands dominoes back up & seesaw levels as marble settles into elevator

    let marbleX
    let marbleY
    let marbleRot = 0

    let marble2Visible = false
    let marble2X = 695
    let marble2Y = 232

    let elevatorY
    let bellAngle = 0
    let seesawAngle = -0.22
    let pendulumAngle = 0.0
    let dominoAngles = [0, 0, 0, 0, 0, 0]

    if (t < 2.0) {
      const p = easeInOut(t / 2.0)
      elevatorY = lerp(490, 130, p)
      marbleX = 140
      marbleY = elevatorY - 12
      // Gently reset dominoes if still tilted? Already reset at end of prev cycle
    } else if (t < 4.0) {
      // Elevator stays briefly then descends
      elevatorY = t < 2.6 ? 130 : lerp(130, 490, easeInOut((t - 2.6) / 1.4))
      const p = easeIn((t - 2.0) / 2.0)
      marbleX = lerp(140, 455, p)
      marbleY = lerp(118, 212, p)
      marbleRot = p * 10
      if (t > 3.05) {
        const bt = t - 3.05
        bellAngle = Math.sin(bt * 9) * Math.exp(-bt * 2.2) * 0.55
      }
    } else if (t < 5.6) {
      elevatorY = 490
      marbleX = 455 - Math.min(18, (t - 4.0) * 15)
      marbleY = 212
      for (let i = 0; i < 6; i++) {
        const dt = t - (4.0 + i * 0.22)
        if (dt > 0) {
          dominoAngles[i] = lerp(0, 1.18, easeInOut(dt / 0.35))
        }
      }
    } else if (t < 6.8) {
      elevatorY = 490
      marbleX = 437
      marbleY = 212
      for (let i = 0; i < 6; i++) dominoAngles[i] = 1.18
      const p = easeInOut((t - 5.6) / 0.5)
      seesawAngle = lerp(-0.22, 0.24, p)
      marble2Visible = true
      const lp = clamp((t - 5.75) / 1.05, 0, 1)
      // Arc from seesaw right end (695,232) to funnel (785, 195)
      marble2X = lerp(695, 785, lp)
      marble2Y = lerp(232, 195, lp) - Math.sin(lp * Math.PI) * 78
    } else if (t < 8.4) {
      elevatorY = 490
      marbleX = 437
      marbleY = 212
      for (let i = 0; i < 6; i++) dominoAngles[i] = 1.18
      seesawAngle = 0.24
      marble2Visible = true
      const p = (t - 6.8) / 1.6
      if (p < 0.45) {
        const sp = p / 0.45
        marble2X = lerp(785, 855, sp)
        marble2Y = lerp(195, 345, easeIn(sp))
      } else {
        const sp = (p - 0.45) / 0.55
        marble2X = lerp(855, 675, sp)
        marble2Y = lerp(345, 412, sp)
      }
    } else if (t < 9.8) {
      elevatorY = 490
      marble2Visible = true
      const p = (t - 8.4) / 1.4
      // Pendulum swings and hits return marble along lower track
      const pt = t - 8.4
      pendulumAngle = Math.sin(pt * 5.2) * Math.exp(-pt * 1.6) * 0.72
      marble2X = lerp(675, 640, clamp(p * 2, 0, 1))
      marble2Y = lerp(412, 478, easeIn(clamp(p * 2, 0, 1)))
      marbleX = lerp(640, 140, easeInOut(p))
      marbleY = 478
      marbleRot = -p * 14
      for (let i = 0; i < 6; i++) dominoAngles[i] = 1.18
      seesawAngle = 0.24
    } else {
      elevatorY = 490
      marbleX = 140
      marbleY = 478
      const rp = easeInOut((t - 9.8) / 1.4)
      for (let i = 0; i < 6; i++) {
        dominoAngles[i] = lerp(1.18, 0, rp)
      }
      seesawAngle = lerp(0.24, -0.22, rp)
    }

    return {
      marbleX,
      marbleY,
      marbleRot,
      marble2Visible,
      marble2X,
      marble2Y,
      elevatorY,
      bellAngle,
      seesawAngle,
      pendulumAngle,
      dominoAngles,
    }
  }

  let prevCycleTime = 0

  function update(dt) {
    prevCycleTime = cycleTime
    cycleTime = (cycleTime + dt) % CYCLE_DURATION

    // Trigger subtle visual sound rings at key impacts
    if (prevCycleTime < 3.05 && cycleTime >= 3.05) {
      spawnRing(305, 152, 'rgba(235, 198, 110, 0.8)')
    }
    if (prevCycleTime < 5.65 && cycleTime >= 5.65) {
      spawnRing(650, 240, 'rgba(220, 165, 95, 0.7)')
    }
    if (prevCycleTime < 8.45 && cycleTime >= 8.45) {
      spawnRing(660, 412, 'rgba(145, 200, 220, 0.75)')
    }

    for (let i = soundRings.length - 1; i >= 0; i--) {
      const r = soundRings[i]
      r.r += 58 * dt
      r.alpha -= 1.1 * dt
      if (r.alpha <= 0) soundRings.splice(i, 1)
    }
  }

  function drawMarble(x, y, rot) {
    const grad = ctx.createRadialGradient(x - 4, y - 4, 2, x, y, 12)
    grad.addColorStop(0, '#f2f5f8')
    grad.addColorStop(0.45, '#9aa8b8')
    grad.addColorStop(1, '#394452')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(x, y, 12, 0, Math.PI * 2)
    ctx.fill()

    // Subtle specular glint
    ctx.fillStyle = 'rgba(255,255,255,0.65)'
    ctx.beginPath()
    ctx.arc(x - 4 + Math.cos(rot) * 1.2, y - 4 + Math.sin(rot) * 1.2, 2.5, 0, Math.PI * 2)
    ctx.fill()
  }

  function render() {
    // Warm workshop slate background
    ctx.fillStyle = '#11161c'
    ctx.fillRect(0, 0, width, height)

    const scale = Math.min(width / STAGE_W, height / STAGE_H) * 0.92
    const offsetX = (width - STAGE_W * scale) * 0.5
    const offsetY = (height - STAGE_H * scale) * 0.5

    ctx.save()
    ctx.translate(offsetX, offsetY)
    ctx.scale(scale, scale)

    // Subtle blueprint grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)'
    ctx.lineWidth = 1
    for (let gx = 0; gx <= STAGE_W; gx += 40) {
      ctx.beginPath()
      ctx.moveTo(gx, 0)
      ctx.lineTo(gx, STAGE_H)
      ctx.stroke()
    }
    for (let gy = 0; gy <= STAGE_H; gy += 40) {
      ctx.beginPath()
      ctx.moveTo(0, gy)
      ctx.lineTo(STAGE_W, gy)
      ctx.stroke()
    }

    const st = getMachineState(cycleTime)

    // Elevator shaft & brass rail
    ctx.strokeStyle = '#3c4552'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.moveTo(120, 100)
    ctx.lineTo(120, 510)
    ctx.moveTo(160, 100)
    ctx.lineTo(160, 510)
    ctx.stroke()

    // Elevator platform
    ctx.fillStyle = '#c89b54'
    ctx.beginPath()
    ctx.roundRect(114, st.elevatorY, 52, 10, 3)
    ctx.fill()

    // Ramp 1
    ctx.strokeStyle = '#8a6642'
    ctx.lineWidth = 10
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(140, 130)
    ctx.lineTo(455, 224)
    ctx.stroke()

    // Hanging Chime Bell
    ctx.save()
    ctx.translate(305, 118)
    ctx.rotate(st.bellAngle)
    ctx.strokeStyle = '#9aa3ad'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(0, 26)
    ctx.stroke()
    ctx.fillStyle = '#e0b46b'
    ctx.beginPath()
    ctx.arc(0, 32, 10, Math.PI, 0)
    ctx.lineTo(12, 42)
    ctx.lineTo(-12, 42)
    ctx.closePath()
    ctx.fill()
    ctx.restore()

    // Domino shelf
    ctx.strokeStyle = '#8a6642'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.moveTo(430, 226)
    ctx.lineTo(625, 226)
    ctx.stroke()

    // 6 Dominoes
    for (let i = 0; i < 6; i++) {
      const dx = 468 + i * 26
      const dy = 221
      ctx.save()
      ctx.translate(dx, dy)
      ctx.rotate(st.dominoAngles[i])
      ctx.fillStyle = '#d9c7a8'
      ctx.beginPath()
      ctx.roundRect(-4, -36, 8, 36, 2)
      ctx.fill()
      ctx.restore()
    }

    // Seesaw fulcrum & beam
    ctx.fillStyle = '#5c6672'
    ctx.beginPath()
    ctx.moveTo(650, 250)
    ctx.lineTo(638, 275)
    ctx.lineTo(662, 275)
    ctx.closePath()
    ctx.fill()

    ctx.save()
    ctx.translate(650, 250)
    ctx.rotate(st.seesawAngle)
    ctx.fillStyle = '#c89b54'
    ctx.beginPath()
    ctx.roundRect(-55, -5, 110, 10, 3)
    ctx.fill()
    ctx.restore()

    // Funnel & Zigzag chutes
    ctx.strokeStyle = '#627385'
    ctx.lineWidth = 8
    ctx.beginPath()
    ctx.moveTo(758, 185)
    ctx.lineTo(785, 212)
    ctx.lineTo(812, 185)
    ctx.stroke()

    ctx.strokeStyle = '#8a6642'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.moveTo(785, 212)
    ctx.lineTo(862, 355)
    ctx.moveTo(868, 355)
    ctx.lineTo(670, 424)
    ctx.stroke()

    // Pendulum hammer
    ctx.save()
    ctx.translate(660, 340)
    ctx.rotate(st.pendulumAngle)
    ctx.strokeStyle = '#9aa3ad'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(0, 72)
    ctx.stroke()
    ctx.fillStyle = '#c89b54'
    ctx.beginPath()
    ctx.roundRect(-12, 68, 24, 14, 4)
    ctx.fill()
    ctx.restore()

    // Return lower rail
    ctx.strokeStyle = '#8a6642'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.moveTo(670, 490)
    ctx.lineTo(140, 490)
    ctx.stroke()

    // Impact sound rings
    for (const r of soundRings) {
      ctx.strokeStyle = r.color
      ctx.globalAlpha = Math.max(0, r.alpha)
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 1
    }

    // Marbles
    drawMarble(st.marbleX, st.marbleY, st.marbleRot)
    if (st.marble2Visible) {
      drawMarble(st.marble2X, st.marble2Y, cycleTime * 4)
    }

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
  schedule(frame)
})()
