// Adapted from Tyler Peek's standalone Meanwhile garden (tpeek/meanwhile, 638d400).
import { isPaused, schedule } from './clock.js'
import { pathShape, fillShape, ellipse } from './tank-drawing.js'

const canvas = document.querySelector('canvas'),
  pen = canvas.getContext('2d')
const { sin, cos, PI } = Math,
  tau = 2 * PI
const mix = (a, b, v) => a + (b - a) * v
function smooth(x) {
  x = Math.max(0, Math.min(1, x))
  return x * x * (3 - 2 * x)
}
function line(...points) {
  pen.beginPath()
  pen.moveTo(...points[0])
  for (const p of points.slice(1)) pen.lineTo(...p)
  pen.stroke()
}
function oval(x, y, w, h, angle = 0, fill = ink) {
  pen.beginPath()
  ellipse(pen, x, y, w, h, angle)
  if (fill) {
    pen.fillStyle = fill
    pen.fill()
  } else pen.stroke()
}
// Two equal-length bones, with a choice of bend direction.
function limb(a, b, length, side) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    d = Math.hypot(dx, dy) || 0.001
  const k = (side * Math.sqrt(Math.max(0, length * length - (d * d) / 4))) / d
  line(a, [(a[0] + b[0]) / 2 + dy * k, (a[1] + b[1]) / 2 - dx * k], b)
}
// Older browsers lack formatToParts. Pacific daylight time currently runs
// from the second Sunday in March to the first Sunday in November.
function pacificTime(ms) {
  if (pacific) {
    const parts = {}
    for (const part of pacific.formatToParts(ms)) parts[part.type] = Number(part.value)
    return (
      Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) +
      (ms % 1000)
    )
  }
  const year = new Date(ms).getUTCFullYear()
  const sunday = (month, day) => day + ((7 - new Date(Date.UTC(year, month, day)).getUTCDay()) % 7)
  const spring = Date.UTC(year, 2, sunday(2, 8), 10)
  const fall = Date.UTC(year, 10, sunday(10, 1), 9)
  return ms - (ms >= spring && ms < fall ? 7 : 8) * 3600000
}
const pacific =
  typeof Intl !== 'undefined' &&
  Intl.DateTimeFormat.prototype.formatToParts &&
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  })
function gardenClock(ms) {
  // The gardener works from 06:30 to 21:00 Pacific. The crop clock stops overnight.
  const local = pacificTime(ms)
  const day = Math.floor(local / 86400000)
  const time = (local % 86400000) / 1000 - 23400
  return { time, age: day * 52200 + Math.min(52200, Math.max(0, time)) }
}
let ink = '#211f1b',
  paper = '#fffdf8'
// Fixed sky shared by all visitors. Sample both axes independently.
const stars = (() => {
  let state = 89134
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
  return Array.from({ length: 86 }, () => {
    const bright = random() ** 3
    return {
      u: random() - 0.5,
      v: random(),
      radius: 0.39 + 0.71 * bright,
      alpha: 0.33 + 0.58 * bright,
      phase: random() * tau,
      rate: 0.45 + random() * 1.65,
      hue: random() < 0.3 ? '#fff0d6' : '#ecf4ff',
    }
  })
})()
// All visitors sample the same half-hour block of the shared clock.
function meteor(now, width, top) {
  const block = Math.floor(now / 1800)
  function sample(salt) {
    let n = block ^ salt
    n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
    n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296
  }
  if (sample(91) >= 0.5) return
  const age = now - block * 1800 - 90 - 1620 * sample(19)
  if (age <= 0 || age >= 1.35) return
  const room = -top - 145
  const dx = Math.min(width * 0.34, room * 1.85) * (sample(83) < 0.5 ? -1 : 1)
  const dy = room * (0.27 + 0.22 * sample(71))
  const x = width * (sample(57) - 0.5) * 0.34 - dx / 2
  const y = top + room * (0.09 + 0.15 * sample(12))
  const head = Math.min(1, age / 0.91),
    tail = Math.max(0, (age - 0.44) / 0.91)
  const size = Math.hypot(dx, dy)
  pen.save()
  pen.translate(x, y)
  pen.rotate(Math.atan2(dy, dx))
  pen.globalAlpha = smooth(age / 0.14) * (1 - smooth((age - 0.7) / 0.65))
  const trail = pen.createLinearGradient(tail * size, 0, head * size, 0)
  trail.addColorStop(0, 'rgba(191,219,255,0.0)')
  trail.addColorStop(0.72, 'rgba(211,231,255,0.502)')
  trail.addColorStop(1, '#fffbea')
  pen.fillStyle = trail
  pen.beginPath()
  pen.moveTo(tail * size, 0)
  pen.lineTo(head * size, -0.85)
  pen.lineTo(head * size, 0.85)
  pen.fill()
  pen.globalAlpha *= 1 - smooth((age - 0.69) / 0.23)
  pen.shadowColor = '#c4e4ff'
  pen.shadowBlur = 7
  oval(head * size, 0, 1.65, 1.25, 0, '#fffef1')
  pen.restore()
}
// Twelve 25-second passes per five-minute slot. Poses use 24 animation seconds.
const direction = (n) => (n % 2 ? -1 : 1)
const harvestDelay = 145
const plantKinds = [1, 2, 1, 1, 2, 1, 2, 1, 1, 1, 2, 1, 1, 2, 1, 1, 3, 1, 2, 1, 1, 1, 2, 1]
function crops(slot) {
  const first = slot - 13
  return Array.from({ length: 14 }, (_, i) => {
    const id = first + i,
      lap = id * 12 + 2
    return {
      lap,
      count: plantKinds[((id % plantKinds.length) + plantKinds.length) % plantKinds.length],
      arrival: lap * 24,
      last: lap * 24,
    }
  })
}
const trunk = pathShape(
  'M-11 0 Q-4 -4 -5 -23 L-4 -54 Q-5 -68 -15 -79 L-12 -81 L-3 -71 L-1 -91 L3 -90 L3 -74 L14 -84 L16 -81 Q4 -68 5 -59 L5 -23 Q5 -4 12 0 Z',
)
const crown = pathShape(
  'M-17 1 C-29 2 -32 -10 -26 -16 C-32 -23 -26 -34 -19 -34 C-20 -43 -10 -49 -4 -46 C3 -55 15 -50 16 -42 C26 -44 31 -32 27 -26 C38 -19 33 -6 26 -5 C25 5 14 9 8 5 Q1 12 -7 6 Q-15 8 -17 1 Z',
)
function draw(seconds, time, real, events) {
  const bedtime = time >= 52175
  const morning = time >= 0 && time < 25
  const asleep = time < 0 || time >= 52200
  const home = bedtime || morning
  // Sunrise starts at 06:00 Pacific, half an hour before the door opens.
  const dawn = smooth((time + 1800) / 3150)
  const dusk = smooth((time - 48600) / 3600)
  const dark = Math.max(dusk, 1 - dawn)
  const sun = smooth((0.68 - dark) / 0.56)
  const moon = smooth((dark - 0.55) / 0.4)
  ink = dark > 0.57 ? '#f9efdb' : '#211f1b'
  paper = dark > 0.57 ? '#22314a' : '#fffdf8'

  const w = innerWidth,
    h = innerHeight,
    r = Math.min(3, devicePixelRatio || 1)
  if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) {
    canvas.width = Math.round(w * r)
    canvas.height = Math.round(h * r)
  }
  const scale = Math.min(w / 460, h / 460, 1.65)
  pen.setTransform(r, 0, 0, r, 0, 0)
  pen.clearRect(0, 0, w, h)
  const sky = pen.createLinearGradient(0, 0, 0, h)
  const color = (a, b) => 'rgb(' + a.map((v, i) => Math.round(mix(v, b[i], dark))).join(',') + ')'
  sky.addColorStop(0, color([255, 253, 248], [15, 25, 49]))
  sky.addColorStop(0.48, color([255, 253, 248], [47, 65, 92]))
  sky.addColorStop(1, color([255, 253, 248], [24, 38, 61]))
  pen.fillStyle = sky
  pen.fillRect(0, 0, w, h)
  pen.translate(w / 2, h * 0.6)
  pen.scale(scale, scale)
  pen.lineCap = pen.lineJoin = 'round'
  pen.strokeStyle = ink
  const skyX = Math.min(184, (w / scale) * 0.35),
    skyY = (-h / scale) * 0.45
  if (sun > 0) {
    pen.save()
    pen.translate(skyX, mix(-160, skyY, sun))
    pen.globalAlpha = sun
    const halo = pen.createRadialGradient(0, 0, 14, 0, 0, 57)
    halo.addColorStop(0, 'rgba(255,203,101,0.3137)')
    halo.addColorStop(1, 'rgba(255,218,128,0.0)')
    pen.fillStyle = halo
    pen.fillRect(-57, -57, 114, 114)
    oval(0, 0, 15, 15, 0, '#ffcf70')
    pen.strokeStyle = '#df9b39'
    pen.lineWidth = 1.25
    for (let i = 0; i < 12; i++) {
      pen.rotate(tau / 12)
      line([20, 0], [i % 2 ? 24 : 27, 0])
    }
    pen.restore()
  }
  if (dark > 0) {
    pen.save()
    pen.globalAlpha = moon
    const moonX = skyX,
      moonY = mix(-160, skyY, moon)
    pen.fillStyle = '#fff4cd'
    pen.beginPath()
    pen.arc(moonX, moonY, 17, -1.1, 1.95, true)
    pen.quadraticCurveTo(moonX - 17, moonY - 4, moonX + 7.7, moonY - 15.2)
    pen.fill()
    for (const star of stars) {
      const x = (star.u * w) / scale,
        y = -151 - star.v * ((h / scale) * 0.6 - 151)
      if (Math.hypot(x - moonX, y - moonY) < 24) continue
      const flicker = 0.89 + 0.11 * sin(real * star.rate + star.phase)
      pen.globalAlpha = moon * star.alpha * flicker * (0.45 + 0.55 * smooth(star.v * 3))
      oval(x, y, star.radius, star.radius, 0, star.hue)
    }
    if (dark > 0.8) meteor(real, w / scale, (-h * 0.6) / scale)
    pen.restore()
  }
  const ground = (x) => 0.6 * sin(x * 0.028) + 0.24 * sin(x * 0.091) + 0.1 * sin(x * 0.37)
  pen.lineWidth = 1.55
  pen.beginPath()
  for (let i = -Math.ceil(w / scale / 2); i <= w / scale / 2 + 1; i++)
    pen.lineTo(i, -145 + ground(i))
  pen.stroke()
  const lap = Math.floor(seconds / 24),
    dir = bedtime ? -1 : direction(lap)
  let t = seconds - lap * 24
  const ramp = (a, b) => smooth((t - a) / (b - a))
  const pulse = (a, b, c, d) => ramp(a, b) - ramp(c, d)
  const breath = sin(seconds * 1.97)
  const planting = events.find((e) => e.lap === lap)
  const harvest = events.find((e) => lap - e.lap === harvestDelay)
  const timber = harvest && harvest.count >= 5
  const beds = events.filter((e) => e.lap < lap && lap - e.lap < harvestDelay)
  const target =
    harvest ||
    planting ||
    beds[(lap * 7 + Math.floor(lap / 3)) % beds.length] ||
    (lap % 3 === 1 ? { lap: Math.max(3, lap) } : null)
  const job = !!target && !home && !asleep
  const task = job && !planting && !harvest ? (!beds.length ? 0 : lap % 4) : -1
  const raking = task === 0,
    watering = task === 1,
    weeding = task === 2,
    tending = task === 3
  // Ground coordinates are X and Z. Project upright ink drawings at their feet.
  function project(x, z) {
    const k = 380 / (380 + z)
    return [x * k, 225 * (k - 1), k]
  }
  function place(x, z) {
    const [u, v, k] = project(x, z)
    pen.translate(u, v)
    pen.scale(k, k)
  }
  const rows = [0, 145, -85, 62, -45]
  const depth = (n) => rows[(Math.floor(n / 12) * 3 + 1) % 5]
  const spot = (n) => [-90, 18, 90, -54, 54, -18][Math.floor(n / 12) % 6]
  // Broken furrow edges and a few grass tufts indicate perspective.
  pen.save()
  for (const z of rows) {
    for (let i = 0; i < 2; i++) {
      pen.lineWidth = i ? 0.8 : 1.15
      pen.globalAlpha = i ? 0.18 : 0.39
      for (let j = 0; j < 12; j++) {
        const x = -131 + 22 * j
        pen.beginPath()
        for (let q = 0; q <= 16 + 5 * sin(j + z); q++) {
          const [u, v] = project(x + q, z - 8 - i * 6)
          pen.lineTo(u, v + ground(x + q + z) * 0.8)
        }
        pen.stroke()
      }
    }
  }
  for (let j = 0; j < 54; j++) {
    const z = -400 + ((j * 163) % 524),
      x = (j % 2 ? 1 : -1) * (165 + ((j * 71) % 330))
    pen.save()
    place(x, z)
    pen.globalAlpha = 0.52
    pen.lineWidth = 1.25
    line([-6, 0], [6, 0])
    if (j % 3 === 0) {
      line([-4, -5], [0, 0], [2, -8])
      line([3, 0], [7, -4])
    }
    pen.restore()
  }
  pen.restore()
  const objects = []
  function add(z, paint) {
    objects.push({ z, paint })
  }
  // Cottage behind the vegetable beds. Its doorstep is the end of his walk.
  const light = bedtime
    ? smooth((time - 52185) / 2) * (1 - smooth((time - 52204) / 3))
    : time < 0
      ? smooth((time + 16) / 4)
      : 1 - smooth(time / 3)
  const door =
    harvest && !timber
      ? pulse(14, 15, 17.5, 18.5)
      : morning
        ? pulse(0, 1, 3, 4)
        : bedtime && time < 52200
          ? pulse(6, 7, 9, 10)
          : 0
  pen.save()
  pen.translate(-153, -98)
  pen.scale(0.76, 0.76)
  pen.fillStyle = paper
  pen.lineWidth = 2.2
  function shape(points, fill = paper) {
    pen.beginPath()
    for (const [x, y] of points) pen.lineTo(x, y)
    pen.closePath()
    pen.fillStyle = fill
    pen.fill()
    pen.stroke()
  }
  shape([
    [-58, 0],
    [-58, -65],
    [0, -112],
    [58, -65],
    [58, 0],
  ])
  shape([
    [-45, -75],
    [-45, -115],
    [-31, -115],
    [-31, -85],
  ])
  shape([
    [-48, -115],
    [-48, -121],
    [-28, -121],
    [-28, -115],
  ])
  shape([
    [-69, -62],
    [0, -120],
    [69, -62],
    [63, -57],
    [0, -109],
    [-63, -57],
  ])
  pen.lineWidth = 1.7
  oval(0, -77, 8, 8, 0, null)
  line([-8, -77], [8, -77])
  line([0, -85], [0, -69])
  shape(
    [
      [-44, -53],
      [-10, -53],
      [-10, -21],
      [-44, -21],
    ],
    light > 0.01 ? '#ffe09b' : paper,
  )
  line([-27, -53], [-27, -21])
  line([-44, -37], [-10, -37])
  line([-48, -19], [-6, -19])
  if (light > 0) {
    const glow = pen.createRadialGradient(-27, -37, 0, -27, -37, 52)
    glow.addColorStop(0, 'rgba(255,214,116,0.6667)')
    glow.addColorStop(1, 'rgba(255,214,116,0.0)')
    pen.globalAlpha = light
    pen.fillStyle = glow
    pen.fillRect(-79, -89, 104, 104)
    pen.globalAlpha = 1
  }
  shape(
    [
      [9, 0],
      [9, -59],
      [45, -59],
      [45, 0],
    ],
    door > 0.15 ? '#111929' : paper,
  )
  const edge = 45 - 32 * door
  shape([
    [9, 0],
    [9, -59],
    [edge, -59 + 5 * door],
    [edge, -5 * door],
  ])
  oval(edge - 4, -29, 1.9, 1.9)
  line([3, 1], [51, 1])
  line([0, 5], [53, 5])
  pen.lineWidth = 1.15
  for (let i = 0; i < 6; i++) line([-62 + i * 4, -62 - i * 3], [-56 + i * 4, -62 - i * 3])
  for (let i = 0; i < 5; i++) {
    const f = (real * 0.11 + i / 5) % 1
    pen.globalAlpha = (1 - f) * 0.42
    oval(-38 + 13 * f + 4 * sin(f * 6), -127 - 44 * f, 4 + 7 * f, 3 + 5 * f, 0, null)
  }
  pen.restore()
  // A permanent little stack beside the cottage.
  function log(x, y) {
    pen.lineWidth = 1.45
    shape([
      [x - 12, y - 4],
      [x + 10, y - 4],
      [x + 10, y + 4],
      [x - 12, y + 4],
    ])
    oval(x + 10, y, 4, 4, 0, paper)
    oval(x + 10, y, 4, 4, 0, null)
    oval(x + 10, y, 1, 1)
  }
  pen.save()
  pen.translate(-84, -96)
  pen.scale(0.78, 0.78)
  log(-8, 0)
  log(8, -1)
  log(0, -8)
  if (
    events.some(
      (e) =>
        e.count >= 5 &&
        seconds >= (e.lap + harvestDelay) * 24 + 16 &&
        seconds < (e.lap + harvestDelay + 12) * 24 + 16,
    )
  )
    log(-1, -16)
  pen.restore()
  // Side view, seat top 25 units above the ground.
  add(0.1, () => {
    place(146, 0)
    pen.scale(-1, 1)
    oval(0, 0, 23, 2, 0, 'rgba(33,31,27,0.1098)')
    pen.lineWidth = 2.6
    line([-14, 0], [-11, -25], [-16, -58])
    line([14, 0], [11, -25])
    pen.lineWidth = 1.65
    line([-12, -10], [12, -10])
    shape([
      [-18, -60],
      [-14, -60],
      [-12, -43],
      [-16, -43],
    ])
    shape([
      [-14, -25],
      [14, -25],
      [14, -22],
      [-14, -22],
    ])
    line([-13, -39], [8, -39], [9, -25])
  })
  const stepsTo = (n, d) => Math.max(1, Math.min(7, Math.round((104 + d * spot(n)) / 32)))
  const plantTime = (n) => 4 + stepsTo(n, direction(n)) * 0.59 + 1.15
  const weight = (e) => 1 + 0.19 * Math.min(6, e.count - 1)
  for (const e of events) {
    const n = e.lap,
      d = direction(n),
      age = seconds - 24 * n
    if (seconds < e.arrival || ((asleep || home) && age < 0)) continue
    if (age < 2.75) {
      const drop = smooth((seconds - e.arrival) / 1.75)
      const bounce = Math.max(0, 1 - Math.abs(seconds - e.arrival - 1.95) / 0.2)
      const sx = d * (-104 + 20 * sin(drop * 8) * (1 - drop)),
        sy = -5 - 178 * (1 - drop) - 6 * bounce
      const fill = smooth((seconds - e.arrival) / 60)
      const pop = Math.max(0, 1 - (seconds - e.last) * 1.35)
      const k = weight(e) + 0.32 * sin(PI * pop)
      pen.save()
      pen.translate(sx, sy - 3 * (k - 1))
      oval(0, 0, 3 * k, 5 * k, 0.68)
      if (age < 0) {
        pen.lineWidth = 1.25
        pen.globalAlpha = 0.65
        pen.beginPath()
        pen.arc(0, 0, 9 + 5 * k, -PI / 2, tau * fill - PI / 2)
        pen.stroke()
      }
      pen.restore()
    }
    const grown = age - plantTime(n)
    const cut = age - 24 * harvestDelay - (5.15 + stepsTo(n, -1) * 0.59)
    if (grown >= 0 && cut < 0.3) {
      add(depth(n), () => {
        place(spot(n), depth(n))
        const lift = smooth((cut + 0.4) / 0.7)
        pen.scale(1 - 0.6 * lift, 1 - 0.95 * lift)
        pen.globalAlpha = 1 - lift
        oval(0, -1, 7, 1.8)
        const tree = e.count >= 5,
          maturity = smooth(grown / 1550)
        const height =
          9 * smooth(grown / 75) +
          maturity * (tree ? 65 + Math.min(24, (e.count - 5) * 3) : 13 + 6 * (e.count - 1))
        if (height < 0.05) return
        pen.rotate(0.035 * sin(seconds * 1.5 + n))
        pen.lineWidth = 1.5 + (tree ? 2.4 * maturity : 0)
        line([0, 0], [1, -height * 0.55], [0, -height])
        for (let i = 0; i < (tree ? 8 : 4); i++) {
          const side = i % 2 ? 1 : -1
          const size = smooth((grown - 2 - i * 13) / 17) * (1 + 0.28 * maturity)
          if (!size) continue
          pen.save()
          pen.translate(0, -height * (0.34 + 0.078 * i))
          pen.scale(side * size, size)
          pen.lineWidth = 1.35
          pen.beginPath()
          pen.moveTo(0, 0)
          pen.quadraticCurveTo(2, -8, 10, -7)
          pen.quadraticCurveTo(8, 0, 0, 0)
          pen.fillStyle = paper
          pen.fill()
          pen.stroke()
          pen.restore()
        }
        pen.translate(0, -height)
        if (tree) {
          const r = smooth((grown - 240) / 1350)
          if (r > 0) {
            pen.scale(r, r)
            pen.lineWidth = 1.8
            pen.beginPath()
            for (let i = 0; i <= 120; i++) {
              const a = (i * tau) / 120,
                radius = 26 + 2 * sin(9 * a + n) + 1.5 * cos(5 * a)
              pen.lineTo(radius * cos(a), radius * sin(a) - 5)
            }
            pen.fillStyle = paper
            pen.fill()
            pen.stroke()
            line([0, 25], [0, 8], [-9, 0])
            line([0, 14], [10, 5])
            pen.lineWidth = 1.1
            for (const [x, y] of [
              [-15, -7],
              [5, -18],
              [12, -4],
            ])
              line([x - 3, y - 1], [x, y + 1], [x + 3, y - 2])
          }
        } else if (e.count > 1) {
          const bud = smooth((grown - 420) / 700)
          if (bud > 0) {
            pen.scale(bud, bud)
            pen.lineWidth = 1.25
            for (let i = 0; i < 6; i++) {
              pen.rotate(PI / 3)
              oval(0, -5, 2.6, 4, 0, null)
            }
            oval(0, 0, 2, 2)
          }
        }
      })
    }
  }
  const tools = raking || watering
  const canX = 176,
    canZ = -58
  const treeX = -199,
    rakeDock = -178
  const restingAngle = Math.asin((rakeDock + 19 - treeX - 5) / 76)
  const dock = raking ? rakeDock : -canX,
    dockZ = watering ? canZ : 0
  const bedZ = tools ? depth(target.lap) : 0
  // Keep the original pickup and work poses, giving longer walks more time.
  const routeTime = t
  const distance = tools
    ? Math.hypot(dir * spot(target.lap) - (raking ? 50 : 35) - dock, bedZ - dockZ)
    : 0
  const crossing = 6.5 + Math.max(0, 1 - distance / 240) * 1.8
  const trip = (24 - 2.65 - 3 - 3 - crossing) / 2
  const cues = [0, 2.65, 4.15, 4.15 + trip, 7.15 + trip, 7.15 + 2 * trip, 24 - crossing, 24]
  const poses = [0, 2, 4, 9, 13, 18, 20, 24]
  if (tools) {
    const i = cues.findIndex((end) => end > routeTime)
    t = mix(poses[i - 1], poses[i], (routeTime - cues[i - 1]) / (cues[i] - cues[i - 1]))
  }
  const clock = t
  const grab = tools ? pulse(2.1, 2.65, 19.35, 19.9) : 0
  const raised = tools ? pulse(2.65, 3.65, 18.35, 19.35) : 0
  const held = tools && clock >= 2.65 && clock < 19.35
  function rakeHead(x, y, top) {
    pen.lineWidth = 2.3
    line([x, y], top)
    pen.lineWidth = 1.65
    line([x - 8, y], [x + 8, y])
    for (let i = -8; i <= 8; i += 4) line([x + i, y], [x + i - 1, y + 3])
  }
  function can(x, y, angle) {
    pen.save()
    pen.translate(x, y)
    pen.rotate(angle)
    pen.lineWidth = 1.7
    oval(-3, 6, 7, 6, 0, null)
    line([6, 13], [18, 5], [19, 7], [7, 18])
    pen.fillStyle = paper
    pen.fillRect(-9, 6, 17, 14)
    pen.strokeRect(-9, 6, 17, 14)
    line([17, 4], [21, 8])
    line([-9, 9], [8, 9])
    pen.restore()
  }
  // The shade tree stays behind the farmer and anchors the resting handle.
  add(0.05, () => {
    place(treeX, 0)
    oval(0, 0, 20, 2, 0, 'rgba(33,31,27,0.1255)')
    pen.lineWidth = 1.8
    pen.fillStyle = paper
    fillShape(pen, trunk, true)
    pen.lineWidth = 1.1
    oval(-1, -32, 1.7, 3.8, -0.2, null)
    line([-2, -17], [-2, -8], [-4, -4])
    line([2, -55], [1, -48])
    line([-17, 0], [-12, -1], [-14, -6])
    line([12, 0], [16, -5])
    pen.translate(0, -73)
    pen.rotate(0.018 * sin(real * 1.4))
    pen.lineWidth = 2
    fillShape(pen, crown, true)
    pen.lineWidth = 1.3
    for (const [x, y] of [
      [-18, -22],
      [2, -36],
      [15, -13],
      [-6, -8],
    ]) {
      pen.beginPath()
      pen.moveTo(x - 4, y - 2)
      pen.quadraticCurveTo(x, y + 3, x + 4, y - 2)
      pen.stroke()
    }
  })
  add(0, () => {
    place(rakeDock, 0)
    if (!(held && raking))
      rakeHead(19, -3, [19 - 76 * sin(restingAngle), -3 - 76 * cos(restingAngle)])
  })
  add(canZ, () => {
    place(canX, canZ)
    pen.scale(-1, 1)
    if (!(held && watering)) can(17, -20, 0)
  })
  // Each trip starts and ends with both feet still at the tool's home.
  const dest = tools ? dir * spot(target.lap) - (raking ? 50 : 35) : 0
  const legs = tools
    ? [
        [0, 2, -128, dock, 0, dockZ],
        [4, 9, dock, dest, dockZ, bedZ],
        [13, 18, dest, dock, bedZ, dockZ],
        [20, 24, dock, 128, dockZ, 0],
      ]
    : []
  const leg = legs.find(([a, b]) => clock >= a && clock < b)
  // Ease briefly at each end and hold a steady speed between steps.
  function stroll(u) {
    const edge = 0.15
    if (u < edge) return (u * u) / (2 * edge * (1 - edge))
    if (u > 1 - edge) return 1 - stroll(1 - u)
    return (u - edge / 2) / (1 - edge)
  }
  const progress = leg ? stroll((clock - leg[0]) / (leg[1] - leg[0])) : 0
  const routeX = leg ? mix(leg[2], leg[3], progress) : clock < 9 || clock >= 18 ? dock : dest
  const routeZ = leg ? mix(leg[4], leg[5], progress) : clock < 9 || clock >= 18 ? dockZ : bedZ
  const pace = leg
    ? progress * 2 * Math.max(1, Math.round(Math.hypot(leg[3] - leg[2], leg[5] - leg[4]) / 64))
    : 0
  // All limbs use a forward stride. Mirror the entire pose for a reverse trip.
  const reverse = leg && leg[3] < leg[2]
  const toolReach = tools ? Math.abs(1 - 2 * pulse(12.6, 13.4, 17.6, 18.4)) : 1
  const count = job ? stepsTo(target.lap, dir) : 4,
    stop = tools ? 9 : 4 + count * 0.59
  // Start the weeding walk earlier so the extra time at the bed
  // comes from standing idle, leaving the chair schedule intact.
  if (weeding) t += 2.5 * ramp(0, 1.5)
  const action = t - stop
  if (tools) t = clock < 9 ? clock : clock <= 13 ? 9 + action * 0.625 : clock - 1.5
  else if (task >= 0 && action > 0) {
    t -= Math.min(2.5, action / 2)
    if (!weeding) t += 2.5 * smooth((clock - 16) / 2)
  }
  const stroke = (tau * (action - 0.5)) / 1.32
  const work = pulse(stop, stop + 0.25, stop + 2.2, stop + 2.48)
  const tug = weeding ? pulse(stop + 1.02, stop + 1.22, stop + 1.96, stop + 2.32) : 0
  function steps(start, num) {
    const u = Math.max(0, Math.min(1, (t - start) / (0.59 * num)))
    return num * (u - (0.46 * sin(tau * u)) / tau)
  }
  const u = Math.max(0, Math.min(1, (t - 2) / 6))
  // Walk in ground space. The same projected point anchors a foot
  // throughout its stance, even while the figure grows in perspective.
  const backFromHouse = harvest && t >= 17.75
  const path = home || backFromHouse
  const strides = home ? 12 : 8
  const advance = path
    ? stroll(Math.min(1, Math.max(0, home ? (t - 2) / 6 : (t - 17.75) / 4.15)))
    : 0
  function pathPoint(f) {
    const far = home || !timber ? 0.39 : 0.78
    const distance = home && !morning ? 1 - f : f
    const k = far ** (1 - distance)
    const q = (k - far) / (1 - far)
    return [mix(home || !timber ? -132 : -70, home ? 128 : -128, q), mix(home ? -98 : -96, 0, q), k]
  }
  const [pathX, pathY, pathScale] = pathPoint(advance)
  const front = backFromHouse ? (timber ? 0.55 : 1) * pulse(17.75, 18.15, 21.85, 22.55) : 0
  const step = path
    ? advance * strides
    : tools
      ? pace
      : harvest
        ? steps(4, count) + steps(stop + 2.5, 8 - count) + steps(11.65, 5) + steps(17.75, 7)
        : job
          ? steps(4, count) + steps(stop + 2.5, 8 - count)
          : 8 * (u - (0.62 * sin(tau * u)) / tau)
  const walk = tools
    ? leg
      ? smooth((clock - leg[0]) / 0.35) * smooth((leg[1] - clock) / 0.35)
      : 0
    : harvest
      ? pulse(4, 4.38, stop - 0.38, stop) +
        pulse(stop + 2.5, stop + 2.88, 14.35, 14.8) +
        pulse(17.75, 18.2, 21.45, 21.9)
      : job
        ? pulse(4, 4.38, stop - 0.38, stop) + pulse(stop + 2.5, stop + 2.88, 11.22, 11.6)
        : pulse(2, 2.85, 7.15, 8)
  const pour = watering ? pulse(stop, stop + 0.55, stop + 1.85, stop + 2.4) : 0
  const pat = tending ? pulse(stop + 0.65, stop + 0.92, stop + 1.65, stop + 2) : 0
  const bendDown = harvest
    ? pulse(stop + 0.12, stop + 0.9, stop + 1.4, stop + 2.4) +
      (timber ? 0.7 : 0) * pulse(15, 15.85, 16.12, 17)
    : raking
      ? work * (0.21 + 0.09 * cos(stroke))
      : weeding
        ? pulse(stop, stop + 0.45, stop + 1.02, stop + 1.35) * (1 - 0.05 * sin(action * 12) ** 2)
        : watering
          ? 0.73 * (grab - raised) + 0.18 * pour
          : tending
            ? pulse(stop, stop + 0.76, stop + 1.74, stop + 2.45)
            : job
              ? pulse(1.95, 2.7, 2.92, 3.85) + pulse(stop + 0.2, stop + 1, stop + 1.55, stop + 2.42)
              : 0
  const carrying = planting && t >= 2.75 && t < plantTime(lap)
  // Use the unmodified clock for the whole seated interval, including the transition to standing.
  const seatedAt = job ? 12.95 : 11.45
  const standAt = Math.max(seatedAt + 10, 22.95)
  const sit =
    dir === 1 && !home && !tools
      ? smooth((clock - seatedAt + 1.05) / 1.05) - smooth((clock - standAt) / (24 - standAt))
      : 0
  const fold = sin(PI * sit)
  const correction = job
    ? dir * spot(target.lap) - (raking ? 50 : watering ? 35 : 24) + 128 - 32 * count
    : 0
  // Turn toward the beds before lowering onto the chair.
  const pivot = tools ? 0 : dir === 1 && !home ? ramp(job ? 11.5 : 8.4, job ? 12.1 : 9.4) : 0
  const facing = reverse ? -dir : pivot >= 0.5 ? -1 : dir
  const x = tools
    ? routeX
    : -128 +
      32 * step +
      correction * (step < count ? smooth(step / count) : smooth((8 - step) / (8 - count)))
  const z = tools
    ? routeZ
    : job
      ? depth(target.lap) *
        (step <= count ? smooth(step / count) : smooth((8 - step) / (8 - count)))
      : 40 * sin((PI * step) / 8)
  const travel = morning ? 1 - advance : advance
  const delivery = harvest ? pulse(stop + 2.5, 14.75, 17.75, 21.9) : 0
  const loaded = harvest && action >= 1.15 && t < 16
  const visibility = morning ? ramp(1.35, 2.4) : 1 - ramp(7.8, 8.8)
  if (!asleep && (!home || visibility > 0))
    add(home ? travel * 300 : harvest ? mix(z, 260, delivery) : z, () => {
      if (path) {
        pen.globalAlpha = home ? visibility : timber ? 1 : ramp(17, 17.75)
        pen.translate(pathX, pathY)
        pen.scale((home ? dir : timber ? -1 : 1) * pathScale, pathScale)
      } else if (harvest && action >= 2.5) {
        const [px, py, pk] = project(spot(target.lap) + 24, depth(target.lap))
        pen.translate(mix(px, timber ? -70 : -132, delivery), mix(py, -96, delivery))
        const k = mix(pk, timber ? 0.78 : 0.39, delivery)
        pen.scale(-k, k)
        if (!timber) pen.globalAlpha = 1 - pulse(15, 15.85, 17, 17.75)
      } else {
        place(dir * x, z)
        pen.scale(facing, 1)
      }
      oval(0, 0, 19, 2.35, 0, 'rgba(33,31,27,0.1412)')
      const hip = [
        -18 * sit - 3 * fold,
        -48 + 36 * bendDown + 21 * sit - 2 * walk * cos(tau * step),
      ]
      if (path) hip[1] += walk * (5 + 4 * front)
      const look = tools
        ? 0
        : (job ? pulse(0, 0.4, 0.85, 1.58) : pulse(0.35, 0.9, 1.45, 1.9)) +
          pulse(13, 14, 16, 16.8) +
          pulse(19.6, 20, 20.5, 20.8)
      const inspect = tools
        ? Math.max(grab, work) * toolReach
        : (job ? pulse(1.35, 1.95, 11.6, 12) : pulse(8, 8.65, 9.4, 10)) +
          pulse(16.85, 17.2, 17.65, 18)
      const lean =
        14 * bendDown + 4 * walk * (1 - front) + 14 * fold + 7 * inspect - 7 * sit + 0.7 * breath
      const neck = [hip[0] + lean, hip[1] - 34 + 0.016 * lean * lean + breath * 0.7]
      pen.lineWidth = 3
      for (const s of [-1, 1]) {
        const p = step + (s === 1 ? 0 : 1),
          f = p % 2
        const swing = Math.max(0, f - 1)
        const offset = 16 - 32 * f + 64 * smooth(swing)
        const foot = [
          mix(mix(9 * s, offset, walk), s === 1 ? 10 : 0, sit),
          -2 - 11 * sin(PI * swing) * walk,
        ]
        if (path) {
          const heading = home ? dir : timber ? -1 : 1
          const lane = home ? 0 : timber ? 4 : 8
          const contact = (index) => {
            const i = Math.max(0, Math.min(strides, index))
            const [px, py, k] = pathPoint(i / strides)
            const lateral = i === 0 || i === strides ? 9 : lane
            return [
              (heading * (px - pathX) + s * lateral * k) / pathScale,
              (py - pathY - 2 * k) / pathScale,
            ]
          }
          const from = Math.round(step - f + 1)
          const a = contact(from),
            b = contact(from + 2)
          foot[0] = mix(a[0], b[0], smooth(swing))
          foot[1] = mix(a[1], b[1], smooth(swing)) - 8 * sin(PI * swing)
        }
        limb(hip, foot, 25, front > 0.35 ? s : 1)
        oval(foot[0] + 3 * (1 - front), foot[1], 5.8, 1.95, -0.09)
      }
      // A little backward glance, a scratch, hands braced on the ground.
      const scratch = job ? 0 : pulse(8.2, 8.7, 9.5, 9.98)
      const shoulder = [neck[0], neck[1] + 5]
      // A rigid rake pivots through both grips. Lift its teeth on the return.
      const grip = raking ? grab : 0
      const rakeX = 19 * toolReach + work * (13 + 6 * cos(stroke)),
        rakeY = -3 - 10 * raised + work * (9 - 5 * Math.max(0, -sin(stroke)))
      const theta = mix(restingAngle, 0.05, raised) + work * (0.18 + 0.08 * cos(stroke))
      const shaft = (d) => [rakeX - d * sin(theta), rakeY - d * cos(theta)]
      if (raking && held) {
        pen.save()
        rakeHead(rakeX, rakeY, shaft(76))
        if (work > 0.9) {
          for (let i = 0; i < 4; i++) {
            const f = ((action - 0.5) / 1.32 + i * 0.05 + 1) % 1
            if (f < 0.5) oval(rakeX + f * 23, -1 - (i + 1) * sin(f * tau), 1, 0.72)
          }
        }
        pen.restore()
      }
      function weed(x, y, rotation, alpha) {
        pen.save()
        pen.globalAlpha = alpha
        pen.translate(x, y)
        pen.rotate(rotation)
        pen.lineWidth = 1.4
        line([-6, -9], [0, 0], [5, -8])
        line([0, 0], [-1, -13])
        line([-4, -6], [-6, -5])
        line([3, -5], [6, -4])
        if (tug > 0) {
          line([-2, 4], [0, 0], [2, 5])
          line([0, 0], [0, 6])
        }
        pen.restore()
      }
      if (weeding && action < 2.07) weed(14, -1, 0, ramp(stop, stop + 0.22))
      function arm(s) {
        // Opposite leg leads. The forearm trails the shoulder slightly.
        const phase = PI * step
        const reach = -cos(phase) * walk * s
        let ax = shoulder[0] + s * 6 + reach * 17,
          ay = shoulder[1] + 32 - 6 * reach * reach
        ax = mix(ax, s < 0 ? -12 : 2, sit)
        ay = mix(ay, s < 0 ? -40 : -30, sit)
        if (s === 1) {
          ax = mix(ax, neck[0] + 15, scratch)
          ay = mix(ay, neck[1] - 8 + 2 * sin(32 * t), scratch)
        }
        const hold = harvest
          ? pulse(stop, stop + 0.84, 16, 16.92)
          : raking
            ? grip
            : weeding
              ? s === 1
                ? pulse(stop, stop + 0.45, stop + 1.65, stop + 2)
                : 0
              : job && s === 1
                ? watering
                  ? grab
                  : pulse(
                      tending ? stop : 1.9,
                      tending ? stop + 0.65 : 2.63,
                      stop + 1.65,
                      stop + 2.45,
                    )
                : 0
        ax = mix(ax, 24, hold)
        ay = mix(ay, mix(shoulder[1] + 18, -4, bendDown), hold)
        if (harvest && hold > 0) {
          ax = mix(ax, 18 + s * 6, hold)
          ay = mix(ay, mix(shoulder[1] + 23, -5, bendDown), hold)
        }
        if (s === 1 && watering) {
          ax = mix(ax, 17 * toolReach - 4 * pour, hold)
          ay = mix(ay, mix(-20, shoulder[1] + 29 - 4 * pour, raised), hold)
        }
        if (s === 1 && tending) {
          ax -= 7 * pat
          ay -= pat * (3 + 3 * cos(16 * t))
        }
        if (s < 0 && !harvest) {
          ax = mix(ax, -5, bendDown)
          ay = mix(ay, -23, bendDown)
        }
        if (raking) {
          // Slide each grip along the handle within the shoulder's reach.
          const dx = rakeX - shoulder[0],
            dy = rakeY - shoulder[1]
          const along = dx * sin(theta) + dy * cos(theta)
          const span = Math.sqrt(Math.max(0, 33 ** 2 - (dx * cos(theta) - dy * sin(theta)) ** 2))
          const hand = shaft(Math.max(along - span, Math.min(along + span, s === 1 ? 46 : 60)))
          ax = mix(ax, hand[0], grip)
          ay = mix(ay, hand[1], grip)
        }
        if (weeding && s === 1) {
          ax = mix(ax, 14 + 12 * tug, hold)
          ay = mix(ay, shoulder[1] + mix(28, 15, tug), hold)
        }
        const blend = job ? walk * (1 - hold) : pulse(1.85, 2.7, 7.3, 8.1)
        // Limit the reach before solving the elbow. Held items use the resolved hand.
        const dx = ax - shoulder[0],
          dy = ay - shoulder[1]
        const reachScale = Math.min(1, 33 / Math.hypot(dx, dy))
        ax = shoulder[0] + dx * reachScale
        ay = shoulder[1] + dy * reachScale
        if (blend > 0) {
          // Blend joint angles so each segment keeps its length through the stride.
          const angle = Math.atan2(dx, dy)
          const bend = s * Math.acos(Math.min(1, Math.hypot(dx, dy) / 33))
          const upper = mix(angle + bend, 0.37 * reach - 0.12 + 0.06 * s, blend)
          const lower = mix(
            angle - bend,
            -0.44 * cos(phase - 0.32) * walk * s + 0.16 + 0.14 * Math.max(0, reach),
            blend,
          )
          const elbow = [shoulder[0] + 16.5 * sin(upper), shoulder[1] + 16.5 * cos(upper)]
          ax = elbow[0] + 16.5 * sin(lower)
          ay = elbow[1] + 16.5 * cos(lower)
          line(shoulder, elbow, [ax, ay])
        } else limb(shoulder, [ax, ay], 16.5, s < 0 ? -1 : 1)
        if (s === 1 && loaded) {
          pen.save()
          pen.translate(ax - 5, ay)
          if (timber) {
            log(0, 0)
            log(0, -8)
          } else {
            pen.lineWidth = 1.6
            for (const i of [-1, 0, 1]) {
              line([0, 0], [i * 8, -15])
              oval(i * 8, -14, 3, 5, i * 0.45)
            }
            shape([
              [-12, -5],
              [12, -5],
              [8, 6],
              [-8, 6],
            ])
            line([-9, 0], [9, 0])
          }
          pen.restore()
        }
        if (weeding && s === 1) {
          if (action >= 2.07) {
            const f = smooth((action - 3.25) / 0.82)
            weed(
              mix(ax, 48, f),
              mix(ay, -2, f) - 27 * sin(PI * f),
              f * 5,
              1 - smooth((action - 3.8) / 0.65),
            )
          }
        }
        oval(ax, ay, 2, 2.6)
        if (s === 1 && carrying) oval(ax, ay, 3 * weight(planting), 5 * weight(planting), 0.68)
        if (s === 1 && watering && held) {
          can(ax, ay, 0.82 * pour)
          if (pour > 0.55) {
            const angle = 0.82 * pour
            const ox = ax + 19 * cos(angle) - 6 * sin(angle),
              oy = ay + 19 * sin(angle) + 6 * cos(angle)
            for (let i = 0; i < 8; i++) {
              const f = (t * 1.95 + i / 8) % 1
              oval(mix(ox, 35 + 5 * sin(i * 7), f), mix(oy, -1, f * f), 0.72, 1.6, 0.08)
              if (f > 0.8) oval(35 + 6 * sin(i * 7), -1 - 2 * sin((f - 0.8) * 5 * PI), 0.8, 0.7)
            }
          }
        }
      }
      arm(-1)
      line(hip, neck)
      arm(1)
      // Face turns through center at the shared boundary between walks.
      const turn = tools
        ? toolReach
        : harvest && !timber && t >= 17.75
          ? 1
          : dir === 1 && !home
            ? Math.abs(1 - 2 * pivot)
            : 1 - 2 * ramp(22.4, 23.55)
      pen.translate(neck[0], neck[1] - 15)
      pen.rotate((0.24 * inspect - 0.32 * look + 0.05 * breath * walk) * turn)
      pen.lineWidth = 2.65
      oval(0, 0, 16, 15.7, -0.1, paper)
      oval(0, 0, 16, 15.7, -0.1, null)
      const gaze = backFromHouse
        ? turn * (1 - front)
        : job
          ? turn
          : turn * (1 - 0.65 * pulse(3.4, 3.74, 4.28, 4.62))
      const blink = Math.pow(Math.max(0, cos(seconds * 1.66)), 150)
      for (const s of [-1, 1]) {
        const ex = 7 * gaze + s * 3.8,
          ey = 1 - 4 * look + 2 * inspect
        if (sit > 0.95 && t > 14 && t < 16) {
          pen.lineWidth = 1.5
          line([ex - 1.7, ey], [ex, ey - 1], [ex + 1.7, ey])
        } else oval(ex, ey, 1.23 + blink, 2.3 - 1.85 * blink)
      }
    })
  objects.sort((a, b) => b.z - a.z)
  for (const obj of objects) {
    pen.save()
    obj.paint()
    pen.restore()
  }
}

// Rejoin the shared garden on play. A paused resize redraws the same instant.
let instant
let slot
let events
function frame() {
  if (instant === undefined || !isPaused()) instant = Date.now()
  const { age, time } = gardenClock(instant)
  const current = Math.floor(age / 300)
  if (slot !== current) {
    slot = current
    events = crops(slot)
  }
  draw((age * 24) / 25, time, age, events)
  schedule(frame)
}
schedule(frame)
