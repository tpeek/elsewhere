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

  const STAGE_W = 1000
  const STAGE_H = 620

  // Meshed gear train: each gear has teeth, radius = teeth * 3.4, and exact ratio
  const gears = [
    { x: 500, y: 260, teeth: 28, speed: 0.42, phase: 0, color: '#c99b4f', spokes: 6 },
    {
      x: 500 + (28 + 18) * 3.4,
      y: 260,
      teeth: 18,
      speed: -0.42 * (28 / 18),
      phase: Math.PI / 18,
      color: '#b57b4c',
      spokes: 5,
    },
    {
      x: 500 - (28 + 20) * 3.4 * 0.866,
      y: 260 + (28 + 20) * 3.4 * 0.5,
      teeth: 20,
      speed: -0.42 * (28 / 20),
      phase: Math.PI / 20,
      color: '#d6ad63',
      spokes: 5,
    },
    {
      x: 500 - (28 + 20) * 3.4 * 0.866 - (20 + 14) * 3.4,
      y: 260 + (28 + 20) * 3.4 * 0.5,
      teeth: 14,
      speed: 0.42 * (28 / 14),
      phase: 0,
      color: '#8c96a4',
      spokes: 4,
    },
    {
      x: 500 + (28 + 18) * 3.4 + (18 + 24) * 3.4 * 0.707,
      y: 260 - (18 + 24) * 3.4 * 0.707,
      teeth: 24,
      speed: 0.42 * (28 / 24),
      phase: 0,
      color: '#c99b4f',
      spokes: 6,
    },
    {
      x: 500,
      y: 260 - (28 + 16) * 3.4,
      teeth: 16,
      speed: -0.42 * (28 / 16),
      phase: Math.PI / 16,
      color: '#a67548',
      spokes: 4,
    },
  ]

  function layoutScene() {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    width = window.innerWidth
    height = window.innerHeight
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  function drawGear(g, angle) {
    const r = g.teeth * 3.4
    const outerR = r + 6.5
    const innerR = r - 5.5
    const rimR = r - 15

    ctx.save()
    ctx.translate(g.x, g.y)
    ctx.rotate(angle)

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
    ctx.beginPath()
    ctx.arc(3, 5, outerR, 0, Math.PI * 2)
    ctx.fill()

    // Gear teeth & rim
    ctx.fillStyle = g.color
    ctx.beginPath()
    const step = (Math.PI * 2) / g.teeth
    for (let i = 0; i < g.teeth; i++) {
      const a0 = i * step
      const a1 = a0 + step * 0.22
      const a2 = a0 + step * 0.48
      const a3 = a0 + step * 0.7
      if (i === 0) ctx.moveTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR)
      else ctx.lineTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR)
      ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR)
      ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR)
      ctx.lineTo(Math.cos(a3) * innerR, Math.sin(a3) * innerR)
    }
    ctx.closePath()
    ctx.fill()

    // Cutout center & spokes
    ctx.fillStyle = '#12151a'
    ctx.beginPath()
    ctx.arc(0, 0, Math.max(10, rimR), 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = g.color
    ctx.lineWidth = 6
    for (let s = 0; s < g.spokes; s++) {
      const sa = (s / g.spokes) * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(Math.cos(sa) * rimR, Math.sin(sa) * rimR)
      ctx.stroke()
    }

    // Center hub & ruby jewel bearing
    ctx.fillStyle = g.color
    ctx.beginPath()
    ctx.arc(0, 0, 10, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = '#9c283c'
    ctx.beginPath()
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
  }

  function render() {
    // Deep watchmaker movement plate
    const bg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      20,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72,
    )
    bg.addColorStop(0, '#1c2026')
    bg.addColorStop(1, '#0b0d11')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, width, height)

    const scale = Math.min(width / STAGE_W, height / STAGE_H) * 0.92
    const ox = (width - STAGE_W * scale) * 0.5
    const oy = (height - STAGE_H * scale) * 0.5

    ctx.save()
    ctx.translate(ox, oy)
    ctx.scale(scale, scale)

    // Subtle brass structural bridges
    ctx.strokeStyle = 'rgba(180, 140, 78, 0.16)'
    ctx.lineWidth = 14
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(220, 140)
    ctx.lineTo(780, 140)
    ctx.moveTo(240, 440)
    ctx.lineTo(760, 440)
    ctx.stroke()

    // Swinging brass pendulum behind main wheel
    const pendAngle = Math.sin(elapsed * 2.1) * 0.24
    ctx.save()
    ctx.translate(500, 260)
    ctx.rotate(pendAngle)
    ctx.strokeStyle = '#8a734c'
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(0, 275)
    ctx.stroke()
    const bobGrad = ctx.createRadialGradient(-8, 270, 4, 0, 278, 34)
    bobGrad.addColorStop(0, '#f2cf84')
    bobGrad.addColorStop(1, '#9c7032')
    ctx.fillStyle = bobGrad
    ctx.beginPath()
    ctx.arc(0, 278, 32, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    // Meshed gears
    for (const g of gears) {
      drawGear(g, elapsed * g.speed + g.phase)
    }

    // Oscillating balance wheel in upper-left
    const bx = 260
    const by = 185
    const balAngle = Math.sin(elapsed * 5.2) * 1.1
    ctx.save()
    ctx.translate(bx, by)
    ctx.rotate(balAngle)
    ctx.strokeStyle = '#d9b066'
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.arc(0, 0, 38, 0, Math.PI * 2)
    ctx.stroke()
    ctx.lineWidth = 3
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(Math.cos(a) * 38, Math.sin(a) * 38)
      ctx.stroke()
    }
    ctx.fillStyle = '#9c283c'
    ctx.beginPath()
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    ctx.restore()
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
