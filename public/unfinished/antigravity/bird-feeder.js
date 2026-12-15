import { schedule } from '../../scenes/clock.js'
;(() => {
  'use strict'

  const canvas = document.getElementById('scene')
  const ctx = canvas.getContext('2d')

  let width = 0
  let height = 0
  let dpr = 1

  // Continuous ambient time (seconds)
  let elapsed = 0
  let lastTime = 0

  // Gentle wind state
  let wind = 0.15
  let windTarget = 0.15
  let windTimer = 0

  // Feeder pendulum state
  const feeder = {
    anchorX: 0,
    anchorY: 0,
    ropeLen: 95,
    angle: 0.02,
    angVel: 0,
    seedLevel: 0.78,
    width: 58,
    height: 118,
    bobX: 0,
    bobY: 0,
  }

  // Perch slots: 0 = feeder left, 1 = feeder right, 2-4 = branch perches, 5-6 = ground
  const perches = []

  // Bounded entity pools
  const birds = []
  const seeds = []
  const leaves = []
  const motes = []
  const bgTrees = []
  const branchLeaves = []

  const MAX_BIRDS = 6
  const MAX_SEEDS = 50
  const MAX_LEAVES = 18
  const MAX_MOTES = 65

  let spawnTimer = 1.2
  let leafTimer = 4.0

  const SPECIES = [
    {
      name: 'chickadee',
      scale: 0.85,
      body: '#d7d2c8',
      belly: '#efe9dc',
      wing: '#7d858c',
      cap: '#23272c',
      throat: '#23272c',
      beak: '#3a3d42',
      crest: false,
      prefersGround: false,
      peckRate: 1.5,
      weight: 3,
    },
    {
      name: 'cardinal',
      scale: 1.08,
      body: '#b83834',
      belly: '#c94943',
      wing: '#8f2724',
      cap: '#b83834',
      throat: '#231b1b',
      beak: '#e07a38',
      crest: true,
      prefersGround: false,
      peckRate: 1.0,
      weight: 2,
    },
    {
      name: 'goldfinch',
      scale: 0.88,
      body: '#e2b83b',
      belly: '#f0ce5a',
      wing: '#2b2c30',
      cap: '#2b2c30',
      throat: '#e2b83b',
      beak: '#d9934c',
      crest: false,
      prefersGround: false,
      peckRate: 1.35,
      weight: 2.5,
    },
    {
      name: 'bluejay',
      scale: 1.22,
      body: '#4f77a6',
      belly: '#dde2e8',
      wing: '#3c5f8a',
      cap: '#4f77a6',
      throat: '#262b33',
      beak: '#34373d',
      crest: true,
      prefersGround: false,
      peckRate: 0.85,
      weight: 1.4,
    },
    {
      name: 'sparrow',
      scale: 0.92,
      body: '#8e735b',
      belly: '#cfc2b0',
      wing: '#69513d',
      cap: '#755842',
      throat: '#b5a693',
      beak: '#8f7d6a',
      crest: false,
      prefersGround: true,
      peckRate: 1.4,
      weight: 2.2,
    },
  ]

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v))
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

  function pickSpecies() {
    let total = 0
    for (const s of SPECIES) total += s.weight
    let r = Math.random() * total
    for (const s of SPECIES) {
      r -= s.weight
      if (r <= 0) return s
    }
    return SPECIES[0]
  }

  function initEnvironment() {
    bgTrees.length = 0
    const count = Math.max(8, Math.ceil(width / 130))
    for (let i = 0; i < count; i++) {
      bgTrees.push({
        x: (i / count) * width + rand(-40, 40),
        w: rand(55, 130),
        h: rand(height * 0.45, height * 0.85),
        layer: Math.random() < 0.5 ? 0 : 1,
        swayOffset: rand(0, Math.PI * 2),
      })
    }

    branchLeaves.length = 0
    for (let i = 0; i < 42; i++) {
      branchLeaves.push({
        t: rand(0.06, 0.96),
        offsetX: rand(-26, 26),
        offsetY: rand(-24, 22),
        size: rand(8, 17),
        angle: rand(-0.8, 0.8),
        phase: rand(0, Math.PI * 2),
        hueShift: rand(-12, 14),
      })
    }

    motes.length = 0
    for (let i = 0; i < MAX_MOTES; i++) {
      motes.push({
        x: rand(0, width),
        y: rand(0, height),
        r: rand(1.0, 2.6),
        vx: rand(4, 14),
        vy: rand(-5, 4),
        alpha: rand(0.12, 0.42),
        phase: rand(0, Math.PI * 2),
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

    feeder.anchorX = width * 0.54
    feeder.anchorY = height * 0.22
    feeder.ropeLen = clamp(height * 0.14, 64, 125)
    feeder.width = clamp(width * 0.048, 50, 68)
    feeder.height = clamp(height * 0.16, 102, 134)

    updateFeederPosition()
    initEnvironment()
  }

  function updateFeederPosition() {
    feeder.bobX = feeder.anchorX + Math.sin(feeder.angle) * feeder.ropeLen
    feeder.bobY = feeder.anchorY + Math.cos(feeder.angle) * feeder.ropeLen

    const fw = feeder.width
    const fh = feeder.height
    const perchYOffset = fh * 0.84
    const perchHalfSpan = fw * 0.78

    const cosA = Math.cos(feeder.angle)
    const sinA = Math.sin(feeder.angle)

    function feederPoint(lx, ly) {
      return {
        x: feeder.bobX + lx * cosA - ly * sinA,
        y: feeder.bobY + lx * sinA + ly * cosA,
      }
    }

    const leftP = feederPoint(-perchHalfSpan, perchYOffset)
    const rightP = feederPoint(perchHalfSpan, perchYOffset)

    const branchBaseY = height * 0.21
    const groundY = height * 0.915

    const slots = [
      { id: 0, kind: 'feeder', side: -1, x: leftP.x, y: leftP.y },
      { id: 1, kind: 'feeder', side: 1, x: rightP.x, y: rightP.y },
      { id: 2, kind: 'branch', side: 1, x: width * 0.22, y: branchBaseY + height * 0.035 },
      { id: 3, kind: 'branch', side: 1, x: width * 0.34, y: branchBaseY + height * 0.015 },
      { id: 4, kind: 'branch', side: -1, x: width * 0.74, y: branchBaseY + height * 0.03 },
      { id: 5, kind: 'ground', side: 1, x: width * 0.44, y: groundY },
      { id: 6, kind: 'ground', side: -1, x: width * 0.62, y: groundY + 4 },
    ]

    if (perches.length === 0) {
      for (const s of slots) {
        perches.push({ ...s, occupant: null })
      }
    } else {
      for (let i = 0; i < slots.length; i++) {
        perches[i].x = slots[i].x
        perches[i].y = slots[i].y
        perches[i].kind = slots[i].kind
        perches[i].side = slots[i].side
      }
    }
  }

  function findAvailablePerch(species) {
    const candidates = perches.filter((p) => {
      if (p.occupant !== null) return false
      if (species.prefersGround && p.kind === 'feeder') return Math.random() < 0.25
      if (!species.prefersGround && p.kind === 'ground') return Math.random() < 0.15
      return true
    })

    if (candidates.length === 0) return null

    // Prefer feeder slots slightly more often
    const weighted = []
    for (const c of candidates) {
      const w = c.kind === 'feeder' ? 3 : c.kind === 'branch' ? 2 : 1.5
      for (let i = 0; i < w * 2; i++) weighted.push(c)
    }
    return weighted[Math.floor(Math.random() * weighted.length)]
  }

  function spawnBird() {
    if (birds.length >= MAX_BIRDS) return
    const species = pickSpecies()
    const perch = findAvailablePerch(species)
    if (!perch) return

    const fromLeft = perch.x < width * 0.5 ? Math.random() < 0.7 : Math.random() < 0.3
    const startX = fromLeft ? -50 : width + 50
    const startY = rand(height * 0.12, height * 0.55)

    const bird = {
      species,
      perch,
      state: 'approaching',
      x: startX,
      y: startY,
      startX,
      startY,
      ctrlX: lerp(startX, perch.x, 0.5),
      ctrlY: Math.min(startY, perch.y) - rand(45, 110),
      t: 0,
      flightDuration: rand(1.1, 1.7),
      facing: perch.x >= startX ? 1 : -1,
      wingPhase: rand(0, Math.PI * 2),
      stayTimer: rand(4.5, 12.0),
      peckTimer: rand(0.6, 1.8),
      peckAnim: 0,
      lookTimer: rand(0.8, 2.2),
      headTilt: 0,
      hopOffset: 0,
      hopVel: 0,
      departX: 0,
      departY: 0,
    }

    perch.occupant = bird
    birds.push(bird)
  }

  function spawnSeed(x, y) {
    if (seeds.length >= MAX_SEEDS) seeds.shift()
    seeds.push({
      x,
      y,
      vx: rand(-28, 28) + wind * 15,
      vy: rand(-15, 25),
      r: rand(1.8, 2.9),
      rot: rand(0, Math.PI * 2),
      vrot: rand(-4, 4),
      settled: false,
      life: rand(4, 9),
    })
  }

  function spawnLeaf() {
    if (leaves.length >= MAX_LEAVES) return
    leaves.push({
      x: rand(width * 0.05, width * 0.85),
      y: rand(-20, height * 0.25),
      vx: rand(10, 26),
      vy: rand(18, 34),
      swayPhase: rand(0, Math.PI * 2),
      size: rand(6, 11),
      rot: rand(0, Math.PI * 2),
      alpha: rand(0.55, 0.85),
    })
  }

  function startDeparture(bird) {
    if (bird.state === 'departing') return
    if (bird.perch && bird.perch.occupant === bird) {
      if (bird.perch.kind === 'feeder') {
        feeder.angVel += bird.perch.side * 0.09
      }
      bird.perch.occupant = null
    }
    bird.state = 'departing'
    bird.startX = bird.x
    bird.startY = bird.y
    const goRight = bird.x > width * 0.5 ? Math.random() < 0.72 : Math.random() < 0.28
    bird.departX = goRight ? width + 70 : -70
    bird.departY = rand(height * 0.06, height * 0.45)
    bird.ctrlX = lerp(bird.startX, bird.departX, 0.45)
    bird.ctrlY = Math.min(bird.startY, bird.departY) - rand(50, 120)
    bird.facing = bird.departX >= bird.startX ? 1 : -1
    bird.t = 0
    bird.flightDuration = rand(1.15, 1.75)
  }

  function update(dt) {
    elapsed += dt

    // Slowly shifting breeze
    windTimer -= dt
    if (windTimer <= 0) {
      windTarget = rand(-0.22, 0.45)
      windTimer = rand(4, 10)
    }
    wind = lerp(wind, windTarget, dt * 0.5)

    // Feeder pendulum physics
    const gravityTorque = (-9.8 * Math.sin(feeder.angle)) / (feeder.ropeLen * 0.065)
    const windTorque = wind * 0.55 + Math.sin(elapsed * 1.3) * 0.12
    feeder.angVel += (gravityTorque + windTorque) * dt
    feeder.angVel *= Math.exp(-1.15 * dt)
    feeder.angle += feeder.angVel * dt

    // Gentle seed replenishment so the feeder never stays empty forever
    if (feeder.seedLevel < 0.22) {
      feeder.seedLevel = Math.min(0.88, feeder.seedLevel + dt * 0.06)
    }

    updateFeederPosition()

    // Bird spawning
    spawnTimer -= dt
    if (spawnTimer <= 0) {
      spawnBird()
      spawnTimer = rand(1.6, 4.2)
    }

    // Falling leaves
    leafTimer -= dt
    if (leafTimer <= 0) {
      if (Math.random() < 0.7) spawnLeaf()
      leafTimer = rand(3.5, 8.0)
    }

    // Update birds
    for (let i = birds.length - 1; i >= 0; i--) {
      const b = birds[i]
      b.wingPhase += dt * (b.state === 'perched' ? 3 : 22)

      if (b.state === 'approaching') {
        b.t += dt / b.flightDuration
        if (b.t >= 1) {
          b.t = 1
          b.state = 'perched'
          b.x = b.perch.x
          b.y = b.perch.y
          b.facing = b.perch.kind === 'feeder' ? -b.perch.side : b.perch.side
          b.hopVel = -26
          if (b.perch.kind === 'feeder') {
            feeder.angVel += b.perch.side * 0.14
          }
        } else {
          const u = 1 - b.t
          // Ease out slightly near landing
          const easeT = 1 - Math.pow(u, 1.35)
          const eu = 1 - easeT
          b.x = eu * eu * b.startX + 2 * eu * easeT * b.ctrlX + easeT * easeT * b.perch.x
          b.y = eu * eu * b.startY + 2 * eu * easeT * b.ctrlY + easeT * easeT * b.perch.y
        }
      } else if (b.state === 'perched') {
        // Track moving feeder perch
        b.x = b.perch.x
        b.y = b.perch.y + b.hopOffset

        // Hopping physics
        if (b.hopOffset !== 0 || b.hopVel !== 0) {
          b.hopVel += 220 * dt
          b.hopOffset += b.hopVel * dt
          if (b.hopOffset >= 0) {
            b.hopOffset = 0
            b.hopVel = 0
          }
        }

        // Look around
        b.lookTimer -= dt
        if (b.lookTimer <= 0) {
          b.headTilt = rand(-0.25, 0.25)
          if (b.perch.kind !== 'feeder' && Math.random() < 0.3) {
            b.facing *= -1
          }
          if (Math.random() < 0.25 && b.hopOffset === 0) {
            b.hopVel = -36
          }
          b.lookTimer = rand(0.9, 2.6)
        }

        // Pecking seeds
        b.peckTimer -= dt * b.species.peckRate
        if (b.peckTimer <= 0) {
          b.peckAnim = 1.0
          b.peckTimer = rand(1.1, 2.7)
          if (b.perch.kind === 'feeder') {
            feeder.seedLevel = Math.max(0.12, feeder.seedLevel - 0.004)
            feeder.angVel += b.perch.side * 0.03
            if (Math.random() < 0.7) {
              spawnSeed(b.x + b.facing * 6, b.y - 4)
            }
          }
        }
        if (b.peckAnim > 0) {
          b.peckAnim = Math.max(0, b.peckAnim - dt * 4.5)
        }

        b.stayTimer -= dt
        if (b.stayTimer <= 0) {
          startDeparture(b)
        }
      } else if (b.state === 'departing') {
        b.t += dt / b.flightDuration
        if (b.t >= 1) {
          birds.splice(i, 1)
          continue
        }
        const easeT = Math.pow(b.t, 0.88)
        const eu = 1 - easeT
        b.x = eu * eu * b.startX + 2 * eu * easeT * b.ctrlX + easeT * easeT * b.departX
        b.y = eu * eu * b.startY + 2 * eu * easeT * b.ctrlY + easeT * easeT * b.departY
      }
    }

    // Update falling seeds
    const groundY = height * 0.92
    for (let i = seeds.length - 1; i >= 0; i--) {
      const s = seeds[i]
      if (!s.settled) {
        s.vy += 240 * dt
        s.vx += wind * 18 * dt
        s.x += s.vx * dt
        s.y += s.vy * dt
        s.rot += s.vrot * dt
        if (s.y >= groundY) {
          s.y = groundY + rand(-2, 4)
          s.settled = true
        }
      } else {
        s.life -= dt
        if (s.life <= 0) {
          seeds.splice(i, 1)
        }
      }
    }

    // Update drifting leaves
    for (let i = leaves.length - 1; i >= 0; i--) {
      const l = leaves[i]
      l.swayPhase += dt * 2.1
      l.x += (l.vx + wind * 38 + Math.sin(l.swayPhase) * 18) * dt
      l.y += l.vy * dt
      l.rot += Math.sin(l.swayPhase * 0.7) * dt * 1.4
      if (l.y > height + 20 || l.x > width + 40 || l.x < -40) {
        leaves.splice(i, 1)
      }
    }

    // Update floating pollen/dust motes
    for (const m of motes) {
      m.phase += dt * 0.9
      m.x += (m.vx + wind * 20) * dt
      m.y += (m.vy + Math.sin(m.phase) * 4) * dt
      if (m.x > width + 10) m.x = -10
      if (m.x < -10) m.x = width + 10
      if (m.y > height + 10) m.y = -10
      if (m.y < -10) m.y = height + 10
    }
  }

  function getSkyPalette() {
    // Very slow ~5-minute ambient cycle between soft morning, warm midday, golden hour
    const cycle = (Math.sin(elapsed * 0.021) + 1) * 0.5
    const top = lerpColor([36, 56, 74], [62, 82, 92], cycle)
    const mid = lerpColor([102, 125, 118], [156, 146, 112], cycle)
    const low = lerpColor([182, 174, 140], [216, 178, 128], cycle)
    const sunAlpha = lerp(0.18, 0.34, cycle)
    return { top, mid, low, sunAlpha }
  }

  function drawSkyAndBackdrop(palette) {
    const grad = ctx.createLinearGradient(0, 0, 0, height)
    grad.addColorStop(0, palette.top)
    grad.addColorStop(0.55, palette.mid)
    grad.addColorStop(1, palette.low)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)

    // Diffused sun glow
    const sunX = width * 0.78
    const sunY = height * 0.24
    const sunGrad = ctx.createRadialGradient(
      sunX,
      sunY,
      10,
      sunX,
      sunY,
      Math.max(width, height) * 0.45,
    )
    sunGrad.addColorStop(0, `rgba(255, 232, 178, ${palette.sunAlpha})`)
    sunGrad.addColorStop(0.4, `rgba(255, 214, 148, ${palette.sunAlpha * 0.4})`)
    sunGrad.addColorStop(1, 'rgba(255, 214, 148, 0)')
    ctx.fillStyle = sunGrad
    ctx.fillRect(0, 0, width, height)

    // Distant foliage silhouettes
    for (let layer = 0; layer <= 1; layer++) {
      ctx.fillStyle = layer === 0 ? 'rgba(32, 46, 42, 0.32)' : 'rgba(25, 38, 33, 0.52)'
      for (const t of bgTrees) {
        if (t.layer !== layer) continue
        const sway = Math.sin(elapsed * 0.6 + t.swayOffset) * 4 + wind * 8
        ctx.beginPath()
        ctx.moveTo(t.x - t.w * 0.28, height)
        ctx.quadraticCurveTo(t.x - t.w * 0.12, height - t.h * 0.5, t.x + sway, height - t.h)
        ctx.quadraticCurveTo(t.x + t.w * 0.35 + sway, height - t.h * 0.65, t.x + t.w * 0.45, height)
        ctx.closePath()
        ctx.fill()

        // Soft canopy blob
        ctx.beginPath()
        ctx.arc(t.x + sway, height - t.h * 0.78, t.w * 0.65, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Soft meadow ground
    const groundY = height * 0.915
    const groundGrad = ctx.createLinearGradient(0, groundY - 20, 0, height)
    groundGrad.addColorStop(0, '#2b3b29')
    groundGrad.addColorStop(1, '#182217')
    ctx.fillStyle = groundGrad
    ctx.beginPath()
    ctx.moveTo(0, groundY)
    ctx.quadraticCurveTo(width * 0.35, groundY - 10, width * 0.68, groundY + 4)
    ctx.quadraticCurveTo(width * 0.85, groundY + 10, width, groundY - 2)
    ctx.lineTo(width, height)
    ctx.lineTo(0, height)
    ctx.closePath()
    ctx.fill()
  }

  function drawMainBranches() {
    const branchY = height * 0.21
    const sway = Math.sin(elapsed * 0.9) * 2.5 + wind * 6

    // Main limb from left across to feeder anchor and beyond
    ctx.save()
    ctx.strokeStyle = '#2d241c'
    ctx.lineCap = 'round'

    ctx.lineWidth = 18
    ctx.beginPath()
    ctx.moveTo(-20, branchY + height * 0.05)
    ctx.quadraticCurveTo(width * 0.28, branchY + height * 0.01, feeder.anchorX, feeder.anchorY)
    ctx.stroke()

    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.moveTo(feeder.anchorX - 10, feeder.anchorY)
    ctx.quadraticCurveTo(
      width * 0.68,
      branchY + height * 0.02 + sway * 0.3,
      width * 0.83,
      branchY + height * 0.05 + sway * 0.6,
    )
    ctx.stroke()

    // Secondary twig on left
    ctx.lineWidth = 7
    ctx.beginPath()
    ctx.moveTo(width * 0.18, branchY + height * 0.025)
    ctx.quadraticCurveTo(
      width * 0.26,
      branchY - height * 0.03,
      width * 0.34,
      branchY - height * 0.04 + sway * 0.2,
    )
    ctx.stroke()

    // Foliage leaves along the main branch
    for (const l of branchLeaves) {
      const bx = lerp(0, width * 0.82, l.t)
      const by = branchY + Math.sin(l.t * Math.PI) * -8 + height * 0.025
      const leafSway = Math.sin(elapsed * 1.8 + l.phase) * 0.14 + wind * 0.25

      ctx.save()
      ctx.translate(bx + l.offsetX, by + l.offsetY)
      ctx.rotate(l.angle + leafSway)
      ctx.fillStyle = `hsl(${108 + l.hueShift}, 30%, 26%)`
      ctx.beginPath()
      ctx.ellipse(0, 0, l.size, l.size * 0.45, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    ctx.restore()
  }

  function drawFeeder() {
    // Hanging wire
    ctx.strokeStyle = 'rgba(30, 32, 34, 0.85)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(feeder.anchorX, feeder.anchorY)
    ctx.lineTo(feeder.bobX, feeder.bobY)
    ctx.stroke()

    ctx.save()
    ctx.translate(feeder.bobX, feeder.bobY)
    ctx.rotate(feeder.angle)

    const w = feeder.width
    const h = feeder.height

    // Hook ring
    ctx.strokeStyle = '#8a7352'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(0, 0, 5, 0, Math.PI * 2)
    ctx.stroke()

    // Wooden/brass pitched roof
    ctx.fillStyle = '#5c402c'
    ctx.beginPath()
    ctx.moveTo(-w * 0.82, h * 0.16)
    ctx.lineTo(0, 2)
    ctx.lineTo(w * 0.82, h * 0.16)
    ctx.closePath()
    ctx.fill()

    ctx.fillStyle = '#7a573d'
    ctx.fillRect(-w * 0.56, h * 0.15, w * 1.12, 6)

    // Clear seed tube
    const tubeTop = h * 0.2
    const tubeH = h * 0.64
    ctx.fillStyle = 'rgba(220, 232, 236, 0.22)'
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.roundRect(-w * 0.42, tubeTop, w * 0.84, tubeH, 4)
    ctx.fill()
    ctx.stroke()

    // Seed fill inside tube
    const fillH = tubeH * feeder.seedLevel
    const fillTop = tubeTop + (tubeH - fillH)
    const seedGrad = ctx.createLinearGradient(-w * 0.4, fillTop, w * 0.4, tubeTop + tubeH)
    seedGrad.addColorStop(0, '#d7be7d')
    seedGrad.addColorStop(0.5, '#bfa05a')
    seedGrad.addColorStop(1, '#9a7c3e')
    ctx.fillStyle = seedGrad
    ctx.beginPath()
    ctx.roundRect(-w * 0.39, fillTop, w * 0.78, fillH - 2, 3)
    ctx.fill()

    // Subtle seed grain texture
    ctx.fillStyle = 'rgba(65, 48, 24, 0.28)'
    for (let sy = fillTop + 6; sy < tubeTop + tubeH - 6; sy += 9) {
      for (let sx = -w * 0.3; sx <= w * 0.3; sx += 10) {
        const jx = ((sy * 13 + sx * 7) % 5) - 2
        ctx.beginPath()
        ctx.ellipse(sx + jx, sy, 2.1, 1.2, 0.4, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Perch bar & base tray
    const perchY = h * 0.84
    ctx.strokeStyle = '#6e5138'
    ctx.lineWidth = 4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(-w * 0.9, perchY)
    ctx.lineTo(w * 0.9, perchY)
    ctx.stroke()

    ctx.fillStyle = '#5c402c'
    ctx.beginPath()
    ctx.roundRect(-w * 0.58, h * 0.82, w * 1.16, 12, 4)
    ctx.fill()

    // Feeding ports
    ctx.fillStyle = '#2b2118'
    ctx.beginPath()
    ctx.arc(-w * 0.41, h * 0.77, 4.2, 0, Math.PI * 2)
    ctx.arc(w * 0.41, h * 0.77, 4.2, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
  }

  function drawBird(b) {
    const s = b.species
    const sc = s.scale
    const isFlying = b.state !== 'perched'
    const peckAngle = Math.sin(b.peckAnim * Math.PI) * 0.55

    ctx.save()
    ctx.translate(b.x, b.y)
    ctx.scale(b.facing * sc, sc)

    // Subtle tail & body posture
    const bodyTilt = isFlying ? -0.15 : -0.1 + peckAngle
    ctx.rotate(bodyTilt)

    // Legs when perched
    if (!isFlying) {
      ctx.strokeStyle = '#3a322d'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(-2, -1)
      ctx.lineTo(-3, 5)
      ctx.moveTo(3, -1)
      ctx.lineTo(4, 5)
      ctx.stroke()
    }

    // Tail feathers
    ctx.fillStyle = s.wing
    ctx.beginPath()
    ctx.moveTo(-8, -6)
    ctx.lineTo(-24, -12)
    ctx.lineTo(-22, -6)
    ctx.lineTo(-9, -3)
    ctx.closePath()
    ctx.fill()

    // Torso
    ctx.fillStyle = s.body
    ctx.beginPath()
    ctx.ellipse(0, -7, 12, 8.5, -0.15, 0, Math.PI * 2)
    ctx.fill()

    // Belly highlight
    ctx.fillStyle = s.belly
    ctx.beginPath()
    ctx.ellipse(2, -5.5, 8.5, 6, -0.1, 0, Math.PI)
    ctx.fill()

    // Wing (flapping in flight, tucked when perched)
    ctx.save()
    ctx.translate(-2, -9)
    if (isFlying) {
      const flap = Math.sin(b.wingPhase) * 0.95
      ctx.rotate(flap)
      ctx.fillStyle = s.wing
      ctx.beginPath()
      ctx.ellipse(-4, -5, 13, 5.5, -0.35, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.fillStyle = s.wing
      ctx.beginPath()
      ctx.ellipse(-2, 1.5, 9, 4.5, -0.2, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    // Head
    ctx.save()
    ctx.translate(9, -14)
    ctx.rotate(b.headTilt + peckAngle * 0.45)

    ctx.fillStyle = s.cap
    ctx.beginPath()
    ctx.arc(0, 0, 6.2, 0, Math.PI * 2)
    ctx.fill()

    // Cheek/throat patch
    ctx.fillStyle = s.throat
    ctx.beginPath()
    ctx.arc(1.5, 2.5, 3.8, 0, Math.PI * 2)
    ctx.fill()

    // Crest for cardinals and blue jays
    if (s.crest) {
      ctx.fillStyle = s.cap
      ctx.beginPath()
      ctx.moveTo(-2, -4)
      ctx.lineTo(-7, -11)
      ctx.lineTo(2, -5)
      ctx.closePath()
      ctx.fill()
    }

    // Beak
    ctx.fillStyle = s.beak
    ctx.beginPath()
    ctx.moveTo(5, -1.5)
    ctx.lineTo(11.5, 0.5)
    ctx.lineTo(5, 2.2)
    ctx.closePath()
    ctx.fill()

    // Eye
    ctx.fillStyle = '#111316'
    ctx.beginPath()
    ctx.arc(2.5, -1, 1.35, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.75)'
    ctx.beginPath()
    ctx.arc(2.9, -1.4, 0.45, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
    ctx.restore()
  }

  function drawParticles() {
    // Seeds
    for (const s of seeds) {
      ctx.save()
      ctx.translate(s.x, s.y)
      ctx.rotate(s.rot)
      ctx.fillStyle = '#d9bf7a'
      ctx.beginPath()
      ctx.ellipse(0, 0, s.r, s.r * 0.65, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // Falling leaves
    for (const l of leaves) {
      ctx.save()
      ctx.translate(l.x, l.y)
      ctx.rotate(l.rot)
      ctx.fillStyle = `rgba(116, 138, 82, ${l.alpha})`
      ctx.beginPath()
      ctx.ellipse(0, 0, l.size, l.size * 0.45, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // Floating dust / pollen motes
    for (const m of motes) {
      ctx.fillStyle = `rgba(255, 240, 200, ${m.alpha})`
      ctx.beginPath()
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  function render() {
    const palette = getSkyPalette()
    drawSkyAndBackdrop(palette)
    drawMainBranches()
    drawFeeder()
    drawParticles()
    for (const b of birds) {
      drawBird(b)
    }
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
  // Seed initial birds so the scene feels alive right away
  spawnBird()
  schedule(frame)
})()
