import { cameraDisplay } from './display.js'
const { canvas, play, fail } = cameraDisplay('05')
function startCamera() {
  'use strict'
  /* =====================================================================================
   AURORA CAM: simulated feed.

   How the aurora is made
   ----------------------
   1. Each auroral arc is a material line about 1400 km long, seen from above at 105 km
      altitude. Its nodes are carried by a multi-scale divergence-free flow (E x B drift),
      so folds, curls and overlaps come out of the motion instead of being drawn.
   2. The arcs are splatted as electron flux into a polar "footprint" map centred on the
      camera (azimuth x log range).
   3. For every sky pixel a ray is marched through 86-400 km. Each sample is traced down
      its tilted magnetic field line to the footprint and multiplied by altitude emission
      profiles for O 557.7 nm (green), O 630 nm (red) and N2 (pink lower edge, violet tops).
      There is no surface anywhere: only light summed along the line of sight.
   4. Exposure integration, clouds, stars, optics, sensor noise and auto exposure follow.

   Review controls (not shown on the feed)
     keys   0 auto   1 quiet   2 faint arc   3 active   4 strong   5 breakup   F fullscreen
     url    ?activity=0..1   ?seed=123   ?clouds=0..1
   ===================================================================================== */

  const Q = new URLSearchParams(location.search)
  const num = (k, d) => {
    const v = parseFloat(Q.get(k))
    return Number.isFinite(v) ? v : d
  }
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x)
  const lerp = (a, b, t) => a + (b - a) * t
  const sstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
  }
  const TAU = Math.PI * 2,
    RAD = Math.PI / 180

  /* ---------- seeded randomness ---------- */
  function mulberry(a) {
    return () => {
      a |= 0
      a = (a + 0x6d2b79f5) | 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
  const SEED = Math.floor(num('seed', Math.random() * 1e9))
  const rnd = mulberry(SEED)
  const range = (a, b) => a + (b - a) * rnd()

  const TAB = new Float64Array(65536) // 256 x 256 value lattice, -1..1
  {
    const r = mulberry(SEED ^ 0x51ed27)
    for (let i = 0; i < 65536; i++) TAB[i] = r() * 2 - 1
  }
  /* smooth 2D noise, -1..1 */
  function noise2(x, y) {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      fx = x - ix,
      fy = y - iy
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
      v = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    const x0 = ix & 255,
      x1 = (ix + 1) & 255,
      y0 = (iy & 255) << 8,
      y1 = ((iy + 1) & 255) << 8
    const a = TAB[y0 | x0],
      b = TAB[y0 | x1],
      c = TAB[y1 | x0],
      d = TAB[y1 | x1]
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
  }

  /* =====================================================================================
   ACTIVITY: a slow, irregular storm cycle
   ===================================================================================== */
  const Activity = {
    level: 0.3,
    target: 0.3,
    rate: 60,
    pulsate: 0,
    pulsTarget: 0,
    phase: 'arc',
    left: 100,
    t: rnd() * 1e4,
    forced: null,
    phases: {
      //          target range     duration (s)    time constant
      quiet: { a: [0.02, 0.13], d: [170, 460], r: 70, next: { arc: 0.8, quiet: 0.2 } },
      arc: {
        a: [0.24, 0.42],
        d: [140, 340],
        r: 50,
        next: { active: 0.52, quiet: 0.26, arc: 0.22 },
      },
      active: {
        a: [0.52, 0.72],
        d: [90, 230],
        r: 28,
        next: { breakup: 0.38, recovery: 0.37, arc: 0.25 },
      },
      breakup: { a: [0.86, 1.0], d: [70, 190], r: 11, next: { recovery: 0.62, active: 0.38 } },
      recovery: { a: [0.16, 0.32], d: [170, 420], r: 75, next: { quiet: 0.5, arc: 0.5 } },
    },
    enter(p) {
      const P = this.phases[p]
      this.phase = p
      this.target = range(...P.a)
      this.left = range(...P.d)
      this.rate = P.r
      this.pulsTarget = p === 'recovery' ? 1 : 0
    },
    step(dt) {
      this.t += dt
      this.left -= dt
      if (this.left <= 0) {
        let r = rnd()
        const n = this.phases[this.phase].next
        let pick = 'arc'
        for (const k in n) {
          if ((r -= n[k]) <= 0) {
            pick = k
            break
          }
        }
        this.enter(pick)
      }
      let goal =
          this.target * (1 + 0.22 * noise2(this.t / 47, 3.3) + 0.14 * noise2(this.t / 13, 9.1)),
        tau = this.rate
      if (this.forced !== null) {
        goal = this.forced * (1 + 0.05 * noise2(this.t / 20, 5))
        tau = 5
      }
      this.level += (clamp(goal, 0, 1.05) - this.level) * (1 - Math.exp(-dt / tau))
      this.pulsate += (this.pulsTarget - this.pulsate) * (1 - Math.exp(-dt / 40))
    },
  }
  if (Q.has('activity')) Activity.forced = Activity.level = clamp(num('activity', 0.3), 0, 1)

  /* =====================================================================================
   ARCS: material lines in a turbulent plasma flow (kilometres, magnetic frame)
   ===================================================================================== */
  const NODES = 880,
    NS = 5,
    ARCS = 6,
    STRIDE = 8
  const LAMBDA = [620, 210, 78, 27, 9.5],
    AMP = [46, 33, 22, 8.6, 2.3],
    TAUS = [420, 130, 44, 15, 6]
  const ROT = [
    [0.95, 0.31],
    [0.62, 0.78],
    [-0.22, 0.975],
    [0.81, -0.58],
    [0.34, 0.94],
  ]
  const X0 = new Float64Array(NODES)
  for (let i = 0; i < NODES; i++) {
    const u = (i / (NODES - 1)) * 2 - 1
    X0[i] = (760 * Math.sinh(1.7 * u)) / Math.sinh(1.7)
  }
  const SMOOTH = [20, 8, 3.4, 1.3, 0.5],
    FLOWGAIN = 1.5
  const WX = new Float64Array(NODES),
    WY = new Float64Array(NODES),
    NODEV = new Float64Array(NODES * 3)
  const STRIPMAX = 4000,
    STRIPBUF = new Float32Array(STRIPMAX * STRIDE)
  const GX = new Float64Array(256),
    GY = new Float64Array(256),
    GA = new Float64Array(256),
    GR = new Float64Array(256),
    GI = new Uint8Array(65536)
  {
    const q = mulberry(SEED ^ 0x2f6e2b1)
    for (let i = 0; i < 256; i++) {
      GA[i] = q() * TAU
      GR[i] = (0.35 + 1.0 * q()) * (q() < 0.5 ? -1 : 1)
    }
    for (let i = 0; i < 65536; i++) GI[i] = q() * 256
  }
  const ovalY = { v: 300 },
    sharedPh = { v: rnd() * 500 }

  class Arc {
    constructor(i) {
      this.i = i
      this.D = new Float64Array(NODES * NS * 2)
      this.P = new Float64Array(NODES * 2)
      this.ph = new Float64Array(NS)
      this.L = 0
      this.y = 0
      this.reseed()
    }
    reseed() {
      this.seed = Math.floor(rnd() * 2 ** 31)
      for (let k = 0; k < NS; k++) this.ph[k] = rnd() * 1000
      this.slot = [0, 78, -48, 155, -76, 245][this.i] + range(-18, 18)
      this.dir = rnd() < 0.5 ? -1 : 1
      this.rayDir = rnd() < 0.65 ? this.dir : -this.dir
      this.flowX = rnd() * 9000
      this.rayS = rnd() * 2000
      this.surge = rnd() * 5000
      this.t = rnd() * 9000
      this.tilt = range(-0.05, 0.05)
      this.bend = range(2100, 3600)
      this.fold = range(0.75, 1.3)
      this.gain = range(0.7, 1.15)
      this.rayness = range(0.55, 1)
    }
    step(dt, A) {
      this.t += dt
      const w = noise2(this.t / 75, this.i * 7.7),
        th = [-0.1, 0.16, 0.34, 0.48, 0.6, 0.72][this.i]
      const goal = sstep(th, th + 0.24, A + 0.11 * w)
      this.L += (goal - this.L) * (1 - Math.exp(-dt / (goal > this.L ? 9 : 22)))
      if (this.L < 0.004) {
        this.L = 0
        if (goal < 0.01) {
          if (!this.dead) {
            this.reseed()
            this.dead = true
          }
          return
        }
      }
      this.dead = false

      const act = Math.pow(clamp(A, 0, 1), 1.5),
        speed = 0.55 + 3.1 * act
      const f = this.fold * (1 + 0.3 * noise2(this.t / 90, 40 + this.i))
      const amp = [
        AMP[0] * (0.5 + 0.7 * A),
        AMP[1] * (0.3 + 1.15 * A) * f,
        AMP[2] * (0.12 + 1.35 * A) * f,
        AMP[3] * (0.05 + 1.3 * act) * f,
        AMP[4] * (0.03 + 1.1 * A * A) * f,
      ]
      const vf = this.dir * (0.12 + 1.9 * A) * (1 + 0.4 * noise2(this.t / 60, 71 + this.i))
      this.flowX += vf * dt
      this.rayS +=
        this.rayDir * (0.18 + 3.4 * act) * (1 + 0.7 * noise2(this.t / 24, 13 + this.i)) * dt
      this.surge += this.dir * (1.2 + 7 * act) * dt
      this.y = ovalY.v + this.slot * (0.55 + 0.7 * A) + 22 * noise2(this.t / 160, 21 + this.i)

      /* advect displacement on five scales with "flow noise": every lattice gradient of the stream
       function turns at its own rate, so eddies churn continuously and never return to a state */
      const D = this.D,
        P = this.P,
        X = WX,
        Y = WY
      for (let i = 0; i < NODES; i++) {
        const x = X0[i]
        let px = x,
          py = this.y + x * this.tilt + (x * x) / (2 * this.bend)
        for (let k = 0, j = i * NS * 2; k < NS; k++, j += 2) {
          px += D[j]
          py += D[j + 1]
        }
        X[i] = px
        Y[i] = py
        P[i * 2] = px
        P[i * 2 + 1] = py
      }
      for (let k = 0; k < NS; k++) {
        const tau = TAUS[k] / speed,
          big = k === 0
        this.ph[k] += dt / tau
        const ph = big ? sharedPh.v : this.ph[k] // the largest flow is shared by all arcs
        for (let q = 0; q < 256; q++) {
          const a = GA[q] + ph * GR[q]
          GX[q] = Math.cos(a)
          GY[q] = Math.sin(a)
        }
        const ox = big ? 11.3 : (this.seed % 9973) * 0.173 + k * 41.7,
          oy = big ? 47.9 : (this.seed % 7919) * 0.211 + k * 23.1
        const il = 1 / LAMBDA[k],
          c = ROT[k][0],
          s = ROT[k][1],
          g = (amp[k] / tau) * FLOWGAIN,
          dec = Math.exp(-dt / tau)
        for (let i = 0, j = k * 2; i < NODES; i++, j += NS * 2) {
          const rx = (X[i] - this.flowX) * il,
            ry = Y[i] * il,
            x = rx * c - ry * s + ox,
            y = rx * s + ry * c + oy
          const ix = Math.floor(x),
            iy = Math.floor(y),
            fx = x - ix,
            fy = y - iy
          const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
            v = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
          const du = 30 * fx * fx * (fx * (fx - 2) + 1),
            dv = 30 * fy * fy * (fy * (fy - 2) + 1)
          const x0 = ix & 255,
            x1 = (ix + 1) & 255,
            y0 = (iy & 255) << 8,
            y1 = ((iy + 1) & 255) << 8
          const a = GI[y0 | x0],
            b = GI[y0 | x1],
            e = GI[y1 | x0],
            h = GI[y1 | x1]
          const va = GX[a] * fx + GY[a] * fy,
            vb = GX[b] * (fx - 1) + GY[b] * fy,
            ve = GX[e] * fx + GY[e] * (fy - 1),
            vh = GX[h] * (fx - 1) + GY[h] * (fy - 1)
          const m = va - vb - ve + vh,
            uv = u * v
          const gx =
            GX[a] +
            u * (GX[b] - GX[a]) +
            v * (GX[e] - GX[a]) +
            uv * (GX[a] - GX[b] - GX[e] + GX[h]) +
            du * (vb - va + v * m)
          const gy =
            GY[a] +
            u * (GY[b] - GY[a]) +
            v * (GY[e] - GY[a]) +
            uv * (GY[a] - GY[b] - GY[e] + GY[h]) +
            dv * (ve - va + u * m)
          const wx = gx * c + gy * s,
            wy = -gx * s + gy * c // back to unrotated axes
          D[j] = (D[j] + dt * g * wy) * dec
          D[j + 1] = (D[j + 1] - dt * g * wx) * dec
        }
        /* tension along the line keeps folds rounded */
        const nu = Math.min(0.24, ((SMOOTH[k] * SMOOTH[k]) / (2 * tau)) * dt)
        if (nu < 0.002) continue
        let ax = D[k * 2],
          ay = D[k * 2 + 1]
        for (let i = 1, j = NS * 2 + k * 2; i < NODES - 1; i++, j += NS * 2) {
          const bx = D[j],
            by = D[j + 1],
            n = j + NS * 2
          D[j] = bx + nu * (ax - 2 * bx + D[n])
          D[j + 1] = by + nu * (ay - 2 * by + D[n + 1])
          ax = bx
          ay = by
        }
      }
    }
    /* node attributes: east, north, normal, s, flux, hardness, rayness */
    build(A, md) {
      const P = this.P,
        B = STRIPBUF,
        V = NODEV,
        F =
          0.021 *
          Math.exp(3.75 * A) *
          this.gain *
          this.L *
          lerp(
            1,
            0.16 + 1.25 * sstep(-0.25, 0.6, noise2(this.t / 70, 300 + this.i * 19)),
            clamp(A * 1.4, 0, 1),
          )
      const c = Math.cos(md),
        s = Math.sin(md),
        T = this.t,
        act = Math.pow(clamp(A, 0, 1), 1.5)
      for (let i = 0, j = 0; i < NODES; i++, j += 3) {
        const x = X0[i],
          e = Math.abs((i / (NODES - 1)) * 2 - 1)
        const big = noise2(x / 270 + T / 210, 100 + T / 95 + this.i * 31)
        const mid = noise2((x - this.surge) / 88, 50 + T / 26 + this.i * 17)
        const sm = noise2((x - this.surge * 1.3) / 31, 150 + T / 11 + this.i * 13)
        const env = sstep(-0.34, 0.52, big + 0.1 * A) * (1 - sstep(0.8, 1, e))
        const surge = Math.pow(sstep(0.28, 0.95, mid + 0.3 * sm), 2) * (0.5 + 2.1 * act)
        const p = Math.max(i - 1, 0) * 2,
          n = Math.min(i + 1, NODES - 1) * 2
        const st =
          Math.hypot(P[n] - P[p], P[n + 1] - P[p + 1]) / Math.max(1e-3, X0[n / 2] - X0[p / 2]) // stretched sheets thin out
        const b =
          F *
          env *
          (0.42 + 0.5 * sstep(-0.7, 0.8, mid) + 0.22 * sm + surge) *
          clamp(Math.pow(st, -0.45), 0.4, 1.25) *
          sstep(12, 105, P[i * 2 + 1]) // no detail survives directly overhead
        V[j] = Math.max(b, 0)
        V[j + 1] = sstep(0.3, 1.7, b) * (0.45 + 0.55 * sstep(-0.3, 0.6, sm)) * 0.7
        V[j + 2] =
          this.rayness *
          sstep(
            -0.55,
            0.5,
            noise2((x - this.surge * 0.5) / 130, 200 + T / 40 + this.i * 5) + 0.55 * A,
          )
      }
      /* Catmull-Rom subdivision where the line has been stretched */
      let o = 0
      const max = STRIPMAX * STRIDE
      for (let i = 0; i < NODES - 1 && o < max; i++) {
        const i0 = Math.max(i - 1, 0) * 2,
          i1 = i * 2,
          i2 = i1 + 2,
          i3 = Math.min(i + 2, NODES - 1) * 2
        const ax = P[i0],
          ay = P[i0 + 1],
          bx = P[i1],
          by = P[i1 + 1],
          cx = P[i2],
          cy = P[i2 + 1],
          dx = P[i3],
          dy = P[i3 + 1]
        const n = i === NODES - 2 ? 1 : clamp(Math.ceil(Math.hypot(cx - bx, cy - by) / 1.8), 1, 10)
        for (let q = 0; q < n && o < max; q++, o += STRIDE) {
          const t = q / n,
            t2 = t * t,
            t3 = t2 * t
          const px =
            0.5 *
            (2 * bx +
              (cx - ax) * t +
              (2 * ax - 5 * bx + 4 * cx - dx) * t2 +
              (3 * bx - ax - 3 * cx + dx) * t3)
          const py =
            0.5 *
            (2 * by +
              (cy - ay) * t +
              (2 * ay - 5 * by + 4 * cy - dy) * t2 +
              (3 * by - ay - 3 * cy + dy) * t3)
          let tx =
            cx - ax + 2 * (2 * ax - 5 * bx + 4 * cx - dx) * t + 3 * (3 * bx - ax - 3 * cx + dx) * t2
          let ty =
            cy - ay + 2 * (2 * ay - 5 * by + 4 * cy - dy) * t + 3 * (3 * by - ay - 3 * cy + dy) * t2
          const l = Math.hypot(tx, ty) || 1,
            nx = -ty / l,
            ny = tx / l,
            k = i * 3
          B[o] = px * c + py * s
          B[o + 1] = py * c - px * s // magnetic to geographic
          B[o + 2] = nx * c + ny * s
          B[o + 3] = ny * c - nx * s
          B[o + 4] = lerp(X0[i], X0[i + 1], t)
          B[o + 5] = lerp(V[k], V[k + 3], t)
          B[o + 6] = lerp(V[k + 1], V[k + 4], t)
          B[o + 7] = lerp(V[k + 2], V[k + 5], t)
        }
      }
      return o / STRIDE
    }
  }
  const arcs = Array.from({ length: ARCS }, (_, i) => new Arc(i))

  const cloud = {
    t: rnd() * 5000,
    x: rnd() * 400,
    y: rnd() * 400,
    cover: 0.3,
    ang: range(0.2, 0.9),
  }
  const cloudForce = Q.has('clouds') ? clamp(num('clouds', 0), 0, 1) : null

  let simTime = 0
  function simulate(dt) {
    simTime += dt
    Activity.step(dt)
    const A = Activity.level
    const goal = lerp(400, 168, sstep(0.05, 0.95, A)) + 30 * noise2(Activity.t / 220, 77)
    ovalY.v += (goal - ovalY.v) * (1 - Math.exp(-dt / (Activity.forced !== null ? 20 : 70)))
    sharedPh.v += (dt * (0.55 + 3.1 * Math.pow(clamp(A, 0, 1), 1.5))) / TAUS[0]
    for (const a of arcs) a.step(dt, A)
    cloud.t += dt
    const sp = 0.0036 * (1 + 0.4 * noise2(cloud.t / 700, 1))
    cloud.x += Math.cos(cloud.ang) * sp * dt
    cloud.y += Math.sin(cloud.ang) * sp * dt
    const c = sstep(-0.35, 1.0, noise2(cloud.t / 640, 12) + 0.35 * noise2(cloud.t / 170, 30))
    cloud.cover = cloudForce !== null ? cloudForce : c
  }

  /* =====================================================================================
   TIME: a night clock for interior Alaska (65.2 N, 147.5 W)
   The minutes and seconds always match the real world. If it is daylight there now, the
   scene is shifted by whole hours to the most recent dark evening.
   ===================================================================================== */
  const LAT = 65.2 * RAD,
    LON = -147.5
  const jdays = (ms) => ms / 86400000 + 2440587.5 - 2451545
  const lst = (ms) =>
    ((((280.46061837 + 360.98564736629 * jdays(ms) + LON) % 360) + 360) % 360) * RAD
  function sunAlt(ms) {
    const n = jdays(ms),
      L = (280.46 + 0.9856474 * n) * RAD,
      g = (357.528 + 0.9856003 * n) * RAD
    const l = L + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD,
      e = 23.439 * RAD
    const dec = Math.asin(Math.sin(e) * Math.sin(l)),
      ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l))
    return (
      Math.asin(
        Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(lst(ms) - ra),
      ) / RAD
    )
  }
  const HOUR = 3600000
  function pickOffset(now) {
    if (sunAlt(now) < -12 && sunAlt(now + HOUR / 3) < -12) return 0
    for (let k = 1; k < 24 * 220; k++) {
      const t = now - k * HOUR,
        solar = (((t / HOUR + LON / 15) % 24) + 24) % 24
      if (solar >= 21 && solar < 22 && sunAlt(t) < -13) return -k * HOUR
    }
    return 0
  }
  const skyStart = Date.now()
  let clockOffset = pickOffset(skyStart),
    dawnFade = 1,
    dawnState = 0
  const sceneNow = () => skyStart + upTime * 1000 + clockOffset

  /* =====================================================================================
   STARS: real bright stars of the northern sky (RA h, Dec deg, V mag, B-V) plus faint fill
   ===================================================================================== */
  const CAT = [
    2.53, 89.26, 1.98, 0.6, 14.845, 74.16, 2.08, 1.47, 15.345, 71.83, 3.05, 0.05, 17.537, 86.59,
    4.36, 0.02, 16.766, 82.04, 4.23, 0.89, 15.734, 77.79, 4.32, 0.04, 16.292, 75.76, 4.95, 0.37,
    11.062, 61.75, 1.79, 1.07, 11.031, 56.38, 2.37, -0.02, 11.897, 53.69, 2.44, 0, 12.257, 57.03,
    3.31, 0.08, 12.9, 55.96, 1.77, -0.02, 13.399, 54.93, 2.23, 0.02, 13.792, 49.31, 1.86, -0.19,
    11.161, 44.5, 3.01, 1.14, 10.285, 42.91, 3.45, 0.03, 10.372, 41.5, 3.05, 1.59, 9.548, 51.68,
    3.17, 0.46, 8.987, 48.04, 3.14, 0.19, 9.06, 47.16, 3.6, 0, 8.504, 60.72, 3.36, 0.84, 9.85,
    59.04, 3.8, 0.28, 9.525, 63.06, 3.67, 0.33, 11.767, 47.78, 3.71, 1.18, 11.308, 33.09, 3.48, 1.4,
    11.303, 31.53, 3.79, 0.59, 0.675, 56.54, 2.23, 1.17, 0.153, 59.15, 2.27, 0.34, 0.945, 60.72,
    2.47, -0.15, 1.43, 60.24, 2.68, 0.13, 1.907, 63.67, 3.38, -0.15, 0.818, 57.82, 3.44, 0.57,
    0.616, 53.9, 3.66, -0.2, 21.31, 62.59, 2.44, 0.22, 23.656, 77.63, 3.21, 1.03, 21.478, 70.56,
    3.23, -0.22, 22.181, 58.2, 3.35, 1.57, 20.755, 61.84, 3.43, 0.92, 22.828, 66.2, 3.52, 1.05,
    22.486, 58.42, 3.9, 0.6, 17.943, 51.49, 2.23, 1.52, 17.507, 52.3, 2.79, 0.98, 16.4, 61.51, 2.74,
    0.91, 17.146, 65.72, 3.17, -0.12, 15.415, 58.97, 3.29, 1.16, 19.209, 67.66, 3.07, 1, 14.073,
    64.38, 3.65, -0.05, 18.351, 72.73, 3.57, 0.49, 12.558, 69.79, 3.87, -0.13, 11.523, 69.33, 3.84,
    1.62, 17.892, 56.87, 3.75, 1.18, 19.803, 70.27, 3.83, 0.89, 16.031, 58.57, 4.01, 0.52, 17.537,
    55.18, 4.1, 0.25, 5.278, 46, 0.08, 0.8, 5.992, 44.95, 1.9, 0.03, 5.995, 37.21, 2.62, -0.08,
    4.95, 33.17, 2.69, 1.53, 5.033, 43.82, 2.99, 0.54, 5.109, 41.23, 3.17, -0.18, 5.992, 54.29,
    3.72, 1, 5.438, 28.61, 1.65, -0.13, 3.405, 49.86, 1.79, 0.48, 3.136, 40.96, 2.12, -0.05, 3.08,
    53.51, 2.93, 0.7, 3.715, 47.79, 3.01, -0.13, 3.964, 40.01, 2.89, -0.18, 3.902, 31.88, 2.85,
    0.12, 2.845, 55.9, 3.76, 1.68, 20.69, 45.28, 1.25, 0.09, 20.37, 40.26, 2.2, 0.68, 20.77, 33.97,
    2.46, 1.03, 19.75, 45.13, 2.87, -0.03, 19.512, 27.96, 3.08, 1.13, 21.216, 30.23, 3.2, 0.99,
    21.082, 43.93, 3.72, 1.65, 19.495, 51.73, 3.79, 0.14, 19.285, 53.37, 3.77, 0.96, 18.616, 38.78,
    0.03, 0, 18.835, 33.36, 3.45, 0, 18.982, 32.69, 3.24, -0.05, 0.14, 29.09, 2.06, -0.11, 1.162,
    35.62, 2.05, 1.58, 2.065, 42.33, 2.1, 1.37, 0.655, 30.86, 3.27, 1.28, 22.522, 50.28, 3.77, 0.01,
    2.159, 34.99, 3, 0.14, 14.261, 19.18, -0.04, 1.23, 14.75, 27.07, 2.37, 0.97, 15.032, 40.39, 3.5,
    0.97, 14.535, 38.31, 3.03, 0.19, 15.258, 33.32, 3.47, 0.95, 12.934, 38.32, 2.9, -0.12, 16.504,
    21.49, 2.77, 0.94, 16.688, 31.6, 2.81, 0.65, 16.715, 38.92, 3.48, 0.92, 17.251, 36.81, 3.16,
    1.44, 17.658, 46.01, 3.8, -0.18, 16.329, 46.31, 3.89, -0.15, 17.774, 27.72, 3.42, 0.75, 15.578,
    26.71, 2.23, -0.02, 7.577, 31.89, 1.58, 0.03, 7.755, 28.03, 1.14, 1, 9.351, 34.39, 3.13, 1.55,
    10.139, 11.97, 1.35, -0.11, 10.333, 19.84, 2, 1.15, 11.818, 14.57, 2.13, 0.09, 11.235, 20.52,
    2.56, 0.12, 5.057, 60.44, 4.03, 0.92, 4.901, 66.34, 4.29, 0.03, 23.063, 28.08, 2.42, 1.67,
  ]
  function buildStars() {
    const r = mulberry(90210),
      out = [],
      push = (v, m, bv) => out.push(v[0], v[1], v[2], m, bv, r())
    for (let i = 0; i < CAT.length; i += 4) {
      const a = CAT[i] * 15 * RAD,
        d = CAT[i + 1] * RAD
      push(
        [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)],
        CAT[i + 2],
        CAT[i + 3],
      )
    }
    const gp = [-0.8676661, -0.1980764, 0.4559838] // north galactic pole
    let n = 0
    while (n < 5200) {
      const z = r() * 1.35 - 0.35,
        a = r() * TAU,
        q = Math.sqrt(1 - z * z),
        v = [q * Math.cos(a), q * Math.sin(a), z]
      const b = Math.abs(v[0] * gp[0] + v[1] * gp[1] + v[2] * gp[2])
      if (r() > 0.42 + 0.58 * Math.exp((-b * b) / 0.09)) continue
      const m = 6.9 + Math.log10(Math.max(r(), 7e-4)) / 0.5 // star counts rise about 3.2x per magnitude
      push(v, Math.max(m, 3.9), clamp(0.55 + (r() + r() + r() - 1.5) * 0.9, -0.25, 1.7))
      n++
    }
    return new Float32Array(out)
  }

  /* =====================================================================================
   LANDSCAPE: drawn once in azimuth/elevation space.  R = snow albedo, G = haze, A = cover
   ===================================================================================== */
  const LAND = { azHalf: 90, elTop: 14, elBot: -31, w: 4096, h: 1024 }
  function buildLand() {
    const c = document.createElement('canvas')
    c.width = LAND.w
    c.height = LAND.h
    const g = c.getContext('2d'),
      k = LAND.w / (2 * LAND.azHalf),
      r = mulberry(4417)
    const X = (az) => (az + LAND.azHalf) * k,
      Y = (el) => (LAND.elTop - el) * k
    const tab = Array.from({ length: 1024 }, () => r() * 2 - 1)
    const n1 = (x) => {
      const i = Math.floor(x),
        f = x - i,
        u = f * f * (3 - 2 * f)
      return lerp(tab[i & 1023], tab[(i + 1) & 1023], u)
    }
    const fbm = (x, o) => {
      let s = 0,
        a = 0.5,
        f = 1
      for (let i = 0; i < o; i++) {
        s += a * n1(x * f + i * 137.3)
        a *= 0.5
        f *= 2.03
      }
      return s
    }
    const ridge = (el, fill) => {
      g.fillStyle = fill
      g.beginPath()
      g.moveTo(0, LAND.h)
      for (let x = 0; x <= LAND.w; x += 1) g.lineTo(x, Y(el(x / k - LAND.azHalf)))
      g.lineTo(LAND.w, LAND.h)
      g.fill()
    }
    const bump = (a, c, w) => Math.exp(-(((a - c) / w) ** 2))
    /* far range, then forested hills */
    ridge(
      (a) =>
        0.9 +
        1.5 * bump(a, -34, 17) +
        2.0 * bump(a, 21, 13) +
        1.25 * bump(a, 43, 15) +
        0.55 * bump(a, -8, 9) +
        1.0 * fbm(a / 9 + 60, 6) +
        0.3 * Math.abs(fbm(a / 2.4 + 20, 4)),
      'rgb(26,128,0)',
    )
    ridge(
      (a) =>
        0.35 +
        1.0 * bump(a, -50, 20) +
        0.8 * bump(a, 52, 17) +
        0.75 * fbm(a / 11 + 200, 5) +
        0.1 * r(),
      'rgb(11,58,0)',
    )
    ridge((a) => -0.2 + 0.7 * fbm(a / 8 + 330, 4) + 0.2 * r() * r(), 'rgb(7,30,0)')

    /* black spruce: narrow, ragged, drooping, often with a club top */
    const spruce = (az, base, ht, fill, lean) => {
      const x = X(az),
        y0 = Y(base),
        H = ht * k,
        w = H * (0.085 + 0.06 * r()),
        n = Math.max(5, Math.round(H / 3.2))
      const club = r() < 0.4 ? 0.35 + 0.4 * r() : 0
      g.fillStyle = fill
      g.beginPath()
      g.moveTo(x + lean * H, y0 - H)
      const side = (s) => {
        for (let j = 1; j <= n; j++) {
          const t = j / n,
            ww =
              w *
              (Math.pow(t, 0.75) * (0.72 + 0.28 * t) +
                club * Math.exp(-(((t - 0.1) / 0.07) ** 2)) * 0.55)
          const y = y0 - H * (1 - t * 0.96),
            lx = x + lean * H * (1 - t)
          g.lineTo(lx + s * ww * (0.5 + 0.75 * r()), y + (H / n) * (0.15 + 0.6 * r()))
          g.lineTo(lx + s * ww * (0.12 + 0.32 * r()), y + (H / n) * 0.2)
        }
      }
      side(1)
      g.lineTo(x, y0 + 3)
      const save = []
      const lt = g.lineTo.bind(g)
      g.lineTo = (a, b) => save.push([a, b])
      side(-1)
      delete g.lineTo
      for (let j = save.length - 1; j >= 0; j--) lt(save[j][0], save[j][1])
      g.fill()
      g.fillRect(x - Math.max(0.5, H * 0.006), y0 - H * 0.5, Math.max(1, H * 0.012), H * 0.52)
    }
    /* forest edge, far to near */
    for (const [cnt, el, hm, hv, col, jag] of [
      [2400, -0.6, 0.85, 1.1, 'rgb(6,17,0)', 0.7],
      [1150, -1.15, 1.5, 2.4, 'rgb(4,8,0)', 0.9],
      [360, -1.9, 2.3, 4.4, 'rgb(3,3,0)', 1],
    ]) {
      ridge((a) => el - 0.05 + 0.28 * fbm(a / 6 + el * 90, 3), col)
      for (let i = 0; i < cnt; i++) {
        const az = r() * 178 - 89,
          dens = fbm(az / 11 + el * 50 + 400, 3)
        if (dens < -0.12 + 0.22 * (r() - 0.5)) continue
        const h = (hm + hv * r() * r()) * (1 + jag * dens * 1.6)
        spruce(az, el - 0.35 * r(), Math.max(0.2, h), col, (r() - 0.5) * 0.05)
      }
    }
    /* snowy clearing */
    const edge = (a) =>
      -2.35 -
      1.1 * bump(a, 7, 26) +
      0.55 * fbm(a / 7 + 700, 4) +
      1.0 * bump(a, -62, 22) +
      0.8 * bump(a, 66, 24)
    g.save()
    g.beginPath()
    g.moveTo(0, LAND.h)
    for (let x = 0; x <= LAND.w; x += 2) g.lineTo(x, Y(Math.min(edge(x / k - 90) - 0.35, -1.9)))
    g.lineTo(LAND.w, LAND.h)
    g.clip()
    const gr = g.createLinearGradient(0, Y(-2), 0, Y(-20))
    gr.addColorStop(0, 'rgb(40,12,0)')
    gr.addColorStop(0.25, 'rgb(62,6,0)')
    gr.addColorStop(1, 'rgb(48,0,0)')
    g.fillStyle = gr
    g.fillRect(0, 0, LAND.w, LAND.h)
    for (let i = 0; i < 900; i++) {
      // soft drifts and shadowed hollows
      const el = -2.2 - 19 * r() * r(),
        s = (0.5 + 2.6 * r()) * (0.5 - el * 0.11),
        d = r() < 0.6
      const x = X(r() * 180 - 90),
        y = Y(el),
        rx = s * k * 1.7,
        ry = s * k * 0.16
      g.save()
      g.translate(x, y)
      g.scale(rx, ry)
      const q = g.createRadialGradient(0, 0, 0, 0, 0, 1)
      q.addColorStop(0, d ? 'rgba(18,2,0,.42)' : 'rgba(82,4,0,.22)')
      q.addColorStop(1, d ? 'rgba(18,2,0,0)' : 'rgba(82,4,0,0)')
      g.fillStyle = q
      g.fillRect(-1, -1, 2, 2)
      g.restore()
    }
    g.restore()
    /* willow scrub and a few nearer trees */
    for (let i = 0; i < 380; i++) {
      const az = r() * 178 - 89,
        near = r() * r(),
        el = -2.5 - 7 * near,
        dens = fbm(az / 9 + 900, 3) + (0.22 * Math.abs(az)) / 60
      if (dens < 0.05) continue
      const x = X(az),
        y = Y(el),
        H = (0.35 + 1.1 * near + 0.5 * r()) * k,
        st = 5 + Math.floor(r() * 11)
      g.strokeStyle = 'rgba(5,1,0,.5)'
      g.lineWidth = 0.6 + 1.1 * near
      for (let s = 0; s < st; s++) {
        const a = (r() - 0.5) * 1.5,
          l = H * (0.25 + 0.8 * r())
        g.beginPath()
        g.moveTo(x + (r() - 0.5) * H * 1.1, y)
        g.quadraticCurveTo(x + a * l * 0.55, y - l * 0.6, x + a * l * 1.1, y - l)
        g.stroke()
      }
    }
    const nearTrees = [
      [-48, -3.6, 8.4],
      [-45.4, -3.4, 6.2],
      [-51.5, -3.9, 10.6],
      [-57.5, -3.7, 7.2],
      [-61, -4, 9.6],
      [-41.7, -3.1, 4.9],
      [-36.6, -2.9, 3.6],
      [-65, -4, 8.4],
      [-70, -4, 9],
      [31.5, -2.7, 3.3],
      [34, -2.9, 4.4],
      [39.4, -3.2, 6.3],
      [41.2, -3.1, 4.4],
      [46.5, -3.6, 8.2],
      [48.4, -3.5, 6.1],
      [52.4, -3.8, 9.6],
      [57.5, -3.8, 7.7],
      [64, -4, 8.2],
      [70, -4, 8],
      [-14.5, -2.7, 1.9],
      [12, -2.6, 1.5],
      [15.4, -2.7, 2.3],
    ]
    for (const [a, b, h] of nearTrees)
      spruce(a + (r() - 0.5), b, h, 'rgb(3,2,0)', (r() - 0.5) * 0.05)
    return c
  }

  /* =====================================================================================
   SHADERS
   ===================================================================================== */
  const AZM = 1.8,
    LR0 = Math.log(24),
    LR1 = Math.log(1050),
    H0 = 86,
    H1 = 400
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
#define PI 3.14159265
const float AZM=${AZM.toFixed(4)}, LR0=${LR0.toFixed(6)}, LR1=${LR1.toFixed(6)};
uniform vec4 uCam; uniform float uCamAz;
float h21(ivec2 p){ uvec2 q=uvec2(p)*uvec2(1597334673u,3812015801u); uint n=(q.x^q.y)*1597334673u; n^=n>>15; n*=2246822519u; n^=n>>13; return float(n>>8)*(1./16777216.); }
float vn(vec2 p){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h21(i),h21(i+ivec2(1,0)),f.x),mix(h21(i+ivec2(0,1)),h21(i+ivec2(1,1)),f.x),f.y); }
vec3 rayDir(vec2 n){
  vec2 p=n*vec2(uCam.y,1.)*uCam.x; float r=length(p), th=atan(uCam.w*r)/uCam.w; vec2 u=r>1e-5?p/r:vec2(0.);
  vec3 c=vec3(u*sin(th),cos(th)); float cp=cos(uCam.z), sp=sin(uCam.z);
  vec3 w=vec3(c.x,c.z*cp-c.y*sp,c.z*sp+c.y*cp); float ca=cos(uCamAz), sa=sin(uCamAz);
  return vec3(w.x*ca+w.y*sa,w.y*ca-w.x*sa,w.z);
}
vec3 toNdc(vec3 d){                                  // xy = ndc, z = 1 if in front of the lens
  float ca=cos(uCamAz), sa=sin(uCamAz), cp=cos(uCam.z), sp=sin(uCam.z);
  vec3 w=vec3(d.x*ca-d.y*sa,d.x*sa+d.y*ca,d.z); vec3 c=vec3(w.x,w.z*cp-w.y*sp,w.y*cp+w.z*sp);
  float th=acos(clamp(c.z,-1.,1.)); if(uCam.w*th>1.5) return vec3(9.,9.,0.);
  float r=tan(uCam.w*th)/uCam.w, l=length(c.xy); vec2 u=l>1e-6?c.xy/l:vec2(0.);
  return vec3(u*r/uCam.x/vec2(uCam.y,1.),1.);
}
vec3 extinct(float sinEl){                           // atmospheric extinction toward the horizon
  float s=max(sinEl,0.), am=1./(s+.50572*pow(degrees(asin(s))+6.07995,-1.6364)); return exp(-vec3(.075,.105,.17)*(am-1.));
}
`
  const VS_FULL =
    HEAD +
    `out vec2 vUv; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); vUv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`
  const SRC = {
    /* electron flux of one arc, splatted into the polar footprint map */
    strip: [
      HEAD +
        `
layout(location=0) in vec4 a0; layout(location=1) in vec4 a1; layout(location=2) in vec4 b0; layout(location=3) in vec4 b1;
out float vX,vS,vB,vH,vRay,vW;
vec2 polar(vec2 p){ return vec2(atan(p.x,p.y),log(max(length(p),1.))); }
void main(){
  bool e=(gl_VertexID>>1)==1; vec4 a=e?b0:a0, b=e?b1:a1; float side=float(gl_VertexID&1)*2.-1.;
  float r=length(a.xy); vec2 er=a.xy/max(r,1.), ea=vec2(er.y,-er.x);
  float wr=.0095*r+.5, wa=.0016*r+.12, nr=dot(a.zw,er), na=dot(a.zw,ea);
  float w=sqrt(nr*nr*wr*wr+na*na*wa*wa);
  vec2 q=polar(a.xy+a.zw*side*3.*w), k0=polar(a0.xy), k1=polar(b0.xy);
  gl_Position=vec4(q.x/AZM,(q.y-LR0)/(LR1-LR0)*2.-1.,0.,1.);
  if(abs(k0.x-k1.x)>1.||abs(q.x-(e?k1.x:k0.x))>1.) gl_Position=vec4(3.,3.,0.,1.);
  vX=side*3.; vS=b.x; vB=b.y; vH=b.z; vRay=b.w; vW=w;
}`,
      HEAD +
        `
in float vX,vS,vB,vH,vRay,vW; out vec4 o; uniform vec4 uRay; /* offset, time, seed, activity */
void main(){
  float s=vS-uRay.x, fw=fwidth(vS)+1e-4, t=uRay.y, z=uRay.z;
  float n0=vn(vec2(s*.071,z+t*.045)), n1=vn(vec2(s*.21,z+31.+t*.13)), n2=vn(vec2(s*.62,z+67.+t*.27)), n3=vn(vec2(s*1.75,z+93.+t*.5)), n4=vn(vec2(s*4.9,z+131.+t*.8));
  n2=mix(n2,.5,smoothstep(.5,1.3,fw)); n3=mix(n3,.5,smoothstep(.18,.5,fw)); n4=mix(n4,.5,smoothstep(.05,.18,fw));
  float r=n0*.20+n1*.25+n2*.28+n3*.19+n4*.08;
  float ray=pow(smoothstep(.16,.84,r),1.45)*2.3;
  float body=mix(1.,ray,vRay*(.50-.02*uRay.w));
  float tall=pow(smoothstep(.36,.8,n0*.38+n1*.4+n2*.22),1.6)*vRay;
  float d=vB*(exp(-.5*vX*vX)-.0111)/(vW*2.48);
  o=vec4(d*body, d*body*vH, d*(.05+1.15*tall*(.35+ray*.35))*(1.-.45*uRay.w), 0.);
}`,
    ],
    down: [
      VS_FULL,
      HEAD +
        `in vec2 vUv; out vec4 o; uniform sampler2D uT; void main(){ vec2 p=1./vec2(textureSize(uT,0));
  o=.25*(texture(uT,vUv+p*vec2(-1,-1))+texture(uT,vUv+p*vec2(1,-1))+texture(uT,vUv+p*vec2(-1,1))+texture(uT,vUv+p)); }`,
    ],
    blur: [
      VS_FULL,
      HEAD +
        `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uD; void main(){ vec4 c=vec4(0.); float w=0.;
  for(int i=-7;i<=7;i++){ float x=float(i), k=exp(-x*x/18.); c+=k*texture(uT,vUv+uD*x); w+=k; } o=c/w; }`,
    ],
    /* slow glow left by the curtains (r), diffuse oval and pulsating patches (g) */
    halo: [
      VS_FULL,
      HEAD +
        `in vec2 vUv; out vec4 o; uniform sampler2D uT,uP; uniform vec4 uK; /* aSlow aFast time pulsate */
uniform vec4 uO; /* ovalY, density, magDecl, drift */
void main(){
  float az=(vUv.x*2.-1.)*AZM, r=exp(mix(LR0,LR1,vUv.y)); vec2 g=r*vec2(sin(az),cos(az));
  float c=cos(uO.z), s=sin(uO.z); vec2 m=vec2(g.x*c-g.y*s,g.x*s+g.y*c);
  float y=m.y-uO.x-m.x*m.x/5200., t=uK.z;
  vec2 q=vec2(m.x+uO.w,m.y)/vec2(210.,95.);
  float w=vn(q*.8+vec2(3.,t*.006)), p=vn(q+vec2(w*1.7,t*.011))*.6+vn(q*2.3+vec2(t*.017,w*2.))*.4;
  float band=exp(-.5*pow(y/(y>0.?170.:75.),2.));
  float dif=uO.y*band*(.35+1.3*smoothstep(.25,.8,p));
  vec2 pq=vec2(m.x+uO.w*1.6,m.y)/vec2(74.,40.); pq+=1.1*vec2(vn(pq*.7+9.),vn(pq*.7+31.)); ivec2 id=ivec2(floor(pq)); float pul=0.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ ivec2 k=id+ivec2(i,j); float h=h21(k), h2=h21(k+91), h3=h21(k+417);
    vec2 d=pq-vec2(k)-vec2(h,h2); float per=mix(6.,17.,h3), on=pow(.5+.5*sin(t*6.2832/per+h*40.),3.);
    pul+=exp(-dot(d,d)*mix(3.5,9.,h2))*on*step(.35,h3); }
  dif+=uK.w*pul*band*7.5e-4;
  vec4 a=texture(uT,vUv), b=texture(uP,vUv);
  o=vec4(mix(b.r,a.r,uK.x),mix(b.g,dif,uK.y),mix(b.b,a.b,uK.x),0.);
}`,
    ],
    /* line-of-sight integral through the emitting layer */
    march: [
      VS_FULL,
      HEAD +
        `in vec2 vUv; out vec4 o; uniform sampler2D uFoot,uHalo,uPA,uPB; uniform float uFrame,uSteps; uniform vec2 uMag;
void main(){
  vec3 d=rayDir(vUv*2.-1.); float ch=length(d.xy), te=d.z/ch; o=vec4(0.,0.,0.,1.); if(te<-.03) return;
  te=max(te,.004); vec2 hd=d.xy/ch; const float RE=6371.;
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uFrame*.6180340);
  vec3 c=vec3(0.); int N=int(uSteps);
  for(int i=0;i<N;i++){
    float u=(float(i)+j)/uSteps, h=${H0}.+${H1 - H0}.*pow(u,1.7), dh=${((H1 - H0) * 1.7).toFixed(2)}*pow(u,.7)/uSteps;
    float q=sqrt(te*te+2.*h/RE), r=RE*(q-te), ds=dh/(q*ch);
    vec2 p=hd*r+uMag*(h-105.); float lr=.5*log(dot(p,p)); if(lr>LR1) break;
    vec2 uv=vec2(atan(p.x,p.y)/(2.*AZM)+.5,(lr-LR0)/(LR1-LR0));
    vec4 f=textureLod(uFoot,uv,0.), g=textureLod(uHalo,uv,0.), a=textureLod(uPA,vec2(u,.5),0.), b=textureLod(uPB,vec2(u,.5),0.);
    float gr=f.r*a.r+f.g*a.g*.8+f.b*a.b+g.r*.17*a.a+g.g*a.a;
    float pk=f.g*b.r, rd=(g.b*.30+f.b*.05+g.g*.04)*b.g, vi=f.b*b.b;
    c+=ds*(gr*vec3(.225,.95,.385)+pk*vec3(.92,.26,.60)+rd*vec3(.80,.13,.16)+vi*vec3(.30,.17,.62));
  }
  o=vec4(c,1.);
}`,
    ],
    mixp: [
      VS_FULL,
      HEAD +
        `in vec2 vUv; out vec4 o; uniform sampler2D uT,uP; uniform float uA; void main(){ o=mix(texture(uP,vUv),texture(uT,vUv),uA); }`,
    ],
    cloud: [
      VS_FULL,
      HEAD +
        `in vec2 vUv; out vec4 o; uniform vec4 uW; /* offset xy, cover, time */
float fb(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.62,1.18,-1.18,1.62)*p+17.3; a*=.5; } return s/.97; }
void main(){
  vec3 d=rayDir(vUv*2.-1.); if(d.z<-.02){ o=vec4(0.); return; }
  float z=max(d.z,0.); vec2 p=d.xy/(z+.09+.02/(z+.12))*1.15; vec2 q=vec2(p.x*.78+p.y*.62,(-p.x*.62+p.y*.78)*1.75)*.62+uW.xy;
  float t=uW.w; vec2 w=vec2(fb(q*.8+vec2(t*.0011,4.)),fb(q*.8+vec2(9.,-t*.0009)));
  float big=fb(q*.33+vec2(t*.0006,40.)), n=fb(q+1.5*w+vec2(-t*.0008,t*.0005));
  float c=n*.62+big*.38, e=mix(.70,.40,uW.z);
  float tau=smoothstep(e,e+.30,c); tau*=tau*mix(.8,1.9,uW.z)*(1.+.35/(z+.25));
  o=vec4(1.-exp(-tau),fb(q*2.7+w*2.),0.,1.);
}`,
    ],
    /* everything in front of the lens, in linear light */
    scene: [
      VS_FULL,
      HEAD +
        `in vec2 vUv; out vec4 o; uniform sampler2D uAur,uGlow,uCloud,uLand,uAvg; uniform vec3 uEq[3];
void main(){
  vec3 d=rayDir(vUv*2.-1.); float el=asin(clamp(d.z,-1.,1.)), e=max(el,0.), az=atan(d.x,d.y); vec3 T=extinct(d.z);
  vec2 px=1./vec2(textureSize(uAur,0));
  vec3 a=texture(uAur,vUv).rgb*.36+(texture(uAur,vUv+px*vec2(0.,1.1)).rgb+texture(uAur,vUv-px*vec2(0.,1.1)).rgb)*.23
        +(texture(uAur,vUv+px*vec2(0.,2.3)).rgb+texture(uAur,vUv-px*vec2(0.,2.3)).rgb)*.09;
  vec3 glow=texture(uGlow,vUv).rgb, avg=texture(uAvg,vec2(.5)).rgb;
  /* natural night sky: airglow, faint Milky Way, thin haze, one far-off settlement */
  vec3 sky=vec3(.0043,.0053,.0074);
  sky+=vec3(.0034,.0052,.0044)*exp(-pow((e-.17)/.17,2.))+vec3(.0040,.0046,.0044)*exp(-e/.085);
  sky+=vec3(.0105,.0066,.0030)*exp(-pow((az+.62)/.30,2.))*exp(-e/.055);
  vec3 q=vec3(dot(uEq[0],d),dot(uEq[1],d),dot(uEq[2],d)); float gb=dot(q,vec3(-.8676661,-.1980764,.4559838));
  float mw=exp(-gb*gb/.028)*(.45+.55*vn(q.xy*7.+q.z*5.)+.4*vn(q.yz*17.+q.x*9.)); sky+=vec3(.0021,.0021,.0025)*mw*T;
  vec3 aur=a*T+glow*.045;
  vec4 cl=texture(uCloud,vUv); float k=cl.r*(1.-.35*exp(-e/.05));
  vec3 lit=glow*T*.62+avg*.30+vec3(.0050,.0058,.0070)+vec3(.0060,.0040,.0020)*exp(-pow((az+.62)/.45,2.))*exp(-e/.12);
  vec3 c=mix(sky+aur,lit*(.72+.5*cl.g)+aur*.16,k);
  vec4 L=texture(uLand,vUv);
  vec3 amb=avg*.44/(1.+dot(avg,vec3(.8)))+vec3(.0034,.0042,.0054); vec3 hz=vec3(.0046,.0054,.0060)+glow*.045+avg*.025;
  c=c*(1.-L.a)+L.r*amb*1.05+L.g*hz*.72;
  o=vec4(c,1.);
}`,
    ],
    star: [
      HEAD +
        `layout(location=0) in vec4 a; layout(location=1) in vec2 b; uniform mat3 uSky; uniform float uT,uPx; uniform sampler2D uCloud; out vec3 vC; out float vSz;
void main(){
  vec3 d=uSky*a.xyz, n=toNdc(d); float m=a.w; gl_Position=vec4(n.xy,0.,1.); gl_PointSize=1.;
  if(n.z<.5||d.z<.004||abs(n.x)>1.02||abs(n.y)>1.02){ gl_Position=vec4(3.,3.,0.,1.); return; }
  float low=exp(-d.z/.22), f1=.9+2.3*fract(b.y*71.3), f2=2.1+3.1*fract(b.y*191.7);
  float tw=1.+(.05+.24*low)*(sin(uT*f1+b.y*80.)*.6+sin(uT*f2+b.y*310.)*.4);
  float k=textureLod(uCloud,n.xy*.5+.5,0.).r, bv=clamp(b.x,-.3,1.8);
  vec3 col=mix(vec3(.74,.87,1.18),vec3(1.22,.94,.64),smoothstep(-.3,1.7,bv));
  float F=pow(10.,-.4*(m-2.))*.62*tw; F=F/(1.+F*.16);
  vC=col*F*extinct(d.z)*pow(1.-k,1.6)*uPx; vSz=5.+4.*smoothstep(2.6,0.,m); gl_PointSize=vSz;
}`,
      HEAD +
        `in vec3 vC; in float vSz; out vec4 o; uniform sampler2D uLand; uniform vec2 uRes;
void main(){ vec2 p=(gl_PointCoord-.5)*vSz; float r2=dot(p,p), g=exp(-r2/.85)*.70+exp(-r2/5.)*.045*smoothstep(5.,9.,vSz);
  o=vec4(vC*g*(1.-texture(uLand,gl_FragCoord.xy/uRes).a),0.); }`,
    ],
    /* meteors and satellites, positions computed on the CPU */
    streak: [
      HEAD +
        `layout(location=0) in vec4 a; uniform sampler2D uCloud; out vec2 v; void main(){ v=a.zw*vec2(1.,1.-textureLod(uCloud,a.xy*.5+.5,0.).r); gl_Position=vec4(a.xy,0.,1.); }`,
      HEAD +
        `in vec2 v; out vec4 o; uniform sampler2D uLand; uniform vec2 uRes; uniform vec3 uC;
void main(){ o=vec4(uC*v.y*exp(-v.x*v.x*3.2)*(1.-texture(uLand,gl_FragCoord.xy/uRes).a),0.); }`,
    ],
    /* light meter: rgb = mean aurora light (fast), a = metered level (slow) */
    meter: [
      VS_FULL,
      HEAD +
        `in vec2 vUv; out vec4 o; uniform sampler2D uT,uP; uniform vec2 uA; void main(){ vec3 c=vec3(0.);
  for(int y=0;y<6;y++)for(int x=0;x<8;x++) c+=textureLod(uT,vec2((float(x)+.5)/8.,.14+.86*(float(y)+.5)/6.),0.).rgb; c/=48.;
  vec4 p=texelFetch(uP,ivec2(0),0); o=vec4(mix(p.rgb,c,uA.x),mix(p.a,dot(c,vec3(.25,.6,.15)),uA.y)); }`,
    ],
    land: [
      VS_FULL,
      HEAD +
        `in vec2 vUv; out vec4 o; uniform sampler2D uT; void main(){ o=vec4(0.); vec2 px=1./vec2(textureSize(uT,0));
  vec2 res=1./vec2(dFdx(vUv.x),dFdy(vUv.y));
  for(int y=0;y<3;y++)for(int x=0;x<3;x++){ vec3 d=rayDir((vUv+(vec2(x,y)-1.)/3./res)*2.-1.);
    float az=degrees(atan(d.x,d.y)-uCamAz), el=degrees(asin(clamp(d.z,-1.,1.)));
    vec2 uv=vec2((az+${LAND.azHalf}.)/${2 * LAND.azHalf}.,(${LAND.elTop}.-el)/${LAND.elTop - LAND.elBot}.);
    if(uv.y>0.) o+=textureLod(uT,vec2(uv.x,min(uv.y,.998)),.6); } o/=9.; }`,
    ],
    /* the camera itself */
    post: [
      VS_FULL,
      HEAD +
        `in vec2 vUv; out vec4 o; uniform sampler2D uT,uAvg,uNoise; uniform vec2 uRes; uniform float uFr;
vec3 S(vec2 u){ return texture(uT,u).rgb; }
vec4 G(ivec2 p,int s){ ivec2 o=ivec2(h21(ivec2(s,7))*512.,h21(ivec2(s,91))*512.); return (texelFetch(uNoise,(p+o)&511,0)-.5)*3.2; }
void main(){
  vec2 px=1./uRes; vec2 c0=(vUv*2.-1.)*vec2(uRes.x/uRes.y,1.); float r2=dot(c0,c0)/(1.+uRes.x*uRes.x/uRes.y/uRes.y);
  /* slight defocus, a little worse toward the corners */
  float R=.55+.55*r2; vec2 a=px*R, b=px*R*.7071;
  vec3 c=S(vUv)*.28+(S(vUv+vec2(a.x,0.))+S(vUv-vec2(a.x,0.))+S(vUv+vec2(0.,a.y))+S(vUv-vec2(0.,a.y)))*.105
    +(S(vUv+b)+S(vUv-b)+S(vUv+vec2(b.x,-b.y))+S(vUv+vec2(-b.x,b.y)))*.075;
  /* chroma is carried at lower resolution than luma */
  vec2 w=px*2.6; vec3 m=(S(vUv+w)+S(vUv-w)+S(vUv+vec2(w.x,-w.y))+S(vUv+vec2(-w.x,w.y))+c)*.2; const vec3 Y=vec3(.2126,.7152,.0722);
  float l=dot(c,Y), lm=dot(m,Y); c=mix(c,m*(l/max(lm,1e-5)),.6);
  c*=1.-.40*r2-.10*r2*r2;
  float lv=texelFetch(uAvg,ivec2(0),0).a, E=2.6*pow(.026/(.026+lv),.56); c*=E;
  /* photon and read noise, partly held over by in-camera denoising */
  ivec2 ip=ivec2(gl_FragCoord.xy); int f=int(uFr), f2=f/3; l=dot(c,Y);
  float sg=sqrt(l*.0013+.0000052); vec4 gn=G(ip/2,f+17); float ln=G(ip,f).r*.75+G(ip,f2+4001).g*.55; vec3 cn=vec3(gn.b,gn.r*.5,gn.a);
  c+=sg*(ln+cn*.42);
  c=max(c+.0011,0.);
  /* soft shoulder, slight desaturation as the sensor nears full well */
  c=1.-exp(-c*1.12); l=dot(c,Y); c=mix(c,vec3(l),.05+.20*smoothstep(.3,.95,l));
  c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
  o=vec4(c*.955+vec3(.012,.0135,.015),1.);
}`,
    ],
    /* smooth B-spline upscale from feed resolution to the display, as a player would show it */
    view: [
      VS_FULL,
      HEAD +
        `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uRes; uniform float uFr,uFade;
void main(){
  vec2 p=vUv*uRes-.5, i=floor(p), f=p-i, f2=f*f, f3=f2*f;
  vec2 w0=(1.-3.*f+3.*f2-f3)/6., w1=(4.-6.*f2+3.*f3)/6., w2=(1.+3.*f+3.*f2-3.*f3)/6., w3=f3/6., g0=w0+w1, g1=w2+w3;
  vec2 a=(i-.5+w1/g0)/uRes, b=(i+1.5+w3/g1)/uRes;
  vec3 c=g0.y*(g0.x*texture(uT,a).rgb+g1.x*texture(uT,vec2(b.x,a.y)).rgb)+g1.y*(g0.x*texture(uT,vec2(a.x,b.y)).rgb+g1.x*texture(uT,b).rgb);
  c=mix(c,texture(uT,vUv).rgb,.35);
  o=vec4(c*uFade+(h21(ivec2(gl_FragCoord.xy)+int(uFr)*13)-.5)/255.,1.);
}`,
    ],
  }

  /* =====================================================================================
   RENDERER
   ===================================================================================== */
  const cv = canvas,
    cam = canvas
  const FW = 2048,
    FH = 320,
    HW = 512,
    HH = 80
  const MAGD = 14 * RAD,
    DIP = Math.tan(12.6 * RAD),
    CAM_AZ = 5 * RAD,
    LENS_K = 0.87
  let gl,
    P = {},
    T = {},
    vaoEmpty,
    vaoStrip,
    bufStrip,
    vaoStar,
    bufStar,
    nStar,
    vaoStreak,
    bufStreak,
    texLand,
    texPA,
    texPB,
    texNoise
  let W = 0,
    H = 0,
    CW = 0,
    CH = 0,
    camU = [0, 0, 0, 0],
    frame = 0,
    fresh = true,
    steps = 60,
    quality = 1

  function program(name) {
    const [vs, fs] = SRC[name],
      p = gl.createProgram()
    for (const [ty, s] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const o = gl.createShader(ty)
      gl.shaderSource(o, s)
      gl.compileShader(o)
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost())
        throw new Error(name + ': ' + gl.getShaderInfoLog(o))
      gl.attachShader(p, o)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(name + ': ' + gl.getProgramInfoLog(p))
    const u = {},
      n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS)
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i),
        b = a.name.replace('[0]', '')
      u[b] = gl.getUniformLocation(p, a.name)
    }
    return { p, u }
  }
  function target(w, h, fmt = gl.RGBA16F) {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
    const f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    return { t, f, w, h }
  }
  const drop = (o) => {
    if (o) {
      gl.deleteTexture(o.t)
      gl.deleteFramebuffer(o.f)
    }
  }
  const pair = (w, h) => {
    const o = {
      a: target(w, h),
      b: target(w, h),
      swap() {
        const x = o.a
        o.a = o.b
        o.b = x
      },
    }
    return o
  }

  /* altitude emission profiles, indexed by the march coordinate */
  function profiles() {
    const n = 256,
      A = new Float32Array(n * 4),
      B = new Float32Array(n * 4)
    const ch = (h, p, s) => {
      const z = (h - p) / s
      return Math.exp(1 - z - Math.exp(-z))
    }
    for (let i = 0; i < n; i++) {
      const h = H0 + (H1 - H0) * Math.pow(i / (n - 1), 1.7),
        j = i * 4
      A[j] = 0.84 * ch(h, 112, 9) + 0.17 * ch(h, 132, 21) // green, ordinary flux
      A[j + 1] = ch(h, 105, 6) // green, energetic flux
      A[j + 2] = 0.42 * ch(h, 124, 16) + 0.4 * ch(h, 152, 32) // green, tall soft rays
      A[j + 3] = 0.9 * ch(h, 119, 13) + 0.12 * ch(h, 160, 40) // green, diffuse
      B[j] = ch(h, 97.5, 3.6) // N2 pink lower border
      B[j + 1] = ch(h, 236, 46) // O red
      B[j + 2] = ch(h, 190, 42) * 0.3 + 0.12 * ch(h, 112, 12) // N2+ violet
    }
    const mk = (d) => {
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, n, 1, 0, gl.RGBA, gl.FLOAT, d)
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR)
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
      return t
    }
    texPA = mk(A)
    texPB = mk(B)
  }

  /* sensor grain: lightly correlated noise, re-placed at random every frame */
  function grain() {
    const n = 512,
      r = mulberry(771),
      raw = new Float32Array(n * n * 4),
      out = new Uint8Array(n * n * 4)
    for (let i = 0; i < raw.length; i++) raw[i] = r() + r() - 1
    const at = (x, y, c) => raw[(((y & 511) * n + (x & 511)) << 2) + c]
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++)
        for (let c = 0; c < 4; c++) {
          const v =
            at(x, y, c) * 0.62 +
            (at(x + 1, y, c) + at(x - 1, y, c) + at(x, y + 1, c) + at(x, y - 1, c)) * 0.24
          out[((y * n + x) << 2) + c] = clamp(Math.round((v / 3.2 + 0.5) * 255), 0, 255)
        }
    texNoise = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texNoise)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, out)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST)
  }

  let landCanvas = null
  function initGL() {
    gl = cv.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
      preserveDrawingBuffer: false,
    })
    if (!gl) {
      fail('This simulated camera needs WebGL 2, which this browser does not provide.')
      return false
    }
    if (
      !gl.getExtension('EXT_color_buffer_float') &&
      !gl.getExtension('EXT_color_buffer_half_float')
    ) {
      fail(
        'This simulated camera needs floating-point render targets, which this graphics hardware does not provide.',
      )
      return false
    }
    gl.getExtension('EXT_float_blend')
    for (const k in SRC) P[k] = program(k)
    vaoEmpty = gl.createVertexArray()

    vaoStrip = gl.createVertexArray()
    gl.bindVertexArray(vaoStrip)
    bufStrip = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, bufStrip)
    gl.bufferData(gl.ARRAY_BUFFER, STRIPBUF.byteLength, gl.DYNAMIC_DRAW)
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STRIDE * 4, i * 16)
      gl.vertexAttribDivisor(i, 1)
    }

    const st = buildStars()
    nStar = st.length / 6
    vaoStar = gl.createVertexArray()
    gl.bindVertexArray(vaoStar)
    bufStar = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, bufStar)
    gl.bufferData(gl.ARRAY_BUFFER, st, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16)

    vaoStreak = gl.createVertexArray()
    gl.bindVertexArray(vaoStreak)
    bufStreak = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, bufStreak)
    gl.bufferData(gl.ARRAY_BUFFER, 4096, gl.DYNAMIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)

    profiles()
    grain()
    landCanvas = landCanvas || buildLand()
    texLand = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texLand)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, landCanvas)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)

    T = {
      foot: target(FW, FH),
      h1: target(HW, HH),
      h2: target(HW, HH),
      halo: pair(HW, HH),
      meter: pair(1, 1),
    }
    fresh = true
    W = H = 0
    return true
  }

  /* field of view: 85 % sky at any window shape */
  function resize() {
    const cw = Math.max(1, cam.clientWidth),
      chh = Math.max(1, cam.clientHeight),
      asp = clamp(cw / chh, 0.3, 4.5)
    const px = 620000 * quality
    let h = Math.sqrt(px / asp),
      w = h * asp
    const lim = Math.min(1, (chh / h) * Math.min(devicePixelRatio || 1, 2))
    w *= lim
    h *= lim
    w = Math.max(160, Math.round(w / 2) * 2)
    h = Math.max(120, Math.round(h / 2) * 2)
    const s = 0.635 * Math.min(1, 1.9 / asp),
      hor = 0.765 // horizon ~12 % up; treeline reaches ~15 %
    camU = [s, w / h, Math.atan(LENS_K * hor * s) / LENS_K, LENS_K]
    if (w !== W || h !== H) {
      W = w
      H = h
      for (const k of ['raw', 'g1', 'g2', 'cloud', 'scene', 'land', 'out']) drop(T[k])
      if (T.exp) {
        drop(T.exp.a)
        drop(T.exp.b)
      }
      T.raw = target(W, H >> 1)
      T.exp = pair(W, H >> 1)
      const gw = Math.max(48, W >> 3),
        gh = Math.max(32, H >> 3)
      T.g1 = target(gw, gh)
      T.g2 = target(gw, gh)
      T.cloud = target(Math.max(64, Math.round(W / 2.6)), Math.max(48, Math.round(H / 2.6)))
      T.scene = target(W, H)
      T.land = target(W, H)
      T.out = target(W, H, gl.RGBA8)
      fresh = true
      use('land')
      tex('uT', 0, texLand)
      draw(T.land)
    }
    const cs = Math.min(devicePixelRatio || 1, 1600 / Math.max(cw, chh)) // the picture is soft; more pixels would only cost power
    CW = Math.round(cw * cs)
    CH = Math.round(chh * cs)
    if (cv.width !== CW || cv.height !== CH) {
      cv.width = CW
      cv.height = CH
    }
  }
  let cur
  function use(n) {
    cur = P[n]
    gl.useProgram(cur.p)
    if (cur.u.uCam) gl.uniform4fv(cur.u.uCam, camU)
    if (cur.u.uCamAz) gl.uniform1f(cur.u.uCamAz, CAM_AZ)
  }
  function tex(n, i, t) {
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.uniform1i(cur.u[n], i)
  }
  function bind(t) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null)
    gl.viewport(0, 0, t ? t.w : CW, t ? t.h : CH)
  }
  function draw(t) {
    bind(t)
    gl.disable(gl.BLEND)
    gl.bindVertexArray(vaoEmpty)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /* ---------- sky orientation ---------- */
  function skyMatrix(ms) {
    // rows: east, north, up in equatorial axes
    const l = lst(ms),
      c = Math.cos(l),
      s = Math.sin(l),
      cp = Math.cos(LAT),
      sp = Math.sin(LAT)
    return [
      [-s, c, 0],
      [-sp * c, -sp * s, cp],
      [cp * c, cp * s, sp],
    ]
  }
  function project(d) {
    const ca = Math.cos(CAM_AZ),
      sa = Math.sin(CAM_AZ),
      cp = Math.cos(camU[2]),
      sp = Math.sin(camU[2])
    const wx = d[0] * ca - d[1] * sa,
      wy = d[0] * sa + d[1] * ca,
      x = wx,
      y = d[2] * cp - wy * sp,
      z = wy * cp + d[2] * sp
    const th = Math.acos(clamp(z, -1, 1))
    if (LENS_K * th > 1.5) return null
    const r = Math.tan(LENS_K * th) / LENS_K,
      l = Math.hypot(x, y) || 1
    return [((x / l) * r) / camU[0] / camU[1], ((y / l) * r) / camU[0]]
  }

  /* =====================================================================================
   TRANSIENTS: sporadic meteors and passing satellites
   ===================================================================================== */
  const expo = (m) => -Math.log(1 - rnd() * 0.97) * m
  const Trans = { met: null, nextMet: 25 + expo(150), sats: [], nextSat: 12 + expo(170) }
  const unit = (v) => {
    const l = Math.hypot(...v)
    return v.map((x) => x / l)
  }
  const azel = (a, e) => [
    Math.sin(a * RAD) * Math.cos(e * RAD),
    Math.cos(a * RAD) * Math.cos(e * RAD),
    Math.sin(e * RAD),
  ]
  function arcPoint(a, t, ang) {
    return unit([0, 1, 2].map((i) => a[i] * Math.cos(ang) + t[i] * Math.sin(ang)))
  }
  function tangent(a, psi) {
    const up = [0, 0, 1],
      k = a[2],
      n = unit(up.map((u, i) => u - k * a[i])),
      e = [a[1] * n[2] - a[2] * n[1], a[2] * n[0] - a[0] * n[2], a[0] * n[1] - a[1] * n[0]]
    return [0, 1, 2].map((i) => n[i] * Math.cos(psi) + e[i] * Math.sin(psi))
  }
  function meteor() {
    const a = azel(CAM_AZ / RAD + range(-46, 46), range(18, 62)),
      faint = rnd() < 0.8
    Trans.met = {
      t: 0,
      a,
      u: tangent(a, range(0.55, 1.45) * Math.PI),
      len: range(4, faint ? 11 : 22) * RAD,
      dur: range(0.28, faint ? 0.6 : 1.05),
      pk: faint ? range(0.12, 0.36) : range(0.45, 1.1),
    }
  }
  function satellite() {
    const a = azel(CAM_AZ / RAD + range(-40, 40), range(22, 58)),
      speed = range(0.28, 0.72) * RAD,
      half = range(28, 50) * RAD
    Trans.sats.push({
      t: 0,
      a,
      u: tangent(a, rnd() * TAU),
      w: speed,
      half,
      mag: range(0.05, 0.17),
      flare: rnd() < 0.15 ? range(0.2, 0.8) : 9,
      shadow: rnd() < 0.5 ? range(0.45, 0.85) : 9,
    })
  }
  function stepTransients(dt) {
    if ((Trans.nextMet -= dt) < 0) {
      if (!Trans.met) meteor()
      Trans.nextMet = 35 + expo(230)
    }
    if ((Trans.nextSat -= dt) < 0) {
      satellite()
      Trans.nextSat = 70 + expo(330)
    }
    if (Trans.met && (Trans.met.t += dt) > Trans.met.dur + 1.4) Trans.met = null
    for (const s of Trans.sats) s.t += dt
    Trans.sats = Trans.sats.filter((s) => s.t * s.w < 2 * s.half)
  }
  function drawStreaks(EXPO) {
    const strip = (pts, wpx) => {
      // pts: [x, y, brightness]
      const v = []
      for (let i = 0; i < pts.length; i++) {
        const p = pts[Math.max(0, i - 1)],
          n = pts[Math.min(pts.length - 1, i + 1)]
        let dx = (n[0] - p[0]) * W,
          dy = (n[1] - p[1]) * H
        const l = Math.hypot(dx, dy) || 1
        dx /= l
        dy /= l
        for (const s of [-1, 1])
          v.push(
            pts[i][0] - (dy * s * wpx * 2) / W,
            pts[i][1] + (dx * s * wpx * 2) / H,
            s,
            pts[i][2],
          )
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, bufStreak)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(v))
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, pts.length * 2)
    }
    if (!Trans.met && !Trans.sats.length) return
    use('streak')
    tex('uCloud', 0, T.cloud.t)
    tex('uLand', 1, T.land.t)
    gl.uniform2f(cur.u.uRes, W, H)
    gl.bindVertexArray(vaoStreak)
    const m = Trans.met
    if (m) {
      const pts = []
      for (let i = 0; i <= 40; i++) {
        const p = i / 40,
          tp = p * m.dur
        const q = project(arcPoint(m.a, m.u, p * m.len))
        if (!q) continue
        const lc = Math.pow(p, 0.8) * (1 - sstep(0.82, 1, p)) * 1.25 // brightens, then burns out
        pts.push([q[0], q[1], tp > m.t ? 0 : m.pk * lc * Math.exp(-(m.t - tp) / EXPO)])
      }
      gl.uniform3f(cur.u.uC, 0.86, 1.0, 0.92)
      if (pts.length > 2) strip(pts, 1.35)
    }
    gl.uniform3f(cur.u.uC, 1.0, 0.97, 0.88)
    for (const s of Trans.sats) {
      const f = (s.t * s.w) / (2 * s.half),
        b =
          s.mag *
          sstep(0, 0.1, f) *
          (1 - sstep(0.9, 1, f)) *
          (1 - sstep(s.shadow, s.shadow + 0.06, f)) *
          (1 + 3.5 * Math.exp(-(((f - s.flare) / 0.025) ** 2)))
      const pts = []
      for (let i = 0; i <= 6; i++) {
        const q = project(arcPoint(s.a, s.u, s.t * s.w - s.half - ((6 - i) / 6) * s.w * 0.55))
        if (q) pts.push([q[0], q[1], b * (i === 0 ? 0 : i / 6)])
      }
      if (pts.length > 2) strip(pts, 1.7)
    }
  }

  /* =====================================================================================
   FRAME
   ===================================================================================== */
  const EXPOSURE = 0.55 // seconds of rolling integration
  function render(dt) {
    frame++
    const A = Activity.level,
      act = clamp(A, 0, 1)
    /* 1. electron flux footprint */
    bind(T.foot)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    use('strip')
    gl.bindVertexArray(vaoStrip)
    gl.bindBuffer(gl.ARRAY_BUFFER, bufStrip)
    for (const a of arcs) {
      if (a.L <= 0) continue
      const n = a.build(A, MAGD)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, STRIPBUF, 0, n * STRIDE)
      gl.uniform4f(cur.u.uRay, a.rayS % 4000, a.t % 8192, (a.seed % 997) * 1.37, act)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n - 1)
    }
    /* 2. broad glow and diffuse aurora */
    use('down')
    tex('uT', 0, T.foot.t)
    draw(T.h1)
    use('blur')
    tex('uT', 0, T.h1.t)
    gl.uniform2f(cur.u.uD, 1.25 / HW, 0)
    draw(T.h2)
    tex('uT', 0, T.h2.t)
    gl.uniform2f(cur.u.uD, 0, 0.95 / HH)
    draw(T.h1)
    use('halo')
    tex('uT', 0, T.h1.t)
    tex('uP', 1, T.halo.a.t)
    gl.uniform4f(
      cur.u.uK,
      fresh ? 1 : 1 - Math.exp(-dt / 5),
      fresh ? 1 : 1 - Math.exp(-dt / 0.8),
      Activity.t % 50000,
      Activity.pulsate * (1 - act * 0.5),
    )
    gl.uniform4f(
      cur.u.uO,
      ovalY.v + 15,
      1.0e-4 * Math.exp(1.65 * act),
      MAGD,
      (Activity.t * 0.16) % 40000,
    )
    draw(T.halo.b)
    T.halo.swap()
    /* 3. march, 4. expose */
    use('march')
    tex('uFoot', 0, T.foot.t)
    tex('uHalo', 1, T.halo.a.t)
    tex('uPA', 2, texPA)
    tex('uPB', 3, texPB)
    gl.uniform1f(cur.u.uFrame, frame % 1024)
    gl.uniform1f(cur.u.uSteps, steps)
    gl.uniform2f(cur.u.uMag, Math.sin(MAGD) * DIP, Math.cos(MAGD) * DIP)
    draw(T.raw)
    use('mixp')
    tex('uT', 0, T.raw.t)
    tex('uP', 1, T.exp.a.t)
    gl.uniform1f(cur.u.uA, fresh ? 1 : 1 - Math.exp(-dt / EXPOSURE))
    draw(T.exp.b)
    T.exp.swap()
    /* 5. scattered light and meter */
    use('down')
    tex('uT', 0, T.exp.a.t)
    draw(T.g1)
    use('blur')
    tex('uT', 0, T.g1.t)
    gl.uniform2f(cur.u.uD, 1.5 / T.g1.w, 0)
    draw(T.g2)
    tex('uT', 0, T.g2.t)
    gl.uniform2f(cur.u.uD, 0, 1.5 / T.g1.h)
    draw(T.g1)
    use('meter')
    tex('uT', 0, T.g1.t)
    tex('uP', 1, T.meter.a.t)
    gl.uniform2f(cur.u.uA, fresh ? 1 : 1 - Math.exp(-dt / 0.6), fresh ? 1 : 1 - Math.exp(-dt / 5))
    draw(T.meter.b)
    T.meter.swap()
    /* 6. clouds */
    use('cloud')
    gl.uniform4f(cur.u.uW, cloud.x, cloud.y, cloud.cover, cloud.t % 1e6)
    draw(T.cloud)
    /* 7. scene */
    const m = skyMatrix(sceneNow())
    use('scene')
    tex('uAur', 0, T.exp.a.t)
    tex('uGlow', 1, T.g1.t)
    tex('uCloud', 2, T.cloud.t)
    tex('uLand', 3, T.land.t)
    tex('uAvg', 4, T.meter.a.t)
    gl.uniform3fv(
      cur.u.uEq,
      new Float32Array([
        m[0][0],
        m[1][0],
        m[2][0],
        m[0][1],
        m[1][1],
        m[2][1],
        m[0][2],
        m[1][2],
        m[2][2],
      ]),
    )
    draw(T.scene)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    use('star')
    tex('uCloud', 0, T.cloud.t)
    tex('uLand', 1, T.land.t)
    gl.uniform2f(cur.u.uRes, W, H)
    gl.uniform1f(cur.u.uT, simTime % 7200)
    gl.uniform1f(cur.u.uPx, 1)
    gl.uniformMatrix3fv(
      cur.u.uSky,
      false,
      new Float32Array([
        m[0][0],
        m[1][0],
        m[2][0],
        m[0][1],
        m[1][1],
        m[2][1],
        m[0][2],
        m[1][2],
        m[2][2],
      ]),
    )
    gl.bindVertexArray(vaoStar)
    gl.drawArrays(gl.POINTS, 0, nStar)
    drawStreaks(EXPOSURE * 0.5)
    /* 8. camera */
    use('post')
    tex('uT', 0, T.scene.t)
    tex('uAvg', 1, T.meter.a.t)
    tex('uNoise', 2, texNoise)
    gl.uniform2f(cur.u.uRes, W, H)
    gl.uniform1f(cur.u.uFr, frame % 100000)
    draw(T.out)
    use('view')
    tex('uT', 0, T.out.t)
    gl.uniform2f(cur.u.uRes, W, H)
    gl.uniform1f(cur.u.uFr, frame % 100000)
    gl.uniform1f(cur.u.uFade, dawnFade)
    draw(null)
    fresh = false
  }

  /* ---------- main loop: about 20-24 frames per second ---------- */
  let last = -42,
    upTime = 0,
    slow = 0,
    paused = false,
    lastDawn = 0
  function tick(dt) {
    upTime += dt
    simulate(dt)
    stepTransients(dt)
    if (upTime - lastDawn > 5) {
      lastDawn = upTime
      if (!dawnState && clockOffset <= 0 && sunAlt(sceneNow()) > -11.5) dawnState = 1
    }
    if (dawnState === 1) {
      dawnFade = Math.max(0, dawnFade - dt / 2.5)
      if (dawnFade === 0) {
        clockOffset = pickOffset(skyStart + upTime * 1000)
        dawnState = 2
      }
    } else if (dawnState === 2) {
      dawnFade = Math.min(1, dawnFade + dt / 3)
      if (dawnFade === 1) dawnState = 0
    }
  }
  function loop(now) {
    if (paused || gl.isContextLost()) return
    const e = now - last
    if (e < 38) return
    last = now
    const dt = Math.min(e / 1000, 0.12)
    tick(dt)
    render(dt)
    /* If the graphics hardware cannot keep up, trade resolution for smoothness. Longer gaps than this
     are the browser throttling a covered window, which says nothing about speed. */
    slow = e > 95 && e < 240 ? slow + 1 : Math.max(0, slow - 0.5)
    if (slow > 60 && quality > 0.45) {
      slow = 0
      quality *= 0.75
      steps = Math.max(36, steps - 10)
      resize()
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && quality < 1 && !gl.isContextLost()) {
      quality = 1
      steps = 60
      slow = 0
      resize()
    }
  })

  /* ---------- interaction ---------- */
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const lv = { 1: 0.04, 2: 0.28, 3: 0.55, 4: 0.78, 5: 1 }[e.key]
    if (lv !== undefined) Activity.forced = lv
    else if (e.key === '0') Activity.forced = null
  })

  /* ---------- start ---------- */
  function boot() {
    try {
      if (!initGL()) return
    } catch (e) {
      console.error(e)
      fail('The simulated camera could not start on this graphics hardware.')
      return
    }
    resize()
    new ResizeObserver(() => {
      if (!gl.isContextLost()) {
        resize()
        render(0.04)
      }
    }).observe(cam)
    cv.addEventListener('webglcontextlost', (e) => e.preventDefault())
    cv.addEventListener('webglcontextrestored', () => {
      T = {}
      P = {}
      initGL()
      resize()
    })
    ovalY.v = lerp(400, 168, sstep(0.05, 0.95, Activity.level))
    {
      const f = Activity.forced,
        l = Activity.level,
        left = Activity.left
      Activity.forced = l
      Activity.left = 1e9 // let folds develop before the first frame
      for (let i = 0; i < 500; i++) simulate(0.25)
      Activity.forced = f
      Activity.left = left
      simTime = 0
    }
    play(loop)
  }
  /* review hook, used for testing: AuroraCam.set(0..1 | null), AuroraCam.advance(seconds) */
  window.AuroraCam = {
    set(v) {
      Activity.forced = v === null ? null : clamp(v, 0, 1)
    },
    get activity() {
      return Activity.level
    },
    get phase() {
      return Activity.phase
    },
    advance(s) {
      for (let t = 0; t < s; t += 0.1) {
        simulate(0.1)
      }
      fresh = true
      for (let i = 0; i < 16; i++) {
        tick(0.05)
        render(0.05)
      }
    },
    meteor,
    satellite,
    pause(v) {
      paused = v
    },
    get info() {
      return {
        W,
        H,
        steps,
        quality,
        seed: SEED,
        phase: Activity.phase,
        level: Activity.level,
        cover: cloud.cover,
      }
    },
  }
  boot()
}
try {
  startCamera()
} catch (error) {
  console.error(error)
  fail('The simulated camera could not start on this graphics driver.')
}
