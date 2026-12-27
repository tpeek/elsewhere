import { schedule } from './clock.js'

const canvas = document.querySelector('#scene')
const ctx = canvas.getContext('2d')
const photo = new Image()
const grain = document.createElement('canvas')
grain.width = grain.height = 128
const sensor = grain.getContext('2d')
const pixels = sensor.createImageData(128, 128)
const random = Math.random

function glow(x, y, w, h, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(w, h)
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  light.addColorStop(0, color)
  light.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = light
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

// Side profiles in local vehicle coordinates. The four roof coordinates
// describe the rear pillar, roof span and windshield at the belt line.
const vehicles = [
  { name: 'Sedan', width: 202, height: 62, roof: [-78, -50, 8, 44], paint: '#323a3d' },
  { name: 'Pickup', width: 242, height: 79, roof: [-19, -16, 26, 52], paint: '#55302b', tire: 19 },
  { name: 'Hatchback', width: 161, height: 65, roof: [-96, -78, 4, 56], paint: '#48534c' },
  { name: 'Estate', width: 216, height: 66, roof: [-98, -87, 9, 47], paint: '#494743', windows: 3 },
  {
    name: 'Cargo van',
    width: 230,
    height: 103,
    roof: [-99, -97, 36, 72],
    paint: '#686861',
    panel: true,
    tire: 17,
  },
  { name: 'Coupe', width: 193, height: 53, roof: [-83, -33, 4, 44], paint: '#642c27', windows: 1 },
  {
    name: 'SUV',
    width: 222,
    height: 84,
    roof: [-98, -88, 16, 48],
    paint: '#303436',
    windows: 3,
    tire: 20,
  },
  {
    name: 'Compact',
    width: 149,
    height: 69,
    roof: [-98, -74, 12, 70],
    paint: '#766442',
    windows: 2,
  },
  {
    name: 'Crew cab',
    width: 259,
    height: 83,
    roof: [-46, -42, 24, 50],
    paint: '#35434d',
    tire: 20,
  },
  { name: 'Fastback', width: 210, height: 59, roof: [-96, -34, -2, 58], paint: '#494743' },
  {
    name: 'Minivan',
    width: 217,
    height: 79,
    roof: [-99, -83, 22, 76],
    paint: '#525d67',
    windows: 3,
  },
  {
    name: 'Roadster',
    width: 172,
    height: 49,
    roof: [-58, -42, -8, 29],
    paint: '#453c34',
    windows: 1,
  },
]

function body(vehicle, light) {
  const { width, height, roof, paint, panel, tire = 15, windows = 2 } = vehicle
  const [rear, back, top, hood] = roof
  const belt = height * 0.44 + tire * 0.75
  ctx.save()
  ctx.scale(width / 202, 1)
  const finish = ctx.createLinearGradient(0, -height, 0, 0)
  finish.addColorStop(0, '#80745b')
  finish.addColorStop(0.08, paint)
  finish.addColorStop(1 - belt / height - 0.045, '#191b1a')
  finish.addColorStop(1 - belt / height, paint)
  finish.addColorStop(0.81, '#17191a')
  finish.addColorStop(1, '#060709')
  ctx.fillStyle = finish
  ctx.beginPath()
  ctx.moveTo(-99, -9)
  ctx.quadraticCurveTo(-104, -16, -100, 4 - belt)
  ctx.lineTo(rear, -belt)
  ctx.quadraticCurveTo(back - 5, 3 - height, back + 6, 2 - height)
  ctx.quadraticCurveTo((back + top) / 2, -height - 2, top, 2 - height)
  ctx.lineTo(hood, -belt)
  ctx.quadraticCurveTo(98, 4 - belt, 101, 13 - belt)
  ctx.lineTo(100, -10)
  ctx.quadraticCurveTo(0, -4, -99, -9)
  ctx.fill()
  ctx.save()
  ctx.clip()
  ctx.beginPath()
  ctx.moveTo(panel ? 12 : rear + 10, 2 - belt)
  ctx.lineTo(panel ? 12 : back + 8, 7 - height)
  ctx.lineTo(top - 3, 7 - height)
  ctx.lineTo(hood - 10, 2 - belt)
  ctx.fillStyle = '#090e10'
  ctx.fill()
  ctx.clip()
  ctx.fillStyle = '#232626'
  if (!panel)
    for (let i = 1; i < windows; i++) {
      ctx.fillRect(rear + 10 + ((hood - rear - 20) * i) / windows, -height, 4, height)
    }
  ctx.restore()
  ctx.globalCompositeOperation = 'lighter'
  glow(
    (back + top) / 2,
    1 - height,
    (top - back) * 0.74,
    4,
    'rgba(255,201,125,' + light * 0.72 + ')',
  )
  glow(hood + 15, 4 - belt, 37, 4, 'rgba(255,207,145,' + light * 0.56 + ')')
  ctx.restore()
  for (const wheel of [-0.317 * width, 0.317 * width]) {
    ctx.fillStyle = '#060708'
    ctx.beginPath()
    ctx.arc(wheel, 1 - tire, tire, 0, Math.PI * 2)
    ctx.fill()
    glow(wheel, 1 - tire, tire * 0.67, tire * 0.67, '#59564a')
  }
}

// The road recedes to the left. Match the tire contact points to the lane
// markings and let the canopy posts interrupt both the light and the body.
function traffic(time) {
  const phase = time % 53
  const outbound = phase > 22
  const t = (phase - (outbound ? 27 : 3)) * 1.6
  if (t < -1 || t > 7) return
  const pass = Math.floor(time / 53) * 2 + (outbound ? 1 : 0)
  // Offset successive runs so a vehicle returns in the opposite lane.
  const vehicle = vehicles[(pass + Math.floor(pass / vehicles.length) * 5) % vehicles.length]
  const half = vehicle.width / 2
  const distance = outbound ? t / 5.5 : 1 - t / 4.8
  const x = 60 + (1740 * distance) / (1.38 - 0.38 * distance)
  const y = 280 + 0.000036 * (x - 270) ** 2 + (outbound ? 16 + x * 0.012 : 0)
  const scale = (0.52 + x / 3300) * (outbound ? 1.1 : 1)
  const light = Math.exp(-(((x - 740) / 145) ** 2)) + Math.exp(-(((x - 1450) / 190) ** 2))
  ctx.save()
  ctx.beginPath()
  ctx.rect(75, 185, 131, 180)
  ctx.rect(227, 185, 133, 116)
  ctx.rect(400, 185, 1300, 146)
  ctx.rect(568, 330, 1132, 250)
  ctx.clip()
  ctx.globalAlpha = Math.min(1, Math.max(0, (x - 35) / 285))
  ctx.translate(x, y)
  ctx.rotate(0.000072 * (x - 270))
  ctx.scale(outbound ? scale : -scale, scale)

  // A low beam grazes the road well ahead of the bumper.
  ctx.globalCompositeOperation = 'lighter'
  glow(half + 174, -6, 286, 23, 'rgba(255,239,185,.46)')
  glow(half + 89, -17, 190, 42, 'rgba(246,235,198,.19)')
  glow(half + 39, 4, 120, 13, 'rgba(255,241,194,.33)')
  glow(-half, -4, 76, 17, 'rgba(206,49,18,.2)')
  ctx.globalCompositeOperation = 'source-over'
  glow(0, -3, half + 29, 19, '#020304')
  body(vehicle, light)
  ctx.globalCompositeOperation = 'lighter'
  glow(-half - 9, -8, 83, 16, 'rgba(184,180,158,.14)')
  for (const front of [false, true]) {
    const px = front ? half - 7 : 5 - half
    const lampY = -(vehicle.height * 0.26 + (vehicle.tire || 15) * 0.76)
    const tint = front ? '255,244,211' : '255,37,10'
    const lamp = (a) => 'rgba(' + tint + ',' + a + ')'
    glow(px, lampY, front ? 86 : 51, front ? 42 : 26, lamp(front ? 0.56 : 0.45))
    glow(px - 7, lampY, 33, 7, lamp(0.86))
    glow(px, lampY, 14, 6, lamp(1))
    glow(px, 26, 29, front ? 74 : 46, lamp(0.27))
    // The reflected light catches uneven patches of wet pavement.
    for (let i = 0; i < 115; i++) {
      const d = random()
      ctx.fillStyle = lamp((1 - d) * 0.39)
      ctx.fillRect(
        px - 9 + (random() - 0.5) * (24 + 86 * d),
        4 + d * (front ? 136 : 85),
        4 + random() * 20,
        1 + random() * 2,
      )
    }
  }
  ctx.restore()
}

// Follow the open side of the canopy, pump, hose, yellow bollard and curb.
// Use camera coordinates so cropping for portrait screens keeps the mask aligned.
function clipRain() {
  ctx.beginPath()
  ctx.moveTo(1040, 0)
  ctx.lineTo(1040, 111)
  ctx.lineTo(402, 181)
  ctx.lineTo(414, 325)
  ctx.lineTo(568, 332)
  ctx.lineTo(573, 448)
  ctx.lineTo(595, 545)
  ctx.lineTo(612, 642)
  ctx.lineTo(646, 659)
  ctx.lineTo(646, 524)
  ctx.quadraticCurveTo(666, 514, 687, 526)
  ctx.lineTo(690, 692)
  ctx.quadraticCurveTo(730, 719, 725, 789)
  ctx.lineTo(980, 941)
  ctx.lineTo(1672, 941)
  ctx.lineTo(1672, 0)
  ctx.closePath()
  ctx.clip()
}

// Each falling streak terminates at a point on the asphalt. Keep the
// impact there for several frames as the ripple widens and loses contrast.
const drops = []
for (let i = 0; i < 1600; i++) {
  const depth = random() ** 2
  const x = 385 + random() * 1310
  const y = 320 + 0.00006 * (x - 400) ** 2 + depth * 615
  const light = Math.max(
    0,
    1 - Math.min(Math.abs(x - 744), Math.abs(x - 1440)) / (95 + depth * 135),
  )
  drops.push({ x, y, depth, light, offset: random(), period: 1.05 + random() * 0.9 })
}

function weather(time) {
  ctx.save()
  clipRain()
  const wind = 0.105 + 0.045 * Math.sin(time * 0.53)
  for (const drop of drops) {
    const { x, y, depth, light, offset, period } = drop
    const age = (time + period * offset) % period
    const fall = (period - age) * (440 + depth * 790)
    const length = 6 + depth * 19
    if (fall < y + length) {
      const tail = fall + length
      ctx.lineWidth = 1.1 + depth
      ctx.strokeStyle = 'rgba(222,232,222,' + (0.072 + light * 0.12 + depth * 0.08) + ')'
      ctx.beginPath()
      ctx.moveTo(x + wind * tail, y - tail)
      ctx.lineTo(x + wind * fall, y - fall)
      ctx.stroke()
    }
    if (age > 0.42) continue
    const progress = age / 0.42
    const radius = (2 + progress * 13) * (0.55 + depth)
    const alpha = (1 - progress) * (0.15 + light * 0.48)
    ctx.lineWidth = 1.5
    ctx.strokeStyle = 'rgba(5,10,12,' + alpha + ')'
    ctx.beginPath()
    ctx.moveTo(x - radius, y)
    ctx.quadraticCurveTo(x, y + radius * 0.45, x + radius, y)
    ctx.stroke()
    ctx.strokeStyle =
      light > 0.25 ? 'rgba(255,200,122,' + alpha + ')' : 'rgba(201,225,212,' + alpha + ')'
    ctx.beginPath()
    ctx.moveTo(x - radius, y)
    ctx.quadraticCurveTo(x, y - radius * 0.45, x + radius * 0.7, y)
    if (age < 0.1) {
      ctx.moveTo(x, y)
      ctx.lineTo(x + 1, y - 2 - depth * 4)
    }
    ctx.stroke()
  }
  ctx.restore()
}

function overlay(w, h, time) {
  for (let i = 0; i < pixels.data.length; i += 4) {
    const value = random() * 255
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value
    pixels.data[i + 3] = 255
  }
  sensor.putImageData(pixels, 0, 0)
  ctx.globalAlpha = 0.075
  ctx.fillStyle = ctx.createPattern(grain, 'repeat')
  ctx.fillRect(0, 0, w, h)
  ctx.globalAlpha = 1
  ctx.fillStyle = 'rgba(0,0,0,.06)'
  for (let y = 0; y < h; y += 2) ctx.fillRect(0, y, w, 1)
  const size = Math.max(12, Math.round(Math.min(w / 32, h / 26)))
  ctx.font = 'bold ' + size + 'px monospace'
  ctx.fillStyle = '#f1f3eb'
  ctx.shadowColor = 'black'
  ctx.shadowBlur = 2
  ctx.shadowOffsetY = 1
  const seconds = (2 * 3600 + 17 * 60 + 38 + Math.floor(time)) % 86400
  const pair = (n) => ('0' + (Math.floor(n) % 100)).slice(-2)
  const clock = pair(seconds / 3600) + ':' + pair((seconds / 60) % 60) + ':' + pair(seconds % 60)
  ctx.fillText('CAM 04', size, h - size)
  ctx.textAlign = 'right'
  ctx.fillText(clock, w - size, h - size)
  ctx.textAlign = 'left'
  ctx.shadowBlur = ctx.shadowOffsetY = 0
}

function draw(ms) {
  const ratio = innerWidth / innerHeight
  const w = Math.round(Math.min(768, 720 * ratio))
  const h = Math.round(w / ratio)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const scale = Math.max(w / 1672, h / 941)
  // Keep the nearest pump in view on tall screens.
  const left = Math.min(1672 - w / scale, Math.max(0, 520 - (w / scale) * 0.28))
  ctx.save()
  ctx.scale(scale, scale)
  ctx.translate(-left, (h / scale - 941) * 0.42)
  ctx.drawImage(photo, 0, 0, 1672, 941)
  traffic(ms / 1000)
  weather(ms / 1000)
  ctx.restore()
  overlay(w, h, ms / 1000)
  schedule(draw)
}
photo.onload = () => schedule(draw)
photo.onerror = () => {
  document.querySelector('#message').textContent =
    'The camera image could not load. Try refreshing.'
}
photo.src = 'scenes/forecourt.jpg'
