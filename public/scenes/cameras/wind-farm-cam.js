import { cameraDisplay } from './display.js'
import { soundControl } from './sound.js'
const { canvas, play, fail } = cameraDisplay('11')
function startCamera() {
  /* ============================================================================
   Distant Wind Farm Cam. Everything is generated at load: no external assets.
   Units are metres and seconds. x = right, y = up, z = away from the camera.

   URL parameters (all optional):
     wind=0..16 (m/s)  fog=0..1  light=0..1  rain=0..1  seed=N  clock=hours after start  ui=0
   ========================================================================== */
  const Q = new URLSearchParams(location.search)
  const TAU = Math.PI * 2,
    DEG = Math.PI / 180
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
    mix = (a, b, t) => a + (b - a) * t
  const sstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
  }
  const wrapPi = (a) => {
    a = (a + Math.PI) % TAU
    if (a < 0) a += TAU
    return a - Math.PI
  }
  const fract = (x) => x - Math.floor(x)
  function rng(s) {
    return () => {
      s |= 0
      s = (s + 0x6d2b79f5) | 0
      let t = Math.imul(s ^ (s >>> 15), 1 | s)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
  function hash2(a, b) {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }

  /* ---------- noise ---------- */
  function makePerm(seed) {
    const r = rng(seed),
      p = new Uint8Array(512)
    for (let i = 0; i < 256; i++) p[i] = i
    for (let i = 255; i > 0; i--) {
      const j = (r() * (i + 1)) | 0,
        t = p[i]
      p[i] = p[j]
      p[j] = t
    }
    for (let i = 0; i < 256; i++) p[i + 256] = p[i]
    return p
  }
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10)
  const G2 = []
  for (let i = 0; i < 16; i++) G2.push(Math.cos((i / 16) * TAU), Math.sin((i / 16) * TAU))
  function perlin2(p, x, y, per) {
    let xi = Math.floor(x),
      yi = Math.floor(y)
    const fx = x - xi,
      fy = y - yi
    let x1 = xi + 1,
      y1 = yi + 1
    if (per) {
      xi = ((xi % per) + per) % per
      x1 = ((x1 % per) + per) % per
      yi = ((yi % per) + per) % per
      y1 = ((y1 % per) + per) % per
    }
    xi &= 255
    x1 &= 255
    yi &= 255
    y1 &= 255
    const g = (h, dx, dy) => {
      h = (h & 15) * 2
      return G2[h] * dx + G2[h + 1] * dy
    }
    const u = fade(fx),
      v = fade(fy)
    const a = g(p[p[xi] + yi], fx, fy),
      b = g(p[p[x1] + yi], fx - 1, fy),
      c = g(p[p[xi] + y1], fx, fy - 1),
      d = g(p[p[x1] + y1], fx - 1, fy - 1)
    return mix(mix(a, b, u), mix(c, d, u), v)
  }
  const G3 = [
    1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1,
    1, 0, 1, -1, 0, -1, -1, 1, 1, 0, 0, -1, 1, -1, 1, 0, 0, -1, -1,
  ]
  function perlin3(p, x, y, z, per) {
    const X = Math.floor(x),
      Y = Math.floor(y),
      Z = Math.floor(z),
      fx = x - X,
      fy = y - Y,
      fz = z - Z
    const x0 = X % per,
      y0 = Y % per,
      z0 = Z % per,
      x1 = (x0 + 1) % per,
      y1 = (y0 + 1) % per,
      z1 = (z0 + 1) % per
    const g = (h, a, b, c) => {
      h = (h & 15) * 3
      return G3[h] * a + G3[h + 1] * b + G3[h + 2] * c
    }
    const u = fade(fx),
      v = fade(fy),
      w = fade(fz)
    const A = p[x0],
      B = p[x1],
      AA = p[A + y0],
      AB = p[A + y1],
      BA = p[B + y0],
      BB = p[B + y1]
    return mix(
      mix(
        mix(g(p[AA + z0], fx, fy, fz), g(p[BA + z0], fx - 1, fy, fz), u),
        mix(g(p[AB + z0], fx, fy - 1, fz), g(p[BB + z0], fx - 1, fy - 1, fz), u),
        v,
      ),
      mix(
        mix(g(p[AA + z1], fx, fy, fz - 1), g(p[BA + z1], fx - 1, fy, fz - 1), u),
        mix(g(p[AB + z1], fx, fy - 1, fz - 1), g(p[BB + z1], fx - 1, fy - 1, fz - 1), u),
        v,
      ),
      w,
    )
  }
  /* rescale to mean .5, fixed spread, so every channel has the same statistics */
  function normalise(f) {
    let m = 0,
      v = 0
    const n = f.length
    for (let i = 0; i < n; i++) m += f[i]
    m /= n
    for (let i = 0; i < n; i++) v += (f[i] - m) ** 2
    const k = 0.5 / (2.3 * Math.sqrt(v / n))
    for (let i = 0; i < n; i++) f[i] = clamp(0.5 + (f[i] - m) * k, 0, 1)
    return f
  }

  /* The shared field. The same 2D noise tile is sampled by the CPU (turbines, audio) and the GPU
   (grass, clouds, ground), and fog is carried along by the same wind vector. */
  const NS = 256,
    N2 = []
  ;[
    [4, 5, 11],
    [8, 5, 23],
    [4, 5, 37],
    [32, 3, 51],
  ].forEach(([f0, oct, seed]) => {
    const p = makePerm(seed),
      f = new Float32Array(NS * NS)
    for (let y = 0; y < NS; y++)
      for (let x = 0; x < NS; x++) {
        let a = 1,
          s = 0,
          fr = f0
        for (let o = 0; o < oct; o++) {
          s += a * perlin2(p, (x / NS) * fr + o * 0.37, (y / NS) * fr + o * 0.71, fr)
          a *= 0.5
          fr *= 2
        }
        f[y * NS + x] = s
      }
    N2.push(normalise(f))
  })
  function samp(ch, u, v) {
    const f = N2[ch]
    u = (u - Math.floor(u)) * NS - 0.5
    v = (v - Math.floor(v)) * NS - 0.5
    let x = Math.floor(u),
      y = Math.floor(v)
    const fx = u - x,
      fy = v - y
    const x1 = (x + 1) & 255,
      y1 = (y + 1) & 255
    x &= 255
    y &= 255
    return mix(mix(f[y * NS + x], f[y * NS + x1], fx), mix(f[y1 * NS + x], f[y1 * NS + x1], fx), fy)
  }
  /* smooth non-repeating value noise in time, 0..1 */
  function tnoise(t, seed) {
    const i = Math.floor(t),
      f = fade(t - i)
    return mix(hash2(i, seed), hash2(i + 1, seed), f)
  }

  /* ---------- terrain ---------- */
  const TP = makePerm(7),
    TP2 = makePerm(19)
  const n2 = (x, z) => perlin2(TP, x, z),
    n2b = (x, z) => perlin2(TP2, x, z)
  function fbm(x, z, o) {
    let a = 1,
      s = 0
    for (let i = 0; i < o; i++) {
      s += a * n2(x + i * 17.3, z - i * 9.1)
      a *= 0.5
      x *= 2.03
      z *= 2.03
    }
    return s
  }
  const RIDGES = [
    {
      zc: (x) => 1880 + 0.24 * x + 130 * n2b(x / 900, 1.3),
      top: (x) =>
        214 + 24 * n2b(x / 620, 3.1) - 34 * sstep(330, 980, x) - 10 * sstep(-500, -900, x),
      wn: 380,
      wf: 430,
    },
    {
      zc: (x) => 3180 - 0.17 * x + 190 * n2b(x / 1300, 5.7),
      top: (x) => 248 + 30 * n2b(x / 980, 7.9) - 26 * sstep(-300, -1100, x),
      wn: 560,
      wf: 600,
    },
    {
      zc: (x) => 4900 + 0.12 * x + 260 * n2b(x / 1700, 9.2),
      top: (x) => 289 + 36 * n2b(x / 1400, 11.4),
      wn: 760,
      wf: 800,
    },
    {
      zc: (x) => 7300 - 0.06 * x + 320 * n2b(x / 2300, 13.8),
      top: (x) => 338 + 48 * n2b(x / 2000, 15.5),
      wn: 1100,
      wf: 1100,
    },
    {
      zc: (x) => 10900 + 0.05 * x + 420 * n2b(x / 3300, 17.1),
      top: (x) => 418 + 74 * n2b(x / 2900, 19.9),
      wn: 1500,
      wf: 1700,
    },
  ]
  const valley = (x, z) => 160 + 9 * n2b(x / 1500, z / 1500) + Math.max(z - 1500, 0) * 0.0045
  function H(x, z) {
    const base = valley(x, z)
    let s = 0
    for (const r of RIDGES) {
      const d = z - r.zc(x),
        w = d < 0 ? r.wn : r.wf,
        k = (d * d) / (w * w)
      if (k < 9) {
        const a = (r.top(x) - base) * Math.exp(-k)
        if (a > 0) s += a * a * a
      }
    }
    let h = base + Math.cbrt(s)
    const far = sstep(90, 900, z)
    h += far * (10 * fbm(x / 430, z / 430, 4) + 1.6 * n2(x / 61, z / 61))
    /* the hillside the camera stands on */
    const q = Math.max(z - 24 - 1.5 * n2b(x / 14, 4.4), 0)
    const e = Math.exp(-Math.pow(q / 390, 1.28))
    const micro =
      (1 - sstep(60, 200, z)) *
      (0.34 * n2(x / 7.5, z / 7.5) +
        0.1 * n2(x / 2.1, z / 2.1) +
        1.15 * sstep(1, 15, x) -
        0.35 * sstep(-2, -13, x))
    return 160 + (h - 160) * (1 - e) + 140 * e + micro
  }
  const CAM = { x: 0, y: H(0, 0) + 3.05, z: 0, pitch: 0.3 * DEG }

  /* ---------- turbines: siting ---------- */
  /* hub height and rotor radius of three utility-scale classes */
  const MODELS = [
    { hub: 94, R: 58.5, rated: 77 },
    { hub: 105, R: 66, rated: 79 },
    { hub: 118, R: 75, rated: 80 },
  ]
  const SITES = [
    /* ridge, x, offset across ridge, model, obstruction light, light group */
    [0, -352, 0, 1, 1, 0],
    [0, 96, 30, 1, 1, 0],
    [0, 585, -10, 0, 0, 0],
    [1, -1130, 0, 1, 1, 0],
    [1, -815, 40, 1, 0, 0],
    [1, -262, -30, 1, 1, 0],
    [1, 425, 10, 1, 1, 0],
    [1, 655, -20, 1, 0, 0],
    [1, 1210, 20, 1, 1, 0],
    [2, -1890, 0, 1, 0, 0],
    [2, -1395, 40, 2, 1, 0],
    [2, -905, -60, 1, 0, 0],
    [2, -120, 20, 2, 1, 0],
    [2, 505, -30, 1, 0, 0],
    [2, 1110, 60, 2, 1, 0],
    [2, 1530, 0, 1, 0, 0],
    [2, 1960, 20, 2, 1, 0],
    [3, -2620, 0, 2, 1, 1],
    [3, -2010, 60, 2, 0, 1],
    [3, -1530, -50, 2, 1, 1],
    [3, -890, 20, 2, 0, 1],
    [3, 310, -30, 2, 1, 1],
    [3, 985, 50, 2, 0, 1],
    [3, 1610, 0, 2, 1, 1],
    [3, 2290, 30, 2, 0, 1],
    [3, 2900, 0, 2, 1, 1],
    [4, -2720, 0, 2, 1, 1],
    [4, -1660, 50, 2, 1, 1],
    [4, -560, 0, 2, 0, 1],
    [4, 760, -40, 2, 1, 1],
    [4, 2050, 40, 2, 1, 1],
  ]
  const TR = rng(4242)
  const TURB = SITES.map(([r, x, dz, m, lit, grp], i) => {
    const z0 = RIDGES[r].zc(x)
    let z = z0,
      hb = -1e9
    for (let q = -170; q <= 170; q += 10) {
      const h = H(x, z0 + q)
      if (h > hb) {
        hb = h
        z = z0 + q
      }
    }
    z += dz
    const M = MODELS[m],
      k = 0.975 + TR() * 0.05
    return {
      i,
      x,
      z,
      y: H(x, z) - 0.4,
      hub: M.hub * (0.97 + TR() * 0.06),
      R: M.R * k,
      rated: M.rated,
      lit,
      grp,
      ridge: r,
      s: (M.R * k) / 66,
      az: TR() * TAU,
      om: 0.7,
      yaw: 0,
      pitch: 0,
      flex: 0,
      v: 7,
      yawing: 0,
      mode: 'run',
      timer: 0,
      outage: 0,
      lock: TR() < 0.5,
      inertia: 9 + TR() * 6,
      exposure: 0.95 + TR() * 0.13,
      vane: (TR() - 0.5) * 0.11,
      tone: 0.93 + TR() * 0.12,
      jit: (TR() - 0.5) * 0.03,
      occ: 0,
      n1: TR() * 50,
      n2: TR() * 50,
    }
  })

  /* ---------- roads ---------- */
  function spline(pts, step) {
    const out = []
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(i - 1, 0)],
        p1 = pts[i],
        p2 = pts[i + 1],
        p3 = pts[Math.min(i + 2, pts.length - 1)]
      const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step))
      for (let k = 0; k < n; k++) {
        const t = k / n,
          a = t * t,
          b = a * t
        const f = (j) =>
          0.5 *
          (2 * p1[j] +
            (p2[j] - p0[j]) * t +
            (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * a +
            (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * b)
        out.push([f(0), f(1)])
      }
    }
    out.push(pts[pts.length - 1])
    return out
  }
  const onRidge = (r) => TURB.filter((t) => t.ridge === r).map((t) => [t.x, t.z - 16])
  const VALLEY_ROAD = spline(
    [
      [-1700, 1500],
      [-1050, 1395],
      [-620, 1330],
      [-250, 1405],
      [90, 1345],
      [420, 1290],
      [760, 1375],
      [1200, 1490],
      [1800, 1450],
    ],
    24,
  )
  const ROADS = [
    { w: 3.1, p: VALLEY_ROAD },
    { w: 2.4, p: spline([[-1000, 1900], ...onRidge(0), [1000, 2060]], 24) },
    { w: 2.4, p: spline(onRidge(1), 30) },
    { w: 2.4, p: spline(onRidge(2), 30) },
    { w: 2.6, p: spline(onRidge(3), 40) },
    {
      w: 2.2,
      p: spline(
        [
          [-250, 1405],
          [-215, 1520],
          [-300, 1640],
          [-330, 1760],
          [-300, 1880],
        ],
        20,
      ),
    },
    {
      w: 2.2,
      p: spline(
        [
          [420, 1290],
          [455, 1480],
          [400, 1700],
          [470, 1900],
          [430, 2250],
          [540, 2600],
          [430, 2900],
          [425, 3150],
        ],
        20,
      ),
    },
    {
      w: 2.2,
      p: spline(
        [
          [-735, 3240],
          [-800, 3700],
          [-700, 4200],
          [-905, 4820],
        ],
        30,
      ),
    },
  ]

  /* ---------- land cover ---------- */
  const L = { tone: 0, hedge: 0, forest: 0 }
  function land(x, z) {
    const wx = x + 150 * (samp(2, x / 3100, z / 3100) - 0.5),
      wz = z + 170 * (samp(0, x / 2700 + 0.3, z / 2700) - 0.5)
    const X = wx * 0.943 + wz * 0.333,
      Z = -wx * 0.333 + wz * 0.943,
      rowH = 205
    const v = Z / rowH,
      row = Math.floor(v),
      fv = v - row,
      cw = 190 + 190 * hash2(row, 7),
      u = X / cw + hash2(row, 3) * 5,
      col = Math.floor(u),
      fu = u - col
    let d = Math.min(Math.min(fu, 1 - fu) * cw, Math.min(fv, 1 - fv) * rowH),
      id = hash2(col * 31 + 7, row * 17 + 5)
    if (id > 0.6) {
      const hf = fu < 0.47 ? 0 : 1
      d = Math.min(d, Math.abs(fu - 0.47) * cw)
      id = hash2(col * 13 + hf * 91, row * 29 + 3)
    } else if (id < 0.22) {
      const hf = fv < 0.52 ? 0 : 1
      d = Math.min(d, Math.abs(fv - 0.52) * rowH)
      id = hash2(col * 17 + hf * 57, row * 41 + 9)
    }
    L.tone = id
    L.hedge = d
    const f = fbm(x / 640 + 3.7, z / 640 - 1.9, 3) + 0.1 * n2b(x / 90, z / 90)
    L.forest = sstep(0.25, 0.31, f) * sstep(900, 1100, z)
  }
  const nearTurbine = (x, z, r) => {
    for (const t of TURB) {
      const dx = x - t.x,
        dz = z - t.z
      if (dx * dx + dz * dz < r * r) return true
    }
    return false
  }
  function bakeLand(n, x0, z0, size) {
    const px = new Uint8Array(n * n * 4),
      st = size / n
    for (let j = 0, o = 0; j < n; j++)
      for (let i = 0; i < n; i++, o += 4) {
        land(x0 + (i + 0.5) * st, z0 + (j + 0.5) * st)
        px[o] = L.tone * 255
        px[o + 1] = Math.min(L.hedge * 8, 255)
        px[o + 2] = 255
        px[o + 3] = L.forest * 255
      }
    /* distance to nearest road, 0..32 m in the blue channel */
    const seg = (ax, az, bx, bz, w) => {
      const R = 34,
        i0 = Math.max(0, ((Math.min(ax, bx) - R - x0) / st) | 0),
        i1 = Math.min(n - 1, ((Math.max(ax, bx) + R - x0) / st) | 0)
      const j0 = Math.max(0, ((Math.min(az, bz) - R - z0) / st) | 0),
        j1 = Math.min(n - 1, ((Math.max(az, bz) + R - z0) / st) | 0),
        dx = bx - ax,
        dz = bz - az,
        l2 = dx * dx + dz * dz || 1
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = x0 + (i + 0.5) * st - ax,
            z = z0 + (j + 0.5) * st - az,
            t = clamp((x * dx + z * dz) / l2, 0, 1)
          const d = Math.max(0, Math.hypot(x - dx * t, z - dz * t) - w + 2.4) * 8,
            o = (j * n + i) * 4 + 2
          if (d < px[o]) px[o] = d
        }
    }
    for (const r of ROADS)
      for (let k = 0; k < r.p.length - 1; k++)
        seg(r.p[k][0], r.p[k][1], r.p[k + 1][0], r.p[k + 1][1], r.w)
    for (const t of TURB) seg(t.x - 14, t.z - 15, t.x + 14, t.z - 15, 9) /* crane pads */
    return px
  }
  /* does terrain hide this point from the camera? */
  /* ---------- mesh helpers ---------- */
  function normals(pos, idx) {
    const n = new Float32Array(pos.length)
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3,
        b = idx[i + 1] * 3,
        c = idx[i + 2] * 3
      const ux = pos[b] - pos[a],
        uy = pos[b + 1] - pos[a + 1],
        uz = pos[b + 2] - pos[a + 2],
        vx = pos[c] - pos[a],
        vy = pos[c + 1] - pos[a + 1],
        vz = pos[c + 2] - pos[a + 2]
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx
      for (const k of [a, b, c]) {
        n[k] += x
        n[k + 1] += y
        n[k + 2] += z
      }
    }
    for (let i = 0; i < n.length; i += 3) {
      const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1
      n[i] /= l
      n[i + 1] /= l
      n[i + 2] /= l
    }
    return n
  }
  /* join closed rings of m points into a tube, optionally capped */
  function loft(rings, caps) {
    const m = rings[0].length,
      pos = [],
      idx = []
    for (const r of rings) for (const p of r) pos.push(...p)
    for (let i = 0; i < rings.length - 1; i++)
      for (let j = 0; j < m; j++) {
        const a = i * m + j,
          b = i * m + ((j + 1) % m),
          c = a + m,
          d = b + m
        idx.push(a, c, b, b, c, d)
      }
    if (caps)
      for (const [i, flip] of [
        [0, 1],
        [rings.length - 1, 0],
      ]) {
        const c = pos.length / 3
        let x = 0,
          y = 0,
          z = 0
        for (const p of rings[i]) {
          x += p[0]
          y += p[1]
          z += p[2]
        }
        pos.push(x / m, y / m, z / m)
        for (let j = 0; j < m; j++) {
          const a = i * m + j,
            b = i * m + ((j + 1) % m)
          flip ? idx.push(c, a, b) : idx.push(c, b, a)
        }
      }
    return { pos, idx }
  }
  /* outward-facing normals whatever the winding, for convex-ish shapes about a local axis point */
  function orient(m, cx) {
    const n = normals(m.pos, m.idx)
    let s = 0
    for (let i = 0; i < n.length; i += 3) {
      const c = cx(m.pos[i], m.pos[i + 1], m.pos[i + 2])
      s +=
        n[i] * (m.pos[i] - c[0]) +
        n[i + 1] * (m.pos[i + 1] - c[1]) +
        n[i + 2] * (m.pos[i + 2] - c[2])
    }
    if (s < 0) for (let i = 0; i < n.length; i++) n[i] = -n[i]
    m.nor = n
    return m
  }
  function merge(list) {
    const pos = [],
      nor = [],
      idx = [],
      kind = []
    for (const m of list) {
      const b = pos.length / 3
      for (const v of m.pos) pos.push(v)
      for (const v of m.nor) nor.push(v)
      for (const i of m.idx) idx.push(i + b)
      for (let i = 0; i < m.pos.length / 3; i++) kind.push(m.kind || 0)
    }
    return { pos, nor, idx, kind }
  }
  function boxMesh(x0, x1, y0, y1, z0, z1) {
    const pos = [],
      nor = [],
      idx = []
    const f = (o, u, v, n) => {
      const b = pos.length / 3
      for (const [a, c] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ])
        (pos.push(
          o[0] + u[0] * a + v[0] * c,
          o[1] + u[1] * a + v[1] * c,
          o[2] + u[2] * a + v[2] * c,
        ),
          nor.push(...n))
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
    }
    const X = x1 - x0,
      Y = y1 - y0,
      Z = z1 - z0
    f([x0, y0, z0], [X, 0, 0], [0, Y, 0], [0, 0, -1])
    f([x0, y0, z1], [X, 0, 0], [0, Y, 0], [0, 0, 1])
    f([x0, y0, z0], [0, 0, Z], [0, Y, 0], [-1, 0, 0])
    f([x1, y0, z0], [0, 0, Z], [0, Y, 0], [1, 0, 0])
    f([x0, y1, z0], [X, 0, 0], [0, 0, Z], [0, 1, 0])
    f([x0, y0, z0], [X, 0, 0], [0, 0, Z], [0, -1, 0])
    return { pos, nor, idx }
  }

  /* ---------- blade ----------
   Lofted aerofoil sections, unit rotor radius. Root cylinder blends into a thick section at maximum
   chord, then tapers to a thin tip, with about 14 degrees of twist and a pre-bend toward the wind. */
  const CHORD = [
    [0.028, 0.038],
    [0.06, 0.038],
    [0.12, 0.05],
    [0.2, 0.0645],
    [0.3, 0.0575],
    [0.45, 0.0435],
    [0.6, 0.0335],
    [0.75, 0.0252],
    [0.87, 0.0188],
    [0.94, 0.0145],
    [0.975, 0.0102],
    [0.992, 0.0056],
    [1, 0.0014],
  ]
  const THICK = [
    [0.028, 1],
    [0.06, 1],
    [0.13, 0.62],
    [0.2, 0.38],
    [0.3, 0.29],
    [0.45, 0.24],
    [0.7, 0.2],
    [1, 0.17],
  ]
  const TWIST = [
    [0.028, 14],
    [0.18, 14],
    [0.3, 10.2],
    [0.45, 6.2],
    [0.6, 3.6],
    [0.75, 1.8],
    [0.9, 0.4],
    [1, -0.6],
  ]
  function curve(T, x) {
    let i = 0
    while (i < T.length - 2 && x > T[i + 1][0]) i++
    const s = (j) => {
      const a = T[Math.max(j - 1, 0)],
        b = T[Math.min(j + 1, T.length - 1)]
      return (b[1] - a[1]) / (b[0] - a[0] || 1)
    }
    const [x0, y0] = T[i],
      [x1, y1] = T[i + 1],
      h = x1 - x0,
      t = clamp((x - x0) / h, 0, 1),
      a = t * t,
      b = a * t
    return (
      y0 * (2 * b - 3 * a + 1) +
      s(i) * h * (b - 2 * a + t) +
      y1 * (3 * a - 2 * b) +
      s(i + 1) * h * (b - a)
    )
  }
  function bladeMesh(nr, m) {
    const rings = []
    for (let i = 0; i < nr; i++) {
      const f = i / (nr - 1),
        r = f < 0.93 ? 0.028 + 0.952 * Math.pow(f / 0.93, 1.08) : 0.98 + (0.02 * (f - 0.93)) / 0.07
      const c = curve(CHORD, r),
        tk = curve(THICK, r),
        tw = curve(TWIST, r) * DEG,
        cir = 1 - sstep(0.05, 0.19, r),
        ring = []
      for (let j = 0; j < m; j++) {
        const th = (j / m) * TAU,
          x = 0.5 + 0.5 * Math.cos(th),
          q = Math.sqrt(x)
        const yt =
          5 *
          tk *
          (0.2969 * q - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1036 * x * x * x * x) *
          (Math.sin(th) < 0 ? -1 : 1)
        let ax = mix(0.33 - x, -0.5 * Math.cos(th), cir),
          az = mix(yt - 0.1 * x * (1 - x), 0.5 * Math.sin(th), cir)
        ax *= c
        az *= c
        ring.push([
          ax * Math.cos(tw) - az * Math.sin(tw) - 0.006 * sstep(0.55, 1, r),
          r,
          ax * Math.sin(tw) + az * Math.cos(tw) + 0.03 * Math.pow(r, 2.6),
        ])
      }
      rings.push(ring)
    }
    const g = loft(rings, true)
    return orient(g, (x, y) => [0, y, 0.03 * Math.pow(Math.max(y, 0), 2.6)])
  }

  /* tower (kind 0: y is a 0..1 fraction of tower height) and nacelle with hub (kind 1: +z faces the wind) */
  function rigidMesh() {
    const rings = []
    for (const [y, r] of [
      [0, 2.25],
      [0.004, 2.25],
      [0.12, 2.2],
      [0.33, 2.1],
      [0.6, 1.88],
      [0.8, 1.66],
      [1, 1.46],
    ]) {
      const g = []
      for (let j = 0; j < 22; j++) {
        const a = (j / 22) * TAU
        g.push([Math.cos(a) * r, y, Math.sin(a) * r])
      }
      rings.push(g)
    }
    const tower = orient(loft(rings, true), (x, y) => [0, y, 0])
    tower.kind = 0
    const nac = []
    for (const [z, w, h, yo] of [
      [-9.4, 0.8, 0.9, 0.25],
      [-9.1, 1.55, 1.65, 0.2],
      [-8.2, 1.9, 1.98, 0.12],
      [-4, 2.08, 2.12, 0.05],
      [0, 2.12, 2.14, 0],
      [2.2, 1.98, 2.02, 0],
      [3.0, 1.72, 1.78, 0],
      [3.3, 1.35, 1.4, 0],
    ]) {
      const g = []
      for (let j = 0; j < 24; j++) {
        const a = (j / 24) * TAU,
          c = Math.cos(a),
          s = Math.sin(a),
          e = 0.5
        g.push([
          Math.sign(c) * Math.pow(Math.abs(c), e) * w,
          Math.sign(s) * Math.pow(Math.abs(s), e) * h + yo,
          z,
        ])
      }
      nac.push(g)
    }
    const nacelle = orient(loft(nac, true), (x, y, z) => [0, 0, z])
    nacelle.kind = 1
    const sp = []
    for (const [z, r] of [
      [3.1, 1.55],
      [3.5, 1.92],
      [4.4, 2.1],
      [5.4, 2.04],
      [6.3, 1.72],
      [7.0, 1.2],
      [7.4, 0.62],
      [7.52, 0.12],
    ]) {
      const g = []
      for (let j = 0; j < 20; j++) {
        const a = (j / 20) * TAU
        g.push([Math.cos(a) * r, Math.sin(a) * r, z])
      }
      sp.push(g)
    }
    const spinner = orient(loft(sp, true), (x, y, z) => [0, 0, z - 1])
    spinner.kind = 1
    const cooler = boxMesh(-1.55, 1.55, 2.1, 3.25, -8.3, -7.2)
    cooler.kind = 1
    const mast = boxMesh(-0.07, 0.07, 2.1, 4.0, -6.0, -5.86)
    mast.kind = 1
    const lamp = boxMesh(-0.24, 0.24, 2.1, 2.75, -4.75, -4.3)
    lamp.kind = 1
    return merge([tower, nacelle, spinner, cooler, mast, lamp])
  }
  const OVERHANG = 5.3,
    TILT = 5 * DEG,
    CONE = 2.6 * DEG

  /* ---------- trees, houses ---------- */
  function ico(sub) {
    const t = (1 + Math.sqrt(5)) / 2
    let v = [
      [-1, t, 0],
      [1, t, 0],
      [-1, -t, 0],
      [1, -t, 0],
      [0, -1, t],
      [0, 1, t],
      [0, -1, -t],
      [0, 1, -t],
      [t, 0, -1],
      [t, 0, 1],
      [-t, 0, -1],
      [-t, 0, 1],
    ].map((p) => {
      const l = Math.hypot(...p)
      return p.map((q) => q / l)
    })
    let f = [
      0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1,
      8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
    ]
    for (let s = 0; s < sub; s++) {
      const c = {},
        n = []
      const mid = (a, b) => {
        const k = a < b ? a + '_' + b : b + '_' + a
        if (c[k] === undefined) {
          const p = [0, 1, 2].map((i) => v[a][i] + v[b][i]),
            l = Math.hypot(...p)
          v.push(p.map((q) => q / l))
          c[k] = v.length - 1
        }
        return c[k]
      }
      for (let i = 0; i < f.length; i += 3) {
        const a = f[i],
          b = f[i + 1],
          d = f[i + 2],
          x = mid(a, b),
          y = mid(b, d),
          z = mid(d, a)
        n.push(a, x, z, b, y, x, d, z, y, x, y, z)
      }
      f = n
    }
    return { v, f }
  }
  function treeMesh(sub, seed, conifer) {
    const { v, f } = ico(sub),
      p = makePerm(seed),
      pos = []
    for (const q of v) {
      const a = Math.atan2(q[2], q[0])
      let k =
        1 +
        0.52 * perlin3(p, q[0] * 1.7 + 9, q[1] * 1.7 + 9, q[2] * 1.7 + 9, 256) +
        0.42 * perlin3(p, q[0] * 4.1 + 20, q[1] * 4.1 + 20, q[2] * 4.1 + 20, 256)
      let y = 0.55 + 0.46 * q[1] * k,
        w = 0.5 * k
      if (conifer) {
        y = 0.52 + 0.5 * q[1]
        w =
          (0.42 * (1.08 - y) * (1 + 0.35 * Math.sin(a * 3 + y * 19))) /
          Math.max(Math.hypot(q[0], q[2]), 0.35)
      } else w *= mix(0.55, 1, sstep(0.1, 0.42, y))
      pos.push(q[0] * w, Math.max(y, 0), q[2] * w)
    }
    return orient({ pos, idx: f }, () => [0, 0.5, 0])
  }
  function houseMesh() {
    const b = boxMesh(-0.5, 0.5, 0, 0.62, -0.5, 0.5),
      pos = [],
      nor = [],
      idx = []
    const q = (a, b2, c, d) => {
      const o = pos.length / 3
      pos.push(...a, ...b2, ...c, ...d)
      const ux = b2[0] - a[0],
        uy = b2[1] - a[1],
        uz = b2[2] - a[2],
        vx = c[0] - a[0],
        vy = c[1] - a[1],
        vz = c[2] - a[2]
      let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
      const l = Math.hypot(...n) * (n[1] < 0 ? -1 : 1) || 1
      n = n.map((k) => k / l)
      for (let i = 0; i < 4; i++) nor.push(...n)
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3)
    }
    q([-0.53, 0.6, -0.56], [0.53, 0.6, -0.56], [0.53, 1, 0], [-0.53, 1, 0])
    q([-0.53, 0.6, 0.56], [0.53, 0.6, 0.56], [0.53, 1, 0], [-0.53, 1, 0])
    q([-0.5, 0.6, -0.5], [-0.5, 0.6, 0.5], [-0.5, 1, 0], [-0.5, 1, 0])
    q([0.5, 0.6, -0.5], [0.5, 0.6, 0.5], [0.5, 1, 0], [0.5, 1, 0])
    return merge([b, { pos, nor, idx }])
  }

  /* ---------- terrain mesh: a fan with exponentially growing rows ---------- */
  function terrainMesh(na, nr) {
    const pos = new Float32Array(na * nr * 3),
      nor = new Float32Array(na * nr * 3),
      idx = new Uint32Array((na - 1) * (nr - 1) * 6)
    const A = 43 * DEG,
      r0 = 5,
      r1 = 17000
    for (let j = 0, o = 0; j < nr; j++) {
      const r = r0 * Math.pow(r1 / r0, j / (nr - 1))
      for (let i = 0; i < na; i++, o += 3) {
        const a = ((i / (na - 1)) * 2 - 1) * A,
          x = Math.sin(a) * r,
          z = Math.cos(a) * r
        pos[o] = x
        pos[o + 1] = H(x, z)
        pos[o + 2] = z
      }
    }
    for (let j = 0; j < nr; j++)
      for (let i = 0; i < na; i++) {
        const o = (j * na + i) * 3,
          l = (j * na + Math.max(i - 1, 0)) * 3,
          r = (j * na + Math.min(i + 1, na - 1)) * 3,
          d = (Math.max(j - 1, 0) * na + i) * 3,
          u = (Math.min(j + 1, nr - 1) * na + i) * 3
        const ax = pos[r] - pos[l],
          ay = pos[r + 1] - pos[l + 1],
          az = pos[r + 2] - pos[l + 2],
          bx = pos[u] - pos[d],
          by = pos[u + 1] - pos[d + 1],
          bz = pos[u + 2] - pos[d + 2]
        let x = ay * bz - az * by,
          y = az * bx - ax * bz,
          z = ax * by - ay * bx
        const q = (y < 0 ? -1 : 1) / Math.hypot(x, y, z)
        nor[o] = x * q
        nor[o + 1] = y * q
        nor[o + 2] = z * q
      }
    let k = 0
    for (let j = 0; j < nr - 1; j++)
      for (let i = 0; i < na - 1; i++) {
        const a = j * na + i
        idx[k++] = a
        idx[k++] = a + na
        idx[k++] = a + 1
        idx[k++] = a + 1
        idx[k++] = a + na
        idx[k++] = a + na + 1
      }
    return { pos, nor, idx }
  }

  /* ---------- instance scatter ---------- */
  /* static instance: x y z rot | sx sy sz ao | r g b tex */
  const ST = { treeA: [], treeB: [], treeC: [], treeFar: [], house: [], box: [] }
  const put = (k, x, y, z, rot, sx, sy, sz, ao, r, g, b, t) =>
    ST[k].push(x, y, z, rot, sx, sy, sz, ao, r, g, b, t || 0)
  const FARMS = [
    [-335, 1500],
    [215, 1420],
    [472, 1700],
    [-95, 1690],
    [-700, 2560],
    [560, 2560],
    [-250, 2720],
    [-1010, 3950],
    [330, 4120],
    [1050, 4250],
    [-420, 6300],
    [1300, 6500],
  ]
  const BL = [] /* building lights */
  ;(function scatter() {
    const r = rng(99)
    let n = 0
    for (let i = 0; i < 150000 && n < 5200; i++) {
      const z = 1000 + 2700 * Math.pow(r(), 0.8),
        x = (r() * 2 - 1) * z * 0.5
      land(x, z)
      let f = L.forest > 0.5 && r() < 0.62,
        h = !f && L.hedge < 1.8
      if (!f && !h) continue
      if (nearTurbine(x, z, f ? 150 : 60)) continue
      if (FARMS.some((q) => Math.hypot(q[0] - x, q[1] - z) < 34)) continue
      const c = 0.85 + r() * 0.4,
        y = H(x, z) - 0.4,
        a = r() * TAU
      n++
      if (h && r() > 0.09) {
        const s = 2.0 + r() * 2.2
        put('treeFar', x, y, z, a, s * 2.7, s * 1.15, s * 2.2, 0.7, 0.032 * c, 0.036 * c, 0.024 * c)
        continue
      }
      const con = f && samp(1, x / 900, z / 900) > 0.55,
        s = con ? 12 + r() * 8 : 8 + r() * 7.5
      if (con) put('treeC', x, y, z, a, s * 0.8, s, s * 0.8, 0.6, 0.018 * c, 0.024 * c, 0.018 * c)
      else
        put(
          z < 2300 ? (r() < 0.5 ? 'treeA' : 'treeB') : 'treeFar',
          x,
          y,
          z,
          a,
          s * (1 + r() * 0.35),
          s,
          s * (1 + r() * 0.35),
          0.6,
          0.03 * c,
          0.032 * c,
          0.022 * c,
        )
    }
    for (let i = 0, m = 0; i < 90000 && m < 4200; i++) {
      const z = 3400 + 6200 * Math.pow(r(), 1.1),
        x = (r() * 2 - 1) * z * 0.5
      land(x, z)
      if (L.forest < 0.5 || nearTurbine(x, z, 170)) continue
      const s = 13 + r() * 9,
        c = 0.8 + r() * 0.4
      m++
      put(
        'treeFar',
        x,
        H(x, z) - 1.5,
        z,
        r() * TAU,
        s * 2.1,
        s * (1 + z / 22000),
        s * 2.1,
        0.6,
        0.022 * c,
        0.027 * c,
        0.02 * c,
      )
    }
    FARMS.forEach(([fx, fz], k) => {
      const rot = r() * TAU,
        ca = Math.cos(rot),
        sa = Math.sin(rot)
      const parts = [
        [0, 0, 13, 8.2, 8, 0.09],
        [21, 7, 27, 9.5, 13, 0.055],
        [-4, 23, 22, 7, 10, 0.05],
        [-22, 12, 11, 5.5, 8, 0.07],
      ]
      for (const [u, v, sx, sy, sz, t] of parts.slice(0, k % 3 === 1 ? 3 : 4)) {
        const x = fx + u * ca + v * sa,
          z = fz - u * sa + v * ca
        put('house', x, H(x, z) - 0.5, z, rot, sx, sy, sz, 0.9, t * 1.05, t, t * 0.93)
      }
      for (let i = 0; i < 7; i++) {
        const a = r() * TAU,
          d = 26 + r() * 16,
          x = fx + Math.cos(a) * d,
          z = fz + Math.sin(a) * d,
          s = 8 + r() * 6
        put('treeA', x, H(x, z) - 0.4, z, a, s * 1.15, s, s * 1.15, 0.6, 0.028, 0.031, 0.021)
      }
      /* a window facing the valley and, for some, a yard light */
      BL.push({
        x: fx - 4,
        z: fz - 10,
        y: H(fx - 4, fz - 10) + 3.1,
        c: [1, 0.66, 0.34],
        I: 0.34,
        id: k,
        duty: 0.62,
        per: 540 + k * 77,
      })
      if (k % 2 === 0)
        BL.push({
          x: fx + 13,
          z: fz - 7,
          y: H(fx + 13, fz - 7) + 5.8,
          c: k % 4 ? [0.86, 0.93, 1] : [1, 0.61, 0.24],
          I: 0.72,
          id: k + 40,
          duty: 0.86,
          per: 2400 + k * 130,
        })
      if (k % 3 === 0)
        BL.push({
          x: fx + 3,
          z: fz - 9,
          y: H(fx + 3, fz - 9) + 5.6,
          c: [1, 0.72, 0.42],
          I: 0.22,
          id: k + 80,
          duty: 0.36,
          per: 410 + k * 53,
        })
    })
    /* transformer kiosk beside each tower */
    for (const t of TURB)
      put(
        'box',
        t.x + 7.5,
        H(t.x + 7.5, t.z - 6) - 0.3,
        t.z - 6,
        0.4,
        3.2,
        2.9,
        2.4,
        1,
        0.16,
        0.17,
        0.16,
      )
  })()

  /* ---------- thin structures drawn as width-true ribbons: ax ay az w | bx by bz tone ---------- */
  const FIX = [] /* fixed steady lights */
  const LINES = []
  const seg = (a, b, w, t) => LINES.push(a[0], a[1], a[2], w, b[0], b[1], b[2], t)
  function sag(a, b, s, n, w, t) {
    let p = a
    for (let i = 1; i <= n; i++) {
      const u = i / n,
        q = [mix(a[0], b[0], u), mix(a[1], b[1], u) - 4 * s * u * (1 - u), mix(a[2], b[2], u)]
      seg(p, q, w, t)
      p = q
    }
  }
  ;(function utilities() {
    /* 132 kV lattice line running up from a substation behind the first ridge */
    const P = [
      [1290, 2000],
      [930, 2140],
      [640, 2330],
      [372, 2560],
      [70, 2790],
      [-235, 3080],
      [-540, 3420],
      [-830, 3830],
      [-1100, 4300],
    ]
    const tops = P.map(([x, z], i) => {
      const y = H(x, z),
        h = 48,
        q = P[Math.min(i + 1, P.length - 1)],
        o = P[Math.max(i - 1, 0)]
      let dx = q[0] - o[0],
        dz = q[1] - o[1]
      const l = Math.hypot(dx, dz)
      dx /= l
      dz /= l
      const at = (u, v, hh) => [x - dz * u + dx * v, y + hh, z + dx * u + dz * v],
        W = (h1) => (h1 < 0.62 ? mix(4.1, 1.25, h1 / 0.62) : mix(1.25, 0.7, (h1 - 0.62) / 0.38)),
        lv = [0, 0.17, 0.32, 0.45, 0.55, 0.62, 0.71, 0.8, 0.89, 1]
      for (const [s, t] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ])
        for (let k = 0; k < lv.length - 1; k++)
          seg(
            at(s * W(lv[k]), t * W(lv[k]), lv[k] * h),
            at(s * W(lv[k + 1]), t * W(lv[k + 1]), lv[k + 1] * h),
            0.38,
            0.44,
          )
      for (let k = 0; k < lv.length - 1; k++)
        for (const t of [-1, 1]) {
          const a = W(lv[k]),
            b = W(lv[k + 1])
          seg(at(-a, t * a, lv[k] * h), at(b, t * b, lv[k + 1] * h), 0.15, 0.4)
          seg(at(a, t * a, lv[k] * h), at(-b, t * b, lv[k + 1] * h), 0.15, 0.4)
          seg(at(t * a, -a, lv[k] * h), at(t * b, b, lv[k + 1] * h), 0.15, 0.4)
        }
      const out = []
      for (const [hh, w] of [
        [0.66, 6.4],
        [0.78, 7.8],
        [0.9, 6.0],
      ])
        for (const s of [-1, 1]) {
          const tip = at(s * w, 0, hh * h)
          seg(at(s * 0.7, 0.5, hh * h), tip, 0.34, 0.44)
          seg(at(s * 0.7, -0.5, hh * h + 2), tip, 0.24, 0.44)
          out.push(at(s * w, 0, hh * h - 2.2))
        }
      out.push(at(0, 0, h))
      return out
    })
    for (let i = 0; i < tops.length - 1; i++)
      tops[i].forEach((a, k) => sag(a, tops[i + 1][k], k === 6 ? 6 : 10, 14, 0.085, 0.22))
    /* wooden distribution line along the valley road */
    let prev = null
    for (let k = 4; k < VALLEY_ROAD.length; k += 3) {
      const [x, z0] = VALLEY_ROAD[k],
        z = z0 - 13,
        y = H(x, z)
      seg([x, y - 0.5, z], [x, y + 9.6, z], 0.34, 0.15)
      seg([x - 0.95, y + 9.1, z - 0.2], [x + 0.95, y + 9.1, z + 0.2], 0.18, 0.15)
      const c = [
        [x - 0.85, y + 9.3, z - 0.2],
        [x, y + 9.6, z],
        [x + 0.85, y + 9.3, z + 0.2],
      ]
      if (prev) prev.forEach((p, i) => sag(p, c[i], 1.3, 6, 0.03, 0.06))
      prev = c
    }
    /* meteorological mast on the second ridge */
    const mx = 110,
      mz = RIDGES[1].zc(110) - 10,
      my = H(mx, mz)
    for (const s of [-1, 1]) seg([mx + s * 0.35, my, mz], [mx + s * 0.35, my + 98, mz], 0.1, 0.25)
    for (let k = 0; k < 30; k++)
      seg(
        [mx - 0.35 + (k & 1) * 0.7, my + k * 3.27, mz],
        [mx + 0.35 - (k & 1) * 0.7, my + (k + 1) * 3.27, mz],
        0.05,
        0.25,
      )
    for (const a of [0.4, 2.5, 4.6])
      for (const h of [32, 64, 95])
        seg(
          [mx, my + h, mz],
          [
            mx + Math.cos(a) * 52,
            H(mx + Math.cos(a) * 52, mz + Math.sin(a) * 52),
            mz + Math.sin(a) * 52,
          ],
          0.018,
          0.2,
        )
    FIX.push(
      { x: mx, y: my + 98.6, z: mz, c: [1, 0.045, 0.02], I: 0.3, steady: 1 },
      { x: mx, y: my + 50, z: mz - 0.6, c: [1, 0.045, 0.02], I: 0.16, steady: 1 },
    )
    /* substation gantries at the foot of the line */
    const sx = 1290,
      sz = 2010
    for (let i = 0; i < 5; i++) {
      const x = sx + i * 11,
        y = H(x, sz)
      seg([x, y, sz], [x, y + 11, sz], 0.3, 0.2)
      if (i) seg([x - 11, H(x - 11, sz) + 11, sz], [x, y + 11, sz], 0.35, 0.2)
    }
    /* roadside stock fence in the foreground */
    let q = null
    for (let k = -14; k <= 14; k++) {
      const x = k * 3.5 + 0.4 + hash2(k, 5) * 0.7,
        z = 30.2 + x * 0.13 + hash2(k, 9) * 0.3,
        y = H(x, z),
        h = 1.06 + hash2(k, 2) * 0.16,
        lx = (hash2(k, 3) - 0.5) * 0.22
      seg([x, y - 0.1, z], [x + lx, y + h, z], k % 5 === 0 ? 0.14 : 0.085, 0.045)
      const c = [0.28, 0.55, 0.82, 1.04].map((f) => [x + lx * f, y + (f * h) / 1.16, z - 0.05])
      if (q) q.forEach((p, i) => sag(p, c[i], 0.012 + 0.02 * hash2(k, i + 20), 2, 0.0042, 0.09))
      q = c
    }
  })()

  /* ---------- foreground grass: x y z h | phase lean stiffness tone ---------- */
  function grassInstances(n) {
    const r = rng(5),
      a = new Float32Array(n * 8)
    let k = 0
    while (k < n) {
      const z = 7 + 29 * Math.pow(r(), 0.62),
        x = (r() * 2 - 1) * (z * 0.58 + 1.5),
        big = r(),
        m = 3 + ((r() * 13) | 0),
        hh = (0.16 + 0.42 * big * big) * (0.7 + 0.9 * samp(3, x / 31, z / 31))
      for (let i = 0; i < m && k < n; i++) {
        const d = 0.02 + 0.13 * Math.sqrt(r()),
          t = r() * TAU,
          px = x + Math.cos(t) * d,
          pz = z + Math.sin(t) * d,
          o = k * 8,
          stem = r() < 0.022
        a[o] = px
        a[o + 1] = H(px, pz) - 0.03
        a[o + 2] = pz
        a[o + 3] = stem ? 0.62 + r() * 0.5 : hh * (0.6 + 0.6 * r())
        a[o + 4] = r() * TAU
        a[o + 5] = t
        a[o + 6] = stem ? 1.5 : 0.75 + r() * 0.6
        a[o + 7] = stem ? 1.6 : 0.6 + r() * 0.7
        k++
      }
    }
    return a
  }
  /* ---------- shaders ---------- */
  const FRAME = [
    'uCam',
    'uProj',
    'uPC',
    'uRes',
    'uTime',
    'uWind',
    'uAdv1',
    'uAdv2',
    'uFogO1',
    'uFogO2',
    'uFogP',
    'uFogQ',
    'uHor',
    'uZen',
    'uGlowD',
    'uGlowC',
    'uTownD',
    'uTownC',
    'uIrrU',
    'uIrrD',
    'uDeck',
    'uMisc',
  ]
  const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;
layout(std140) uniform Frame{vec4 ${FRAME.join(',')};};
uniform sampler3D uN3;uniform sampler2D uN2;
vec4 project(vec3 p){vec3 r=p-uCam.xyz;float y=r.y*uPC.x-r.z*uPC.y,z=r.y*uPC.y+r.z*uPC.x;
  vec4 c=vec4(r.x*uProj.x,y*uProj.y,z*uProj.z+uProj.w,z);c.xy+=uPC.zw*z;return c;}

/* radiance of the overcast sky without cloud structure; fog scatters this same light */
vec3 skyBase(vec3 d){vec2 h=normalize(d.xz+1e-5);float g=max(dot(h,uGlowD.xz),0.),t=max(dot(h,uTownD.xz),0.),e=max(d.y,0.);
  vec3 c=mix(uHor.rgb,uZen.rgb,1.-exp(-e*5.5));
  c+=uGlowC.rgb*pow(g,7.)*exp(-e*13.);
  c+=uTownC.rgb*pow(t,90.)*exp(-e*13.);return c;}

/* extinction (1/m) and relative brightness of haze, valley fog, drifting banks and low stratus */
vec2 fogAt(vec3 p){
  float a=textureLod(uN3,vec3(p.x,p.y*1.5,p.z)/6200.+uFogO1.xyz,0.).r;
  float b=textureLod(uN3,vec3(p.x,p.y*2.6,p.z)/1700.+uFogO2.xyz,0.).g;
  float n=a*.6+b*.4;
  float hz=uFogP.x*exp(-max(p.y-210.,0.)/1000.)*(.7+.6*a);
  float top=uFogP.z+(n-.5)*170.;
  float vf=uFogP.y*smoothstep(top,top-55.,p.y)*(.05+2.*smoothstep(.44,.84,b));
  float bk=uFogP.w*smoothstep(.46,.80,n)*exp(-max(p.y-230.,0.)/240.);
  /* broken low stratus: coverage in uFogQ.w, ragged base, thins out higher up */
  float base=uFogQ.x+(a-.5)*210.+(b-.5)*150.;
  float cl=uFogQ.y*smoothstep(base,base+100.,p.y)*(1.-smoothstep(base+260.,base+520.,p.y))*smoothstep(uFogQ.w,uFogQ.w+.26,n);
  float s=hz+vf+bk+cl+1e-7;
  /* scattered light is dimmer deep in the valley, where dark ground fills half the view */
  float lo=mix(.60,1.,smoothstep(165.,345.,p.y));
  return vec2(s,(hz*lo+vf*mix(lo,1.,.45)+bk*mix(lo,1.,.7)+cl*.74)/s*(.86+.28*b));}
/* fog volume lookup: brightness of scattered light and transmittance between the camera and a point */
uniform sampler3D uFV;
vec2 fogVol(vec2 uv,float dist){float x=sqrt(min(dist/uFogQ.z,1.))*uTime.w;
  return mix(vec2(0.,1.),textureLod(uFV,vec3(uv,(x-.5)/uTime.w),0.).rg,clamp(x,0.,1.));}
`
  const FHEAD =
    HEAD +
    `
out vec4 o;
vec3 irr(vec3 n){vec3 e=mix(uIrrD.rgb,uIrrU.rgb,.5+.5*n.y);return e+uGlowC.rgb*.85*max(dot(n,uGlowD.xyz),0.);}
vec3 fogged(vec3 c,vec3 wp){vec3 d=wp-uCam.xyz;float l=length(d);vec2 f=fogVol(gl_FragCoord.xy*uRes.zw,l);return c*f.y+skyBase(d/l)*f.x;}
`
  const VHEAD = HEAD

  const SH = {
    /* one slice of the fog volume: carries the running total forward from the slice in front of it */
    fog: [
      `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,1.,1.);}`,
      HEAD +
        `layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;uniform sampler2D uPrev;uniform vec4 uK;
void main(){vec2 q=gl_FragCoord.xy*uK.zw*2.-1.;vec3 v=vec3(q.x/uProj.x,q.y/uProj.y,1.);vec3 d=normalize(vec3(v.x,v.y*uPC.x+v.z*uPC.y,-v.y*uPC.y+v.z*uPC.x));
  vec2 s=uK.x<.5?vec2(0.,1.):texelFetch(uPrev,ivec2(gl_FragCoord.xy),0).rg;
  float a=uK.x/uK.y,b=(uK.x+1.)/uK.y;a*=a*uFogQ.z;b*=b*uFogQ.z;float ds=(b-a)*.5;
  for(int i=0;i<2;i++){vec2 f=fogAt(uCam.xyz+d*(a+ds*(float(i)+.5)));float e=exp(-f.x*ds);s.x+=s.y*(1.-e)*f.y;s.y*=e;}
  o0=o1=vec4(s,0.,1.);}`,
    ],

    sky: [
      `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,1.,1.);}`,
      FHEAD +
        `void main(){
  vec2 q=gl_FragCoord.xy*uRes.zw*2.-1.-uPC.zw;vec3 v=vec3(q.x/uProj.x,q.y/uProj.y,1.);
  vec3 d=normalize(vec3(v.x,v.y*uPC.x+v.z*uPC.y,-v.y*uPC.y+v.z*uPC.x));
  float e=max(d.y,0.);vec3 c=skyBase(d);
  /* stratocumulus deck, seen in perspective */
  vec2 uv=d.xz/(e+.05);
  float a=texture(uN2,uv*.034+uDeck.xy).r,b=texture(uN2,uv*.082+uDeck.zw+a*.05).g,m=texture(uN2,uv*.24+uDeck.zw*2.7).b;
  float k=a*.50+b*.33+m*.17,vis=smoothstep(.002,.060,e);
  c*=mix(1.,.56+.86*smoothstep(.22,.80,k),vis*uMisc.x);
  vec2 f=fogVol(gl_FragCoord.xy*uRes.zw,uFogQ.z);
  o=vec4(c*f.y+skyBase(d)*f.x,1.);}`,
    ],

    terrain: [
      VHEAD +
        `layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;out vec3 wp;out vec3 wn;
void main(){wp=aP;wn=aN;gl_Position=project(aP);}`,
      FHEAD +
        `in vec3 wp;in vec3 wn;uniform sampler2D uLA,uLB;uniform vec4 uMA,uMB;
void main(){
  vec2 ua=(wp.xz-uMA.xy)/uMA.z,ub=(wp.xz-uMB.xy)/uMB.z;
  vec4 A=texture(uLA,ua),B=texture(uLB,ub);
  vec2 ed=smoothstep(vec2(0.),vec2(.02),ua)*smoothstep(vec2(1.),vec2(.98),ua);vec4 lc=mix(B,A,ed.x*ed.y);
  float n0=texture(uN2,wp.xz/690.).r,n1=texture(uN2,wp.xz/143.).g,n2=texture(uN2,wp.xz/23.).a,n3=texture(uN2,wp.xz/5.1).a;
  vec3 pasture=vec3(.054,.064,.038),stubble=vec3(.142,.126,.090),plough=vec3(.044,.037,.030);
  float t=lc.r;vec3 al=t<.50?pasture*(.72+t*1.1):t<.78?mix(pasture,stubble,(t-.42)*2.2):mix(plough,stubble*.7,(t-.78)*2.);
  /* unimproved grass on the tops */
  al=mix(al,vec3(.066,.064,.044)*(.7+.6*n0),smoothstep(205.,262.,wp.y+22.*(n1-.5)));
  al*=.52+.46*n0+.40*n1+.34*n2;
  float hd=lc.g*32.,rd=lc.b*32.;
  al*=mix(.34,1.,smoothstep(.8,4.2,hd));
  al=mix(al,vec3(.022,.026,.018),lc.a);
  al=mix(al,vec3(.185,.178,.165)*(.75+.5*n1),smoothstep(3.7,1.7,rd)*.8);
  float near=smoothstep(90.,30.,wp.z);
  al=mix(al,vec3(.040,.043,.028)*(.5+.9*n3),near);
  vec3 n=normalize(wn+vec3(n1-.5,0.,n2-.5)*.10);
  vec3 c=al*irr(n)*mix(1.,.8,near);
  o=vec4(fogged(c,wp),1.);}`,
    ],

    /* tower, nacelle, hub */
    rigid: [
      VHEAD +
        `layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in float aK;
layout(location=3) in vec4 iA;layout(location=4) in vec4 iB;out vec3 wp;out vec3 wn;flat out vec4 ex;out vec3 bp;
void main(){float s=iB.y;vec3 p;vec3 n=aN;float cy=cos(iA.w),sy=sin(iA.w);
  if(aK<.5){p=vec3(aP.x*s,aP.y*(iB.x-2.*s),aP.z*s);n=normalize(vec3(aN.x,aN.y*.02,aN.z));}
  else{vec3 a=vec3(sy,0.,cy),e=vec3(-cy,0.,sy);p=(e*aP.x+vec3(0.,1.,0.)*aP.y+a*aP.z)*s+vec3(0.,iB.x,0.);n=e*aN.x+vec3(0.,1.,0.)*aN.y+a*aN.z;}
  wp=p+iA.xyz;wn=n;ex=iB;bp=iA.xyz+vec3(0.,iB.x+3.*s,0.)-vec3(sy,0.,cy)*4.5*s;gl_Position=project(wp);}`,
      FHEAD +
        `in vec3 wp;in vec3 wn;flat in vec4 ex;in vec3 bp;
void main(){vec3 n=normalize(wn),v=normalize(wp-uCam.xyz);
  float dirt=.93+.10*texture(uN2,vec2(wp.x+wp.z,wp.y*.12)/19.).r;
  vec3 c=vec3(.50,.51,.51)*ex.w*dirt*irr(n);
  float f=pow(1.-abs(dot(n,v)),5.);c+=skyBase(reflect(v,n))*(.02+.20*f);
  vec3 l=bp-wp;float d2=dot(l,l)+3.;c+=vec3(1.,.05,.025)*ex.z*uMisc.y*.55*max(dot(n,l)/sqrt(d2),0.)/d2;
  o=vec4(fogged(c,wp),1.);}`,
    ],

    blade: [
      VHEAD +
        `layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;
layout(location=3) in vec4 iA;layout(location=4) in vec4 iB;layout(location=5) in vec4 iC;out vec3 wp;out vec3 wn;flat out vec4 ex;out vec3 bp;
void main(){
  float R=iB.z,cp=cos(iB.y),sp=sin(iB.y),r=aP.y;
  /* pitch about the span axis, then cone and flapwise deflection */
  vec3 p=vec3(aP.x*cp-aP.z*sp,r,aP.x*sp+aP.z*cp),n=vec3(aN.x*cp-aN.z*sp,aN.y,aN.x*sp+aN.z*cp);
  float bend=iB.w*pow(max(r,0.),2.3);p.z+=r*${CONE.toFixed(5)}-bend;p.y-=bend*bend*.6;
  float cy=cos(iA.w),sy=sin(iA.w),ct=${Math.cos(TILT).toFixed(6)},st=${Math.sin(TILT).toFixed(6)};
  vec3 ah=vec3(sy,0.,cy),up=vec3(0.,1.,0.),a=ah*ct+up*st,u=up*ct-ah*st,e=vec3(-cy,0.,sy);
  float ca=cos(iB.x),sa=sin(iB.x);vec3 rad=u*ca+e*sa,tan_=e*ca-u*sa;
  wp=iA.xyz+R*(rad*p.y+tan_*p.x+a*p.z);wn=rad*n.y+tan_*n.x+a*n.z;ex=iC;bp=iA.xyz+up*3.*R/66.-ah*9.8*R/66.;gl_Position=project(wp);}`,
      FHEAD +
        `in vec3 wp;in vec3 wn;flat in vec4 ex;in vec3 bp;
void main(){vec3 n=normalize(wn),v=normalize(wp-uCam.xyz);
  vec3 c=vec3(.52,.53,.53)*ex.y*irr(n);
  float f=pow(1.-min(abs(dot(n,v)),1.),4.);vec3 r=reflect(v,n);
  c+=skyBase(r)*(.03+.34*f)*smoothstep(-.25,.35,r.y+.2);
  vec3 l=bp-wp;float d2=dot(l,l)+3.;c+=vec3(1.,.05,.025)*ex.x*uMisc.y*.55*max(dot(n,l)/sqrt(d2),0.)/d2;
  o=vec4(fogged(c,wp),1.);}`,
    ],

    still: [
      VHEAD +
        `layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=3) in vec4 iA;layout(location=4) in vec4 iB;layout(location=5) in vec4 iC;
out vec3 wp;out vec3 wn;out float ao;flat out vec4 al;
void main(){float c=cos(iA.w),s=sin(iA.w);vec3 p=aP*iB.xyz,n=aN/iB.xyz;p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c);n=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c);
  wp=p+iA.xyz;wn=normalize(n);ao=mix(iB.w*.55,1.,clamp(aP.y,0.,1.));al=iC;gl_Position=project(wp);}`,
      FHEAD +
        `in vec3 wp;in vec3 wn;in float ao;flat in vec4 al;
void main(){float m=.75+.5*texture(uN2,wp.xy/11.+wp.z/7.).a;o=vec4(fogged(al.rgb*irr(normalize(wn))*ao*m,wp),1.);}`,
    ],

    /* wires, lattice, fence: never thinner than a pixel, faded by true width */
    line: [
      VHEAD +
        `layout(location=0) in vec2 aP;layout(location=3) in vec4 iA;layout(location=4) in vec4 iB;out vec3 wp;out float al;flat out float tn;
void main(){vec4 a=project(iA.xyz),b=project(iB.xyz);vec2 s=uRes.xy*.5,d=normalize(b.xy/b.w*s-a.xy/a.w*s+1e-5),n=vec2(-d.y,d.x);
  vec4 c=mix(a,b,aP.y);wp=mix(iA.xyz,iB.xyz,aP.y);float px=iA.w*uProj.y*s.y/c.w,w=max(px,1.15);al=min(px/w,1.);tn=iB.w;
  c.xy+=n*aP.x*w*.5/s*c.w;gl_Position=c;}`,
      FHEAD +
        `in vec3 wp;in float al;flat in float tn;void main(){vec3 c=vec3(tn)*irr(vec3(0.,.1,-.99));o=vec4(fogged(c,wp),1.)*al;}`,
    ],

    grass: [
      VHEAD +
        `layout(location=0) in vec2 aP;layout(location=3) in vec4 iA;layout(location=4) in vec4 iB;out vec3 col;
void main(){float t=aP.y,h=iA.w;vec2 g=iA.xz;
  /* same wind as the turbines, resolved down to gust fronts a few metres across */
  float w0=texture(uN2,g/9000.-uAdv1.xy).r-.5,w1=texture(uN2,g/3600.-uAdv1.zw).g-.5,w2=texture(uN2,g/170.-uAdv2.xy).r-.5,w3=texture(uN2,g/34.-uAdv2.zw).g-.5;
  float U=uWind.z*(1.+1.1*w0+.7*w1);
  float b=clamp(U*(.050+.075*w2+.035*w3),0.,.95)*iB.z;
  float fl=sin(uTime.x*(4.3+iB.z*1.7)+iB.x+g.x*1.3)*.012*min(U,12.)*(.5+w2);
  vec2 ln=vec2(cos(iB.y),sin(iB.y))*.30,dir=uWind.xy*(b*.85)+vec2(-uWind.y,uWind.x)*fl+ln;
  float q=t*t;vec3 p=iA.xyz+vec3(dir.x*q*h,h*(t-.30*dot(dir,dir)*q),dir.y*q*h);
  float z=max(p.z-uCam.z,1.),wd=max(.0052*(1.-t*.85)*(iB.w>1.3?.7:1.),.55*z/(uProj.y*uRes.y*.5));
  p.x+=aP.x*wd;if(iB.w>1.3&&t>.72)p.x+=aP.x*.008;
  col=mix(vec3(.014,.016,.010),mix(vec3(.050,.054,.033),vec3(.086,.078,.054),clamp(iB.w-.55,0.,1.)),t)*(.8+.7*b);
  gl_Position=project(p);}`,
      FHEAD + `in vec3 col;void main(){o=vec4(col*irr(vec3(0.,.55,-.4)),1.);}`,
    ],

    /* light sources: attenuated core plus a halo that grows with the fog in front of the lamp */
    light: [
      VHEAD +
        `layout(location=0) in vec2 aP;layout(location=3) in vec4 iA;layout(location=4) in vec4 iB;out vec2 q;flat out vec4 c;flat out vec3 k;
void main(){vec3 d=iA.xyz-uCam.xyz;float l=length(d);vec4 p0=project(iA.xyz);vec2 f=fogVol(p0.xy/p0.w*.5+.5,l);float tau=-log(max(f.y,1e-5));
  float I=iA.w*pow(2600./l,1.35);
  k.x=I*exp(-tau*.92);k.y=I*(1.-exp(-tau*.8))*exp(-tau*.52);
  float sc=uRes.y/uMisc.z,r=mix(7.,54.,clamp(k.y*2.2,0.,1.))*sc;k.z=r/sc;c=vec4(iB.rgb,1.);
  if(I<=0.0002||k.x+k.y<.0004){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec4 p=project(iA.xyz-d/l*(9.+l*.0015));q=aP;p.xy+=aP*r*2.*uRes.zw*p.w;gl_Position=p;}`,
      FHEAD +
        `in vec2 q;flat in vec4 c;flat in vec3 k;
void main(){float r=length(q);if(r>=1.)discard;float d=r*k.z,w=1.-r*r;w*=w;
  float core=exp(-d*d/1.6)*3.6+.07/(1.+d*d*.7);
  float halo=.062/(d+2.6)*exp(-d/22.);
  o=vec4(c.rgb*(k.x*core+k.y*halo*7.)*w*uMisc.y,0.);}`,
    ],
  }

  /* ---------- camera chain ---------- */
  const FS = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}`
  const PF = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;out vec4 o;
`
  const POST = {
    /* soft lens, then the slow night-mode exposure that smears moving blades slightly */
    lens:
      PF +
      `uniform sampler2D uS,uH;uniform vec4 uR;uniform float uA;
void main(){vec2 uv=gl_FragCoord.xy*uR.xy;vec2 c=uv-.5;float s=mix(1.05,1.75,smoothstep(.15,.75,length(c)))*uR.z,a=0.;vec3 v=vec3(0.);vec2 t=1./vec2(textureSize(uS,0));
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){vec2 d=vec2(x,y);float w=exp(-dot(d,d)/(2.*s*s*.62));v+=min(texture(uS,uv+d*t*s*.8).rgb,vec3(9.))*w;a+=w;}
  v/=a;vec3 h=texelFetch(uH,ivec2(gl_FragCoord.xy),0).rgb;o=vec4(mix(h,v,uA),1.);}`,
    /* sensor: exposure, vignette, rain, noise, tone curve. Output is Y'CbCr, 0..255 */
    sensor:
      PF +
      `uniform sampler2D uS;uniform vec4 uR;uniform vec4 uP;uniform vec4 uW;
uint h(uvec3 p){p=p*uvec3(1597334677u,3812015801u,2798796415u);uint n=(p.x^p.y^p.z)*1597334677u;return n^(n>>16);}
float rnd(ivec2 p,int s){return float(h(uvec3(p,s))>>8)/16777215.;}
float gs(ivec2 p,int s){return rnd(p,s)+rnd(p,s+57)+rnd(p,s+113)-1.5;}
float rain(vec2 p,float sc,float sp,float seed){p.x+=p.y*uW.x;vec2 q=p/vec2(3.2*sc,46.*sc);q.y+=uP.x*sp;float col=floor(q.x);q.y+=fract(sin(col*91.7+seed)*4375.5)*17.;
  float id=fract(sin(dot(vec2(col,floor(q.y)),vec2(12.99,78.23))+seed)*43758.5),f=fract(q.y);return step(1.-.055*uW.y,id)*smoothstep(0.,.3,f)*smoothstep(1.,.55,f)*(1.-abs(fract(q.x)*2.-1.));}
void main(){ivec2 ip=ivec2(gl_FragCoord.xy);vec2 uv=gl_FragCoord.xy*uR.xy,c=uv-.5;c.x*=min(uR.w,1.8)/1.4;
  vec3 v=texelFetch(uS,ip,0).rgb;
  if(uW.y>.01){float r=rain(gl_FragCoord.xy,1.,9.1,1.)*.8+rain(gl_FragCoord.xy,1.9,6.3,7.)*.55;v+=r*uW.z*(.35+.65*uv.y)*.10;}
  v*=1.-.34*smoothstep(.18,1.05,dot(c,c)*1.9);
  v*=uP.y;
  int fr=int(uP.z);float g=uP.w;
  vec3 n=vec3(gs(ip,fr),gs(ip,fr+301),gs(ip,fr+607));vec3 cn=vec3(gs(ip/3,fr+11),gs(ip/3,fr+19),gs(ip/3,fr+29));
  vec3 sg=sqrt(max(v,0.)*.0030+.0000065)*g;v+=n*sg*.52+cn*sg*.26;
  v=max(v,0.);float m=max(v.r,max(v.g,v.b));v=mix(v,vec3(m),smoothstep(.7,4.,m)*.42);
  v=v*(1.+v*.05)/(1.+v*.50);
  v=mix(v*12.92,1.055*pow(max(v,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,v));
  v=.024+.955*v;
  float y=dot(v,vec3(.299,.587,.114));vec3 q=vec3(y,(v.b-y)*.564*1.06,(v.r-y)*.713*1.04)*255.;
  o=vec4(q,1.);}`,
    /* real 8x8 block transform coding, one axis per pass */
    dct:
      PF +
      `uniform sampler2D uS;uniform int uAx,uInv;uniform float uQ;
const int LQ[64]=int[64](8,8,10,15,24,40,51,61,8,9,13,19,26,58,60,55,11,12,16,24,40,57,69,56,14,17,22,29,51,87,80,62,18,22,37,56,68,109,103,77,24,35,55,64,81,104,113,92,49,64,78,87,103,121,120,101,72,92,95,98,112,100,103,99);
float qz(float c,float q){float a=abs(c)/q;return sign(c)*floor(a+.42)*q;}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);int k=p[uAx]&7;ivec2 b=p;b[uAx]-=k;vec3 s=vec3(0.);
  for(int n=0;n<8;n++){ivec2 t=b;t[uAx]+=n;vec3 v=texelFetch(uS,t,0).rgb;
    float f=uInv==0?cos(float(2*n+1)*float(k)*.19634954)*(k==0?.35355339:.5):cos(float(2*k+1)*float(n)*.19634954)*(n==0?.35355339:.5);s+=v*f;}
  if(uInv==0&&uAx==1){ivec2 u=p&7;float q=float(LQ[u.y*8+u.x])*uQ,cq=min(12.+float(u.x+u.y)*13.,99.)*uQ;s=vec3(qz(s.x,q),qz(s.y,cq),qz(s.z,cq));}
  o=vec4(s,1.);}`,
    /* decode and scale to the window: light in-camera sharpening, low-resolution chroma */
    out:
      PF +
      `uniform sampler2D uS;uniform vec4 uR;uniform float uF;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec4 cub(float x){float a=x*x,b=a*x;return vec4(-.5*b+a-.5*x,1.5*b-2.5*a+1.,-1.5*b+2.*a+.5*x,.5*b-.5*a);}
void main(){vec2 sz=vec2(textureSize(uS,0)),p=gl_FragCoord.xy*uR.xy*sz-.5,i=floor(p),f=p-i;vec4 wx=cub(f.x),wy=cub(f.y);float y=0.;
  ivec2 mx=ivec2(sz)-1;for(int b=0;b<4;b++)for(int a=0;a<4;a++)y+=wx[a]*wy[b]*texelFetch(uS,clamp(ivec2(i)+ivec2(a-1,b-1),ivec2(0),mx),0).r;
  vec2 t=1./sz,uv=(p+.5)*t;float bl=0.;vec2 ch=vec2(0.);
  for(int a=0;a<4;a++){vec2 d=vec2(a<2?-1.:1.,(a&1)==0?-1.:1.);bl+=texture(uS,uv+d*t*1.1).r;ch+=texture(uS,uv+d*t*1.6).gb;}
  y+=clamp((y-bl*.25)*.30,-9.,9.);ch*=.25;
  vec3 c=vec3(y+1.402*ch.y,y-.344*ch.x-.714*ch.y,y+1.772*ch.x)/255.;
  o=vec4(c*uF+(ign(gl_FragCoord.xy)-.5)/255.,1.);}`,
  }
  /* ---------- weather director ----------
   Slow layered noise with a per-visit seed, so conditions wander for as long as the feed is open. */
  const SEED = Q.has('seed') ? +Q.get('seed') | 0 : (Math.random() * 1e6) | 0
  const num = (k, a, b) =>
    Q.has(k) && Q.get(k) !== '' && isFinite(+Q.get(k)) ? clamp(+Q.get(k), a, b) : null
  const MAN = {
    wind: num('wind', 0, 16),
    fog: num('fog', 0, 1),
    light: num('light', 0, 1),
    rain: num('rain', 0, 1),
  }
  const WX = { wind: 7.4, fog: 0.27, light: 0.8, rain: 0, cloud: 0.5, dir: -138 * DEG }
  /* feed clock: opens about half an hour after sunset, runs in real time, restarts at dusk after dawn */
  const CLOCK = (() => {
    const d = new Date(),
      doy = (d - new Date(d.getFullYear(), 0, 0)) / 864e5,
      set = 18 + 2.05 * Math.sin((TAU * (doy - 80)) / 365)
    d.setHours(0, 0, 0, 0)
    return {
      base: d.getTime() + (set + 0.45) * 36e5 + 137e3,
      night: (24 - 2 * (set - 12) - 0.9) * 3600,
      off: (num('clock', 0, 24) || 0) * 3600,
    }
  })()
  let T = 0,
    wall = CLOCK.off
  function autoWeather() {
    const t = T,
      k = sstep(50, 300, t),
      w = (p, s) => tnoise(t / p + hash2(SEED, s) * 900, SEED + s)
    const wind = 1.8 + 11.4 * sstep(0.08, 0.94, 0.62 * w(410, 1) + 0.38 * w(150, 2))
    const fog = Math.pow(sstep(0.1, 0.93, 0.62 * w(560, 3) + 0.38 * w(210, 4)), 1.25) * 0.9
    const cloud = 0.6 * w(730, 5) + 0.4 * w(260, 6)
    const rain = clamp((0.7 * w(820, 7) + 0.3 * w(300, 8) - 0.63) * 5, 0, 1)
    const s = Math.min(wall, CLOCK.night - wall) / 3600,
      tw = 0.88 * Math.exp(-Math.pow(Math.max(s, 0) / 0.62, 1.5))
    const moon = 0.07 + 0.26 * Math.pow(w(980, 9), 1.6) * (0.6 + 0.4 * w(120, 10))
    return {
      wind: mix(7.4, wind, k),
      fog: mix(0.27, fog, k),
      cloud: mix(0.55, cloud, k),
      rain: rain * k,
      light: clamp(Math.max(tw, moon) + (w(75, 11) - 0.5) * 0.07, 0, 1),
      dir: -138 * DEG + k * (46 * DEG * (w(1100, 12) * 2 - 1) + 11 * DEG * (w(260, 13) * 2 - 1)),
    }
  }
  function relax(dt, tau) {
    const a = autoWeather(),
      q = 1 - Math.exp(-dt / tau)
    for (const k of ['wind', 'fog', 'light', 'rain'])
      WX[k] += ((MAN[k] === null ? a[k] : MAN[k]) - WX[k]) * q
    WX.cloud += (a.cloud - WX.cloud) * q
    WX.dir += wrapPi(a.dir - WX.dir) * q
  }

  /* ---------- shared wind field ----------
   Gust patterns are fixed in the air mass and carried downwind (offsets in noise-tile units), so
   neighbouring turbines feel the same gust a few seconds apart. */
  const ADV = {
    a: [0, 0],
    b: [0, 0],
    c: [0, 0],
    d: [0, 0],
    f1: [hash2(SEED, 31), hash2(SEED, 32), hash2(SEED, 33)],
    f2: [hash2(SEED, 34), 0, hash2(SEED, 35)],
    k1: [hash2(SEED, 36), hash2(SEED, 37)],
    k2: [hash2(SEED, 38), 0],
  }
  for (const [k, s] of [
    ['a', 41],
    ['b', 43],
    ['c', 45],
    ['d', 47],
  ])
    ADV[k] = [hash2(SEED, s), hash2(SEED, s + 1)]
  function advect(dt) {
    const u = WX.wind,
      bx = -Math.sin(WX.dir) * u * dt,
      bz = -Math.cos(WX.dir) * u * dt
    const m = (o, s) => {
      o[0] = fract(o[0] + bx / s)
      o[1] = fract(o[1] + bz / s)
    }
    m(ADV.a, 9000)
    m(ADV.b, 3600)
    m(ADV.c, 170)
    m(ADV.d, 34)
    /* fog moves with a slower near-surface wind and slowly changes shape through the vertical axis */
    const f = (o, s, q, e) => {
      o[0] = fract(o[0] - (bx * q) / s)
      o[2] = fract(o[2] - (bz * q) / s)
      o[1] = fract(o[1] + dt * e)
    }
    f(ADV.f1, 6200, 0.55, 1 / 5200)
    f(ADV.f2, 1700, 0.72, 1 / 1500)
    ADV.k1[0] = fract(ADV.k1[0] - (bx * 1.7) / 42000)
    ADV.k1[1] = fract(ADV.k1[1] - (bz * 1.7) / 42000)
    ADV.k2[0] = fract(ADV.k2[0] - (bx * 1.9) / 16000)
    ADV.k2[1] = fract(ADV.k2[1] - (bz * 1.9) / 16000)
  }
  const windAt = (x, z) =>
    Math.max(
      0,
      WX.wind *
        (1 +
          1.1 * (samp(0, x / 9000 - ADV.a[0], z / 9000 - ADV.a[1]) - 0.5) +
          0.7 * (samp(1, x / 3600 - ADV.b[0], z / 3600 - ADV.b[1]) - 0.5)),
    )
  const veerAt = (x, z) => (samp(2, x / 9000 - ADV.a[0], z / 9000 - ADV.a[1]) - 0.5) * 30 * DEG

  /* ---------- turbine behaviour ---------- */
  const CUT_IN = 3.1,
    RATED = 11.4
  function stepTurbine(t, dt) {
    const turb = (samp(3, T * 0.0035 + t.n1, t.n2) - 0.5) * 0.16,
      raw = windAt(t.x, t.z) * t.exposure * (1 + turb)
    t.v += (raw - t.v) * (1 - Math.exp(-dt / 3.5))
    const v = t.v,
      wMax = t.rated / t.R,
      wMin = wMax * 0.52
    t.timer = (t.mode === 'run' ? v < CUT_IN - 0.35 : v > CUT_IN + 0.35)
      ? t.timer + dt
      : Math.max(0, t.timer - dt * 2)
    if (t.outage > 0) t.outage -= dt
    if (t.mode === 'run' && (t.outage > 0 || t.timer > 24)) {
      t.mode = 'stop'
      t.timer = 0
    }
    if ((t.mode === 'stop' || t.mode === 'park') && t.outage <= 0 && t.timer > 26) {
      t.mode = 'start'
      t.timer = 0
    }
    if (t.mode === 'start' && t.outage > 0) t.mode = 'stop'
    let target, pt, rate
    if (t.mode === 'run') {
      /* tip speed follows wind up to rated, then blades pitch to hold it */
      target = clamp((7.5 * v) / t.R, wMin, wMax)
      pt = (v > RATED - 1 ? clamp((v - RATED + 1) * 2.3, 0, 23) : 0) * DEG
      rate = 1 / t.inertia
      t.om += clamp((target - t.om) * rate, -0.022, 0.018) * dt
    } else if (t.mode === 'start') {
      pt = t.om < wMin * 0.35 ? 42 * DEG : t.om < wMin * 0.8 ? 16 * DEG : 0
      const drive = 0.0022 + 0.0066 * sstep(80 * DEG, 8 * DEG, t.pitch) * clamp(v / 6, 0.5, 1.4)
      t.om += drive * dt
      if (t.om >= wMin) {
        t.mode = 'run'
        t.timer = 0
      }
    } else {
      pt = 87 * DEG
      const idle = t.lock && t.outage > 0 ? 0 : 0.045 * clamp(v / 7, 0, 1.6)
      t.om +=
        (-(t.om - idle) * (0.015 + 0.036 * sstep(10 * DEG, 85 * DEG, t.pitch)) -
          (t.om > idle ? 0.0012 : 0)) *
        dt
      if (t.om < idle * 0.2) t.om = Math.max(0, t.om)
      if (t.om < Math.max(idle, 0.004) * 1.3) t.mode = 'park'
      if (t.lock && t.om < 0.0035) t.om = 0
    }
    t.pitch += clamp(pt - t.pitch, -2.2 * DEG * dt, 2.6 * DEG * dt)
    t.az = (t.az + t.om * dt) % TAU
    /* yaw drive: waits for a sustained error, then turns slowly until aligned */
    const err = wrapPi(WX.dir + veerAt(t.x, t.z) + t.vane - t.yaw)
    t.off = Math.abs(err) > 8 * DEG ? (t.off || 0) + dt : 0
    if (t.off > 25 && v > 2) t.yawing = 1
    if (Math.abs(err) < 1.2 * DEG) t.yawing = 0
    t.yv =
      (t.yv || 0) +
      ((t.yawing && !(t.lock && t.outage > 0) ? Math.sign(err) * 0.32 * DEG : 0) - (t.yv || 0)) *
        (1 - Math.exp(-dt / 2.5))
    t.yaw += t.yv * dt
    /* flapwise deflection at the tip, as a fraction of rotor radius */
    const load = (t.om / wMax) * clamp(v / RATED, 0, 1.15) * Math.cos(Math.min(t.pitch * 2.4, 1.5))
    t.flex += (0.052 * load - t.flex) * (1 - Math.exp(-dt / 1.4))
  }
  let nextEvent = 95
  function stepEvents() {
    if (T < nextEvent) return
    nextEvent = T + rand(70, 190)
    const down = TURB.filter((t) => t.outage > 0)
    if (down.length < 2 || (down.length < 5 && Math.random() < 0.5)) {
      const c = TURB.filter((t) => t.mode === 'run')
      if (c.length > 6) c[(Math.random() * c.length) | 0].outage = rand(170, 560)
    } else down[(Math.random() * down.length) | 0].outage = 0
  }
  const rand = (a, b) => a + (b - a) * Math.random()
  function step(dt) {
    T += dt
    wall += dt
    if (wall > CLOCK.night) {
      wall = 0
      CLOCK.base += 864e5
    }
    relax(dt, MANUAL_TAU)
    advect(dt)
    stepEvents()
    for (const t of TURB) stepTurbine(t, dt)
    stepCar(dt)
  }
  let MANUAL_TAU = 5

  /* a car on the valley road now and then */
  const CAR = {
    on: false,
    s: 0,
    dir: 1,
    v: 16,
    next: 70,
    len: 0,
    x: 0,
    y: 0,
    z: 0,
    dx: 1,
    dz: 0,
    k: 0,
  }
  const RL = [0]
  for (let i = 1; i < VALLEY_ROAD.length; i++)
    RL.push(
      RL[i - 1] +
        Math.hypot(
          VALLEY_ROAD[i][0] - VALLEY_ROAD[i - 1][0],
          VALLEY_ROAD[i][1] - VALLEY_ROAD[i - 1][1],
        ),
    )
  function stepCar(dt) {
    if (!CAR.on) {
      if (T > CAR.next) {
        CAR.on = true
        CAR.dir = Math.random() < 0.5 ? 1 : -1
        CAR.v = rand(13, 19)
        CAR.s = CAR.dir > 0 ? 0 : RL[RL.length - 1]
      }
      return
    }
    CAR.s += CAR.dir * CAR.v * dt * (0.9 + 0.12 * Math.sin(CAR.s / 170))
    const E = RL[RL.length - 1]
    if (CAR.s < 0 || CAR.s > E) {
      CAR.on = false
      CAR.next = T + rand(120, 520)
      return
    }
    let i = 1
    while (i < RL.length - 1 && RL[i] < CAR.s) i++
    const a = VALLEY_ROAD[i - 1],
      b = VALLEY_ROAD[i],
      f = (CAR.s - RL[i - 1]) / (RL[i] - RL[i - 1]),
      l = RL[i] - RL[i - 1]
    CAR.x = mix(a[0], b[0], f)
    CAR.z = mix(a[1], b[1], f)
    CAR.y = H(CAR.x, CAR.z) + 0.8
    CAR.dx = ((b[0] - a[0]) / l) * CAR.dir
    CAR.dz = ((b[1] - a[1]) / l) * CAR.dir
    CAR.k = sstep(0, 160, CAR.s) * sstep(E, E - 160, CAR.s)
  }

  /* ---------- lights ---------- */
  function flash(t, period, phase) {
    const x = fract(t / period + phase) * period
    return sstep(0, 0.13, x) * (1 - sstep(0.62, 1.02, x))
  }
  /* share of the lamp hidden by a passing blade, from the actual rotor geometry */
  function bladeOcclusion(t, lx, ly, lz) {
    const s = t.s,
      sy = Math.sin(t.yaw),
      cy = Math.cos(t.yaw),
      ct = Math.cos(TILT),
      st = Math.sin(TILT),
      ax = sy * ct,
      ay = st,
      az = cy * ct
    const hx = t.x + sy * OVERHANG * s,
      hy = t.y + t.hub,
      hz = t.z + cy * OVERHANG * s,
      dx = CAM.x - lx,
      dy = CAM.y - ly,
      dz = CAM.z - lz
    const den = dx * ax + dy * ay + dz * az
    if (Math.abs(den) < 1e-3) return 0
    const k = ((hx - lx) * ax + (hy - ly) * ay + (hz - lz) * az) / den
    if (k <= 0 || k >= 1) return 0
    const px = lx + dx * k - hx,
      py = ly + dy * k - hy,
      pz = lz + dz * k - hz,
      u = px * (-sy * st) + py * ct + pz * (-cy * st),
      e = px * -cy + pz * sy,
      r = Math.hypot(u, e)
    if (r > t.R) return 0
    const an = Math.atan2(e, u)
    let o = 0
    for (let b = 0; b < 3; b++) {
      const d = wrapPi(an - t.az - (b * TAU) / 3)
      if (Math.cos(d) < 0) continue
      const off = Math.abs(r * Math.sin(d)),
        w =
          curve(CHORD, clamp(r / t.R, 0.03, 1)) *
          t.R *
          0.5 *
          (0.35 + 0.65 * Math.abs(Math.cos(t.pitch)))
      o = Math.max(o, 1 - sstep(w - 0.45, w + 0.45, off))
    }
    return o
  }
  const LB = new Float32Array((TURB.length + BL.length + FIX.length + 4) * 8)
  let LN = 0
  function light(x, y, z, I, c) {
    if (I <= 0) return
    LB.set([x, y, z, I, c[0], c[1], c[2], 0], LN * 8)
    LN++
  }
  const RED = [1, 0.04, 0.018]
  BL.forEach((b) => {
    b.k = 0
  })
  function buildLights() {
    LN = 0
    const f0 = (t) => flash(T + t.jit, 2, 0),
      f1 = (t) =>
        flash(T + t.jit, 2.4, 0.37) /* two operators, each synchronised within its own site */
    for (const t of TURB) {
      t.fl = 0
      if (!t.lit) continue
      t.fl = t.grp ? f1(t) : f0(t)
      const s = t.s,
        lx = t.x - Math.sin(t.yaw) * 4.5 * s,
        lz = t.z - Math.cos(t.yaw) * 4.5 * s,
        ly = t.y + t.hub + 3 * s
      light(lx, ly, lz, t.fl * (1 - 0.93 * bladeOcclusion(t, lx, ly, lz)) * 1.05, RED)
    }
    for (const b of BL) {
      const on = hash2(Math.floor(T / b.per + b.id * 0.37), b.id + SEED) < b.duty ? 1 : 0
      b.k += (on - b.k) * 0.25
      light(b.x, b.y, b.z, b.k * b.I * 0.42, b.c)
    }
    for (const b of FIX) light(b.x, b.y, b.z, b.I * 0.55, b.c)
    if (CAR.on) {
      const face = -(CAR.dx * CAR.x + CAR.dz * CAR.z) / Math.hypot(CAR.x, CAR.z)
      light(
        CAR.x + CAR.dx * 2,
        CAR.y,
        CAR.z + CAR.dz * 2,
        CAR.k * (0.16 + 0.75 * Math.max(face, 0)),
        [1, 0.93, 0.8],
      )
      light(
        CAR.x - CAR.dx * 2.2,
        CAR.y + 0.1,
        CAR.z - CAR.dz * 2.2,
        CAR.k * (0.05 + 0.12 * Math.max(-face, 0)),
        [1, 0.05, 0.03],
      )
    }
  }

  /* settle everything before the first frame */
  relax(1, 0.0001)
  for (const t of TURB) {
    t.yaw = WX.dir + veerAt(t.x, t.z) + (TR() - 0.5) * 11 * DEG
    t.v = windAt(t.x, t.z)
  }
  ;[
    [8, 58],
    [14, 240],
    [19, 900],
    [6, 410],
  ].forEach(([i, s]) => {
    TURB[i].outage = s + 200
  })
  ;(function settle() {
    const w = wall
    for (let i = 0; i < 400; i++) step(0.5)
    T = 0
    wall = w
    nextEvent = 95
    CAR.on = false
    CAR.next = rand(35, 110)
    relax(1, 0.0001)
  })()
  /* ---------- WebGL ---------- */
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
  })
  const floatOK =
    gl &&
    (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
  if (!floatOK) return fail('Wind farm requires WebGL 2 with floating-point render targets.')
  function program(vs, fs, name) {
    const p = gl.createProgram()
    for (const [t, s] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const h = gl.createShader(t)
      gl.shaderSource(h, s.trim())
      gl.compileShader(h)
      gl.attachShader(p, h)
      p['s' + t] = h
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(
        name +
          ': ' +
          (gl.getShaderInfoLog(p['s' + gl.VERTEX_SHADER]) || '') +
          (gl.getShaderInfoLog(p['s' + gl.FRAGMENT_SHADER]) || '') +
          gl.getProgramInfoLog(p),
      )
    const u = {}
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const a = gl.getActiveUniform(p, i),
        l = gl.getUniformLocation(p, a.name)
      if (l) u[a.name.replace('[0]', '')] = l
    }
    const b = gl.getUniformBlockIndex(p, 'Frame')
    if (b !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, b, 0)
    gl.useProgram(p)
    if (u.uN2) gl.uniform1i(u.uN2, 0)
    if (u.uN3) gl.uniform1i(u.uN3, 1)
    if (u.uFV) gl.uniform1i(u.uFV, 4)
    if (u.uPrev) gl.uniform1i(u.uPrev, 7)
    if (u.uLA) gl.uniform1i(u.uLA, 2)
    if (u.uLB) gl.uniform1i(u.uLB, 3)
    return { p, u }
  }
  const PR = {}
  for (const k in SH) PR[k] = program(SH[k][0], SH[k][1], k)
  for (const k in POST) PR[k] = program(FS, POST[k], k)

  /* textures */
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic')
  function tex2(unit, w, h, data, wrap) {
    const t = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8)
    return t
  }
  {
    const d = new Uint8Array(NS * NS * 4)
    for (let i = 0; i < NS * NS; i++)
      for (let c = 0; c < 4; c++) d[i * 4 + c] = N2[c][i] * 255 + 0.5
    tex2(0, NS, NS, d, gl.REPEAT)
  }
  {
    const n = 64,
      a = new Float32Array(n * n * n),
      b = new Float32Array(n * n * n),
      p = makePerm(61),
      q = makePerm(83)
    for (let z = 0, o = 0; z < n; z++)
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++, o++) {
          let s = 0,
            r = 0,
            k = 1,
            f = 4
          for (let i = 0; i < 3; i++) {
            s += k * perlin3(p, (x / n) * f, (y / n) * f, (z / n) * f, f)
            r += k * perlin3(q, (x / n) * f + 0.5, (y / n) * f + 0.5, (z / n) * f + 0.5, f)
            k *= 0.52
            f *= 2
          }
          a[o] = s
          b[o] = r
        }
    normalise(a)
    normalise(b)
    const d = new Uint8Array(n * n * n * 2)
    for (let i = 0; i < a.length; i++) {
      d[i * 2] = a[i] * 255 + 0.5
      d[i * 2 + 1] = b[i] * 255 + 0.5
    }
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_3D, gl.createTexture())
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, n, n, n, 0, gl.RG, gl.UNSIGNED_BYTE, d)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT)
  }
  const MA = [-1500, 950, 3000],
    MB = [-7000, 0, 14000]
  tex2(2, 1536, 1536, bakeLand(1536, ...MA), gl.CLAMP_TO_EDGE)
  tex2(3, 1024, 1024, bakeLand(1024, ...MB), gl.CLAMP_TO_EDGE)
  gl.useProgram(PR.terrain.p)
  gl.uniform4f(PR.terrain.u.uMA, ...MA, 0)
  gl.uniform4f(PR.terrain.u.uMB, ...MB, 0)

  /* vertex arrays */
  function buf(target, data, use) {
    const b = gl.createBuffer()
    gl.bindBuffer(target, b)
    gl.bufferData(target, data, use || gl.STATIC_DRAW)
    return b
  }
  function vao(mesh, inst) {
    const v = gl.createVertexArray()
    gl.bindVertexArray(v)
    const at = (l, n, d) => {
      buf(gl.ARRAY_BUFFER, d instanceof Float32Array ? d : new Float32Array(d))
      gl.enableVertexAttribArray(l)
      gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0)
    }
    at(0, mesh.dim || 3, mesh.pos)
    if (mesh.nor) at(1, 3, mesh.nor)
    if (mesh.kind && mesh.useKind) at(2, 1, mesh.kind)
    const o = { v, n: 0, count: 0, ib: null }
    if (mesh.idx) {
      const i = mesh.idx instanceof Uint32Array ? mesh.idx : new Uint32Array(mesh.idx)
      buf(gl.ELEMENT_ARRAY_BUFFER, i)
      o.n = i.length
    } else o.nv = mesh.pos.length / (mesh.dim || 3)
    if (inst) {
      o.ib = buf(gl.ARRAY_BUFFER, inst.data, inst.dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW)
      const st = inst.stride * 4
      for (let k = 0; k < inst.stride / 4; k++) {
        gl.enableVertexAttribArray(inst.loc + k)
        gl.vertexAttribPointer(inst.loc + k, 4, gl.FLOAT, false, st, k * 16)
        gl.vertexAttribDivisor(inst.loc + k, 1)
      }
      o.count = inst.data.length / inst.stride
    }
    gl.bindVertexArray(null)
    return o
  }
  const RB = new Float32Array(TURB.length * 8),
    BB = new Float32Array(TURB.length * 3 * 12)
  const rm = rigidMesh()
  rm.useKind = true
  const quad = { dim: 2, pos: [-1, 0, 1, 0, -1, 1, 1, 1] },
    corner = { dim: 2, pos: [-1, -1, 1, -1, -1, 1, 1, 1] },
    bl = []
  for (let i = 0; i <= 5; i++) bl.push(-1, i / 5, 1, i / 5)
  const V = {
    terrain: vao(terrainMesh(620, 430)),
    rigid: vao(rm, { data: RB, stride: 8, loc: 3, dyn: 1 }),
    blade: vao(bladeMesh(34, 18), { data: BB, stride: 12, loc: 3, dyn: 1 }),
    line: vao(quad, { data: new Float32Array(LINES), stride: 8, loc: 3 }),
    light: vao(corner, { data: LB, stride: 8, loc: 3, dyn: 1 }),
    grass: vao({ dim: 2, pos: bl }, { data: grassInstances(52000), stride: 8, loc: 3 }),
    empty: gl.createVertexArray(),
  }
  const STILL = [
    ['treeA', treeMesh(2, 3)],
    ['treeB', treeMesh(2, 14)],
    ['treeC', treeMesh(1, 5, true)],
    ['treeFar', treeMesh(1, 8)],
    ['house', houseMesh()],
    ['box', boxMesh(-0.5, 0.5, 0, 1, -0.5, 0.5)],
  ].map(([k, m]) => vao(m, { data: new Float32Array(ST[k]), stride: 12, loc: 3 }))
  const FU = new Float32Array(FRAME.length * 4),
    UBO = buf(gl.UNIFORM_BUFFER, FU, gl.DYNAMIC_DRAW)
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, UBO)
  const set = (k, a, b = 0, c = 0, d = 0) => FU.set([a, b, c, d], FRAME.indexOf(k) * 4)

  /* fog volume: screen-aligned, slices bunched toward the camera */
  const FW = 176,
    FH = 100,
    FT = gl.createTexture(),
    FS2 = [0, 1].map(() => gl.createTexture()),
    FF = []
  gl.activeTexture(gl.TEXTURE4)
  gl.bindTexture(gl.TEXTURE_3D, FT)
  gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA16F, FW, FH, 72)
  for (const [a, b] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE],
  ])
    gl.texParameteri(gl.TEXTURE_3D, a, b)
  for (const t of FS2) {
    gl.activeTexture(gl.TEXTURE7)
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, FW, FH)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  }
  for (let k = 0; k < 72; k++) {
    const f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, FS2[k & 1], 0)
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, FT, 0, k)
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1])
    FF.push(f)
  }
  function fogVolume() {
    const p = PR.fog
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.BLEND)
    gl.useProgram(p.p)
    gl.viewport(0, 0, FW, FH)
    gl.bindVertexArray(V.empty)
    gl.activeTexture(gl.TEXTURE4)
    gl.bindTexture(gl.TEXTURE_3D, null)
    gl.activeTexture(gl.TEXTURE7)
    for (let k = 0; k < FN; k++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, FF[k])
      gl.bindTexture(gl.TEXTURE_2D, FS2[(k & 1) ^ 1])
      gl.uniform4f(p.u.uK, k, FN, 1 / FW, 1 / FH)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    gl.activeTexture(gl.TEXTURE4)
    gl.bindTexture(gl.TEXTURE_3D, FT)
  }

  /* render targets */
  let S = { w: 0, h: 0, sw: 0, sh: 0 },
    quality = 1.5,
    FN = 72,
    RT = null,
    hist = 0,
    primed = false
  function target(w, h) {
    const t = gl.createTexture()
    gl.activeTexture(gl.TEXTURE5)
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
    for (const [a, b] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, a, b)
    const f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    return { t, f, w, h }
  }
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2),
      cw = Math.max(64, Math.round(innerWidth * dpr)),
      ch = Math.max(64, Math.round(innerHeight * dpr))
    canvas.width = cw
    canvas.height = ch
    const asp = cw / ch,
      px = Math.min(0.93e6, cw * ch)
    const h = Math.max(64, Math.round(Math.sqrt(px / asp) / 8) * 8),
      w = Math.max(64, Math.round((h * asp) / 8) * 8),
      sw = Math.round(w * quality),
      sh = Math.round(h * quality)
    if (RT) {
      for (const k in RT) {
        const r = RT[k]
        if (r.t) gl.deleteTexture(r.t)
        if (r.f) gl.deleteFramebuffer(r.f)
        if (r.c) gl.deleteRenderbuffer(r.c)
        if (r.d) gl.deleteRenderbuffer(r.d)
      }
    }
    const n = Math.min(
        4,
        ...[gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)[0] || 0],
      ),
      ms = { c: gl.createRenderbuffer(), d: gl.createRenderbuffer(), f: gl.createFramebuffer() }
    gl.bindRenderbuffer(gl.RENDERBUFFER, ms.c)
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA16F, sw, sh)
    gl.bindRenderbuffer(gl.RENDERBUFFER, ms.d)
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT32F, sw, sh)
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.f)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.c)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.d)
    RT = {
      ms,
      scene: target(sw, sh),
      h0: target(w, h),
      h1: target(w, h),
      a: target(w, h),
      b: target(w, h),
    }
    S = { w, h, sw, sh, cw, ch, asp }
    primed = false
    CAM.pitch =
      (0.3 + 3.3 * sstep(1.5, 0.6, asp)) * DEG /* tall windows get more sky, not more grass */
  }

  /* ---------- per-frame ---------- */
  /* display-referred light levels at night, mid twilight and early dusk; the camera's own gain is folded in */
  const PAL = {
    hor: [
      [0.03, 0.0338, 0.042],
      [0.1, 0.116, 0.148],
      [0.318, 0.352, 0.405],
    ],
    zen: [
      [0.0125, 0.0152, 0.0212],
      [0.046, 0.0575, 0.083],
      [0.17, 0.205, 0.266],
    ],
    glow: [
      [0.0, 0.0, 0.0],
      [0.02, 0.0125, 0.006],
      [0.078, 0.048, 0.022],
    ],
    town: [
      [0.025, 0.0168, 0.0092],
      [0.023, 0.015, 0.008],
      [0.006, 0.004, 0.002],
    ],
  }
  const pal = (k, L) => {
    const p = PAL[k],
      i = L < 0.5 ? 0 : 1,
      f = L < 0.5 ? L * 2 : L * 2 - 1
    return [0, 1, 2].map(
      (c) => Math.exp(mix(Math.log(p[i][c] + 1e-4), Math.log(p[i + 1][c] + 1e-4), f)) - 1e-4,
    )
  }
  let frame = 0
  function uniforms() {
    const tv = S.asp >= 1.6 ? Math.min(0.161, 0.4 / S.asp) : 0.161 * Math.pow(1.6 / S.asp, 0.55),
      fy = 1 / tv,
      fx = fy / S.asp,
      n = 4.5,
      f = 26000
    const hal = (i, b) => {
        let r = 0,
          q = 1 / b
        while (i > 0) {
          r += q * (i % b)
          i = Math.floor(i / b)
          q /= b
        }
        return r
      },
      j = (frame % 8) + 1
    const L = WX.light,
      fog = WX.fog,
      rn = WX.rain
    set('uCam', CAM.x, CAM.y, CAM.z)
    set('uProj', fx, fy, (f + n) / (f - n), (-2 * f * n) / (f - n))
    set(
      'uPC',
      Math.cos(CAM.pitch),
      Math.sin(CAM.pitch),
      ((hal(j, 2) - 0.5) * 1.6) / S.sw,
      ((hal(j, 3) - 0.5) * 1.6) / S.sh,
    )
    set('uRes', S.sw, S.sh, 1 / S.sw, 1 / S.sh)
    set('uTime', T % 3600, 0, frame % 1024, FN)
    set('uWind', -Math.sin(WX.dir), -Math.cos(WX.dir), WX.wind)
    set('uAdv1', ...ADV.a, ...ADV.b)
    set('uAdv2', ...ADV.c, ...ADV.d)
    set('uFogO1', ...ADV.f1)
    set('uFogO2', ...ADV.f2)
    set(
      'uFogP',
      mix(0.00004, 0.00027, Math.pow(fog, 1.6)) + 0.00013 * rn,
      mix(0.00012, 0.0052, Math.pow(fog, 1.7)),
      mix(176, 232, fog),
      mix(0, 0.004, Math.pow(sstep(0.15, 1, fog), 1.4)),
    )
    set(
      'uFogQ',
      mix(690, 365, clamp(0.3 * WX.cloud + 0.62 * fog + 0.16 * rn, 0, 1)),
      0.007,
      16500,
      mix(0.78, 0.34, clamp(0.42 * WX.cloud + 0.62 * fog * fog + 0.2 * rn, 0, 1)),
    )
    const h = pal('hor', L),
      z = pal('zen', L),
      g = pal('glow', L),
      t = pal('town', L)
    set('uHor', ...h)
    set('uZen', ...z)
    set('uGlowC', ...g)
    set('uTownC', ...t)
    const ga = 17 * DEG,
      ge = 6 * DEG,
      ta = -12.5 * DEG
    set('uGlowD', Math.sin(ga) * Math.cos(ge), Math.sin(ge), Math.cos(ga) * Math.cos(ge))
    set('uTownD', Math.sin(ta), 0, Math.cos(ta))
    const up = [0, 1, 2].map((i) => h[i] * 0.35 + z[i] * 0.85)
    set('uIrrU', ...up)
    set('uIrrD', ...up.map((v, i) => v * [0.1, 0.1, 0.085][i]))
    set('uDeck', ...ADV.k1, ...ADV.k2)
    set('uMisc', mix(0.7, 1, WX.cloud), mix(0.8, 1.15, L), S.h)
    gl.bindBuffer(gl.UNIFORM_BUFFER, UBO)
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, FU)
  }
  function instances() {
    let a = 0,
      b = 0
    for (const t of TURB) {
      const sy = Math.sin(t.yaw),
        cy = Math.cos(t.yaw),
        s = t.s
      RB[a++] = t.x
      RB[a++] = t.y
      RB[a++] = t.z
      RB[a++] = t.yaw
      RB[a++] = t.hub
      RB[a++] = s
      RB[a++] = t.fl
      RB[a++] = t.tone
      for (let k = 0; k < 3; k++) {
        const az = t.az + (k * TAU) / 3
        BB[b++] = t.x + sy * OVERHANG * s
        BB[b++] = t.y + t.hub
        BB[b++] = t.z + cy * OVERHANG * s
        BB[b++] = t.yaw
        BB[b++] = az
        BB[b++] = t.pitch
        BB[b++] = t.R
        /* wind shear loads a blade slightly more at the top of its turn */
        BB[b++] =
          t.flex * (1 + 0.14 * Math.cos(az)) +
          0.0016 * Math.sin(T * 2.6 + t.n1 * 9 + k * 2.1) * t.om
        BB[b++] = t.fl
        BB[b++] = t.tone
        BB[b++] = 0
        BB[b++] = 0
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, V.rigid.ib)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, RB)
    gl.bindBuffer(gl.ARRAY_BUFFER, V.blade.ib)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, BB)
    gl.bindBuffer(gl.ARRAY_BUFFER, V.light.ib)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, LB)
  }
  function draw(v) {
    gl.bindVertexArray(v.v)
    if (v.n) {
      v.count
        ? gl.drawElementsInstanced(gl.TRIANGLES, v.n, gl.UNSIGNED_INT, 0, v.count)
        : gl.drawElements(gl.TRIANGLES, v.n, gl.UNSIGNED_INT, 0)
    } else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, v.nv, v.count)
  }
  function pass(pr, dst, src, fn) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null)
    const w = dst ? dst.w : S.cw,
      h = dst ? dst.h : S.ch
    gl.viewport(0, 0, w, h)
    gl.useProgram(pr.p)
    gl.activeTexture(gl.TEXTURE7)
    gl.bindTexture(gl.TEXTURE_2D, src.t)
    gl.uniform1i(pr.u.uS, 7)
    if (pr.u.uR) gl.uniform4f(pr.u.uR, 1 / w, 1 / h, quality, S.asp)
    if (fn) fn(pr.u)
    gl.bindVertexArray(V.empty)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  let feed = 1
  function render(dt) {
    frame++
    buildLights()
    uniforms()
    instances()
    fogVolume()
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.ms.f)
    gl.viewport(0, 0, S.sw, S.sh)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.useProgram(PR.grass.p)
    draw(V.grass)
    gl.useProgram(PR.terrain.p)
    draw(V.terrain)
    gl.useProgram(PR.still.p)
    STILL.forEach((v) => v.count && draw(v))
    gl.useProgram(PR.rigid.p)
    draw(V.rigid)
    gl.useProgram(PR.blade.p)
    draw(V.blade)
    gl.useProgram(PR.sky.p)
    gl.bindVertexArray(V.empty)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.enable(gl.BLEND)
    gl.depthMask(false)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.useProgram(PR.line.p)
    draw(V.line)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.useProgram(PR.light.p)
    V.light.count = LN
    draw(V.light)
    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    gl.depthMask(true)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, RT.ms.f)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, RT.scene.f)
    gl.blitFramebuffer(0, 0, S.sw, S.sh, 0, 0, S.sw, S.sh, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT])
    const cur = hist ? RT.h1 : RT.h0,
      old = hist ? RT.h0 : RT.h1
    hist ^= 1
    const L = WX.light
    pass(PR.lens, cur, RT.scene, (u) => {
      gl.activeTexture(gl.TEXTURE8)
      gl.bindTexture(gl.TEXTURE_2D, old.t)
      gl.uniform1i(u.uH, 8)
      gl.uniform1f(u.uA, primed ? 1 - Math.exp(-dt / mix(0.082, 0.052, L)) : 1)
    })
    primed = true
    const flick = 1 + 0.012 * (tnoise(T / 2.7, 5) - 0.5)
    pass(PR.sensor, RT.a, cur, (u) => {
      gl.uniform4f(u.uP, T % 600, flick, frame % 65536, mix(1.35, 0.95, L))
      gl.uniform4f(
        u.uW,
        0.012 * WX.wind * clamp(-Math.sin(WX.dir), -1, 1),
        WX.rain,
        pal('hor', L)[1],
        0,
      )
    })
    const q = mix(0.62, 0.7, L)
    pass(PR.dct, RT.b, RT.a, (u) => {
      gl.uniform1i(u.uAx, 0)
      gl.uniform1i(u.uInv, 0)
      gl.uniform1f(u.uQ, q)
    })
    pass(PR.dct, RT.a, RT.b, (u) => {
      gl.uniform1i(u.uAx, 1)
      gl.uniform1i(u.uInv, 0)
    })
    pass(PR.dct, RT.b, RT.a, (u) => {
      gl.uniform1i(u.uAx, 1)
      gl.uniform1i(u.uInv, 1)
    })
    pass(PR.dct, RT.a, RT.b, (u) => {
      gl.uniform1i(u.uAx, 0)
      gl.uniform1i(u.uInv, 1)
    })
    pass(PR.out, null, RT.a, (u) => gl.uniform1f(u.uF, feed))
  }
  /* ---------- sound: off until asked for; driven by the wind at the camera ---------- */
  const AU = { on: false, ctx: null }
  function audioInit() {
    const C = (AU.ctx = new (window.AudioContext || window.webkitAudioContext)()),
      sr = C.sampleRate
    const noise = (sec, kind) => {
      const n = (sec * sr) | 0,
        b = C.createBuffer(2, n, sr)
      for (let c = 0; c < 2; c++) {
        const d = b.getChannelData(c)
        let l = 0,
          p0 = 0,
          p1 = 0,
          p2 = 0
        for (let i = 0; i < n; i++) {
          const w = Math.random() * 2 - 1
          if (kind === 'brown') {
            l = (l + 0.02 * w) / 1.02
            d[i] = l * 3.4
          } else if (kind === 'pink') {
            p0 = 0.99765 * p0 + w * 0.099046
            p1 = 0.963 * p1 + w * 0.2965164
            p2 = 0.57 * p2 + w * 1.0526913
            d[i] = (p0 + p1 + p2 + w * 0.1848) * 0.17
          } else d[i] = w
        }
        const x = (sr * 0.5) | 0
        for (let i = 0; i < x; i++) {
          const f = i / x
          d[i] = d[i] * Math.sqrt(f) + d[n - x + i] * Math.sqrt(1 - f)
        }
      }
      const s = C.createBufferSource()
      s.buffer = b
      s.loop = true
      s.loopEnd = (n - ((sr * 0.5) | 0)) / sr
      return s
    }
    const master = C.createGain()
    master.gain.value = 0
    const comp = C.createDynamicsCompressor()
    comp.threshold.value = -16
    comp.ratio.value = 3
    master.connect(comp)
    comp.connect(C.destination)
    const chain = (src, ...n) => {
      let p = src
      for (const k of n) {
        p.connect(k)
        p = k
      }
      p.connect(master)
      src.start && src.start()
      return n[n.length - 1]
    }
    const filt = (t, f, q) => {
        const b = C.createBiquadFilter()
        b.type = t
        b.frequency.value = f
        b.Q.value = q || 0.7
        return b
      },
      gain = (v) => {
        const g = C.createGain()
        g.gain.value = v
        return g
      }
    const f1 = filt('lowpass', 240, 0.4),
      g1 = gain(0)
    chain(noise(17, 'brown'), f1, g1)
    const f2 = filt('bandpass', 480, 0.6),
      g2 = gain(0),
      pan = C.createStereoPanner ? C.createStereoPanner() : gain(1)
    chain(noise(13, 'pink'), f2, g2, pan)
    const f3 = filt('bandpass', 3300, 0.5),
      g3 = gain(0)
    chain(noise(11, 'white'), filt('highpass', 1700), f3, g3) /* grass */
    const f4 = filt('bandpass', 610, 16),
      g4 = gain(0)
    chain(noise(7, 'pink'), f4, g4) /* fence wire */
    const g5 = gain(0)
    chain(noise(9, 'white'), filt('highpass', 1200), filt('lowpass', 6200), g5) /* light rain */
    const g6 = gain(0.05)
    chain(noise(19, 'brown'), filt('lowpass', 95), g6) /* far-off ground */
    const f7 = filt('bandpass', 210, 0.8),
      g7 = gain(0)
    chain(noise(8, 'pink'), f7, g7) /* nearest rotor, barely there */
    const g8 = gain(0),
      f8 = filt('lowpass', 520, 0.3)
    chain(noise(10, 'pink'), f8, g8) /* car */
    const ir = C.createBuffer(2, (sr * 2.6) | 0, sr)
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c)
      for (let i = 0; i < d.length; i++)
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2) * (i < sr * 0.02 ? 0 : 1)
    }
    const cv = C.createConvolver()
    cv.buffer = ir
    const far = filt('lowpass', 1150, 0.4),
      wet = gain(1)
    far.connect(cv)
    cv.connect(wet)
    wet.connect(master)
    const dry = gain(0.25)
    far.connect(dry)
    dry.connect(master)
    Object.assign(AU, {
      master,
      f1,
      g1,
      f2,
      g2,
      pan,
      f3,
      g3,
      f4,
      g4,
      g5,
      f7,
      g7,
      g8,
      far,
      nextOwl: C.currentTime + rand(35, 110),
      nextDrop: 0,
    })
  }
  function owl() {
    const C = AU.ctx,
      t0 = C.currentTime + 0.1,
      base = rand(690, 790),
      lv = rand(0.01, 0.022)
    const hoot = (at, len, f, trem) => {
      const o = C.createOscillator(),
        g = C.createGain()
      o.type = 'sine'
      o.frequency.setValueAtTime(f * 0.94, t0 + at)
      o.frequency.linearRampToValueAtTime(f, t0 + at + len * 0.3)
      o.frequency.linearRampToValueAtTime(f * 0.93, t0 + at + len)
      g.gain.setValueAtTime(0, t0 + at)
      g.gain.linearRampToValueAtTime(lv, t0 + at + len * 0.22)
      g.gain.setTargetAtTime(0, t0 + at + len * 0.75, len * 0.12)
      if (trem) {
        const l = C.createOscillator(),
          d = C.createGain()
        l.frequency.value = 13
        d.gain.value = lv * 0.45
        l.connect(d)
        d.connect(g.gain)
        l.start(t0 + at)
        l.stop(t0 + at + len * 0.8)
      }
      o.connect(g)
      g.connect(AU.far)
      o.start(t0 + at)
      o.stop(t0 + at + len * 1.8)
    }
    hoot(0, 0.75, base)
    if (Math.random() < 0.8) {
      hoot(2.6, 0.16, base * 0.97)
      hoot(3.0, 1.25, base, true)
    }
  }
  function audioStep() {
    if (!AU.ctx || !AU.on) return
    const C = AU.ctx,
      t = C.currentTime,
      s = (p, v, k = 0.5) => p.setTargetAtTime(v, t, k)
    const g = samp(0, -ADV.c[0], -ADV.c[1]),
      u = windAt(0, 30) * (0.55 + 0.9 * g),
      e = clamp(u / 12, 0, 1.5),
      gust = sstep(0.45, 1.15, e)
    s(AU.f1.frequency, 130 + 330 * e)
    s(AU.g1.gain, 0.05 + 0.42 * Math.pow(e, 1.5))
    s(AU.f2.frequency, 300 + 560 * e)
    s(AU.g2.gain, 0.012 + 0.17 * e * e + 0.05 * gust)
    if (AU.pan.pan) s(AU.pan.pan, (samp(1, T * 0.004, 0.3) - 0.5) * 0.9, 1)
    s(AU.f3.frequency, 2500 + 1700 * e)
    s(AU.g3.gain, 0.0025 + 0.017 * e * e)
    s(AU.f4.frequency, 430 + 330 * e, 0.8)
    s(AU.g4.gain, 0.035 * sstep(0.55, 1.2, e), 0.8)
    s(AU.g5.gain, 0.03 * WX.rain, 1.5)
    const n = TURB[1]
    s(AU.g7.gain, n.mode === 'run' ? 0.0045 * (1 + 0.7 * Math.sin(n.az * 3)) : 0, 0.06)
    s(AU.g8.gain, CAR.on ? CAR.k * 0.03 * Math.exp(-Math.pow(CAR.x / 620, 2)) : 0, 0.8)
    if (t > AU.nextOwl) {
      if (u < 9 && WX.rain < 0.2) owl()
      AU.nextOwl = t + rand(95, 330)
    }
    if (WX.rain > 0.12 && t > AU.nextDrop) {
      const o = C.createOscillator(),
        q = C.createGain()
      o.frequency.setValueAtTime(rand(900, 2300), t)
      o.frequency.exponentialRampToValueAtTime(420, t + 0.03)
      q.gain.setValueAtTime(rand(0.003, 0.013), t)
      q.gain.exponentialRampToValueAtTime(0.0001, t + 0.05)
      o.connect(q)
      q.connect(AU.master)
      o.start(t)
      o.stop(t + 0.06)
      AU.nextDrop = t + rand(0.12, 1.6) / (WX.rain + 0.15)
    }
  }

  soundControl((on) => {
    if (!AU.ctx) audioInit()
    AU.on = on
    AU.master.gain.cancelScheduledValues(0)
    AU.master.gain.setTargetAtTime(on ? 0.8 : 0, AU.ctx.currentTime, on ? 0.9 : 0.25)
    audioStep()
    return AU.ctx
  })
  const $ = (id) => document.getElementById(id)
  const panel = document.createElement('dialog')
  panel.id = 'conditions'
  panel.setAttribute('aria-label', 'Conditions')
  panel.innerHTML = `<div class="foot"><strong>Conditions</strong><button id="close-conditions" type="button">Close</button></div>
  <div class="row" data-k="wind"><label for="r-wind">Wind</label><input id="r-wind" type="range" min="0" max="100" value="50"><output id="o-wind"></output></div>
  <div class="row" data-k="fog"><label for="r-fog">Fog</label><input id="r-fog" type="range" min="0" max="100" value="50"><output id="o-fog"></output></div>
  <div class="row" data-k="light"><label for="r-light">Light</label><input id="r-light" type="range" min="0" max="100" value="50"><output id="o-light"></output></div>
  <div class="row" data-k="rain"><label for="r-rain">Rain</label><input id="r-rain" type="range" min="0" max="100" value="0"><output id="o-rain"></output></div>
  <div class="foot"><span id="autonote">Changing by itself</span><button id="b-auto" type="button">Reset to auto</button></div>
`
  document.body.append(panel)
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.id = 'b-cond'
  btn.textContent = 'Conditions'
  btn.setAttribute('aria-haspopup', 'dialog')
  btn.setAttribute('aria-controls', 'conditions')
  btn.setAttribute('aria-keyshortcuts', 'c')
  btn.title = 'Conditions (C)'
  const controls = document.querySelector('.controls')
  ;(controls || document.body).append(btn)
  if (Q.get('ui') === '0') {
    btn.hidden = true
    $('sound').hidden = true
  }
  const FMT = {
    wind: (v) => v.toFixed(1) + ' m/s',
    fog: (v) =>
      v < 0.12 ? 'clear' : v < 0.35 ? 'haze' : v < 0.6 ? 'patchy' : v < 0.82 ? 'thick' : 'dense',
    light: (v) => (v > 0.72 ? 'dusk' : v > 0.42 ? 'twilight' : v > 0.2 ? 'late' : 'night'),
    rain: (v) => (v < 0.04 ? 'none' : v < 0.45 ? 'drizzle' : 'light'),
  }
  const MAXV = { wind: 16, fog: 1, light: 1, rain: 1 }
  function syncPanel(force) {
    if (!panel.open && !force) return
    let any = false
    for (const k in MAXV) {
      const m = MAN[k] !== null
      any = any || m
      const r = $('r-' + k)
      if ((!m && document.activeElement !== r) || force)
        r.value = ((m ? MAN[k] : WX[k]) / MAXV[k]) * 100
      $('o-' + k).textContent = FMT[k](m ? MAN[k] : WX[k])
      r.closest('.row').classList.toggle('manual', m)
    }
    $('autonote').textContent = any ? 'Holding your settings' : 'Changing by itself'
  }
  for (const k in MAXV)
    $('r-' + k).addEventListener('input', (e) => {
      MAN[k] = (e.target.value / 100) * MAXV[k]
      syncPanel()
    })
  $('b-auto').onclick = () => {
    for (const k in MAN) MAN[k] = null
    syncPanel(true)
  }

  function togglePanel() {
    if (panel.open) panel.close()
    else {
      panel.showModal()
      syncPanel(true)
    }
  }
  btn.onclick = togglePanel
  $('close-conditions').onclick = () => panel.close()
  addEventListener('keydown', (e) => {
    if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat && e.key.toLowerCase() === 'c')
      togglePanel()
  })
  /* ---------- main loop: 30 frames a second is plenty for this camera, and kind to the machine ---------- */
  let rz = 0,
    last = 0,
    slow = 0,
    tick = 0,
    lost = false
  addEventListener('resize', () => {
    clearTimeout(rz)
    rz = setTimeout(() => {
      if (!lost) {
        resize()
        render(0.033)
      }
    }, 90)
  })
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
    fail('Feed interrupted. Reconnecting.')
  })
  canvas.addEventListener('webglcontextrestored', () => location.reload())
  /* drop internal resolution if frames run long; never below what the camera look needs */
  function adapt(ms) {
    if (document.hidden) return
    if (ms > 47) {
      if (++slow > 50) {
        slow = 0
        if (quality > 1) {
          quality = quality > 1.25 ? 1.25 : 1
          resize()
        }
      }
    } else slow = Math.max(0, slow - 1)
  }
  function loop(now) {
    if (lost) return
    const el = now - last
    if (el < 31) return
    last = now
    let dt = el / 1000
    if (dt > 0.25) {
      /* tab was hidden: catch the simulation up in coarse steps */
      let c = Math.min(dt, 180)
      while (c > 0.5) {
        step(0.5)
        c -= 0.5
      }
      if (dt > 180) {
        wall += dt - 180
        if (wall > CLOCK.night) wall %= CLOCK.night
      }
      dt = Math.max(c, 0.01)
      primed = false
    } else if (frame > 60) adapt(el)
    step(dt)
    render(dt)
    if (++tick % 12 === 0) {
      syncPanel()
      audioStep()
    }
  }
  resize()
  render(0.05)
  play(loop)
}
try {
  startCamera()
} catch (error) {
  console.error(error)
  fail('The simulated camera could not start on this graphics driver.')
}
