import { isPaused, schedule } from './clock.js'
import {
  rows as defaultRows,
  pathShape,
  fillShape,
  ellipse as drawEllipse,
} from './tank-drawing.js'
import { local } from '../collection.js'
const cv = document.getElementById('scene'),
  mainCtx = cv.getContext('2d')
cv.style.imageRendering = 'pixelated'
let ctx = mainCtx // current drawing target (swapped while the camera tips over)
const bufA = document.createElement('canvas'),
  bufB = document.createElement('canvas')
let ROWS = defaultRows // pixel rows on screen: raise for finer pixels, lower for chunkier
let W, H, PX, S
function resize() {
  PX = Math.max(2, Math.round(innerHeight / ROWS))
  W = Math.ceil(innerWidth / PX)
  H = Math.ceil(innerHeight / PX)
  S = H / 110 // scale vs. the original 110-row design
  cv.width = W
  cv.height = H
  cv.style.width = W * PX + 'px'
  cv.style.height = H * PX + 'px'
}
addEventListener('resize', resize)
resize()

const TAU = Math.PI * 2
// Seeded hash: same inputs always give the same number in [0, 1)
function rnd(a, b = 0, c = 0, d = 0) {
  let h = 2166136261 ^ a
  h = Math.imul(h ^ b, 16777619)
  h = Math.imul(h ^ c, 16777619)
  h = Math.imul(h ^ d, 16777619)
  h ^= h >>> 15
  h = Math.imul(h, 2246822507)
  h ^= h >>> 13
  h = Math.imul(h, 3266489909)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}
const rect = (x, y, w, h) =>
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
const COLS = [
  { b: '#ff7ac6', l: '#ffc7e8', d: '#b8397f' },
  { b: '#5de1ff', l: '#bdf5ff', d: '#278fb5' },
  { b: '#b58cff', l: '#e2d2ff', d: '#7049c9' },
  { b: '#ffb15e', l: '#ffdfb4', d: '#cf7418' },
  { b: '#7dffb2', l: '#cdffe3', d: '#2fa862' },
]

// ---------- Scenery ----------
function background(t, boost = 0) {
  const drift = Math.sin(t / 700) * 18 + Math.sin(t / 230) * 6 // water color slowly shifts
  for (let y = 0; y < H; y++) {
    const k = y / H
    ctx.fillStyle = `hsl(${205 + drift + k * 30},${70 - k * 15}%,${34 - k * 28}%)`
    ctx.fillRect(0, y, W, 1)
  }
  ctx.fillStyle = '#fff' // light rays
  for (let i = 0; i < 9; i++) {
    const x0 = rnd(i, 1) * W + Math.sin(t / 25 + i * 2) * 10 * S,
      w = (3 + rnd(i, 2) * 5) * S
    const strength =
        (0.07 + 0.035 * Math.sin(t / 9 + i)) *
        (1 + 2.5 * boost) *
        (i < 5 ? 1 : sm(0, 1, boost * 4 - (i - 5))),
      reach = H * 0.9
    for (let y = 0; y < reach; y++) {
      // fade out smoothly with depth
      ctx.globalAlpha = strength * Math.pow(1 - y / reach, 1.8)
      ctx.fillRect(Math.round(x0 + y * 0.3), y, Math.round(w + y * 0.05), 1)
    }
  }
  if (boost > 0) {
    // warm light from above
    ctx.fillStyle = '#fff3c4'
    for (let y = 0; y < H * 0.7; y++) {
      ctx.globalAlpha = 0.14 * boost * (1 - y / (H * 0.7))
      ctx.fillRect(0, y, W, 1)
    }
  }
  ctx.globalAlpha = 1
}
function snow(t) {
  ctx.fillStyle = '#cfe9ff'
  for (let i = 0; i < 90; i++) {
    const sp = (0.8 + rnd(i, 3) * 1.6) * S
    const y = (rnd(i, 4) * H + t * sp) % H
    const x = (((rnd(i, 5) * W + Math.sin(t * 0.3 + i) * 5 * S) % W) + W) % W
    const z = rnd(i, 6) > 0.7 ? Math.round(S) : Math.max(1, Math.round(S / 2))
    ctx.globalAlpha = 0.15 + 0.3 * rnd(i, 6)
    rect(x, y, z, z)
  }
  ctx.globalAlpha = 1
}
const sandH = (x) => Math.round((4 + Math.sin((x * 0.13) / S) * 1.5 + Math.sin((x * 0.41) / S)) * S)
function seafloor(t) {
  const sw = Math.max(2, Math.round(S * 1.5))
  for (let i = 0; i < 9; i++) {
    // swaying seaweed
    const bx = Math.round(rnd(i, 7) * W),
      root = H - sandH(bx) + 1,
      len = Math.round((10 + rnd(i, 8) * 16) * S)
    ctx.fillStyle = i % 2 ? '#1f6b4a' : '#2e8a5a'
    for (let j = 0; j < len; j++)
      rect(bx + Math.sin(t * 0.9 + i + (j * 0.25) / S) * j * 0.12, root - j, sw, 1)
  }
  // Bury the bases behind the sand so the contour meets each rock.
  ctx.fillStyle = '#2b3a4a'
  for (let i = 0; i < 4; i++) {
    const radius = Math.max(1, Math.round((2.5 + rnd(i, 10) * 3.5) * S))
    const center = Math.round(rnd(i, 9) * W) + radius
    const base = H - sandH(center)
    for (let dx = -radius; dx <= radius; dx++) {
      const rise = Math.round(0.7 * Math.sqrt(radius * radius - dx * dx))
      rect(center + dx, base - rise, 1, H - base + rise)
    }
  }
  for (let x = 0; x < W; x++) {
    // sand
    const h = sandH(x)
    ctx.fillStyle = '#4d4636'
    rect(x, H - h, 1, h)
    ctx.fillStyle = '#8f8161'
    rect(x, H - h, 1, Math.max(1, Math.round(S / 2)))
  }
}

// ---------- Jellyfish ----------
function jelly(cx, cy, rx, col, t, ph, a, glow) {
  cx = Math.round(cx)
  cy = Math.round(cy)
  const c = 0.5 + 0.5 * Math.sin(ph) // bell contraction 0..1
  const w = rx * (1 - 0.2 * c),
    h = rx * (0.75 + 0.2 * c),
    aw = Math.max(2, Math.round(S * 1.5))
  if (glow > 0) {
    // soft glow halo
    ctx.fillStyle = col.l
    for (let layer = 1; layer <= 4; layer++) {
      const pad = layer * 1.8 * S
      ctx.globalAlpha = a * 0.03 * glow
      for (let dy = -Math.floor(h + pad); dy <= pad; dy++) {
        const u = dy / (dy > 0 ? pad : h + pad)
        const hw = Math.round((w + pad) * Math.sqrt(1 - u * u))
        rect(cx - hw, cy + dy, hw * 2 + 1, 1)
      }
    }
  }
  const n = 6 + Math.floor(rx / (3 * S)),
    len = Math.round(rx * 1.5 + 4 * S)
  ctx.fillStyle = col.b // tentacles
  for (let k = 0; k < n; k++) {
    // Each tentacle starts pinned inside the bell and sways more the further it is from the root.
    // Every row is joined to the previous one with a horizontal run, so the line never breaks.
    const tx = cx - w * 0.8 + k * ((w * 1.6) / (n - 1)),
      maxAmp = rx * 0.3
    let prev = Math.round(tx)
    for (let i = 0; i <= len; i++) {
      const f = i / len,
        x = Math.round(tx + Math.sin(t * 1.6 - (i * 0.3) / S + k * 1.3) * maxAmp * f)
      ctx.globalAlpha = a * (0.75 * (1 - f) + 0.1)
      rect(Math.min(prev, x), cy + i, Math.abs(x - prev) + 1, 1)
      prev = x
    }
  }
  ctx.fillStyle = col.l // oral arms
  for (let k = 0; k < 2; k++)
    for (let i = 0; i < len * 0.7; i++) {
      const f = i / (len * 0.7)
      ctx.globalAlpha = a * 0.6 * (1 - i / len)
      rect(
        cx - 2 * S + k * 3 * S + Math.sin(t * 1.3 - (i * 0.4) / S + k * 2) * 1.2 * S * f,
        cy + i,
        aw,
        1,
      )
    }
  for (let dy = -Math.round(h); dy <= 0; dy++) {
    // bell
    const u = Math.max(-1, dy / h),
      hw = Math.round(w * Math.sqrt(1 - u * u)),
      y = cy + dy
    ctx.globalAlpha = a * 0.82
    ctx.fillStyle = col.b
    rect(cx - hw, y, hw * 2 + 1, 1)
    if (dy < -h * 0.25 && hw > 2) {
      const iw = Math.round(hw * 0.55)
      ctx.globalAlpha = a * 0.55
      ctx.fillStyle = col.l
      rect(cx - iw, y, iw * 2 + 1, 1)
    }
    ctx.globalAlpha = a
    ctx.fillStyle = col.d
    rect(cx - hw, y, 1, 1)
    rect(cx + hw, y, 1, 1)
  }
  ctx.globalAlpha = a
  ctx.fillStyle = col.d // scalloped rim
  for (let x = -Math.round(w); x <= Math.round(w); x += Math.max(2, Math.round(S)))
    rect(cx + x, cy + 1, 1, 1)
  ctx.globalAlpha = 1
}

// Each lane sends one jelly across the tank per "epoch"; its color, size, height, direction
// and pulse speed come from the seed, and some epochs are empty.
const LANES = [
  { P: 170, s: 0.55, a: 0.4 },
  { P: 230, s: 0.6, a: 0.45 },
  { P: 200, s: 0.75, a: 0.55 },
  { P: 260, s: 0.85, a: 0.7 },
  { P: 190, s: 1, a: 0.8 },
  { P: 240, s: 1.15, a: 0.9 },
  { P: 210, s: 1.3, a: 1 },
]
function lane(t, i, glow) {
  const L = LANES[i],
    T = t + rnd(i, 11) * L.P,
    e = Math.floor(T / L.P),
    p = (T % L.P) / L.P
  if (rnd(i, e, 0) < 0.2) return
  const dir = rnd(i, e, 1) < 0.5 ? 1 : -1,
    rx = Math.round(8 * L.s * (0.8 + 0.5 * rnd(i, e, 2)) * S)
  const x = (dir > 0 ? -0.12 + 1.24 * p : 1.12 - 1.24 * p) * W + Math.sin(t / (8 + i) + e) * 3 * S
  const per = 2.2 + rnd(i, e, 4) * 1.4,
    ph = (t / per) * TAU + rnd(i, e, 5) * TAU
  const y =
    H * (0.12 + 0.5 * rnd(i, e, 3)) +
    Math.sin(ph + 1.4) * rx * 0.35 +
    Math.sin(t / 31 + i * 2) * 5 * S
  jelly(x, y, rx, COLS[Math.floor(rnd(i, e, 6) * COLS.length)], t, ph, L.a, glow)
}

// ---------- Periodic events: at most one per 90s slot, timed and chosen by seed ----------
const SLOT = 90,
  DUR = {
    fish: 28,
    whale: 55,
    bubbles: 40,
    glow: 40,
    swarm: 45,
    turtle: 50,
    manta: 45,
    crab: 40,
    giant: 60,
    sunbeams: 35,
    squid: 22,
    angler: 50,
    eel: 35,
    puffer: 45,
    bottle: 60,
    nessie: 80,
    seahorse: 50,
    octopus: 45,
    shark: 30,
    dolphins: 35,
    clowns: 40,
    lanterns: 40,
    barracuda: 45,
    sunfish: 55,
    hammerhead: 35,
    hermit: 50,
  }
// [event, weight]: higher weight = more common. The giant jelly is the rare one.
const EVENTS = [
  ['fish', 16],
  ['whale', 10],
  ['bubbles', 12],
  ['glow', 12],
  ['swarm', 8],
  ['turtle', 12],
  ['manta', 8],
  ['crab', 10],
  ['giant', 4],
  ['sunbeams', 8],
  ['squid', 8],
  ['angler', 8],
  ['eel', 8],
  ['puffer', 8],
  ['bottle', 6],
  ['nessie', 3],
  ['seahorse', 6],
  ['octopus', 6],
  ['shark', 6],
  ['dolphins', 6],
  ['clowns', 6],
  ['lanterns', 6],
  ['barracuda', 5],
  ['sunfish', 5],
  ['hammerhead', 4],
  ['hermit', 6],
]
// Keep these in the admin panel while their artwork is under review.
const manualOnly = [
  'nessie',
  'seahorse',
  'octopus',
  'shark',
  'dolphins',
  'clowns',
  'lanterns',
  'barracuda',
  'sunfish',
  'hammerhead',
]
const rotation = EVENTS.filter(([name]) => manualOnly.indexOf(name) === -1)
const EVENT_TOTAL = rotation.reduce((n, e) => n + e[1], 0)
function currentEvent(t) {
  const s = Math.floor(t / SLOT)
  if (rnd(s, 70) >= 0.62) return null
  let r = rnd(s, 71) * EVENT_TOTAL,
    type = rotation[0][0]
  for (const [name, wt] of rotation) {
    if ((r -= wt) < 0) {
      type = name
      break
    }
  }
  const start = s * SLOT + rnd(s, 72) * (SLOT - DUR[type])
  if (t < start || t > start + DUR[type]) return null
  return { type, s, start, ep: (t - start) / DUR[type] }
}
const sweep = (dir, ep, m) => (dir > 0 ? -m + (1 + 2 * m) * ep : 1 + m - (1 + 2 * m) * ep) * W

// Small schooling fish share a tapered silhouette and a forked, beating tail.
function minnow(x, y, dir, size, phase, back, belly) {
  const scale = size / 2
  ctx.save()
  ctx.translate(Math.round(x), Math.round(y))
  ctx.scale(dir, 1)
  const tail = scale * (1.55 + 0.4 * Math.sin(phase))
  for (let i = -Math.round(3 * scale); i <= Math.round(3 * scale); i++) {
    const u = i / (3 * scale)
    const h = Math.max(
      1,
      Math.round(1.35 * scale * Math.sqrt(Math.max(0, 1 - u * u)) * (1 + u * 0.35)),
    )
    ctx.fillStyle = back
    rect(i, -h, 1, h)
    ctx.fillStyle = belly
    rect(i, 0, 1, h)
  }
  ctx.fillStyle = back
  for (let i = 0; i < tail; i++) {
    const a = Math.round(i * 0.9)
    const w = Math.max(1, Math.round(scale * 0.65))
    rect(-Math.round(3 * scale) - i, -a, w, w)
    rect(-Math.round(3 * scale) - i, a, w, w)
  }
  ctx.fillStyle = '#10283c'
  rect(1.6 * scale, -scale * 0.7, Math.max(1, scale), Math.max(1, scale))
  ctx.restore()
}
function fish(t, ev) {
  const dir = edir(ev),
    y0 = H * (0.25 + 0.4 * rnd(ev.s, 74))
  const center = sweep(dir, ev.ep, (32 * S) / W)
  for (let i = 0; i < 15; i++) {
    const rank = Math.ceil(i / 2),
      side = i % 2 ? 1 : -1
    const x = center + dir * (21 - rank * 6 + 2 * Math.sin(t * 0.65 + i)) * S
    const y =
      y0 +
      (side * rank * 2.7 + Math.sin(t * 1.6 + i) * 1.6 + 3 * Math.sin(t * 0.6 - rank * 0.4)) * S
    minnow(x, y, dir, S * (1.65 + 0.45 * rnd(ev.s, i)), t * 10 + i, '#75b8d3', '#d4ecff')
  }
}
function whale(t, ev) {
  // long dim silhouette far behind
  const dir = rnd(ev.s, 73) < 0.5 ? 1 : -1,
    L = Math.round(88 * S),
    Hm = 13 * S
  const x = sweep(dir, ev.ep, (L / 2 + 14 * S) / W),
    y0 = H * (0.3 + 0.25 * rnd(ev.s, 74)) + Math.sin(t * 0.4) * 2 * S
  // s runs 0 (nose) -> 1 (tail). Round head, widest at the shoulders, long taper to the tail stock;
  // a wave travels down the body so the tail sweeps further than the head.
  const thick = (s) =>
    Math.max(
      1.3 * S,
      s < 0.3
        ? Hm * Math.sqrt(1 - ((0.3 - s) / 0.3) ** 2)
        : Hm * Math.pow(1 - (s - 0.3) / 0.7, 1.1),
    )
  const off = (s) => Math.sin(t * 1.1 - s * 3.5) * 4 * S * Math.pow(s, 1.4)
  ctx.globalAlpha = 0.42
  for (let i = 0; i <= L; i++) {
    const s = i / L,
      T = thick(s),
      c = y0 + off(s),
      px = x + dir * (L / 2 - i)
    const top = T * 0.85 + Math.max(0, 1 - Math.abs(s - 0.63) / 0.035) * 3.5 * S // small dorsal fin
    const y1 = Math.round(c - top),
      y2 = Math.round(c + T * 0.6),
      y3 = Math.round(c + T * 1.1)
    ctx.fillStyle = '#04101e'
    rect(px, y1, 1, y2 - y1) // back and sides
    ctx.fillStyle = '#0a2038'
    rect(px, y2, 1, y3 - y2) // paler belly
    if (s > 0.02 && s < 0.26) {
      ctx.fillStyle = '#1d4f7a'
      rect(px, c + T * 0.3, 1, 1)
    } // mouth line
  }
  // Avoid repeatedly compositing translucent pixels along the flipper.
  ctx.fillStyle = '#04101e'
  for (let i = 0; i < 19 * S; i++) {
    const f = i / (19 * S)
    const s = 0.29 + i / L
    const base = y0 + off(s) + thick(s) * 1.1
    const edge = base + S * (7 + 2 * Math.sin(t * 1.1)) * f
    const width = S * 5 * Math.sqrt(1 - f)
    const top = Math.max(base, edge - width)
    rect(x + dir * (L / 2 - s * L), top, 1, edge - top)
  }
  const tx = x - dir * (L / 2),
    ty = y0 + off(1),
    fh = Math.round(7 * S),
    tilt = Math.sin(t * 1.1 - 3.5) * 0.6
  for (let j = -fh; j <= fh; j++)
    // tail flukes
    rect(
      tx - dir * Math.abs(j) * 0.5 + dir * j * tilt,
      ty + j,
      Math.round(2 + S * 2 * (1 - Math.abs(j) / fh)),
      1,
    )
  ctx.globalAlpha = 1
}
function bubbles(t, ev) {
  const bx = W * (0.15 + 0.7 * rnd(ev.s, 74)),
    el = t - ev.start,
    tint = '#a2e7fa'
  for (let j = 0; j < 22; j++) {
    const age = el - j * 0.9,
      y = H - 4 * S - age * 6 * S
    if (age < 0 || y < -3 * S) continue
    const x = bx + Math.sin(age * 1.7 + j) * 3 * S + (rnd(ev.s, 80 + j) - 0.5) * age * 0.6 * S
    const fade = sm(0, 0.6, age)
    const r = Math.max(1, Math.round((0.6 + rnd(ev.s, j) * 1.25) * S))
    ctx.fillStyle = tint
    ctx.globalAlpha = fade * 0.12
    fillDisc(x, y, r)
    ctx.globalAlpha = fade * 0.55
    for (let i = -r; i <= r; i++) {
      const h = Math.round(Math.sqrt(r * r - i * i))
      for (const sign of [-1, 1]) {
        rect(x + i, y + sign * h, 1, 1)
        rect(x + sign * h, y + i, 1, 1)
      }
    }
    ctx.globalAlpha = fade * 0.95
    ctx.fillStyle = '#e6ffff'
    rect(x - r * 0.5, y - r * 0.65, Math.max(1, r * 0.8), 1)
  }
  ctx.globalAlpha = 1
}
function swarm(t, ev, glow) {
  // small jellies rise together
  for (let i = 0; i < 11; i++) {
    const p = ev.ep * 1.25 - i * 0.025
    if (p <= 0 || p >= 1) continue
    const x = W * (0.1 + 0.8 * rnd(ev.s, 100 + i)) + Math.sin(t / 3 + i) * 6 * S
    jelly(
      x,
      H + 14 * S - p * (H + 36 * S),
      Math.round((3 + Math.floor(rnd(ev.s, 120 + i) * 3)) * S),
      COLS[i % COLS.length],
      t,
      (t / 1.2) * TAU + i,
      0.85,
      glow,
    )
  }
}
function turtle(t, ev) {
  // sea turtle paddling across
  const dir = rnd(ev.s, 73) < 0.5 ? 1 : -1,
    x = sweep(dir, ev.ep, (13 * S) / W)
  const y = H * (0.22 + 0.4 * rnd(ev.s, 74)) + Math.sin(t * 0.7) * 3 * S
  const rx = Math.round(8 * S),
    ry = Math.round(4.5 * S),
    q = Math.max(1, Math.round(S / 2))
  const fl = Math.sin(t * 2.2),
    h2 = Math.round(2 * S),
    h3 = Math.round(3 * S),
    skin = '#8fbf7a'
  ctx.fillStyle = skin
  for (let i = 0; i < 4 * S; i++)
    rect(x - dir * (rx * 0.6 + i * 0.6), y + S * 0.5 + i * 0.5 + fl * i * 0.1, h2 - q, h2 - q) // back flipper
  rect(x - dir * (rx + S), y, Math.round(S * 1.5), q * 2) // tail
  for (let dy = -ry; dy <= Math.round(S); dy++) {
    // shell + belly
    const u = Math.max(-1, dy / ry),
      hw = dy > 0 ? Math.round(rx * 0.85) : Math.round(rx * Math.sqrt(1 - u * u))
    ctx.fillStyle = dy > 0 ? '#cfc08a' : '#3f8f5a'
    rect(x - hw, y + dy, hw * 2 + 1, 1)
  }
  ctx.fillStyle = '#2c6a42'
  for (let k = -1; k <= 1; k++)
    rect(x + k * 3 * S, y - Math.round(ry * 0.85), q, Math.round(ry * 0.8))
  ctx.fillStyle = '#5bb178'
  rect(x - Math.round(rx * 0.5), y - ry + q, Math.round(rx), q)
  const hx = x + dir * (rx - S) // head
  ctx.fillStyle = skin
  rect(dir > 0 ? hx : hx - h3, y - S, h3, h2)
  ctx.fillStyle = '#16181b'
  rect(dir > 0 ? hx + h2 : hx - h2 - q, y - S, q, q)
  ctx.fillStyle = skin // flapping front flipper
  for (let i = 0; i < 6 * S; i++)
    rect(x + dir * rx * 0.45 - dir * i * 0.6, y + i * 0.3 - fl * i * 0.45, q * 2, q * 2)
}
function manta(t, ev) {
  // manta ray seen from below: pale belly, swept wings, head fins, whip tail
  const dir = rnd(ev.s, 73) < 0.5 ? 1 : -1,
    Lb = Math.round(28 * S),
    span = Math.round(56 * S),
    half = span / 2,
    q = Math.max(1, Math.round(S / 2))
  const x = sweep(dir, ev.ep, (Lb / 2 + 30 * S) / W),
    y = H * (0.31 + 0.2 * rnd(ev.s, 74)) + Math.sin(t * 0.5) * 3 * S,
    ph = t * 1.3
  const px = (u, shift = 0) => x + dir * (Lb / 2 - u * Lb) - dir * shift // u: 0 = nose, 1 = tail base; shift pushes backward
  const shiftAt = (a) => Math.sin(ph - a * 2.2) * 7 * S * Math.pow(a, 1.5) + a * 6 * S // wing tips lag behind as the wings beat
  for (let j = -Math.round(half); j <= Math.round(half); j++) {
    // one scanline per row across the wingspan
    const a = Math.abs(j) / half,
      sh = shiftAt(a)
    const x1 = px(0.58 * Math.pow(a, 1.1), sh),
      x2 = px(1 - 0.42 * a - 0.1 * Math.sin(a * Math.PI), sh),
      left = Math.min(x1, x2),
      w = Math.abs(x2 - x1)
    ctx.fillStyle = a > 0.78 ? '#3f5a72' : a < 0.3 ? '#8fadc2' : '#7a98b0'
    rect(left, y + j, w + 1, 1)
    ctx.fillStyle = '#16293f'
    rect(x1 - (dir > 0 ? q * 2 - 1 : 0), y + j, q * 2, 1)
    rect(x2, y + j, q, 1) // dark leading and trailing edges
  }
  const nose = px(0)
  ctx.fillStyle = '#1d3550'
  for (const sd of [-1, 1])
    for (let k = 0; k < 3 * S; k++)
      // cephalic fins curling forward
      rect(nose + dir * k, y + sd * (half * 0.1 + k * 0.35), q * 2, q)
  ctx.fillStyle = '#2a3f56'
  rect(
    Math.min(px(0.01), px(0.07)),
    y - half * 0.1,
    Math.round(0.06 * Lb) + 1,
    Math.round(half * 0.2),
  ) // mouth
  ctx.fillStyle = '#4a6882'
  for (const sd of [-1, 1])
    for (let k = 0; k < 5; k++)
      // gill slits
      rect(
        Math.min(
          px(0.42 - k * 0.01, shiftAt(0.12 + k * 0.045)),
          px(0.32 - k * 0.01, shiftAt(0.12 + k * 0.045)),
        ),
        y + sd * (0.12 + k * 0.045) * half,
        Math.round(Lb * 0.1),
        1,
      )
  ctx.fillStyle = '#58768f'
  for (let k = 0; k < 8; k++) {
    const a = 0.08 + 0.25 * rnd(ev.s, 200 + k),
      sd = k % 2 ? 1 : -1
    rect(px(0.45 + 0.3 * rnd(ev.s, 210 + k), shiftAt(a)), y + sd * a * half, q * 2, q * 2)
  } // belly spots
  ctx.fillStyle = '#1d3550'
  for (let i = 0; i < 28 * S; i++)
    rect(px(1) - dir * i, y + Math.sin(t * 1.5 - (i * 0.12) / S) * 2 * S * (i / (28 * S)), q, q) // tail
}
function giant(t, ev, glow) {
  // rare: an enormous pale jelly drifts through the background
  const dir = rnd(ev.s, 73) < 0.5 ? 1 : -1,
    x = sweep(dir, ev.ep, (40 * S) / W),
    y = H * (0.33 + 0.09 * rnd(ev.s, 74)) + Math.sin(t * 0.3) * 4 * S
  jelly(
    x,
    y,
    Math.round(30 * S),
    COLS[Math.floor(rnd(ev.s, 75) * COLS.length)],
    t,
    (t / 4.5) * TAU,
    0.45,
    0.8 + glow,
  )
}
const oval = (cx, cy, rx, ry, color) => {
  ctx.fillStyle = color
  ctx.beginPath()
  drawEllipse(ctx, cx, cy, rx, ry)
  ctx.fill()
}
const limb = (ax, ay, bx, by, width, color) => {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(ax, ay)
  ctx.lineTo(bx, by)
  ctx.stroke()
}
const crabClaw = pathShape(
  'M0 .9 C-1.4 .6 -1.45 -1.1 -.35 -1.6 Q-.8 -.5 0 -.2 Q.9 -.9 .65 -1.8 C1.9 -.7 1.4 .8 0 .9',
)
function crab(t, ev) {
  const dir = edir(ev),
    x = sweep(dir, ev.ep + Math.sin(ev.ep * TAU * 10) * 0.003, (10 * S) / W)
  const floorAt = (offset) => H - sandH(Math.round(x + offset * S))
  const y = Math.min(floorAt(-3), floorAt(0), floorAt(3)) - 1.6 * S
  const red = '#bf3929',
    coral = '#f35c32',
    light = '#ffaf65'
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(S, S)
  ctx.lineCap = 'round'
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.scale(side, 1)
    for (let i = 0; i < 3; i++) {
      const step = t * 9 + i * 2.1 + side * 1.57
      const knee = 2 + i * 1.45
      const foot = knee + 0.45 + 0.38 * Math.sin(step)
      const end = (floorAt(side * foot) - y) / S - 0.55 * Math.max(0, Math.cos(step))
      limb(knee - 1, -0.6, knee, 0, 0.75, coral)
      limb(knee, 0, foot, end - 0.2, 0.52, red)
      limb(foot, end - 0.2, foot + 0.35, end - 0.2, 0.35, light)
    }
    // Raise each claw independently and close its inner finger.
    const wave = Math.sin(t * 4 + side)
    limb(3, -1, 5, -1.5, 1, red)
    limb(5, -1.5, 6, -3.3 - 0.35 * wave, 0.9, coral)
    ctx.translate(6, -3.6 - 0.35 * wave)
    ctx.fillStyle = coral
    fillShape(ctx, crabClaw)
    limb(-0.85, -0.6, -0.45 + 0.55 * wave, -1.4, 0.48, light)
    oval(0.83, -0.35, 0.23, 0.42, light)
    ctx.restore()
  }
  oval(0, -0.88, 4.5, 1.55, red)
  oval(0, -1.28, 4.35, 1.45, coral)
  oval(0, -2, 2.8, 0.58, '#fa8450')
  limb(-0.65, -0.8, 0.65, -0.8, 0.32, '#872633')
  for (const side of [-1, 1]) {
    oval(3 * side, -1.45, 0.44, 0.25, light)
    const eye = 1.65 * side
    limb(eye * 0.8, -2, eye, -3.45, 0.7, coral)
    oval(eye, -3.45, 0.8, 0.85, '#fff3ce')
    oval(eye + dir * 0.18, -3.38, 0.46, 0.55, '#181930')
    oval(eye + dir * 0.1, -3.62, 0.15, 0.15, '#fff')
  }
  ctx.restore()
}
const squidMantle = pathShape('M-6 -3.3 Q2 -4.6 10.5 0 Q2 4.6 -6 3.3 Q-5 0 -6 -3.3')
function squid(t, ev) {
  // Eight jets per crossing. The speed factor 1 + 0.75*cos(phase) stays positive.
  const dir = edir(ev)
  const cycle = 8 * TAU
  const phase = ev.ep * cycle
  const progress = ev.ep + (0.75 * Math.sin(phase)) / cycle
  const x = sweep(dir, progress, (30 * S) / W)
  const y = H * (0.2 + 0.4 * rnd(ev.s, 74)) + Math.sin(t * 1.1) * 2 * S
  const squeeze = (1 + Math.sin(phase)) / 2
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(dir * S, S)
  ctx.lineCap = 'round'

  // Two long, club-tipped tentacles behind the shorter, tapering arms.
  for (const side of [-1, 1]) {
    const tip = side * (2.7 + Math.sin(phase - 1) * 0.8) + Math.sin(t * 2 + side)
    const end = -25 + side + 0.7 * Math.sin(phase - 2)
    ctx.strokeStyle = '#f2a4b6'
    ctx.lineWidth = 0.43
    ctx.beginPath()
    ctx.moveTo(-9, side)
    ctx.bezierCurveTo(-15, side * 0.5, -19, tip + side * 1.2, end, tip)
    ctx.stroke()
    limb(end, tip, end - 1.5, tip - side * 0.4, 0.9, '#ffbaca')
  }
  for (let i = 0; i < 8; i++) {
    const spread = (i - 3.5) / 3.5
    const length = 8 + 2 * Math.cos(i * 2.6)
    const wave = t * 2.5 + i * 0.45
    const tip = spread * (4.4 - 0.9 * squeeze) + Math.sin(wave - 2) * 0.8
    ctx.fillStyle = i % 2 ? '#ffbfca' : '#db829d'
    ctx.beginPath()
    ctx.moveTo(-9, spread * 1.9 - 0.55)
    const bend = spread * 3 + Math.sin(wave) * 0.65
    ctx.quadraticCurveTo(-14, bend - 0.5, -9 - length, tip)
    ctx.quadraticCurveTo(-14, bend + 0.5, -9, spread * 1.9 + 0.55)
    ctx.fill()
  }
  oval(-7.7, 0, 3, 2.6, '#ef9db0')
  ctx.save()
  ctx.scale(1, 1 - 0.18 * squeeze)
  for (const side of [-1, 1]) {
    const fin = side * (4.7 + Math.sin(phase + 0.8) * 0.65)
    ctx.fillStyle = '#d97697'
    ctx.beginPath()
    ctx.moveTo(2, 0)
    ctx.quadraticCurveTo(4, fin, 6, fin)
    ctx.quadraticCurveTo(8, fin, 10.5, 0)
    ctx.fill()
  }
  ctx.fillStyle = '#f0acc0'
  fillShape(ctx, squidMantle)
  oval(-0.8, -1.35, 4.2, 0.5, '#ffdae0')
  for (let i = 0; i < 5; i++) oval(-4 + i * 2, 0.7, 0.34, 0.26, '#d87896')
  ctx.restore()
  oval(-8, -0.3, 1.35, 1.35, '#ffe3cf')
  oval(-8.2, -0.3, 0.9, 0.95, '#201832')
  oval(-8.4, -0.65, 0.29, 0.29, '#fff')
  ctx.restore()
}
// Side profile in tank units, mirrored for the return journey.
const anglerBody = pathShape(
  'M-10 -1 Q-6 -2 -4 -5 C0 -9 6 -7 8 -3 L9 -2 L10 2 Q8 8 1 7 C-5 7 -5 2 -10 1 Z',
)
const anglerBack = pathShape('M-9 -1 Q-6 -2 -4 -5 C0 -9 6 -7 8 -3 Q3 -6 -1 -3 Q-4 -1 -9 -1')
const anglerMouth = pathShape('M1 1 Q5 1 9 -2 L10 2 Q7 5 1 1')
const anglerTeeth = pathShape(
  'M3 0.8 L4.1 0.4 L4.2 2 Z M5 0.2 L6 -0.3 L6 1.8 Z M7 -0.8 L8 -1.4 L7.8 1 Z M4.3 2.5 L5 1.4 L5.4 2.8 Z M6.2 2.9 L6.9 0.9 L7.4 2.7 Z M8.2 2.6 L9 0 L9.5 2 Z',
)
const anglerTail = pathShape('M-8 0 Q-12 -1 -15 -4 Q-13 -1 -15 0 Q-13 1 -15 4 Q-12 1 -8 0')
const anglerFin = pathShape('M0 0 Q-3 -1 -5 2 Q-4 5 -1 3 Z')
function angler(t, ev) {
  const dir = edir(ev)
  const x = sweep(dir, ev.ep, (25 * S) / W)
  const y = H * (0.55 + 0.2 * rnd(ev.s, 74)) + Math.sin(t * 0.8) * 2 * S
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(dir * S, S)
  ctx.lineCap = 'round'
  const paint = (shape, color) => {
    ctx.fillStyle = color
    fillShape(ctx, shape)
  }
  // A narrow tail stock and a folding fan.
  ctx.save()
  ctx.translate(-8, 0)
  ctx.rotate(Math.sin(t * 2.7) * 0.2)
  ctx.scale(1, 0.8 + 0.18 * Math.sin(t * 2.7 - 1))
  ctx.translate(8, 0)
  paint(anglerTail, '#685788')
  for (const dy of [-1.8, 0, 1.8]) limb(-10, 0, -13.6, dy, 0.38, '#9985b2')
  ctx.restore()
  paint(anglerBody, '#302451')
  paint(anglerBack, '#67548c')
  limb(-1.8, -5.6, 1.4, -6.4, 0.55, '#9b91c2')
  for (let i = 0; i < 5; i++) oval(-7 + i * 1.45, -0.2 - 0.5 * Math.sin(i), 0.33, 0.33, '#82c6c6')
  ctx.save()
  ctx.translate(-0.7, 1)
  ctx.rotate(0.26 * Math.sin(t * 2))
  paint(anglerFin, '#564379')
  limb(-1, 0.6, -4, 2, 0.36, '#9985b2')
  ctx.restore()
  paint(anglerMouth, '#100e24')
  paint(anglerTeeth, '#ffe6c8')
  oval(3.6, -2.65, 1.95, 1.95, '#201733')
  oval(3.6, -2.65, 1.48, 1.48, '#ffc274')
  oval(3.95, -2.8, 1.03, 1.03, '#100e24')
  oval(4.25, -3.25, 0.4, 0.4, '#fffbe4')

  // The light and the tip of the stalk drift together.
  const lx = 12 + Math.sin(t * 1.1) * 0.8,
    ly = -9 + Math.sin(t * 1.7) * 1.1
  ctx.beginPath()
  ctx.moveTo(1.4, -6.3)
  ctx.bezierCurveTo(2, -16, lx - 1, -17, lx, ly)
  ctx.strokeStyle = '#97a1c7'
  ctx.lineWidth = 0.54
  ctx.stroke()
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.4)
  const radius = 8 + 3 * pulse
  const halo = ctx.createRadialGradient(lx, ly, 0, lx, ly, radius)
  halo.addColorStop(0, '#fffed7')
  halo.addColorStop(0.18, 'rgba(173,255,218,0.667)')
  halo.addColorStop(0.46, 'rgba(77,236,215,0.251)')
  halo.addColorStop(1, 'rgba(36,202,208,0)')
  oval(lx, ly, radius, radius, halo)
  oval(lx, ly, 1.32 + 0.28 * pulse, 1.6 + 0.28 * pulse, '#ffffdf')
  ctx.restore()
}
function eel(t, ev) {
  // long sinuous eel
  const dir = rnd(ev.s, 73) < 0.5 ? 1 : -1,
    L = Math.round(60 * S),
    q = Math.max(1, Math.round(S / 2))
  const x = sweep(dir, ev.ep, (L / 2 + 6 * S) / W),
    y0 = H * (0.35 + 0.35 * rnd(ev.s, 74))
  const cy = (f) => y0 + Math.sin(t * 3 - f * 7) * 3.2 * S * (0.4 + 0.6 * f)
  for (let i = 0; i <= L; i++) {
    const f = i / L,
      c = cy(f),
      T = Math.max(q, 2.2 * S * (f < 0.1 ? Math.sqrt(f / 0.1) : 1 - (0.75 * (f - 0.1)) / 0.9)),
      px = x + dir * (L / 2 - i)
    ctx.fillStyle = '#4f8f5a'
    rect(px, c - T, 1, T * 2)
    ctx.fillStyle = '#b9dc98'
    rect(px, c + T * 0.3, 1, T * 0.7)
    ctx.fillStyle = '#2f6a3f'
    rect(px, c - T - q, 1, q)
  }
  const ex = x + dir * (L / 2 - 0.06 * L),
    ey = cy(0.06)
  ctx.fillStyle = '#fff'
  rect(ex, ey - q * 1.5, 2 * q, 2 * q)
  ctx.fillStyle = '#16181b'
  rect(ex + (dir > 0 ? q : 0), ey - q, q, q)
}
function puffer(t, ev) {
  // swims along, puffing up now and then
  const dir = rnd(ev.s, 73) < 0.5 ? 1 : -1,
    x = sweep(dir, ev.ep, (13 * S) / W),
    y = H * (0.25 + 0.4 * rnd(ev.s, 74)) + Math.sin(t * 0.9) * 2 * S
  const inf = Math.pow(Math.max(0, Math.sin(t * 0.9 + ev.s)), 3),
    r = (4 + 3.2 * inf) * S,
    q = Math.max(1, Math.round(S / 2))
  ctx.fillStyle = '#d9a441'
  for (let k = 0; k < 3 * S; k++)
    rect(x - dir * (r * 1.1 + k), y - k * 0.8 + Math.sin(t * 8) * k * 0.2, 1, k * 1.6 + 1) // tail
  for (let dy = -Math.round(r); dy <= Math.round(r); dy++) {
    const hw = Math.round(r * 1.1 * Math.sqrt(Math.max(0, 1 - (dy / r) ** 2)))
    ctx.fillStyle = dy > r * 0.3 ? '#f6e7b0' : '#e8c36a'
    rect(x - hw, y + dy, hw * 2 + 1, 1)
  }
  ctx.fillStyle = '#b98a2a'
  for (let k = 0; k < 6; k++)
    rect(x + (rnd(ev.s, k + 1) - 0.5) * r * 1.4, y - r * 0.5 + rnd(ev.s, k + 9) * r * 0.6, q, q)
  if (inf > 0.35) {
    // spikes
    ctx.fillStyle = '#fff2c2'
    for (let a = 0; a < 18; a++) {
      const an = (a / 18) * TAU,
        c = Math.cos(an),
        sn = Math.sin(an)
      const length = Math.ceil(1.8 * S * inf)
      for (let i = -1; i <= length; i++) {
        const w = Math.max(1, Math.round(S * (1 - i / length)))
        rect(x + c * (r * 1.1 + i) - w / 2, y + sn * (r + i) - w / 2, w, w)
      }
    }
  }
  ctx.fillStyle = '#fff'
  rect(x + dir * r * 0.55, y - r * 0.3, 2 * q, 2 * q)
  ctx.fillStyle = '#16181b'
  rect(x + dir * r * 0.55 + (dir > 0 ? q : 0), y - r * 0.3 + q, q, q)
  ctx.fillStyle = '#c98f2c'
  rect(x - dir * r * 0.1, y + r * 0.1 + Math.sin(t * 10) * q, Math.round(2 * S), Math.round(S)) // flapping fin
}
const BOTTLE = [
    '...kkk...',
    '...ggg...',
    '...gwg...',
    '...gwg...',
    '..ggwgg..',
    '.gwwwgwg.',
    '.gwpppwg.',
    '.gwpppwg.',
    '.gwpppwg.',
    '.gwpppwg.',
    '.gwpppwg.',
    '.gwwwwwg.',
    '..ggggg..',
  ],
  BPAL = { k: '#8b5a2b', g: '#7fd8c4', w: '#cffff2', p: '#f4e6b8' }
function bottle(t, ev) {
  // message in a bottle: tumbles down, settles on the sand, fades
  const x0 = W * (0.2 + 0.6 * rnd(ev.s, 74)),
    p = Math.min(1, ev.ep / 0.8),
    fade = 1 - sm(0.85, 1, ev.ep)
  const x = x0 + Math.sin(t * 0.5 + ev.s) * 8 * S * (1 - p * p),
    gy = H - sandH(Math.round(x)) - 4 * S,
    y = -8 * S + (gy + 8 * S) * p
  const ang = Math.sin(t * 0.8) * 0.7 * (1 - p ** 4) + 1.45 * p ** 4,
    cs = Math.cos(ang),
    sn = Math.sin(ang),
    cell = 1.2 * S
  ctx.globalAlpha = 0.9 * fade
  // Inverse-map the rotated sprite to keep the glass continuous as it tumbles.
  const extent = Math.ceil(cell * 8)
  for (let j = -extent; j <= extent; j++) {
    for (let i = -extent; i <= extent; i++) {
      const col = Math.round((i * cs + j * sn) / cell) + 4
      const row = Math.round((j * cs - i * sn) / cell) + 6
      const color = BPAL[BOTTLE[row]?.[col]]
      if (color) {
        ctx.fillStyle = color
        rect(x + i, y + j, 1, 1)
      }
    }
  }
  ctx.globalAlpha = 1
}
function glowFx(t, gl) {
  // darker water + plankton sparkle
  const z = Math.max(1, Math.round(S * 0.75))
  ctx.fillStyle = '#001028'
  ctx.globalAlpha = 0.14 * gl
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#9fffe8'
  for (let i = 0; i < 70; i++) {
    ctx.globalAlpha = Math.max(0, Math.sin(t * 1.5 + rnd(i, 90) * TAU)) * gl
    rect(rnd(i, 91) * W, rnd(i, 92) * H * 0.9, z, z)
  }
  ctx.globalAlpha = 1
}

// ---------- Ten more creatures ----------
const edir = (ev) => (rnd(ev.s, 73) < 0.5 ? 1 : -1)
function bitmap(rows, pal, cx, cy, cell, dir) {
  // draw a small pixel-art sprite (faces right; mirrored when dir < 0)
  const w = rows[0].length
  rows.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch === '.') return
      ctx.fillStyle = pal[ch]
      rect(
        cx + (dir > 0 ? i - w / 2 : w / 2 - i - 1) * cell,
        cy + (j - rows.length / 2) * cell,
        cell,
        cell,
      )
    }),
  )
}
// Streamlined body for sharks and dolphins. s runs 0 (nose) -> 1 (tail). Returns at(s) so fins can be attached anywhere along it.
function body(x, y, L, Hm, dir, t, o) {
  const thick = (s) =>
    Math.max(
      1.2 * S,
      s < o.peak
        ? Hm * Math.pow(1 - Math.pow((o.peak - s) / o.peak, o.nose), 1 / o.nose)
        : Hm * Math.pow(1 - (s - o.peak) / (1 - o.peak), o.taper),
    )
  const off = (s) => Math.sin(t * o.freq - s * 3.2) * o.amp * S * Math.pow(s, 1.3)
  for (let i = 0; i <= L; i++) {
    const s = i / L,
      T = thick(s),
      c = y + off(s),
      px = x + dir * (L / 2 - i)
    const a = Math.round(c - T * 0.9),
      m = Math.round(c + T * 0.25),
      b = Math.round(c + T * 0.9)
    ctx.fillStyle = o.back
    rect(px, a, 1, m - a)
    ctx.fillStyle = o.belly
    rect(px, m, 1, b - m)
  }
  return (s) => ({ x: x + dir * (L / 2 - s * L), c: y + off(s), T: thick(s) })
}

const SEAHORSE = [
  '...OO......',
  '..OooOO....',
  '.OoooooO...',
  '..oooEoo...',
  '.OoooooooOO',
  '..Oooo.....',
  '..Ooo......',
  '..Oooo.....',
  '..oooww....',
  '..ooowww...',
  '..ooowww...',
  '...ooow....',
  '....oo.....',
  '....oo.....',
  '..Ooo......',
  '.Oo...oo...',
  '.oo..o.o...',
  '..ooooo....',
]
function seahorse(t, ev) {
  // bobs upright as it drifts, back fin fluttering
  const dir = edir(ev),
    cell = Math.max(2, Math.round(S * 1.6)),
    x = sweep(dir, ev.ep, (6 * cell) / W),
    y = H * (0.25 + 0.35 * rnd(ev.s, 74)) + Math.sin(t * 0.9) * 6 * S
  bitmap(SEAHORSE, { O: '#c8641a', o: '#f0a030', E: '#16181b', w: '#ffd98a' }, x, y, cell, dir)
  ctx.fillStyle = '#ffd0a0'
  for (let j = 6; j < 11; j++)
    if (Math.sin(t * 14 - j * 0.9) > 0)
      rect(x + (dir > 0 ? -4.5 : 3.5) * cell, y + (j - 9) * cell, cell, cell)
}
function octopus(t, ev) {
  // pulses along, eight arms trailing, skin color drifting
  const dir = edir(ev),
    q = Math.max(1, Math.round(S / 2)),
    r = Math.round(7 * S),
    pulse = (Math.sin(t * 1.4) + 1) / 2
  const x = sweep(dir, ev.ep, (23 * S) / W),
    y = H * (0.25 + 0.35 * rnd(ev.s, 74)) + Math.sin(t * 1.4) * 4 * S - pulse * 2 * S
  const hue = 12 + 28 * Math.sin(t * 0.35 + ev.s),
    col = `hsl(${hue},62%,46%)`,
    lite = `hsl(${hue},68%,64%)`,
    dark = `hsl(${hue},60%,30%)`
  const len = Math.round(22 * S),
    by = y + Math.round(0.5 * r)
  for (let k = 0; k < 8; k++) {
    // arms: connected wavy lines that taper
    const bx = x - 0.9 * r + k * ((1.8 * r) / 7)
    let prev = Math.round(bx)
    for (let i = 0; i <= len; i++) {
      const f = i / len,
        xx = Math.round(
          bx +
            (k - 3.5) * f * 1.6 * S +
            Math.sin(t * 2.2 - (i * 0.22) / S + k * 0.9) * f * 4 * S -
            dir * f * f * 5 * S,
        )
      const w = Math.max(1, Math.round((1 - f * 0.85) * 2.4 * S))
      ctx.fillStyle = col
      rect(Math.min(prev, xx), by + i, Math.abs(xx - prev) + w, 1)
      if (i % 5 === 2 && f < 0.8) {
        ctx.fillStyle = lite
        rect(xx + w / 2, by + i, q, 1)
      }
      prev = xx
    }
  }
  const top = Math.round(r * (1.05 - 0.12 * pulse)),
    bot = Math.round(0.7 * r)
  for (let dy = -top; dy <= bot; dy++) {
    // mantle and head
    const u = dy < 0 ? dy / top : dy / bot,
      hw = Math.round(r * (1 + 0.1 * pulse) * Math.sqrt(Math.max(0, 1 - u * u)))
    ctx.fillStyle = dy < -r * 0.4 ? lite : dy > r * 0.3 ? dark : col
    rect(x - hw, y + dy, hw * 2 + 1, 1)
  }
  ctx.fillStyle = lite
  for (let k = 0; k < 5; k++)
    rect(
      x + (rnd(ev.s, 20 + k) - 0.5) * r * 1.2,
      y - r * 0.8 + rnd(ev.s, 30 + k) * r * 0.7,
      q * 2,
      q,
    ) // skin spots
  for (const sd of [-1, 1]) {
    // eyes
    const ex = x + sd * r * 0.45,
      ey = y + r * 0.1,
      er = Math.max(2, Math.round(r * 0.22))
    ctx.fillStyle = '#f4f0e0'
    fillDisc(ex, ey, er)
    ctx.fillStyle = '#16181b'
    rect(ex - er * 0.7, ey - q / 2, er * 1.4, q)
  }
}
function sharkAt(x, y, L, dir, t, hammer) {
  const sc = L / (60 * S),
    Hm = 7 * S * sc,
    q = Math.max(1, Math.round(S / 2))
  const at = body(x, y, L, Hm, dir, t, {
    peak: 0.3,
    nose: hammer ? 3 : 1.5,
    taper: 1.2,
    freq: 1.6,
    amp: 3,
    back: '#5b6f82',
    belly: '#d5dde5',
  })
  ctx.fillStyle = '#4a5d70'
  const d = at(0.42),
    fw = Math.round(8 * S * sc) // dorsal fin
  for (let k = 0; k < fw; k++) {
    const h = 9 * S * sc * Math.pow(k / fw, 0.8)
    const root = at(0.42 + k / L)
    rect(d.x - dir * k, root.c - root.T * 0.9 - h, 1, h + 2)
  }
  const d2 = at(0.74),
    f2 = Math.round(3 * S * sc)
  for (let k = 0; k < f2; k++) rect(d2.x - dir * k, d2.c - d2.T * 0.9 - (f2 - k), 1, f2 - k + 1) // second dorsal
  const p = at(0.3),
    pl = Math.round(10 * S * sc)
  for (let i = 0; i < pl; i++) {
    const f = i / pl
    rect(p.x - dir * i, p.c + p.T * 0.2 + i * 0.8, 1, 1 + S * sc * 4 * (1 - f))
  }
  const tl = at(1),
    up = Math.round(11 * S * sc),
    dn = Math.round(6 * S * sc)
  for (let j = -up; j <= dn; j++)
    rect(
      tl.x - dir * Math.abs(j) * 0.55,
      tl.c + j,
      Math.round(2 + 2 * S * sc * (1 - Math.abs(j) / (j < 0 ? up : dn))),
      1,
    ) // tail: long upper lobe
  ctx.fillStyle = '#2b3947'
  const g = at(0.2)
  for (let k = 0; k < 3; k++)
    rect(g.x - dir * k * S * 0.8, g.c - g.T * 0.4, q, Math.round(g.T * 0.7)) // gill slits
  const m = at(0.1)
  rect(Math.min(m.x, at(0.03).x), m.c + m.T * 0.35, Math.abs(m.x - at(0.03).x), q) // mouth
  if (hammer) {
    // the "hammer": a wide flat head, eye at each tip
    const h0 = at(0.04),
      hh = Math.round(9 * S * sc)
    for (let j = -hh; j <= hh; j++) {
      const f = Math.abs(j) / hh
      const front = h0.x + dir * (3 - f * f) * S * sc
      const width = (3.8 + 1.5 * f ** 5) * S * sc
      ctx.fillStyle = j > hh * 0.65 ? '#adbfcf' : '#536b81'
      rect(Math.min(front, front - dir * width), h0.c + j, width, 1)
    }
    for (const side of [-1, 1]) {
      const eye = h0.c + side * (hh - q)
      ctx.fillStyle = '#b7cbd7'
      fillDisc(h0.x, eye, 2 * q)
      ctx.fillStyle = '#101820'
      fillDisc(h0.x, eye, q)
    }
  } else {
    const e = at(0.09)
    ctx.fillStyle = '#101820'
    rect(e.x, e.c - e.T * 0.35, 2 * q, 2 * q)
  }
}
function shark(t, ev) {
  const dir = edir(ev),
    L = Math.round(60 * S)
  sharkAt(
    sweep(dir, ev.ep, (L / 2 + 20 * S) / W),
    H * (0.25 + 0.35 * rnd(ev.s, 74)) + Math.sin(t * 0.5) * 2 * S,
    L,
    dir,
    t,
    false,
  )
}
function hammerhead(t, ev) {
  // a pair, one a little behind and deeper
  const dir = edir(ev),
    L = Math.round(60 * S),
    y0 = H * (0.25 + 0.3 * rnd(ev.s, 74))
  sharkAt(sweep(dir, ev.ep, (L / 2 + 47 * S) / W), y0, L, dir, t, true)
  sharkAt(
    sweep(dir, ev.ep, (L / 2 + 47 * S) / W) - dir * 40 * S,
    y0 + 14 * S + Math.sin(t * 0.6) * 3 * S,
    Math.round(L * 0.85),
    dir,
    t + 1.7,
    true,
  )
}
function dolphin(x, y, L, dir, t, sc) {
  const q = Math.max(1, Math.round(S / 2))
  const at = body(x, y, L, 5.5 * S * sc, dir, t, {
    peak: 0.33,
    nose: 1.7,
    taper: 1.4,
    freq: 2.2,
    amp: 3,
    back: '#6e8aa3',
    belly: '#dbe6ee',
  })
  const n = at(0)
  ctx.fillStyle = '#6e8aa3'
  for (let k = 0; k < 4 * S * sc; k++) rect(n.x + dir * k, n.c - q, 1, 2 * q + 1) // beak
  const d = at(0.45),
    fw = Math.round(5 * S * sc)
  for (let k = 0; k < fw; k++) {
    const h = (5 * S * sc * k) / fw
    const root = at(0.45 + k / L)
    rect(d.x - dir * k, root.c - root.T * 0.9 - h, 1, h + 2)
  } // curved dorsal fin
  const p = at(0.3)
  for (let k = 0; k < 5 * S * sc; k++)
    rect(p.x - dir * k * 0.8, p.c + p.T * 0.8 + k * 0.4, 2 * q, 2 * q)
  const tl = at(1),
    fh = Math.round(4 * S * sc)
  for (let j = -fh; j <= fh; j++)
    rect(
      tl.x - dir * Math.abs(j) * 0.6,
      tl.c + j,
      Math.round(2 + S * sc * (1 - Math.abs(j) / fh)),
      1,
    ) // flukes
  const e = at(0.1)
  ctx.fillStyle = '#101820'
  rect(e.x, e.c - e.T * 0.3, q, q)
}
function dolphins(t, ev) {
  // a pod of three, porpoising up and down
  const dir = edir(ev),
    x = sweep(dir, ev.ep, (45 * S) / W),
    y0 = H * (0.3 + 0.25 * rnd(ev.s, 74))
  for (let i = 0; i < 3; i++)
    dolphin(
      x + dir * (1 - i) * 23 * S,
      y0 + [0, 12, -10][i] * S + Math.sin(t * 1.3 + i * 0.55) * 5 * S,
      Math.round((i === 2 ? 22 : 32) * S),
      dir,
      t + i * 1.7,
      i === 2 ? 0.7 : 1,
    )
}
function clownfish(x, y, dir, t, S) {
  const rx = Math.round(4.2 * S),
    ry = 2.5 * S,
    q = Math.max(1, Math.round(S / 2))
  for (let i = -rx; i <= rx; i++) {
    const u = i / rx,
      h = ry * Math.sqrt(1 - u * u) * (0.55 + (0.45 * (u + 1)) / 2),
      px = x + dir * i
    const band = (c) => Math.abs(u - c) < 0.1,
      edge = (c) => Math.abs(u - c) < 0.17
    ctx.fillStyle =
      band(0.58) || band(0.0) || band(-0.66)
        ? '#f6f2e8'
        : edge(0.58) || edge(0.0) || edge(-0.66)
          ? '#16181b'
          : '#f26a1b'
    rect(px, y - h, 1, h * 2)
  }
  ctx.fillStyle = '#f26a1b'
  for (let k = 0; k < 3 * S; k++)
    rect(x - dir * (rx + k), y - k * 0.6 + Math.sin(t * 9) * k * 0.15, 1, k * 1.2 + 1) // tail
  rect(x - (dir > 0 ? 2 : 1) * S, y - ry - S, Math.round(3 * S), Math.round(2.5 * S)) // dorsal fin
  ctx.fillStyle = '#16181b'
  rect(x + dir * rx * 0.72, y - ry * 0.3, q, q)
}
const clowns = (t, ev) => clownsAt(t, ev, S * 1.5)
function clownsAt(t, ev, S) {
  // an anemone on the sand with two clownfish weaving above it
  const ax = W * (0.2 + 0.6 * rnd(ev.s, 74)),
    gy = H - sandH(Math.round(ax)),
    fade = sm(0, 0.08, ev.ep) * (1 - sm(0.92, 1, ev.ep))
  ctx.globalAlpha = fade
  for (let k = 0; k < 20; k++) {
    const bx = ax + (k - 9.5) * S * 0.8,
      len = Math.round((8 + 5 * rnd(ev.s, 400 + k)) * S)
    let prev = Math.round(bx)
    for (let i = 0; i < len; i++) {
      const f = i / len,
        xx = Math.round(
          bx +
            Math.sin(t * 1.8 - (i * 0.3) / S + k) * (0.6 + f * 2.2) * S * 0.7 +
            (k - 9.5) * f * 0.8 * S,
        )
      ctx.fillStyle = f > 0.8 ? '#f6b7d8' : '#d86aa8'
      rect(
        Math.min(prev, xx),
        gy - 1 - i,
        Math.abs(xx - prev) + Math.max(1, Math.round(S * 0.6)),
        1,
      )
      prev = xx
    }
  }
  ctx.fillStyle = '#a8467f'
  rect(ax - 6 * S, gy - 2 * S, 12 * S, 2 * S)
  for (let f = 0; f < 2; f++) {
    const a = t * 0.8 + f * 3.1
    clownfish(
      ax + Math.cos(a) * 13 * S,
      gy - 10 * S + Math.sin(a * 2) * 3 * S - f * 5 * S,
      Math.sin(a) > 0 ? -1 : 1,
      t + f,
      S,
    )
  }
  ctx.globalAlpha = 1
}
function lanterns(t, ev) {
  // a swirling cloud of deep-sea fish with blinking lights
  const dir = edir(ev),
    cx = sweep(dir, ev.ep, (38 * S) / W),
    cy = H * (0.5 + 0.2 * rnd(ev.s, 74)),
    q = Math.max(1, Math.round(S / 2))
  for (let i = 0; i < 36; i++) {
    const ph = rnd(ev.s, 300 + i) * TAU,
      rr = rnd(ev.s, 340 + i),
      a = t * (0.5 + 0.2 * rr) + ph
    const fx = cx + Math.cos(a) * (14 + 18 * rr) * S,
      fy = cy + Math.sin(a * 1.3) * (7 + 10 * rr) * S,
      fd = -Math.sign(Math.sin(a)) || 1
    const z = 1.8
    minnow(fx, fy, fd, z * S, t * 8 + ph, '#426390', '#6793b0')
    ctx.fillStyle = '#7fffe0'
    for (let k = 0; k < 3; k++) {
      ctx.globalAlpha = 0.3 + 0.7 * Math.max(0, Math.sin(t * 2.5 + ph + k))
      rect(fx + (k - 1) * S * z * 0.9, fy + 0.55 * S * z, q * 1.5, q * 1.5)
    }
    ctx.globalAlpha = 1
  }
}
function barracuda(t, ev) {
  // a ring of silver fish circling (seen from the side, so the far half is dimmer)
  const cx = W * (0.3 + 0.4 * rnd(ev.s, 74)),
    cy = H * (0.3 + 0.25 * rnd(ev.s, 75)),
    R = 17 * S,
    N = 26,
    fade = sm(0, 0.1, ev.ep) * (1 - sm(0.9, 1, ev.ep)),
    list = []
  for (let i = 0; i < N; i++) {
    const th = t * 0.9 + (i / N) * TAU
    list.push({
      z: Math.sin(th),
      x: cx + Math.cos(th) * R,
      y: cy + Math.sin(th) * R * 0.28 + (((i * 7) % 5) - 2) * 3.2 * S + Math.sin(t * 0.3 + i) * S,
    })
  }
  list.sort((a, b) => a.z - b.z)
  for (const f of list) {
    const sc = 0.8 + 0.3 * f.z,
      dir = f.z > 0 ? -1 : 1,
      len = Math.round(11 * S * sc * (0.35 + 0.65 * Math.abs(f.z))),
      hh = 1.25 * S * sc
    ctx.globalAlpha = fade * (0.55 + 0.45 * (f.z * 0.5 + 0.5))
    for (let k = 0; k < len; k++) {
      const s = k / len,
        T = Math.max(1, hh * (s < 0.15 ? s / 0.15 : 1 - 0.55 * (s - 0.15))),
        px = f.x + dir * (len / 2 - k)
      ctx.fillStyle = '#6f8ba3'
      rect(px, f.y - T, 1, T)
      ctx.fillStyle = '#d3dee8'
      rect(px, f.y, 1, T)
    }
    ctx.fillStyle = '#9fb4c6'
    for (let k = 0; k < 2 * S * sc; k++) rect(f.x - dir * (len / 2 + k), f.y - k, 1, 2 * k + 1)
    ctx.fillStyle = '#16181b'
    rect(
      f.x + dir * (len / 2 - 2 * S * sc),
      f.y - hh * 0.4,
      Math.max(1, Math.round(S * sc * 0.5)),
      Math.max(1, Math.round(S * sc * 0.5)),
    )
  }
  ctx.globalAlpha = 1
}
function sunfish(t, ev) {
  // enormous, round, flat; tall fins sway side to side
  const dir = edir(ev),
    rx = Math.round(12 * S),
    ry = Math.round(10 * S),
    q = Math.max(1, Math.round(S / 2))
  const x = sweep(dir, ev.ep, (rx + 14 * S) / W),
    y = H * (0.3 + 0.3 * rnd(ev.s, 74)) + Math.sin(t * 0.4) * 3 * S
  for (const sd of [-1, 1])
    for (let j = 0; j < 14 * S; j++) {
      const f = j / (14 * S)
      const center = x - dir * rx * (0.4 + 0.25 * f) + Math.sin(t * 1.2 - f) * 2 * S * f
      const half = (4.2 - 3.7 * f) * S
      ctx.fillStyle = f > 0.85 ? '#647887' : '#7f8c98'
      rect(center - half, y + sd * (ry * 0.7 + j), 2 * half + 1, 1)
    }
  for (let dy = -ry; dy <= ry; dy++) {
    const hw = Math.round(rx * Math.sqrt(1 - (dy / ry) ** 2)),
      rear = x - dir * hw
    if (Math.abs(dy) < ry * 0.85) {
      const ext = Math.round(2.5 * S + Math.sin(dy * 0.6 + t * 2) * 0.8 * S)
      ctx.fillStyle = '#7f8c98'
      rect(Math.min(rear, rear - dir * ext), y + dy, ext + 1, 1)
    } // ruffled tail edge
    ctx.fillStyle = dy < ry * 0.3 ? '#9aa8b4' : '#cdd7df'
    rect(x - hw, y + dy, hw * 2 + 1, 1)
  }
  ctx.fillStyle = '#7f8c98'
  for (let k = 0; k < 14; k++)
    rect(x + (rnd(ev.s, 50 + k) - 0.6) * rx * 1.4, y + (rnd(ev.s, 70 + k) - 0.5) * ry * 1.3, q, q) // speckles
  ctx.fillStyle = '#e8eef2'
  fillDisc(x + dir * rx * 0.55, y - ry * 0.15, Math.max(2, Math.round(1.6 * S)))
  ctx.fillStyle = '#16181b'
  fillDisc(x + dir * rx * 0.58, y - ry * 0.15, Math.max(1, Math.round(0.9 * S)))
  ctx.fillStyle = '#6a7782'
  rect(x + dir * rx * 0.97 - (dir > 0 ? 0 : 2 * q), y + ry * 0.1, 2 * q, q * 2)
  const pf = Math.round(Math.sin(t * 2.5) * S)
  ctx.fillStyle = '#7f8c98'
  rect(x + dir * rx * 0.3, y + ry * 0.25 + pf, Math.round(3 * S), Math.round(1.4 * S)) // little pectoral fin
}
// Draw in shell coordinates so curves resolve at the tank's full canvas resolution.
const shellBands = [
  [
    '#78465a',
    'M-16 -16 Q-15 -17 -12 -17 Q-11 -19 -9 -18.6 C-6 -21 0 -19 2 -15 Q5 -12 3 -7 Q1 -4 -4 -5 Q-10 -6 -12 -11 Q-14 -12 -14 -14 Z',
  ],
  [
    '#b96e53',
    'M-15.6 -16 L-12 -16.6 Q-11 -18.5 -9 -18 Q-4 -21 1 -15 L-6 -6 Q-10 -8 -11.4 -11.6 Q-13.7 -12 -13.6 -14.3 Z',
  ],
  [
    '#edb671',
    'M-14 -16.3 L-12 -16.6 L-13 -15 Z M-12 -15 Q-10 -19 -8.5 -17.5 Q-11 -15 -11 -12 Z M-10 -11 Q-9 -18 -5 -18.8 Q-3 -18.7 -2 -17.7 Q-6 -16 -9 -9 Z M-7 -8 Q-4 -15 -1 -17 L1 -15 Q-3 -12 -5 -7 Z',
  ],
  [
    '#ffe9b6',
    'M-11.8 -15.5 Q-10.6 -18 -9.4 -17.5 L-11 -16 Z M-8.6 -14 Q-6 -19 -4 -18.5 L-6 -16 Z M-4 -12 Q-2 -16 -1 -16.2 L0 -15.5 Z',
  ],
  ['#edb671', 'M-5 -6 Q-3 -14 2 -14 Q5 -13 3 -8 Q1 -5 -5 -6'],
  ['#391e37', 'M-4 -6 Q-1 -13 2 -13 Q4 -12 3 -8 Q1 -5 -4 -6'],
].map(([color, path]) => [color, pathShape(path)])
const claw = pathShape('M-5 0 C-5 -4 2 -5 4 -1.4 Q2 -2 -1 -0.5 Q1 1 4 -0.3 C3 4 -5 4 -5 0')
function hermit(t, ev) {
  const dir = edir(ev),
    cell = Math.max(1, Math.round(S)) / 3
  const beat = ev.ep * 20,
    stride = sm(0.3, 1, beat % 1)
  const x = Math.round(sweep(dir, (Math.floor(beat) + stride) / 20, (23 * cell) / W))
  const floorAt = (i) => H - sandH(Math.round(x + dir * i * cell))
  const ground = Math.min(floorAt(-4), floorAt(0), floorAt(4), floorAt(8))
  const phase = ((dir * x) / cell) * 0.85
  const y = ground - Math.abs(Math.sin(phase)) * cell * 0.65
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(dir * cell, cell)
  ctx.lineCap = 'round'
  const red = '#c33e3f',
    coral = '#fa6642',
    light = '#ffaf65'
  for (const [color, path] of shellBands) {
    ctx.fillStyle = color
    fillShape(ctx, path)
  }
  for (let i = 0; i < 3; i++) {
    const foot = 2 + i * 3 + Math.sin(phase + i * Math.PI)
    const depth = (floorAt(foot) - y) / cell
    limb(foot - 1, -6, foot, -3, 1.8, red)
    limb(foot, -3, foot + 0.6, depth - 0.4, 1, red)
  }
  const wave = Math.sin(t * 2.4)
  limb(9, -7, 14, -7 + wave, 2, red)
  oval(14, -8 + wave, 2.1, 1.7, red)
  oval(15, -9 + wave, 1.3, 0.6, light)
  oval(5, -7.5, 7, 3.3, red)
  oval(6, -8.6, 6, 2.6, coral)
  for (const i of [5, 10]) {
    const eyeY = i === 5 ? -14.5 : -13.5
    limb(i, -10, i + 0.5, eyeY, 1.3, coral)
    oval(i + 0.5, eyeY, 1.7, 1.9, '#fff3ce')
    oval(i + 1, eyeY + 0.25, 1.1, 1.25, '#181930')
    oval(i + 0.7, eyeY - 0.3, 0.38, 0.38, '#fff3ce')
  }
  for (let i = 0; i < 3; i++) {
    const knee = -2 + 4 * i,
      step = phase + i * Math.PI
    const foot = knee - 2 + Math.sin(step)
    const end =
      (floorAt(foot) - y) / cell - Math.max(0, Math.cos(step)) * Math.sin(stride * Math.PI) * 1.6
    limb(knee - 2, -4, foot, end - 0.5, 1.3, red)
    limb(knee + 1, -6.5, knee - 2, -4, 2, coral)
    limb(knee + 1, -7, knee - 1, -5.6, 0.65, light)
    oval(foot, end - 0.5, 0.8, 0.55, coral)
  }
  const lift = 1 + Math.sin(t * 1.7)
  limb(6, -5, 12, -5 - lift, 2.7, red)
  ctx.translate(15, -5 - lift)
  ctx.fillStyle = coral
  fillShape(ctx, claw)
  oval(-1, -2.6, 1.7, 0.55, light)
  ctx.restore()
}

// ---------- Loch Ness: emerges from the dark, bites the camera, which tips onto its side until a diver rights it ----------
// Timeline (fraction of the event): 0-.42 approach, .42-.48 bite + blackout, .48-.52 camera tumbles onto its side,
// .52-.70 lies on the sea floor while a diver swims over and presses a hand to the lens, .70-.76 flips upright, .76-.97 diver thumbs-up and leaves.
const sm = (a, b, x) => {
  x = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return x * x * (3 - 2 * x)
}
const tri = (x, a, b) => Math.max(0, 1 - Math.abs(x - (a + b) / 2) / ((b - a) / 2))
const easeBack = (p) => {
  const c1 = 1.70158
  return 1 + (c1 + 1) * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2)
}
const fillDisc = (cx, cy, r) => {
  for (let dy = -r; dy <= r; dy++) {
    const hw = Math.round(Math.sqrt(Math.max(0, r * r - dy * dy)))
    rect(cx - hw, cy + dy, hw * 2 + 1, 1)
  }
}
function nessieRot(ep) {
  if (ep < 0.48) return 0
  if (ep < 0.52) return (Math.PI / 2) * easeBack((ep - 0.48) / 0.04)
  if (ep < 0.7) return Math.PI / 2
  if (ep < 0.76) return (Math.PI / 2) * (1 - easeBack((ep - 0.7) / 0.06))
  return 0
}
function nessieHead(cx, cy, u, a, mouth, t) {
  const hw = Math.round(8 * S * u),
    hh = Math.round(6 * S * u),
    q = Math.max(1, Math.round(S * u * 0.3))
  ctx.globalAlpha = a * 0.9
  ctx.fillStyle = '#1f4a3b'
  for (let y = cy + hh * 0.5; y < cy + hh * 4.2; y++) {
    const w = Math.round(hw * 0.65 + (y - cy) * 0.1),
      sw = Math.sin(((y - cy) * 0.05) / (S * u) + t) * hw * 0.15
    rect(cx + sw - w, y, w * 2, 1)
  } // neck
  fillDisc2(cx + hw * 1.3, cy + hh * 4.4, hw * 1.5, hh * 0.9) // humps
  fillDisc2(cx + hw * 3.2, cy + hh * 4.8, hw * 1.0, hh * 0.6)
  for (let dy = -hh; dy <= hh; dy++) {
    // head
    const w = Math.round(hw * Math.sqrt(1 - (dy / hh) ** 2))
    ctx.fillStyle = dy < -hh * 0.4 ? '#4a8c70' : dy > hh * 0.4 ? '#254f40' : '#2f6350'
    rect(cx - w, cy + dy, w * 2 + 1, 1)
  }
  const my = cy + hh * 0.35
  if (mouth > 0) {
    // open jaws with teeth
    const mh = Math.round(hh * 0.9 * mouth),
      mw = Math.round(hw * 0.78),
      th = Math.max(1, Math.round(hh * 0.16))
    ctx.fillStyle = '#3b0f14'
    rect(cx - mw, my - mh * 0.2, mw * 2, mh)
    ctx.fillStyle = '#f2efe0'
    for (let k = 0; k < 10; k++) {
      const tx = cx - mw + k * ((mw * 2) / 10)
      rect(tx, my - mh * 0.2, q * 1.5, th)
      rect(tx + q, my - mh * 0.2 + mh - th, q * 1.5, th)
    }
  } else {
    ctx.fillStyle = '#12271f'
    rect(cx - hw * 0.7, my, hw * 1.4, q)
  }
  ctx.fillStyle = '#12271f'
  rect(cx - hw * 0.2, cy + hh * 0.05, q, q)
  rect(cx + hw * 0.2, cy + hh * 0.05, q, q)
  for (const sd of [-1, 1]) {
    // eyes glow even in the dark
    const ex = cx + sd * hw * 0.5,
      ey = cy - hh * 0.3,
      er = Math.max(1, Math.round(hw * 0.13))
    ctx.fillStyle = '#ffd84a'
    const eyeGlow = sm(0, 0.06, a)
    ctx.globalAlpha = 0.25 * eyeGlow
    fillDisc(ex, ey, er * 2)
    ctx.globalAlpha = Math.max(a, 0.6 * eyeGlow)
    fillDisc(ex, ey, er)
    ctx.fillStyle = '#16181b'
    rect(ex - q / 2, ey - er, q, er * 2)
  }
  ctx.globalAlpha = 1
}
function fillDisc2(cx, cy, rx, ry) {
  for (let dy = -Math.round(ry); dy <= Math.round(ry); dy++) {
    const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy / ry) ** 2)))
    rect(cx - hw, cy + dy, hw * 2 + 1, 1)
  }
}
function diver(cx, cy, u, dir, t, thumbs) {
  // scuba diver, side view; (x forward, y down) in units of U
  const U = Math.min(S, W / 90) * u,
    B = (x, y, w, h, c) => {
      ctx.fillStyle = c
      const X = cx + dir * x * U,
        w2 = w * U
      rect(dir > 0 ? X : X - w2, cy + y * U, Math.max(1, w2), Math.max(1, h * U))
    }
  const kick = Math.sin(t * 4),
    suit = '#2a3340'
  for (let l = 0; l < 2; l++) {
    const ky = -0.6 + l * 0.9 + kick * (l ? 1 : -1) * 1.2
    for (let j = 0; j < 6; j++) B(-9 + j, ky * (1 - j / 6), 1.2, 1.1, suit)
    B(-13, ky - 0.5 + kick * (l ? 0.6 : -0.6), 4, 2.2, '#f2c230')
  } // legs + fins
  B(-4, -1.5, 8, 3, suit) // torso
  B(-3.5, -3.6, 6, 2.2, '#e8862b')
  B(2.2, -3.2, 0.8, 1.2, '#bbb') // air tank
  B(3, 0.5, 5, 1.1, suit)
  B(8, thumbs ? -0.2 : 0.4, 1.4, 1.4, '#1a1f27')
  if (thumbs) B(8.4, -1.2, 0.7, 1.2, '#1a1f27') // arm, glove, thumb
  B(4, -2.4, 3.2, 3.2, '#e8b894')
  B(4, -2.9, 3.2, 1.1, suit)
  B(5.4, -1.8, 1.9, 1.4, '#a6e3f5') // head, hood, mask
  ctx.fillStyle = '#cfefff'
  ctx.globalAlpha = 0.7
  for (let k = 0; k < 6; k++) {
    const age = (t * 2 + k * 0.9) % 3
    rect(
      cx + dir * 6 * U + Math.sin(t * 3 + k) * U,
      cy - 2 * U - age * 5 * U,
      Math.max(1, U * 0.5),
      Math.max(1, U * 0.5),
    )
  }
  ctx.globalAlpha = 1
}
function nessieWorld(t, ev) {
  // things that exist in the water (rotate with the camera)
  const ep = ev.ep
  if (ep < 0.45) {
    const p = Math.min(1, ep / 0.42),
      u = ep < 0.42 ? 0.2 + 4.8 * p * p : 5 + 9 * sm(0.42, 0.45, ep)
    nessieHead(
      W * 0.5 + Math.sin(t * 0.7) * W * 0.05 * (1 - p),
      H * 0.5 + Math.sin(t * 1.1) * 2 * S,
      u,
      sm(0, 0.15, p) * (0.06 + 0.94 * sm(0.3, 0.9, p)),
      ep < 0.42 ? 0 : sm(0.42, 0.44, ep),
      t,
    )
  } else if (ep >= 0.54 && ep < 0.7) {
    const e = (ep - 0.54) / 0.16
    diver(W * (0.95 - 0.45 * e), H * (0.3 + 0.25 * e), 0.5 + 2.5 * e * e, -1, t, false)
  } else if (ep >= 0.76 && ep < 0.97) {
    const stay = ep < 0.86,
      e = sm(0.86, 0.97, ep),
      enter = sm(0.76, 0.8, ep)
    diver(
      stay ? W * (0.1 + 0.25 * enter) : W * (0.35 + 0.9 * e),
      H * (0.5 - 0.25 * e),
      stay ? 3.2 : 3.2 - 2.2 * e,
      1,
      t,
      stay,
    )
  }
}
const GLOVE = [
  '.......ll.........',
  '....ll.lm..ll.....',
  '....lm.mm..lm.....',
  '.ll.mm.mm..mm.....',
  '.lm.mm.mm..mm.....',
  '.mm.mm.mm..mm.....',
  '.mm.mm.mm..mm.....',
  '.mm.mm.mm..mm.....',
  '.mmsmmsmmsmmm...ll',
  '.smmmmmmmmmmm..lmm',
  '.smmllllllmmm.lmm.',
  '.ssmmmmmmmmmmmmms.',
  '.ssmmmmmmmmmmmms..',
  '..ssmmmmmmmmmms...',
  '..sssmmmmmmmms....',
  '...ssssssssss.....',
  '...aaaaaaaaaa.....',
  '...ssssssssss.....',
  '...smmmmmmmms.....',
  '...smmmmmmmms.....',
]
function nessieFrame(t, ev) {
  const ep = ev.ep,
    rot = nessieRot(ep),
    blend = sm(0.5, 1.1, rot),
    W0 = W,
    H0 = H
  const amp =
    S *
    (3 * tri(ep, 0.41, 0.49) +
      3.5 * tri(ep, 0.48, 0.58) +
      2 * tri(ep, 0.655, 0.705) +
      3.5 * tri(ep, 0.7, 0.78))
  const dx = Math.round(Math.sin(t * 47) * amp),
    dy = Math.round(Math.cos(t * 53) * amp)
  const render = (buf, w, h) => {
    // draw the whole scene into a buffer of w x h
    if (buf.width !== w) buf.width = w
    if (buf.height !== h) buf.height = h
    ctx = buf.getContext('2d')
    W = w
    H = h
    try {
      renderScene(t, ev)
    } finally {
      ctx = mainCtx
      W = W0
      H = H0
    }
  }
  mainCtx.fillStyle = '#02060c'
  mainCtx.fillRect(0, 0, W0, H0)
  mainCtx.save()
  mainCtx.translate(W0 / 2 + dx, H0 / 2 + dy)
  mainCtx.imageSmoothingEnabled = false
  mainCtx.rotate(rot)
  // Cover the viewport even at intermediate angles and during camera shake.
  const drawTank = (buf) => {
    const w = W0 + 2 * Math.abs(dx),
      h = H0 + 2 * Math.abs(dy)
    const c = Math.abs(Math.cos(rot)),
      s = Math.abs(Math.sin(rot))
    const zoom = Math.max((w * c + h * s) / buf.width, (h * c + w * s) / buf.height)
    const width = buf.width * zoom,
      height = buf.height * zoom
    mainCtx.drawImage(buf, -width / 2, -height / 2, width, height)
  }
  if (blend < 1) {
    render(bufA, W0, H0)
    mainCtx.globalAlpha = 1
    drawTank(bufA)
  }
  if (blend > 0) {
    render(bufB, H0, W0)
    mainCtx.globalAlpha = blend
    drawTank(bufB)
  } // the "sideways" scene is a tall tank turned 90 degrees
  mainCtx.restore()
  mainCtx.globalAlpha = 1
  // Screen-space effects (stuck to the lens): glove, cracks, blackout, impact flash
  const k = sm(0.655, 0.685, ep) * (1 - sm(0.705, 0.725, ep))
  if (k > 0) {
    const cell = Math.max(1, Math.round(Math.min(W0 / 30, H0 / 23) * k))
    bitmap(
      GLOVE,
      { s: '#142036', m: '#25374b', l: '#40566a', a: '#e3a535' },
      W0 / 2 + dx,
      H0 * (0.62 + 0.85 * (1 - k)) + dy,
      cell,
      1,
    )
  }
  const ca = ep < 0.48 ? 0 : ep > 0.93 ? Math.max(0, 1 - (ep - 0.93) / 0.04) : 1
  if (ca > 0) {
    mainCtx.fillStyle = '#e8f4ff'
    mainCtx.globalAlpha = 0.5 * ca
    for (let c = 0; c < 3; c++) {
      let x = W0 * (0.78 + 0.18 * rnd(ev.s, c)),
        y = 0
      for (let i = 0; i < H0 * 0.6; i++) {
        x += -0.45 + (rnd(ev.s, 1000 * (c + 1) + i) - 0.5) * 1.3
        y += 1
        mainCtx.fillRect(Math.round(x), y, 1, 1)
      }
    }
    mainCtx.globalAlpha = 1
  }
  const black = ep < 0.45 ? 0 : ep < 0.48 ? 1 : ep < 0.5 ? 1 - (ep - 0.48) / 0.02 : 0
  if (black > 0) {
    mainCtx.fillStyle = '#000'
    mainCtx.globalAlpha = black
    mainCtx.fillRect(0, 0, W0, H0)
    mainCtx.globalAlpha = 1
  }
  const flash = 0.55 * tri(ep, 0.5, 0.515)
  if (flash > 0) {
    mainCtx.fillStyle = '#fff'
    mainCtx.globalAlpha = flash
    mainCtx.fillRect(0, 0, W0, H0)
    mainCtx.globalAlpha = 1
  }
}

function renderScene(t, ev) {
  const gl = ev && ev.type === 'glow' ? Math.sin(Math.PI * ev.ep) : 0,
    glow = 0.25 + 1.65 * gl
  const boost = ev && ev.type === 'sunbeams' ? Math.sin(Math.PI * ev.ep) : 0
  background(t, boost)
  if (ev && ev.type === 'whale') whale(t, ev)
  if (ev && ev.type === 'giant') giant(t, ev, glow)
  if (ev && ev.type === 'manta') manta(t, ev)
  for (let i = 0; i < 3; i++) lane(t, i, glow)
  if (ev && ev.type === 'fish') fish(t, ev)
  if (ev && ev.type === 'turtle') turtle(t, ev)
  if (ev && ev.type === 'squid') squid(t, ev)
  if (ev && ev.type === 'angler') angler(t, ev)
  if (ev && ev.type === 'eel') eel(t, ev)
  if (ev && ev.type === 'puffer') puffer(t, ev)
  for (const name of [
    'seahorse',
    'octopus',
    'shark',
    'dolphins',
    'lanterns',
    'barracuda',
    'sunfish',
    'hammerhead',
  ])
    if (ev && ev.type === name)
      ({ seahorse, octopus, shark, dolphins, lanterns, barracuda, sunfish, hammerhead })[name](
        t,
        ev,
      )
  seafloor(t)
  if (ev && ev.type === 'crab') crab(t, ev)
  if (ev && ev.type === 'bottle') bottle(t, ev)
  if (ev && ev.type === 'clowns') clowns(t, ev)
  if (ev && ev.type === 'hermit') hermit(t, ev)
  for (let i = 3; i < LANES.length; i++) lane(t, i, glow)
  if (ev && ev.type === 'swarm') swarm(t, ev, glow)
  if (ev && ev.type === 'bubbles') bubbles(t, ev)
  snow(t)
  if (ev && ev.type === 'nessie') nessieWorld(t, ev)
  if (gl > 0) glowFx(t, gl)
}
// Use the shared schedule during playback. Hold the last frame while paused.
let time = Date.now() / 1000
let previous = 0
let speed = 1
let forced

const buttons = new Map()
if (local) {
  const panel = document.createElement('details')
  panel.className = 'tank-admin'
  panel.innerHTML = `
  <summary>Admin controls</summary>
  <div class="settings">
    <label>Rows <input type="number" min="60" max="600" step="10" value="420"></label>
    <label>Speed <input type="number" min="0" max="100" step="0.5" value="1"></label>
    <span></span>
  </div>
  <div class="events"></div>`
  document.querySelector('main').append(panel)
  const [rows, rate] = panel.querySelectorAll('input')
  function showRows() {
    panel.querySelector('span').textContent = `${H} rows, ${PX}px each`
  }
  showRows()
  addEventListener('resize', showRows)
  rows.oninput = () => {
    const value = rows.valueAsNumber
    if (value >= 60 && value <= 600) {
      ROWS = value
      resize()
      showRows()
      schedule(frame)
    }
  }
  rate.oninput = () => {
    const value = rate.valueAsNumber
    if (value >= 0 && value <= 100) speed = value
  }
  for (const [type] of [[''], ...EVENTS]) {
    const button = document.createElement('button')
    button.textContent = type ? type[0].toUpperCase() + type.slice(1) : 'Normal'
    button.onclick = () => {
      selectEvent(type)
      schedule(frame)
    }
    buttons.set(type, button)
    panel.querySelector('.events').append(button)
  }
  selectEvent('')
}
function selectEvent(type) {
  forced = type ? { type, s: Math.floor(Math.random() * 1e6), start: time } : null
  for (const [name, button] of buttons) button.setAttribute('aria-pressed', String(name === type))
}

function frame(elapsed) {
  // The animation clock limits long frame gaps. Accumulating those deltas
  // would make slower devices fall behind the UTC event schedule.
  if (!isPaused()) {
    if (speed === 1 && !forced) time = Date.now() / 1000
    else time += ((elapsed - previous) * speed) / 1000
  }
  previous = elapsed
  const t = time
  if (forced && t >= forced.start + DUR[forced.type]) selectEvent('')
  const ev = forced ? { ...forced, ep: (t - forced.start) / DUR[forced.type] } : currentEvent(t)
  if (ev && ev.type === 'nessie') nessieFrame(t, ev)
  else renderScene(t, ev)
  schedule(frame)
}
schedule(frame)
