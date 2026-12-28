import { cameraDisplay } from './display.js'
const { canvas, play, fail } = cameraDisplay('07')
function startCamera() {
  'use strict'
  /* ------------------------------------------------------------------ *
   *  1. SCENE DESCRIPTION
   *  The building is 24 m x 48 m, 7.6 m at the eaves, 8.8 m at the ridge.
   *  x runs across (dock wall at x = 24), z runs away from the camera wall.
   *  Every part is an oriented box, cylinder or triangle.
   * ------------------------------------------------------------------ */
  const M = {
    FLOOR: 0,
    WALL: 1,
    ROOF: 2,
    STEEL: 3,
    BLOCK: 4,
    DOOR: 5,
    PAINT: 6,
    CARD: 7,
    WOOD: 8,
    WRAP: 9,
    RUBBER: 10,
    GALV: 11,
    STRIPE: 12,
    LENS: 13,
    GLASS: 14,
    SIGN: 15,
    EXIT: 16,
    LED: 17,
    GAP: 18,
    FAN: 19,
    DARK: 20,
  }
  const WX = 24,
    LZ = 48
  const G = { NEAR: 0, MID: 1, FLICK: 2, WINDOW: 3, EXIT: 4, STATUS: 5, OPENING: 6, YARD: 7 }

  function rngFrom(seed) {
    let a = seed >>> 0
    return () => {
      a = (a + 0x6d2b79f5) | 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  function buildScene() {
    const R = rngFrom(7321),
      rr = (a, b) => a + (b - a) * R()
    const prims = [],
      lights = Array.from({ length: 8 }, () => [])
    const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1]
    const mul = (a, b) => {
      const o = []
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++)
          o.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j])
      return o
    }
    const mv = (m, v) => [
      m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
      m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
      m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
    ]
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
      sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
    const cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ]
    const len = (a) => Math.hypot(a[0], a[1], a[2]),
      norm = (a) => {
        const l = len(a) || 1
        return [a[0] / l, a[1] / l, a[2] / l]
      }
    const rot = (x, y, z) => {
      const cx = Math.cos(x),
        sx = Math.sin(x),
        cy = Math.cos(y),
        sy = Math.sin(y),
        cz = Math.cos(z),
        sz = Math.sin(z)
      return mul(mul([cy, 0, sy, 0, 1, 0, -sy, 0, cy], [1, 0, 0, 0, cx, -sx, 0, sx, cx]), [
        cz,
        -sz,
        0,
        sz,
        cz,
        0,
        0,
        0,
        1,
      ])
    }
    let cur = { R: I3, t: [0, 0, 0] }
    const at = (x, y, z, ry, fn, rx = 0, rz = 0) => {
      const s = cur
      cur = { R: mul(s.R, rot(rx, ry, rz)), t: add(s.t, mv(s.R, [x, y, z])) }
      fn()
      cur = s
    }

    function put(type, Rm, c, h, mat, o = {}) {
      const Rw = mul(cur.R, Rm),
        cw = add(cur.t, mv(cur.R, c)),
        rows = [],
        e = [0, 0, 0]
      for (let i = 0; i < 3; i++) {
        const ax = [Rw[i], Rw[3 + i], Rw[6 + i]],
          r = ax.map((v) => v / h[i])
        rows.push(r[0], r[1], r[2], -(r[0] * cw[0] + r[1] * cw[1] + r[2] * cw[2]))
        for (let k = 0; k < 3; k++) e[k] += Math.abs(ax[k]) * h[i]
      }
      prims.push({
        type,
        rows,
        mat,
        seed: o.seed ?? R(),
        p: o.p ?? 0,
        col: o.col || [0.4, 0.4, 0.4],
        rough: o.rough ?? 0.6,
        mn: sub(cw, e),
        mx: add(cw, e),
      })
    }
    const box = (x, y, z, hx, hy, hz, mat, o = {}) =>
      put(0, o.rot ? rot(...o.rot) : I3, [x, y, z], [hx, hy, hz], mat, o)
    function basis(a, b, hint) {
      const d = norm(sub(b, a))
      let h = hint || (Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])
      const x = norm(cross(d, h)),
        z = cross(x, d)
      return {
        m: [x[0], d[0], z[0], x[1], d[1], z[1], x[2], d[2], z[2]],
        c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
        l: len(sub(b, a)),
        x,
        d,
        z,
      }
    }
    const cyl = (a, b, r, mat, o = {}) => {
      const s = basis(a, b)
      put(1, s.m, s.c, [r, s.l / 2, o.r2 || r], mat, o)
    }
    const bar = (a, b, w, d, mat, o = {}) => {
      const s = basis(a, b, o.hint)
      put(0, s.m, s.c, [w / 2, s.l / 2, d / 2], mat, o)
    }
    // wide-flange section: "hint" is the direction of the section depth
    function ibeam(a, b, depth, fw, tf, tw, mat, o = {}) {
      const s = basis(a, b, o.hint),
        off = (k) => add(s.c, [s.z[0] * k, s.z[1] * k, s.z[2] * k])
      put(0, s.m, s.c, [tw / 2, s.l / 2, depth / 2 - tf], mat, o)
      put(0, s.m, off(depth / 2 - tf / 2), [fw / 2, s.l / 2, tf / 2], mat, o)
      put(0, s.m, off(-depth / 2 + tf / 2), [fw / 2, s.l / 2, tf / 2], mat, o)
    }
    // long pitched or diagonal parts are cut into pieces so their bounding boxes stay tight
    const split = (fn, a, b, n) => {
      const p = (k) => [0, 1, 2].map((i) => a[i] + ((b[i] - a[i]) * k) / n)
      for (let k = 0; k < n; k++) fn(p(k), p(k + 1))
    }
    const sag = (a, b, drop, n, r, mat, o) => {
      let p = a
      for (let i = 1; i <= n; i++) {
        const k = i / n,
          q = [
            a[0] + (b[0] - a[0]) * k,
            a[1] + (b[1] - a[1]) * k - drop * 4 * k * (1 - k),
            a[2] + (b[2] - a[2]) * k,
          ]
        cyl(p, q, r, mat, o)
        p = q
      }
    }
    const rectLight = (g, c, u, v, n, Le, type = 0) => {
      const A = 4 * len(u) * len(v)
      lights[g].push({ c, u, v, n, Le, type, pw: A * Le })
    }

    const roofY = (x) => 7.6 + 1.2 * (1 - Math.abs(x - 12) / 12)
    const PRIMER = [0.3, 0.285, 0.26],
      GALV = [0.42, 0.43, 0.43],
      CONC = [0.3, 0.29, 0.27]

    // ---- shell -------------------------------------------------------
    box(12, -0.25, 24, 12.6, 0.25, 24.6, M.FLOOR, { col: [0.2, 0.195, 0.185] })
    const WALLC = [0.33, 0.325, 0.295]
    box(-0.1, 4.5, 24, 0.1, 4.8, 24.4, M.WALL, { col: WALLC, seed: 0.11 })
    box(24.1, 4.5, 24, 0.1, 4.8, 24.4, M.WALL, { col: WALLC, seed: 0.37 })
    box(12, 4.5, -0.1, 12.4, 4.8, 0.1, M.WALL, { col: WALLC, seed: 0.6 })
    box(12, 4.5, 48.1, 12.4, 4.8, 0.1, M.WALL, { col: WALLC, seed: 0.83 })
    const pitch = Math.atan(0.1)
    for (let i = 0; i < 16; i++)
      for (let k = 0; k < 6; k++) {
        const x = (i + 0.5) * 1.5,
          sg = x < 12 ? 1 : -1
        box(x, 7.66 + 1.2 * (1 - Math.abs(x - 12) / 12), k * 8 + 4, 0.757, 0.05, 4.1, M.ROOF, {
          rot: [0, 0, sg * pitch],
          col: [0.36, 0.365, 0.36],
          seed: 0.43,
        })
      }
    // concrete dado, broken at the dock doors
    const DOCK = [12, 20, 28, 36],
      DW = 1.42
    box(0.09, 0.55, 24, 0.09, 0.55, 24, M.BLOCK, { col: CONC })
    box(12, 0.55, 47.91, 12, 0.55, 0.09, M.BLOCK, { col: CONC })
    box(12, 0.55, 0.09, 12, 0.55, 0.09, M.BLOCK, { col: CONC })
    {
      let z0 = 0
      for (const d of [...DOCK.map((z) => [z - DW - 0.12, z + DW + 0.12]), [48, 48]]) {
        if (d[0] > z0)
          box(23.91, 0.55, (z0 + d[0]) / 2, 0.09, 0.55, (d[0] - z0) / 2, M.BLOCK, { col: CONC })
        z0 = d[1]
      }
    }

    // ---- rigid frames, purlins, girts, bracing -----------------------
    const FR = []
    for (let z = 0; z <= 48; z += 8) FR.push(z)
    FR.forEach((z0, i) => {
      const z = Math.min(47.7, Math.max(0.3, z0)),
        o = { col: PRIMER.map((c) => c * rr(0.9, 1.08)) }
      ibeam([0.36, 0, z], [0.36, roofY(0.36) - 0.35, z], 0.42, 0.2, 0.016, 0.012, M.STEEL, {
        ...o,
        hint: [1, 0, 0],
      })
      ibeam([23.64, 0, z], [23.64, roofY(0.36) - 0.35, z], 0.42, 0.2, 0.016, 0.012, M.STEEL, {
        ...o,
        hint: [1, 0, 0],
      })
      split(
        (a, b) => ibeam(a, b, 0.46, 0.2, 0.016, 0.012, M.STEEL, o),
        [0.2, roofY(0) - 0.44, z],
        [12, roofY(12) - 0.44, z],
        5,
      )
      split(
        (a, b) => ibeam(a, b, 0.46, 0.2, 0.016, 0.012, M.STEEL, o),
        [12, roofY(12) - 0.44, z],
        [23.8, roofY(24) - 0.44, z],
        5,
      )
      // haunch plates at the knees, base plates and pedestals
      bar([0.55, 6.35, z], [1.75, 7.05, z], 0.03, 0.24, M.STEEL, { ...o, hint: [0, 0, 1] })
      bar([23.45, 6.35, z], [22.25, 7.05, z], 0.03, 0.24, M.STEEL, { ...o, hint: [0, 0, 1] })
      box(0.36, 0.03, z, 0.3, 0.03, 0.2, M.STEEL, o)
      box(23.64, 0.03, z, 0.3, 0.03, 0.2, M.STEEL, o)
      if (i > 0 && i < FR.length - 1) {
        const lean = rr(-0.012, 0.012)
        ibeam([12, 0, z], [12 + lean, roofY(12) - 0.68, z], 0.3, 0.28, 0.018, 0.012, M.STEEL, {
          ...o,
          hint: [1, 0, 0],
        })
        box(12, 0.02, z, 0.28, 0.02, 0.28, M.STEEL, o)
        box(12, -0.01, z, 0.45, 0.03, 0.45, M.BLOCK, { col: CONC })
        // bolted column guards, each knocked slightly out of true
        const g = { p: 1, col: [0.52, 0.36, 0.035], rough: 0.5 }
        at(
          12,
          0.62,
          z,
          rr(-0.03, 0.03),
          () => {
            box(0, 0, -0.2, 0.2, 0.6, 0.012, M.STRIPE, g)
            box(0, 0, 0.2, 0.2, 0.6, 0.012, M.STRIPE, g)
            box(-0.19, 0, 0, 0.012, 0.6, 0.2, M.STRIPE, g)
            box(0.19, 0, 0, 0.012, 0.6, 0.2, M.STRIPE, g)
          },
          rr(-0.015, 0.015),
          rr(-0.015, 0.015),
        )
      }
    })
    for (let x = 0.75; x < 24; x += 1.5) {
      if (Math.abs(x - 12) < 0.3) continue
      const y = roofY(x) - 0.1,
        d = 0.004 * rr(-1, 1),
        sg = x < 12 ? 1 : -1
      for (let k = 0; k < 6; k++) {
        const z = k * 8 + 4,
          s = rr(-0.008, 0.008)
        box(x, y + s, z, 0.035, 0.09, 4.05, M.GALV, {
          col: GALV,
          rot: [0, d, sg * pitch],
          rough: 0.5,
        })
        box(x + 0.03 * sg, y - 0.085 + s, z, 0.045, 0.006, 4.05, M.GALV, {
          col: GALV,
          rot: [0, d, sg * pitch],
          rough: 0.5,
        })
      }
    }
    for (const y of [2.25, 4.55, 6.85]) {
      for (let k = 0; k < 6; k++) {
        const z = k * 8 + 4
        if (!(y < 4 && DOCK.includes(z)))
          box(23.9, y, z, 0.1, 0.035, 3.85, M.GALV, { col: GALV, rough: 0.5 })
        box(0.1, y, z, 0.1, 0.035, 3.85, M.GALV, { col: GALV, rough: 0.5 })
      }
      box(12, y, 47.9, 11.8, 0.035, 0.1, M.GALV, { col: GALV, rough: 0.5 })
    }
    for (const x of [6, 18])
      ibeam([x, 0, 47.75], [x, roofY(x) - 0.7, 47.75], 0.3, 0.2, 0.016, 0.012, M.STEEL, {
        col: PRIMER,
        hint: [0, 0, 1],
      })
    for (const [z0, z1] of [
      [16.2, 23.8],
      [32.2, 39.8],
    ])
      for (const s of [0, 1]) {
        split(
          (a, b) => cyl(a, b, 0.012, M.STEEL, { col: PRIMER }),
          [0.3, s ? 0.4 : 6.6, z0],
          [0.3, s ? 6.6 : 0.4, z1],
          8,
        )
      }
    for (const [z0, z1] of [
      [8, 16],
      [32, 40],
    ])
      for (let i = 0; i < 3; i++) {
        const xa = 1 + i * 3.6,
          xb = xa + 3.6
        split(
          (a, b) => cyl(a, b, 0.011, M.STEEL, { col: PRIMER }),
          [xa, roofY(xa) - 0.24, z0],
          [xb, roofY(xb) - 0.24, z1],
          8,
        )
        split(
          (a, b) => cyl(a, b, 0.011, M.STEEL, { col: PRIMER }),
          [xb, roofY(xb) - 0.24, z0],
          [xa, roofY(xa) - 0.24, z1],
          8,
        )
      }

    // ---- high windows on the dock wall and gable ---------------------
    for (let k = 0; k < 6; k++) {
      const z = 4 + 8 * k
      box(23.985, 5.8, z, 0.02, 0.56, 2.12, M.GLASS, { p: G.WINDOW, col: [0.05, 0, 0], seed: R() })
      for (let i = 0; i <= 6; i++)
        box(23.95, 5.8, z - 2.1 + i * 0.7, 0.04, 0.56, 0.022, M.STEEL, { col: [0.2, 0.2, 0.19] })
      for (const y of [5.23, 5.8, 6.37])
        box(23.94, y, z, 0.05, 0.022, 2.13, M.STEEL, { col: [0.2, 0.2, 0.19] })
      rectLight(G.WINDOW, [23.88, 5.8, z], [0, 0.55, 0], [0, 0, 2.08], [-1, 0, 0], 0.05)
    }
    for (const x of [3.2, 20.8]) {
      box(x, 5.8, 47.985, 1.42, 0.56, 0.02, M.GLASS, { p: G.WINDOW, col: [0.04, 0, 0] })
      for (let i = 0; i <= 4; i++)
        box(x - 1.4 + i * 0.7, 5.8, 47.95, 0.022, 0.56, 0.04, M.STEEL, { col: [0.2, 0.2, 0.19] })
      for (const y of [5.23, 5.8, 6.37])
        box(x, y, 47.94, 1.43, 0.022, 0.05, M.STEEL, { col: [0.2, 0.2, 0.19] })
      rectLight(G.WINDOW, [x, 5.8, 47.88], [1.4, 0, 0], [0, 0.55, 0], [0, 0, -1], 0.04)
    }
    lights[G.YARD].push({
      c: [35.5, 13.6, 17],
      u: [0.22, 0, 0],
      v: [0, 0, 0],
      n: [0, 0, 0],
      Le: 1,
      type: 1,
      pw: 1,
    })

    // ---- dock doors --------------------------------------------------
    DOCK.forEach((z, i) => {
      const dk = rr(0.84, 1.05),
        dc = [0.4, 0.395, 0.36].map((c) => c * dk),
        gap = [0.022, 0.012, 0.075, 0.018][i],
        H = 3.1,
        n = 5,
        sh = H / n
      box(23.99, 1.6, z, 0.02, 1.62, DW + 0.02, M.DARK, { col: [0.012, 0.012, 0.012] })
      for (let k = 0; k < n; k++)
        box(
          23.86 + rr(-0.006, 0.006),
          gap + sh * (k + 0.5),
          z,
          0.024,
          sh / 2 - 0.004,
          DW - 0.02,
          M.DOOR,
          {
            col: dc,
            rot: [0, rr(-0.0015, 0.0015), rr(-0.007, 0.007)],
            seed: (i * 0.21 + k * 0.037) % 1,
            p: k,
          },
        )
      box(23.832, gap + sh * 3.5, z - 0.62, 0.008, 0.12, 0.3, M.GLASS, {
        p: G.OPENING,
        col: [0.16, 0, 0],
      }) // small vision panel
      box(23.86, gap * 0.5 + 0.002, z, 0.01, gap * 0.5, DW - 0.02, M.GAP, {
        p: G.OPENING,
        col: [1.6, 0, 0],
      })
      rectLight(
        G.OPENING,
        [23.845, gap * 0.5 + 0.002, z],
        [0, gap * 0.5, 0],
        [0, 0, DW - 0.03],
        [-1, 0, 0],
        1.6,
      )
      for (const s of [-1, 1]) {
        box(23.84, 1.62, z + s * (DW + 0.05), 0.07, 1.62, 0.05, M.STEEL, {
          col: [0.24, 0.24, 0.23],
        })
        cyl([23.45, 0, z + s * (DW + 0.42)], [23.45, 1.05, z + s * (DW + 0.42)], 0.075, M.STRIPE, {
          col: [0.5, 0.35, 0.035],
          p: 0,
          rough: 0.5,
        })
        cyl(
          [23.45, 1.05, z + s * (DW + 0.42)],
          [23.45, 1.09, z + s * (DW + 0.42)],
          0.06,
          M.STRIPE,
          { col: [0.5, 0.35, 0.035], p: 0 },
        )
        cyl([23.7, 3.35, z + s * (DW - 0.2)], [23.7, 3.35, z + s * (DW - 0.62)], 0.055, M.DARK, {
          col: [0.06, 0.06, 0.06],
        })
      }
      box(23.8, 3.34, z, 0.09, 0.09, DW + 0.12, M.STEEL, { col: [0.24, 0.24, 0.23] })
      cyl([23.7, 3.35, z - DW], [23.7, 3.35, z + DW], 0.018, M.GALV, { col: GALV })
      // dock leveller plate set in the slab
      box(22.55, 0.004, z, 1.2, 0.006, 1.0, M.PAINT, {
        col: [0.075, 0.073, 0.07],
        rough: 0.38,
        p: 3,
      })
      for (const s of [-1, 1])
        box(22.55, 0.005, z + s * 1.03, 1.2, 0.007, 0.035, M.STRIPE, {
          col: [0.5, 0.35, 0.035],
          p: 1,
        })
      box(23.97, 3.95, z, 0.015, 0.32, 0.32, M.SIGN, { p: i, col: [1, 1, 1] })
      box(23.75, 1.42, z + DW + 0.75, 0.07, 0.19, 0.13, M.PAINT, { col: [0.28, 0.29, 0.28] }) // operator box
      cyl([23.78, 1.6, z + DW + 0.75], [23.78, 4.5, z + DW + 0.75], 0.014, M.GALV, { col: GALV })
    })

    // ---- personnel door + exit signs ---------------------------------
    box(23.95, 1.06, 5.6, 0.04, 1.06, 0.48, M.PAINT, { col: [0.16, 0.18, 0.18], rough: 0.5 })
    box(23.92, 1.06, 5.09, 0.06, 1.1, 0.04, M.STEEL, { col: [0.2, 0.2, 0.19] })
    box(23.92, 1.06, 6.11, 0.06, 1.1, 0.04, M.STEEL, { col: [0.2, 0.2, 0.19] })
    box(12 + 3.4, 1.06, 47.9, 0.48, 1.06, 0.04, M.PAINT, { col: [0.16, 0.18, 0.18], rough: 0.5 })
    box(15.4, 2.15, 47.86, 0.56, 0.04, 0.06, M.STEEL, { col: [0.2, 0.2, 0.19] })
    box(15.4, 1.0, 47.84, 0.42, 0.025, 0.03, M.GALV, { col: GALV })
    const exitSign = (c, ax) => {
      const h = ax === 'x' ? [0.03, 0.12, 0.21] : [0.21, 0.12, 0.03],
        n = ax === 'x' ? [-1, 0, 0] : [0, 0, -1]
      box(c[0], c[1], c[2], h[0] + 0.004, h[1] + 0.02, h[2] + 0.02, M.PAINT, {
        col: [0.3, 0.3, 0.29],
      })
      box(c[0] + n[0] * 0.012, c[1], c[2] + n[2] * 0.012, ...h, M.EXIT, {
        p: G.EXIT,
        col: [0.5, 0, 0],
      })
      const o = [c[0] + n[0] * 0.055, c[1], c[2] + n[2] * 0.055]
      rectLight(G.EXIT, o, ax === 'x' ? [0, 0, 0.2] : [0.2, 0, 0], [0, 0.11, 0], n, 3.6)
    }
    exitSign([23.9, 2.5, 5.6], 'x')
    exitSign([15.4, 2.5, 47.88], 'z')
    // twin-head emergency fitting above the exit, on battery trickle
    box(23.92, 2.95, 6.4, 0.05, 0.09, 0.16, M.PAINT, { col: [0.4, 0.4, 0.37] })

    // ---- gable exhaust fans (blades are animated in the live pass) ----
    for (const x of [9.2, 14.6]) {
      const y = 5.75
      box(x, y, 47.99, 0.62, 0.62, 0.015, M.FAN, { p: G.OPENING, col: [0.06, 0, 0] })
      for (const s of [-1, 1]) {
        box(x + s * 0.68, y, 47.9, 0.07, 0.75, 0.12, M.GALV, { col: GALV })
        box(x, y + s * 0.68, 47.9, 0.75, 0.07, 0.12, M.GALV, { col: GALV })
      }
      for (let k = -2; k <= 2; k++)
        box(x + k * 0.22, y, 47.8, 0.006, 0.64, 0.006, M.GALV, { col: GALV })
      rectLight(G.OPENING, [x, y, 47.93], [0.5, 0, 0], [0, 0.5, 0], [0, 0, -1], 0.09)
    }
    // hub of the ceiling fan (blades animated)
    cyl([FANC[0], FANC[1] + 0.12, FANC[2]], [FANC[0], roofY(12) - 0.2, FANC[2]], 0.03, M.STEEL, {
      col: [0.3, 0.3, 0.29],
    })
    cyl([FANC[0], FANC[1] - 0.02, FANC[2]], [FANC[0], FANC[1] + 0.3, FANC[2]], 0.17, M.PAINT, {
      col: [0.32, 0.32, 0.3],
    })
    cyl([FANC[0], FANC[1] - 0.1, FANC[2]], [FANC[0], FANC[1] - 0.02, FANC[2]], 0.26, M.PAINT, {
      col: [0.22, 0.22, 0.21],
    })
    bar([12, roofY(12) - 0.5, 16], [12, roofY(12) - 0.5, 24], 0.1, 0.1, M.STEEL, { col: PRIMER })

    // ---- light fittings: a 2 x 6 grid, only three still switched on --
    FIX.forEach((f) => {
      const g = f.g,
        on = g >= 0,
        y = f.y
      at(
        f.x,
        y,
        f.z,
        f.r,
        () => {
          box(0, 0.06, 0, 0.64, 0.035, 0.07, M.PAINT, { col: [0.5, 0.5, 0.47] })
          box(0, 0.03, 0.15, 0.63, 0.005, 0.1, M.PAINT, {
            col: [0.55, 0.55, 0.52],
            rot: [0.32, 0, 0],
          })
          box(0, 0.03, -0.15, 0.63, 0.005, 0.1, M.PAINT, {
            col: [0.55, 0.55, 0.52],
            rot: [-0.32, 0, 0],
          })
          for (const s of [-1, 1])
            box(s * 0.625, -0.005, 0, 0.012, 0.045, 0.13, M.PAINT, { col: [0.45, 0.45, 0.42] })
          for (const s of [-1, 1])
            cyl([-0.61, -0.04, s * 0.085], [0.61, -0.04, s * 0.085], 0.02, M.LENS, {
              p: on ? g : -1,
              col: [on ? f.Le : 0, 0, 0],
            })
        },
        f.tx,
        f.tz,
      )
      for (const s of [-1, 1])
        cyl(
          [f.x + s * 0.55 * Math.cos(f.r), y + 0.12, f.z - s * 0.55 * Math.sin(f.r)],
          [f.x + s * 0.5 * Math.cos(f.r), roofY(f.x) - 0.18, f.z - s * 0.5 * Math.sin(f.r)],
          0.006,
          M.GALV,
          { col: GALV },
        )
      sag(
        [f.x + 0.1, y + 0.12, f.z],
        [f.x + 0.45, roofY(f.x) - 0.2, f.z + 0.3],
        -0.1,
        3,
        0.007,
        M.RUBBER,
        { col: [0.05, 0.05, 0.05] },
      )
      if (on) {
        const u = [0.6 * Math.cos(f.r), 0, -0.6 * Math.sin(f.r)],
          v = [0.17 * Math.sin(f.r), 0, 0.17 * Math.cos(f.r)]
        rectLight(g, [f.x, y - 0.075, f.z], u, v, [0, -1, 0], f.Le, 2)
        rectLight(g, [f.x, y + 0.13, f.z], u, v, [0, 1, 0], f.Le * 0.11)
      }
    })
    // lighting conduit
    for (const x of [6.5, 18.45])
      for (let k = 0; k < 6; k++)
        cyl(
          [x, roofY(x) - 0.26, k * 8 + 0.3],
          [x, roofY(x) - 0.26 - rr(0, 0.02), k * 8 + 8.3],
          0.014,
          M.GALV,
          { col: GALV },
        )

    // ---- sprinkler pipework ------------------------------------------
    const RED = { col: [0.2, 0.045, 0.032], rough: 0.45 }
    cyl([9.1, 7.38, 0.4], [9.1, 7.38, 47.6], 0.06, M.PAINT, RED)
    for (let z = 3; z < 48; z += 4) {
      cyl([1.2, 7.32, z], [22.6, 7.32, z], 0.022, M.PAINT, RED)
      cyl([9.1, 7.32, z - 0.05], [9.1, 7.32, z + 0.05], 0.08, M.PAINT, RED)
      for (let x = 2.4; x < 22; x += 3.6) {
        cyl([x, 7.16, z], [x, 7.32, z], 0.012, M.PAINT, RED)
        cyl([x, 7.13, z], [x, 7.14, z], 0.035, M.GALV, { col: GALV })
      }
    }
    for (let z = 0.5; z < 48; z += 8)
      cyl([9.1, 7.4, z + 3.5], [9.1, 8.3, z + 3.5], 0.008, M.GALV, { col: GALV })

    // ---- spiral duct on the dock side --------------------------------
    {
      const x = 20.9,
        y = 6.72
      const D = { col: [0.44, 0.45, 0.45], rough: 0.42, p: 1 }
      for (let k = 0; k < 11; k++) {
        const z = 3 + k * 4,
          r = 0.36,
          jy = rr(-0.012, 0.012)
        cyl([x, y + jy, z], [x, y + jy, z + 3.98], r, M.GALV, { ...D, seed: R() })
        cyl([x, y + jy, z - 0.03], [x, y + jy, z + 0.05], r + 0.018, M.GALV, D)
        cyl([x - 0.38, y, z + 2], [x - 0.38, roofY(x) - 0.2, z + 2], 0.006, M.GALV, { col: GALV })
        cyl([x + 0.38, y, z + 2], [x + 0.38, roofY(x) - 0.2, z + 2], 0.006, M.GALV, { col: GALV })
        cyl([x, y, z + 1.98], [x, y, z + 2.02], r + 0.012, M.GALV, D)
        if (k % 2)
          box(x - 0.34, y - 0.12, z + 1, 0.04, 0.1, 0.32, M.DARK, {
            col: [0.08, 0.08, 0.08],
            rot: [0, 0, 0.35],
          })
      }
      cyl([x, y, 3], [x, y, 1.4], 0.36, M.GALV, D)
    }

    // ---- left wall: panels, conduit, battery charger ------------------
    const PG = [0.26, 0.275, 0.27]
    const panel = (z, y, hz, hy, d, c = PG) => {
      box(d, y, z, d, hy, hz, M.PAINT, { col: c, p: 2, rough: 0.5 })
      box(2 * d + 0.006, y, z, 0.006, hy - 0.03, hz - 0.03, M.PAINT, {
        col: c.map((v) => v * 1.07),
        p: 2,
        rough: 0.5,
      })
      box(2 * d + 0.02, y, z + hz - 0.08, 0.012, 0.045, 0.012, M.DARK, { col: [0.03, 0.03, 0.03] })
    }
    panel(14.2, 1.65, 0.38, 0.62, 0.12)
    panel(15.2, 1.7, 0.27, 0.42, 0.1)
    panel(13.2, 1.5, 0.2, 0.3, 0.08)
    panel(15.85, 1.75, 0.16, 0.24, 0.08)
    for (const [z, y] of [
      [14.05, 2.27],
      [14.2, 2.27],
      [14.35, 2.27],
      [15.2, 2.12],
      [13.2, 1.8],
      [15.85, 1.99],
    ])
      cyl([0.12, y, z], [0.12, 7.2, z], 0.021, M.GALV, { col: GALV })
    box(0.246, 1.86, 14.2, 0.004, 0.09, 0.13, M.SIGN, { p: 6, col: [1, 1, 1] })
    box(0.216, 1.86, 15.2, 0.004, 0.06, 0.09, M.SIGN, { p: 6, col: [1, 1, 1] })
    cyl([0.13, 5.35, 0.6], [0.13, 5.35, 47], 0.02, M.GALV, { col: GALV })
    cyl([0.13, 5.42, 0.6], [0.13, 5.42, 47], 0.014, M.GALV, { col: GALV })
    for (let z = 4; z < 47; z += 4) box(0.1, 5.38, z, 0.06, 0.08, 0.05, M.PAINT, { col: PG })
    // charger
    box(0.33, 1.0, 10.2, 0.2, 0.42, 0.3, M.PAINT, { col: [0.1, 0.14, 0.16], rough: 0.45, p: 2 })
    box(0.33, 0.3, 10.2, 0.18, 0.3, 0.26, M.STEEL, { col: [0.1, 0.1, 0.1] })
    box(0.535, 1.2, 10.2, 0.006, 0.12, 0.2, M.DARK, { col: [0.03, 0.035, 0.035] })
    box(0.548, 1.2, 10.34, 0.01, 0.02, 0.02, M.LED, { p: G.STATUS, col: [1.3, 0, 0] })
    rectLight(G.STATUS, [0.57, 1.2, 10.34], [0, 0.02, 0], [0, 0, 0.02], [1, 0, 0], 260)
    sag([0.5, 0.75, 10.1], [1.75, 1.05, 11.0], 0.55, 7, 0.02, M.RUBBER, { col: [0.02, 0.02, 0.02] })
    box(0.03, 2.2, 10.2, 0.012, 0.16, 0.24, M.SIGN, { p: 7, col: [1, 1, 1] })
    box(0.03, 2.1, 18.6, 0.012, 0.24, 0.17, M.SIGN, { p: 5, col: [1, 1, 1] })
    box(0.03, 1.75, 19.6, 0.012, 0.3, 0.45, M.SIGN, { p: 10, col: [1, 1, 1] })
    // extinguishers on two columns
    for (const z of [16, 32]) {
      cyl([11.72, 0.95, z - 0.02], [11.72, 1.38, z - 0.02], 0.075, M.PAINT, {
        col: [0.3, 0.025, 0.02],
        rough: 0.3,
      })
      cyl([11.72, 1.38, z - 0.02], [11.72, 1.48, z - 0.02], 0.03, M.DARK, {
        col: [0.03, 0.03, 0.03],
      })
      box(11.835, 2.15, z, 0.008, 0.16, 0.11, M.SIGN, { p: 8, col: [1, 1, 1] })
    }
    FR.forEach((z, i) => {
      if (i > 0 && i < 6)
        box(12, 3.05, z - 0.158, 0.13, 0.13, 0.006, M.SIGN, { p: 9, col: [1, 1, 1] })
    })

    // ---- pallet racking ----------------------------------------------
    const UP = [0.045, 0.085, 0.13],
      BM = [0.42, 0.13, 0.025]
    function pallet(x, y, z, ry, old) {
      const c = [0.3, 0.215, 0.13].map((v) => v * (old || rr(0.55, 1.05)))
      at(x, y, z, ry, () => {
        for (let i = 0; i < 6; i++)
          box(-0.5 + i * 0.2, 0.133, 0, rr(0.045, 0.055), 0.009, 0.6, M.WOOD, {
            col: c.map((v) => v * rr(0.85, 1.15)),
          })
        for (const s of [-1, 0, 1])
          box(0, 0.075, s * 0.55, 0.54, 0.048, 0.022, M.WOOD, { col: c, p: 1 })
        for (const s of [-1, 0, 1]) box(s * 0.47, 0.012, 0, 0.05, 0.01, 0.6, M.WOOD, { col: c })
      })
    }
    function cartons(x, y, z, ry) {
      const kind = R(),
        kraft = [0.31, 0.215, 0.125].map((v) => v * rr(0.75, 1.1))
      at(x, y + 0.145, z, ry, () => {
        if (kind < 0.2) {
          const h = rr(0.45, 0.78)
          box(0, h, 0, 0.52, h, 0.56, M.WRAP, { col: [0.3, 0.29, 0.265], rough: 0.24 })
          return
        }
        if (kind < 0.3) {
          for (const a of [-1, 1])
            for (const b of [-1, 1])
              cyl([a * 0.27, 0, b * 0.28], [a * 0.27, 0.88, b * 0.28], 0.26, M.PAINT, {
                col: [0.03, 0.05, 0.09],
                rough: 0.35,
              })
          return
        }
        const nx = R() < 0.5 ? 2 : 3,
          nz = 2,
          bh = rr(0.24, 0.4),
          ny = 1 + Math.floor(R() * Math.min(3.4, 1.35 / bh)),
          wx = 1.06 / nx,
          wz = 1.12 / nz
        for (let k = 0; k < ny; k++)
          for (let i = 0; i < nx; i++)
            for (let j = 0; j < nz; j++) {
              if (k === ny - 1 && R() < 0.28) continue
              box(
                (i + 0.5) * wx - 0.53 + rr(-0.012, 0.012),
                (k + 0.5) * bh,
                (j + 0.5) * wz - 0.56 + rr(-0.012, 0.012),
                wx / 2 - 0.007,
                bh / 2 - 0.002,
                wz / 2 - 0.007,
                M.CARD,
                { col: kraft.map((v) => v * rr(0.9, 1.1)), rot: [0, rr(-0.03, 0.03), 0] },
              )
            }
      })
    }
    function rack(x0, z, n, h, fill) {
      const bw = 2.75,
        d = 1.05,
        lv = [0.13, 1.95, 3.7]
      for (let i = 0; i <= n; i++) {
        const x = x0 + i * bw,
          tw = rr(-0.004, 0.004)
        for (const s of [0, 1]) {
          box(x + tw, h / 2, z + s * d, 0.045, h / 2, 0.035, M.PAINT, {
            col: UP,
            p: 4,
            rough: 0.45,
            rot: [rr(-0.003, 0.003), 0, rr(-0.003, 0.003)],
          })
          box(x, 0.006, z + s * d, 0.075, 0.006, 0.065, M.STEEL, { col: [0.1, 0.1, 0.1] })
        }
        for (let y = 0.25, k = 0; y + 0.9 < h; y += 0.9, k++) {
          bar([x, y, z], [x, y, z + d], 0.03, 0.03, M.PAINT, { col: UP })
          bar(
            [x, y + (k % 2 ? 0 : 0.9), z],
            [x, y + (k % 2 ? 0.9 : 0), z + d],
            0.03,
            0.03,
            M.PAINT,
            { col: UP },
          )
        }
        if (i === n || i === 0)
          box(x, 0.2, z - 0.09, 0.07, 0.2, 0.035, M.STRIPE, { col: [0.5, 0.35, 0.035], p: 0 })
      }
      for (let i = 0; i < n; i++)
        for (let l = 0; l < 3; l++) {
          const x = x0 + (i + 0.5) * bw,
            y = lv[l]
          if (l > 0) {
            const dip = rr(-0.006, 0.0)
            for (const s of [0, 1])
              box(x, y - 0.06 + dip, z + s * d, bw / 2 - 0.05, 0.055, 0.025, M.PAINT, {
                col: BM.map((v) => v * rr(0.85, 1.05)),
                p: 4,
                rough: 0.45,
              })
            for (let q = 0; q < 4; q++)
              box(x - bw / 2 + 0.4 + q * 0.65, y - 0.012, z + d / 2, 0.03, 0.012, d / 2, M.GALV, {
                col: GALV,
              })
            box(x - bw / 2 + 0.3, y - 0.06, z - 0.027, 0.09, 0.04, 0.002, M.SIGN, {
              p: 11,
              col: [1, 1, 1],
            })
          }
          for (const s of [-1, 1])
            if (R() < (l ? fill : 0.9)) {
              const px = x + s * 0.63 + rr(-0.05, 0.05),
                py = l ? y : 0.0,
                pz = z + d / 2 + rr(-0.05, 0.05),
                ry = rr(-0.035, 0.035)
              pallet(px, py, pz, ry)
              if (R() < 0.86) cartons(px, py, pz, ry)
            }
        }
    }
    rack(0.95, 21.5, 3, 5.2, 0.62)
    rack(0.95, 29.6, 3, 5.2, 0.55)
    rack(0.95, 30.85, 3, 5.2, 0.5)
    rack(0.95, 39.0, 3, 5.2, 0.5)

    // ---- a few things left on the floor ------------------------------
    for (let i = 0; i < 9; i++)
      pallet(
        1.9 + rr(-0.04, 0.04),
        i * 0.144,
        18.9 + rr(-0.05, 0.05),
        rr(-0.05, 0.05),
        rr(0.6, 0.95),
      )
    for (let i = 0; i < 3; i++)
      pallet(
        22.2 + rr(-0.05, 0.05),
        i * 0.144,
        24.1 + rr(-0.05, 0.05),
        1.57 + rr(-0.06, 0.06),
        rr(0.6, 0.95),
      )
    pallet(WRAP[0], 0, WRAP[2], 0.14, 0.8)
    at(WRAP[0], 0.145, WRAP[2], 0.14, () => {
      const hs = [0.31, 0.29, 0.33]
      let y = 0
      hs.forEach((h, k) => {
        for (const i of [-1, 1])
          for (const j of [-1, 1]) {
            if (k === 2 && i > 0 && j < 0) continue
            box(
              i * 0.262 + rr(-0.018, 0.018),
              y + h / 2,
              j * 0.282 + rr(-0.018, 0.018),
              0.256,
              h / 2 - 0.003,
              0.276,
              k === 2 && i < 0 ? M.CARD : M.WRAP,
              {
                col: [0.3, 0.265, 0.21].map((v) => v * rr(0.62, 1.12)),
                rough: 0.24,
                rot: [0, rr(-0.03, 0.03), 0],
              },
            )
          }
        y += h
      })
    })
    // hand pallet truck
    at(9.6, 0, 18.2, 2.5, () => {
      const c = { col: [0.3, 0.045, 0.03], rough: 0.4, p: 4 }
      for (const s of [-1, 1]) {
        box(s * 0.19, 0.075, 0.62, 0.08, 0.03, 0.58, M.PAINT, c)
        cyl([s * 0.19 - 0.06, 0.04, 1.12], [s * 0.19 + 0.06, 0.04, 1.12], 0.04, M.RUBBER, {
          col: [0.06, 0.05, 0.04],
        })
      }
      box(0, 0.2, -0.02, 0.26, 0.16, 0.07, M.PAINT, c)
      cyl([-0.09, 0.09, -0.13], [0.09, 0.09, -0.13], 0.09, M.RUBBER, { col: [0.03, 0.03, 0.03] })
      cyl([0, 0.3, -0.1], [0, 1.12, -0.42], 0.018, M.PAINT, c)
      cyl([-0.13, 1.15, -0.44], [0.13, 1.15, -0.44], 0.017, M.RUBBER, { col: [0.02, 0.02, 0.02] })
    })
    // bin and broom by the panels
    cyl([0.75, 0, 17.2], [0.75, 0.85, 17.2], 0.28, M.PAINT, { col: [0.12, 0.13, 0.13], rough: 0.6 })
    cyl([0.4, 0.02, 17.75], [0.24, 1.55, 17.7], 0.013, M.WOOD, { col: [0.3, 0.22, 0.13] })
    // one traffic cone
    at(20.3, 0, 16.1, 0.3, () => {
      box(0, 0.015, 0, 0.18, 0.015, 0.18, M.RUBBER, { col: [0.03, 0.03, 0.03] })
      for (let k = 0; k < 7; k++) {
        const r = 0.13 - 0.016 * k
        cyl([0, 0.03 + k * 0.095, 0], [0, 0.03 + (k + 1) * 0.095, 0], r, M.PAINT, {
          col: k === 3 || k === 4 ? [0.5, 0.5, 0.47] : [0.5, 0.095, 0.02],
          rough: 0.5,
        })
      }
    })

    // ---- counterbalance forklift, parked on charge -------------------
    at(2.35, 0, 12.35, 2.72, () => {
      const Y = { col: [0.5, 0.27, 0.022], rough: 0.36, p: 4 },
        K = { col: [0.035, 0.035, 0.036], rough: 0.5 },
        S = { col: [0.06, 0.06, 0.06], rough: 0.42, p: 4 }
      box(0, 0.52, -0.05, 0.5, 0.22, 0.82, M.PAINT, Y)
      box(0, 0.78, -0.42, 0.5, 0.14, 0.62, M.PAINT, Y)
      box(0, 0.66, -1.06, 0.52, 0.36, 0.24, M.PAINT, { ...Y, col: [0.42, 0.225, 0.02] })
      cyl([-0.36, 0.34, -1.2], [-0.36, 1.0, -1.2], 0.17, M.PAINT, Y)
      cyl([0.36, 0.34, -1.2], [0.36, 1.0, -1.2], 0.17, M.PAINT, Y)
      box(0, 0.67, -1.23, 0.36, 0.33, 0.14, M.PAINT, Y)
      box(0, 1.0, -0.48, 0.43, 0.09, 0.48, M.DARK, { col: [0.05, 0.05, 0.05] })
      box(0, 1.15, -0.42, 0.25, 0.055, 0.25, M.RUBBER, K)
      box(0, 1.4, -0.72, 0.24, 0.25, 0.055, M.RUBBER, { ...K, rot: [-0.16, 0, 0] })
      box(0, 0.9, 0.56, 0.45, 0.24, 0.05, M.PAINT, { ...Y, rot: [-0.2, 0, 0] })
      box(0, 0.72, 0.25, 0.48, 0.015, 0.32, M.RUBBER, K)
      cyl([0, 0.95, 0.52], [0, 1.24, 0.3], 0.03, M.DARK, { col: [0.03, 0.03, 0.03] })
      cyl([0, 1.235, 0.305], [0, 1.26, 0.285], 0.175, M.RUBBER, K)
      for (const s of [-1, 1]) {
        bar([s * 0.45, 0.95, 0.6], [s * 0.42, 2.08, 0.22], 0.055, 0.07, M.PAINT, S)
        bar([s * 0.45, 0.9, -0.95], [s * 0.42, 2.08, -0.78], 0.055, 0.06, M.PAINT, S)
        bar([s * 0.42, 2.1, 0.26], [s * 0.42, 2.1, -0.82], 0.05, 0.05, M.PAINT, S)
        box(s * 0.33, 1.09, 0.86, 0.045, 1.02, 0.075, M.PAINT, { ...S, rot: [-0.03, 0, 0] })
        box(s * 0.245, 1.12, 0.9, 0.035, 1.0, 0.06, M.PAINT, { ...S, rot: [-0.03, 0, 0] })
        cyl([s * 0.16, 0.25, 0.86], [s * 0.16, 1.9, 0.82], 0.032, M.GALV, {
          col: [0.3, 0.3, 0.3],
          rough: 0.3,
        })
        cyl([s * 0.62, 0.33, 0.5], [s * 0.42, 0.33, 0.5], 0.33, M.RUBBER, {
          col: [0.022, 0.022, 0.022],
        })
        cyl([s * 0.63, 0.33, 0.5], [s * 0.6, 0.33, 0.5], 0.17, M.PAINT, { col: [0.4, 0.38, 0.3] })
        cyl([s * 0.56, 0.25, -0.82], [s * 0.38, 0.25, -0.82], 0.25, M.RUBBER, {
          col: [0.022, 0.022, 0.022],
        })
        cyl([s * 0.57, 0.25, -0.82], [s * 0.54, 0.25, -0.82], 0.12, M.PAINT, {
          col: [0.4, 0.38, 0.3],
        })
        box(s * 0.24, 0.05, 1.6, 0.055, 0.018, 0.56, M.PAINT, {
          col: [0.09, 0.085, 0.08],
          rough: 0.32,
        })
        box(s * 0.24, 0.33, 1.05, 0.055, 0.3, 0.022, M.PAINT, {
          col: [0.09, 0.085, 0.08],
          rough: 0.35,
        })
        cyl([s * 0.36, 1.98, 0.34], [s * 0.36, 1.98, 0.4], 0.06, M.PAINT, {
          col: [0.5, 0.5, 0.48],
          rough: 0.2,
        })
      }
      for (let i = 0; i < 7; i++) box(0, 2.11, 0.2 - i * 0.165, 0.42, 0.014, 0.022, M.PAINT, S)
      for (const y of [0.14, 0.55, 0.62]) box(0, y, 1.0, 0.46, 0.045, 0.022, M.PAINT, S)
      box(0, 2.06, 0.86, 0.37, 0.045, 0.05, M.PAINT, S)
      box(0, 1.2, 0.84, 0.3, 0.03, 0.03, M.PAINT, S)
      for (let i = -3; i <= 3; i++) box(i * 0.14, 0.9, 1.0, 0.013, 0.3, 0.013, M.PAINT, S)
      box(0, 1.2, 1.0, 0.45, 0.02, 0.016, M.PAINT, S)
      cyl([0.3, 2.13, -0.7], [0.3, 2.24, -0.7], 0.045, M.PAINT, {
        col: [0.45, 0.17, 0.02],
        rough: 0.25,
      })
    })

    // ---- close to the lens: bracket, junction box and conduit ---------
    cyl([0.13, 5.0, 4.4], [0.13, 7.4, 4.4], 0.03, M.GALV, { col: GALV })
    cyl([0.13, 5.0, 4.62], [0.13, 7.4, 4.62], 0.02, M.GALV, { col: GALV })
    box(0.14, 5.15, 4.5, 0.1, 0.16, 0.2, M.PAINT, { col: PG, p: 2 })

    return { prims, lights }
  }
  const FANC = [12, 5.95, 20],
    WRAP = [18.6, 0, 20.6]
  const FIX = (() => {
    const r = rngFrom(99),
      o = []
    for (const x of [6, 18])
      for (const [i, z] of [4.8, 13.1, 20.7, 29, 35.1, 44].entries())
        o.push({
          i,
          x: x + (r() - 0.5) * 0.1,
          z: z + (r() - 0.5) * 0.2,
          y: 6.95 + (r() - 0.5) * 0.05,
          r: (r() - 0.5) * 0.06,
          tx: (r() - 0.5) * 0.03,
          tz: (r() - 0.5) * 0.03,
          g: -1,
          Le: 0,
        })
    const on = (x, i, g, Le) => {
      const f = o.find((f) => Math.abs(f.x - x) < 1 && f.i === i)
      f.g = g
      f.Le = Le
    }
    on(18, 1, G.NEAR, 190)
    on(6, 4, G.MID, 200)
    on(18, 4, G.FLICK, 165)
    return o
  })()

  /* ------------------------------------------------------------------ *
   *  2. BOUNDING VOLUME HIERARCHY (binned SAH), child bounds in parent
   * ------------------------------------------------------------------ */
  function buildBVH(prims) {
    const n = prims.length,
      idx = Array.from({ length: n }, (_, i) => i),
      cen = prims.map((p) => [0, 1, 2].map((k) => (p.mn[k] + p.mx[k]) / 2))
    const bounds = (a, b) => {
      const mn = [1e9, 1e9, 1e9],
        mx = [-1e9, -1e9, -1e9]
      for (let i = a; i < b; i++) {
        const p = prims[idx[i]]
        for (let k = 0; k < 3; k++) {
          if (p.mn[k] < mn[k]) mn[k] = p.mn[k]
          if (p.mx[k] > mx[k]) mx[k] = p.mx[k]
        }
      }
      return { mn, mx }
    }
    const area = (b) => {
      const x = b.mx[0] - b.mn[0],
        y = b.mx[1] - b.mn[1],
        z = b.mx[2] - b.mn[2]
      return x < 0 ? 0 : x * y + y * z + z * x
    }
    const grow = (b, p) => {
      for (let k = 0; k < 3; k++) {
        if (p.mn[k] < b.mn[k]) b.mn[k] = p.mn[k]
        if (p.mx[k] > b.mx[k]) b.mx[k] = p.mx[k]
      }
    }
    const empty = () => ({ mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] })
    function rec(a, b) {
      const bb = bounds(a, b),
        cnt = b - a,
        node = { ...bb }
      if (cnt <= 2) return { ...node, first: a, count: cnt }
      let best = 1e30,
        ax = -1,
        sp = 0
      const NB = 16
      for (let k = 0; k < 3; k++) {
        let lo = 1e9,
          hi = -1e9
        for (let i = a; i < b; i++) {
          const c = cen[idx[i]][k]
          lo = Math.min(lo, c)
          hi = Math.max(hi, c)
        }
        if (hi - lo < 1e-5) continue
        const bins = Array.from({ length: NB }, () => ({ b: empty(), n: 0 }))
        for (let i = a; i < b; i++) {
          const j = Math.min(NB - 1, Math.floor(((cen[idx[i]][k] - lo) / (hi - lo)) * NB))
          bins[j].n++
          grow(bins[j].b, prims[idx[i]])
        }
        const L = [],
          Rr = []
        let q = empty(),
          c = 0
        for (let j = 0; j < NB - 1; j++) {
          grow(q, bins[j].b)
          c += bins[j].n
          L.push(c * area(q))
        }
        q = empty()
        c = 0
        for (let j = NB - 1; j > 0; j--) {
          grow(q, bins[j].b)
          c += bins[j].n
          Rr[j - 1] = c * area(q)
        }
        for (let j = 0; j < NB - 1; j++) {
          const s = L[j] + Rr[j]
          if (s < best) {
            best = s
            ax = k
            sp = lo + ((j + 1) / NB) * (hi - lo)
          }
        }
      }
      let mid = a
      if (ax >= 0) {
        let i = a,
          j = b - 1
        while (i <= j) {
          if (cen[idx[i]][ax] < sp) i++
          else {
            const t = idx[i]
            idx[i] = idx[j]
            idx[j] = t
            j--
          }
        }
        mid = i
      }
      if (mid <= a || mid >= b) mid = (a + b) >> 1
      return { ...node, l: rec(a, mid), r: rec(mid, b) }
    }
    const root = rec(0, n),
      out = []
    let count = 0
    ;(function flat(nd) {
      const me = count++
      nd.id = me
      out[me] = nd
      if (!nd.l.count) flat(nd.l)
      if (!nd.r.count) flat(nd.r)
    })(root)
    const rows = Math.ceil((count * 4) / 1024),
      data = new Float32Array(1024 * Math.max(1, rows) * 4)
    out.forEach((nd, i) => {
      ;[nd.l, nd.r].forEach((c, j) => {
        const o = (i * 4 + j * 2) * 4
        data.set([...c.mn, c.count ? c.first : c.id * 4, ...c.mx, c.count || 0], o)
      })
    })
    return { data, rows: Math.max(1, rows), order: idx, nodes: count }
  }
  /* ------------------------------------------------------------------ *
   *  3. PROCEDURAL TEXTURES (all drawn at start-up)
   * ------------------------------------------------------------------ */
  function makeNoise() {
    // R fbm, G streaky/ridged fbm, B white noise, A second fbm - tileable
    const N = 512,
      out = new Uint8Array(N * N * 4),
      R = rngFrom(4242)
    function fbm(base, oct, ridge) {
      const a = new Float32Array(N * N)
      let amp = 1
      for (let o = 0; o < oct; o++) {
        const f = base << o,
          g = new Float32Array(f * f)
        for (let i = 0; i < g.length; i++) g[i] = R()
        for (let y = 0; y < N; y++) {
          const v = (y * f) / N,
            y0 = v | 0,
            fy = v - y0,
            sy = fy * fy * (3 - 2 * fy),
            r0 = y0 * f,
            r1 = ((y0 + 1) % f) * f
          for (let x = 0; x < N; x++) {
            const u = (x * f) / N,
              x0 = u | 0,
              fx = u - x0,
              sx = fx * fx * (3 - 2 * fx),
              x1 = (x0 + 1) % f
            let q =
              (g[r0 + x0] * (1 - sx) + g[r0 + x1] * sx) * (1 - sy) +
              (g[r1 + x0] * (1 - sx) + g[r1 + x1] * sx) * sy
            if (ridge) q = 1 - Math.abs(q * 2 - 1)
            a[y * N + x] += q * amp
          }
        }
        amp *= 0.55
      }
      let lo = 1e9,
        hi = -1e9
      for (const v of a) {
        if (v < lo) lo = v
        if (v > hi) hi = v
      }
      for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) / (hi - lo)
      return a
    }
    const r = fbm(4, 7),
      g = fbm(6, 6, true),
      a = fbm(5, 6)
    for (let i = 0; i < N * N; i++) {
      out[i * 4] = r[i] * 255
      out[i * 4 + 1] = g[i] * 255
      out[i * 4 + 2] = R() * 255
      out[i * 4 + 3] = a[i] * 255
    }
    return { N, data: out }
  }

  function makeFloor() {
    const W = 2048,
      H = 4096,
      S = W / WX,
      R = rngFrom(815),
      rr = (a, b) => a + (b - a) * R()
    const mk = () => {
      const c = document.createElement('canvas')
      c.width = W
      c.height = H
      return [c, c.getContext('2d')]
    }
    const [ca, a] = mk(),
      [cb, b] = mk()
    const gray = (v, al) => `rgba(${v | 0},${v | 0},${v | 0},${al})`
    a.fillStyle = 'rgb(128,128,128)'
    a.fillRect(0, 0, W, H)
    b.fillStyle = '#000'
    b.fillRect(0, 0, W, H)
    b.globalCompositeOperation = 'lighter'
    // individual pours
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 12; j++) {
        a.fillStyle = gray(R() < 0.5 ? 70 : 190, rr(0.02, 0.17))
        a.fillRect(i * 4 * S, j * 4 * S, 4 * S, 4 * S)
      }
    const blot = (x, y, r, v, al) => {
      const n = (5 + R() * 6) | 0
      for (let i = 0; i < n; i++) {
        const px = x + rr(-0.6, 0.6) * r,
          py = y + rr(-0.6, 0.6) * r,
          q = r * rr(0.35, 0.9),
          g = a.createRadialGradient(px, py, q * 0.15, px, py, q)
        g.addColorStop(0, gray(v, al))
        g.addColorStop(rr(0.5, 0.85), gray(v, al * 0.7))
        g.addColorStop(1, gray(v, 0))
        a.fillStyle = g
        a.fillRect(px - q, py - q, q * 2, q * 2)
      }
    }
    for (let i = 0; i < 260; i++)
      blot(
        rr(0, W),
        rr(0, H),
        rr(0.2, 1.9) * S,
        R() < 0.72 ? rr(20, 70) : rr(170, 225),
        rr(0.02, 0.09),
      )
    // drying rings from old spills
    for (let i = 0; i < 34; i++) {
      const x = rr(0, W),
        y = rr(0, H),
        r = rr(0.25, 1.2) * S
      a.beginPath()
      for (let k = 0; k <= 40; k++) {
        const t = (k / 40) * 6.2832,
          q = r * (1 + 0.12 * Math.sin(t * 3 + i) + 0.07 * Math.sin(t * 5 + i * 2))
        a.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q * 0.8)
      }
      a.closePath()
      a.fillStyle = gray(60, rr(0.03, 0.09))
      a.fill()
      a.lineWidth = rr(2, 6)
      a.strokeStyle = gray(40, rr(0.08, 0.2))
      a.stroke()
    }
    // repairs
    for (const [x, z, w, h, v] of [
      [13.4, 7.2, 1.7, 1.1, 205],
      [5.6, 16.3, 1.2, 2.2, 60],
      [17.1, 25.5, 2.4, 1.3, 195],
      [9.7, 12.7, 0.9, 0.9, 190],
      [15.0, 17.8, 1.3, 0.7, 70],
    ]) {
      a.fillStyle = gray(v, 0.2)
      a.fillRect(x * S, z * S, w * S, h * S)
      a.strokeStyle = gray(20, 0.45)
      a.lineWidth = 2.5
      a.strokeRect(x * S, z * S, w * S, h * S)
    }
    // tyre marks: paired tracks with uneven pressure
    const track = (p, al, gap = 0.95, w = 0.15) => {
      for (const s of [-0.5, 0.5])
        for (let pass = 0; pass < 3; pass++) {
          const N = 60
          for (let i = 0; i < N; i++) {
            if (R() < 0.25) continue
            const q = (t) => {
              const u = 1 - t
              const X =
                  u * u * u * p[0] + 3 * u * u * t * p[2] + 3 * u * t * t * p[4] + t * t * t * p[6],
                Y =
                  u * u * u * p[1] + 3 * u * u * t * p[3] + 3 * u * t * t * p[5] + t * t * t * p[7]
              return [X, Y]
            }
            const [x0, y0] = q(i / N),
              [x1, y1] = q((i + 1.08) / N),
              l = Math.hypot(x1 - x0, y1 - y0) || 1,
              nx = -(y1 - y0) / l,
              ny = (x1 - x0) / l,
              o = s * gap + rr(-0.012, 0.012)
            a.strokeStyle = gray(12, al * rr(0.25, 1))
            a.lineWidth = w * S * rr(0.5, 1)
            a.beginPath()
            a.moveTo((x0 + nx * o) * S, (y0 + ny * o) * S)
            a.lineTo((x1 + nx * o) * S, (y1 + ny * o) * S)
            a.stroke()
            if (pass === 0) {
              b.strokeStyle = `rgba(0,0,255,${al * 0.5})`
              b.lineWidth = w * S * 1.6
              b.beginPath()
              b.moveTo((x0 + nx * o) * S, (y0 + ny * o) * S)
              b.lineTo((x1 + nx * o) * S, (y1 + ny * o) * S)
              b.stroke()
            }
          }
        }
    }
    for (const z of [12, 20, 28, 36])
      for (let k = 0; k < 5; k++)
        track(
          [
            22.8,
            z + rr(-0.5, 0.5),
            rr(18, 20),
            z + rr(-0.6, 0.6),
            rr(14.5, 17),
            z + rr(-3, 3),
            rr(14.4, 16.6),
            z + rr(-9, 9),
          ],
          rr(0.05, 0.15),
        )
    for (let k = 0; k < 9; k++) {
      const x = rr(14, 17)
      track(
        [x, rr(1, 8), x + rr(-1, 1), 16, x + rr(-1, 1), 30, x + rr(-1.4, 1.4), rr(38, 47)],
        rr(0.04, 0.11),
      )
    }
    for (let k = 0; k < 6; k++)
      track(
        [15.5, rr(8, 17), 12.5 + rr(-1, 1), rr(14, 18), 9, rr(15, 19), 3 + rr(-1, 1), rr(16, 19)],
        rr(0.04, 0.1),
      )
    for (let k = 0; k < 4; k++)
      track([3, 12.8, 5, 15.5 + rr(-1, 1), 9, 14 + rr(-2, 2), 15.5, rr(8, 19)], rr(0.06, 0.13))
    for (let k = 0; k < 10; k++) {
      const x = rr(4, 21),
        z = rr(4, 40),
        d = rr(0, 6.28),
        l = rr(0.5, 2)
      track(
        [
          x,
          z,
          x + Math.cos(d) * l * 0.3,
          z + Math.sin(d) * l * 0.3,
          x + Math.cos(d + 0.3) * l * 0.7,
          z + Math.sin(d + 0.3) * l * 0.7,
          x + Math.cos(d + 0.5) * l,
          z + Math.sin(d + 0.5) * l,
        ],
        rr(0.2, 0.4),
      )
    }
    // scrapes from dragged pallets
    for (let i = 0; i < 170; i++) {
      const x = rr(0, W),
        y = rr(0, H),
        d = rr(0, 6.28),
        l = rr(0.15, 2.2) * S,
        n = (1 + R() * 5) | 0
      for (let k = 0; k < n; k++) {
        const o = rr(-14, 14)
        a.strokeStyle = gray(R() < 0.6 ? 225 : 25, rr(0.05, 0.24))
        a.lineWidth = rr(0.7, 2.2)
        a.beginPath()
        a.moveTo(x - Math.sin(d) * o, y + Math.cos(d) * o)
        a.quadraticCurveTo(
          x + Math.cos(d) * l * 0.5 + rr(-9, 9),
          y + Math.sin(d) * l * 0.5 + rr(-9, 9),
          x + Math.cos(d) * l - Math.sin(d) * o,
          y + Math.sin(d) * l + Math.cos(d) * o,
        )
        a.stroke()
      }
    }
    // oil under the forklift and assorted drips
    blot(2.5 * S, 12.0 * S, 0.55 * S, 6, 0.22)
    blot(2.1 * S, 12.9 * S, 0.3 * S, 6, 0.22)
    for (let i = 0; i < 160; i++) {
      const x = (R() < 0.4 ? rr(1.4, 3.6) : rr(1, 23)) * S,
        y = (R() < 0.4 ? rr(10.8, 14) : rr(1, 47)) * S,
        r = rr(1, 6)
      a.fillStyle = gray(8, rr(0.15, 0.5))
      a.beginPath()
      a.ellipse(x, y, r, r * rr(0.6, 1), 0, 0, 7)
      a.fill()
    }
    // saw-cut joints and cracks
    const joint = (x0, y0, x1, y1) => {
      const n = 60
      for (let i = 0; i < n; i++) {
        const t0 = i / n,
          t1 = (i + 1) / n
        a.strokeStyle = gray(8, rr(0.45, 0.85))
        a.lineWidth = rr(1.4, 2.8)
        a.beginPath()
        a.moveTo(x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0)
        a.lineTo(x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1)
        a.stroke()
        if (R() < 0.16)
          blot(x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0, rr(4, 10), R() < 0.5 ? 20 : 205, 0.3)
      }
      a.strokeStyle = gray(20, 0.1)
      a.lineWidth = 16
      a.beginPath()
      a.moveTo(x0, y0)
      a.lineTo(x1, y1)
      a.stroke()
    }
    for (let i = 1; i < 6; i++) joint(i * 4 * S, 0, i * 4 * S, H)
    for (let j = 1; j < 12; j++) joint(0, j * 4 * S, W, j * 4 * S)
    for (let i = 0; i < 30; i++) {
      let x = rr(0, W),
        y = rr(0, H),
        d = rr(0, 6.28)
      a.strokeStyle = gray(8, rr(0.3, 0.65))
      a.lineWidth = rr(0.8, 1.9)
      a.beginPath()
      a.moveTo(x, y)
      const n = rr(15, 80) | 0
      for (let k = 0; k < n; k++) {
        d += rr(-0.42, 0.42)
        x += Math.cos(d) * 7
        y += Math.sin(d) * 7
        a.lineTo(x, y)
      }
      a.stroke()
    }

    // painted markings (R yellow, G white) - wear is applied in the shader
    const Y = 'rgb(255,0,0)',
      Wh = 'rgb(0,255,0)'
    const line = (x0, z0, x1, z1, w = 0.1, c = Y) => {
      b.strokeStyle = c
      b.lineWidth = w * S
      b.beginPath()
      b.moveTo(x0 * S, z0 * S)
      b.lineTo(x1 * S, z1 * S)
      b.stroke()
    }
    line(13.4, 2, 13.4, 46)
    line(18.9, 2, 18.9, 9.2)
    line(4.4, 1.2, 4.4, 20.1)
    line(4.4, 20.1, 10.2, 20.1)
    line(10.2, 20.1, 10.2, 45)
    for (const z of [12, 20, 28, 36]) {
      line(18.9, z - 1.9, 18.9, z + 1.9)
      for (const s of [-1, 1]) line(18.9, z + s * 1.9, 23.1, z + s * 1.9)
      b.save()
      b.translate(20.3 * S, z * S)
      b.rotate(Math.PI / 2)
      b.fillStyle = Wh
      b.font = `bold ${1.5 * S}px Arial, Helvetica, sans-serif`
      b.textAlign = 'center'
      b.textBaseline = 'middle'
      b.scale(0.8, 1)
      b.fillText(String([12, 20, 28, 36].indexOf(z) + 1), 0, 0)
      b.restore()
    }
    const hatch = (x, z, w, h) => {
      line(x, z, x + w, z, 0.08)
      line(x, z + h, x + w, z + h, 0.08)
      line(x + w, z, x + w, z + h, 0.08)
      b.save()
      b.beginPath()
      b.rect(x * S, z * S, w * S, h * S)
      b.clip()
      for (let k = -h; k < w + h; k += 0.42) line(x + k, z, x + k + h, z + h, 0.09)
      b.restore()
    }
    hatch(0.2, 13.0, 1.15, 3.3)
    hatch(22.6, 4.9, 1.2, 1.5)
    for (let k = 0; k < 7; k++) line(13.9 + k * 0.72, 8.6, 13.9 + k * 0.72 + 0.0, 10.2, 0.36, Wh) // walkway crossing
    return [ca, cb]
  }

  function makeAtlas() {
    // 4 x 4 sign cells
    const c = document.createElement('canvas')
    c.width = c.height = 1024
    const g = c.getContext('2d')
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const F = (s, w = 'bold') => `${w} ${s}px Arial, Helvetica, sans-serif`
    const cell = (i, fn) => {
      g.save()
      g.translate((i % 4) * 256, (i >> 2) * 256)
      g.beginPath()
      g.rect(0, 0, 256, 256)
      g.clip()
      fn()
      g.restore()
    }
    const bg = (v) => {
        g.fillStyle = v
        g.fillRect(0, 0, 256, 256)
      },
      tx = (s, x, y, f, col) => {
        g.font = f
        g.fillStyle = col
        g.fillText(s, x, y)
      }
    const lines = (y, n, col, h = 8, st = 17) => {
      g.fillStyle = col
      for (let k = 0; k < n; k++) g.fillRect(28, y + k * st, 200 - ((k * 37) % 70), h)
    }
    for (let i = 0; i < 4; i++)
      cell(i, () => {
        bg('#d3cdbb')
        g.strokeStyle = '#22221f'
        g.lineWidth = 12
        g.strokeRect(12, 12, 232, 232)
        tx(String(i + 1), 128, 138, F(200), '#1b1b1a')
      })
    cell(4, () => {
      bg('#0a1a10')
      g.save()
      g.scale(0.8, 1.7)
      tx('EXIT', 160, 79, F(118), '#fff')
      g.restore()
    })
    cell(5, () => {
      bg('#cfcabb')
      g.fillStyle = '#8c1a14'
      g.fillRect(0, 0, 256, 70)
      tx('NOTICE', 128, 38, F(46), '#e6e0d2')
      tx('NO SMOKING', 128, 120, F(36), '#222')
      lines(160, 4, '#555')
    })
    cell(6, () => {
      bg('#d2ccbc')
      g.fillStyle = '#b8481a'
      g.fillRect(0, 0, 256, 80)
      tx('DANGER', 128, 44, F(52), '#111')
      lines(110, 7, '#333')
    })
    cell(7, () => {
      bg('#b99a1d')
      g.fillStyle = '#17160f'
      g.fillRect(0, 0, 256, 74)
      tx('CAUTION', 128, 40, F(48), '#c9a823')
      tx('CHARGING', 128, 125, F(42), '#17160f')
      tx('AREA', 128, 175, F(42), '#17160f')
    })
    cell(8, () => {
      bg('#9d1a14')
      tx('FIRE', 128, 80, F(80), '#ddd6c8')
      tx('EXT.', 128, 170, F(80), '#ddd6c8')
    })
    cell(9, () => {
      bg('#c9b13a')
      tx('B', 128, 136, F(190), '#191813')
    })
    cell(10, () => {
      bg('#6b5136')
      const p = (x, y, w, h, r, c) => {
        g.save()
        g.translate(x, y)
        g.rotate(r)
        g.fillStyle = c
        g.fillRect(0, 0, w, h)
        g.fillStyle = '#777'
        for (let k = 14; k < h - 10; k += 11) g.fillRect(8, k, w - 16 - ((k * 13) % 22), 3)
        g.restore()
      }
      p(14, 20, 80, 104, 0.03, '#d6d2c4')
      p(106, 16, 64, 84, -0.04, '#cfc9a8')
      p(180, 24, 62, 90, 0.02, '#c8cfd1')
      p(20, 140, 70, 92, -0.03, '#d0c4b8')
      p(108, 116, 118, 118, 0.015, '#d8d5cb')
    })
    cell(11, () => {
      bg('#d6d0bd')
      tx('MAX 2000', 128, 84, F(48), '#222')
      lines(130, 5, '#444', 9, 22)
    })
    cell(12, () => {
      bg('#d8d3c6')
      g.fillStyle = '#1c1c1c'
      for (let x = 20; x < 230;) {
        const w = 3 + ((x * 7) % 9)
        g.fillRect(x, 140, w, 70)
        x += w + 4 + ((x * 5) % 7)
      }
      lines(26, 5, '#444', 9, 20)
    })
    return c
  }
  /* ------------------------------------------------------------------ *
   *  4. SHADERS - scene intersection, materials, light transport
   * ------------------------------------------------------------------ */
  const VS = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0,1); }`
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
const float PI=3.14159265;
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
`
  const CAMERA = `
uniform mat3 uCam; uniform vec3 uEye; uniform vec2 uRes; uniform vec4 uLens; // tan(half), k1, k2
vec3 camRay(vec2 p){ vec2 q=(p-.5*uRes)/(.5*uRes.x); float r2=dot(q,q); q*=1.+uLens.y*r2+uLens.z*r2*r2; return normalize(uCam*vec3(q*uLens.x,-1.)); }
`
  const SCENE = `
uniform sampler2D uBvh,uPrim,uLight,uNoise,uFloorA,uFloorB,uAtlas;
const float WX=${WX.toFixed(1)}, LZ=${LZ.toFixed(1)};
vec4 Bn(int i){ return texelFetch(uBvh,ivec2(i&1023,i>>10),0); }
vec4 Pm(int i){ return texelFetch(uPrim,ivec2(i&1023,i>>10),0); }
vec4 Lt(int i){ return texelFetch(uLight,ivec2(i,0),0); }
vec4 nz(vec2 p){ return textureLod(uNoise,p,0.); }
vec3 safe(vec3 d){ return mix(d,vec3(1e-8),lessThan(abs(d),vec3(1e-8))); }

float primT(int id,vec3 o,vec3 d,float best){
  int k=id*5; vec4 a=Pm(k),b=Pm(k+1),c=Pm(k+2); float ty=Pm(k+3).x;
  vec3 lo=vec3(dot(a.xyz,o)+a.w,dot(b.xyz,o)+b.w,dot(c.xyz,o)+c.w), ld=vec3(dot(a.xyz,d),dot(b.xyz,d),dot(c.xyz,d));
  if(ty<.5){
    vec3 iv=1./safe(ld), t0=(-1.-lo)*iv, t1=(1.-lo)*iv, mn=min(t0,t1), mx=max(t0,t1);
    float n=max(mn.x,max(mn.y,mn.z)), f=min(mx.x,min(mx.y,mx.z));
    if(n>f||f<2e-4) return best; n = n>2e-4 ? n : f; return min(n,best);
  }
  float A=dot(ld.xz,ld.xz), H=dot(lo.xz,ld.xz), C=dot(lo.xz,lo.xz)-1., D=H*H-A*C; if(D<0.) return best;
  float t=best;
  if(A>1e-9){ float s=sqrt(D), t0=(-H-s)/A, t1=(-H+s)/A; if(t0>2e-4 && abs(lo.y+ld.y*t0)<=1.) t=min(t,t0); else if(t1>2e-4 && abs(lo.y+ld.y*t1)<=1.) t=min(t,t1); }
  if(abs(ld.y)>1e-7){ float s=-sign(ld.y), tc=(s-lo.y)/ld.y; vec2 q=lo.xz+ld.xz*tc; if(tc>2e-4 && dot(q,q)<=1.) t=min(t,tc); }
  return t;
}
bool slab(vec3 mn,vec3 mx,vec3 o,vec3 iv,float tm,out float tn){ vec3 a=(mn-o)*iv,b=(mx-o)*iv,l=min(a,b),h=max(a,b); tn=max(max(l.x,l.y),max(l.z,0.)); return tn<=min(min(h.x,h.y),min(h.z,tm)); }
float trace(vec3 o,vec3 d,float tm,out int id){
  id=-1; vec3 iv=1./safe(d); int st[32]; int sp=0,node=0; float best=tm;
  for(int it=0;it<600;it++){
    vec4 a=Bn(node),b=Bn(node+1),c=Bn(node+2),e=Bn(node+3); float t0,t1; int n0=-1,n1=-1;
    if(slab(a.xyz,b.xyz,o,iv,best,t0)){ int k=int(b.w),x=int(a.w); if(k>0){ for(int i=0;i<k;i++){ float t=primT(x+i,o,d,best); if(t<best){ best=t; id=x+i; } } } else n0=x; }
    if(slab(c.xyz,e.xyz,o,iv,best,t1)){ int k=int(e.w),x=int(c.w); if(k>0){ for(int i=0;i<k;i++){ float t=primT(x+i,o,d,best); if(t<best){ best=t; id=x+i; } } } else n1=x; }
    if(n0>=0&&n1>=0){ if(t0<t1){ st[sp++]=n1; node=n0; } else { st[sp++]=n0; node=n1; } }
    else if(n0>=0) node=n0; else if(n1>=0) node=n1; else { if(sp==0) break; node=st[--sp]; }
  }
  return best;
}
bool blocked(vec3 o,vec3 d,float tm){
  vec3 iv=1./safe(d); int st[32]; int sp=0,node=0;
  for(int it=0;it<600;it++){
    vec4 a=Bn(node),b=Bn(node+1),c=Bn(node+2),e=Bn(node+3); float t0,t1; int n0=-1,n1=-1;
    if(slab(a.xyz,b.xyz,o,iv,tm,t0)){ int k=int(b.w),x=int(a.w); if(k>0){ for(int i=0;i<k;i++) if(primT(x+i,o,d,tm)<tm) return true; } else n0=x; }
    if(slab(c.xyz,e.xyz,o,iv,tm,t1)){ int k=int(e.w),x=int(c.w); if(k>0){ for(int i=0;i<k;i++) if(primT(x+i,o,d,tm)<tm) return true; } else n1=x; }
    if(n0>=0&&n1>=0){ st[sp++]=n1; node=n0; } else if(n0>=0) node=n0; else if(n1>=0) node=n1; else { if(sp==0) break; node=st[--sp]; }
  }
  return false;
}
// transmission of the dock-wall glazing at a point on the wall plane
float pane(float y,float z){
  float k=floor(z/8.); if(k<0.||k>5.) return 0.; float u=z-(k*8.+4.), e=.05;
  float w=smoothstep(2.1+e,2.1-e,abs(u))*smoothstep(.56+e,.56-e,abs(y-5.8)); if(w<=0.) return 0.;
  float m=abs(fract(u/.7+.5)-.5)*.7; w*=smoothstep(.015,.05,m)*smoothstep(.01,.04,abs(y-5.8));
  float cell=fract(sin(floor(u/.7)*12.9+k*78.2+step(5.8,y)*37.7)*4375.5);
  return w*mix(.25,1.,cell)*(.45+.55*nz(vec2(z,y)*.23).r);
}

struct Surf{ vec3 alb; vec3 n; vec3 ng; float rough,spec,em; int mat,grp; };
float ribH(float s){ float f=fract(s/.3048), m=abs(f-.5)*2.; float major=smoothstep(.70,.86,m); float g=abs(fract(f*3.+.0)-.5)*2.; return major + .16*smoothstep(.7,.9,g)*(1.-major); }
vec4 sgn(int c,vec2 uv){ uv=clamp(uv,.004,.996); return textureLod(uAtlas,(vec2(float(c&3),float(c>>2))+vec2(uv.x,1.-uv.y))*.25,1.); }

Surf shade(int id,vec3 o,vec3 d,float t,bool full){
  int k=id*5; vec4 a=Pm(k),b=Pm(k+1),c=Pm(k+2),m=Pm(k+3),q=Pm(k+4); vec3 P=o+d*t;
  vec3 l=vec3(dot(a.xyz,P)+a.w,dot(b.xyz,P)+b.w,dot(c.xyz,P)+c.w), ln; Surf s;
  if(m.x<.5){ vec3 e=abs(l); ln = e.x>e.y&&e.x>e.z ? vec3(sign(l.x),0,0) : e.y>e.z ? vec3(0,sign(l.y),0) : vec3(0,0,sign(l.z)); }
  else ln = abs(l.y)>.9999 ? vec3(0,sign(l.y),0) : vec3(l.x,0,l.z);
  vec3 he=1./vec3(length(a.xyz),length(b.xyz),length(c.xyz)), n=normalize(a.xyz*ln.x+b.xyz*ln.y+c.xyz*ln.z); if(dot(n,d)>0.) n=-n;
  int mat=int(m.y+.5); s.mat=mat; s.ng=n; s.n=n; s.alb=q.rgb; s.rough=q.w; s.spec=.035; s.em=0.; s.grp=int(m.w+.5); if(m.w<0.) s.grp=-1;
  if(mat>=${M.LENS}&&mat<=${M.FAN}&&mat!=${M.SIGN}){ s.em=q.x; s.alb=vec3(.08); s.rough=.15; if(mat==${M.LENS}&&s.grp<0) s.alb=vec3(.34,.35,.35); }
  if(!full){ if(mat==${M.WALL}) s.alb*=.85; if(mat==${M.SIGN}) s.alb=vec3(.4); return s; }

  float sd=m.z; vec3 an=abs(n); vec2 w = an.y>.6 ? P.xz : an.x>an.z ? P.zy : P.xy;
  vec4 n1=nz(w*.043+sd*7.), n2=nz(w*.29+sd*3.), n3=nz(w*1.37+sd); float grain=nz(w*5.1).b;
  float up=smoothstep(.6,.95,n.y);
  if(mat==${M.FLOOR}){
    vec2 fu=w/vec2(WX,LZ); float lod=max(0.,log2(t*.0017*85./max(.12,abs(d.y)))-1.);
    float T=textureLod(uFloorA,fu,lod).r*2.; vec3 K=textureLod(uFloorB,fu,lod).rgb;
    vec4 big=nz(w*.021+.3), mid=nz(w*.11);
    float v=(.50+.72*big.r)*(.60+.72*mid.a)*(.78+.42*n2.r)*(.86+.28*n3.a)*(.92+.16*grain);
    v*=1.-.35*smoothstep(.62,.85,mid.g)*n2.g; v*=pow(max(T,.02),1.7);
    vec3 al=vec3(.215,.207,.190)*v*mix(vec3(1.05,1.,.9),vec3(.95,1.,1.04),n1.a);
    float edge=min(min(w.x,WX-w.x),min(w.y,LZ-w.y)); al=mix(al,vec3(.17,.155,.13),.45*smoothstep(1.6,.0,edge+n2.r*.9));
    float wear=smoothstep(.36,.66,n2.a*.55+n3.r*.35+.22*T-.10*K.b+.12*(big.a-.5)); float cy=K.r*mix(.22,.95,wear), cw=K.g*mix(.12,.75,wear);
    al=mix(al,vec3(.46,.295,.035)*(.45+.5*n2.r)*min(T,1.05),cy); al=mix(al,vec3(.43,.42,.38)*(.5+.45*n2.a)*min(T,1.05),cw);
    s.alb=al; float pol=clamp(.75*smoothstep(.35,.75,mid.r)+K.b*1.5-.25*n3.g,0.,1.); s.rough=mix(.46,.17,pol)+.05*(1.-min(T,1.)); s.spec=mix(.022,.048,pol);
    s.n=normalize(n+vec3(nz(w*.17).r-nz(w*.17+.004).r,0.,nz(w*.17+.5).a-nz(w*.17+vec2(.5,.504)).a)*vec3(.18,0.,.18));
  } else if(mat==${M.WALL}||mat==${M.ROOF}){
    bool roof=mat==${M.ROOF}; float u = roof ? P.z : (an.x>.5?P.z:P.x), h = roof ? P.x : P.y; u+=.012*(n1.r-.5);
    float e=.006, h0=ribH(u-e), h1=ribH(u+e), hh=ribH(u); vec3 T = roof||an.x>.5 ? vec3(0,0,1) : vec3(1,0,0);
    float sheet=floor(u/.9144+.13), tone=fract(sin(sheet*91.7+sd*13.)*431.7);
    vec2 dent=(nz(vec2(u*.21+sd,h*.17)).ra-.5)*.16+(nz(vec2(u*.9,h*.6)+sd).ra-.5)*.05;
    s.n=normalize(n-T*(h1-h0)/(2.*e)*.026+T*dent.x+(roof?vec3(1,0,0):vec3(0,1,0))*dent.y);
    float streak=nz(vec2(u*.55+sd*5.,h*.028+sd)).r, fine=nz(vec2(u*2.3,h*.06+sd)).a;
    float v=(.80+.24*tone)*(.68+.5*n1.r)*(.72+.5*streak)*(.86+.26*fine)*(.93+.14*n3.r)*mix(.62,1.,smoothstep(-.02,.5,hh+.35));
    vec3 al=q.rgb*v; if(!roof){ float low=smoothstep(3.2,.4,h+1.8*(n2.r-.5)); al*=mix(1.,.62,low);
      float rust=smoothstep(.66,.86,streak*.55+n2.a*.5)*smoothstep(.55,.9,fine); al=mix(al,vec3(.16,.075,.03),.55*rust);
      float lap=smoothstep(.02,.0,abs(h-4.9-.0)); al*=1.-.45*lap; float gy=min(min(abs(h-2.25),abs(h-4.55)),abs(h-6.85)); float sc=smoothstep(.016,.006,length(vec2(gy,(fract(u/.3048+.5)-.5)*.3048*1.))); al=mix(al,vec3(.05),.6*sc);
      float scf=smoothstep(.75,.9,nz(vec2(u*.13,h*1.7)+sd).g)*smoothstep(2.6,1.2,h); al*=1.-.4*scf; }
    s.alb=al; s.spec=.03; s.rough=.42+.2*n2.r;
  } else if(mat==${M.STEEL}){
    float ch=smoothstep(.62,.8,n2.r*.6+n3.a*.5); s.alb*=(.62+.6*n1.r)*(.8+.35*n3.r); s.alb=mix(s.alb,vec3(.13,.07,.04),ch*.6); s.alb=mix(s.alb,vec3(.19,.175,.15),.55*up*n2.a*1.4);
    s.alb*=mix(.55,1.,smoothstep(0.,1.4,P.y+.5*n2.r)); s.spec=.03; s.rough=.5;
  } else if(mat==${M.BLOCK}){
    vec2 bl=vec2(w.x/.4,w.y/.2); bl.x+=.5*floor(mod(bl.y,2.)); vec2 g=abs(fract(bl)-.5); float mj= an.y>.6?0.:max(smoothstep(.475,.495,g.x),smoothstep(.45,.49,g.y)); float id2=fract(sin(dot(floor(bl),vec2(12.9,78.2)))*437.5);
    s.alb*=(.55+.6*n1.r)*(.8+.3*id2)*(.8+.35*n3.r)*(1.-.4*mj)*mix(.5,1.,smoothstep(0.,.7,P.y+.35*(n2.r-.5))); s.n=normalize(n+vec3(n3.r-.5,n3.a-.5,n3.g-.5)*.12); s.rough=.7; s.spec=.02;
  } else if(mat==${M.DOOR}){
    float v=l.y*he.y, r1=abs(fract(v/.105)-.5)*2.; float gr=smoothstep(.82,.95,r1); float dn=(nz(w*.33+sd).r-.5)*.22+(nz(w*1.1+sd).a-.5)*.05;
    s.n=normalize(n+vec3(0,(fract(v/.105)>.5?1.:-1.)*smoothstep(.75,.95,r1)*.35+dn,dn*.6)); float st=nz(vec2(P.z*.5,P.y*.05)+sd).r;
    s.alb*=(.66+.45*n1.r)*(.74+.42*st)*(.9+.2*n3.r)*(1.-.3*gr)*mix(.5,1.,smoothstep(.0,1.5,P.y+.9*(n2.r-.5)));
    float sc=smoothstep(.68,.8,nz(vec2(P.z*.12,P.y*2.1)+sd).g)*smoothstep(1.7,.8,P.y); s.alb=mix(s.alb,vec3(.05),.45*sc); s.rough=.36+.2*n2.r; s.spec=.04; if(abs(l.y)>.97) s.alb*=.45;
  } else if(mat==${M.PAINT}){
    float ed=smoothstep(.0,.018,min(min((1.-abs(l.x))*he.x+an.x,(1.-abs(l.y))*he.y+an.y),(1.-abs(l.z))*he.z)); int pp=int(m.w+.5);
    float chip=smoothstep(.60,.72,n2.r*.45+n3.a*.6+.10*(1.-ed)); s.alb*=(.72+.4*n1.r)*(.84+.28*n3.r);
    if(pp==4) s.alb=mix(s.alb,vec3(.07,.055,.045),chip*.75); if(pp==2) s.alb*=(.72+.45*nz(vec2(w.x*.7,w.y*.07)+sd).r); if(pp==3){ s.alb*=.7+.7*n2.r; s.spec=.10; float dp=max(smoothstep(.32,.12,abs(fract((w.x+w.y)*16.)-.5)),0.); s.alb*=.85+.3*dp; }
    s.alb=mix(s.alb,vec3(.18,.165,.14),up*(.25+.4*n2.a)); s.spec=max(s.spec,.04); s.rough=clamp(q.w+.18*(n2.r-.3),.12,.8);
  } else if(mat==${M.CARD}){
    s.alb*=(.74+.35*n1.r)*(.88+.2*n3.r); vec3 al2=abs(ln); float cx= al2.x>.5?l.z*he.z:l.x*he.x; float tape=smoothstep(.034,.028,abs(cx));
    if(al2.y>.5) s.alb=mix(s.alb,vec3(.33,.26,.17),.6*smoothstep(.034,.028,abs(l.z*he.z))); else s.alb=mix(s.alb,vec3(.34,.27,.18),.5*tape*smoothstep(.45,.6,l.y));
    float ex=max(max(abs(l.x)*(1.-al2.x),abs(l.y)*(1.-al2.y)),abs(l.z)*(1.-al2.z)); s.alb*=1.-.45*smoothstep(.94,1.,ex);
    if(sd>.45&&al2.y<.5){ vec2 lu=vec2((al2.x>.5?l.z*-ln.x:l.x*ln.z),l.y); vec2 r=(lu-vec2(.42*(sd-.5),-.1))/vec2(.32,.36); if(max(abs(r.x),abs(r.y))<1.) s.alb=sgn(12,r*.5+.5).rgb*.42*(.8+.3*n3.r); }
    if(al2.y>.5) s.alb=mix(s.alb,vec3(.17,.15,.12),.35*n2.a+.1); s.rough=.8; s.spec=.012;
  } else if(mat==${M.WOOD}){
    float gr=nz(vec2(l.x*he.x*(int(m.w+.5)==1?1.:9.),l.z*he.z*(int(m.w+.5)==1?9.:1.))+sd*9.).r; s.alb*=(.55+.75*gr)*(.8+.4*n3.r); s.rough=.8; s.spec=.012;
  } else if(mat==${M.WRAP}){
    float bnd=nz(vec2(w.x*.12,w.y*1.9)+sd).r, wr=nz(vec2(w.x*.8+w.y*.35,w.y*2.4)+sd).g; vec2 bl=fract(vec2(w.x/.36,w.y/.29)+sd); float sm=max(smoothstep(.95,.99,abs(bl.x-.5)*2.),smoothstep(.95,.99,abs(bl.y-.5)*2.));
    s.alb*=(.62+.5*bnd)*(.8+.35*wr)*(1.-.35*sm); s.n=normalize(n+(vec3(n3.r,n3.a,n3.g)-.5)*.35+vec3(0,(wr-.5)*.25,0)); s.rough=.2+.16*n2.r; s.spec=.055;
  } else if(mat==${M.RUBBER}||mat==${M.DARK}){ s.alb*=.7+.8*n2.r; s.alb=mix(s.alb,vec3(.12,.11,.095),up*.35*n2.a+.06); s.rough=.6; s.spec=.03;
  } else if(mat==${M.GALV}){
    float sp=nz(w*1.7+sd).a; s.alb*=(.6+.45*n1.r)*(.8+.4*sp)*.72; if(s.grp==1){ float ax=l.y*he.y, th=atan(l.z,l.x); float sw=fract(ax/.13+th/6.2832); float rb=smoothstep(.86,.96,sw)-.0; s.alb*=1.-.35*rb; s.n=normalize(s.n+b.xyz*he.y*(smoothstep(.8,.9,sw)-2.*smoothstep(.9,1.,sw))*.35); s.alb*=.75+.45*nz(vec2(th*.2,ax*.3)+sd).r; }
    s.alb=mix(s.alb,vec3(.17,.155,.13),up*.45); s.spec=.16; s.rough=.38+.2*sp;
  } else if(mat==${M.STRIPE}){
    float wear=smoothstep(.52,.68,n2.r*.45+n3.a*.55); s.alb*=(.62+.45*n1.r); if(int(m.w+.5)==1){ float st=step(.5,fract((an.y>.6?w.x*.9:w.y+ (an.x>.5?P.z:P.x))*2.9)); s.alb=mix(s.alb,vec3(.028),st); }
    s.alb=mix(s.alb,vec3(.12,.09,.065),wear*.72); s.alb*=mix(.6,1.,smoothstep(0.,.5,P.y)); s.rough=.42; s.spec=.04;
  } else if(mat==${M.SIGN}||mat==${M.EXIT}){
    vec2 uv = abs(ln.x)>.5 ? vec2(l.z*-ln.x,l.y) : vec2(l.x*ln.z,l.y); int cell = mat==${M.EXIT}?4:s.grp; vec3 tx=sgn(cell,uv*.5+.5).rgb;
    if(mat==${M.EXIT}){ s.em*=mix(.16,1.,tx.r)*(.8+.3*n3.r); s.alb=vec3(.1); } else { s.alb=pow(tx,vec3(2.2))*.62*(.6+.5*n1.r)*(.8+.3*n3.r); s.rough=.4; s.grp=-1; }
  } else if(mat==${M.GLASS}){
    vec2 pc=vec2(floor(w.x/.7+.5),step(5.8,P.y)); float cell=fract(sin(dot(pc,vec2(12.9,78.2)))*437.5), y=(P.y-5.24)/1.12; float run=nz(vec2(w.x*.9,y*.09)).r, film=nz(w*.33+cell*3.).a, spots=nz(w*1.3).g;
    float grime=(.30+.85*film)*(.55+.75*run)*(.82+.3*spots); s.em*=grime*(cell>.86?1.5:cell<.16?.32:mix(.6,1.05,fract(cell*7.)))*(.55+.75*smoothstep(-.05,.8,fract(y*2.)*.45+y*.5));
    s.rough=.12; s.spec=.05;
  } else if(mat==${M.GAP}){ s.em*=.35+1.1*n2.r; }
  return s;
}

uniform int uLo,uLc;
// picks a point on one emitter of the active group; returns radiance * geometry / pdf (receiver cosine excluded)
float pickLight(vec3 P,vec3 xi,out vec3 wi,out float dist){
  int k=uLo; for(int i=0;i<uLc-1;i++){ if(xi.x<Lt(k*4+1).w) break; k++; }
  vec4 a=Lt(k*4),b=Lt(k*4+1),c=Lt(k*4+2),n=Lt(k*4+3);
  if(n.w<.5||n.w>1.5){ vec3 q=a.xyz+b.xyz*(xi.y*2.-1.)+c.xyz*(xi.z*2.-1.), w=q-P; float d2=max(dot(w,w),1e-4); dist=sqrt(d2); wi=w/dist; float cl=-dot(wi,n.xyz); if(cl<=0.) return 0.; if(n.w>1.5) cl*=mix(.24,1.2,smoothstep(.25,.92,cl)); dist-=.004; return c.w*cl*4.*length(b.xyz)*length(c.xyz)/(d2*a.w); }
  vec3 q=a.xyz+(vec3(xi.y,xi.z,fract(xi.y*7.3+xi.z*3.1))-.5)*2.*b.x, w=q-P; float d2=dot(w,w); wi=w/sqrt(d2); if(wi.x<.01||P.x>WX-.3) return 0.; float s=(WX-P.x)/wi.x; vec3 Q=P+wi*s; float tr=pane(Q.y,Q.z); dist=s-.16/wi.x; return dist>0. ? c.w*tr/(d2*a.w)*100. : 0.;
}
`
  const RNG = `
uvec4 rs; uvec4 pcg(uvec4 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.w; v.y+=v.z*v.x; v.z+=v.x*v.y; v.w+=v.y*v.z; v^=v>>16u; v.x+=v.y*v.w; v.y+=v.z*v.x; v.z+=v.x*v.y; v.w+=v.y*v.z; return v; }
vec4 rnd(){ rs=pcg(rs); rs.w+=1u; return vec4(rs)*(1./4294967296.); }
void onb(vec3 n,out vec3 t,out vec3 b){ float s=n.z>=0.?1.:-1., a=-1./(s+n.z), c=n.x*n.y*a; t=vec3(1.+s*n.x*n.x*a,s*c,-s*n.x); b=vec3(c,s+n.y*n.y*a,-n.y); }
vec3 cosDir(vec3 n,vec2 x){ vec3 t,b; onb(n,t,b); float r=sqrt(x.x),p=6.2831853*x.y; return normalize(t*r*cos(p)+b*r*sin(p)+n*sqrt(max(0.,1.-x.x))); }
`
  const FS_GBUF =
    HEAD +
    CAMERA +
    SCENE +
    `
uniform vec2 uJit; uniform float uInv; uniform sampler2D uP0,uP1,uP2;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
void main(){ ivec2 ip=ivec2(gl_FragCoord.xy); vec3 d=camRay(gl_FragCoord.xy+uJit); int id; float t=trace(uEye,d,200.,id); vec4 a=vec4(0),e0=vec4(0),e1=vec4(0);
  if(id>=0){ Surf s=shade(id,uEye,d,t,true); a=vec4(s.alb,1.); if(s.em>0.&&s.grp>=0){ if(s.grp<4) e0[s.grp]=s.em; else e1[s.grp-4]=s.em; } }
  vec4 p0=texelFetch(uP0,ip,0),p1=texelFetch(uP1,ip,0),p2=texelFetch(uP2,ip,0); o0=mix(p0,a,uInv); o1=mix(p1,e0,uInv); o2=mix(p2,e1,uInv); }`
  const FS_GEOM =
    HEAD +
    CAMERA +
    SCENE +
    `
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ vec3 d=camRay(gl_FragCoord.xy); int id; float t=trace(uEye,d,200.,id); if(id<0){ o0=vec4(0); o1=vec4(0); return; } Surf s=shade(id,uEye,d,t,true); o0=vec4(uEye+d*t,float(s.mat)); o1=vec4(s.n,t); }`
  const FS_PATH =
    HEAD +
    CAMERA +
    SCENE +
    RNG +
    `
uniform sampler2D uD0,uD1,uS0,uS1; uniform int uG; uniform float uInv; uniform uint uSeed; uniform vec4 uQ0,uQ1; uniform float uClamp;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3;
float direct(vec3 P,vec3 N,vec3 ng,vec3 xi){ vec3 w; float ds; float e=pickLight(P,xi,w,ds); float c=dot(N,w); if(e<=0.||c<=0.||dot(ng,w)<=0.) return 0.; if(blocked(P+ng*.002,w,ds)) return 0.; return e*c; }
float D_ggx(float nh,float a){ float a2=a*a, k=nh*nh*(a2-1.)+1.; return a2/(PI*k*k); }
float G1(float c,float a){ float a2=a*a; return 2.*c/(c+sqrt(a2+(1.-a2)*c*c)); }
// radiance leaving a secondary surface back along the path (two further diffuse bounces)
float gather(vec3 o,vec3 d,int depth){
  float L=0.,th=1.; for(int b=0;b<depth;b++){ int id; float t=trace(o,d,200.,id); if(id<0) break; Surf s=shade(id,o,d,t,false); if(s.mat==${M.LENS}) break; vec3 P=o+d*t; float al=lum(s.alb); vec4 r=rnd(),r2=rnd();
    th*=al; L+=th*direct(P,s.ng,s.ng,r.xyz)/PI; o=P+s.ng*.002; d=cosDir(s.ng,r2.xy); } return L; }
void main(){
  ivec2 ip=ivec2(gl_FragCoord.xy); rs=uvec4(uvec2(ip),uSeed,uint(uG)*7919u+17u); rs=pcg(rs);
  uvec4 h0=pcg(uvec4(uvec2(ip),91u,uint(uG))),h1=pcg(uvec4(uvec2(ip),173u,uint(uG)+5u)); // per-pixel offset of a shared low-discrepancy sequence
  vec4 q0=fract(vec4(h0)*(1./4294967296.)+uQ0), q1=fract(vec4(h1)*(1./4294967296.)+uQ1);
  vec2 g=vec2(sqrt(-2.*log(max(q0.x,1e-5)))); g*=vec2(cos(6.2832*q0.y),sin(6.2832*q0.y)); vec3 d=camRay(gl_FragCoord.xy+clamp(g*.52,-1.4,1.4)); // gaussian aperture: soft focus
  int id; float t=trace(uEye,d,200.,id), D=0.,S=0.;
  if(id>=0){ Surf s=shade(id,uEye,d,t,true); vec3 P=uEye+d*t, V=-d; float al=lum(s.alb); float nv=max(dot(s.n,V),.02);
    float ps = s.spec>.02 ? (s.mat==${M.FLOOR}?.42:.25) : 0.; vec4 r=rnd();
    if(r.x>=ps){ float w=1./(1.-ps); D=al/PI*direct(P,s.n,s.ng,q0.zwz*vec3(1,1,0)+vec3(0,0,q1.x)); vec3 nd=cosDir(s.n,q1.yz); if(dot(nd,s.ng)>0.) D+=min(al*gather(P+s.ng*.002,nd,3),uClamp); D*=w; }
    else { float w=1./ps, a=max(s.rough*s.rough,.03); vec3 wi; float ds; float e=pickLight(P,vec3(q0.zw,q1.x),wi,ds); float nl=dot(s.n,wi);
      if(e>0.&&nl>0.&&dot(s.ng,wi)>0.&&!blocked(P+s.ng*.002,wi,ds)){ vec3 h=normalize(wi+V); float vh=max(dot(V,h),0.), F=s.spec+(1.-s.spec)*pow(1.-vh,5.); S+=e*F*D_ggx(max(dot(s.n,h),0.),a)*G1(nv,a)*G1(nl,a)/(4.*nv); }
      float ph=6.2832*q1.z, ct=sqrt((1.-q1.y)/(1.+(a*a-1.)*q1.y)), st=sqrt(max(0.,1.-ct*ct)); vec3 T,B; onb(s.n,T,B); vec3 h=normalize(T*st*cos(ph)+B*st*sin(ph)+s.n*ct), wr=reflect(d,h); float nl2=dot(s.n,wr);
      if(nl2>0.&&dot(s.ng,wr)>0.){ float vh=max(dot(V,h),1e-3), nh=max(dot(s.n,h),1e-3), F=s.spec+(1.-s.spec)*pow(1.-vh,5.); float W=min(F*G1(nv,a)*G1(nl2,a)*vh/(nv*nh),1.5); S+=min(W*gather(P+s.ng*.002,wr,2),uClamp); } S*=w; } }
  if(!(D>=0.)||D>1e6) D=0.; if(!(S>=0.)||S>1e6) S=0.;
  vec4 m=vec4(equal(ivec4(0,1,2,3),ivec4(uG&3))); vec4 d0=texelFetch(uD0,ip,0),d1=texelFetch(uD1,ip,0),s0=texelFetch(uS0,ip,0),s1=texelFetch(uS1,ip,0);
  if(uG<4){ d0+=(D-d0)*m*uInv; s0+=(S-s0)*m*uInv; } else { d1+=(D-d1)*m*uInv; s1+=(S-s1)*m*uInv; }
  o0=d0; o1=d1; o2=s0; o3=s1; }`
  const FS_DEMOD =
    HEAD +
    `uniform sampler2D uD0,uD1,uS0,uS1,uAlb; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3;
void main(){ ivec2 ip=ivec2(gl_FragCoord.xy); float a=1./max(lum(texelFetch(uAlb,ip,0).rgb),.004); vec4 m[4]; for(int i=0;i<4;i++) m[i]=vec4(0); ivec2 z=textureSize(uD0,0)-1; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ if(x==0&&y==0) continue; ivec2 q=clamp(ip+ivec2(x,y),ivec2(0),z); float b=1./max(lum(texelFetch(uAlb,q,0).rgb),.004); m[0]=max(m[0],texelFetch(uD0,q,0)*b); m[1]=max(m[1],texelFetch(uD1,q,0)*b); m[2]=max(m[2],texelFetch(uS0,q,0)); m[3]=max(m[3],texelFetch(uS1,q,0)); }
  o0=min(texelFetch(uD0,ip,0)*a,m[0]); o1=min(texelFetch(uD1,ip,0)*a,m[1]); o2=min(texelFetch(uS0,ip,0),m[2]); o3=min(texelFetch(uS1,ip,0),m[3]); }`
  // edge-avoiding wavelet filter; the luminance tolerance tightens as samples accumulate
  const FS_ATROUS =
    HEAD +
    `uniform sampler2D uD0,uD1,uS0,uS1,uPos,uNrm; uniform int uStep; uniform vec4 uSig0,uSig1; uniform float uSpecOn;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3;
void main(){ ivec2 ip=ivec2(gl_FragCoord.xy), sz=textureSize(uD0,0); vec4 P=texelFetch(uPos,ip,0),N=texelFetch(uNrm,ip,0);
  vec4 c0=texelFetch(uD0,ip,0),c1=texelFetch(uD1,ip,0),e0=texelFetch(uS0,ip,0),e1=texelFetch(uS1,ip,0);
  bool edge=false; for(int i=0;i<4;i++){ ivec2 o=i<2?ivec2(i*2-1,0):ivec2(0,i*2-5); vec4 Q=texelFetch(uPos,clamp(ip+o,ivec2(0),sz-1),0); if(Q.w!=P.w||abs(dot(N.xyz,Q.xyz-P.xyz))>.01*N.w) edge=true; } if(edge){ o0=c0; o1=c1; o2=e0; o3=e1; return; }
  vec4 m0=vec4(0),m1=vec4(0),k0=vec4(0),k1=vec4(0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 q=clamp(ip+ivec2(x,y),ivec2(0),sz-1); m0+=texelFetch(uD0,q,0); m1+=texelFetch(uD1,q,0); k0+=texelFetch(uS0,q,0); k1+=texelFetch(uS1,q,0); }
  m0=1./(uSig0*m0/9.+1e-5); m1=1./(uSig1*m1/9.+1e-5); k0=1./(uSig0*k0/9.+1e-5); k1=1./(uSig1*k1/9.+1e-5);
  vec4 s0=c0*.1406,s1=c1*.1406,t0=e0*.1406,t1=e1*.1406,w0=vec4(.1406),w1=w0,v0=w0,v1=w0; float K[3]=float[3](.375,.25,.0625);
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ if(x==0&&y==0) continue; ivec2 q=ip+ivec2(x,y)*uStep; if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,sz))) continue;
    vec4 Pq=texelFetch(uPos,q,0); if(Pq.w!=P.w) continue; vec4 Nq=texelFetch(uNrm,q,0); float g=K[abs(x)]*K[abs(y)]*pow(max(dot(N.xyz,Nq.xyz),0.),48.)*exp(-abs(dot(N.xyz,Pq.xyz-P.xyz))*60./N.w); if(g<1e-5) continue;
    vec4 a=texelFetch(uD0,q,0),b=texelFetch(uD1,q,0); vec4 wa=g*exp(-abs(a-c0)*m0),wb=g*exp(-abs(b-c1)*m1); s0+=a*wa; w0+=wa; s1+=b*wb; w1+=wb;
    if(uSpecOn>0.){ vec4 e=texelFetch(uS0,q,0),f=texelFetch(uS1,q,0); vec4 we=g*exp(-abs(e-e0)*k0*2.),wf=g*exp(-abs(f-e1)*k1*2.); t0+=e*we; v0+=we; t1+=f*wf; v1+=wf; } }
  o0=s0/w0; o1=s1/w1; o2=t0/v0; o3=t1/v1; }`
  // direct light of a passing vehicle through the high windows; only drawn while one is passing
  const FS_HEADLIGHT =
    HEAD +
    SCENE +
    `uniform sampler2D uPos,uNrm; uniform vec3 uH0,uHd; uniform float uSeedF; out vec4 o0;
float beam(vec3 P,vec3 N,vec3 H){ vec3 w=H-P; float d2=dot(w,w); w/=sqrt(d2); float c=dot(N,w); if(c<=0.||w.x<.02||P.x>WX-.2) return 0.; float s=(WX-P.x)/w.x; vec3 Q=P+w*s; float tr=pane(Q.y,Q.z); if(tr<=.001) return 0.; float k=pow(max(dot(-w,uHd),0.),14.); if(k<.002) return 0.; if(blocked(P+N*.01,w,s-.17/w.x)) return 0.; return tr*k*c*2400./d2; }
void main(){ ivec2 sz=textureSize(uPos,0), q=ivec2(gl_FragCoord.xy); vec4 P=texelFetch(uPos,min(q,sz-1),0),N=texelFetch(uNrm,min(q,sz-1),0); vec3 s=normalize(vec3(-uHd.z,0,uHd.x))*.8; float j=(nz(gl_FragCoord.xy/512.+uSeedF).b-.5); vec3 jj=vec3(0,j*.25,j*.3); o0=vec4(beam(P.xyz,N.xyz,uH0+s+jj)+beam(P.xyz,N.xyz,uH0-s+jj)); }`
  /* ------------------------------------------------------------------ *
   *  5. SHADERS - live composite, lens, sensor and video codec
   * ------------------------------------------------------------------ */
  const FS_COMP =
    HEAD +
    CAMERA +
    `
uniform sampler2D uD0,uD1,uS0,uS1,uE0,uE1,uAlb,uPos,uNrm,uHead,uNoise;
uniform vec3 uGc[8]; uniform vec3 uHeadCol; uniform vec4 uHeadW; uniform float uIR; uniform vec4 uLamp[3]; uniform vec3 uLampC[3];
uniform vec4 uFan; uniform vec4 uFanBox; uniform vec2 uExh; uniform vec3 uCable[12]; uniform vec4 uCableBox; uniform vec3 uFilm[8]; uniform vec4 uFilmBox; uniform vec4 uCordBox[2];
out vec4 o0;
vec3 lampLight(vec3 P,vec3 N,float wrap){ vec3 c=vec3(0); for(int i=0;i<3;i++){ vec3 w=uLamp[i].xyz-P; float d2=dot(w,w)+.2; w/=sqrt(d2); c+=uLampC[i]*uLamp[i].w*max(w.y,0.)*max(mix(dot(N,w),1.,wrap),0.)/d2; } return c; }
float seg(vec2 p,vec2 a,vec2 b,out float h){ vec2 q=p-a,r=b-a; h=clamp(dot(q,r)/max(dot(r,r),1e-4),0.,1.); return length(q-r*h); }
vec3 fanPix(vec2 px,float depth,vec3 bg,float ir){ // six long blades seen almost edge-on
  vec3 d=camRay(px); vec3 best=bg; float bt=depth;
  for(int i=0;i<6;i++){ float a=uFan.w+float(i)*1.0471976, c=cos(a),s=sin(a); vec3 X=vec3(c,0,s),Z=vec3(-s,0,c),Y=vec3(0,1,0); float t=.24; vec3 Z2=Z*cos(t)+Y*sin(t),Y2=-Z*sin(t)+Y*cos(t);
    vec3 o=uEye-uFan.xyz; vec3 lo=vec3(dot(o,X)-1.52,dot(o,Y2),dot(o,Z2)),ld=vec3(dot(d,X),dot(d,Y2),dot(d,Z2)); vec3 he=vec3(1.28,.012,.1); vec3 iv=1./ld,t0=(-he-lo)*iv,t1=(he-lo)*iv,mn=min(t0,t1),mx=max(t0,t1); float n=max(mn.x,max(mn.y,mn.z)),f=min(mx.x,min(mx.y,mx.z));
    if(n<f&&n>0.&&n<bt){ bt=n; vec3 P=uEye+d*n; vec3 N=Y2*(dot(d,Y2)>0.?-1.:1.); best=.40/PI*(lampLight(P,N,.12)+uGc[3]*.012+vec3(.01)*uGc[0]*.6)+vec3(ir*.10/(n*n)); } }
  return best; }
void main(){
  vec2 fc=gl_FragCoord.xy; ivec2 ip=ivec2(fc); vec4 P=texelFetch(uPos,ip,0),N=texelFetch(uNrm,ip,0); vec3 V=camRay(fc); vec4 A=texelFetch(uAlb,ip,0);
  vec4 d0=texelFetch(uD0,ip,0),d1=texelFetch(uD1,ip,0),s0=texelFetch(uS0,ip,0),s1=texelFetch(uS1,ip,0),e0=texelFetch(uE0,ip,0),e1=texelFetch(uE1,ip,0);
  int mat=int(P.w+.5); float hd=uHeadW.x>0.?texture(uHead,fc/uRes).r:0.;
  if(mat==${M.FAN}){ vec2 q=vec2(P.x-(P.x<12.?9.2:14.6),P.y-5.75); float a=atan(q.y,q.x)+(P.x<12.?uExh.x:uExh.y), r=length(q); float bl=smoothstep(.12,-.12,abs(fract(a/6.2831853*5.)-.5)-.33); e1.z*=mix(1.,.08,bl)*smoothstep(.62,.56,r)*smoothstep(.1,.13,r); }
  if(mat==${M.GLASS}&&uHeadW.x>0.){ vec3 w=normalize(vec3(uHeadW.yz,uHeadW.w).xyz-P.xyz); float a=max(dot(V,w),0.); e0.w*=1.+uHeadW.x*(.5+2.*pow(a,10.)+16.*pow(a,90.)); }
  vec3 dif=uGc[0]*d0.x+uGc[1]*d0.y+uGc[2]*d0.z+uGc[3]*d0.w+uGc[4]*d1.x+uGc[5]*d1.y+uGc[6]*d1.z+uGc[7]*d1.w;
  vec3 em =uGc[0]*(s0.x+e0.x)+uGc[1]*(s0.y+e0.y)+uGc[2]*(s0.z+e0.z)+uGc[3]*(s0.w+e0.w)+uGc[4]*(s1.x+e1.x)+uGc[5]*(s1.y+e1.y)+uGc[6]*(s1.z+e1.z)+uGc[7]*(s1.w+e1.w);
  vec3 c=A.rgb*dif+em+A.rgb/PI*hd*uHeadCol; float depth=N.w>0.?N.w:200.;
  float ir=0.; if(uIR>0.){ vec2 q=(fc-.5*uRes)/(.5*uRes.x); ir=uIR*26.*exp(-dot(q,q)*1.5); float al=lum(A.rgb)*.6+.10; float nv=max(dot(N.xyz,-V),0.); c+=al/PI*ir*(nv*.92+.08)/(depth*depth); }
  // thin in-scatter around each lit fitting
  for(int i=0;i<3;i++){ vec3 w=uLamp[i].xyz-uEye; float b=dot(w,V), h=sqrt(max(dot(w,w)-b*b,.02)); float s=(atan((depth-b)/h)-atan(-b/h))/h; c+=uLampC[i]*uLamp[i].w*s*.000055*(1.-.7*smoothstep(-.02,.12,V.y)); }
  if(fc.x>uFanBox.x&&fc.x<uFanBox.z&&fc.y>uFanBox.y&&fc.y<uFanBox.w){ vec3 q=vec3(0); q+=fanPix(fc+vec2(-.25,-.25),depth,c,ir); q+=fanPix(fc+vec2(.25,-.12),depth,c,ir); q+=fanPix(fc+vec2(-.12,.25),depth,c,ir); q+=fanPix(fc+vec2(.2,.3),depth,c,ir); c=q*.25; }
  if(fc.x>uCableBox.x&&fc.x<uCableBox.z&&fc.y>uCableBox.y&&fc.y<uCableBox.w){ float best=9.,z=1e3; for(int i=0;i<11;i++){ float h; float q=seg(fc,uCable[i].xy,uCable[i+1].xy,h); if(q<best){ best=q; z=mix(uCable[i].z,uCable[i+1].z,h); } }
    float wd=.0085*uRes.x*.5/(uLens.x*max(z,1.)); float bx=0.; { vec2 a=uCable[10].xy,b=uCable[11].xy; float h; float q=seg(fc,a,b,h); bx=smoothstep(wd*6.+.6,wd*6.-.6,q)*step(.02,h); }
    if(z<depth){ vec3 Pq=uEye+V*z; vec3 L=.16*vec3(.9,.7,.25)/PI*(lampLight(Pq,-V,.35)+uGc[0]*.02)+vec3(ir*.05/(z*z)); c=mix(c,L,clamp((wd+.55-best),0.,1.)*min(1.,wd*2.2)); c=mix(c,L*vec3(.55,.62,1.),bx); } }
  if(fc.x>uFilmBox.x&&fc.x<uFilmBox.z&&fc.y>uFilmBox.y&&fc.y<uFilmBox.w){ float best=99.,z=1e3,u=0.; for(int i=0;i<7;i++){ float h; float q=seg(fc,uFilm[i].xy,uFilm[i+1].xy,h); if(q<best){ best=q; z=mix(uFilm[i].z,uFilm[i+1].z,h); u=(float(i)+h)/7.; } }
    float wd=.045*uRes.x*.5/(uLens.x*max(z,1.))*(1.-.45*u); if(z<depth+.3){ vec3 Pq=uEye+V*z; float gl=.6+.8*texture(uNoise,vec2(u*.9,best*.05)).g; vec3 L=.34/PI*gl*(lampLight(Pq,-V,.4)+uGc[0]*.02)+vec3(ir*.12/(z*z)); c=mix(c,L,.62*clamp(wd+.5-best,0.,1.)); } }
  o0=vec4(max(c,0.),1.); }`
  const VS_DUST =
    HEAD.replace('precision highp float;', 'precision highp float;') +
    `
uniform mat3 uCam; uniform vec3 uEye; uniform vec2 uRes; uniform vec4 uLens; uniform sampler2D uNrm; uniform vec4 uLamp[3]; uniform vec3 uLampC[3]; uniform float uT,uIR,uDust; uniform vec4 uLed[4]; uniform vec3 uLedC[4]; out vec4 vC;
float h(float n){ return fract(sin(n*127.1)*43758.5453); }
vec3 proj(vec3 P){ vec3 q=(P-uEye)*uCam; if(q.z>-.05) return vec3(-9.); vec2 u=q.xy/-q.z/uLens.x; float ru=length(u),r=ru; for(int i=0;i<6;i++){ float r2=r*r; r-=(r*(1.+uLens.y*r2+uLens.z*r2*r2)-ru)/(1.+3.*uLens.y*r2+5.*uLens.z*r2*r2); } return vec3(u*(r/max(ru,1e-5)),length(q)); }
void main(){ int id=gl_VertexID; float i=float(id); vC=vec4(0); gl_PointSize=1.; vec3 P; float size,k;
  if(id<4){ vec3 s=proj(uLed[id].xyz); gl_Position=vec4(s.x,s.y*uRes.x/uRes.y,0,1); ivec2 q=ivec2((s.xy*.5*uRes.x+.5*uRes)); float z=texelFetch(uNrm,clamp(q,ivec2(0),ivec2(uRes)-1),0).w; if(z>s.z-.5){ gl_PointSize=max(3.,uRes.x*uLed[id].w/s.z); vC=vec4(uLedC[id],1.); } return; }
  if(id<16){ // motes close to the lens, far out of focus
    vec2 q=vec2(fract(h(i)+uT*(.004+.006*h(i+3.))*(h(i+7.)>.5?1.:-1.)),fract(h(i+1.)+uT*(.003+.004*h(i+4.))))*2.4-1.2; q+=.05*vec2(sin(uT*.21+i),cos(uT*.17+i*2.)); float r=uRes.x*(.006+.012*h(i+2.)); gl_Position=vec4(q,0,1); gl_PointSize=r; float e=smoothstep(1.2,.9,max(abs(q.x),abs(q.y))); vC=vec4(vec3(.0006+.0042*uIR)*e*(.2+h(i+5.)),2.); return; }
  int L=id%3; vec3 a=vec3(h(i),h(i+.37),h(i+.71)), v=vec3(h(i+1.3)-.5,-.35-.5*h(i+1.7),h(i+1.9)-.5)*.018; vec3 f=fract(a+v*uT);
  P=uLamp[L].xyz+vec3((f.x-.5)*7.,-.25-f.y*5.,(f.z-.5)*7.)+.22*vec3(sin(uT*.23+i),sin(uT*.31+i*1.7)*.6,cos(uT*.19+i*2.3));
  vec3 s=proj(P); if(s.z<0.) { gl_Position=vec4(9.); return; } gl_Position=vec4(s.x,s.y*uRes.x/uRes.y,0,1); ivec2 q=ivec2(s.xy*.5*uRes.x+.5*uRes); if(any(lessThan(q,ivec2(0)))||q.x>=int(uRes.x)||q.y>=int(uRes.y)||texelFetch(uNrm,q,0).w<s.z){ vC=vec4(0); return; }
  vec3 w=uLamp[L].xyz-P; float d2=dot(w,w)+.3; float e=smoothstep(0.,.12,f.y)*smoothstep(1.,.85,f.y)*smoothstep(0.,.1,f.x)*smoothstep(1.,.9,f.x)*smoothstep(0.,.1,f.z)*smoothstep(1.,.9,f.z);
  float tw=.45+.55*sin(uT*(.6+h(i+2.2))+i*5.); vC=vec4(uLampC[L]*uLamp[L].w*max(w.y,0.)/sqrt(d2)/d2*e*max(tw,0.)*(.25+1.5*pow(h(i+9.),3.))*uDust/max(s.z*.4,1.),3.); gl_PointSize=4.+2.*h(i+4.4); }`
  const FS_DUST =
    HEAD +
    `in vec4 vC; out vec4 o0; void main(){ if(vC.w==0.) discard; float r=length(gl_PointCoord-.5)*2.; float a = vC.w>1.5&&vC.w<2.5 ? smoothstep(1.,.35,r) : exp(-r*r*2.6)*smoothstep(1.,.7,r)*.42; o0=vec4(vC.rgb*a,0.); }`
  const FS_DOWN =
    HEAD +
    `uniform sampler2D uT0; uniform vec2 uPx; out vec4 o0; void main(){ vec2 u=gl_FragCoord.xy*uPx; vec2 e=uPx*.25; o0=min((texture(uT0,u+e)+texture(uT0,u-e)+texture(uT0,u+vec2(e.x,-e.y))+texture(uT0,u+vec2(-e.x,e.y)))*.25,vec4(12.)); }`
  const FS_BLUR =
    HEAD +
    `uniform sampler2D uT0; uniform vec2 uDir; out vec4 o0; void main(){ vec2 s=vec2(textureSize(uT0,0)),u=gl_FragCoord.xy/s; vec4 c=vec4(0); float w=0.; for(int i=-6;i<=6;i++){ float g=exp(-float(i*i)/14.); c+=g*texture(uT0,u+uDir*float(i)/s); w+=g; } o0=c/w; }`
  // lens + sensor + in-camera processing -> YCbCr
  const FS_SENSOR =
    HEAD +
    `
uniform sampler2D uT0,uB0,uB1,uNoise; uniform vec2 uRes; uniform float uExp,uMono,uGain,uRow; uniform vec4 uN0,uN1; out vec4 o0;
vec3 tone(vec3 x){ x=max(x*uExp-.0016,0.); float l=lum(x); float k=l<.55?l:.55+(1.-exp(-(l-.55)/.42))*.42; vec3 y=x*(k/max(l,1e-5)); y=mix(y,vec3(lum(y)),smoothstep(.5,1.15,l)*.75); y=min(y,1.); return mix(1.099*pow(max(y,.018),vec3(.45))-.099,y*4.5,vec3(lessThan(y,vec3(.018)))); }
vec3 px(vec2 u){ vec3 c=texture(uT0,u).rgb*.93+texture(uB0,u).rgb*.05+texture(uB1,u).rgb*.022; if(uMono>.5) c=vec3(dot(c,vec3(.42,.42,.16))); return c; }
void main(){ vec2 fc=gl_FragCoord.xy,u=fc/uRes,e=1./uRes; vec2 q=(fc-.5*uRes)/(.5*uRes.x); float r2=dot(q,q);
  float vg=1.-.34*r2-.10*r2*r2; vec2 ca=q*r2*.55*e; vec3 hd=px(u); hd.r=mix(hd.r,px(u+ca*2.).r,1.-uMono); hd.b=mix(hd.b,px(u-ca*2.).b,1.-uMono);
  vec3 b=.25*(px(u+vec2(e.x,0)*1.5)+px(u-vec2(e.x,0)*1.5)+px(u+vec2(0,e.y)*1.5)+px(u-vec2(0,e.y)*1.5)); hd=mix(hd,b,.30+.25*min(r2,1.)); hd*=vg*(1.+uRow*sin(u.y*7.+uN1.x*6.2832));
  vec3 wide=.25*(px(u+vec2(e.x,e.y)*2.6)+px(u-vec2(e.x,e.y)*2.6)+px(u+vec2(e.x,-e.y)*2.6)+px(u-vec2(e.x,-e.y)*2.6))*vg;
  vec3 c=tone(hd), s=c-tone(wide); c+=clamp(s*.38,-.05,.05);                                       // in-camera sharpening halo
  float l=lum(c); vec3 y=vec3(l,(c.b-l)/1.8556,(c.r-l)/1.5748);
  float n1=texture(uNoise,fc/512.+uN0.xy).b-.5, n2=texture(uNoise,fc*.41/512.+uN0.zw).b-.5, n3=texture(uNoise,fc*.13/512.+uN1.yz).b-.5, n4=texture(uNoise,fc*.13/512.+uN1.zw).b-.5;
  float col=texture(uNoise,vec2(fc.x/512.,.37)).b-.5; float am=uGain*(.052*exp(-l*4.2)+.012);
  y.x+=am*(n1*.75+n2*.95)+col*.0045*uGain*exp(-l*5.); y.yz+=vec2(n3,n4)*.034*uGain*exp(-l*4.5)*(1.-uMono); y.yz*=(1.-uMono)*mix(.55,.86,smoothstep(.04,.3,l)); y.x=y.x*.955+.024;
  o0=vec4(y,1.); }`
  // 8x8 DCT, luma at full resolution and chroma at half (4:2:0)
  const DCT = `uniform sampler2D uT0; out vec4 o0; float cs(float u){ return u<.5?.35355339:.5; }
float F(ivec2 p,int c){ ivec2 s=textureSize(uT0,0)-1; return texelFetch(uT0,min(p,s),0)[c]; }`
  const dctPass = (axis, inv, quant) =>
    HEAD +
    DCT +
    `${quant ? 'uniform float uQ;' : ''}
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); const ivec2 A=ivec2(${axis ? '0,1' : '1,0'}); int k=p.${axis ? 'y' : 'x'}; int b8=(k>>3)<<3, u8=k&7, b16=(k>>4)<<4, u16_=(k&15)>>1; vec3 s=vec3(0); ivec2 q=p*(1-A);
 for(int i=0;i<8;i++){ float fi=float(i); ${
   inv
     ? `float w=cs(fi)*cos((2.*float(u8)+1.)*fi*PI/16.), v=cs(fi)*cos((2.*float(u16_)+1.)*fi*PI/16.); s.x+=w*F(q+A*(b8+i),0); ivec2 r=q+A*(b16+2*i); s.y+=v*F(r,1); s.z+=v*F(r,2);`
     : `float w=cs(float(u8))*cos((2.*fi+1.)*float(u8)*PI/16.), v=cs(float(u16_))*cos((2.*fi+1.)*float(u16_)*PI/16.); s.x+=w*F(q+A*(b8+i),0); ivec2 r=q+A*(b16+2*i); s.y+=v*.5*(F(r,1)+F(r+A,1)); s.z+=v*.5*(F(r,2)+F(r+A,2));`
 } }
 ${quant ? `vec2 uv=vec2(float(p.x&7),float(p.y&7)), uc=vec2(float((p.x&15)>>1),float((p.y&15)>>1)); float f=uv.x+uv.y, g=uc.x+uc.y; float ql=uQ*(.010+.0062*f+.0011*f*f), qc=uQ*(.016+.013*g+.003*g*g); s.x=sign(s.x)*floor(abs(s.x)/ql+(f<.5?.5:.36))*ql; s.yz=sign(s.yz)*floor(abs(s.yz)/qc+(g<.5?.5:.33))*qc;` : ''}
 o0=vec4(s,1.); }`
  // macroblock decision: unchanged blocks are skipped, as an inter-coded stream would
  const FS_SKIP =
    HEAD +
    `uniform sampler2D uT0,uT1; uniform float uKey,uThr; out vec4 o0; void main(){ if(uKey>.5){ o0=vec4(1); return; } ivec2 b=ivec2(gl_FragCoord.xy)*16,s=textureSize(uT0,0)-1; float d=0.,m=0.; for(int y=0;y<8;y++)for(int x=0;x<8;x++){ ivec2 q=min(b+ivec2(x,y)*2,s); float e=texelFetch(uT0,q,0).x-texelFetch(uT1,q,0).x; d+=abs(e); m+=e; } o0=vec4(d/64.+abs(m)/64.*2.>uThr?1.:0.); }`
  const FS_PFRAME =
    HEAD +
    `uniform sampler2D uT0,uT1,uT2; out vec4 o0; void main(){ ivec2 p=ivec2(gl_FragCoord.xy); float k=texelFetch(uT2,p>>4,0).x; o0=k>.5?texelFetch(uT0,p,0):texelFetch(uT1,p,0); }`
  const FS_SHOW =
    HEAD +
    `uniform sampler2D uT0; uniform vec2 uOut; uniform float uFade; out vec4 o0;
vec4 cub(float v){ vec4 n=vec4(1,2,3,4)-v,s=n*n*n; float x=s.x,y=s.y-4.*s.x,z=s.z-4.*s.y+6.*s.x; return vec4(x,y,z,6.-x-y-z)/6.; }
vec3 bi(vec2 u){ vec2 sz=vec2(textureSize(uT0,0)),iz=1./sz; u=u*sz-.5; vec2 f=fract(u); u-=f; vec4 x=cub(f.x),y=cub(f.y); vec4 c=u.xxyy+vec2(-.5,1.5).xyxy, s=vec4(x.xz+x.yw,y.xz+y.yw), o=(c+vec4(x.yw,y.yw)/s)*iz.xxyy; float a=s.x/(s.x+s.y),b=s.z/(s.z+s.w); return mix(mix(texture(uT0,o.yw).rgb,texture(uT0,o.xw).rgb,a),mix(texture(uT0,o.yz).rgb,texture(uT0,o.xz).rgb,a),b); }
void main(){ vec2 u=gl_FragCoord.xy/uOut; vec3 y=mix(bi(u),texture(uT0,u).rgb,.55); vec3 c=vec3(y.x+1.5748*y.z,y.x-.1873*y.y-.4681*y.z,y.x+1.8556*y.y); o0=vec4(clamp(c,0.,1.)*uFade,1.); }`
  /* ------------------------------------------------------------------ *
   *  6. RUNTIME
   * ------------------------------------------------------------------ */
  const FPS = 15,
    SCHED = [0, 1, 2, 7, 0, 3, 1, 4, 2, 0, 5, 1, 3, 6, 2, 7, 0, 1, 3, 2],
    CYCLES = 24,
    TOTAL = SCHED.length * CYCLES
  const LENS = [0.9, 0.15, 0.03, 0],
    EYE = [1.0, 5.95, 0.9],
    YAW = 0.66,
    PITCH = -0.25,
    ROLL = 0.011
  const CAMM = (() => {
    const cy = Math.cos(YAW),
      sy = Math.sin(YAW),
      cp = Math.cos(PITCH),
      sp = Math.sin(PITCH)
    const f = [sy * cp, sp, cy * cp] // columns: right, up, back
    let r = [-cy, 0, sy],
      u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
    const c = Math.cos(ROLL),
      s = Math.sin(ROLL)
    const r2 = r.map((v, i) => v * c + u[i] * s),
      u2 = u.map((v, i) => u[i] * c - r[i] * s)
    return [...r2, ...u2, -f[0], -f[1], -f[2]]
  })()
  let gl,
    W,
    H,
    S,
    mono = false,
    lost = false,
    full32 = true

  function program(vs, fs) {
    const p = gl.createProgram()
    for (const [t, s] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const h = gl.createShader(t)
      gl.shaderSource(h, s)
      gl.compileShader(h)
      gl.attachShader(p, h)
      p['s' + t] = h
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(
        'Shader: ' +
          [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER]
            .map((t) => gl.getShaderInfoLog(p['s' + t]))
            .join('\n') +
          gl.getProgramInfoLog(p),
      )
    const u = {}
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS)
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i),
        nm = a.name.replace(/\[0\]$/, '')
      u[nm] = { l: gl.getUniformLocation(p, a.name), t: a.type }
    }
    return { p, u }
  }
  function use(P, vals) {
    gl.useProgram(P.p)
    let unit = 0
    for (const k in P.u) {
      const { l, t } = P.u[k],
        v = vals[k]
      if (t === gl.SAMPLER_2D) {
        gl.activeTexture(gl.TEXTURE0 + unit)
        gl.bindTexture(gl.TEXTURE_2D, v || null)
        gl.uniform1i(l, unit++)
        continue
      }
      if (v === undefined) continue
      switch (t) {
        case gl.FLOAT:
          gl.uniform1f(l, v)
          break
        case gl.INT:
          gl.uniform1i(l, v)
          break
        case gl.UNSIGNED_INT:
          gl.uniform1ui(l, v >>> 0)
          break
        case gl.FLOAT_VEC2:
          gl.uniform2fv(l, v)
          break
        case gl.FLOAT_VEC3:
          gl.uniform3fv(l, v)
          break
        case gl.FLOAT_VEC4:
          gl.uniform4fv(l, v)
          break
        case gl.FLOAT_MAT3:
          gl.uniformMatrix3fv(l, false, v)
          break
      }
    }
  }
  function tex(w, h, int, fmt, type, filter, data) {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, int, w, h, 0, fmt, type, data || null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MAG_FILTER,
      filter === gl.LINEAR_MIPMAP_LINEAR ? gl.LINEAR : filter,
    )
    const w0 =
      filter === gl.LINEAR_MIPMAP_LINEAR || (data && type === gl.UNSIGNED_BYTE)
        ? gl.REPEAT
        : gl.CLAMP_TO_EDGE
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w0)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w0)
    return t
  }
  const f32 = (w, h, d) => tex(w, h, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST, d),
    f16 = (w, h, flt = gl.LINEAR) => tex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, flt)
  function target(w, h, n, mk) {
    const t = Array.from({ length: n }, () => mk(w, h)),
      f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    t.forEach((x, i) =>
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, x, 0),
    )
    gl.drawBuffers(t.map((_, i) => gl.COLOR_ATTACHMENT0 + i))
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('This GPU cannot render to floating-point targets.')
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    return { f, t, w, h }
  }
  const free = (T) => {
    T.t.forEach((x) => gl.deleteTexture(x))
    gl.deleteFramebuffer(T.f)
  }
  function draw(P, T, vals, scissor) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, T ? T.f : null)
    gl.viewport(0, 0, T ? T.w : canvas.width, T ? T.h : canvas.height)
    if (scissor) {
      gl.enable(gl.SCISSOR_TEST)
      gl.scissor(0, scissor[0], T.w, scissor[1])
    }
    use(P, vals)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (scissor) gl.disable(gl.SCISSOR_TEST)
  }

  /* The static light transport was solved once with the path tracer below and is embedded at the end of
   * this file as seven small images (8 light groups x diffuse, reflection and emission, plus albedo).
   * Add ?live=1 to the address to ignore that data and trace the lighting in the browser instead. */
  const LIVE = new URLSearchParams(location.search).has('live')
  async function embedded() {
    if (LIVE) return null
    const j = {
        w: 1280,
        h: 720,
        spp: [120, 120, 120, 40, 20, 20, 20, 20],
        max: {
          d0: [0.844238, 0.401367, 0.43335, 0.0032692],
          d1: [0.00368118, 0.0233154, 0.00484085, 0.0118408],
          s0: [0.0777588, 0.029892, 0.0392456, 0.00233841],
          s1: [0.00642014, 0.000892162, 0.00152588, 0.0373535],
          e0: [180.104, 137.5, 101.406, 0.0951146],
          e1: [0.402334, 1.12396, 1.08173, 1e-6],
        },
        img: {
          d0: 'warehouse-d0.webp',
          d1: 'warehouse-d1.webp',
          s0: 'warehouse-s0.webp',
          s1: 'warehouse-s1.webp',
          e0: 'warehouse-e0.webp',
          e1: 'warehouse-e1.webp',
          alb: 'warehouse-alb.webp',
        },
      },
      im = {}
    await Promise.all(
      Object.keys(j.img).map(
        (k) =>
          new Promise((ok, no) => {
            const i = new Image()
            i.onload = () => {
              im[k] = i
              ok()
            }
            i.onerror = () => no(new Error('image ' + k))
            i.src = new URL(j.img[k], import.meta.url).href
          }),
      ),
    )
    return { w: j.w, h: j.h, max: j.max, im }
  }
  const FS_UNPACK =
    HEAD +
    `uniform sampler2D uT0; uniform vec4 uMax; uniform vec2 uRes; uniform int uMode; out vec4 o0; void main(){ ivec2 p=ivec2(gl_FragCoord.xy),r=ivec2(uRes); if(uMode==1){ vec3 c=texelFetch(uT0,p,0).rgb; o0=vec4(c*c,1.); return; }
  vec4 v=vec4(texelFetch(uT0,p,0).r,texelFetch(uT0,p+ivec2(r.x,0),0).r,texelFetch(uT0,p+ivec2(0,r.y),0).r,texelFetch(uT0,p+r,0).r); v*=v; o0=v*v*uMax; }`

  function init(w, h, bk) {
    W = w
    H = h
    const s = (S = {})
    s.t0 = performance.now()
    const scene = buildScene(),
      bvh = buildBVH(scene.prims),
      N = scene.prims.length
    const pr = new Float32Array(1024 * Math.ceil((N * 5) / 1024) * 4)
    bvh.order.forEach((pi, i) => {
      const p = scene.prims[pi]
      pr.set([...p.rows, p.type, p.mat, p.seed, p.p, ...p.col, p.rough], i * 20)
    })
    const lg = [],
      lr = []
    for (const L of scene.lights) {
      const tot = L.reduce((a, l) => a + l.pw, 0)
      lr.push([lg.length / 16, L.length])
      let c = 0
      for (const l of L) {
        c += l.pw / tot
        lg.push(...l.c, l.pw / tot, ...l.u, c, ...l.v, l.Le, ...l.n, l.type)
      }
    }
    s.stats = { prims: N, nodes: bvh.nodes }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    s.bvh = f32(1024, bvh.rows, bvh.data)
    s.prim = f32(1024, pr.length / 4096, pr)
    s.light = f32(lg.length / 4, 1, new Float32Array(lg))
    s.lr = lr
    const nz = makeNoise()
    s.noise = tex(nz.N, nz.N, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, nz.data)
    const up = (c) => {
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      return t
    }
    if (bk) {
      s.fa =
        s.fb =
        s.atlas =
          tex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST, new Uint8Array(4))
    } else {
      const [fa, fb] = makeFloor()
      s.fa = up(fa)
      s.fb = up(fb)
      fa.width = fb.width = 1
      s.atlas = up(makeAtlas())
    }
    s.common = {
      uBvh: s.bvh,
      uPrim: s.prim,
      uLight: s.light,
      uNoise: s.noise,
      uFloorA: s.fa,
      uFloorB: s.fb,
      uAtlas: s.atlas,
      uCam: CAMM,
      uEye: EYE,
      uRes: [W, H],
      uLens: LENS,
    }
    const P = (s.P = {
      ...(bk
        ? { unpack: program(VS, FS_UNPACK) }
        : {
            gbuf: program(VS, FS_GBUF),
            path: program(VS, FS_PATH),
            demod: program(VS, FS_DEMOD),
            atrous: program(VS, FS_ATROUS),
          }),
      geom: program(VS, FS_GEOM),
      head: program(VS, FS_HEADLIGHT),
      comp: program(VS, FS_COMP),
      dust: program(VS_DUST, FS_DUST),
      down: program(VS, FS_DOWN),
      blur: program(VS, FS_BLUR),
      sensor: program(VS, FS_SENSOR),
      d1: program(VS, dctPass(0, 0, 0)),
      d2: program(VS, dctPass(1, 0, 1)),
      d3: program(VS, dctPass(0, 1, 0)),
      d4: program(VS, dctPass(1, 1, 0)),
      skip: program(VS, FS_SKIP),
      pf: program(VS, FS_PFRAME),
      show: program(VS, FS_SHOW),
    })
    s.geom = target(W, H, 2, full32 ? f32 : (a, b) => f16(a, b, gl.NEAREST))
    draw(P.geom, s.geom, s.common)
    if (bk) {
      const un = (k, mode) => {
        const t = gl.createTexture()
        gl.bindTexture(gl.TEXTURE_2D, t)
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bk.im[k])
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
        const T = target(W, H, 1, (a, b) => f16(a, b, gl.NEAREST))
        draw(P.unpack, T, { uT0: t, uMax: bk.max[k] || [1, 1, 1, 1], uRes: [W, H], uMode: mode })
        gl.deleteTexture(t)
        gl.deleteFramebuffer(T.f)
        return T.t[0]
      }
      s.lit = { t: ['d0', 'd1', 's0', 's1'].map((k) => un(k, 0)) }
      s.e0 = un('e0', 0)
      s.e1 = un('e1', 0)
      s.alb = un('alb', 1)
      s.done = s.ready = s.key = true
    } else {
      s.acc = [target(W, H, 4, f32), target(W, H, 4, f32)]
      s.gb = [target(W, H, 3, f32), target(W, H, 3, f32)]
      s.den = [
        target(W, H, 4, (a, b) => f16(a, b, gl.NEAREST)),
        target(W, H, 4, (a, b) => f16(a, b, gl.NEAREST)),
      ]
      s.n = new Array(8).fill(0)
      s.pass = 0
      s.gpass = 0
      s.row = 0
      s.tiles = 8
      s.per = 1
      s.done = false
      s.ready = false
    }
    s.hdr = target(W, H, 1, f16)
    s.b0 = [target(W >> 2, H >> 2, 1, f16), target(W >> 2, H >> 2, 1, f16)]
    s.b1 = [target(W >> 4, H >> 4, 1, f16), target(W >> 4, H >> 4, 1, f16)]
    s.head = target(W, H, 1, f16)
    s.yc = target(W, H, 1, f16)
    s.dct = [target(W, H, 1, f16), target(W, H, 1, f16)]
    s.skip = target(Math.ceil(W / 16), Math.ceil(H / 16), 1, f16)
    s.dec = [target(W, H, 1, f16), target(W, H, 1, f16)]
    s.frame = 0
    s.fade = 1
  }

  /* ---- progressive light transport ---------------------------------- */
  const PHI = (() => {
    let x = 1.1
    for (let i = 0; i < 30; i++) x = Math.pow(1 + x, 1 / 9)
    return Array.from({ length: 8 }, (_, i) => Math.pow(1 / x, i + 1))
  })()
  function bakeSlice() {
    const s = S,
      P = s.P,
      rows = Math.ceil(H / s.tiles),
      y = s.row * rows,
      sc = [y, Math.min(rows, H - y)],
      g = SCHED[s.pass % SCHED.length],
      n = s.n[g],
      A = s.acc[s.pass & 1],
      B = s.acc[(s.pass + 1) & 1]
    const q = (k) => [0, 1, 2, 3].map((i) => (PHI[i + k] * (n + 1)) % 1)
    draw(
      P.path,
      B,
      {
        ...s.common,
        uD0: A.t[0],
        uD1: A.t[1],
        uS0: A.t[2],
        uS1: A.t[3],
        uG: g,
        uLo: s.lr[g][0],
        uLc: s.lr[g][1],
        uInv: 1 / (n + 1),
        uSeed: s.pass * 977 + 13,
        uQ0: q(0),
        uQ1: q(4),
        uClamp: [0.35, 0.35, 0.35, 0.02, 0.05, 0.02, 0.04, 0.05][g],
      },
      sc,
    )
    if (++s.row >= s.tiles) {
      s.row = 0
      s.n[g]++
      s.pass++
      if (s.gpass < 96) {
        const a = s.gb[s.gpass & 1],
          b = s.gb[(s.gpass + 1) & 1],
          i = s.gpass
        let u = (i * 0.7548776662 + 0.5) % 1,
          v = (i * 0.5698402909 + 0.5) % 1
        const r = 0.52 * Math.sqrt(-2 * Math.log(Math.max(u, 1e-4)))
        draw(P.gbuf, b, {
          ...s.common,
          uP0: a.t[0],
          uP1: a.t[1],
          uP2: a.t[2],
          uInv: 1 / (i + 1),
          uJit: [
            Math.max(-1.4, Math.min(1.4, r * Math.cos(6.2832 * v))),
            Math.max(-1.4, Math.min(1.4, r * Math.sin(6.2832 * v))),
          ],
        })
        s.gpass++
      }
      return true
    }
    return false
  }
  function resolve() {
    const s = S,
      P = s.P,
      A = s.acc[s.pass & 1],
      Q = s.gb[s.gpass & 1]
    s.alb = Q.t[0]
    s.e0 = Q.t[1]
    s.e1 = Q.t[2]
    draw(P.demod, s.den[0], { uD0: A.t[0], uD1: A.t[1], uS0: A.t[2], uS1: A.t[3], uAlb: s.alb })
    let c = 0
    const sg = (i) => s.n.map((n) => Math.min(6, 7 / Math.sqrt(Math.max(n, 1))) / (1 + i * 0.6))
    for (let i = 0; i < 5; i++) {
      const v = sg(i),
        a = s.den[c],
        b = s.den[1 - c]
      draw(P.atrous, b, {
        uD0: a.t[0],
        uD1: a.t[1],
        uS0: a.t[2],
        uS1: a.t[3],
        uPos: s.geom.t[0],
        uNrm: s.geom.t[1],
        uStep: 1 << i,
        uSig0: v.slice(0, 4),
        uSig1: v.slice(4),
        uSpecOn: i < 3 ? 1 : 0,
      })
      c = 1 - c
    }
    s.lit = s.den[c]
    s.key = true
  }

  /* ---- projection used for the moving parts -------------------------- */
  function project(P) {
    const d = [P[0] - EYE[0], P[1] - EYE[1], P[2] - EYE[2]],
      q = [0, 1, 2].map((i) => d[0] * CAMM[i * 3] + d[1] * CAMM[i * 3 + 1] + d[2] * CAMM[i * 3 + 2])
    const ux = q[0] / -q[2] / LENS[0],
      uy = q[1] / -q[2] / LENS[0],
      ru = Math.hypot(ux, uy)
    let r = ru
    for (let i = 0; i < 8; i++) {
      const a = r * r
      r -=
        (r * (1 + LENS[1] * a + LENS[2] * a * a) - ru) / (1 + 3 * LENS[1] * a + 5 * LENS[2] * a * a)
    }
    const k = ru > 1e-6 ? r / ru : 1
    return [ux * k * 0.5 * W + 0.5 * W, uy * k * 0.5 * W + 0.5 * H, Math.hypot(...d)]
  }
  const boxOf = (p, m) => [
    Math.min(...p.map((v) => v[0])) - m,
    Math.min(...p.map((v) => v[1])) - m,
    Math.max(...p.map((v) => v[0])) + m,
    Math.max(...p.map((v) => v[1])) + m,
  ]

  /* ---- things that happen, rarely ------------------------------------ */
  const ev = {
    r: rngFrom((Date.now() & 0xffffff) + 1),
    car: null,
    nextCar: 0,
    fl: [],
    nextFl: 0,
    fv: 1,
    chg: 0,
    nextChg: 0,
    gust: 0,
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  function schedule(t) {
    const r = ev.r
    ev.car = null
    ev.fl = []
    ev.fv = 1
    ev.nextCar = t + 28 + r() * 40
    ev.nextFl = t + 9 + r() * 22
    ev.nextChg = t + 20 + r() * 40
  }
  function events(t) {
    const r = ev.r,
      o = {}
    if (t > ev.nextFl) {
      let k = t
      const n = 2 + ((r() * 5) | 0)
      ev.fl = []
      for (let i = 0; i < n; i++) {
        const d = 0.05 + r() * 0.13
        ev.fl.push([k, k + d, 0.42 + r() * 0.45])
        k += d + 0.04 + r() * 0.35
      }
      ev.nextFl = k + 18 + r() * 65
    }
    let f = 1
    if (!calm.matches) for (const [a, b, v] of ev.fl) if (t >= a && t < b) f = v
    ev.fv += (f - ev.fv) * 0.75
    o.flick = ev.fv * (1 - 0.018 * Math.sin(t * 1.7) * Math.sin(t * 0.53))
    if (!ev.car && t > ev.nextCar) {
      ev.car = { t0: t, dur: 8 + r() * 4, dir: r() < 0.7 ? 1 : -1, far: r() }
    }
    o.head = null
    if (ev.car) {
      const k = Math.max(0, (t - ev.car.t0) / ev.car.dur)
      if (k >= 1) {
        ev.car = null
        ev.nextCar = t + 75 + r() * 150
      } else {
        const e = Math.min(1, k / 0.2) * Math.min(1, (1 - k) / 0.25),
          u = ev.car.dir > 0 ? k : 1 - k,
          z = -16 + u * 70,
          an = ev.car.dir > 0 ? -0.35 + u * 0.95 : 0.35 - (1 - u) * 1.1 + 0.1
        const ee = e * e * (3 - 2 * e)
        o.head = {
          e: ee,
          pos: [24 + 30 + ev.car.far * 8, 8.6, z],
          dir: [
            -Math.cos(an - 0.05),
            -0.085,
            ev.car.dir > 0 ? Math.sin(0.75 - u * 1.15) : -Math.sin(0.75 - (1 - u) * 1.15),
          ],
        }
        const l = Math.hypot(...o.head.dir)
        o.head.dir = o.head.dir.map((v) => v / l)
      }
    }
    if (t > ev.nextChg) {
      ev.chg = 1 - ev.chg
      ev.nextChg = t + (ev.chg ? 18 + r() * 30 : 45 + r() * 90)
    }
    return o
  }

  /* ---- one video frame ----------------------------------------------- */
  const LAMPS = FIX.filter((f) => f.g >= 0).sort((a, b) => a.g - b.g)
  let gain = 1,
    T0 = null
  function frame(now) {
    const s = S,
      P = s.P
    if (T0 === null) {
      T0 = now
      schedule(0)
    }
    const t = (now - T0) / 1000,
      E = events(t),
      sm = (a, b) => a.map((v) => v * b),
      h = E.head
    const HC = [1.0, 0.95, 0.84],
      he = h ? h.e : 0
    const pulse = ev.chg ? 1 : 0.55 + 0.45 * Math.max(0, Math.sin(t * 2.1))
    const Gc = [
      [1.0, 0.965, 0.8],
      [1.0, 0.9, 0.7],
      sm([0.9, 1.0, 0.88], E.flick),
      [0.62 + he * 1.1, 0.72 + he * 1.05, 0.88 + he * 0.92],
      [0.18, 1.0, 0.42],
      sm(ev.chg ? [0.18, 1, 0.28] : [1, 0.52, 0.08], pulse),
      [1.0 + he * 1.6, 0.68 + he * 1.6, 0.38 + he * 1.4],
      [1.0, 0.66, 0.34],
    ].map((c, i) => sm(c, TUNE.g[i]))
    const AREA = 0.408,
      lamp = LAMPS.flatMap((f) => [f.x, f.y - 0.075, f.z, f.Le * AREA]),
      lampC = LAMPS.flatMap((f) => Gc[f.g])
    if (h)
      draw(P.head, s.head, {
        ...s.common,
        uPos: s.geom.t[0],
        uNrm: s.geom.t[1],
        uH0: h.pos,
        uHd: h.dir,
        uSeedF: Math.random(),
      })
    // hanging power drop and loose stretch film
    const sw = (a, b) => Math.sin(t * a + b),
      cab = []
    for (let i = 0; i < 12; i++) {
      const kk = i === 11 ? 1.0 : Math.min(0.955, (i / 10) * 0.955)
      const a = kk * kk
      cab.push(
        project([
          14.9 + 0.055 * a * sw(1.31, 0) + 0.018 * a * sw(2.9, 1),
          8.15 - kk * 5.75,
          11.2 + 0.04 * a * sw(1.24, 1.1) + 0.02 * a * sw(0.37, 2),
        ]),
      )
    }
    const gu = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * sw(0.23, 0.4) * sw(0.11, 1), 2),
      film = []
    for (let i = 0; i < 8; i++) {
      const k = i / 7
      film.push(
        project([
          WRAP[0] - 0.56 - 0.06 * k - 0.1 * k * gu * (1 + 0.6 * sw(2.3, -k * 3)),
          1.02 - 0.86 * k + 0.05 * k * k * gu * sw(3.1, -k * 2),
          WRAP[2] - 0.5 + 0.09 * k * gu * sw(1.7, -k * 2.6),
        ]),
      )
    }
    const fb = []
    for (let i = 0; i < 8; i++) {
      const a = i * 0.7854
      fb.push(project([FANC[0] + 2.85 * Math.cos(a), FANC[1], FANC[2] + 2.85 * Math.sin(a)]))
    }
    draw(P.comp, s.hdr, {
      ...s.common,
      uD0: s.lit.t[0],
      uD1: s.lit.t[1],
      uS0: s.lit.t[2],
      uS1: s.lit.t[3],
      uE0: s.e0,
      uE1: s.e1,
      uAlb: s.alb,
      uPos: s.geom.t[0],
      uNrm: s.geom.t[1],
      uHead: s.head.t[0],
      uGc: Gc.flat(),
      uHeadCol: HC,
      uHeadW: h ? [he, ...h.pos] : [0, 0, 0, 0],
      uIR: mono ? 1 : 0,
      uLamp: lamp,
      uLampC: lampC,
      uFan: [...FANC, (t * 0.62) % 6.283185],
      uFanBox: boxOf(fb, 6),
      uExh: [(t * 1.9) % 6.283185, (t * 0.35) % 6.283185],
      uCable: cab.flat(),
      uCableBox: boxOf(cab, 14),
      uFilm: film.flat(),
      uFilmBox: boxOf(film, 14),
    })
    // dust and small indicator lamps
    const blink = (p, d, o) => ((t + o) % p < d ? 1 : 0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    use(P.dust, {
      ...s.common,
      uNrm: s.geom.t[1],
      uT: t % 8192,
      uDust: TUNE.dust,
      uIR: mono ? 1 : 0,
      uLamp: lamp,
      uLampC: lampC,
      uLed: [
        0.2, 1.86, 15.85, 0.12, 11.9, 7.55, 24.3, 0.1, 23.7, 1.55, 14.17, 0.1, 23.85, 2.9, 6.45,
        0.07,
      ],
      uLedC: [
        ...sm([0.05, 0.5, 0.08], 0.5),
        ...sm([1, 0.05, 0.03], blink(24, 0.12, 3) * 0.9),
        ...sm([0.5, 0.03, 0.02], 0.35),
        ...sm([0.6, 0.08, 0.04], 0.35),
      ],
    })
    gl.drawArrays(gl.POINTS, 0, 150)
    gl.disable(gl.BLEND)
    const bl = (src, A) => {
      draw(P.down, A[0], { uT0: src, uPx: [1 / A[0].w, 1 / A[0].h] })
      draw(P.blur, A[1], { uT0: A[0].t[0], uDir: [1, 0] })
      draw(P.blur, A[0], { uT0: A[1].t[0], uDir: [0, 1] })
    }
    bl(s.hdr.t[0], s.b0)
    bl(s.b0[0].t[0], s.b1)
    const want = 1 / (1 + he * 0.35)
    gain += (want - gain) * 0.08
    const R4 = () => [Math.random(), Math.random(), Math.random(), Math.random()],
      rb = R4()
    rb[0] = (t * 0.13) % 1
    draw(P.sensor, s.yc, {
      uT0: s.hdr.t[0],
      uB0: s.b0[0].t[0],
      uB1: s.b1[0].t[0],
      uNoise: s.noise,
      uRes: [W, H],
      uExp: TUNE.exp * gain * (mono ? 1.15 : 1),
      uMono: mono ? 1 : 0,
      uGain: TUNE.noise * (mono ? 1.25 : 1),
      uRow: 0.01,
      uN0: R4(),
      uN1: rb,
    })
    draw(P.d1, s.dct[0], { uT0: s.yc.t[0] })
    draw(P.d2, s.dct[1], { uT0: s.dct[0].t[0], uQ: TUNE.q })
    draw(P.d3, s.dct[0], { uT0: s.dct[1].t[0] })
    draw(P.d4, s.dct[1], { uT0: s.dct[0].t[0] })
    const key = s.key || s.frame % 60 === 0,
      A = s.dec[s.frame & 1],
      B = s.dec[(s.frame + 1) & 1]
    s.key = false
    draw(P.skip, s.skip, { uT0: s.dct[1].t[0], uT1: A.t[0], uKey: key ? 1 : 0, uThr: TUNE.skip })
    draw(P.pf, B, { uT0: s.dct[1].t[0], uT1: A.t[0], uT2: s.skip.t[0] })
    s.fade = Math.min(1, s.fade + 0.12)
    draw(P.show, null, { uT0: B.t[0], uOut: [canvas.width, canvas.height], uFade: s.fade })
    s.frame++
    s.now = t
  }
  const TUNE = {
    exp: 9.5,
    noise: 1.45,
    q: 1.15,
    skip: 0.0145,
    dust: 0.2,
    g: [0.9, 0.8, 0.9, 2.0, 1.4, 1, 1, 0.8],
  }

  /* ---- main loop ------------------------------------------------------ */
  let last = -100,
    lastRaf = 0
  function loop(now) {
    if (lost) return
    const s = S,
      dt = now - lastRaf
    lastRaf = now
    if (!s.done) {
      if (dt < 21 && s.tiles > 1) s.tiles = s.row === 0 ? Math.max(1, s.tiles >> 1) : s.tiles
      else if (dt < 19 && s.tiles === 1 && s.per < 4) s.per += 0.05
      else if (dt > 42) {
        if (s.per > 1) s.per = Math.max(1, s.per - 1)
        else if (s.row === 0) s.tiles = Math.min(24, s.tiles * 2)
      }
      for (let i = 0; i < Math.floor(s.per); i++)
        if (bakeSlice()) {
          const p = s.pass
          if (p === 20 || p === 40 || p === 80 || p === 160 || p === 300 || p === TOTAL) {
            resolve()
            if (!s.ready && p >= 40) {
              s.ready = true
            }
          }
          if (p >= TOTAL) {
            s.done = true
            s.bakeMs = performance.now() - s.t0
            s.acc.forEach(free)
            free(s.den[s.lit === s.den[0] ? 1 : 0])
            free(s.gb[(s.gpass + 1) & 1])
            break
          }
        }
    }
    if (s.ready && now - last >= 1000 / FPS - 4) {
      last = now - last > 400 ? now : last + 1000 / FPS
      frame(now)
    }
  }
  function size() {
    const a = 16 / 9,
      vw = innerWidth,
      vh = innerHeight,
      w = Math.min(vw, vh * a),
      d = Math.min(devicePixelRatio || 1, 2)
    canvas.style.margin = 'auto'
    canvas.style.width = w + 'px'
    canvas.style.height = w / a + 'px'
    const cw = Math.min(2560, Math.round(w * d))
    if (canvas.width !== cw) {
      canvas.width = cw
      canvas.height = Math.round(cw / a)
      last = -100
      if (S?.ready && !lost) frame(T0 + S.now * 1000)
    }
  }
  async function start() {
    gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    })
    if (!gl) return fail('This feed needs WebGL 2, which this browser or device does not provide.')
    full32 = !!gl.getExtension('EXT_color_buffer_float')
    if (!full32 && !gl.getExtension('EXT_color_buffer_half_float'))
      return fail(
        'This feed needs floating-point render targets, which this device does not provide.',
      )
    let bk = null
    try {
      bk = await embedded()
    } catch (e) {
      console.warn('Embedded lighting could not be decoded; tracing it live instead.', e)
    }
    const qr = bk ? bk.w : +new URLSearchParams(location.search).get('res') || 1280
    try {
      init(qr, bk ? bk.h : Math.round((qr * 9) / 16), bk)
    } catch (e) {
      console.error(e)
      return fail(e.message.slice(0, 400))
    }
    lost = false
    T0 = null
    last = -100
    lastRaf = 0
    function prepare(now) {
      if (lost) return
      if (!S.ready) {
        loop(now)
        requestAnimationFrame(prepare)
        return
      }
      last = -100
      lastRaf = 0
      play(loop)
    }
    prepare(0)
  }
  const btnIR = document.createElement('button')
  btnIR.type = 'button'
  btnIR.id = 'ir'
  btnIR.textContent = 'IR night mode'
  btnIR.title = 'Toggle infrared (M)'
  btnIR.setAttribute('aria-pressed', 'false')
  btnIR.setAttribute('aria-keyshortcuts', 'm')
  const controls = document.querySelector('.controls')
  if (controls) controls.append(btnIR)
  else document.body.append(btnIR)
  btnIR.style.borderColor = '#ffffff70'
  btnIR.onclick = () => setMono(!mono)
  function setMono(v) {
    mono = v
    btnIR.style.background = mono ? '#cde5db' : ''
    btnIR.style.color = mono ? '#16191c' : ''
    btnIR.setAttribute('aria-pressed', v)
    if (S) {
      S.key = true
      if (S.ready && !lost && T0 !== null) frame(T0 + S.now * 1000)
    }
  }
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
    const k = e.key.toLowerCase()
    if (k === 'm') setMono(!mono)
    else if (k === 'l' && !ev.car) ev.nextCar = 0
  })
  addEventListener('resize', size)
  size()
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
    fail('Signal lost. Reconnecting …')
  })
  canvas.addEventListener('webglcontextrestored', () => location.reload())
  requestAnimationFrame(() => setTimeout(start, 30))
}
try {
  startCamera()
} catch (error) {
  console.error(error)
  fail('The simulated camera could not start on this graphics driver.')
}
