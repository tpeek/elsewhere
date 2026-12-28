import { cameraDisplay } from './display.js'
const { canvas, play, fail } = cameraDisplay('08')
function startCamera() {
  'use strict'
  /* =====================================================================================
   OIL PLATFORM CAM: simulated feed.

   How it is made
   --------------
   1. The camera never moves, so the platform is lit once, very carefully. About 65 000
      triangles of steelwork are rendered from the fixed viewpoint again and again, each time
      with the lamps, the lens and the night sky nudged slightly (72 sweeps, some 40 shadow maps each). The sum converges to soft
      shadows, bounced light, see-through gratings, clean railings and lit sea mist. It is
      kept in separate layers for the floodlights, the failing lamps, the flare and the red
      beacons, so each can flicker on its own.
   2. That leaves the graphics budget to the sea. Three FFT cascades (311 m, 71 m, 17 m) carry
      a wind sea and a crossing swell with real deep-water dispersion. Where the surface folds
      it breaks, feeding a foam field that spreads, drifts and tears into lace. A second small
      wave simulation radiates rings from the platform legs.
   3. Every sea pixel sums the glint of every lamp off its own moving slope, masked by where
      that lamp can actually see the water, plus a mirrored view of the platform itself.
   4. Crane, fans, windsock, steam, flare and beacons are drawn live on top.
   5. Lens (bloom, moisture, vignette), sensor noise, then a real 8 x 8 DCT residual codec.
   ===================================================================================== */

  /* ---------- small maths ---------- */
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x),
    lerp = (a, b, t) => a + (b - a) * t,
    TAU = Math.PI * 2,
    RAD = Math.PI / 180
  const sstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a))
    return t * t * (3 - 2 * t)
  }
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
  const len = (a) => Math.hypot(a[0], a[1], a[2]),
    norm = (a) => mul(a, 1 / (len(a) || 1)),
    mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
  function rng(seed) {
    let a = seed >>> 0
    return () => {
      a = (a + 0x6d2b79f5) | 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
  /* smooth 1-D noise for wind, flicker and slow drift */
  const hash1 = (n) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
    return s - Math.floor(s)
  }
  const noise1 = (x) => {
    const i = Math.floor(x),
      f = x - i,
      u = f * f * (3 - 2 * f)
    return lerp(hash1(i), hash1(i + 1), u)
  }
  const fbm1 = (x) =>
    noise1(x) * 0.55 + noise1(x * 2.17 + 9.1) * 0.3 + noise1(x * 4.31 + 3.7) * 0.15
  /* column-major 4 x 4 */
  function m4mul(a, b) {
    const o = new Float32Array(16)
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++) {
        let s = 0
        for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]
        o[c * 4 + r] = s
      }
    return o
  }
  const persp = (tx, ty, n, f) =>
    new Float32Array([
      1 / tx,
      0,
      0,
      0,
      0,
      1 / ty,
      0,
      0,
      0,
      0,
      -(f + n) / (f - n),
      -1,
      0,
      0,
      (-2 * f * n) / (f - n),
      0,
    ])
  const ortho = (r, n, f) =>
    new Float32Array([
      1 / r,
      0,
      0,
      0,
      0,
      1 / r,
      0,
      0,
      0,
      0,
      -2 / (f - n),
      0,
      0,
      0,
      -(f + n) / (f - n),
      1,
    ])
  const viewM = (R, U, F, p) =>
    new Float32Array([
      R[0],
      U[0],
      -F[0],
      0,
      R[1],
      U[1],
      -F[1],
      0,
      R[2],
      U[2],
      -F[2],
      0,
      -dot(R, p),
      -dot(U, p),
      dot(F, p),
      1,
    ])
  function basis(F) {
    const up = Math.abs(F[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]
    const R = norm(cross(F, up))
    return [R, cross(R, F)]
  }

  /* ---------- the fixed camera ----------
   World axes: x east, z south, y up from mean sea level, metres. */
  const CAM = { pos: [23, 110, 17], yaw: 27, pitch: 70, roll: 0.9, vfov: 55 }
  const RW = 1280,
    RH = 720
  function camBasis(c) {
    const y = c.yaw * RAD,
      p = c.pitch * RAD,
      r = c.roll * RAD,
      F = [-Math.sin(y) * Math.cos(p), -Math.sin(p), -Math.cos(y) * Math.cos(p)]
    const R0 = [Math.cos(y), 0, -Math.sin(y)],
      U0 = cross(R0, F),
      k = Math.cos(r),
      s = Math.sin(r)
    const ty = Math.tan((c.vfov * RAD) / 2)
    return {
      F,
      R: add(mul(R0, k), mul(U0, s)),
      U: sub(mul(U0, k), mul(R0, s)),
      ty,
      tx: (ty * RW) / RH,
      C: c.pos,
    }
  }
  const EYE = camBasis(CAM)
  const project = (p) => {
    const q = sub(p, EYE.C),
      z = dot(q, EYE.F)
    return [dot(q, EYE.R) / (z * EYE.tx), dot(q, EYE.U) / (z * EYE.ty), z]
  }

  /* ---------- geometry builder ----------
   Everything is boxes, beams, cylinders and domes, merged into one vertex buffer. */
  const M = {
    PAINT: 0,
    DECK: 1,
    GRATE: 2,
    HELI: 3,
    CORR: 4,
    LAMP: 5,
    HAZ: 6,
    PIPE: 7,
    NET: 8,
    LEG: 9,
    GLASS: 10,
    CABLE: 11,
    CLOTH: 12,
  }
  const PAL = {
    deck: [0.15, 0.165, 0.155],
    oxide: [0.17, 0.085, 0.06],
    wall: [0.4, 0.39, 0.35],
    wall2: [0.27, 0.3, 0.3],
    yel: [0.5, 0.33, 0.045],
    org: [0.52, 0.13, 0.025],
    pipe: [0.34, 0.34, 0.32],
    pipeG: [0.14, 0.22, 0.18],
    red: [0.34, 0.045, 0.03],
    dark: [0.055, 0.055, 0.055],
    grate: [0.24, 0.24, 0.23],
    white: [0.55, 0.55, 0.51],
    green: [0.055, 0.15, 0.1],
    steel: [0.22, 0.23, 0.23],
    rust: [0.2, 0.095, 0.05],
    blue: [0.07, 0.13, 0.22],
    galv: [0.3, 0.31, 0.31],
  }
  const rnd = rng(4127)
  class Geo {
    constructor() {
      this.p = []
      this.n = []
      this.c = []
      this.e = []
      this.i = []
      this.k = 0
      this.m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
      this.st = []
      this.part = 0
      this.ink(M.PAINT, PAL.steel)
    }
    /* material, colour, roughness, emission (0..1), brightness jitter */
    ink(mat, col, rough = 0.6, em = 0, jit = 0.16) {
      const j = 1 - jit + rnd() * jit * 2
      this.mat = mat
      this.col = col.map((v) => Math.round(255 * Math.sqrt(clamp(v * j))))
      this.rough = Math.round(rough * 255)
      this.em = Math.round(clamp(em) * 255)
      this.rn = (rnd() * 255) | 0
      return this
    }
    push(x, y, z, ry = 0, rz = 0) {
      this.st.push(this.m)
      const a = this.m,
        c = Math.cos(ry),
        s = Math.sin(ry),
        k = Math.cos(rz),
        q = Math.sin(rz)
      /* local -> world: rotate about z, then y, then translate */
      const L = [c * k, q, -s * k, -c * q, k, s * q, s, 0, c],
        o = []
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 3; i++)
          o[j * 3 + i] = a[i] * L[j * 3] + a[3 + i] * L[j * 3 + 1] + a[6 + i] * L[j * 3 + 2]
      for (let i = 0; i < 3; i++) o[9 + i] = a[i] * x + a[3 + i] * y + a[6 + i] * z + a[9 + i]
      this.m = o
      return this
    }
    pop() {
      this.m = this.st.pop()
      return this
    }
    at(p) {
      const m = this.m
      return [
        m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + m[9],
        m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + m[10],
        m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + m[11],
      ]
    }
    v(p, n, x = 0) {
      const m = this.m,
        q = this.at(p)
      this.p.push(q[0], q[1], q[2])
      this.n.push(
        127 * (m[0] * n[0] + m[3] * n[1] + m[6] * n[2]),
        127 * (m[1] * n[0] + m[4] * n[1] + m[7] * n[2]),
        127 * (m[2] * n[0] + m[5] * n[1] + m[8] * n[2]),
        this.part,
      )
      this.c.push(this.col[0], this.col[1], this.col[2], this.mat)
      this.e.push(this.em, this.rn, this.rough, x)
      return this.k++
    }
    quad(a, b, c, d, n) {
      n = n || norm(cross(sub(b, a), sub(d, a)))
      const k = this.k
      this.v(a, n)
      this.v(b, n)
      this.v(c, n)
      this.v(d, n)
      this.i.push(k, k + 1, k + 2, k, k + 2, k + 3)
      return this
    }
    box(x0, y0, z0, x1, y1, z1) {
      this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]).quad(
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
        [x0, y0, z1],
        [0, -1, 0],
      )
      this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]).quad(
        [x1, y0, z0],
        [x0, y0, z0],
        [x0, y1, z0],
        [x1, y1, z0],
        [0, 0, -1],
      )
      return this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]).quad(
        [x0, y0, z0],
        [x0, y0, z1],
        [x0, y1, z1],
        [x0, y1, z0],
        [-1, 0, 0],
      )
    }
    /* centred footprint, standing on y */
    bx(x, y, z, sx, h, sz) {
      return this.box(x - sx / 2, y, z - sz / 2, x + sx / 2, y + h, z + sz / 2)
    }
    beam(a, b, w, h = w) {
      const d = norm(sub(b, a)),
        [s, u] = basis(d),
        S = mul(s, w / 2),
        Q = mul(u, h / 2),
        c = (p, i, j) => add(p, add(mul(S, i), mul(Q, j)))
      const A = [c(a, -1, -1), c(a, 1, -1), c(a, 1, 1), c(a, -1, 1)],
        B = [c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1)],
        N = [mul(u, -1), s, u, mul(s, -1)]
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4
        this.quad(A[i], A[j], B[j], B[i], N[i])
      }
      if (w > 0.14) {
        this.quad(A[3], A[2], A[1], A[0], mul(d, -1))
        this.quad(B[0], B[1], B[2], B[3], d)
      }
      return this
    }
    cyl(a, b, r, r2 = r, seg = 0, caps = true) {
      seg = seg || (r < 0.12 ? 5 : r < 0.3 ? 8 : r < 0.8 ? 12 : r < 2 ? 20 : 32)
      const d = norm(sub(b, a)),
        [s, u] = basis(d),
        k = this.k
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * TAU,
          n = add(mul(s, Math.cos(t)), mul(u, Math.sin(t)))
        this.v(add(a, mul(n, r)), n)
        this.v(add(b, mul(n, r2)), n)
      }
      for (let i = 0; i < seg; i++) {
        const q = k + i * 2
        this.i.push(q, q + 1, q + 2, q + 1, q + 3, q + 2)
      }
      if (caps)
        for (const [p, R, N] of [
          [a, r, mul(d, -1)],
          [b, r2, d],
        ]) {
          if (R < 0.05) continue
          const c = this.v(p, N)
          for (let i = 0; i <= seg; i++) {
            const t = (i / seg) * TAU
            this.v(add(p, add(mul(s, Math.cos(t) * R), mul(u, Math.sin(t) * R))), N)
          }
          for (let i = 0; i < seg; i++) this.i.push(c, c + 1 + i, c + 2 + i)
        }
      return this
    }
    /* dished end or dome */
    dome(c, ax, r, h, seg = 20, rings = 4) {
      const d = norm(ax),
        [s, u] = basis(d),
        k = this.k
      for (let j = 0; j <= rings; j++) {
        const f = ((j / rings) * Math.PI) / 2
        for (let i = 0; i <= seg; i++) {
          const t = (i / seg) * TAU,
            q = add(mul(s, Math.cos(t)), mul(u, Math.sin(t)))
          this.v(
            add(c, add(mul(q, r * Math.cos(f)), mul(d, h * Math.sin(f)))),
            norm(add(mul(q, Math.cos(f) * h), mul(d, Math.sin(f) * r))),
          )
        }
      }
      for (let j = 0; j < rings; j++)
        for (let i = 0; i < seg; i++) {
          const a = k + j * (seg + 1) + i,
            b = a + seg + 1
          this.i.push(a, a + 1, b, a + 1, b + 1, b)
        }
      return this
    }
    rail(pts, h = 1.1, col = PAL.yel) {
      this.ink(M.PAINT, col, 0.55)
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i],
          b = pts[i + 1],
          L = len(sub(b, a)),
          n = Math.max(1, Math.round(L / 1.7))
        for (let j = i ? 1 : 0; j <= n; j++) {
          const p = mix3(a, b, j / n)
          this.beam(p, add(p, [0, h, 0]), 0.07)
        }
        for (const y of [h, h * 0.52]) this.beam(add(a, [0, y, 0]), add(b, [0, y, 0]), 0.065)
        this.beam(add(a, [0, 0.08, 0]), add(b, [0, 0.08, 0]), 0.04, 0.16)
      }
      return this
    }
    grate(x0, z0, x1, z1, y) {
      this.ink(M.GRATE, PAL.grate, 0.5)
      this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0])
      this.ink(M.PAINT, PAL.steel)
      const w = 0.16
      for (const [a, b] of [
        [
          [x0, y, z0],
          [x1, y, z0],
        ],
        [
          [x1, y, z0],
          [x1, y, z1],
        ],
        [
          [x1, y, z1],
          [x0, y, z1],
        ],
        [
          [x0, y, z1],
          [x0, y, z0],
        ],
      ])
        this.beam(add(a, [0, -0.12, 0]), add(b, [0, -0.12, 0]), w, 0.24)
      const L = Math.max(x1 - x0, z1 - z0),
        n = Math.floor(L / 2.4)
      for (let i = 1; i < n; i++) {
        const t = i / n
        x1 - x0 > z1 - z0
          ? this.beam([lerp(x0, x1, t), y - 0.12, z0], [lerp(x0, x1, t), y - 0.12, z1], 0.1, 0.2)
          : this.beam([x0, y - 0.12, lerp(z0, z1, t)], [x1, y - 0.12, lerp(z0, z1, t)], 0.1, 0.2)
      }
      return this
    }
    /* stair flight from a (bottom) to b (top), width w across the horizontal normal */
    stair(a, b, w = 1) {
      const h = [b[0] - a[0], 0, b[2] - a[2]],
        s = mul(norm(cross(h, [0, 1, 0])), w / 2),
        n = Math.max(3, Math.round((b[1] - a[1]) / 0.24)),
        d = norm(h),
        tr = mul(d, 0.14)
      this.ink(M.GRATE, PAL.galv, 0.5)
      for (let i = 0; i < n; i++) {
        const p = mix3(a, b, (i + 0.5) / n)
        this.quad(
          add(sub(p, s), mul(tr, -1)),
          add(add(p, s), mul(tr, -1)),
          add(add(p, s), tr),
          add(sub(p, s), tr),
          [0, 1, 0],
        )
      }
      this.ink(M.PAINT, PAL.yel)
      for (const k of [-1, 1]) {
        const o = mul(s, k)
        this.beam(add(a, o), add(b, o), 0.07, 0.26)
        this.beam(add(add(a, o), [0, 1, 0]), add(add(b, o), [0, 1, 0]), 0.06)
        for (let i = 0; i <= n; i += 4) {
          const p = add(mix3(a, b, i / n), o)
          this.beam(p, add(p, [0, 1, 0]), 0.05)
        }
      }
      return this
    }
    /* box truss: four chords with alternating diagonals */
    truss(a, b, w0, h0, w1, h1, n, t = 0.16, t2 = 0.09) {
      const d = norm(sub(b, a)),
        R = norm(cross(d, [0, 1, 0])),
        U = cross(R, d)
      const c = (f, i, j) =>
          add(
            mix3(a, b, f),
            add(mul(R, (i * lerp(w0, w1, f)) / 2), mul(U, (j * lerp(h0, h1, f)) / 2)),
          ),
        K = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]
      for (const [i, j] of K) this.beam(c(0, i, j), c(1, i, j), t)
      for (let k = 0; k < n; k++)
        for (let s = 0; s < 4; s++) {
          const p = K[s],
            q = K[(s + 1) % 4],
            f = k / n,
            g = (k + 1) / n
          this.beam(k % 2 ? c(f, ...p) : c(f, ...q), k % 2 ? c(g, ...q) : c(g, ...p), t2)
          this.beam(c(f, ...p), c(f, ...q), t2)
        }
      return this
    }
    tower(x, z, y0, y1, w0, w1, n, t, t2) {
      const c = (f, i, j) => [
          x + (i * lerp(w0, w1, f)) / 2,
          lerp(y0, y1, f),
          z + (j * lerp(w0, w1, f)) / 2,
        ],
        K = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]
      for (const [i, j] of K) this.beam(c(0, i, j), c(1, i, j), t)
      for (let k = 0; k < n; k++)
        for (let s = 0; s < 4; s++) {
          const p = K[s],
            q = K[(s + 1) % 4],
            f = 1 - Math.pow(1 - k / n, 1.12),
            g = 1 - Math.pow(1 - (k + 1) / n, 1.12)
          this.beam(c(f, ...p), c(g, ...q), t2)
          this.beam(c(f, ...q), c(g, ...p), t2)
          this.beam(c(g, ...p), c(g, ...q), t2 * 1.2)
        }
      return this
    }
    pipe(pts, r, col = PAL.pipe) {
      this.ink(M.PIPE, col, 0.38)
      for (let i = 0; i + 1 < pts.length; i++) {
        this.cyl(pts[i], pts[i + 1], r, r, 0, false)
        if (i) this.dome(pts[i], [0, 1, 0], r * 1.02, r * 1.02, 8, 2)
        const L = len(sub(pts[i + 1], pts[i]))
        if (L > 5 && rnd() < 0.7) {
          const f = 0.2 + rnd() * 0.6,
            p = mix3(pts[i], pts[i + 1], f),
            d = norm(sub(pts[i + 1], pts[i]))
          this.cyl(p, add(p, mul(d, 0.14)), r * 1.7, r * 1.7, 10)
        }
      }
      return this
    }
  }

  /* lamps: position, aim, half angle, colour, power, layer (0 mains, 1 failing, 2 flare, 3 beacons) */
  const lights = [],
    leds = [],
    vents = [],
    fans = [],
    legRings = []
  const WARM = [1, 0.8, 0.565],
    SODIUM = [1, 0.66, 0.34],
    COOL = [1, 0.9, 0.76],
    REDL = [1, 0.1, 0.055]
  function lamp(g, p, target, I, half, col = WARM, group = 0, o = {}) {
    const d = norm(sub(target, p))
    lights.push({
      p: add(p, mul(d, 0.38)),
      d,
      half: half * RAD,
      I,
      col,
      g: group,
      b: o.b ?? (target[1] > 5 ? 1 : 0),
      sea: o.sea || target[1] < 5,
      t: target,
      r: o.r ?? 0.3,
    })
    if (o.bare) return
    const [R, U] = basis(d),
      w = o.w ?? 0.5,
      c = (i, j, k) => add(p, add(add(mul(R, i), mul(U, j)), mul(d, k)))
    g.ink(M.PAINT, PAL.dark)
    g.beam(c(0, 0, -0.3), c(0, 0, 0.05), w * 1.5, w)
    g.ink(
      M.LAMP,
      col.map((v) => v * 0.98),
      0.5,
      group === 1 ? 0.5 : 0.62,
      0,
    )
    g.beam(c(0, 0, 0.05), c(0, 0, 0.17), w * 1.35, w * 0.85)
  }
  function pole(g, x, y, z, h, targets, I, half, col, group) {
    g.ink(M.PAINT, PAL.galv)
    g.cyl([x, y, z], [x, y + h, z], 0.13, 0.08, 6)
    g.beam([x - 0.7, y + h, z], [x + 0.7, y + h, z], 0.1)
    targets.forEach((t, i) =>
      lamp(
        g,
        [x + (targets.length > 1 ? (i ? 0.6 : -0.6) : 0), y + h - 0.15, z],
        t,
        I,
        half,
        col,
        group,
      ),
    )
  }
  const led = (x, y, z, col, o = {}) =>
    leds.push({
      p: [x, y, z],
      col,
      s: o.s ?? 1,
      k: o.k ?? 1,
      mode: o.mode ?? 0,
      per: o.per ?? 2,
      ph: rnd() * 50,
    })

  /* ---------- pieces of kit ---------- */
  function fan(g, x, y, z, r, rps) {
    g.ink(M.PAINT, PAL.galv)
    g.cyl([x, y - 0.7, z], [x, y, z], r * 1.08, r * 1.03, 24, false)
    g.ink(M.PAINT, PAL.dark, 0.8, 0, 0)
    const k = []
    for (let i = 0; i < 24; i++)
      k.push([x + Math.cos((i / 24) * TAU) * r, y - 0.62, z + Math.sin((i / 24) * TAU) * r])
    for (let i = 0; i < 24; i++)
      g.quad([x, y - 0.62, z], k[(i + 1) % 24], k[i], [x, y - 0.62, z], [0, 1, 0])
    g.ink(M.PAINT, PAL.galv)
    g.beam([x - r, y + 0.02, z], [x + r, y + 0.02, z], 0.09)
    g.beam([x, y + 0.02, z - r], [x, y + 0.02, z + r], 0.09)
    fans.push({ x, y: y - 0.3, z, r, rps, a: rnd() * TAU })
  }
  function vtank(g, x, y, z, r, h, col = PAL.wall) {
    g.ink(M.PAINT, col, 0.5)
    g.cyl([x, y + 0.3, z], [x, y + h, z], r)
    g.dome([x, y + h, z], [0, 1, 0], r, r * 0.22, 32)
    g.ink(M.PAINT, PAL.steel)
    g.cyl([x, y, z], [x, y + 0.3, z], r * 1.04)
    g.cyl([x + r * 0.3, y + h + r * 0.1, z], [x + r * 0.3, y + h + r * 0.2 + 0.5, z], 0.32)
    g.beam([x + r + 0.18, y, z - 0.2], [x + r + 0.18, y + h + 1, z - 0.2], 0.06)
    g.beam([x + r + 0.18, y, z + 0.2], [x + r + 0.18, y + h + 1, z + 0.2], 0.06)
    for (let q = 0.4; q < h; q += 0.45)
      g.beam([x + r + 0.18, y + q, z - 0.2], [x + r + 0.18, y + q, z + 0.2], 0.04)
    const ring = []
    for (let i = 0; i <= 14; i++) {
      const t = (i / 14) * TAU
      ring.push([x + Math.cos(t) * r * 0.95, y + h + 0.04, z + Math.sin(t) * r * 0.95])
    }
    g.rail(ring)
  }
  function htank(g, a, b, r, col = PAL.wall) {
    const d = norm(sub(b, a))
    g.ink(M.PIPE, col, 0.42)
    g.cyl(a, b, r, r, 26, false)
    g.dome(b, d, r, r * 0.5, 26)
    g.dome(a, mul(d, -1), r, r * 0.5, 26)
    g.ink(M.PAINT, PAL.steel)
    for (const f of [0.18, 0.82]) {
      const p = mix3(a, b, f)
      Math.abs(d[0]) > 0.5
        ? g.bx(p[0], p[1] - r - 0.6, p[2], 0.4, r + 0.4, r * 1.7)
        : g.bx(p[0], p[1] - r - 0.6, p[2], r * 1.7, r + 0.4, 0.4)
    }
    g.ink(M.PIPE, PAL.pipe, 0.4)
    for (const f of [0.3, 0.5, 0.68]) {
      const p = mix3(a, b, f)
      g.cyl(add(p, [0, r * 0.9, 0]), add(p, [0, r + 0.7, 0]), 0.18)
      g.cyl(add(p, [0, r + 0.7, 0]), add(p, [0, r + 0.8, 0]), 0.3)
    }
  }
  function container(g, x, y, z, ry, L, col, h = 2.5) {
    g.push(x, y, z, ry)
    g.ink(M.CORR, col, 0.6)
    g.box(-L / 2, 0.12, -1.2, L / 2, h, 1.2)
    g.ink(M.PAINT, mul(col, 0.8))
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) g.bx(sx * (L / 2 - 0.06), 0, sz * 1.16, 0.18, h + 0.04, 0.18)
    g.pop()
  }
  function item(g, x, y, z, w, d) {
    const q = rnd(),
      lo = Math.min(w, d)
    if (q < 0.2) {
      g.ink(M.PAINT, rnd() < 0.5 ? PAL.wall2 : rnd() < 0.5 ? PAL.wall : PAL.steel)
      const h = 1 + rnd() * 1.6
      g.bx(x, y, z, w, h, d)
      g.ink(M.PAINT, PAL.dark)
      g.bx(x + w * 0.2, y + h, z, w * 0.3, 0.25, d * 0.4)
      if (rnd() < 0.6)
        led(
          x + w * 0.5 + 0.05,
          y + h * 0.8,
          z + d * 0.2,
          rnd() < 0.7 ? [0.2, 1, 0.35] : [1, 0.6, 0.1],
          { s: 0.7, mode: 1, per: 3 + rnd() * 9 },
        )
    } else if (q < 0.4) {
      const r = lo * 0.34,
        a = w > d
      htank(
        g,
        a ? [x - w * 0.36, y + r + 0.7, z] : [x, y + r + 0.7, z - d * 0.36],
        a ? [x + w * 0.36, y + r + 0.7, z] : [x, y + r + 0.7, z + d * 0.36],
        r,
        rnd() < 0.6 ? PAL.wall : PAL.pipeG,
      )
    } else if (q < 0.56) {
      const r = lo * 0.32,
        h = 2 + rnd() * 2.6
      g.ink(M.PIPE, rnd() < 0.6 ? PAL.wall : PAL.pipe, 0.42)
      g.cyl([x, y + 0.5, z], [x, y + h, z], r)
      g.dome([x, y + h, z], [0, 1, 0], r, r * 0.6, 16)
      g.ink(M.PAINT, PAL.steel)
      for (const s of [-1, 1]) g.beam([x + s * r * 0.7, y, z], [x + s * r * 0.7, y + 0.7, z], 0.12)
      g.pipe(
        [
          [x, y + h + r * 0.5, z],
          [x, y + h + r + 0.4, z],
          [x + w * 0.4, y + h + r + 0.4, z],
          [x + w * 0.4, y, z],
        ],
        0.09,
      )
    } else if (q < 0.76) {
      g.ink(M.PAINT, PAL.yel)
      g.bx(x, y, z, w, 0.18, d * 0.7)
      g.ink(M.PAINT, rnd() < 0.5 ? PAL.blue : PAL.pipeG)
      g.cyl([x - w * 0.38, y + 0.75, z], [x + w * 0.05, y + 0.75, z], lo * 0.24)
      g.ink(M.PIPE, PAL.pipe)
      g.cyl([x + w * 0.12, y + 0.7, z], [x + w * 0.36, y + 0.7, z], lo * 0.3)
      g.pipe(
        [
          [x + w * 0.25, y + 0.8, z],
          [x + w * 0.25, y + 2.2, z],
          [x + w * 0.25, y + 2.2, z + d * 0.45],
          [x + w * 0.25, y, z + d * 0.45],
        ],
        0.12,
      )
    } else if (q < 0.9) {
      g.ink(M.PIPE, PAL.pipe, 0.4)
      const n = 2 + ((rnd() * 3) | 0)
      for (let i = 0; i < n; i++) {
        const px = x - w * 0.35 + (w * 0.7 * i) / (n - 1)
        g.cyl([px, y, z], [px, y + 1.1 + rnd(), z], 0.13)
        g.ink(M.PAINT, rnd() < 0.5 ? PAL.red : PAL.yel)
        g.cyl([px, y + 1.3, z - 0.05], [px, y + 1.3, z + 0.35], 0.26, 0.26, 10)
        g.ink(M.PIPE, PAL.pipe, 0.4)
      }
      g.cyl([x - w * 0.42, y + 0.7, z], [x + w * 0.42, y + 0.7, z], 0.16)
    } else {
      g.ink(M.PAINT, rnd() < 0.4 ? PAL.org : rnd() < 0.5 ? PAL.blue : PAL.white, 0.7)
      g.bx(x, y, z, lo * 0.8, 1.1, lo * 0.8)
      g.ink(M.PAINT, PAL.dark)
      g.cyl([x, y + 1.1, z], [x, y + 1.2, z], 0.2)
    }
  }
  function clutter(g, x0, z0, x1, z1, y, dens) {
    for (let x = x0; x < x1 - 1;) {
      const w = Math.min(1.5 + rnd() * 2.6, x1 - x)
      for (let z = z0; z < z1 - 1;) {
        const d = Math.min(1.4 + rnd() * 2.8, z1 - z)
        if (rnd() < dens) item(g, x + w / 2, y, z + d / 2, w * 0.84, d * 0.84)
        z += d + 0.35 + rnd() * 0.7
      }
      x += w + 0.45 + rnd() * 0.7
    }
  }
  /* orthogonal pipe spaghetti between random points of an area */
  function spaghetti(g, x0, z0, x1, z1, y, n, hmin = 1.6, hmax = 3.4) {
    for (let i = 0; i < n; i++) {
      const h = y + lerp(hmin, hmax, rnd()),
        a = [lerp(x0, x1, rnd()), y, lerp(z0, z1, rnd())],
        b = [lerp(x0, x1, rnd()), y, lerp(z0, z1, rnd())]
      g.pipe(
        [a, [a[0], h, a[2]], [b[0], h, a[2]], [b[0], h, b[2]], [b[0], y, b[2]]],
        0.06 + rnd() * rnd() * 0.2,
        rnd() < 0.7 ? PAL.pipe : rnd() < 0.5 ? PAL.pipeG : rnd() < 0.5 ? PAL.red : PAL.white,
      )
    }
  }
  function girders(g, x0, z0, x1, z1, y, h = 1.3) {
    g.ink(M.PAINT, PAL.steel)
    const nx = Math.round((x1 - x0) / 6),
      nz = Math.round((z1 - z0) / 6)
    for (let i = 0; i <= nx; i++) {
      const x = lerp(x0 + 0.2, x1 - 0.2, i / nx)
      g.beam([x, y - h / 2, z0], [x, y - h / 2, z1], 0.32, h)
    }
    for (let i = 0; i <= nz; i++) {
      const z = lerp(z0 + 0.2, z1 - 0.2, i / nz)
      g.beam([x0, y - h / 2, z], [x1, y - h / 2, z], 0.32, h)
    }
  }
  function slab(g, x0, z0, x1, z1, y, col = PAL.deck) {
    g.ink(M.DECK, col, 0.75, 0, 0.06)
    g.box(x0, y - 0.12, z0, x1, y, z1)
    girders(g, x0, z0, x1, z1, y - 0.12)
  }
  /* crane upper works, pivot at the local origin, boom along +x */
  function craneUpper(g, elev, L) {
    g.ink(M.PAINT, PAL.steel)
    g.cyl([0, -0.2, 0], [0, 0.5, 0], 2.1)
    g.ink(M.PAINT, PAL.yel)
    g.box(-4.6, 0.5, -1.7, 1.2, 3.3, 1.7)
    g.ink(M.PAINT, PAL.dark)
    g.box(-4.2, 3.3, -1.2, -2.4, 3.7, 0.4)
    g.ink(M.PAINT, PAL.galv)
    g.cyl([-1.2, 3.3, 0.9], [-1.2, 4.5, 0.9], 0.2)
    g.ink(M.PAINT, PAL.white)
    g.box(0.3, 0.9, 1.75, 2.9, 3.2, 3.4)
    g.ink(M.GLASS, [0.02, 0.03, 0.03], 0.12)
    g.box(2.88, 1.5, 1.85, 2.96, 3, 3.3)
    g.box(0.6, 3.18, 1.95, 2.8, 3.24, 3.2)
    g.ink(M.PAINT, PAL.yel)
    const top = [-2.4, 9.2, 0]
    for (const s of [-1, 1]) {
      g.beam([0.9, 3, s * 1.3], add(top, [0, 0, s * 0.5]), 0.26)
      g.beam([-4.3, 3, s * 1.3], add(top, [0, 0, s * 0.5]), 0.22)
    }
    g.beam(add(top, [0, 0, -0.7]), add(top, [0, 0, 0.7]), 0.3)
    const a = [1.8, 1.6, 0],
      d = [Math.cos(elev), Math.sin(elev), 0],
      k = add(a, mul(d, L)),
      m = add(a, mul(d, 5))
    const f = add(a, mul(d, L - 3))
    g.ink(M.PAINT, PAL.yel)
    g.truss(a, m, 2, 0.5, 1.7, 1.7, 4, 0.17, 0.1)
    g.truss(m, f, 1.7, 1.7, 1.5, 1.4, Math.round(L / 1.9), 0.17, 0.09)
    g.truss(f, k, 1.5, 1.4, 0.9, 0.5, 2, 0.17, 0.1)
    g.ink(M.PAINT, PAL.steel)
    g.cyl(add(k, [0, 0, -0.4]), add(k, [0, 0, 0.4]), 0.5, 0.5, 14)
    g.ink(M.CABLE, PAL.dark, 0.6)
    for (const s of [-0.35, 0.35]) g.beam(add(top, [0, 0, s]), add(k, [-0.4, 0.5, s * 0.8]), 0.075)
    return k
  }

  /* ---------- the platform ---------- */
  const HELI = [9, 45.5, -31, 10.5] // helideck centre and radius
  const PED = [9.5, 46, -4],
    BOOM = { elev: 18 * RAD, L: 31 } // working crane
  const FLARE = [56, 40, -61] // flare tip
  const JACK = [
    [-43, -23, -46, -26],
    [-18, -23, -18, -26.5],
    [9, -23, 13, -26.5],
    [-43, 15, -46.5, 18.5],
    [-18, 15, -18, 19],
    [9.5, -1, 14.5, 1.5],
    [-9, 30, -11, 34.5],
    [3.5, 30, 7.5, 34.5],
  ]
  const jackAt = (l, y, t = (18 - y) / 28) => [lerp(l[0], l[2], t), y, lerp(l[1], l[3], t)]
  const SAT = [38, -52, 24]
  const SATL = [
    [-6.5, -5],
    [6.5, -5],
    [6.5, 5],
    [-6.5, 5],
  ].map(([x, z]) => [38 + x, -52 + z, 38 + x * 1.45, -52 + z * 1.5])

  function buildPlatform() {
    const g = new Geo(),
      MD = 27,
      LD = 19
    /* jacket: battered legs, bracing, risers, conductors */
    g.ink(M.LEG, PAL.yel, 0.55)
    for (const l of JACK) {
      g.cyl(jackAt(l, 27, -0.32), jackAt(l, -9), 1.25, 1.3, 26, false)
      const w = jackAt(l, 0)
      legRings.push([w[0], w[2], 1.3, 1])
    }
    const br = (l, m, a, b, r) => g.cyl(jackAt(l, a), jackAt(m, b), r, r, 12, false)
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [3, 4],
      [0, 3],
      [1, 4],
      [2, 5],
      [4, 6],
      [6, 7],
      [4, 5],
      [5, 7],
    ]) {
      g.ink(M.LEG, PAL.yel, 0.55)
      const A = JACK[a],
        B = JACK[b]
      br(A, B, 7.5, 7.5, 0.42)
      br(A, B, 17, -6, 0.4)
      br(A, B, -6, 17, 0.4)
    }
    g.ink(M.LEG, PAL.steel, 0.5)
    for (let i = 0; i < 9; i++) {
      const x = -5.6 + (i % 3) * 2.6,
        z = 20.5 + ((i / 3) | 0) * 2.7
      g.cyl([x, 40, z], [x, -9, z], 0.42, 0.42, 14, false)
    }
    legRings.push([-3, 23.2, 3.6, 0.55])
    for (const [x, z, r] of [
      [14.6, -21.5, 0.42],
      [14.7, -20.1, 0.28],
      [14.6, -18.9, 0.42],
      [14.8, -12.6, 0.6],
      [14.6, -10.9, 0.3],
      [2.9, 15.5, 0.4],
      [3, 13.9, 0.28],
    ]) {
      g.ink(M.LEG, rnd() < 0.5 ? PAL.yel : PAL.rust, 0.5)
      g.cyl([x, x < 9 ? 26 : LD + 6, z], [x, -9, z], r, r, 14, false)
      legRings.push([x, z, r + 0.1, 0.5])
      g.ink(M.PAINT, PAL.steel)
      for (const y of [6, 13]) g.beam([x - 1.6, y, z], [x, y, z], 0.2)
    }
    /* one caisson stops short of the water and discharges cooling water */
    g.ink(M.LEG, PAL.rust, 0.5)
    g.cyl([15.2, 24, -6.2], [15.2, 8.5, -6.2], 0.62, 0.62, 16, false)
    /* boat landing, awash in the bigger crests */
    g.ink(M.LEG, PAL.yel, 0.4)
    for (const y of [1.6, 4]) for (const z of [-16.5, -9.2]) g.beam([15.5, y, z], [19.3, y, z], 0.3)
    for (const y of [1.6, 4]) for (const x of [15.6, 19.2]) g.beam([x, y, -16.5], [x, y, -9.2], 0.3)
    for (let i = 0; i <= 6; i++)
      g.cyl(
        [19.5, 5, -16.5 + (i * 7.3) / 6],
        [19.5, -2, -16.5 + (i * 7.3) / 6],
        0.2,
        0.2,
        10,
        false,
      )
    g.grate(15.6, -16.5, 19.2, -9.2, 4.2)
    legRings.push([19.5, -15.3, 0.6, 0.5], [19.5, -10.4, 0.6, 0.5])
    g.stair([17.9, 4.2, -10], [17.9, 11.6, -17.5], 0.9)
    g.grate(16.6, -19.6, 19, -17.5, 11.6)
    g.stair([17, 11.6, -17.5], [17, LD, -9.6], 0.9)
    g.rail([
      [16.6, 11.6, -19.6],
      [19, 11.6, -19.6],
      [19, 11.6, -17.5],
    ])

    /* lower (cellar) deck, stepping out east and into the notch */
    slab(g, -45, -25, 12, 1, LD, PAL.oxide)
    slab(g, -45, 1, 1, 18, LD, PAL.oxide)
    g.grate(12, -26, 16.8, 1.5, LD)
    g.rail([
      [12, LD, 1.5],
      [16.8, LD, 1.5],
      [16.8, LD, -9],
    ])
    g.rail([
      [16.8, LD, -11],
      [16.8, LD, -26],
      [12, LD, -26],
    ])
    g.ink(M.PAINT, PAL.steel)
    for (let z = -25; z <= 1; z += 5.2) {
      g.beam([12, LD - 3, z], [16.6, LD - 0.2, z], 0.22)
    }
    slab(g, 1.5, 3.6, 9.6, 12.6, LD, PAL.oxide)
    g.rail([
      [1.5, LD, 3.6],
      [9.6, LD, 3.6],
      [9.6, LD, 12.6],
      [1.5, LD, 12.6],
    ])
    clutter(g, 3, 4.6, 8.8, 11.8, LD, 0.8)
    g.stair([9, LD, 2.9], [3.2, LD + 5, 2.9], 0.9)
    g.grate(1.8, 2.3, 3.2, 3.6, LD + 5)
    g.stair([2.5, LD + 5, 2.6], [2.5, MD, 0.4], 0.9)
    clutter(g, 13, -24.5, 15.6, -14, LD, 0.6)
    clutter(g, -44, 2, 0, 17, LD, 0.35)
    clutter(g, -20, -9, 11, 0, LD, 0.4)
    g.ink(M.PAINT, PAL.steel)
    for (const [x, z] of [
      [-46, -26],
      [-32, -26],
      [-18, -26],
      [-4, -26],
      [12, -26],
      [-46, 1],
      [-32, 1],
      [-18, 1],
      [-4, 1],
      [12, 1],
      [-46, 18],
      [-32, 18],
      [-18, 18],
      [-4, 18],
      [1.4, 18],
      [1.4, 8],
      [12, -12],
    ])
      g.bx(x, LD, z, 0.7, MD - LD - 1, 0.7)

    /* main deck */
    slab(g, -47, -27, 13, 2, MD)
    slab(g, -47, 2, 2, 19, MD)
    g.rail([
      [2, MD, 14],
      [2, MD, 2],
      [13, MD, 2],
      [13, MD, -9.8],
    ])
    g.rail([
      [13, MD, -12.6],
      [13, MD, -27],
      [-47, MD, -27],
      [-47, MD, 19],
      [-12.2, MD, 19],
    ])
    g.ink(M.PAINT, PAL.yel, 0.7, 0, 0.05)
    for (const [x0, z0, x1, z1] of [
      [-46, 1.1, 8, 1.25],
      [-46, 2.35, 1.4, 2.5],
      [0.4, 2.5, 0.55, 13],
      [-1, 2.5, -0.85, 13],
      [-14, -8.6, -13.85, 1],
      [-15.4, -8.6, -15.25, 1],
    ])
      g.box(x0, MD, z0, x1, MD + 0.025, z1)

    /* quarters block with helideck above */
    g.ink(M.PAINT, PAL.wall, 0.6)
    g.box(-3, MD, -26, 12, 41, -13)
    g.ink(M.PAINT, PAL.wall2)
    for (const y of [30.4, 33.9, 37.4]) {
      g.box(-3.1, y, -13.05, 12.1, y + 0.18, -12.85)
      g.box(12, y, -26, 12.12, y + 0.18, -13)
    }
    for (let f = 0; f < 4; f++)
      for (let i = 0; i < 8; i++) {
        const lit = rnd() < 0.2,
          y = 28.6 + f * 3.5
        g.ink(
          lit ? M.LAMP : M.GLASS,
          lit ? [0.95, 0.78, 0.5] : [0.03, 0.035, 0.04],
          0.15,
          lit ? 0.005 + rnd() * 0.006 : 0,
          0.1,
        )
        g.box(-2 + i * 1.8, y, -13.02, -1.1 + i * 1.8, y + 1, -12.94)
        if (i < 6) {
          const l2 = rnd() < 0.22
          g.ink(
            l2 ? M.LAMP : M.GLASS,
            l2 ? [0.95, 0.8, 0.56] : [0.03, 0.035, 0.04],
            0.15,
            l2 ? 0.009 : 0,
            0.1,
          )
          g.box(11.95, y, -25 + i * 2, 12.06, y + 1, -24 + i * 2)
        }
      }
    for (let f = 0; f < 4; f++) {
      const y = MD + f * 3.5,
        e = f % 2
      g.stair([13.2, y, e ? -14.4 : -20.6], [13.2, y + 3.5, e ? -20.6 : -14.4], 0.95)
      const z = e ? -21.7 : -14.4
      g.grate(12.05, z, 14, z + 1.2, y + 3.5)
      g.rail([
        [14, y + 3.5, z],
        [14, y + 3.5, z + 1.2],
      ])
    }
    g.rail([
      [-3, 41, -20],
      [-3, 41, -13],
      [12, 41, -13],
      [12, 41, -20],
    ])
    clutter(g, -2, -19.2, 5, -13.8, 41, 0.7)
    fan(g, 7, 42.1, -15.4, 0.95, 1.7)
    fan(g, 9.6, 42.1, -15.4, 0.95, 1.5)
    g.ink(M.PAINT, PAL.wall2)
    g.box(5.7, 41, -16.6, 10.9, 41.5, -14.2)
    g.ink(M.PAINT, PAL.white)
    g.dome([-1.4, 42.6, -14.6], [0, 1, 0], 1, 1, 18, 5)
    g.cyl([-1.4, 41, -14.6], [-1.4, 42.6, -14.6], 0.75, 1)
    g.ink(M.PAINT, PAL.galv)
    g.tower(3.6, -13.8, 41, 53, 0.8, 0.4, 8, 0.09, 0.06)
    led(3.6, 53.4, -13.8, REDL, { s: 2.2, k: 9, mode: 2 })
    for (const y of [49, 51]) g.beam([2.4, y, -13.8], [4.8, y, -13.8], 0.07)

    /* helideck */
    {
      const [hx, hy, hz, hr] = HELI,
        o = (r, y, i) => {
          const t = ((i + 0.5) / 8) * TAU,
            k = r / Math.cos(Math.PI / 8)
          return [hx + Math.cos(t) * k, y, hz + Math.sin(t) * k]
        }
      g.ink(M.HELI, PAL.green, 0.7, 0, 0)
      for (let i = 0; i < 8; i++)
        g.quad([hx, hy, hz], o(hr, hy, i + 1), o(hr, hy, i), [hx, hy, hz], [0, 1, 0])
      for (let i = 0; i < 8; i++) {
        g.ink(M.PAINT, PAL.steel)
        g.quad(o(hr, hy - 0.7, i), o(hr, hy - 0.7, i + 1), o(hr, hy, i + 1), o(hr, hy, i))
        g.quad(
          [hx, hy - 0.7, hz],
          o(hr, hy - 0.7, i),
          o(hr, hy - 0.7, i + 1),
          [hx, hy - 0.7, hz],
          [0, -1, 0],
        )
        g.ink(M.NET, PAL.galv, 0.6)
        g.quad(
          o(hr, hy - 0.25, i),
          o(hr, hy - 0.25, i + 1),
          o(hr + 1.6, hy + 0.05, i + 1),
          o(hr + 1.6, hy + 0.05, i),
          [0, 1, 0],
        )
        g.ink(M.PAINT, PAL.steel)
        g.beam(o(hr + 1.6, hy + 0.05, i), o(hr + 1.6, hy + 0.05, i + 1), 0.09)
        g.beam(o(hr, hy - 0.3, i), o(hr + 1.6, hy + 0.05, i), 0.09)
        for (let j = 0; j < 4; j++) {
          const p = mix3(o(hr - 0.25, hy, i), o(hr - 0.25, hy, i + 1), (j + 0.5) / 4)
          g.ink(M.LAMP, [0.12, 0.9, 0.35], 0.5, 0.03, 0)
          g.cyl(p, add(p, [0, 0.16, 0]), 0.13, 0.09, 8)
        }
      }
      g.ink(M.PAINT, PAL.steel)
      for (const [x, z] of [
        [-1, -22],
        [4, -25.8],
        [11.9, -25.8],
      ]) {
        g.beam([x, 41, z], [x, hy - 0.7, z - 2], 0.4)
        g.beam([x, 36, -26], [x + (x > 5 ? 3 : -1), hy - 0.8, -36], 0.42)
      }
      g.beam([1, hy - 1, -38], [17, hy - 1, -38], 0.5, 0.7)
      g.beam([-1, hy - 1, -24], [18.6, hy - 1, -24], 0.5, 0.7)
      g.beam([12, 33, -26], [18, hy - 0.9, -31], 0.4)
      g.stair([14.8, 41, -14.5], [14.8, hy, -20.2], 1)
      g.grate(12, -14.6, 15.6, -13, 41)
      g.rail([
        [12, 41, -13],
        [15.6, 41, -13],
        [15.6, 41, -14.6],
      ])
      for (const [x, z] of [
        [19.6, -24.6],
        [-1.6, -24.6],
      ]) {
        g.ink(M.PAINT, PAL.red)
        g.cyl([x, hy - 0.3, z], [x, hy + 1.2, z], 0.16)
        g.cyl([x, hy + 1.1, z], [x + (x > 9 ? -0.9 : 0.9), hy + 1.5, z - 0.6], 0.12)
      }
    }

    /* process deck: separators and scrubbers in the open, on columns */
    slab(g, -26, -26, -5, -9, 35, PAL.deck)
    g.ink(M.PAINT, PAL.steel)
    for (const x of [-25.6, -15.5, -5.4])
      for (const z of [-25.6, -17.5, -9.4]) g.bx(x, MD, z, 0.6, 7, 0.6)
    g.rail([
      [-26, 35, -9],
      [-5, 35, -9],
      [-5, 35, -26],
      [-26, 35, -26],
    ])
    htank(g, [-24, 37.4, -23], [-11, 37.4, -23], 1.45)
    htank(g, [-23, 37.2, -19], [-13.5, 37.2, -19], 1.2, PAL.pipeG)
    htank(g, [-24, 36.8, -15.6], [-16, 36.8, -15.6], 0.95)
    for (const [x, z, r, h] of [
      [-8.2, -23, 1.1, 7.5],
      [-8, -19.4, 0.85, 6.2],
      [-10.6, -14, 0.8, 5.4],
    ]) {
      g.ink(M.PIPE, PAL.wall, 0.42)
      g.cyl([x, 35, z], [x, 35 + h, z], r)
      g.dome([x, 35 + h, z], [0, 1, 0], r, r * 0.55, 20)
      g.ink(M.PAINT, PAL.steel)
      g.cyl([x, 35, z], [x, 35.5, z], r * 1.15)
      g.pipe(
        [
          [x, 35 + h + r * 0.5, z],
          [x, 36 + h + r * 0.5, z],
          [x - 3, 36 + h + r * 0.5, z],
          [x - 3, 36 + h + r * 0.5, -17],
          [x - 3, 35, -17],
        ],
        0.16,
      )
    }
    spaghetti(g, -25, -25, -6, -10, 35, 16, 1, 4)
    clutter(g, -24, -13.8, -12, -10, 35, 0.75)
    clutter(g, -24, -25, -7, -10, MD, 0.7)
    g.stair([-4, MD, -9.4], [-4, 35, -18], 1)
    g.grate(-5, -19.2, -3.4, -18, 35)

    /* compressor house and air coolers */
    g.ink(M.CORR, PAL.wall2, 0.6)
    g.box(-46, MD, -26, -28, 36, -9)
    g.ink(M.DECK, PAL.deck, 0.7)
    g.box(-46.2, 36, -26.2, -27.8, 36.25, -8.8)
    g.rail([
      [-46.2, 36.25, -26.2],
      [-27.8, 36.25, -26.2],
      [-27.8, 36.25, -8.8],
      [-46.2, 36.25, -8.8],
      [-46.2, 36.25, -26.2],
    ])
    g.ink(M.PAINT, PAL.wall2)
    g.box(-45, 38, -25.2, -34.6, 39.6, -15.4)
    g.ink(M.PAINT, PAL.steel)
    for (const x of [-44.6, -39.8, -35])
      for (const z of [-24.8, -15.8]) g.bx(x, 36.2, z, 0.35, 1.9, 0.35)
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++)
        fan(g, -42.3 + i * 5, 40.35, -22.8 + j * 4.9, 2.05, 0.62 + rnd() * 0.3)
    clutter(g, -45, -14, -36, -9.6, 36.25, 0.7)
    clutter(g, -33.6, -25, -32, -10, 36.25, 0.4)
    for (let i = 0; i < 3; i++) {
      const z = -23 + i * 4.2
      g.ink(M.PAINT, PAL.rust, 0.6)
      g.cyl([-30.6, 36.2, z], [-30.6, 44.5 + i * 0.7, z], 0.72, 0.62, 18)
      g.ink(M.PAINT, PAL.dark, 0.9)
      g.cyl([-30.6, 44.4 + i * 0.7, z], [-30.6, 44.56 + i * 0.7, z], 0.55)
      g.ink(M.PAINT, PAL.galv)
      g.cyl([-30.6, 36.2, z], [-30.6, 39, z], 1.05, 1, 16)
    }
    vents.push(
      { p: [-30.6, 45.4, -18.8], r: 0.7, rate: 7, rise: 2.6, a: 0.3 },
      { p: [-8.2, 44.3, -23], r: 0.35, rate: 5, rise: 2.2, a: 0.24 },
    )
    g.ink(M.PAINT, PAL.wall2)
    for (const z of [-22, -16]) g.box(-27.9, 30, z, -27.7, 33, z + 3)

    /* east-west pipe rack */
    {
      g.ink(M.PAINT, PAL.steel)
      for (let x = -45; x <= 7; x += 5.2)
        for (const z of [-7.6, -2.6]) {
          g.bx(x, MD, z, 0.35, 7, 0.35)
          g.beam([x, 32.4, -7.6], [x, 32.4, -2.6], 0.3)
          g.beam([x, 34, -7.6], [x, 34, -2.6], 0.3)
        }
      for (let i = 0; i < 9; i++) {
        const r = 0.11 + rnd() * 0.22,
          z = -7.1 + i * 0.53,
          x0 = -46 + rnd() * 4,
          x1 = 3 + rnd() * 6
        g.pipe(
          [
            [x0, MD, z],
            [x0, 32.6 + r, z],
            [x1, 32.6 + r, z],
            [x1, MD + rnd() * 3, z],
          ],
          r,
          rnd() < 0.65 ? PAL.pipe : rnd() < 0.5 ? PAL.pipeG : PAL.red,
        )
      }
      for (let i = 0; i < 7; i++) {
        const r = 0.08 + rnd() * 0.16,
          z = -6.9 + i * 0.66,
          x0 = -44 + rnd() * 18,
          x1 = -8 + rnd() * 14
        g.pipe(
          [
            [x0, 31, z],
            [x0, 34.2 + r, z],
            [x1, 34.2 + r, z],
            [x1, 30, z],
          ],
          r,
          rnd() < 0.7 ? PAL.pipe : PAL.white,
        )
      }
      g.ink(M.PAINT, PAL.galv)
      g.box(-45, 34.9, -3.6, 6, 35.05, -2.9)
      g.grate(-45, -1.7, 7, -0.4, 31.4)
      g.rail([
        [-45, 31.4, -0.4],
        [7, 31.4, -0.4],
      ])
      g.rail([
        [-45, 31.4, -1.7],
        [7, 31.4, -1.7],
      ])
      g.ink(M.PAINT, PAL.steel)
      for (let x = -44; x < 8; x += 5.2) g.bx(x, MD, -0.5, 0.2, 4.3, 0.2)
      g.stair([-26, MD, 0.3], [-20.4, 31.4, 0.3], 0.9)
      g.stair([7.6, MD, 0.4], [7.6, 31.4, -4.6], 0.9)
    }

    /* crude storage and mud tanks beside the notch */
    vtank(g, -9.8, MD, 6.6, 2.5, 8)
    vtank(g, -3.8, MD, 6.6, 2.5, 7.4)
    g.pipe(
      [
        [-9.8, 35, 6.6],
        [-9.8, 36.6, 6.6],
        [-3.8, 36.6, 6.6],
        [-3.8, 35, 6.6],
      ],
      0.15,
    )
    spaghetti(g, -13, 3, 1, 10, MD, 7, 0.5, 1.6)
    clutter(g, -12.4, 10.6, 1.2, 13.6, MD, 0.7)
    g.ink(M.PAINT, PAL.steel)
    g.box(-12.8, MD, 3.4, -12.6, MD + 0.7, 9.9)
    g.box(-0.9, MD, 3.4, -0.7, MD + 0.7, 9.9)
    g.box(-12.8, MD, 3.3, -0.7, MD + 0.7, 3.5)

    /* pipe deck with racked tubulars, baskets and containers */
    slab(g, -46, 4, -14, 18.4, 30.4, PAL.oxide)
    g.ink(M.PAINT, PAL.steel)
    for (let x = -45; x < -13; x += 6) for (const z of [4.6, 17.8]) g.bx(x, MD, z, 0.5, 2.4, 0.5)
    g.ink(M.PAINT, PAL.yel)
    for (const x of [-37, -29, -21])
      for (const z of [5, 8.6, 12.2, 15.4]) g.bx(x, 30.4, z, 0.2, 1.9, 0.2)
    for (const [z0, z1, r, lay] of [
      [5.3, 8.3, 0.125, 4],
      [9, 11.9, 0.17, 3],
      [12.6, 15.1, 0.11, 5],
    ])
      for (let l = 0; l < lay; l++)
        for (let z = z0 + r + (l % 2) * r; z < z1 - r; z += r * 2.12) {
          if (l === lay - 1 && rnd() < 0.45) continue
          const x0 = -38.6 + rnd() * 0.5,
            L = 17.5 - rnd() * 1.2,
            y = 30.75 + l * r * 1.9
          g.ink(M.PIPE, rnd() < 0.75 ? PAL.rust : PAL.steel, 0.4)
          g.cyl([x0, y, z], [x0 + L, y, z], r, r, 6, true)
        }
    container(g, -42.8, 30.4, 7.2, Math.PI / 2, 5.9, PAL.blue)
    container(g, -42.9, 30.4, 13.6, Math.PI / 2 + 0.02, 5.9, PAL.org)
    container(g, -42.9, 32.95, 13.4, Math.PI / 2 - 0.03, 5.9, PAL.wall2)
    container(g, -17, 30.4, 16.3, 0.03, 5.9, PAL.wall)
    g.ink(M.PAINT, PAL.org)
    g.box(-19.4, 30.4, 5, -15, 31.3, 7.2)
    g.ink(M.PAINT, PAL.dark)
    g.box(-19.2, 31.1, 5.2, -15.2, 31.32, 7)
    g.rail([
      [-14, 30.4, 4],
      [-46, 30.4, 4],
      [-46, 30.4, 18.4],
      [-12, 30.4, 18.4],
    ])
    g.stair([-13.2, MD, 3.2], [-18, 30.4, 3.2], 0.9)
    clutter(g, -46, -7, -44, 1, MD, 0.5)
    clutter(g, -44, -1, -28, 0.8, MD, 0.25)

    /* second crane, stowed over the pipe deck */
    g.ink(M.PAINT, PAL.yel)
    g.cyl([-46, LD, 19.6], [-46, 38, 19.6], 1.35, 1.35, 24)
    g.push(-46, 38.6, 19.6, 10 * RAD)
    craneUpper(g, 2.5 * RAD, 29)
    g.pop()
    g.ink(M.PAINT, PAL.steel)
    g.bx(-20, 30.4, 14.6, 0.35, 9.2, 0.35)
    g.beam([-20.9, 39.5, 14.6], [-19.1, 39.5, 14.6], 0.3)

    /* working crane pedestal */
    g.ink(M.PAINT, PAL.yel, 0.55)
    g.cyl([PED[0], LD, PED[2]], [PED[0], PED[1] - 0.2, PED[2]], 1.45, 1.45, 28)
    g.ink(M.HAZ, PAL.yel)
    g.cyl([PED[0], MD, PED[2]], [PED[0], MD + 1.6, PED[2]], 1.48, 1.48, 28, false)
    g.grate(PED[0] - 2.7, PED[2] - 2.7, PED[0] + 2.7, PED[2] + 2.7, 43.2)
    {
      const a = 2.7,
        X = PED[0],
        Z = PED[2]
      g.rail([
        [X - a, 43.2, Z - a],
        [X + a, 43.2, Z - a],
        [X + a, 43.2, Z + a],
        [X - a, 43.2, Z + a],
        [X - a, 43.2, Z - a],
      ])
    }
    clutter(g, 3.6, -1.2, 7, 1.2, MD, 0.8)
    clutter(g, -2, -12, 6.6, -8.4, MD, 0.55)

    /* lifeboats under davits, east side */
    for (const z of [-22.2, -15.4]) {
      g.ink(M.PAINT, PAL.org, 0.4, 0, 0.04)
      g.cyl([16.3, 23.9, z - 2.3], [16.3, 23.9, z + 2.3], 1.25, 1.25, 20, false)
      g.dome([16.3, 23.9, z + 2.3], [0, 0, 1], 1.25, 1.5, 20, 5)
      g.dome([16.3, 23.9, z - 2.3], [0, 0, -1], 1.25, 1.5, 20, 5)
      g.ink(M.PAINT, PAL.org, 0.4)
      g.box(15.7, 24.9, z - 1.9, 16.9, 25.5, z - 0.5)
      g.ink(M.PAINT, PAL.white, 0.5)
      g.box(14.98, 23.6, z - 3.2, 17.62, 23.72, z + 3.2)
      g.ink(M.PAINT, PAL.yel)
      for (const s of [-2.6, 2.6]) {
        g.beam([13, 27, z + s], [16.4, 27.6, z + s], 0.28)
        g.beam([16.4, 27.6, z + s], [16.4, 25.1, z + s * 0.9], 0.07)
      }
    }

    /* drilling package: substructure, floor, doghouse, derrick */
    {
      const x0 = -12,
        x1 = 6,
        z0 = 14,
        z1 = 33,
        DF = 42
      slab(g, x0, z0 + 5, x1, z1, LD, PAL.oxide)
      g.rail([
        [x1, LD, z0 + 5],
        [x1, LD, z1],
        [x0, LD, z1],
        [x0, LD, z0 + 5],
      ])
      clutter(g, 1.5, 20, 5.2, 32, LD, 0.7)
      clutter(g, -11, 28, 1, 32, LD, 0.7)
      g.ink(M.PAINT, PAL.steel)
      for (const x of [x0 + 0.6, -3, x1 - 0.6])
        for (const z of [z0 + 0.6, 23.5, z1 - 0.6]) {
          if (x === -3 && z === 23.5) continue
          g.bx(x, z < 19 ? MD : LD, z, 0.75, DF - (z < 19 ? MD : LD) - 1, 0.75)
        }
      for (const x of [x0 + 0.6, x1 - 0.6])
        for (const [a, b] of [
          [z0 + 0.6, 23.5],
          [23.5, z1 - 0.6],
        ]) {
          g.beam([x, 28, a], [x, 40.6, b], 0.3)
          g.beam([x, 28, b], [x, 40.6, a], 0.3)
        }
      for (const z of [z1 - 0.6]) {
        g.beam([x0, 28, z], [-3, 40.6, z], 0.3)
        g.beam([x1, 28, z], [-3, 40.6, z], 0.3)
      }
      slab(g, x0, z0, x1, z1, DF, PAL.deck)
      g.ink(M.CORR, PAL.wall2)
      g.box(x0, DF, z1 - 0.2, x1, DF + 4.2, z1)
      g.box(x0, DF, 20, x0 + 0.2, DF + 4.2, z1)
      g.box(x1 - 0.2, DF, 27, x1, DF + 4.2, z1)
      g.rail([
        [x1, DF, 27],
        [x1, DF, z0],
        [x0, DF, z0],
        [x0, DF, 16],
      ])
      g.ink(M.PAINT, PAL.wall)
      g.box(x0 + 0.6, DF, 28.4, -6.4, DF + 3, 32.4)
      g.ink(M.LAMP, [1, 0.82, 0.55], 0.4, 0.012)
      g.box(-6.42, DF + 1.2, 29, -6.34, DF + 2.3, 31.8)
      g.ink(M.PAINT, PAL.steel)
      g.cyl([-3, DF, 23], [-3, DF + 0.35, 23], 1.1)
      g.ink(M.PAINT, PAL.org)
      g.bx(1.8, DF, 29.2, 3.6, 2.4, 4.2)
      g.ink(M.PIPE, PAL.dark)
      g.cyl([0.2, DF + 1.6, 29.2], [3.4, DF + 1.6, 29.2], 1.2)
      clutter(g, 1.6, 15, 5.4, 22, DF, 0.75)
      clutter(g, -11, 15, -7, 20, DF, 0.5)
      g.ink(M.PAINT, PAL.galv, 0.5)
      g.tower(-3, 23, DF, 100, 10.4, 3, 10, 0.42, 0.2)
      g.ink(M.PIPE, PAL.steel, 0.4)
      for (let i = 0; i < 5; i++)
        for (let j = 0; j < 9; j++)
          if (rnd() < 0.85)
            g.cyl(
              [-7 + i * 0.34, DF, 19.6 + j * 0.36],
              [-6.4 + i * 0.3, 70, 20.4 + j * 0.3],
              0.085,
              0.085,
              5,
              false,
            )
      g.ink(M.CABLE, PAL.dark)
      for (const s of [-0.4, 0.4]) g.beam([-3 + s, 62, 23], [-3 + s, 99, 23], 0.07)
      g.ink(M.PAINT, PAL.org)
      g.bx(-3, 57, 23, 1.6, 3.4, 1.3)
      g.ink(M.PIPE, PAL.steel)
      g.cyl([-3, DF, 23], [-3, 57, 23], 0.11)
      g.grate(-6, 24.6, -0.4, 26.2, 69)
      g.rail([
        [-6, 69, 24.6],
        [-0.4, 69, 24.6],
      ])
      g.grate(1.2, 18.4, 2.8, 27.6, 64)
      g.rail([
        [2.8, 64, 18.4],
        [2.8, 64, 27.6],
      ])
      g.ink(M.PAINT, PAL.steel)
      g.beam([-12, 41.6, 17], [-22, 31, 17], 2, 0.3)
      g.ink(M.PAINT, PAL.yel)
      for (const s of [-1.1, 1.1]) g.beam([-12, 42, 17 + s], [-22, 31.4, 17 + s], 0.14, 0.5)
      g.stair([7, MD + 5, 16], [7, DF, 24.5], 1)
      g.grate(6, 24.5, 7.8, 26, DF)
      g.grate(5.9, 14.2, 7.8, 16, MD + 5)
      g.stair([5.2, MD, 14.6], [2.4, MD + 5, 14.6], 0.9)
      g.pipe(
        [
          [4.5, MD, 13],
          [4.5, 40, 13],
          [4.5, 43.5, 13.4],
        ],
        0.2,
      )
      g.pipe(
        [
          [-5, 42.5, 18.4],
          [-5, 66, 20],
        ],
        0.14,
        PAL.red,
      )
      vents.push({ p: [3.2, 45, 29.2], r: 0.4, rate: 4, rise: 1.7, a: 0.2 })
    }

    /* bridge and satellite wellhead platform */
    {
      const a = [13, MD - 0.2, -11.2],
        b = [31.4, SAT[2] + 0.1, -47.2]
      g.ink(M.PAINT, PAL.galv)
      g.truss(a, b, 2.6, 2.6, 2.6, 2.6, 15, 0.19, 0.12)
      const d = norm(sub(b, a)),
        R = norm(cross(d, [0, 1, 0])),
        q = (p, k, y) => add(add(p, mul(R, k)), [0, y, 0])
      g.ink(M.GRATE, PAL.grate)
      g.quad(q(a, -1.1, -1.1), q(a, 1.1, -1.1), q(b, 1.1, -1.1), q(b, -1.1, -1.1), [0, 1, 0])
      g.pipe([q(a, 1.65, -0.9), q(b, 1.65, -0.9)], 0.27)
      g.pipe([q(a, 2.15, -1), q(b, 2.15, -1)], 0.16, PAL.pipeG)
      g.pipe([q(a, -1.65, -1), q(b, -1.65, -1)], 0.13, PAL.red)
      const X = SAT[0],
        Z = SAT[1],
        Y = SAT[2],
        s = (l) => (y) => jackAt(l, y, (22 - y) / 32)
      g.ink(M.LEG, PAL.yel, 0.55)
      SATL.forEach((l, i) => {
        const p = s(l),
          n = s(SATL[(i + 1) % 4])
        g.ink(M.LEG, PAL.yel, 0.55)
        g.cyl(p(Y), p(-9), 0.72, 0.75, 20, false)
        const w = p(0)
        legRings.push([w[0], w[2], 0.75, 1])
        g.ink(M.LEG, PAL.yel, 0.55)
        g.cyl(p(6.5), n(6.5), 0.3, 0.3, 12, false)
        g.cyl(p(15.5), n(15.5), 0.3, 0.3, 12, false)
        g.cyl(p(15.5), n(-4), 0.28, 0.28, 12, false)
        g.cyl(n(15.5), p(-4), 0.28, 0.28, 12, false)
      })
      for (let i = 0; i < 4; i++) {
        g.ink(M.LEG, PAL.rust, 0.5)
        const x = X - 1.6 + (i % 2) * 3.2,
          z = Z - 1.4 + (i >> 1) * 2.8
        g.cyl([x, Y, z], [x, -9, z], 0.38, 0.38, 14, false)
      }
      legRings.push([X, Z, 2.2, 0.5])
      slab(g, X - 8, Z - 6.5, X + 8, Z + 6.5, Y)
      slab(g, X - 6.5, Z - 5, X + 6.5, Z + 5, 17, PAL.oxide)
      g.rail([
        [X - 8, Y, Z + 3],
        [X - 8, Y, Z - 6.5],
        [X + 8, Y, Z - 6.5],
        [X + 8, Y, Z + 6.5],
        [X - 4.4, Y, Z + 6.5],
      ])
      g.rail([
        [X - 6.5, 17, Z - 5],
        [X + 6.5, 17, Z - 5],
        [X + 6.5, 17, Z + 5],
        [X - 6.5, 17, Z + 5],
        [X - 6.5, 17, Z - 5],
      ])
      for (let i = 0; i < 4; i++) {
        const x = X - 1.6 + (i % 2) * 3.2,
          z = Z - 1.4 + (i >> 1) * 2.8
        g.ink(M.PAINT, i % 3 ? PAL.yel : PAL.red)
        g.cyl([x, Y, z], [x, Y + 2.6, z], 0.3)
        g.bx(x, Y + 0.7, z, 1.1, 0.5, 0.6)
        g.bx(x, Y + 1.6, z, 0.6, 0.45, 1.2)
        g.ink(M.PAINT, PAL.red)
        g.cyl([x + 0.5, Y + 1.8, z], [x + 0.75, Y + 1.8, z], 0.34, 0.34, 10)
        g.pipe(
          [
            [x, Y + 2.6, z],
            [x, Y + 3, z],
            [x, Y + 3, Z + 5],
            [x, Y, Z + 5],
          ],
          0.13,
        )
      }
      clutter(g, X - 7.2, Z - 6, X - 3.6, Z + 2, Y, 0.8)
      clutter(g, X + 3.4, Z - 5.6, X + 7.4, Z - 1, Y, 0.75)
      container(g, X + 5, Y, Z + 4.4, 0.06, 4.6, PAL.wall)
      g.ink(M.PAINT, PAL.galv)
      g.tower(X - 5, Z - 5.4, Y, 38, 1.1, 0.7, 8, 0.1, 0.06)
      led(X - 5, 38.5, Z - 5.4, REDL, { s: 2, k: 9, mode: 2 })
      g.stair([X - 7.4, 17, Z + 4], [X - 7.4, Y, Z - 3.6], 0.9)
      g.ink(M.PAINT, PAL.galv)
      const f0 = [X + 8, Y + 1, Z - 3.5],
        f1 = sub(FLARE, [0.3, 0.9, -0.5])
      g.truss(f0, f1, 1.8, 1.8, 0.8, 0.8, 12, 0.17, 0.1)
      g.pipe([f0, f1, FLARE], 0.2, PAL.rust)
      g.ink(M.PAINT, PAL.dark)
      g.cyl(sub(FLARE, [0, 0.9, 0]), FLARE, 0.34, 0.5, 12)
      g.beam([X + 7.4, Y, Z - 3.2], [X + 7.6, Y + 10, Z - 3.4], 0.3)
      g.beam([X + 7.6, Y + 10, Z - 3.4], mix3(f0, f1, 0.75), 0.08)
    }

    /* ---- lamps ---- */
    // over the water
    lamp(g, [17, 30.4, 3], [27, 0, 7], 1100, 47)
    g.ink(M.PAINT, PAL.galv)
    g.cyl([13, MD, 2], [17, 30.8, 3], 0.12, 0.08, 6)
    lamp(g, [11.4, 44.4, -4.4], [37, 0, -9], 1700, 42, COOL)
    lamp(g, [6.9, 40.6, 30], [20, 0, 25], 1150, 50)
    lamp(g, [2.6, 25.4, 13.2], [8, 0, 14.5], 420, 58, SODIUM)
    lamp(g, [-3, 37, 33.4], [-5, 0, 45], 700, 50)
    lamp(g, [-47.8, 32, -15], [-60, 0, -14], 850, 50, WARM, 1)
    lamp(g, [-47.8, 32, 8], [-59, 0, 12], 850, 50)
    lamp(g, [-22, 33, -27.8], [-24, 0, -42], 850, 50, COOL)
    lamp(g, [-30, 32, 19.6], [-30, 0, 33], 700, 50, SODIUM)
    lamp(g, [34.6, 26.4, -44.4], [27, 0, -32], 850, 48)
    lamp(g, [46.3, 27.5, -46], [56, 0, -36], 850, 50, COOL)
    lamp(g, [38, 16.6, -50], [37, 0, -48], 240, 64, SODIUM)
    lamp(g, [23.8, 22.4, -27], [26, 0, -23], 330, 58)
    // over the decks
    pole(g, -26.4, 35, -9.3, 7.5, [[-16, 35, -16]], 210, 56, WARM)
    pole(g, -14.2, 30.4, 18.2, 8.5, [[-27, 30.4, 10]], 330, 56, SODIUM)
    pole(g, -45.6, 30.4, 4.3, 7.5, [[-35, 30.4, 10]], 260, 56, WARM)
    pole(g, 2.4, MD, -8.2, 13, [[-5, MD, 3.5]], 330, 58, COOL)
    lamp(g, [-1.2, 68.4, 19.6], [10, 27, -3], 2300, 24, WARM, 0, { sea: 1 })
    lamp(g, [-6.2, 66, 21.6], [-23, 30, 8], 2100, 26, WARM, 0, { sea: 1 })
    lamp(g, [0.8, 53, 18.6], [-3, 42, 24], 240, 60, COOL)
    lamp(g, [4.5, 40.2, -12.5], [4, 27, -6.5], 230, 58)
    lamp(g, [12.5, 34.6, -18.6], [16, 20, -18], 240, 60, WARM, 1, { sea: 1 })
    lamp(g, [13.4, 24.4, -5], [14.8, 19, -3], 70, 66, SODIUM, 0, { sea: 1 })
    lamp(g, [32.4, 33.5, -57.6], [38, 24, -51], 230, 56, WARM, 0, { sea: 1 })
    lamp(g, [20.6, 46.4, -23.4], [9, 45.4, -31], 80, 42, COOL)
    lamp(g, [-2.4, 46.4, -37], [9, 45.4, -31], 70, 42, COOL)
    lamp(g, [-37, 45.8, -8.6], [-38, 36, -17], 280, 58, WARM)
    // the flare, then the red beacons
    lights.push({
      p: add(FLARE, [1.6, 2.6, -1.4]),
      d: [0, -1, 0],
      half: 83 * RAD,
      I: 1500,
      col: [1, 0.5, 0.17],
      g: 2,
      b: 0,
      sea: 1,
      t: [30, 0, -50],
      r: 1.1,
    })
    lights.push(
      {
        p: [-3, 76, 20.2],
        d: [0, -1, 0],
        half: 80 * RAD,
        I: 24,
        col: REDL,
        g: 3,
        b: 0,
        t: [0, 42, 20],
        r: 0.2,
      },
      {
        p: [3.6, 53.6, -13.8],
        d: [0, -1, 0],
        half: 80 * RAD,
        I: 6,
        col: REDL,
        g: 3,
        b: 0,
        t: [3, 41, -14],
        r: 0.2,
      },
      {
        p: [SAT[0] - 5, 38.7, SAT[1] - 5.4],
        d: [0, -1, 0],
        half: 80 * RAD,
        I: 20,
        col: REDL,
        g: 3,
        b: 0,
        t: [33, 24, -57],
        r: 0.2,
      },
    )
    led(-3, 76, 20, REDL, { s: 2.4, k: 12, mode: 2 })
    led(1.2, 76, 24, REDL, { s: 2.4, k: 12, mode: 2 })
    for (let i = 0; i < 9; i++)
      led(
        -46 + rnd() * 56,
        27.6 + rnd() * 3,
        rnd() < 0.5 ? 1.6 : -8.6,
        rnd() < 0.6 ? [0.25, 1, 0.4] : rnd() < 0.6 ? [1, 0.62, 0.12] : [0.5, 0.75, 1],
        { s: 0.7, mode: rnd() < 0.5 ? 1 : 3, per: 2 + rnd() * 12 },
      )
    for (let i = 0; i < 5; i++)
      led(
        -11.6,
        43.5 + i * 0.5,
        29 + i * 0.6,
        [
          [0.2, 1, 0.4],
          [1, 0.6, 0.1],
          [1, 0.1, 0.05],
        ][i % 3],
        { s: 0.6, mode: 1, per: 4 + rnd() * 20 },
      )
    return g
  }

  /* ---------- things that move ----------
   part 0 crane, 1 hoist rope, 2 hook block, 3 vessel, 4 cables and cloth (own motion), 5+ fans */
  function buildMoving() {
    const g = new Geo()
    g.part = 0
    const tip = craneUpper(g, BOOM.elev, BOOM.L)
    g.ink(M.LAMP, COOL, 0.5, 0.5, 0)
    g.beam([tip[0] - 3, tip[1] - 1.6, 0.0], [tip[0] - 3, tip[1] - 1.75, 0], 0.6, 0.4)
    g.part = 1
    g.ink(M.CABLE, PAL.dark)
    for (const s of [-0.16, 0.16]) g.beam([s, 0, 0], [s, -1, 0], 0.085)
    g.part = 2
    g.ink(M.HAZ, PAL.yel, 0.5)
    g.cyl([0, 0, -0.28], [0, 0, 0.28], 0.55, 0.55, 14)
    g.ink(M.PAINT, PAL.yel)
    g.bx(0, -1.1, 0, 0.8, 1.1, 0.5)
    g.ink(M.PAINT, PAL.steel)
    g.cyl([0, -1.7, 0], [0, -1.1, 0], 0.12)
    g.beam([0, -1.7, 0], [0.35, -2, 0], 0.14)
    g.beam([0.35, -2, 0], [0.1, -2.3, 0], 0.14)
    g.part = 3
    {
      g.ink(M.PAINT, [0.05, 0.07, 0.11], 0.4)
      const h = [
        [-9, 2.4],
        [4, 2.5],
        [7.5, 1.6],
        [9.6, 0],
      ]
      for (let i = 0; i < 3; i++) {
        const [a, b] = h[i],
          [c, d] = h[i + 1]
        for (const s of [-1, 1])
          g.quad(
            [a, -1, s * b * 0.8],
            [c, -1, s * d * 0.8],
            [c, 2, s * d],
            [a, 2, s * b],
            norm([0.1, 0.15, s]),
          )
        g.ink(M.DECK, PAL.oxide)
        g.quad([a, 1.5, b], [c, 1.5, d], [c, 1.5, -d], [a, 1.5, -b], [0, 1, 0])
        g.ink(M.PAINT, [0.05, 0.07, 0.11], 0.4)
      }
      g.quad([-9, -1, 2], [-9, 2, 2.4], [-9, 2, -2.4], [-9, -1, -2], [-1, 0, 0])
      g.ink(M.PAINT, PAL.white)
      g.box(1.2, 1.5, -1.7, 5, 4.2, 1.7)
      g.box(1.8, 4.2, -1.3, 4.2, 6, 1.3)
      g.ink(M.GLASS, [0.02, 0.02, 0.03], 0.1)
      g.box(4.18, 4.9, -1.2, 4.24, 5.7, 1.2)
      g.ink(M.PAINT, PAL.org)
      g.box(-3.6, 1.5, -0.9, -0.6, 2.6, 0.9)
      g.ink(M.PAINT, PAL.galv)
      g.cyl([2.6, 6, 0], [2.6, 9.5, 0], 0.1)
      g.rail([
        [-9, 1.5, 2.3],
        [1, 1.5, 2.4],
      ])
      g.rail([
        [-9, 1.5, -2.3],
        [1, 1.5, -2.4],
      ])
    }
    g.part = 4
    const cable = (a, b, sag, r, sway) => {
      g.ink(M.CABLE, PAL.dark, 0.6)
      const n = 22
      let q = a
      for (let i = 1; i <= n; i++) {
        const t = i / n,
          p = mix3(a, b, t)
        p[1] -= sag * 4 * t * (1 - t)
        const s0 = 4 * ((i - 1) / n) * (1 - (i - 1) / n),
          s1 = 4 * t * (1 - t)
        const k = g.k
        g.beam(q, p, r)
        for (let j = k; j < g.k; j++) {
          const v = [g.p[j * 3], g.p[j * 3 + 1], g.p[j * 3 + 2]]
          g.e[j * 4 + 3] = Math.round(
            255 * clamp(sway * (len(sub(v, q)) < len(sub(v, p)) ? s0 : s1)),
          )
        }
        q = p
      }
    }
    cable([1.4, 74, 18.6], [4, 42.4, 14.4], 2.2, 0.075, 0.7)
    cable([-7.2, 66, 18.6], [-16, 37.5, 4.8], 3, 0.075, 0.9)
    cable([5.4, 39, 14.2], [1.2, 33.8, 6.4], 2.4, 0.12, 0.45)
    cable([-5.6, 61, 17.8], [-13.4, 43, -9.8], 3.6, 0.07, 1)
    cable([12, 41, -13.2], [PED[0] + 1.3, 44.5, PED[2] - 1.2], 1.3, 0.09, 0.5)
    cable([-20, 39.4, 14.6], [-21.6, 31.4, 10.4], 0.8, 0.09, 0.6)
    /* windsock and a tired pennant */
    const cloth = (x, y, z, L, r0, r1, cols) => {
      const n = 12,
        s = 8
      for (let i = 0; i < n; i++) {
        g.ink(M.CLOTH, cols[((i * cols.length) / n) | 0], 0.8, 0, 0)
        const k = g.k
        for (const j of [i, i + 1])
          for (let a = 0; a <= s; a++) {
            const t = (a / s) * TAU,
              r = lerp(r0, r1, j / n),
              nn = [0, Math.cos(t), Math.sin(t)]
            g.v([x + (j / n) * L, y + nn[1] * r, z + nn[2] * r], nn, Math.round((255 * j) / n))
          }
        for (let a = 0; a < s; a++)
          g.i.push(k + a, k + a + 1, k + a + s + 1, k + a + 1, k + a + s + 2, k + a + s + 1)
      }
    }
    g.ink(M.PAINT, PAL.galv)
    g.cyl([-1.8, 45, -22.6], [-1.8, 50.5, -22.6], 0.09, 0.07, 6)
    cloth(-1.8, 50.2, -22.6, 3.6, 0.46, 0.2, [PAL.org, PAL.white, PAL.org, PAL.white, PAL.org])
    g.ink(M.PAINT, PAL.galv)
    g.cyl([12, 41, -13], [12, 46.5, -13], 0.07, 0.05, 6)
    cloth(12, 45.7, -13, 2.4, 0.7, 0.62, [PAL.red, PAL.red, PAL.white, PAL.white])
    fans.forEach((f, i) => {
      g.part = 5 + i
      g.ink(M.PAINT, PAL.galv, 0.5)
      g.cyl([0, -0.12, 0], [0, 0.16, 0], f.r * 0.2, f.r * 0.16, 12)
      const n = f.r > 1.5 ? 5 : 4
      for (let b = 0; b < n; b++) {
        const a = (b / n) * TAU,
          c = Math.cos(a),
          s = Math.sin(a),
          w = f.r * 0.2,
          q = (r, k) => [c * r - s * k * w, k * 0.1, s * r + c * k * w]
        g.quad(
          q(f.r * 0.15, -0.8),
          q(f.r * 0.95, -1),
          q(f.r * 0.95, 1),
          q(f.r * 0.15, 0.8),
          norm([-s * 0.35, 1, c * 0.35]),
        )
      }
    })
    return { g, tip }
  }

  /* ---------- shaders ---------- */
  const NL = 32,
    NSEA = 20,
    NFFT = 256,
    NFOAM = 768,
    NRIP = 512,
    MIRK = 1.3
  const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;precision highp sampler2DShadow;
#define PI 3.14159265
#define NL ${NL}
#define NSEA ${NSEA}
uniform vec3 uC,uF,uR,uU;uniform vec2 uTan;
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float sq(float x){return x*x;}
vec3 ray(vec2 ndc){return uF+uR*ndc.x*uTan.x+uU*ndc.y*uTan.y;}
`
  const NOISE3 = `
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return vn(p)*.5+vn(p*2.03+7.1)*.27+vn(p*4.1+3.3)*.15+vn(p*8.3+1.7)*.08;}
`
  const VS_FULL = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`

  /* ===== static bake ===== */
  const VS_MESH = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec3 aP;layout(location=1) in vec4 aN;layout(location=2) in vec4 aC;layout(location=3) in vec4 aE;
uniform mat4 uVP;uniform float uFlip;out vec3 vP;out vec3 vN;flat out vec4 vC;flat out vec4 vE;
void main(){vP=aP;vN=aN.xyz;vC=aC;vE=aE;gl_Position=uVP*vec4(aP.x,aP.y*uFlip,aP.z,1.);}`
  const FS_SHADOW =
    HEAD +
    `in vec3 vP;flat in vec4 vC;uniform float uSeed;
void main(){int m=int(vC.a*255.+.5);if(m==${M.GRATE}&&h13(vec3(gl_FragCoord.xy,uSeed))<.45)discard;if(m==${M.NET}&&h13(vec3(gl_FragCoord.xy,uSeed))<.7)discard;if(m==${M.LAMP})discard;}`
  const FS_GBUF =
    HEAD +
    NOISE3 +
    `in vec3 vP;in vec3 vN;flat in vec4 vC;flat in vec4 vE;
uniform float uSeed,uFlip;uniform vec4 uHeli;
layout(location=0) out vec4 oP;layout(location=1) out vec4 oN;layout(location=2) out vec4 oA;layout(location=3) out vec4 oE;
void main(){
  int m=int(vC.a*255.+.5);float hs=uSeed<0.?0.:h13(vec3(gl_FragCoord.xy,uSeed+3.));
  if(m==${M.GRATE}&&hs<.42)discard;if(m==${M.NET}&&hs<.72)discard;if(uFlip<0.&&vP.y<.2)discard;
  vec3 N=normalize(vN),eye=vec3(uC.x,uC.y*uFlip,uC.z),V=normalize(eye-vP);if(dot(N,V)<0.)N=-N;
  vec3 col=vC.rgb*vC.rgb,emi=vec3(0);float rough=vE.z,wetTop=0.;
  float big=fbm(vP*.17+vE.y*7.),mid=fbm(vP*.8+3.),fine=vn(vP*7.),up=smoothstep(.6,.9,N.y),ver=1.-abs(N.y);
  if(m==${M.LAMP}){emi=vC.rgb*vC.rgb*vE.x*150.;col*=.3;}
  else if(m==${M.GLASS}){rough=.1;}
  else{
    col*=.58+.85*big;col*=.82+.36*fine;
    float run=fbm(vec3((vP.x+vP.z)*1.9,vP.y*.16,vP.x*.3)); // rust and grime running down the walls
    col=mix(col,vec3(.115,.055,.028),ver*smoothstep(.52,.78,run)*.75);
    float rust=smoothstep(.56,.72,mid*.65+big*.4);col=mix(col,vec3(.13,.055,.025)*(.7+.6*fine),rust*(m==${M.DECK}?.35:.7));rough=mix(rough,.85,rust);
    if(m==${M.DECK}){
      vec2 s=abs(fract(vP.xz/vec2(2.4,6.1))-.5);float seam=max(smoothstep(.47,.5,s.x),smoothstep(.485,.5,s.y));
      col*=1.-.35*seam;col*=.55+.75*smoothstep(.25,.6,fbm(vP*vec3(.33,.1,.33)+17.));
      float patch_=step(.72,h13(vec3(floor(vP.xz/vec2(2.4,6.1)),floor(vP.y))));col*=1.+.35*patch_;
      wetTop=smoothstep(.47,.6,fbm(vec3(vP.xz*.21,vP.y+4.)))*up;}
    else if(m==${M.HELI}){
      vec2 q=vP.xz-uHeli.xz;float a=.62,c=cos(a),s=sin(a);q=vec2(c*q.x+s*q.y,-s*q.x+c*q.y);float r=length(q);
      vec2 aq=abs(vP.xz-uHeli.xz);float oct=max(max(aq.x,aq.y),(aq.x+aq.y)*.70711);
      float white=max(step(uHeli.w-.75,oct)*step(oct,uHeli.w-.4),max(step(1.15,abs(q.x))*step(abs(q.x),1.85)*step(abs(q.y),2.1),step(abs(q.x),1.2)*step(abs(q.y),.36)));
      float yel=step(4.7,r)*step(r,5.6);float worn=smoothstep(.2,.55,fbm(vP*2.3))*.75+.2;
      col=mix(col,vec3(.62,.62,.58),white*worn);col=mix(col,vec3(.52,.36,.05),yel*worn);
      float skid=smoothstep(.52,.7,fbm(vec3(q*vec2(1.6,.35),2.)))*smoothstep(6.,2.,r);col*=1.-.45*skid;
      wetTop=smoothstep(.5,.62,fbm(vec3(vP.xz*.26,9.)))*.9;}
    else if(m==${M.CORR}){float c=(abs(N.x)>abs(N.z)?vP.z:vP.x)*22.;vec3 t=abs(N.x)>abs(N.z)?vec3(0,0,1):vec3(1,0,0);N=normalize(N+t*.55*sin(c));}
    else if(m==${M.HAZ}){float s=step(.5,fract((vP.x+vP.y+vP.z)*.9));col=mix(col,vec3(.03),s);}
    else if(m==${M.LEG}){ // splash zone: marine growth below, wet paint above
      float wl=smoothstep(4.6,1.6,vP.y+2.*(mid-.5));col=mix(col,vec3(.028,.032,.022)*(.6+.9*fine),wl);rough=mix(rough,.22,smoothstep(9.,3.,vP.y));}
    else if(m==${M.PAINT}||m==${M.PIPE})wetTop=.35*up;
    col*=1.-.35*wetTop;rough=mix(rough,.13,wetTop*.9);
    if(wetTop>.01)N=normalize(N+(vec3(vn(vP*3.1),.5,vn(vP*3.1+40.))-.5)*.10);
  }
  oP=vec4(vP,1.);oN=vec4(N,max(rough,.06));oA=vec4(col,1.);oE=vec4(emi,vE.x>.0&&vE.x<.55&&vE.x>.45?1.:0.);
}`
  /* first pass of every sweep: emission, coverage, and the part of the structure in the wave zone */
  const FS_BASE =
    HEAD +
    `uniform sampler2D gP,gE;
layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;layout(location=2) out vec4 o2;layout(location=3) out vec4 o3;layout(location=4) out vec4 o4;
void main(){ivec2 q=ivec2(gl_FragCoord.xy);vec4 P=texelFetch(gP,q,0),E=texelFetch(gE,q,0);
  float k=P.w>.5?1.:0.,lo=k*(P.y<8.?1.:0.);o0=vec4(E.rgb*(1.-E.a),k);o1=vec4(E.rgb*E.a,0);o2=o3=vec4(0);o4=vec4(lo,lo*P.y,0,0);}`
  const LIGHTFN = `
uniform highp sampler2DShadow uSh;uniform mat4 uLVP;uniform vec4 uLP,uLD;uniform vec3 uLC;uniform float uCin;uniform int uType;
float shadow(vec3 p){vec4 c=uLVP*vec4(p,1.);if(c.w<=0.)return 0.;vec3 s=c.xyz/c.w*.5+.5;if(any(lessThan(s.xy,vec2(0)))||any(greaterThan(s.xy,vec2(1))))return uType==2?1.:0.;return texture(uSh,vec3(s.xy,s.z));}
float cone(vec3 L){float c=dot(-L,uLD.xyz);if(uType==1)return max(c,0.);float s=smoothstep(uLD.w,uCin,c);return s*(.25+.75*s);}
`
  /* one lamp (or one bounce, or one patch of night sky) onto the platform */
  const FS_REF =
    HEAD +
    `uniform sampler2D gP;out vec4 o;void main(){vec4 P=texelFetch(gP,ivec2(gl_FragCoord.xy),0);o=vec4(P.w>.5?dot(P.xyz-uC,uF):1e5);}`
  const FS_LIGHT =
    HEAD +
    LIGHTFN +
    `uniform sampler2D gP,gN,gA;uniform vec3 uEye;out vec4 o;
void main(){ivec2 q=ivec2(gl_FragCoord.xy);vec4 P=texelFetch(gP,q,0);o=vec4(0);if(P.w<.5)return;
  vec4 n=texelFetch(gN,q,0);vec3 N=n.xyz,L;float E=1.;
  if(uType==2)L=uLD.xyz;else{L=uLP.xyz-P.xyz;float d2=dot(L,L);L/=sqrt(d2);E=cone(L)/(uType==1?max(d2,5.):max(d2,.6));}
  float nl=dot(N,L);if(nl<=0.||E<=0.)return;
  float sh=shadow(P.xyz+N*(uType==2?.12:.07)+L*.04);if(sh<=0.)return;
  vec3 col=texelFetch(gA,q,0).rgb,f=col/PI;
  if(uType==0){vec3 V=normalize(uEye-P.xyz),H=normalize(L+V);float a=n.w*n.w,a2=a*a+.0006,nh=max(dot(N,H),0.),nv=max(dot(N,V),.05);
    float D=a2/(PI*sq(nh*nh*(a2-1.)+1.)),k=a*.5+.02,G=1./((nl*(1.-k)+k)*(nv*(1.-k)+k));f+=min(D*G*.25*(.035+.965*pow(1.-max(dot(H,V),0.),5.)),6.);}
  o=vec4(uLC*f*nl*E*sh,0);}`
  /* mist: equiangular samples along the view ray, written to the channel of the lamp's layer */
  const FS_FOG =
    HEAD +
    LIGHTFN +
    `uniform sampler2D gP;uniform vec2 uRes;uniform float uSeed;out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/uRes;vec3 d=ray(uv*2.-1.);float dl=length(d);vec3 rd=d/dl;
  vec4 P=texelFetch(gP,ivec2(uv*vec2(textureSize(gP,0))),0);float tm=P.w>.5?dot(P.xyz-uC,rd):-uC.y/rd.y;
  float del=dot(uLP.xyz-uC,rd);float D=max(length(uC+rd*del-uLP.xyz),.35),a=atan(-del/D),b=atan((tm-del)/D),s=0.;
  float j=h13(vec3(gl_FragCoord.xy,uSeed));
  for(int i=0;i<5;i++){float th=mix(a,b,(float(i)+j)/5.),t=D*tan(th);vec3 p=uC+rd*(del+t),L=normalize(uLP.xyz-p);
    float mu=dot(L,rd),ph=.055+.10/pow(max(1.3-.95*mu,.05),1.5);
    float sg=.00085*exp(-max(p.y,0.)/14.)+.00026;s+=cone(L)*shadow(p)*sg*ph;}
  o=vec4(s/5.*(b-a)/D*uLC.r);}`
  /* where each lamp can see the water */
  const FS_WVIS =
    HEAD +
    LIGHTFN +
    `uniform vec4 uDom;out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/${512}.;vec3 p=vec3(uDom.xy+uv*uDom.z,.6),q=vec3(p.x,.6,p.y);o=vec4(cone(normalize(uLP.xyz-q))*shadow(q));}`

  /* ===== ocean ===== */
  const FS_SPEC =
    HEAD +
    `uniform sampler2D uH0;uniform float uT;uniform vec3 uL;layout(location=0) out vec4 a;layout(location=1) out vec4 b;
const int N=${NFFT};vec2 cm(vec2 a,vec2 b){return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);}
void main(){ivec2 q=ivec2(gl_FragCoord.xy);int c=q.x/N;ivec2 m=ivec2(q.x%N,q.y);vec2 mk=vec2(m.x<N/2?m.x:m.x-N,m.y<N/2?m.y:m.y-N),k=mk*2.*PI/uL[c];float K=length(k);
  a=b=vec4(0);if(K<1e-5||m.x==N/2||m.y==N/2)return;vec4 h0=texelFetch(uH0,q,0);
  const float w0=2.*PI/1800.;float w=floor(sqrt(9.81*K*(1.+K*K*7.4e-5))/w0+.5)*w0,ph=mod(w*uT,2.*PI);vec2 e=vec2(cos(ph),-sin(ph));
  vec2 h=cm(h0.xy,e)+cm(h0.zw,vec2(e.x,-e.y)),ih=vec2(-h.y,h.x),n=k/K;
  vec2 dx=ih*n.x,dz=ih*n.y,xx=-h*k.x*n.x,zz=-h*k.y*n.y,xz=-h*k.x*n.y,sx=ih*k.x,sz=ih*k.y;
  a=vec4(dx.x-dz.y,dx.y+dz.x,h.x-xz.y,h.y+xz.x);b=vec4(sx.x-sz.y,sx.y+sz.x,xx.x-zz.y,xx.y+zz.x);}`
  const FS_FFT =
    HEAD +
    `uniform sampler2D uA,uB;uniform int uNs,uVert;layout(location=0) out vec4 a;layout(location=1) out vec4 b;const int N=${NFFT};
/* radix-4 Stockham: four passes per axis; every texel carries four real fields */
vec4 tw(vec4 y,vec2 w){return vec4(w.x*y.x-w.y*y.y,w.x*y.y+w.y*y.x,w.x*y.z-w.y*y.w,w.x*y.w+w.y*y.z);}
void main(){ivec2 q=ivec2(gl_FragCoord.xy);int off=0,o;if(uVert==1)o=q.y;else{off=(q.x/N)*N;o=q.x-off;}
  int f=uNs*4,r=o%f,i=(o/f)*uNs+r%uNs;a=b=vec4(0);
  for(int m=0;m<4;m++){int k=i+m*N/4;ivec2 z=uVert==1?ivec2(q.x,k):ivec2(off+k,q.y);float t=2.*PI*float((m*r)%f)/float(f);vec2 w=vec2(cos(t),sin(t));a+=tw(texelFetch(uA,z,0),w);b+=tw(texelFetch(uB,z,0),w);}}`
  const FS_OUT =
    HEAD +
    `uniform sampler2D uA,uB;uniform int uK;uniform float uAmp,uChop;layout(location=0) out vec4 a;layout(location=1) out vec4 b;
void main(){ivec2 q=ivec2(gl_FragCoord.xy)+ivec2(uK*${NFFT},0);a=texelFetch(uA,q,0)*uAmp*vec4(uChop,uChop,1,uChop);b=texelFetch(uB,q,0)*uAmp*vec4(1,1,uChop,uChop);}`
  const OCEAN = `uniform sampler2DArray oA,oB;uniform vec3 uL;
/* long and middle waves carry nearly all the displacement; the 17 m cascade adds about a centimetre */
vec4 s2(vec2 p,float l){return textureLod(oA,vec3(p/uL.x,0),0.)+textureLod(oA,vec3(p/uL.y+.37,1),max(l-3.6,0.));}
vec4 sa(vec2 p,float l){return textureLod(oA,vec3(p/uL.x,0),0.)+textureLod(oA,vec3(p/uL.y+.37,1),max(l-3.6,0.))+textureLod(oA,vec3(p/uL.z+.71,2),max(l-1.5,0.));}
`
  /* tileable foam lace (r,b), cloud noise (g) and fine bubbles (a) */
  const FS_LACE =
    HEAD +
    `out vec4 o;
vec2 hp(vec2 i,float P){i=mod(i,P);return vec2(h12(i+.37),h12(i+17.7));}
vec2 wor(vec2 x,float P){vec2 i=floor(x),f=fract(x);float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int X=-1;X<=1;X++){vec2 g=vec2(X,y),r=g+hp(i+g,P)-f;float d=dot(r,r);if(d<a){b=a;a=d;}else if(d<b)b=d;}return sqrt(vec2(a,b));}
float pn(vec2 x,float P){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h12(mod(i,P)+3.1),h12(mod(i+vec2(1,0),P)+3.1),f.x),mix(h12(mod(i+vec2(0,1),P)+3.1),h12(mod(i+1.,P)+3.1),f.x),f.y);}
float fb(vec2 x,float P){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*pn(x,P);x*=2.;P*=2.;a*=.5;}return s;}
void main(){vec2 u=gl_FragCoord.xy/1024.,w=vec2(fb(u*7.,7.),fb(u*7.+3.5,7.))-.5;w+=.35*(vec2(fb(u*26.,26.),fb(u*26.+9.,26.))-.5);
  vec2 a=wor(u*9.+w*2.4,9.),b=wor(u*23.+w*4.4,23.),c=wor(u*61.+w*6.,61.);
  float web=(1.-smoothstep(.0,.34,a.y-a.x))*.55+(1.-smoothstep(.0,.36,b.y-b.x))*.35+(1.-smoothstep(0.,.4,c.y-c.x))*.2;
  o=vec4(clamp(web,0.,1.),fb(u*5.,5.),clamp((1.-smoothstep(0.,.4,b.y-b.x))*.6+(1.-smoothstep(0.,.45,c.y-c.x))*.45,0.,1.),1.-smoothstep(.1,.6,c.x));}`
  /* nearest leg for every point near the platform: direction, distance to its surface, strength */
  const FS_RINGS =
    HEAD +
    `uniform vec4 uDomR,uRing[24];uniform int uNR;out vec4 o;void main(){vec2 X=uDomR.xy+gl_FragCoord.xy/${NRIP}.*uDomR.z;o=vec4(0,1,99,0);for(int i=0;i<uNR;i++){vec2 r=X-uRing[i].xy;float l=length(r),d=l-uRing[i].z;if(d<o.z)o=vec4(r/max(l,1e-4),d,uRing[i].w);}}`
  /* foam lives in water-particle coordinates, so it rides the orbital motion of the waves */
  const FS_FOAM =
    HEAD +
    OCEAN +
    `uniform sampler2D uPrev,uLace,uLegs;uniform vec4 uDom,uDomR,uShip;uniform float uDt,uJ,uT;uniform vec2 uWind;uniform vec4 uFall;out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/${NFOAM}.,p=uDom.xy+uv*uDom.z;vec4 a=sa(p,1.5);
  vec4 b=textureLod(oB,vec3(p/uL.x,0),0.)+textureLod(oB,vec3(p/uL.y+.37,1),0.)+.6*textureLod(oB,vec3(p/uL.z+.71,2),1.5);
  float J=(1.+b.z)*(1.+b.w)-a.w*a.w;vec2 X=p+a.xy;
  float n=textureLod(uLace,p/61.+uT*.004,0.).g,n2=textureLod(uLace,p/9.3-uT*.03,0.).g;
  float br=smoothstep(uJ,uJ-.34,J+(n-.5)*.75)*smoothstep(-.3,.5,a.z+.4);
  float ring=0.;vec2 ru=(X-uDomR.xy)/uDomR.z;vec4 g=vec4(0,1,99,0);if(all(greaterThan(ru,vec2(0)))&&all(lessThan(ru,vec2(1))))g=textureLod(uLegs,ru,0.);
  float sd=length(X-uShip.xy)-uShip.z;if(sd<g.z)g=vec4(normalize(X-uShip.xy+1e-3),sd,uShip.w);
  if(g.z<6.){float face=.5+.5*dot(g.xy,-uWind),surge=smoothstep(-.4,1.1,a.z+(n2-.5)*1.6);ring=g.w*exp(-sq(max(g.z,0.)/(.45+.8*surge)))*(.12+1.1*surge*face);}
  float fd=length(X-uFall.xy);ring+=uFall.w*exp(-sq(fd/uFall.z))*(.6+.8*n2);
  vec2 cur=uWind*.42+.5*vec2(textureLod(uLace,p/83.+vec2(.3,uT*.0011),0.).g-.5,textureLod(uLace,p/83.+vec2(.8,-uT*.0013),0.).g-.5);
  vec4 q=textureLod(uPrev,uv-cur*uDt/uDom.z,0.);
  float act=max(q.r*exp(-uDt/1.1),min(br+ring,1.)),old=q.g*exp(-uDt/(6.+9.*n))+uDt*(br*1.5+ring*.55+act*.10);
  float edge=smoothstep(0.,.02,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));o=vec4(act,min(old,1.),0,0)*edge;}`
  /* rings and reflections thrown off the legs */
  const FS_RIP =
    HEAD +
    OCEAN +
    `uniform sampler2D uPrev,uLegs;uniform vec4 uDomR;uniform float uK;out vec4 o;
void main(){ivec2 q=ivec2(gl_FragCoord.xy);vec2 uv=gl_FragCoord.xy/${NRIP}.,X=uDomR.xy+uv*uDomR.z;vec2 c=texelFetch(uPrev,q,0).rg;ivec2 m=ivec2(${NRIP - 1});
  float l=texelFetch(uPrev,max(q-ivec2(1,0),ivec2(0)),0).r+texelFetch(uPrev,min(q+ivec2(1,0),m),0).r+texelFetch(uPrev,max(q-ivec2(0,1),ivec2(0)),0).r+texelFetch(uPrev,min(q+ivec2(0,1),m),0).r-4.*c.r;
  float h=c.r+(c.r-c.g)*.988+uK*l;
  {vec4 g=texelFetch(uLegs,q,0);if(g.z<.35){float H=textureLod(oA,vec3(X/uL.y+.37,1),0.).z+textureLod(oA,vec3(X/uL.z+.71,2),1.).z+.12*textureLod(oA,vec3(X/uL.x,0),2.).z;h=mix(h,clamp(-.9*H,-.5,.5)*min(g.w+.3,1.),.75);}}
  float e=smoothstep(0.,.06,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));o=vec4(h*mix(.9,1.,e),c.r*mix(.9,1.,e),0,0);}`
  /* the sea surface as the camera sees it */
  const FS_WATER =
    HEAD +
    OCEAN +
    `uniform sampler2D uCov,uAux,uFoam,uLace,uRip,uMir;uniform sampler2DArray uVis;
uniform vec4 uDom,uDomR;uniform vec4 uLp[NL];uniform vec3 uLc[NL];uniform vec4 uDp[2],uDd[2];uniform vec3 uDc[2];
uniform float uPix,uInv,uGust,uT,uMirK;uniform vec2 uRes,uWind;out vec4 o;
vec3 sky(vec3 r){float m=max(dot(r,normalize(vec3(.55,.62,-.56))),0.);return vec3(.0016,.0019,.0023)*(1.2-.5*r.y)+vec3(.0050,.0058,.0066)*m*m*m*m*m*m+vec3(.0022,.0017,.0011)*r.y;}
void main(){vec2 uv=gl_FragCoord.xy/uRes;ivec2 iq=ivec2(uv*vec2(textureSize(uCov,0)));
  float cov=texelFetch(uCov,iq,0).a*uInv,low=texelFetch(uAux,iq,0).r*uInv;if(cov>.997&&low<.003){o=vec4(0,0,0,1e4);return;}
  vec3 d=ray(uv*2.-1.);float t=-uC.y/d.y;vec2 p=uC.xz+d.xz*t;vec4 a;float foot=t*uPix,lod=log2(foot/.0664);
  for(int i=0;i<4;i++){a=s2(p,lod);t=(a.z-uC.y)/d.y;p=mix(p,uC.xz+d.xz*t-a.xy,.85);}
  vec3 X=uC+d*t,V=-normalize(d);
  float gust=textureLod(uLace,X.xz/170.-uWind*uT*.021,0.).g*1.3+textureLod(uLace,X.xz/47.-uWind*uT*.05,0.).g*.7-.5;gust=clamp(gust*1.6,.25,1.7)*uGust;
  vec4 b0=textureLod(oB,vec3(p/uL.x,0),0.),b1=textureLod(oB,vec3(p/uL.y+.37,1),max(lod-2.05,0.)),b2=textureLod(oB,vec3(p/uL.z+.71,2),max(lod,0.));
  vec4 b=b0+b1+b2*gust;vec2 sl=b.xy/max(1.+b.zw,vec2(.35));
  vec2 ru=(X.xz-uDomR.xy)/uDomR.z;float e=1./${NRIP}.;vec2 rg=vec2(textureLod(uRip,ru+vec2(e,0),0.).r-textureLod(uRip,ru-vec2(e,0),0.).r,textureLod(uRip,ru+vec2(0,e),0.).r-textureLod(uRip,ru-vec2(0,e),0.).r)/(2.*uDomR.z*e);
  if(all(greaterThan(ru,vec2(0)))&&all(lessThan(ru,vec2(1))))sl+=rg*1.4;
  vec3 n=normalize(vec3(-sl.x,1.,-sl.y));
  /* foam: dense where it has just broken, thinning to a web as it ages */
  vec2 fuv=(p-uDom.xy)/uDom.z;vec4 f=textureLod(uFoam,fuv,0.);vec2 dr=p-uWind*uT*.42;float ll=log2(foot/.012)-1.;
  vec4 w1=textureLod(uLace,dr/11.3,max(ll,0.)),w2=textureLod(uLace,dr.yx/4.7+.3,max(ll+1.2,0.));
  float web=w1.r*.62+w2.b*.5,cl=textureLod(uLace,dr/29.,0.).g;
  float lace=smoothstep(1.02-f.g*1.05,1.30-f.g*.75,web+(cl-.5)*.55)*min(f.g*2.2,1.)*.62;
  float fresh=smoothstep(.28,.85,f.r*(.55+.75*w2.g+.35*w1.a));
  float streak=smoothstep(.60,.82,textureLod(uLace,vec2(dot(dr,uWind)/90.,dot(dr,vec2(-uWind.y,uWind.x))/9.),0.).g)*.10*w1.r;
  float foam=clamp(max(fresh*.95,lace)+streak*gust,0.,.96);
  /* lamps */
  vec4 vis[NSEA/4];vec2 vu=(X.xz-uDom.xy)/uDom.z;for(int i=0;i<NSEA/4;i++)vis[i]=textureLod(uVis,vec3(vu,float(i)),0.)*uInv;
  float mss=.0009+.0014*gust+.012*foam,a2=mss*1.6;vec3 E=vec3(0),S=vec3(0),up=normalize(vec3(-sl.x*.6,1.,-sl.y*.6));
  float nv=max(dot(n,V),.08);
  for(int i=0;i<NSEA+2;i++){vec3 L,lc;float v;
    if(i<NSEA){v=vis[i>>2][i&3];if(v<.004)continue;L=uLp[i].xyz-X;lc=uLc[i];if(v*lc.r<.02*dot(L,L)*.05)continue;}
    else{int j=i-NSEA;L=uDp[j].xyz-X;lc=uDc[j];v=smoothstep(uDd[j].w,uDd[j].w*.3+.7,dot(normalize(-L),uDd[j].xyz));if(v<=0.)continue;}
    float d2=dot(L,L);L*=inversesqrt(d2);vec3 I=lc*v/d2;E+=I*max(dot(up,L)*.8+.2,0.);
    vec3 H=normalize(L+V);float nh=max(dot(n,H),0.),q=nh*nh*(a2-1.)+1.;S+=I*min(a2/(PI*q*q),190.)*(.02+.98*pow(1.-max(dot(V,H),0.),5.))/(4.*nv)*.9;}
  vec3 R=reflect(-V,n);R.y=abs(R.y);float F=.02+.98*pow(1.-nv,5.);
  vec3 Q=X+R*((27.-X.y)/max(R.y,.22));vec3 mq=vec3(Q.x,-Q.y,Q.z)-uC;float mz=dot(mq,uF);vec2 mu=vec2(dot(mq,uR)/(mz*uTan.x),dot(mq,uU)/(mz*uTan.y))/uMirK*.5+.5;
  vec4 mir=textureLod(uMir,mu,0.)*uInv*step(0.,mu.x)*step(mu.x,1.)*step(0.,mu.y)*step(mu.y,1.);vec3 refl=min(mir.rgb,vec3(2.))+sky(R)*(1.-min(mir.a,1.));
  /* light that enters the water and comes back out: a dull bottle green, stronger through crests */
  vec3 body=vec3(.0024,.0050,.0044)*(1.+.55*clamp(a.z*.7+b0.x*0.,-.6,1.6))*(.9+1.6*f.g);
  vec3 c=body*E+refl*F+S*(1.-foam);
  vec3 amb=vec3(.0028,.0031,.0034);c=mix(c,vec3(.62,.64,.63)/PI*(E*(.55+.6*w2.g)+amb*PI*.8),foam);
  o=vec4(c,t*length(d));}`

  /* ===== live layers ===== */
  const VS_DYN = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec3 aP;layout(location=1) in vec4 aN;layout(location=2) in vec4 aC;layout(location=3) in vec4 aE;
uniform mat4 uVP;uniform mat4 uPart[16];uniform float uT,uGust;uniform vec2 uWind;out vec3 vP;out vec3 vN;flat out vec4 vC;flat out vec4 vE;
void main(){int k=int(aN.w*127.+.5),m=int(aC.a*255.+.5);mat4 A=uPart[k];vec4 p=A*vec4(aP,1.);vec3 n=mat3(A)*aN.xyz;
  if(k==4&&m==${M.CABLE}){float s=aE.w,f=aP.x*.05+aP.z*.03;p.xz+=uWind*s*(1.1*uGust*(.55+.3*sin(uT*.9+f)+.25*sin(uT*2.3+f*3.)));p.y+=s*.25*sin(uT*1.7+f*2.);}
  if(m==${M.CLOTH}){float s=aE.w;vec3 h=vec3(p.x-s*0.,p.yz);vec3 root=aP.y>48.?vec3(-1.8,50.2,-22.6):vec3(12.,45.7,-13.);vec3 q=aP-root;float g=clamp(uGust,.3,1.4),yaw=atan(uWind.y,uWind.x)+.28*sin(uT*.7)*s+.18*sin(uT*3.1-s*5.)*s;
    float droop=mix(1.1,.18,smoothstep(.4,1.1,g))*s;q.z+=.22*s*sin(s*7.-uT*(6.+4.*g));q.y+=.12*s*sin(s*9.-uT*7.3);q.y-=q.x*droop;q.x*=1.-.25*droop;
    q=vec3(q.x*cos(yaw)-q.z*sin(yaw),q.y,q.x*sin(yaw)+q.z*cos(yaw));p.xyz=root+q;n=vec3(n.x*cos(yaw)-n.z*sin(yaw),n.y,n.x*sin(yaw)+n.z*cos(yaw));}
  vP=p.xyz;vN=n;vC=aC;vE=aE;gl_Position=uVP*p;}`
  const FS_DYN =
    HEAD +
    NOISE3 +
    `in vec3 vP;in vec3 vN;flat in vec4 vC;flat in vec4 vE;uniform sampler2D uRef;uniform vec4 uLp[NL],uLd[NL];uniform vec3 uLc[NL];uniform vec2 uRes;out vec4 o;
void main(){float t=dot(vP-uC,uF),s=texelFetch(uRef,ivec2(gl_FragCoord.xy/uRes*vec2(textureSize(uRef,0))),0).r;if(t>s+.12||vP.y<.0)discard;
  int m=int(vC.a*255.+.5);vec3 col=vC.rgb*vC.rgb,N=normalize(vN),V=normalize(uC-vP);if(dot(N,V)<0.)N=-N;
  if(m==${M.LAMP}){o=vec4(col*vE.x*90.,1);return;}if(m==${M.HAZ})col=mix(col,vec3(.03),step(.5,fract((vP.x+vP.y)*1.1)));
  vec3 c=col*vec3(.0045,.0044,.0042);for(int i=0;i<NL;i++){vec3 L=uLp[i].xyz-vP;float d2=dot(L,L);L*=inversesqrt(d2);float k=smoothstep(uLd[i].w,uLd[i].w*.35+.65,dot(-L,uLd[i].xyz));if(k<=0.)continue;
    vec3 H=normalize(L+V);float nl=max(dot(N,L),0.);if(m==${M.CLOTH})nl=.35+.65*nl;c+=uLc[i]*k/max(d2,2.)*(col/PI*nl+.05*nl*pow(max(dot(N,H),0.),24.));
    c+=uLc[i]*col*.010/max(d2,60.)*(.4+.6*max(-N.y,0.));}
  o=vec4(c,1);}`
  /* platform + sea + mist */
  const FS_COMP =
    HEAD +
    `uniform sampler2D g0,g1,g2,g3,uAux,uFog,uWat,uDyn,uLace;uniform vec4 uG;uniform float uInv,uT,uMist;uniform vec2 uRes,uWind;uniform vec3 uFogC[4];out vec4 o;
void main(){ivec2 q=ivec2(gl_FragCoord.xy);vec2 uv=gl_FragCoord.xy/uRes;vec4 a=texelFetch(g0,q,0)*uInv;vec3 c=a.rgb*uG.x+uInv*(texelFetch(g1,q,0).rgb*uG.y+texelFetch(g2,q,0).rgb*uG.z+texelFetch(g3,q,0).rgb*uG.w);
  float al=min(a.a,1.);vec2 x=texelFetch(uAux,q,0).rg*uInv;vec4 w=textureLod(uWat,uv,0.);vec3 d=ray(uv*2.-1.);float dl=length(d);
  if(x.r>.002){float h=x.g/x.r,tl=(uC.y-h)/(-d.y)*dl,dep=tl-w.a,s=dep>-.25?1.-exp(-max(dep+.05,0.)*1.5):0.;float k=x.r/max(al,1e-3)*s;c*=1.-k;al-=x.r*s;}
  c+=w.rgb*(1.-al);
  vec4 dy=textureLod(uDyn,uv,0.);c=c*(1.-dy.a)+dy.rgb;
  vec3 X=uC+d*(uC.y-14.)/(-d.y);vec4 f=textureLod(uFog,uv,0.)*uInv;
  float n=textureLod(uLace,X.xz/95.-uWind*uT*.022,1.).g*.6+textureLod(uLace,X.xz/37.-uWind*uT*.05+vec2(0.,uT*.004),1.).g*.4;n=.30+1.75*smoothstep(.22,.78,n);
  c=c*mix(1.,.90,min(uMist*n*.5,1.))+(uFogC[0]*f.r*uG.x+uFogC[1]*f.g*uG.y+uFogC[2]*f.b*uG.z+uFogC[3]*f.a*uG.w)*n*uMist;
  c+=vec3(.00016,.00018,.00020)*uMist*n;
  o=vec4(c,1);}`
  /* steam and falling water: soft lit puffs */
  const VS_PUFF = `#version 300 es
precision highp float;layout(location=0) in vec4 aPos;layout(location=1) in vec4 aCol;layout(location=2) in vec4 aX;
uniform vec3 uC,uF,uR,uU;uniform vec2 uTan;out vec2 vQ;out vec4 vCol;out vec4 vX;out float vT;
void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;float c=cos(aX.y),s=sin(aX.y);vQ=q;vCol=aCol;vX=aX;vec2 r=vec2(q.x*c-q.y*s,q.x*s+q.y*c)*vec2(1.,aX.z);
  vec3 P=aPos.xyz+(uR*r.x+uU*r.y)*aPos.w-uC;float z=dot(P,uF);vT=z;gl_Position=vec4(dot(P,uR)/uTan.x,dot(P,uU)/uTan.y,0.,z);}`
  const FS_PUFF =
    HEAD +
    `in vec2 vQ;in vec4 vCol;in vec4 vX;in float vT;uniform sampler2D uRef,uLace;uniform vec2 uRes;out vec4 o;
void main(){float r=dot(vQ,vQ);if(r>1.)discard;float s=texelFetch(uRef,ivec2(gl_FragCoord.xy/uRes*vec2(textureSize(uRef,0))),0).r,soft=clamp((s-vT+.6)/1.6,0.,1.);
  float n=textureLod(uLace,vQ*.09+vX.x,1.).g*.65+textureLod(uLace,vQ*.23+vX.x*3.1,1.).g*.35;float a=vCol.a*sq(1.-r)*smoothstep(.26,.66,n+(1.-r)*.16)*soft;o=vec4(vCol.rgb*a,a);}`
  /* small luminous points: status lamps, beacons, navigation lights */
  const VS_LED = `#version 300 es
precision highp float;layout(location=0) in vec4 aPos;layout(location=1) in vec4 aCol;uniform vec3 uC,uF,uR,uU;uniform vec2 uTan,uRes;out vec3 vCol;out float vT;
void main(){vec3 P=aPos.xyz-uC;float z=dot(P,uF);vCol=aCol.rgb*aCol.a;vT=z;gl_Position=vec4(dot(P,uR)/uTan.x,dot(P,uU)/uTan.y,0.,z);gl_PointSize=max(3.,aPos.w*uRes.y/720.);}`
  const FS_LED =
    HEAD +
    `in vec3 vCol;in float vT;uniform sampler2D uRef;uniform vec2 uRes;out vec4 o;
void main(){float s=texelFetch(uRef,ivec2(gl_FragCoord.xy/uRes*vec2(textureSize(uRef,0))),0).r;if(vT>s+.6)discard;vec2 q=gl_PointCoord*2.-1.;o=vec4(vCol*exp(-3.2*dot(q,q))*step(dot(q,q),1.),0);}`
  /* gas flare: a turbulent flame marched through the view */
  const FS_FLARE =
    HEAD +
    NOISE3 +
    `uniform vec3 uTip,uAx;uniform float uLen,uT,uPow;uniform vec2 uRes;out vec4 o;
void main(){vec3 rd=normalize(ray(gl_FragCoord.xy/uRes*2.-1.));vec3 m=uTip+uAx*uLen*.55;float b=dot(m-uC,rd),rad=uLen*.85,h=dot(m-uC,m-uC)-b*b;o=vec4(0);if(h>rad*rad)return;
  float half_=sqrt(rad*rad-h),st=half_*2./26.;float j=h13(vec3(gl_FragCoord.xy,fract(uT)*61.));vec3 s=vec3(0);float al=0.;
  for(int i=0;i<26;i++){vec3 p=uC+rd*(b-half_+(float(i)+j)*st)-uTip;float a=dot(p,uAx)/uLen;if(a<-.02||a>1.35)continue;vec3 f=p-uAx*uT*8.5;
    vec3 w=vec3(vn(f*.42),vn(f*.42+31.),vn(f*.42+67.))-.5;w+=.5*(vec3(vn(f*1.1+5.),vn(f*1.1+15.),vn(f*1.1+25.))-.5);
    vec3 q=p-uAx*a*uLen+w*a*uLen*.62;float r=length(q)/(uLen*(.035+.20*pow(max(a,0.),.75)*(1.25-.62*a)));
    float n=fbm(f*.9+w*2.),D=smoothstep(1.,.15,r+(n-.42)*1.5*min(a*3.,1.)+sq(max(a-.35,0.))*1.5);
    vec3 e=mix(vec3(1.,.27,.045),vec3(1.,.60,.23),smoothstep(.15,.8,D*(1.15-a*.7)));s+=(1.-al)*e*D*D*st*uPow;al+=(1.-al)*D*st*.10;}
  o=vec4(s,al*.6);}`

  /* ===== optics, sensor, codec ===== */
  const FS_DOWN =
    HEAD +
    `uniform sampler2D uS;uniform vec2 uPx;uniform float uFirst;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy*uPx;vec4 s=vec4(0);for(int i=0;i<4;i++){vec2 f=vec2(i&1,i>>1)*2.-1.;vec3 c=min(textureLod(uS,u+f*uPx*.5,0.).rgb,vec3(60.));float w=mix(1.,1./(1.+.35*dot(c,vec3(.3,.5,.2))),uFirst);s+=vec4(c*w,w);}o=vec4(s.rgb/s.a,1);}`
  const FS_UP =
    HEAD +
    `uniform sampler2D uS;uniform vec2 uPx;uniform float uW;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy*uPx;vec2 e=1./vec2(textureSize(uS,0));vec3 c=textureLod(uS,u,0.).rgb*4.;
  c+=(textureLod(uS,u+vec2(e.x,0),0.).rgb+textureLod(uS,u-vec2(e.x,0),0.).rgb+textureLod(uS,u+vec2(0,e.y),0.).rgb+textureLod(uS,u-vec2(0,e.y),0.).rgb)*2.;
  c+=textureLod(uS,u+e,0.).rgb+textureLod(uS,u-e,0.).rgb+textureLod(uS,u+vec2(e.x,-e.y),0.).rgb+textureLod(uS,u-vec2(e.x,-e.y),0.).rgb;o=vec4(c/16.*uW,1);}`
  const FS_SENSOR =
    HEAD +
    NOISE3 +
    `uniform sampler2D uS,uB0,uB1,uLace;uniform vec2 uRes;uniform float uFr,uExp,uHaze,uT;uniform vec4 uDrop[14];uniform int uND;out vec4 o;
vec3 tone(vec3 x){x*=uExp;x=mix(x,vec3(dot(x,vec3(.3,.55,.15))),.20);vec3 y=1.-exp(-x*1.25);return mix(y,x*1.02/(x+.55),.35);}
void main(){vec2 u=gl_FragCoord.xy/uRes,v=u-.5;v.x*=uRes.x/uRes.y;float r2=dot(v,v);u=.5+(u-.5)*(1.+.055*r2)/(1.+.055*1.04);
  vec2 e=(.62+.95*r2)/uRes;vec3 c=textureLod(uS,u,0.).rgb*.48;for(int i=0;i<4;i++){vec2 f=vec2(i&1,i>>1)*2.-1.;c+=min(textureLod(uS,u+f*e,0.).rgb,vec3(50.))*.13;}
  vec3 bl=textureLod(uB0,u,0.).rgb;float haze=uHaze*smoothstep(.35,.75,textureLod(uLace,u*vec2(.31,.2)+.13,2.).g);c=mix(c,bl,.060+.20*haze);
  /* moisture sitting on the dome: each bead is a small, badly focused lens */
  for(int i=0;i<uND;i++){vec4 D=uDrop[i];vec2 q=(u-D.xy)*vec2(uRes.x/uRes.y,1.)/D.z;float l=length(q);if(l>1.4)continue;float an=atan(q.y,q.x);l*=1.+.10*sin(an*2.+D.x*40.)+.06*sin(an*3.+D.y*70.);
    float k=smoothstep(1.,.55,l)*D.w;if(k<=0.)continue;vec2 ru=D.xy-q*D.z*vec2(uRes.y/uRes.x,1.)*(1.2+2.6*l*l);vec3 rc=textureLod(uB1,clamp(ru,.01,.99),0.).rgb*1.12;rc*=.82+.36*smoothstep(-.8,.9,q.y*.8+l*.3);c=mix(c,rc,k*.80);}
  c*=mix(1.,.46,smoothstep(.12,1.02,r2));
  c=tone(c);c=pow(max(c,0.),vec3(1./2.15));c=c*.985+vec3(.012,.013,.0145);
  float lum=dot(c,vec3(.3,.59,.11)),s=.0135+.011*sqrt(max(1.-lum,0.));vec3 g=vec3(gl_FragCoord.xy,mod(uFr,997.)*1.7);
  float n=(h13(g)+h13(g+71.)-1.)+.8*(vn(vec3(gl_FragCoord.xy*.55,uFr*3.1))-.5);vec3 cn=vec3(vn(vec3(gl_FragCoord.xy*.21,uFr*1.3)),0.,vn(vec3(gl_FragCoord.xy*.21+90.,uFr*1.7)))-.5;
  c+=n*s*1.25+cn*s*.75;
  float Y=dot(c,vec3(.299,.587,.114));o=vec4(Y,(c.b-Y)*.564+.5,(c.r-Y)*.713+.5,1);}`
  /* P-frame coding with zero motion: transform the difference from the last decoded frame, quantise it, add it back */
  const DCT = `float cs(int k){return k==0?.35355339:.5;}float bs(int x,int u){return cos(float((2*x+1)*u)*PI/16.);}`
  const FS_C1 =
    HEAD +
    DCT +
    `uniform sampler2D uS,uPrev;out vec4 o;void main(){ivec2 q=ivec2(gl_FragCoord.xy);int b=q.x&~7,u=q.x&7;vec3 s=vec3(0);ivec2 m=textureSize(uS,0)-1;for(int i=0;i<8;i++){ivec2 z=min(ivec2(b+i,q.y),m);s+=(texelFetch(uS,z,0).rgb-texelFetch(uPrev,z,0).rgb)*bs(i,u);}o=vec4(s*cs(u),1);}`
  const FS_C2 =
    HEAD +
    DCT +
    `uniform sampler2D uS;uniform float uQ;out vec4 o;void main(){ivec2 q=ivec2(gl_FragCoord.xy);int b=q.y&~7,v=q.y&7,u=q.x&7;vec3 s=vec3(0);for(int i=0;i<8;i++)s+=texelFetch(uS,ivec2(q.x,b+i),0).rgb*bs(i,v);s*=cs(v);
  float f=float(u+v);vec3 Q=vec3(.040+.0052*f,.060+.020*f,.060+.020*f)*uQ;if(u>3||v>3)s.yz=vec2(0);s=sign(s)*floor(abs(s)/Q+.33)*Q;o=vec4(s,1);}`
  const FS_C3 =
    HEAD +
    DCT +
    `uniform sampler2D uS;out vec4 o;void main(){ivec2 q=ivec2(gl_FragCoord.xy);int b=q.y&~7,y=q.y&7;vec3 s=vec3(0);for(int v=0;v<8;v++)s+=texelFetch(uS,ivec2(q.x,b+v),0).rgb*cs(v)*bs(y,v);o=vec4(s,1);}`
  const FS_C4 =
    HEAD +
    DCT +
    `uniform sampler2D uS,uPrev;out vec4 o;void main(){ivec2 q=ivec2(gl_FragCoord.xy);int b=q.x&~7,x=q.x&7;vec3 s=vec3(0);for(int u=0;u<8;u++)s+=texelFetch(uS,ivec2(b+u,q.y),0).rgb*cs(u)*bs(x,u);o=vec4(texelFetch(uPrev,q,0).rgb+s,1);}`
  const FS_SHOW =
    HEAD +
    `uniform sampler2D uS;uniform vec2 uCan,uCrop;uniform float uFade;out vec4 o;
void main(){vec2 u=.5+(gl_FragCoord.xy/uCan-.5)*uCrop,R=vec2(textureSize(uS,0)),e=.42/R;vec3 y=textureLod(uS,u,0.).rgb*.4;for(int i=0;i<4;i++){vec2 f=vec2(i&1,i>>1)*2.-1.;y+=textureLod(uS,u+f*e,0.).rgb*.15;}
  y.yz-=.5;vec3 c=vec3(y.x+1.402*y.z,y.x-.344*y.y-.714*y.z,y.x+1.772*y.y);o=vec4(clamp(c*uFade,0.,1.),1);}`

  /* ---------- WebGL plumbing ---------- */
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
  })
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) {
    fail('This camera needs WebGL 2 with float render targets.')
    return
  }
  gl.getExtension('OES_texture_float_linear')
  gl.getExtension('EXT_float_blend')
  const FMT = {
    [gl.RGBA16F]: [gl.RGBA, gl.HALF_FLOAT],
    [gl.RGBA32F]: [gl.RGBA, gl.FLOAT],
    [gl.R32F]: [gl.RED, gl.FLOAT],
    [gl.RG16F]: [gl.RG, gl.HALF_FLOAT],
    [gl.RG32F]: [gl.RG, gl.FLOAT],
    [gl.RGBA8]: [gl.RGBA, gl.UNSIGNED_BYTE],
    [gl.DEPTH_COMPONENT24]: [gl.DEPTH_COMPONENT, gl.UNSIGNED_INT],
  }
  function tex(w, h, f, o = {}) {
    const t = gl.createTexture(),
      g = o.layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D,
      lv = o.mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1
    gl.bindTexture(g, t)
    if (o.layers) gl.texStorage3D(g, lv, f, w, h, o.layers)
    else gl.texStorage2D(g, lv, f, w, h)
    if (o.data) gl.texSubImage2D(g, 0, 0, 0, w, h, ...FMT[f], o.data)
    const m = o.near ? gl.NEAREST : gl.LINEAR,
      r = o.rep ? gl.REPEAT : gl.CLAMP_TO_EDGE
    gl.texParameteri(g, gl.TEXTURE_MAG_FILTER, m)
    gl.texParameteri(g, gl.TEXTURE_MIN_FILTER, o.mips ? gl.LINEAR_MIPMAP_LINEAR : m)
    gl.texParameteri(g, gl.TEXTURE_WRAP_S, r)
    gl.texParameteri(g, gl.TEXTURE_WRAP_T, r)
    if (o.cmp) {
      gl.texParameteri(g, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
      gl.texParameteri(g, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL)
    }
    return { t, g, w, h }
  }
  function fbo(ts, depth) {
    const f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    ts.forEach((x, i) => {
      const [t, l] = Array.isArray(x) ? x : [x]
      l === undefined
        ? gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t.t, 0)
        : gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, t.t, 0, l)
    })
    if (depth) {
      if (depth === true) {
        const r = gl.createRenderbuffer(),
          t = ts[0]
        gl.bindRenderbuffer(gl.RENDERBUFFER, r)
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, t.w, t.h)
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r)
      } else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth.t, 0)
    }
    gl.drawBuffers(ts.length ? ts.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE])
    const b = ts.length ? (Array.isArray(ts[0]) ? ts[0][0] : ts[0]) : depth
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER)
    if (st !== gl.FRAMEBUFFER_COMPLETE) throw Error('framebuffer ' + st.toString(16))
    return { f, w: b.w, h: b.h }
  }
  const target = (w, h, f, o) => {
    const t = tex(w, h, f, o)
    return Object.assign(fbo([t]), { t })
  }
  const pair = (w, h, f, o) => {
    const p = [target(w, h, f, o), target(w, h, f, o)]
    p.swap = () => p.reverse()
    return p
  }
  class Prog {
    constructor(vs, fs) {
      const p = (this.p = gl.createProgram())
      for (const [k, s] of [
        [gl.VERTEX_SHADER, vs],
        [gl.FRAGMENT_SHADER, fs],
      ]) {
        const h = gl.createShader(k)
        gl.shaderSource(h, s)
        gl.compileShader(h)
        gl.attachShader(p, h)
        this['s' + k] = h
      }
      gl.linkProgram(p)
    }
    ready() {
      const p = this.p
      if (!gl.getProgramParameter(p, gl.LINK_STATUS))
        throw Error(
          (gl.getProgramInfoLog(p) || '') +
            (gl.getShaderInfoLog(this['s' + gl.VERTEX_SHADER]) || '') +
            (gl.getShaderInfoLog(this['s' + gl.FRAGMENT_SHADER]) || ''),
        )
      gl.useProgram(p)
      this.u = {}
      let n = 0
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const a = gl.getActiveUniform(p, i),
          k = a.name.replace('[0]', ''),
          l = gl.getUniformLocation(p, a.name),
          u = (this.u[k] = { l, ty: a.type })
        if ([gl.SAMPLER_2D, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_SHADOW].includes(a.type)) {
          u.n = n++
          gl.uniform1i(l, u.n)
        }
      }
      return this
    }
    set(v) {
      gl.useProgram(this.p)
      for (const k in v) {
        const u = this.u[k],
          x = v[k]
        if (!u || x === undefined) continue
        if (u.n !== undefined) {
          gl.activeTexture(gl.TEXTURE0 + u.n)
          gl.bindTexture(x.g, x.t)
          continue
        }
        switch (u.ty) {
          case gl.FLOAT:
            x.length ? gl.uniform1fv(u.l, x) : gl.uniform1f(u.l, x)
            break
          case gl.INT:
            gl.uniform1i(u.l, x)
            break
          case gl.FLOAT_VEC2:
            gl.uniform2fv(u.l, x)
            break
          case gl.FLOAT_VEC3:
            gl.uniform3fv(u.l, x)
            break
          case gl.FLOAT_VEC4:
            gl.uniform4fv(u.l, x)
            break
          case gl.FLOAT_MAT4:
            gl.uniformMatrix4fv(u.l, false, x)
            break
        }
      }
      return this
    }
  }
  const EYEU = { uC: EYE.C, uF: EYE.F, uR: EYE.R, uU: EYE.U, uTan: [EYE.tx, EYE.ty] }
  const emptyVAO = gl.createVertexArray()
  const bind = (t) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null)
    t && gl.viewport(0, 0, t.w, t.h)
  }
  function draw(p, t, v) {
    bind(t)
    p.set(v)
    gl.bindVertexArray(emptyVAO)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  function meshVAO(g) {
    const a = gl.createVertexArray()
    gl.bindVertexArray(a)
    const up = (d, l, n, t, z) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW)
      gl.enableVertexAttribArray(l)
      gl.vertexAttribPointer(l, n, t, z, 0, 0)
    }
    up(new Float32Array(g.p), 0, 3, gl.FLOAT, false)
    up(new Int8Array(g.n), 1, 4, gl.BYTE, true)
    up(new Uint8Array(g.c), 2, 4, gl.UNSIGNED_BYTE, true)
    up(new Uint8Array(g.e), 3, 4, gl.UNSIGNED_BYTE, true)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(g.i), gl.STATIC_DRAW)
    gl.bindVertexArray(null)
    return { a, n: g.i.length }
  }
  const drawMesh = (m) => {
    gl.bindVertexArray(m.a)
    gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0)
  }

  /* ---------- programs ---------- */
  const P = {}
  for (const [k, v, f] of [
    ['shadow', VS_MESH, FS_SHADOW],
    ['gbuf', VS_MESH, FS_GBUF],
    ['base', VS_FULL, FS_BASE],
    ['ref', VS_FULL, FS_REF],
    ['light', VS_FULL, FS_LIGHT],
    ['fog', VS_FULL, FS_FOG],
    ['wvis', VS_FULL, FS_WVIS],
    ['spec', VS_FULL, FS_SPEC],
    ['fft', VS_FULL, FS_FFT],
    ['out', VS_FULL, FS_OUT],
    ['lace', VS_FULL, FS_LACE],
    ['rings', VS_FULL, FS_RINGS],
    ['foam', VS_FULL, FS_FOAM],
    ['rip', VS_FULL, FS_RIP],
    ['water', VS_FULL, FS_WATER],
    ['dyn', VS_DYN, FS_DYN],
    ['comp', VS_FULL, FS_COMP],
    ['puff', VS_PUFF, FS_PUFF],
    ['led', VS_LED, FS_LED],
    ['flare', VS_FULL, FS_FLARE],
    ['down', VS_FULL, FS_DOWN],
    ['up', VS_FULL, FS_UP],
    ['sensor', VS_FULL, FS_SENSOR],
    ['c1', VS_FULL, FS_C1],
    ['c2', VS_FULL, FS_C2],
    ['c3', VS_FULL, FS_C3],
    ['c4', VS_FULL, FS_C4],
    ['show', VS_FULL, FS_SHOW],
  ])
    P[k] = new Prog(v, f)
  for (const k in P) {
    try {
      P[k].ready()
    } catch (e) {
      throw Error(k + ': ' + e.message, { cause: e })
    }
    P[k].set(EYEU)
  }

  /* ---------- scene ---------- */
  const plat = meshVAO(buildPlatform())
  lights.sort((a, b) => !!b.sea - !!a.sea)
  if (lights.findIndex((l) => !l.sea) > NSEA) console.warn('more sea lamps than NSEA')
  const movingGeo = buildMoving(),
    moving = meshVAO(movingGeo.g),
    TIP = movingGeo.tip
  const ground = (nx, ny, h = 0) => {
    const d = add(EYE.F, add(mul(EYE.R, nx * EYE.tx), mul(EYE.U, ny * EYE.ty))),
      t = (h - EYE.C[1]) / d[1]
    return [EYE.C[0] + d[0] * t, EYE.C[2] + d[2] * t]
  }
  const DOM = (() => {
    const c = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map((q) => ground(...q)),
      x0 = Math.min(...c.map((p) => p[0])) - 9,
      x1 = Math.max(...c.map((p) => p[0])) + 9,
      z0 = Math.min(...c.map((p) => p[1])) - 9,
      z1 = Math.max(...c.map((p) => p[1])) + 9,
      s = Math.max(x1 - x0, z1 - z0)
    return [(x0 + x1 - s) / 2, (z0 + z1 - s) / 2, s, 0]
  })()
  const DOMR = (() => {
    const xs = legRings.map((r) => r[0]),
      zs = legRings.map((r) => r[1]),
      a = Math.min(...xs) - 22,
      b = Math.max(...xs) + 22,
      c = Math.min(...zs) - 22,
      d = Math.max(...zs) + 22,
      s = Math.max(b - a, d - c)
    return [(a + b - s) / 2, (c + d - s) / 2, s, 0]
  })()
  const RINGS = new Float32Array(96)
  legRings.slice(0, 24).forEach((r, i) => RINGS.set(r, i * 4))

  /* ---------- sea state ----------
   JONSWAP wind sea (13 m/s over 120 km of fetch) plus an older swell crossing it. */
  const WIND = norm([0.8, -0.6, 0]).slice(0, 2),
    SWELL = [-0.42, -0.91],
    CASC = [311, 71, 17],
    CUT = [0, 1.02, 5.2, 1e9]
  function spectrum() {
    const N = NFFT,
      g = 9.81,
      r = rng(90210),
      gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r()),
      norms = {}
    const Q = (s) =>
      (norms[(s = Math.round(s * 2) / 2)] ??= (() => {
        let q = 0
        for (let i = 0; i < 360; i++)
          q += Math.pow(Math.abs(Math.cos(((i / 360) * TAU - Math.PI) / 2)), 2 * s)
        return 1 / ((q * TAU) / 360)
      })())
    const spread = (th, s) =>
      Q(s) * Math.pow(Math.abs(Math.cos(th / 2)), 2 * (Math.round(s * 2) / 2))
    const jon = (w, wp, al, ga) => {
      const s = w <= wp ? 0.07 : 0.09
      return (
        al *
        g *
        g *
        Math.pow(w, -5) *
        Math.exp(-1.25 * Math.pow(wp / w, 4)) *
        Math.pow(ga, Math.exp(-((w - wp) ** 2) / (2 * s * s * wp * wp)))
      )
    }
    const U = 13,
      F = 120e3,
      wp = 22 * Math.cbrt((g * g) / (U * F)),
      al = 0.076 * Math.pow((U * U) / (F * g), 0.22),
      sp = TAU / 11.5
    let m0 = 0
    for (let w = 0.2; w < 3; w += 0.005) m0 += jon(w, sp, 0.01, 5) * 0.005
    const sa = (0.01 * ((1.25 * 1.25) / 16)) / m0
    const wa = Math.atan2(WIND[1], WIND[0]),
      swa = Math.atan2(SWELL[1], SWELL[0]),
      h = new Float32Array(N * 3 * N * 4),
      re = new Float32Array(N * N),
      im = new Float32Array(N * N)
    for (let c = 0; c < 3; c++) {
      const L = CASC[c],
        dk = TAU / L
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const kx = (i < N / 2 ? i : i - N) * dk,
            kz = (j < N / 2 ? j : j - N) * dk,
            K = Math.hypot(kx, kz),
            q = j * N + i,
            a = gauss() * Math.SQRT1_2,
            b = gauss() * Math.SQRT1_2
          re[q] = im[q] = 0
          if (K <= CUT[c] || K > CUT[c + 1] || K < 0.02) continue
          const w = Math.sqrt(g * K),
            dw = g / (2 * w),
            th = Math.atan2(kz, kx),
            x = w / wp,
            s = x < 1 ? 11 * Math.pow(x, 3) : Math.max(1.5, 11 * Math.pow(x, -1.3))
          const E =
              jon(w, wp, al, 3.3) * spread(th - wa, s) + jon(w, sp, sa, 5) * spread(th - swa, 26),
            A = Math.sqrt((((E * dw) / K) * dk * dk) / 2) * Math.exp(-K * K * 0.00022)
          re[q] = a * A
          im[q] = b * A
        }
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const q = j * N + i,
            m = ((N - j) % N) * N + ((N - i) % N),
            o = (j * N * 3 + c * N + i) * 4
          h[o] = re[q]
          h[o + 1] = im[q]
          h[o + 2] = re[m]
          h[o + 3] = -im[m]
        }
    }
    return h
  }
  const F32 = { near: true },
    H0 = tex(NFFT * 3, NFFT, gl.RGBA32F, { near: true, data: spectrum() })
  const fftA = [0, 1].map(() => {
    const a = tex(NFFT * 3, NFFT, gl.RGBA32F, F32),
      b = tex(NFFT * 3, NFFT, gl.RGBA32F, F32)
    return Object.assign(fbo([a, b]), { a, b })
  })
  const OA = tex(NFFT, NFFT, gl.RGBA16F, { layers: 3, rep: true, mips: true }),
    OB = tex(NFFT, NFFT, gl.RGBA16F, { layers: 3, rep: true, mips: true }),
    oceanOut = [0, 1, 2].map((i) =>
      fbo([
        [OA, i],
        [OB, i],
      ]),
    )
  const lace = target(1024, 1024, gl.RGBA8, { rep: true, mips: true })
  draw(P.lace, lace, {})
  gl.bindTexture(gl.TEXTURE_2D, lace.t.t)
  gl.generateMipmap(gl.TEXTURE_2D)
  const foam = pair(NFOAM, NFOAM, gl.RGBA16F),
    rip = pair(NRIP, NRIP, gl.RG16F)
  const OC = { oA: OA, oB: OB, uL: CASC },
    legs = target(NRIP, NRIP, gl.RGBA16F),
    SHIPR = [0, -1e4, 1, 0]
  draw(P.rings, legs, { uDomR: DOMR, uRing: RINGS, uNR: Math.min(24, legRings.length) })
  function ocean(t, amp) {
    draw(P.spec, fftA[0], { uH0: H0, uT: t % 1800, uL: CASC })
    let s = 0
    for (let v = 0; v < 2; v++)
      for (let n = 1; n < NFFT; n *= 4) {
        draw(P.fft, fftA[1 - s], { uA: fftA[s].a, uB: fftA[s].b, uNs: n, uVert: v })
        s = 1 - s
      }
    for (let k = 0; k < 3; k++)
      draw(P.out, oceanOut[k], {
        uA: fftA[s].a,
        uB: fftA[s].b,
        uK: k,
        uAmp: amp[k],
        uChop: [1.12, 1.05, 0.85][k],
      })
    for (const x of [OA, OB]) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, x.t)
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
    }
  }

  /* ---------- static bake ----------
   A generator: each step adds one lamp, seen from one jittered position. */
  const SM = 1024,
    shMap = tex(SM, SM, gl.DEPTH_COMPONENT24, { cmp: true }),
    shF = fbo([], shMap)
  const gset = (w, h) => {
    const a = tex(w, h, gl.RGBA32F, F32),
      b = tex(w, h, gl.RGBA16F, F32),
      c = tex(w, h, gl.RGBA16F, F32),
      d = tex(w, h, gl.RGBA16F, F32)
    return Object.assign(fbo([a, b, c, d], true), { P: a, N: b, A: c, E: d })
  }
  let G = gset(RW, RH),
    GM = gset(RW / 2, RH / 2)
  const layerSet = () => {
    const g = [0, 1, 2, 3].map(() => target(RW, RH, gl.RGBA16F)),
      aux = target(RW, RH, gl.RGBA16F)
    return {
      g,
      aux,
      fog: target(RW / 2, RH / 2, gl.RGBA16F),
      mir: target(RW / 2, RH / 2, gl.RGBA16F),
      all: fbo([...g.map((x) => x.t), aux.t]),
      vis: (() => {
        const t = tex(512, 512, gl.RGBA16F, { layers: NSEA / 4 })
        return { t, f: [...Array(NSEA / 4).keys()].map((i) => fbo([[t, i]])) }
      })(),
    }
  }
  const ACC = layerSet(),
    SHOW = layerSet(),
    refT = target(RW, RH, gl.R32F, F32)
  const blit = (a, b) => {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, a.f)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, b.f)
    gl.blitFramebuffer(0, 0, a.w, a.h, 0, 0, b.w, b.h, gl.COLOR_BUFFER_BIT, gl.NEAREST)
  }
  const wipe = (t) => {
    bind(t)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
  }
  let sweeps = 0
  const SWEEPS = 72,
    r2 = rng(77),
    halton = (i, b) => {
      let f = 1,
        r = 0
      while (i > 0) {
        f /= b
        r += f * (i % b)
        i = Math.floor(i / b)
      }
      return r
    }
  function gbuffer(T, flip, k, seed, jx, jy) {
    const pr = persp(EYE.tx * k, EYE.ty * k, 0.5, 400)
    pr[8] = (jx * 2) / T.w
    pr[9] = (jy * 2) / T.h
    bind(T)
    gl.enable(gl.DEPTH_TEST)
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0])
    for (const i of [1, 2, 3]) gl.clearBufferfv(gl.COLOR, i, [0, 0, 0, 0])
    gl.clear(gl.DEPTH_BUFFER_BIT)
    P.gbuf.set({
      uVP: m4mul(pr, viewM(EYE.R, EYE.U, EYE.F, EYE.C)),
      uFlip: flip,
      uSeed: seed,
      uHeli: HELI,
    })
    drawMesh(plat)
    gl.disable(gl.DEPTH_TEST)
  }
  function unit(l, type, idx, seed) {
    /* aim the shadow camera */
    let vp,
      LP,
      LD,
      LC,
      cin = 1
    if (type === 2) {
      const [R, U] = basis(mul(l.d, -1)),
        c = [-10, 18, -14]
      vp = m4mul(ortho(74, 1, 260), viewM(R, U, mul(l.d, -1), add(c, mul(l.d, 130))))
      LP = [0, 0, 0, 0]
      LD = [...l.d, 0]
    } else {
      const h = type === 1 ? 80 * RAD : Math.min(l.half + 0.05, 83 * RAD),
        t = Math.tan(h),
        [R, U] = basis(l.d)
      vp = m4mul(persp(t, t, type === 1 ? 0.2 : 0.18, 170), viewM(R, U, l.d, l.p))
      const co = Math.cos(l.half)
      LP = [...l.p, 0]
      LD = [...l.d, co]
      cin = co * 0.35 + 0.65
    }
    LC = l.c
    const u = {
      uLVP: vp,
      uLP: LP,
      uLD: LD,
      uLC: LC,
      uCin: cin,
      uType: type,
      uSh: shMap,
      uSeed: seed,
    }
    bind(shF)
    gl.enable(gl.DEPTH_TEST)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.POLYGON_OFFSET_FILL)
    gl.polygonOffset(type === 2 ? 2.5 : 1.6, 3)
    P.shadow.set({ uVP: vp, uFlip: 1, uSeed: seed })
    drawMesh(plat)
    gl.disable(gl.POLYGON_OFFSET_FILL)
    gl.disable(gl.DEPTH_TEST)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    draw(P.light, ACC.g[l.g], { ...u, gP: G.P, gN: G.N, gA: G.A, uEye: EYE.C })
    draw(P.light, ACC.mir, {
      ...u,
      gP: GM.P,
      gN: GM.N,
      gA: GM.A,
      uEye: [EYE.C[0], -EYE.C[1], EYE.C[2]],
    })
    if (type === 0) {
      const m = (i) => [0, 1, 2, 3].map((k) => k === i)
      gl.colorMask(...m(l.g))
      draw(P.fog, ACC.fog, { ...u, gP: G.P, uRes: [RW / 2, RH / 2] })
      if (idx < NSEA) {
        gl.colorMask(...m(idx & 3))
        draw(P.wvis, ACC.vis.f[idx >> 2], { ...u, uDom: DOM })
      }
      gl.colorMask(true, true, true, true)
    }
    gl.disable(gl.BLEND)
  }
  const jitter = (p, r) =>
    add(p, mul(norm([r2() - 0.5, r2() - 0.5, r2() - 0.5]), r * Math.cbrt(r2())))
  function* bake() {
    for (const t of [...ACC.g, ACC.aux, ACC.fog, ACC.mir, ...ACC.vis.f]) wipe(t)
    gbuffer(G, 1, 1, -1, 0, 0)
    draw(P.ref, refT, { gP: G.P })
    yield
    const B = lights.filter((l) => l.b)
    for (let s = 0; s < SWEEPS; s++) {
      const jx = (halton(s + 1, 2) - 0.5) * 1.5,
        jy = (halton(s + 1, 3) - 0.5) * 1.5
      gbuffer(G, 1, 1, s + 1, jx, jy)
      gbuffer(GM, -1, MIRK, s + 1, jx, jy)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      draw(P.base, ACC.all, { gP: G.P, gE: G.E })
      gl.colorMask(false, false, false, true)
      draw(P.base, ACC.mir, { gP: GM.P, gE: GM.E })
      gl.colorMask(true, true, true, true)
      gl.disable(gl.BLEND)
      yield
      for (let i = 0; i < lights.length; i++) {
        const l = lights[i]
        unit(
          { p: jitter(l.p, l.r), d: l.d, half: l.half, c: mul(l.col, l.I), g: l.g },
          0,
          i,
          s * 41 + i,
        )
        yield
      }
      for (let i = 0; i < 8; i++) {
        const l = B[(s * 8 + i) % B.length],
          R = len(sub(l.t, l.p)) * Math.tan(l.half) * 0.6 * Math.sqrt(r2()),
          a = r2() * TAU
        unit(
          {
            p: [l.t[0] + Math.cos(a) * R, l.t[1] + 0.25, l.t[2] + Math.sin(a) * R],
            d: [0, 1, 0],
            half: 1.4,
            c: mul(
              [l.col[0], l.col[1] * 0.92, l.col[2] * 0.82],
              (l.I * TAU * (1 - Math.cos(l.half)) * 0.034 * B.length) / 8,
            ),
            g: l.g,
          },
          1,
          0,
          s * 41 + i,
        )
        yield
      }
      for (let i = 0; i < 2; i++) {
        const y = ((i + r2()) / 2) * 0.94 + 0.06,
          a = r2() * TAU,
          q = Math.sqrt(1 - y * y)
        unit(
          {
            d: [Math.cos(a) * q, y, Math.sin(a) * q],
            c: mul([0.0062, 0.0056, 0.0049], Math.PI),
            g: 0,
          },
          2,
          0,
          s * 41 + i,
        )
        yield
      }
      ACC.g.forEach((t, i) => blit(t, SHOW.g[i]))
      for (const k of ['aux', 'fog', 'mir']) blit(ACC[k], SHOW[k])
      ACC.vis.f.forEach((t, i) => blit(t, SHOW.vis.f[i]))
      sweeps = s + 1
      yield
    }
  }
  let baking = bake()
  function bakeSteps(n) {
    for (let i = 0; i < n && baking; i++) if (baking.next().done) baking = null
  }

  /* ---------- live targets ---------- */
  let wScale = 1,
    wat
  const makeWater = () => {
    if (wat) {
      gl.deleteTexture(wat.t.t)
      gl.deleteFramebuffer(wat.f)
    }
    wat = target(Math.round((RW * wScale) / 2) * 2, Math.round((RH * wScale) / 2) * 2, gl.RGBA16F)
  }
  makeWater()
  const dyn = target(RW, RH, gl.RGBA16F),
    hdr = target(RW, RH, gl.RGBA16F),
    MS = (() => {
      const f = gl.createFramebuffer(),
        n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES))
      gl.bindFramebuffer(gl.FRAMEBUFFER, f)
      for (const [a, k] of [
        [gl.COLOR_ATTACHMENT0, gl.RGBA16F],
        [gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24],
      ]) {
        const r = gl.createRenderbuffer()
        gl.bindRenderbuffer(gl.RENDERBUFFER, r)
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, k, RW, RH)
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, r)
      }
      return { f, w: RW, h: RH }
    })()
  const bloom = []
  for (let i = 0, w = RW / 2, h = RH / 2; i < 6; i++, w = Math.ceil(w / 2), h = Math.ceil(h / 2))
    bloom.push(target(w, h, gl.RGBA16F))
  const soft = target(RW / 8, RH / 8, gl.RGBA16F)
  const cam0 = target(RW, RH, gl.RGBA16F),
    cA = target(RW, RH, gl.RGBA16F),
    cB = target(RW, RH, gl.RGBA16F),
    dec = pair(RW, RH, gl.RGBA16F)

  /* ---------- things that change ---------- */
  const S = {
    t: 0,
    fr: 0,
    gust: 1,
    g: [1, 1, 1, 0],
    mist: 1,
    haze: 0,
    yaw: 17 * RAD,
    yawT: 17 * RAD,
    yv: 0,
    hoist: 36,
    hoistT: 36,
    nextCrane: 50 + Math.random() * 60,
    sx: 0,
    sz: 0,
    vx: 0,
    vz: 0,
    ship: -1,
    nextShip: 80 + Math.random() * 120,
    drops: [],
    nextDrops: 14 + Math.random() * 30,
    flick: 0,
    nextFlick: 9,
    wind: null,
    over: {},
  }
  const MAXP = 420,
    puffs = [],
    pData = new Float32Array(MAXP * 12),
    pBuf = gl.createBuffer(),
    pVAO = gl.createVertexArray()
  gl.bindVertexArray(pVAO)
  gl.bindBuffer(gl.ARRAY_BUFFER, pBuf)
  gl.bufferData(gl.ARRAY_BUFFER, pData.byteLength, gl.DYNAMIC_DRAW)
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16)
    gl.vertexAttribDivisor(i, 1)
  }
  const lData = new Float32Array(64 * 8),
    lBuf = gl.createBuffer(),
    lVAO = gl.createVertexArray()
  gl.bindVertexArray(lVAO)
  gl.bindBuffer(gl.ARRAY_BUFFER, lBuf)
  gl.bufferData(gl.ARRAY_BUFFER, lData.byteLength, gl.DYNAMIC_DRAW)
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16)
  }
  gl.bindVertexArray(null)
  const Lp = new Float32Array(NL * 4),
    Ld = new Float32Array(NL * 4),
    Lc = new Float32Array(NL * 3),
    parts = new Float32Array(16 * 16)
  lights.forEach((l, i) => {
    Lp.set([...l.p, 0], i * 4)
    Ld.set([...l.d, Math.cos(l.half)], i * 4)
  })
  for (let i = lights.length; i < NL; i++) Ld.set([0, -1, 0, 2], i * 4)
  const setPart = (i, x, y, z, o) => parts.set([...x, 0, ...y, 0, ...z, 0, ...o, 1], i * 16)
  const rotY = (a) => [
    [Math.cos(a), 0, -Math.sin(a)],
    [0, 1, 0],
    [Math.sin(a), 0, Math.cos(a)],
  ]
  function litAt(p) {
    const c = [0.004, 0.004, 0.004]
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i],
        v = sub(p, l.p),
        d2 = Math.max(dot(v, v), 3),
        k = dot(v, l.d) / Math.sqrt(d2),
        w = Ld[i * 4 + 3]
      if (k <= w) continue
      const e = (sstep(w, w * 0.35 + 0.65, k) * l.I * S.g[l.g]) / d2
      for (let j = 0; j < 3; j++) c[j] += e * l.col[j]
    }
    return c
  }
  const dynP = new Float32Array(8),
    dynD = new Float32Array(8),
    dynC = new Float32Array(6)
  const SHIP = [ground(-1.16, 0.3), ground(-0.05, 1.16)]

  function tick(dt) {
    S.t += dt
    const t = S.t
    S.fr++
    /* wind: slow squalls with gusts riding on them */
    const sq = S.wind ?? sstep(0.32, 0.72, fbm1(t * 0.011 + 4.2))
    S.squall = sq
    S.gust = lerp(0.62, 1.18, sq) + 0.42 * (fbm1(t * 0.19) - 0.5)
    S.mist = 0.75 + 0.75 * fbm1(t * 0.021 + 60)
    /* mains ripple, one lamp group on its way out, the flare, slow red beacons */
    S.g[0] = 1 + 0.016 * (noise1(t * 1.3) - 0.5) + 0.012 * (noise1(t * 11) - 0.5)
    if (t > S.nextFlick) {
      S.flick = 0.5 + Math.random() * 2.6
      S.nextFlick = t + S.flick + 8 + Math.random() * 34
    }
    S.flick = Math.max(0, S.flick - dt)
    const fk =
      S.flick > 0
        ? hash1(Math.floor(t * 13)) > 0.42
          ? 1
          : 0.12 + 0.4 * hash1(Math.floor(t * 29))
        : 1
    S.g[1] += (fk * (0.97 + 0.04 * noise1(t * 7)) - S.g[1]) * Math.min(1, dt * 26)
    S.g[2] = clamp(0.35 + 1.15 * fbm1(t * 3.1) * (0.65 + 0.7 * noise1(t * 0.23)), 0.1, 1.7)
    const bp = (t % 3) / 3
    S.g[3] = 0.05 + 0.95 * sstep(0, 0.13, bp) * (1 - sstep(0.42, 0.62, bp))
    /* the working crane: mostly parked, now and then a slow, careful slew */
    if (t > S.nextCrane) {
      S.yawT = (2 + Math.random() * 30) * RAD
      S.hoistT = 26 + Math.random() * 17
      S.nextCrane = t + 90 + Math.random() * 150
    }
    const dy = S.yawT - S.yaw,
      vt = Math.sign(dy) * Math.min(0.0125, Math.sqrt(Math.abs(dy) * 0.0032))
    S.yv += (vt - S.yv) * Math.min(1, dt * 0.7)
    S.yaw += S.yv * dt
    S.hoist += clamp(S.hoistT - S.hoist, -0.45, 0.45) * dt
    const R = rotY(S.yaw),
      tip = [PED[0] + TIP[0] * R[0][0], PED[1] + TIP[1] - 0.4, PED[2] + TIP[0] * R[0][2]]
    const w2 = 9.81 / S.hoist,
      fx = WIND[0] * 0.05 * S.gust * (1 + noise1(t * 0.5)),
      fz = WIND[1] * 0.05 * S.gust * (1 + noise1(t * 0.5 + 9)),
      ax = S.yv * TIP[0] * 0.05
    S.vx += (-w2 * S.sx + fx - ax * R[0][2] * -1 - S.vx * 0.045) * dt
    S.vz += (-w2 * S.sz + fz - ax * R[0][0] - S.vz * 0.045) * dt
    S.sx += S.vx * dt
    S.sz += S.vz * dt
    const hook = [tip[0] + S.sx, tip[1] - S.hoist, tip[2] + S.sz],
      I3 = [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ]
    setPart(0, ...R, PED)
    setPart(1, R[2], sub(tip, hook), R[0], tip)
    setPart(2, ...R, hook)
    setPart(4, ...I3, [0, 0, 0])
    fans.forEach((f, i) => {
      f.a += f.rps * TAU * dt * (0.96 + 0.08 * noise1(t * 0.2 + i * 7))
      setPart(5 + i, ...rotY(f.a), [f.x, f.y, f.z])
    })
    dynP.set([tip[0] - 3 * R[0][0], tip[1] - 1.9, tip[2] - 3 * R[0][2], 0])
    const dd = norm([0.1 * R[0][0], -1, 0.1 * R[0][2]])
    dynD.set([...dd, Math.cos(33 * RAD)])
    dynC.set(mul(COOL, 1500))
    /* a standby vessel, rarely */
    if (S.ship < 0 && t > S.nextShip) S.ship = 0
    let sp = null
    if (S.ship >= 0) {
      S.ship += dt / 150
      if (S.ship > 1) {
        S.ship = -1
        S.nextShip = t + 260 + Math.random() * 420
      } else {
        const a = SHIP[0],
          b = SHIP[1],
          q = S.ship,
          ang = Math.atan2(b[1] - a[1], b[0] - a[0]) + 0.12 * Math.sin(q * 5),
          o = [
            lerp(a[0], b[0], q),
            0.35 + 0.5 * Math.sin(t * 0.83),
            lerp(a[1], b[1], q) + 5 * Math.sin(q * 3.1),
          ]
        const X = norm([Math.cos(ang), 0.055 * Math.sin(t * 0.71 + 1), Math.sin(ang)]),
          Z = norm(cross(X, norm([0.09 * Math.sin(t * 0.93), 1, 0.05 * Math.sin(t * 0.77)]))),
          Y = cross(Z, X)
        sp = (q) => add(o, add(mul(X, q[0]), add(mul(Y, q[1]), mul(Z, q[2]))))
        setPart(3, X, Y, Z, o)
        dynP.set([...sp([1, 7.4, 0]), 0], 4)
        dynD.set([...norm([-X[0] * 0.8, -1, -X[2] * 0.8]), Math.cos(62 * RAD)], 4)
        dynC.set(mul(WARM, 42), 3)
        SHIPR.splice(0, 4, o[0] - X[0] * 4, o[2] - X[2] * 4, 2.2, 0.42)
      }
    }
    if (!sp) {
      SHIPR.splice(0, 4, 0, -1e4, 1, 0)
      setPart(3, ...I3, [0, -500, 0])
      dynP.set([0, -500, 0, 0], 4)
      dynC.set([0, 0, 0], 3)
    }
    S.sp = sp
    /* steam, discharge water, the odd burst of spray where a crest meets a leg */
    const wv = mul([WIND[0], 0, WIND[1]], 4.2 * S.gust)
    for (const v of vents) {
      v.acc = (v.acc || 0) + v.rate * dt * (0.55 + 0.9 * noise1(t * 0.31 + v.p[0]))
      while (v.acc > 1 && puffs.length < MAXP) {
        v.acc--
        puffs.push({
          k: 0,
          p: jitter(v.p, v.r * 0.5),
          v: [wv[0] * 0.12, v.rise * (0.8 + Math.random() * 0.5), wv[2] * 0.12],
          s: v.r * (0.8 + Math.random() * 0.4),
          gr: 0.75 + Math.random() * 0.5,
          a: v.a,
          t: 0,
          L: 3.6 + Math.random() * 2.6,
          sd: Math.random(),
          r: Math.random() * TAU,
          w: (Math.random() - 0.5) * 0.5,
          e: 1,
        })
      }
    }
    S.fall = (S.fall || 0) + 26 * dt
    while (S.fall > 1 && puffs.length < MAXP) {
      S.fall--
      puffs.push({
        k: 1,
        p: jitter([15.2, 8.3, -6.2], 0.35),
        v: [0.35 + Math.random() * 0.4, -2.2, (Math.random() - 0.5) * 0.5],
        s: 0.42,
        gr: 0.42,
        a: 0.55,
        t: 0,
        L: 1.02,
        sd: Math.random(),
        r: (Math.random() - 0.5) * 0.6,
        w: 0,
        e: 1.7,
      })
    }
    if (Math.random() < dt * (0.35 + 1.3 * sq)) {
      const q = legRings[(Math.random() * legRings.length) | 0],
        n = (6 + Math.random() * 9) | 0,
        k = 0.7 + Math.random() * 0.8
      for (let i = 0; i < n && puffs.length < MAXP; i++) {
        const a = Math.atan2(-WIND[1], -WIND[0]) + (Math.random() - 0.5) * 2.2
        puffs.push({
          k: 2,
          p: [q[0] + Math.cos(a) * (q[2] + 0.3), 0.8, q[1] + Math.sin(a) * (q[2] + 0.3)],
          v: [Math.cos(a) * 1.4 * k, (3.4 + Math.random() * 3) * k, Math.sin(a) * 1.4 * k],
          s: 0.35,
          gr: 1.1,
          a: 0.34,
          t: 0,
          L: 1.3 + Math.random() * 0.5,
          sd: Math.random(),
          r: Math.random() * TAU,
          w: 0,
          e: 1,
        })
      }
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i]
      p.t += dt
      if (p.t > p.L) {
        puffs[i] = puffs[puffs.length - 1]
        puffs.pop()
        continue
      }
      if (p.k === 0) {
        const f = 1 - Math.exp(-dt * 0.95)
        p.v[0] += (wv[0] - p.v[0]) * f
        p.v[2] += (wv[2] - p.v[2]) * f
        p.v[1] *= 1 - dt * 0.33
      } else p.v[1] -= 9.8 * dt * (p.k === 2 ? 0.75 : 1)
      if (p.k === 2) {
        p.v[0] += wv[0] * dt * 0.5
        p.v[2] += wv[2] * dt * 0.5
      }
      p.p = add(p.p, mul(p.v, dt))
      p.s += p.gr * dt
      p.r += p.w * dt
    }
    /* moisture on the dome: arrives with squalls, evaporates slowly */
    if (t > S.nextDrops) {
      const n = (2 + Math.random() * 5) | 0
      for (let i = 0; i < n && S.drops.length < 14; i++)
        S.drops.push({
          x: Math.random(),
          y: Math.random(),
          r: 0.009 + Math.pow(Math.random(), 2.2) * 0.034,
          t: 0,
          L: 16 + Math.random() * 34,
        })
      S.nextDrops = t + lerp(80, 32, sq) * (0.6 + Math.random() * 0.9)
    }
    S.drops = S.drops.filter((d) => (d.t += dt) < d.L)
    S.haze = sstep(0.45, 0.8, fbm1(t * 0.017 + 200))
  }

  /* ---------- one frame ---------- */
  const RES = [RW, RH]
  function render(dt) {
    const t = S.t,
      inv = 1 / Math.max(sweeps, 1),
      sq = S.squall,
      A = [lerp(0.86, 1.06, sq), lerp(0.92, 1.26, sq), lerp(0.85, 1.3, sq)]
    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    ocean(t + 400, A)
    const RU = { uLegs: legs.t, uDomR: DOMR, uShip: SHIPR }
    draw(P.foam, foam[1], {
      ...OC,
      ...RU,
      uPrev: foam[0].t,
      uLace: lace.t,
      uDom: DOM,
      uDt: dt,
      uJ: lerp(0.5, 0.7, sq) + 0.05 * (S.gust - 1),
      uT: t,
      uWind: WIND,
      uFall: [16, -6.2, 1.5, 0.9],
    })
    foam.swap()
    draw(P.rip, rip[1], {
      ...OC,
      ...RU,
      uPrev: rip[0].t,
      uDomR: DOMR,
      uK: Math.min(0.4, ((3.3 * dt * NRIP) / DOMR[2]) ** 2),
    })
    rip.swap()
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i],
        k = l.I * S.g[l.g]
      Lc.set([l.col[0] * k, l.col[1] * k, l.col[2] * k], i * 3)
    }
    draw(P.water, wat, {
      ...OC,
      uCov: SHOW.g[0].t,
      uAux: SHOW.aux.t,
      uFoam: foam[0].t,
      uLace: lace.t,
      uRip: rip[0].t,
      uMir: SHOW.mir.t,
      uVis: SHOW.vis.t,
      uDom: DOM,
      uDomR: DOMR,
      uLp: Lp,
      uLc: Lc,
      uDp: dynP,
      uDd: dynD,
      uDc: dynC,
      uPix: (2 * EYE.ty) / RH,
      uInv: inv,
      uGust: S.gust,
      uT: t,
      uMirK: MIRK,
      uRes: [wat.w, wat.h],
      uWind: WIND,
    })
    /* moving kit, multisampled */
    bind(MS)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)
    P.dyn.set({
      uVP: VP0,
      uPart: parts,
      uT: t,
      uGust: S.gust,
      uWind: WIND,
      uRef: refT.t,
      uLp: Lp,
      uLd: Ld,
      uLc: Lc,
      uRes: RES,
    })
    drawMesh(moving)
    gl.disable(gl.DEPTH_TEST)
    blit(MS, dyn)
    draw(P.comp, hdr, {
      g0: SHOW.g[0].t,
      g1: SHOW.g[1].t,
      g2: SHOW.g[2].t,
      g3: SHOW.g[3].t,
      uAux: SHOW.aux.t,
      uFog: SHOW.fog.t,
      uWat: wat.t,
      uDyn: dyn.t,
      uLace: lace.t,
      uG: S.g,
      uInv: inv,
      uT: t,
      uMist: S.mist,
      uRes: RES,
      uWind: WIND,
      uFogC: FOGC,
    })
    /* puffs, flare, small lights */
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    puffs.sort((a, b) => a.p[1] - b.p[1])
    puffs.forEach((p, i) => {
      const f = p.t / p.L,
        a = p.a * sstep(0, 0.12, f) * (1 - sstep(0.35, 1, f)),
        c = mul(litAt(p.p), p.k ? 0.16 : 0.085)
      pData.set([...p.p, p.s, ...c, a, p.sd, p.r, p.e, 0], i * 12)
    })
    gl.bindBuffer(gl.ARRAY_BUFFER, pBuf)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, pData, 0, puffs.length * 12)
    P.puff.set({ uRef: refT.t, uLace: lace.t, uRes: RES })
    gl.bindVertexArray(pVAO)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, puffs.length)
    {
      const q = project(FLARE),
        r = 0.55
      gl.enable(gl.SCISSOR_TEST)
      gl.scissor(
        Math.max(0, (q[0] * 0.5 + 0.5 - r * 0.35) * RW),
        Math.max(0, (q[1] * 0.5 + 0.5 - r * 0.5) * RH),
        r * 0.7 * RW,
        r * RH,
      )
      draw(P.flare, hdr, {
        uTip: FLARE,
        uAx: norm([WIND[0] * 0.62 * S.gust, 1, WIND[1] * 0.62 * S.gust]),
        uLen: lerp(5.5, 10, clamp(S.g[2])),
        uT: t,
        uPow: 3.2,
        uRes: RES,
      })
      gl.disable(gl.SCISSOR_TEST)
    }
    gl.blendFunc(gl.ONE, gl.ONE)
    let n = 0
    const L = (p, c, k, s) => {
      if (n < 64) lData.set([...p, s, ...c, k], n++ * 8)
    }
    for (const l of leds) {
      const q = (t + l.ph) / l.per,
        k =
          l.mode === 1
            ? q % 1 < 0.5
              ? 1
              : 0.06
            : l.mode === 2
              ? S.g[3]
              : l.mode === 3
                ? 0.35 + 0.65 * noise1(q)
                : 1
      L(l.p, l.col, k * l.k * 1.1, 4 + l.s * 2.6)
    }
    {
      const R = rotY(S.yaw),
        w = (q) => add(PED, [q[0] * R[0][0], q[1], q[0] * R[0][2]])
      L(add(w(TIP), [0, 0.7, 0]), REDL, S.g[3] * 9, 9)
    }
    if (S.sp) {
      L(S.sp([2.6, 9.6, 0]), [1, 0.95, 0.85], 7, 7)
      L(S.sp([2.6, 5.6, -1.9]), [1, 0.06, 0.03], 3, 5)
      L(S.sp([2.6, 5.6, 1.9]), [0.08, 1, 0.4], 3, 5)
      L(S.sp([1.1, 6.4, 0]), WARM, 5, 6)
      L(S.sp([-8.8, 3.4, 0]), [1, 0.95, 0.85], 2.5, 5)
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, lBuf)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, lData, 0, n * 8)
    P.led.set({ uRef: refT.t, uRes: RES })
    gl.bindVertexArray(lVAO)
    bind(hdr)
    gl.drawArrays(gl.POINTS, 0, n)
    gl.disable(gl.BLEND)
    /* glow */
    bloom.forEach((b, i) =>
      draw(P.down, b, {
        uS: i ? bloom[i - 1].t : hdr.t,
        uPx: [1 / b.w, 1 / b.h],
        uFirst: i ? 0 : 1,
      }),
    )
    blit2(bloom[2], soft)
    gl.enable(gl.BLEND)
    for (let i = bloom.length - 1; i > 0; i--)
      draw(P.up, bloom[i - 1], {
        uS: bloom[i].t,
        uPx: [1 / bloom[i - 1].w, 1 / bloom[i - 1].h],
        uW: 0.74,
      })
    gl.disable(gl.BLEND)
    const D = new Float32Array(56)
    S.drops.forEach((d, i) => {
      const f = d.t / d.L
      D.set(
        [d.x, d.y + 0.012 * f, d.r * (1 - 0.25 * f), sstep(0, 0.02, f) * (1 - sstep(0.55, 1, f))],
        i * 4,
      )
    })
    draw(P.sensor, cam0, {
      uS: hdr.t,
      uB0: bloom[0].t,
      uB1: soft.t,
      uLace: lace.t,
      uRes: RES,
      uFr: S.fr,
      uExp: S.over.exp ?? EXPO,
      uHaze: S.haze,
      uT: t,
      uDrop: D,
      uND: S.drops.length,
    })
    /* codec, with a cleaner refresh frame every four seconds */
    const key = S.fr % 120 === 1
    draw(P.c1, cA, { uS: cam0.t, uPrev: dec[0].t })
    draw(P.c2, cB, { uS: cA.t, uQ: S.over.q ?? (key ? 0.55 : 1) })
    draw(P.c3, cA, { uS: cB.t })
    draw(P.c4, dec[1], { uS: cA.t, uPrev: dec[0].t })
    dec.swap()
    show()
  }
  const blit2 = (a, b) => draw(P.down, b, { uS: a.t, uPx: [1 / b.w, 1 / b.h], uFirst: 0 })
  const VP0 = m4mul(persp(EYE.tx, EYE.ty, 0.5, 400), viewM(EYE.R, EYE.U, EYE.F, EYE.C)),
    EXPO = 3.0,
    FOGC = new Float32Array([1, 0.83, 0.6, 1, 0.83, 0.6, 1, 0.5, 0.17, 1, 0.06, 0.03])
  let fade = 0
  function show() {
    const w = canvas.width,
      h = canvas.height,
      a = w / h,
      A = RW / RH
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, w, h)
    P.show.set({ uS: dec[0].t, uCan: [w, h], uCrop: a > A ? [1, A / a] : [a / A, 1], uFade: fade })
    gl.bindVertexArray(emptyVAO)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  function resize() {
    const r = canvas.getBoundingClientRect(),
      d = Math.min(devicePixelRatio || 1, 2),
      k = Math.min(1, 1920 / Math.max(1, r.width * d))
    const w = Math.max(2, Math.round(r.width * d * k)),
      h = Math.max(2, Math.round(r.height * d * k))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      if (fade) show()
    }
  }

  /* ---------- run ---------- */
  let last = -1e9,
    slow = 0,
    good = 0,
    recover = 600,
    lost = false
  function settle(s) {
    for (let i = 0; i < s * 20; i++) {
      tick(0.05)
      const sq = S.squall
      ocean(S.t + 400, [lerp(0.86, 1.06, sq), lerp(0.92, 1.26, sq), lerp(0.85, 1.3, sq)])
      draw(P.foam, foam[1], {
        ...OC,
        uLegs: legs.t,
        uDomR: DOMR,
        uShip: SHIPR,
        uPrev: foam[0].t,
        uLace: lace.t,
        uDom: DOM,
        uDt: 0.05,
        uJ: lerp(0.5, 0.7, sq),
        uT: S.t,
        uWind: WIND,
        uFall: [16, -6.2, 1.5, 0.9],
      })
      foam.swap()
    }
  }
  function loop(now) {
    if (lost) return
    const e = now - last
    if (e < 31) return
    last = now
    const dt = clamp(e / 1000, 0.001, 0.066)
    bakeSteps(e > 45 ? 1 : sweeps < 16 ? 4 : 2)
    tick(dt)
    fade = Math.min(1, fade + dt * 1.4)
    render(dt)
    /* if the graphics hardware cannot keep up, give up sea resolution first */
    slow = e > 62 && e < 240 ? slow + 1 : Math.max(0, slow - 0.5)
    good = e < 45 ? good + 1 : 0
    if (slow > 50 && wScale > 0.7) {
      slow = 0
      wScale *= 0.8
      makeWater()
    } else if (good > recover && wScale < 1) {
      good = 0
      recover *= 2
      wScale = Math.min(1, wScale / 0.8)
      makeWater()
    } // busy machine calmed down: try again, less eagerly each time
  }
  new ResizeObserver(() => {
    if (!lost) resize()
  }).observe(canvas)
  resize()
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
    fail('Signal lost. Reconnecting…')
  })
  canvas.addEventListener('webglcontextrestored', () => location.reload())
  /* hold the "connecting" message until two full sweeps are in and the sea has had time to break */
  let boots = 0
  function boot() {
    if (lost) return
    bakeSteps(10)
    if (++boots < 14) settle(0.5)
    if (sweeps < 2 || boots < 14) requestAnimationFrame(boot)
    else play(loop)
  }
  boot()
}
try {
  startCamera()
} catch (error) {
  console.error(error)
  fail('The simulated camera could not start on this graphics driver.')
}
