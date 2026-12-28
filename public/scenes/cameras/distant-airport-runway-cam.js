import { cameraDisplay } from './display.js'
const { canvas, play, fail } = cameraDisplay('14')
function startCamera() {
  'use strict'
  ;(() => {
    /* ------------------------------------------------------------------ utilities */
    const Q = new URLSearchParams(location.search)
    const TAU = Math.PI * 2,
      DEG = Math.PI / 180
    let _s = Q.has('seed')
      ? [...Q.get('seed')].reduce(
          (h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619),
          2166136261,
        ) >>> 0
      : crypto.getRandomValues(new Uint32Array(1))[0]
    const rnd = () => {
      _s = (_s + 0x6d2b79f5) | 0
      let t = Math.imul(_s ^ (_s >>> 15), 1 | _s)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const rr = (a, b) => a + (b - a) * rnd()
    const rexp = (m) => -m * Math.log(1 - rnd() * 0.985)
    const pick = (a) => a[Math.floor(rnd() * a.length)]
    const clamp = (x, a, b) => (x < a ? a : x > b ? b : x)
    const lerp = (a, b, t) => a + (b - a) * t
    const smooth = (a, b, x) => {
      x = clamp((x - a) / (b - a), 0, 1)
      return x * x * (3 - 2 * x)
    }
    const toward = (x, t, d) => (x < t ? Math.min(x + d, t) : Math.max(x - d, t))

    /* Slowly wandering value: new random goal at random times, eased. Never repeats. */
    class Drift {
      constructor(a, b, hold, tau) {
        Object.assign(this, { a, b, hold, tau })
        this.v = rr(a, b)
        this.g = rr(a, b)
        this.m = this.v
        this.t = rr(0, hold)
      }
      step(dt) {
        if ((this.t -= dt) < 0) {
          this.g = rr(this.a, this.b)
          this.t = rr(0.5, 1.5) * this.hold
        }
        const k = 1 - Math.exp(-dt / this.tau)
        this.m += (this.g - this.m) * k
        this.v += (this.m - this.v) * k
        return this.v
      }
    }

    /* ------------------------------------------------------------------ airfield layout
   x: right of camera, y: up, z: away from camera (left-handed, matches the screen).
   The runway runs along z; traffic lands and departs toward the camera (-z). */
    const XB = 240,
      XR = 420,
      XA = 600,
      XC = 690 // near taxiway, runway, far taxiway, inner taxilane
    const ZT = 2500 // landing threshold (far end)
    const EXITS = [640, 1180, 1760, 2440] // connectors on the far side
    const NEAR_CONN = [900, 2440] // connectors on the near side
    const CAM = { x: 100, y: 18, z: 0, yaw: 14.2 * DEG, pitch: 1.45 * DEG, roll: 0.45 * DEG }
    const FPS = 20

    /* ------------------------------------------------------------------ mesh building */
    const cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ]
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
    const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
    const norm = (a) => {
      const l = Math.hypot(a[0], a[1], a[2]) || 1
      return [a[0] / l, a[1] / l, a[2] / l]
    }

    class Mesh {
      constructor() {
        this.v = []
        this.i = []
        this.n = 0
      }
      /* skin a list of closed rings with smooth normals */
      skin(rings, mat) {
        const N = rings.length,
          M = rings[0].length,
          b = this.n
        for (let i = 0; i < N; i++)
          for (let j = 0; j < M; j++) {
            const p = rings[i][j]
            let u = sub(rings[i][(j + 1) % M], rings[i][(j + M - 1) % M])
            const v = sub(rings[Math.min(i + 1, N - 1)][j], rings[Math.max(i - 1, 0)][j])
            let n = cross(u, v)
            if (Math.hypot(...n) < 1e-7) {
              const k = i < N / 2 ? Math.min(i + 1, N - 1) : Math.max(i - 1, 0)
              u = sub(rings[k][(j + 1) % M], rings[k][(j + M - 1) % M])
              n = cross(u, v)
            }
            n = norm(n)
            this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], mat)
          }
        for (let i = 0; i < N - 1; i++)
          for (let j = 0; j < M; j++) {
            const a = b + i * M + j,
              c = b + i * M + ((j + 1) % M),
              d = a + M,
              e = c + M
            this.i.push(a, c, d, c, e, d)
          }
        this.n += N * M
      }
      box(x0, x1, y0, y1, z0, z1, mat) {
        const f = (o, u, v, n) => {
          const b = this.n
          for (const [s, t] of [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ])
            this.v.push(
              o[0] + u[0] * s + v[0] * t,
              o[1] + u[1] * s + v[1] * t,
              o[2] + u[2] * s + v[2] * t,
              ...n,
              mat,
            )
          this.i.push(b, b + 1, b + 2, b, b + 2, b + 3)
          this.n += 4
        }
        const X = x1 - x0,
          Y = y1 - y0,
          Z = z1 - z0
        f([x0, y0, z0], [0, 0, Z], [0, Y, 0], [-1, 0, 0])
        f([x1, y0, z0], [0, 0, Z], [0, Y, 0], [1, 0, 0])
        f([x0, y0, z0], [X, 0, 0], [0, Y, 0], [0, 0, -1])
        f([x0, y0, z1], [X, 0, 0], [0, Y, 0], [0, 0, 1])
        f([x0, y1, z0], [X, 0, 0], [0, 0, Z], [0, 1, 0])
      }
      tube(a, b, ra, rb, mat, n = 12) {
        const d = norm(sub(b, a)),
          u = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
          w = cross(d, u)
        const ring = (c, r) =>
          Array.from({ length: n }, (_, k) => {
            const t = (k / n) * TAU
            return add(add(c, u, Math.cos(t) * r), w, Math.sin(t) * r)
          })
        this.skin([ring(a, ra * 0.02), ring(a, ra), ring(b, rb), ring(b, rb * 0.02)], mat)
      }
      /* body of revolution along -z from (x,y,z), profile = [distance, radius] */
      turned(x, y, z, prof, mat, n = 28, sy = 1) {
        this.skin(
          prof.map(([d, r]) =>
            Array.from({ length: n }, (_, k) => {
              const t = (k / n) * TAU
              return [x + Math.cos(t) * r, y + Math.sin(t) * r * sy, z - d]
            }),
          ),
          mat,
        )
      }
      /* lifting surface through stations {p: leading edge, c: chord, t: thickness, n: thickness dir, d: chord dir} */
      foil(st, mat) {
        const M = 22,
          prof = []
        for (let k = 0; k < M; k++) {
          const a = (k / M) * TAU,
            x = 0.5 * (1 + Math.cos(a))
          const y =
            5 *
            (0.2969 * Math.sqrt(x) -
              0.126 * x -
              0.3516 * x * x +
              0.2843 * x * x * x -
              0.1036 * x * x * x * x)
          prof.push([x, a <= Math.PI ? y : -y])
        }
        const ring = (s) =>
          prof.map(([x, y]) => add(add(s.p, s.d || [0, 0, -1], x * s.c), s.n, y * s.c * s.t))
        const tip = st[st.length - 1]
        this.skin([...st.map(ring), ring({ ...tip, t: tip.t * 0.05 })], mat)
      }
    }

    /* ------------------------------------------------------------------ aircraft
   Origin: on the ground under the main gear. Nose is +z, right wing is +x. Dimensions in metres. */
    const TYPES = {
      a320: {
        w: 26,
        L: 37.6,
        R: 1.98,
        H: 2.07,
        yc: 3.85,
        zN: 17.7,
        wb: 12.6,
        track: 7.6,
        rw: 0.58,
        wing: {
          zr: 6.6,
          yr: -1.15,
          cr: 7.3,
          xk: 6.3,
          ck: 4.5,
          ct: 1.55,
          b: 17.0,
          sw: 27,
          dih: 5.2,
          wl: 2.3,
        },
        eng: [[5.75, 1.85, 1.12, 4.6]],
        fin: { h: 5.9, cr: 6.0, ct: 2.0, sw: 40 },
        hs: { b: 6.2, cr: 3.9, ct: 1.3, sw: 32, y: 0.75 },
        vapp: 69,
        vr: 72,
        a0: 2.65,
        win: 1,
      },
      a321: {
        w: 12,
        L: 44.5,
        R: 1.98,
        H: 2.07,
        yc: 3.85,
        zN: 22.0,
        wb: 16.9,
        track: 7.6,
        rw: 0.62,
        wing: {
          zr: 7.0,
          yr: -1.15,
          cr: 7.4,
          xk: 6.3,
          ck: 4.7,
          ct: 1.55,
          b: 17.0,
          sw: 27,
          dih: 5.2,
          wl: 2.3,
        },
        eng: [[5.75, 1.85, 1.25, 4.9]],
        fin: { h: 5.9, cr: 6.0, ct: 2.0, sw: 40 },
        hs: { b: 6.2, cr: 3.9, ct: 1.3, sw: 32, y: 0.75 },
        vapp: 72,
        vr: 75,
        a0: 2.45,
        win: 1,
      },
      b738: {
        w: 24,
        L: 38.0,
        R: 1.88,
        H: 2.0,
        yc: 3.45,
        zN: 18.7,
        wb: 15.6,
        track: 5.7,
        rw: 0.56,
        wing: {
          zr: 6.4,
          yr: -1.1,
          cr: 7.6,
          xk: 5.7,
          ck: 4.6,
          ct: 1.6,
          b: 16.7,
          sw: 27.5,
          dih: 6,
          wl: 2.5,
        },
        eng: [[4.83, 1.62, 1.03, 4.4]],
        fin: { h: 7.0, cr: 6.6, ct: 2.0, sw: 39 },
        hs: { b: 7.1, cr: 4.0, ct: 1.2, sw: 34, y: 0.9 },
        vapp: 73,
        vr: 74,
        a0: 2.6,
        win: 1,
      },
      e190: {
        w: 14,
        L: 36.2,
        R: 1.5,
        H: 1.67,
        yc: 3.2,
        zN: 17.0,
        wb: 13.8,
        track: 5.9,
        rw: 0.52,
        wing: {
          zr: 5.6,
          yr: -0.95,
          cr: 6.0,
          xk: 5.0,
          ck: 3.8,
          ct: 1.3,
          b: 13.6,
          sw: 26,
          dih: 5.5,
          wl: 1.7,
        },
        eng: [[4.5, 1.6, 0.9, 3.8]],
        fin: { h: 5.7, cr: 5.4, ct: 1.9, sw: 38 },
        hs: { b: 6.0, cr: 3.3, ct: 1.2, sw: 30, y: 0.6 },
        vapp: 67,
        vr: 69,
        a0: 2.7,
        win: 1,
      },
      crj9: {
        w: 9,
        L: 36.2,
        R: 1.34,
        H: 1.36,
        yc: 2.45,
        zN: 20.3,
        wb: 17.2,
        track: 4.1,
        rw: 0.45,
        wing: {
          zr: 5.2,
          yr: -0.95,
          cr: 5.6,
          xk: 3.6,
          ck: 3.7,
          ct: 1.2,
          b: 12.0,
          sw: 27,
          dih: 3,
          wl: 1.3,
        },
        eng: [[2.35, 3.15, 0.72, 4.0, -5.6]],
        fin: { h: 3.9, cr: 5.0, ct: 3.4, sw: 42 },
        hs: { b: 4.3, cr: 2.9, ct: 1.3, sw: 32, y: 0, tee: 1 },
        vapp: 68,
        vr: 71,
        a0: 2.5,
        win: 1,
      },
      at72: {
        w: 9,
        L: 27.2,
        R: 1.38,
        H: 1.36,
        yc: 2.25,
        zN: 12.4,
        wb: 10.8,
        track: 4.1,
        rw: 0.42,
        prop: 1,
        wing: {
          zr: 1.9,
          yr: 1.3,
          cr: 2.65,
          xk: 4.9,
          ck: 2.6,
          ct: 1.5,
          b: 13.5,
          sw: 2.5,
          dih: 1,
          wl: 0,
          thick: 0.17,
        },
        eng: [[4.05, 3.45, 0.62, 4.6, 3.6]],
        fin: { h: 4.2, cr: 4.6, ct: 2.6, sw: 32 },
        hs: { b: 3.65, cr: 2.0, ct: 1.3, sw: 8, y: 0, tee: 1 },
        vapp: 57,
        vr: 55,
        a0: 1.95,
        win: 1,
      },
      a333: {
        w: 5,
        L: 63.7,
        R: 2.82,
        H: 2.82,
        yc: 5.0,
        zN: 32.0,
        wb: 25.4,
        track: 10.7,
        rw: 0.7,
        bogie: 1,
        wing: {
          zr: 13.0,
          yr: -1.5,
          cr: 11.8,
          xk: 9.6,
          ck: 7.4,
          ct: 2.3,
          b: 29.0,
          sw: 31.5,
          dih: 6,
          wl: 1.9,
        },
        eng: [[9.37, 2.75, 1.55, 6.6]],
        fin: { h: 8.9, cr: 9.0, ct: 3.2, sw: 42 },
        hs: { b: 9.7, cr: 6.0, ct: 2.0, sw: 34, y: 1.0 },
        vapp: 73,
        vr: 77,
        a0: 2.15,
        win: 1,
        heavy: 1,
      },
      b763f: {
        w: 5,
        L: 54.2,
        R: 2.52,
        H: 2.7,
        yc: 4.75,
        zN: 28.2,
        wb: 22.8,
        track: 9.3,
        rw: 0.62,
        bogie: 1,
        wing: {
          zr: 11.2,
          yr: -1.5,
          cr: 10.6,
          xk: 8.2,
          ck: 6.6,
          ct: 2.1,
          b: 23.8,
          sw: 33,
          dih: 6,
          wl: 0,
        },
        eng: [[7.9, 2.35, 1.38, 5.6]],
        fin: { h: 8.6, cr: 8.6, ct: 3.0, sw: 42 },
        hs: { b: 9.3, cr: 5.6, ct: 1.9, sw: 35, y: 1.0 },
        vapp: 74,
        vr: 77,
        a0: 2.2,
        win: 0,
        heavy: 1,
      },
      b744f: {
        w: 1.6,
        L: 69.0,
        R: 3.25,
        H: 3.4,
        yc: 5.4,
        zN: 33.5,
        wb: 25.6,
        track: 11.0,
        rw: 0.64,
        bogie: 1,
        hump: 1,
        wing: {
          zr: 14.5,
          yr: -1.7,
          cr: 14.0,
          xk: 11.8,
          ck: 9.0,
          ct: 3.2,
          b: 31.5,
          sw: 40,
          dih: 6.5,
          wl: 1.6,
        },
        eng: [
          [11.7, 2.35, 1.36, 5.6],
          [20.8, 3.1, 1.36, 5.6],
        ],
        fin: { h: 10.2, cr: 11.0, ct: 3.9, sw: 46 },
        hs: { b: 11.0, cr: 7.6, ct: 2.4, sw: 38, y: 1.2 },
        vapp: 77,
        vr: 80,
        a0: 2.05,
        win: 0,
        heavy: 1,
      },
    }

    function buildAircraft(T) {
      const m = new Mesh(),
        W = T.wing,
        tz = T.zN - T.L,
        D = T.R * 2
      // fuselage: blunt ogive nose, constant section, up-swept tail cone
      const rings = [],
        Ln = D * 1.55,
        Lt = D * 3.45,
        NS = 84,
        NR = 40
      for (let k = 0; k <= NS; k++) {
        let q = k / NS
        q = q < 0.3 ? 0.3 * Math.pow(q / 0.3, 1.7) : q
        const d = q * T.L
        let f = 1,
          y = 0
        if (d < Ln) {
          const u = 1 - d / Ln
          f = Math.pow(Math.max(1 - Math.pow(u, 2.05), 0), 0.6)
          y = -T.H * 0.2 * u * u
        }
        if (d > T.L - Lt) {
          const w = (d - (T.L - Lt)) / Lt
          f = 1 - 0.93 * Math.pow(w, 1.65)
          y = T.H * 0.78 * Math.pow(w, 1.75)
        }
        f = Math.max(f, 0.012)
        const ring = []
        for (let j = 0; j < NR; j++) {
          const a = (j / NR) * TAU,
            s = Math.sin(a)
          let yy = s * T.H * f
          if (T.hump && s > 0) yy *= 1 + 0.36 * smooth(2.5, 8, d) * (1 - smooth(19, 30, d))
          ring.push([Math.cos(a) * T.R * f, T.yc + y + yy, T.zN - d])
        }
        rings.push(ring)
      }
      m.skin(rings, 0)
      // belly fairing
      if (!T.prop)
        m.turned(
          0,
          T.yc - T.H * 0.62,
          W.zr + 1.2,
          [
            [0, 0.02],
            [0.6, T.R * 0.45],
            [2, T.R * 0.8],
            [W.cr * 0.6, T.R * 0.86],
            [W.cr * 1.0, T.R * 0.75],
            [W.cr * 1.35, T.R * 0.3],
            [W.cr * 1.45, 0.02],
          ],
          0,
          24,
          0.62,
        )

      const st = Math.tan(W.sw * DEG),
        dh = Math.tan(W.dih * DEG),
        x0 = T.prop ? 0 : T.R * 0.55
      const le = (x) => W.zr - (x - x0) * st,
        wy = (x) => T.yc + W.yr + (x - x0) * dh + Math.pow(x / W.b, 2) * W.b * 0.022
      const ch = (x) =>
        x < W.xk
          ? lerp(W.cr, W.ck, (x - x0) / (W.xk - x0))
          : lerp(W.ck, W.ct, (x - W.xk) / (W.b - W.xk))
      for (const s of [-1, 1]) {
        const S = [],
          th = W.thick || 0.125
        for (const x of [
          x0,
          lerp(x0, W.xk, 0.5),
          W.xk,
          lerp(W.xk, W.b, 0.33),
          lerp(W.xk, W.b, 0.66),
          W.b,
        ])
          S.push({
            p: [s * x, wy(x), le(x)],
            c: ch(x),
            t: lerp(th, th * 0.8, x / W.b),
            n: [0, 1, 0],
          })
        if (W.wl)
          for (let k = 1; k <= 6; k++) {
            const u = k / 6,
              a = u * 78 * DEG * Math.min(1, u * 1.7),
              h = u * W.wl
            S.push({
              p: [
                s * (W.b + W.wl * 0.42 * Math.sin(Math.min(u * 1.9, 1.57))),
                wy(W.b) + ((h * h) / W.wl) * 0.95,
                le(W.b) - h * 0.85,
              ],
              c: lerp(W.ct, W.ct * 0.42, u),
              t: 0.09,
              n: norm([-s * Math.sin(a), Math.cos(a), 0]),
            })
          }
        m.foil(S, 1)
        // extended flaps
        const fl = (x) => {
          const c = ch(x)
          return {
            p: [s * x, wy(x) - 0.035 * c - 0.06, le(x) - c * 0.93],
            c: c * 0.25,
            t: 0.13,
            n: [0, 0.87, -0.5],
            d: [0, -0.42, -0.907],
          }
        }
        m.foil(
          [fl(Math.max(T.R + 0.25, x0 + 0.2)), fl(lerp(x0, W.xk, 0.75)), fl(W.xk), fl(W.b * 0.7)],
          1,
        )
        // nacelles, intakes, pylons
        for (const [ex, ey, er, el, ez] of T.eng) {
          const z = ez !== undefined ? ez : le(ex) + el * 0.6,
            x = s * ex
          if (T.prop) {
            m.turned(
              x,
              ey,
              z,
              [
                [-0.9, 0.02],
                [-0.75, 0.16],
                [-0.35, 0.27],
                [0, 0.33],
                [0.15, er * 0.72],
                [0.8, er * 0.98],
                [2.2, er],
                [el, er * 0.8],
                [el + 1.6, er * 0.12],
              ],
              3,
              20,
              1.15,
            )
            for (let k = 0; k < 6; k++) {
              const a = (k / 6) * TAU + ex
              m.foil(
                [0.25, 1, 1.9].map((r, i) => ({
                  p: [x + Math.cos(a) * r, ey + Math.sin(a) * r, z + 0.35],
                  c: [0.22, 0.34, 0.2][i],
                  t: 0.1,
                  n: [-Math.sin(a), Math.cos(a), 0],
                  d: norm([-Math.sin(a) * 0.6, Math.cos(a) * 0.6, -0.8]),
                })),
                4,
              )
            }
            continue
          }
          m.turned(
            x,
            ey,
            z,
            [
              [0, er * 0.88],
              [0.04 * el, er * 0.955],
              [0.13 * el, er * 1.0],
              [0.35 * el, er * 1.01],
              [0.6 * el, er * 0.95],
              [0.82 * el, er * 0.78],
              [0.83 * el, er * 0.62],
              [1.02 * el, er * 0.44],
              [1.03 * el, er * 0.3],
              [1.2 * el, 0.03],
            ],
            3,
          )
          m.turned(
            x,
            ey,
            z,
            [
              [0, er * 0.88],
              [0.02 * el, er * 0.82],
              [0.12 * el, er * 0.8],
            ],
            4,
          )
          m.turned(
            x,
            ey,
            z,
            [
              [0.12 * el, er * 0.8],
              [0.1 * el, er * 0.3],
              [0.02 * el, 0.03],
            ],
            4,
          )
          if (ez === undefined)
            m.foil(
              [
                { p: [x, ey + er * 0.8, z - el * 0.14], c: el * 1.15, t: 0.06, n: [1, 0, 0] },
                { p: [x, wy(ex) + 0.05, le(ex) + 0.35], c: el * 0.95, t: 0.06, n: [1, 0, 0] },
              ],
              1,
            )
          else
            m.foil(
              [
                { p: [s * T.R * 0.7, ey - 0.05, z - el * 0.25], c: el * 0.6, t: 0.1, n: [0, 1, 0] },
                { p: [x, ey, z - el * 0.28], c: el * 0.55, t: 0.1, n: [0, 1, 0] },
              ],
              1,
            )
        }
      }
      // fin and stabiliser
      const F = T.fin,
        fy = T.yc + T.H * 0.72,
        fz = tz + F.cr + D * 0.33,
        fs = Math.tan(F.sw * DEG)
      const top = T.yc + T.H + F.h,
        hF = top - fy
      const fin = []
      for (const u of [0, 0.12, 0.3, 0.65, 1])
        fin.push({
          p: [0, fy + hF * u, fz - hF * u * fs + (u < 0.12 ? 1.1 * (D / 3.9) : 0)],
          c: lerp(F.cr, F.ct, u) + (u < 0.12 ? 1.1 * (D / 3.9) : 0),
          t: 0.1,
          n: [1, 0, 0],
        })
      m.foil(fin, 2)
      const Hs = T.hs,
        ht = Math.tan(Hs.sw * DEG),
        hy = Hs.tee ? top - 0.15 : T.yc + T.H * 0.35 + Hs.y * 0.4
      const hz = Hs.tee ? fz - hF * fs + 0.35 : tz + Hs.cr * 1.22
      for (const s of [-1, 1])
        m.foil(
          [0, 0.5, 1].map((u) => ({
            p: [
              s * (u * Hs.b + (Hs.tee ? 0 : 0.15)),
              hy + (Hs.tee ? 0 : u * Hs.b * 0.1),
              hz - u * Hs.b * ht,
            ],
            c: lerp(Hs.cr, Hs.ct, u),
            t: 0.1,
            n: [0, 1, 0],
          })),
          1,
        )

      const body = m.i.length
      // landing gear (separate index range so it can retract)
      const leg = (x, z, r, w, pairs) => {
        m.tube(
          [x, r, z],
          [x * 0.96, T.yc - T.H * 0.55, z + 0.1],
          (0.13 * r) / 0.55,
          (0.19 * r) / 0.55,
          5,
        )
        m.tube([x, r * 1.5, z], [x * 0.7, T.yc - T.H * 0.5, z + (x ? 0 : -1.6)], 0.06, 0.08, 5, 8)
        for (const dz of pairs)
          for (const s of [-1, 1]) {
            const c = x + s * w
            m.skin(
              [
                [-0.16, 0.55],
                [-0.155, 0.9],
                [-0.09, 1],
                [0.09, 1],
                [0.155, 0.9],
                [0.16, 0.55],
                [0.1, 0.5],
                [0.1, 0.02],
              ].map(([o, k]) =>
                Array.from({ length: 20 }, (_, i) => {
                  const a = (i / 20) * TAU
                  return [c + (o * r) / 0.55, r + Math.sin(a) * r * k, z + dz + Math.cos(a) * r * k]
                }),
              ),
              5,
            )
          }
      }
      const bg = T.bogie ? [-0.75, 0.75] : [0]
      leg(-T.track / 2, 0, T.rw, T.rw * 0.75, bg)
      leg(T.track / 2, 0, T.rw, T.rw * 0.75, bg)
      leg(0, T.wb, T.rw * 0.72, T.rw * 0.42, [0])
      T.top = top
      T.tz = tz
      T.finBase = fy
      T.tip = [W.b + (W.wl ? W.wl * 0.42 : 0), wy(W.b) + (W.wl ? 0.15 : 0), le(W.b) - W.ct * 0.25]
      T.root = [
        T.prop ? T.track / 2 : T.R + 0.75,
        T.prop ? 1.7 : T.yc + W.yr + 0.15,
        T.prop ? 0.6 : le(T.R + 0.75) + 0.1,
      ]
      T.body = body
      T.count = m.i.length
      T.winY = T.yc + T.H * 0.18
      T.winZ = [T.zN - D * 1.75, tz + D * 2.9]
      T.semi = W.b
      return m
    }

    /* ------------------------------------------------------------------ static structures */
    const TERM = { x: 884, z0: 940, z1: 1880 }
    const GATES = [1040, 1130, 1225, 1330, 1430, 1540, 1650, 1760]
    function buildStructures() {
      const m = new Mesh()
      // terminal: a run of slightly different volumes so the roofline is not a ruler
      let z = TERM.z0
      const hs = [13, 16.5, 14, 19, 15, 13.5, 17, 12.5]
      let k = 0
      while (z < TERM.z1) {
        const L = [120, 95, 150, 110, 135, 90, 125, 140][k % 8],
          h = hs[k % 8]
        m.box(TERM.x + (k % 3) * 3, TERM.x + 62, 0, h, z, Math.min(z + L, TERM.z1), 1)
        m.box(TERM.x + 18, TERM.x + 34, h, h + 3.2, z + 20, z + 48, 5)
        z += L
        k++
      }
      for (const g of GATES) {
        m.box(866, 886, 4.2, 7.0, g - 9.5, g - 6.8, 5)
        m.box(864, 867.5, 0, 7.2, g - 9.6, g - 6.6, 5)
      }
      m.box(985, 1050, 0, 27, 1180, 1330, 4)
      m.box(1010, 1060, 0, 34, 1700, 1760, 4)
      m.box(990, 1080, 0, 19, 1480, 1620, 4)
      // control tower
      const ring = (y, r) =>
        Array.from({ length: 20 }, (_, i) => [
          1015 + Math.cos((i / 20) * TAU) * r,
          y,
          1985 + Math.sin((i / 20) * TAU) * r,
        ])
      m.skin([ring(0, 5.6), ring(20, 4.6), ring(44, 4.3), ring(48, 7.6), ring(50.5, 8.0)], 3)
      m.skin([ring(50.5, 7.4), ring(54.4, 8.6)], 6)
      m.skin([ring(54.4, 9.2), ring(55.6, 9.0), ring(56.2, 1.2), ring(64, 0.15)], 3)
      // hangars with shallow arched roofs, cargo sheds
      const hangar = (x, z0, len, w, h) => {
        const S = []
        for (const zz of [z0, z0 + len]) {
          const r = []
          for (let i = 0; i <= 14; i++) {
            const u = i / 14
            r.push([x + u * w, h * 0.74 + Math.sin(u * Math.PI) * h * 0.26, zz])
          }
          r.push([x + w, 0, zz], [x, 0, zz])
          S.push(r)
        }
        m.skin(S, 2)
        m.box(x + 0.5, x + w - 0.5, 0, h * 0.74, z0 + 0.1, z0 + 0.2, 2)
        m.box(x - 0.3, x, 0, h * 0.72, z0 + 4, z0 + len - 4, 2)
      }
      hangar(806, 2150, 92, 70, 27)
      hangar(812, 2262, 78, 64, 24)
      hangar(800, 2372, 120, 60, 22)
      m.box(796, 850, 0, 11, 2530, 2690, 2)
      m.box(820, 870, 0, 14, 2760, 2900, 2)
      // small general-aviation sheds far left
      m.box(-190, -120, 0, 9, 2790, 2830, 2)
      m.box(-95, -40, 0, 7, 2830, 2860, 2)
      m.box(70, 110, 0, 6, 2950, 2980, 2)
      // glideslope hut + mast, localiser array, windsock pole
      m.box(292, 296, 0, 3, 2215, 2220, 5)
      m.box(293.6, 294.2, 0, 14, 2210, 2210.6, 5)
      m.box(XR - 24, XR + 24, 2.2, 3.4, 2838, 2838.5, 5)
      for (const ms of MASTS) m.box(ms.x - 0.22, ms.x + 0.22, 0, ms.h, ms.z - 0.22, ms.z + 0.22, 5)
      return m
    }
    const MASTS = []
    for (let i = 0, z = 905; z < 2060; z += 92 + ((i * 37) % 23), i++)
      MASTS.push({
        x: 868 + (i % 3) * 3,
        z,
        h: 22 + (i % 4) * 1.1,
        I: 3300 * (0.72 + ((i * 61) % 50) / 90),
        c: i % 5 === 2 ? 'sod' : i % 3 === 1 ? 'warm' : 'led',
      })
    for (const [x, z, I] of [
      [797, 2145, 1500],
      [800, 2255, 1100],
      [794, 2365, 1700],
      [797, 2505, 1300],
      [792, 2620, 1000],
      [800, 2745, 900],
    ])
      MASTS.push({ x, z, h: 16, I, c: 'sod' })

    function buildVan() {
      const m = new Mesh(),
        S = []
      for (const [z, w, y0, y1] of [
        [2.6, 0.5, 0.55, 0.8],
        [2.55, 0.86, 0.45, 1.0],
        [1.5, 0.92, 0.42, 1.16],
        [0.9, 0.88, 0.42, 1.85],
        [-2.2, 0.9, 0.42, 1.98],
        [-2.55, 0.86, 0.45, 1.9],
        [-2.6, 0.5, 0.6, 1.7],
      ])
        S.push(
          Array.from({ length: 20 }, (_, i) => {
            const a = (i / 20) * TAU,
              c = Math.cos(a),
              s = Math.sin(a),
              e = 0.45
            return [
              Math.sign(c) * Math.pow(Math.abs(c), e) * w,
              (y0 + y1) / 2 + (Math.sign(s) * Math.pow(Math.abs(s), e) * (y1 - y0)) / 2,
              z,
            ]
          }),
        )
      m.skin(S, 7)
      for (const x of [-0.8, 0.8])
        for (const z of [-1.6, 1.6]) m.tube([x - 0.12, 0.34, z], [x + 0.12, 0.34, z], 0.34, 0.34, 5)
      return m
    }

    /* ------------------------------------------------------------------ weather */
    const wx = {
      beta: new Drift(0.0006, 0.00096, 260, 95),
      glow: new Drift(0.88, 1.12, 200, 80),
      wet: new Drift(0.78, 1.0, 500, 220),
      wind: new Drift(-7, 7, 700, 260),
      ceil: new Drift(360, 620, 420, 180),
      puff: new Drift(-1, 1, 24, 14),
      ox: rr(0, 90),
      oz: rr(0, 90),
      step(dt) {
        for (const k of ['beta', 'glow', 'wet', 'wind', 'ceil', 'puff']) this[k].step(dt)
        this.ox += dt * (0.0016 + this.wind.v * 0.0006)
        this.oz += dt * 0.0011
      },
      get b() {
        return this.beta.v * (1 + 0.07 * this.puff.v)
      },
    }

    /* ------------------------------------------------------------------ taxi routes */
    function route(pts, vStraight = 9) {
      const P = [],
        put = (x, z, r) => P.push([x, z, r])
      put(pts[0][0], pts[0][1], 1e9)
      for (let i = 1; i < pts.length - 1; i++) {
        const [x, z, r = 42] = pts[i],
          [ax, az] = pts[i - 1],
          [bx, bz] = pts[i + 1]
        const la = Math.hypot(x - ax, z - az),
          lb = Math.hypot(bx - x, bz - z),
          d0 = [(x - ax) / la, (z - az) / la],
          d1 = [(bx - x) / lb, (bz - z) / lb]
        const cr = d0[0] * d1[1] - d0[1] * d1[0],
          an = Math.atan2(cr, d0[0] * d1[0] + d0[1] * d1[1]),
          t = r * Math.tan(Math.abs(an) / 2),
          sg = Math.sign(an)
        const sx = x - d0[0] * t,
          sz = z - d0[1] * t,
          cx = sx - d0[1] * sg * r,
          cz = sz + d0[0] * sg * r
        for (let k = 0; k <= 24; k++) {
          const a = (an * k) / 24,
            c = Math.cos(a),
            s = Math.sin(a),
            ux = sx - cx,
            uz = sz - cz
          put(cx + ux * c - uz * s, cz + ux * s + uz * c, r)
        }
      }
      put(...pts[pts.length - 1], 1e9)
      const R = { x: [], z: [], v: [], ds: 2 }
      let acc = 0
      for (let i = 1; i < P.length; i++) {
        const [ax, az] = P[i - 1],
          [bx, bz, r] = P[i],
          l = Math.hypot(bx - ax, bz - az)
        while (acc < l) {
          const u = acc / l
          R.x.push(ax + (bx - ax) * u)
          R.z.push(az + (bz - az) * u)
          R.v.push(Math.min(vStraight, l < 40 && r < 1e8 ? Math.sqrt(0.62 * r) : 1e3))
          acc += R.ds
        }
        acc -= l
      }
      for (let i = R.v.length - 2; i >= 0; i--)
        R.v[i] = Math.min(R.v[i], Math.sqrt(R.v[i + 1] ** 2 + 2 * 0.42 * R.ds))
      R.len = (R.x.length - 1) * R.ds
      R.at = (s) => {
        const q = clamp(s / R.ds, 0, R.x.length - 1.001),
          i = Math.floor(q),
          f = q - i,
          e = s < 0 ? s : s > R.len ? s - R.len : 0
        const dx = (R.x[i + 1] - R.x[i]) / R.ds,
          dz = (R.z[i + 1] - R.z[i]) / R.ds
        return [R.x[i] + dx * (f * R.ds + e), R.z[i] + dz * (f * R.ds + e)]
      }
      R.lim = (s) => R.v[clamp(Math.round(s / R.ds), 0, R.v.length - 1)]
      R.find = (test) => {
        for (let i = 0; i < R.x.length; i++) if (test(R.x[i], R.z[i])) return i * R.ds
        return R.len
      }
      return R
    }

    /* ------------------------------------------------------------------ traffic */
    const GS = Math.tan(3 * DEG)
    const LIVERY = [
      [0.62, 0.64, 0.66, 0.1, 0.16, 0.34],
      [0.66, 0.66, 0.65, 0.42, 0.09, 0.08],
      [0.6, 0.62, 0.64, 0.09, 0.26, 0.24],
      [0.68, 0.67, 0.64, 0.5, 0.34, 0.1],
      [0.55, 0.57, 0.6, 0.16, 0.17, 0.2],
      [0.66, 0.67, 0.68, 0.6, 0.62, 0.64],
      [0.62, 0.61, 0.58, 0.32, 0.14, 0.3],
    ]
    const chooseType = (f) => {
      const E = Object.entries(TYPES).filter(([, t]) => !f || f(t))
      let r = rnd() * E.reduce((a, [, t]) => a + t.w, 0)
      for (const [k, t] of E) if ((r -= t.w) <= 0) return k
      return E[0][0]
    }

    let planes = [],
      vans = [],
      T0 = 0 // T0: simulated seconds since start
    const stands = [null] // one remote stand: an arrival may park there and leave again later
    const parked = []
    const want = { arr: 0, dep: 0, van: 0 }

    class Plane {
      constructor(type) {
        this.type = type
        this.T = TYPES[type]
        const l = pick(LIVERY)
        Object.assign(this, {
          x: XR,
          y: 0,
          z: 0,
          yaw: Math.PI,
          pitch: 0,
          roll: 0,
          v: 0,
          a: 0,
          vel: [0, 0, 0],
          gear: 1,
          s: 0,
          t: 0,
          puffs: [],
          pt: 0,
          livery: l,
          cabin: rnd() < 0.7 ? rr(0.25, 0.8) : rr(0.02, 0.12),
          logo: rnd() < 0.55 ? rr(0.5, 1) : 0,
          nav: 1,
          beacon: 1,
          strobe: 0,
          land: 0,
          taxi: 0,
          landT: 0,
          taxiT: 0,
          sp: rr(1.0, 1.35),
          bp: rr(0.95, 1.3),
          so: rr(0, 1),
          bo: rr(0, 1),
          dbl: rnd() < 0.55,
          warm: rnd() < 0.6,
          n1: rr(0, 99),
          n2: rr(0, 99),
          n3: rr(0, 99),
          gone: false,
        })
        this.logoOn = this.logo
        this.k = rr(0.94, 1.06)
      }
      follow(route) {
        // nose gear leads, main gear trails inside the turn
        const [mx, mz] = route.at(this.s),
          [nx, nz] = route.at(this.s + this.T.wb),
          a = Math.atan2(nx - mx, nz - mz),
          L = Math.hypot(nx - mx, nz - mz)
        const ox = this.x,
          oz = this.z
        this.x = nx - Math.sin(a) * Math.min(L, this.T.wb)
        this.z = nz - Math.cos(a) * Math.min(L, this.T.wb)
        let d = a - this.yaw
        d -= Math.round(d / TAU) * TAU
        this.yaw += d * (this.fresh ? 1 : 0.35)
        this.fresh = false
        return [this.x - ox, this.z - oz]
      }
    }
    const wob = (p, a, b, c) =>
      Math.sin(T0 * a + p) * 0.5 +
      Math.sin(T0 * b + p * 2.3) * 0.32 +
      Math.sin(T0 * c + p * 4.1) * 0.18

    function spawnArrival(dist) {
      const p = new Plane(chooseType()),
        T = p.T
      p.kind = 'arr'
      p.phase = 'app'
      p.z = ZT + dist
      p.v = T.vapp * p.k
      p.vt = p.v
      p.aim = ZT - rr(270, 350)
      p.y = (p.z - p.aim) * GS
      p.crab = clamp(wx.wind.v / p.v, -0.12, 0.12)
      p.strobe = 1
      p.landT = p.land = 1
      p.taxiT = p.taxi = 0.8
      p.hf = T.heavy ? 14 : 11
      p.sink = rr(0.5, 1.0)
      p.pa = T.prop ? 0.5 : rr(2.2, 3.4)
      // choose an exit this type can make on a wet runway
      let e = T.prop
        ? 1180
        : T.heavy
          ? rnd() < 0.45
            ? 640
            : -300
          : rnd() < 0.22
            ? 1180
            : rnd() < 0.9
              ? 640
              : -300
      const st = rnd() < 0.4 ? stands.findIndex((s) => !s) : -1
      if (st >= 0 && !T.heavy && e > 0) {
        stands[st] = p
        p.stand = st
      }
      planExit(p, e)
      planes.push(p)
      return p
    }
    function planExit(p, e) {
      const x0 = XR,
        zs = ZT + 200
      p.exit = e
      if (e < 0 && p.stand !== undefined) {
        stands[p.stand] = null
        p.stand = undefined
      }
      if (e < 0)
        p.route = route(
          [
            [x0, zs],
            [x0, e, 60],
            [XC, e, 45],
            [XC, e - 300],
          ],
          9.5,
        )
      else if (p.stand !== undefined) {
        const zp = 2075
        p.route = route(
          [
            [x0, zs],
            [x0, e, 55],
            [XC, e, 42],
            [XC, 1960, 38],
            [748, 1960, 38],
            [748, zp],
          ],
          8.5,
        )
      } else
        p.route = route(
          [
            [x0, zs],
            [x0, e, 55],
            [XC, e, 42],
            [XC, 260],
          ],
          9.0,
        )
      const exS = p.route.find((x) => x > XR + 1)
      p.exS = exS
      p.vex = Math.min(p.route.lim(exS + 12), 9.5) + rr(0.2, 1.6)
      p.xHold = e < 0 ? 1e9 : p.route.find((x) => x > XA - 62)
    }
    const brakingFor = (p) =>
      (p.v * p.v - p.vex * p.vex) / (2 * Math.max(40, p.exS - (p.s + p.T.wb) - 130))
    function spawnDeparture(from) {
      let p = from
      if (!p) {
        p = new Plane(chooseType())
        p.route = route(
          [
            [XA, 330],
            [XA, 2440, 46],
            [XR, 2440, 48],
            [XR, -2600],
          ],
          rr(7.8, 10),
        )
        p.s = 0
        p.fresh = true
        p.v = 8
      } else {
        stands[p.stand] = null
        p.stand = undefined
        p.route = route(
          [
            [p.x, p.z - 1],
            [748, 2262, 40],
            [XA, 2262, 42],
            [XA, 2440, 46],
            [XR, 2440, 48],
            [XR, -2600],
          ],
          8.2,
        )
        p.s = 1
        p.v = 0
      }
      p.kind = 'dep'
      p.phase = 'taxi'
      p.taxiT = 1
      p.landT = 0
      p.strobe = 0
      p.beacon = 1
      p.nav = 1
      p.logo = p.logoOn
      p.hold = p.route.find((x, z) => z > 2300 && x < XR + 98)
      p.line = p.route.find((x, z) => z > 2300 && x < XR + 0.5) + 26
      p.w1 = rr(6, 60)
      p.w2 = rr(5, 34)
      p.stage = 0
      planes.push(p)
      return p
    }

    const onRunway = (p) => Math.abs(p.x - XR) < 62 && p.z < ZT + 80 && p.z > -700 && p.y < 60
    function runwayBusy(me) {
      if (vans.some((v) => v.on)) return true
      return planes.some(
        (p) =>
          p !== me &&
          !p.dead &&
          (onRunway(p) || (p.kind === 'dep' && p.phase === 'fly' && p.z > -400)),
      )
    }
    const nextArrival = () =>
      planes.reduce((m, p) => (p.phase === 'app' ? Math.min(m, (p.z - ZT) / p.v) : m), 1e9)

    function taxiStep(p, dt, stop) {
      const nose = p.s + p.T.wb
      let vt = Math.min(p.route.lim(nose + 6), p.route.lim(p.s + 4))
      if (stop !== undefined) {
        const d = stop - nose
        vt = Math.min(vt, d < 0.4 ? 0 : Math.sqrt(2 * 0.36 * d))
      }
      const fx = Math.sin(p.yaw),
        fz = Math.cos(p.yaw)
      for (const q of planes)
        if (q !== p && q.y < 5 && q.phase !== 'app') {
          const dx = q.x - p.x,
            dz = q.z - p.z,
            ah = dx * fx + dz * fz,
            la = Math.abs(dx * fz - dz * fx)
          if (ah > 0 && ah < 220 && la < 38)
            vt = Math.min(vt, Math.sqrt(Math.max(0, 2 * 0.36 * (ah - 82))))
        }
      const at = clamp((vt - p.v) * 1.1, -0.75, vt > p.v ? 0.38 : 0)
      p.a += (at - p.a) * Math.min(1, dt * 2.2)
      p.v = Math.max(0, p.v + p.a * dt)
      if (vt === 0 && p.v < 0.12) {
        p.v = 0
        p.a = 0
      }
      p.s += p.v * dt
      p.follow(p.route)
      p.pitch += (-p.a * 0.35 * DEG - p.pitch) * Math.min(1, dt * 2)
      p.vel = [Math.sin(p.yaw) * p.v, 0, Math.cos(p.yaw) * p.v]
    }

    function stepPlane(p, dt) {
      const T = p.T
      p.t += dt
      p.land = toward(p.land, p.landT, dt * 3.5)
      p.taxi = toward(p.taxi, p.taxiT, dt * 4)
      switch (p.phase) {
        case 'app': {
          const calm = smooth(5, 90, p.y)
          p.v += (p.vt + wob(p.n1, 0.31, 0.73, 1.7) * 1.3 - p.v) * dt * 0.35
          let vy
          if (p.y > p.hf || (p.vy === undefined && p.y > p.hf)) {
            const ty = (p.z - p.aim) * GS + wob(p.n2, 0.11, 0.29, 0.47) * 3.2 * calm
            vy = -p.v * GS + (ty - p.y) * 0.35
            p.vy = vy
          } else {
            p.flare = 1
            const g = -(p.sink + (p.vt * GS - p.sink) * Math.pow(clamp(p.y / p.hf, 0, 1), 0.8))
            p.vy += (g - p.vy) * Math.min(1, dt * 2.2)
            vy = p.vy
            p.v -= 0.95 * dt
          }
          p.y += vy * dt
          p.z -= p.v * dt
          p.x = XR + wob(p.n3, 0.09, 0.23, 0.41) * 5 * calm
          const de = p.flare ? 1 - smooth(0, 6, p.y) : 0
          p.yaw = Math.PI + p.crab * (1 - de) + wob(p.n1, 0.5, 1.1, 1.9) * 0.35 * DEG * calm
          p.roll =
            (wob(p.n2, 0.42, 0.95, 2.1) * 2.1 * (0.35 + 0.65 * calm) +
              p.crab * (p.flare ? 14 : 0)) *
            DEG *
            (p.y > 0.5 ? 1 : 0.4)
          p.pitch +=
            (((p.flare ? p.pa + (T.prop ? 1.6 : 2.7) : p.pa) + wob(p.n3, 0.6, 1.3, 2.4) * 0.45) *
              DEG -
              p.pitch) *
            Math.min(1, dt * 0.9)
          p.vel = [0, vy, -p.v]
          if (p.y <= 0) {
            p.y = 0
            p.phase = 'roll'
            p.t = 0
            p.s = ZT + 200 - p.z
            p.roll *= 0.3
            for (const e of [640, -300])
              if (e < p.exit && brakingFor(p) > (T.prop ? 2.1 : 1.95)) planExit(p, e) // touched down long or fast: roll on to the next exit
            p.x0 = p.x - XR
            p.yaw0 = p.yaw - Math.PI
            for (let k = 0; k < 7; k++) puff(p, 1.7)
          }
          break
        }
        case 'roll': {
          const d = Math.max(4, p.exS - (p.s + T.wb) - 20),
            need = (p.v * p.v - p.vex * p.vex) / (2 * d)
          const cap = T.prop ? 2.5 : 2.35,
            ramp = 0.25 + 0.75 * smooth(0.4, 4.5, p.t)
          const base = p.exit < 0 ? clamp(need, 0.55, 1.45) : clamp(need, 0.35, cap)
          p.a = p.v > p.vex + 0.15 ? -base * ramp : -0.05
          p.v = Math.max(p.vex * 0.96, p.v + p.a * dt)
          p.s += p.v * dt
          p.pitch =
            p.t < 1.1
              ? p.pitch * (1 - dt * 0.25)
              : toward(p.pitch, -p.a * -0.0016, dt * (p.pitch > 1.2 * DEG ? 2.1 : 1.0) * DEG)
          p.roll *= 1 - Math.min(1, dt * 2.2)
          const f = Math.exp(-p.t * 0.32)
          p.follow(p.route)
          if (p.s + T.wb < p.exS - 2) {
            p.x = XR + p.x0 * f + wob(p.n1, 0.3, 0.6, 1.1) * 0.35
            p.yaw = Math.PI + p.yaw0 * Math.exp(-p.t * 1.4) + wob(p.n2, 0.5, 0.9, 1.4) * 0.12 * DEG
          }
          p.vel = [0, 0, -p.v]
          if (p.s + T.wb > p.exS - 4) {
            p.phase = 'taxi'
            p.a = 0
          }
          break
        }
        case 'taxi': {
          if (p.kind === 'arr') {
            if (p.x > XR + 40 && !p.clear) {
              p.clear = 1
              p.strobe = 0
              p.landT = 0
              p.taxiT = 1
            }
            let stop
            const nose = p.s + T.wb
            if (
              nose < p.xHold + 1 &&
              p.exit > 0 &&
              planes.some(
                (q) =>
                  q.kind === 'dep' &&
                  q.phase === 'taxi' &&
                  Math.abs(q.x - XA) < 30 &&
                  q.z > p.exit - 300 &&
                  q.z < p.exit + 90,
              )
            )
              stop = p.xHold
            p.crossing = p.exit > 0 && nose > p.xHold + 1 && p.x < XA + 60
            if (p.stand !== undefined) stop = stop ?? p.route.len - 1
            taxiStep(p, dt, stop)
            if (p.stand !== undefined && p.v === 0 && nose > p.route.len - 6) {
              p.phase = 'park'
              p.t = 0
              p.stay = rr(900, 2600)
              p.taxiT = 0
            }
            if (p.stand === undefined && p.s > p.route.len - 4) p.dead = true
          } else {
            let stop
            if (p.stage === 0) {
              stop = p.hold
              const cr = planes.find((q) => q.crossing && q.exit > p.z + 30 && q.exit < p.z + 420)
              if (cr) stop = Math.min(stop, p.s + (cr.exit - 95 - p.z))
              if (p.v === 0 && p.s + T.wb > p.hold - 4) {
                p.w1 -= dt
                if (p.w1 < 0 && !runwayBusy(p) && nextArrival() > 128) {
                  p.stage = 1
                  p.strobe = 1
                }
              }
            }
            if (p.stage === 1) {
              stop = p.line + T.wb * 0.5
              if (p.v === 0 && p.s + T.wb > stop - 3) {
                p.w2 -= dt
                if (p.w2 < 0 && !planes.some((q) => q !== p && onRunway(q))) {
                  p.stage = 2
                  p.phase = 'to'
                  p.t = 0
                  p.landT = 1
                  p.thr = 0
                  p.vrk = T.vr * p.k * (T.heavy ? 0.97 : 0.94)
                  p.ak = T.a0 * rr(1.12, 1.27)
                  p.yaw = Math.PI
                }
              }
            }
            if (p.phase === 'taxi') taxiStep(p, dt, stop)
          }
          break
        }
        case 'to': {
          p.thr = smooth(0, 6.5, p.t)
          p.a = p.ak * p.thr * (1 - 0.34 * Math.pow(p.v / p.vrk, 2))
          p.v += p.a * dt
          p.z -= p.v * dt
          p.x += (XR + wob(p.n1, 0.3, 0.6, 1.1) * 0.4 - p.x) * dt * 0.5
          p.yaw = Math.PI + wob(p.n2, 0.5, 0.9, 1.4) * 0.1 * DEG
          if (p.v > p.vrk) {
            p.rot = Math.min(1, (p.rot || 0) + dt * 1.1)
            p.pitch += 2.7 * DEG * p.rot * dt
          } else p.pitch += (-0.25 * DEG * p.thr - p.pitch) * dt * 0.6
          p.vel = [0, 0, -p.v]
          if (p.pitch > (T.heavy ? 8.6 : 7.4) * DEG) {
            p.phase = 'fly'
            p.t = 0
            p.gam = 0.001
          }
          break
        }
        case 'fly': {
          const g = (T.prop ? 6.2 : T.heavy ? 6.0 : 8.2) * DEG
          p.gam += (g * smooth(0, 5, p.t) - p.gam) * dt * 0.55
          p.v += (p.v < p.vrk + 9 ? 0.85 : 0.2) * dt
          p.pitch += ((T.prop ? 9 : T.heavy ? 13 : 14.5) * DEG - p.pitch) * dt * 0.33
          p.y += p.v * Math.sin(p.gam) * dt
          p.z -= p.v * Math.cos(p.gam) * dt
          p.yaw = Math.PI + p.t * 0.0 + clamp(wx.wind.v / p.v, -0.1, 0.1) * smooth(1, 6, p.t)
          p.roll = wob(p.n2, 0.42, 0.95, 2.1) * 1.6 * DEG * smooth(0, 3, p.t)
          p.gear = 1 - smooth(4.5, 12, p.t)
          p.vel = [0, p.v * Math.sin(p.gam), -p.v * Math.cos(p.gam)]
          if (p.z < -1800) p.dead = true
          break
        }
        case 'park': {
          p.vel = [0, 0, 0]
          p.v = 0
          if (p.t > 22 + p.so * 20) p.beacon = 0
          if (p.t > 120) {
            p.logo = 0
            p.cabin += (0.05 - p.cabin) * dt * 0.02
          }
          if (p.t > 240) p.nav = 0
          if (p.t > p.stay - 60) {
            p.nav = 1
            p.cabin += (0.45 - p.cabin) * dt * 0.1
          }
          if (p.t > p.stay && !planes.some((q) => q !== p && q.phase === 'taxi')) {
            p.beacon = 1
            if (p.t > p.stay + 45) {
              planes.splice(planes.indexOf(p), 1)
              spawnDeparture(p)
            }
          }
          break
        }
      }
      // spray lifted off the wet runway by tyres and exhaust
      if ((p.phase === 'roll' || p.phase === 'to') && p.v > 24) {
        p.pt += dt * lerp(2, 11, clamp((p.v - 24) / 45, 0, 1))
        while (p.pt > 1) {
          p.pt--
          puff(p, 1)
        }
      }
      for (const q of p.puffs) {
        q.t += dt
        q.x += q.vx * dt
        q.y += q.vy * dt
        q.z += q.vz * dt
        q.vx += (wx.wind.v * 0.25 - q.vx) * dt * 0.8
        q.vz -= q.vz * dt * 1.3
        q.vy *= 1 - dt * 0.7
      }
      p.puffs = p.puffs.filter((q) => q.t < q.life)
    }
    function puff(p, k) {
      const s = rnd() < 0.5 ? -1 : 1
      p.puffs.push({
        x: p.x + s * p.T.track * rr(0.3, 0.8),
        y: rr(0.5, 1.4),
        z: p.z + rr(3, 9),
        vx: s * rr(0.5, 2.2),
        vy: rr(0.6, 2.0),
        vz: -p.v * rr(0.12, 0.3),
        t: 0,
        life: rr(2.2, 4.8),
        r: rr(1.6, 3) * k,
        g: rr(2.2, 3.6),
        a: 0.16 * k * clamp(p.v / 70, 0.2, 1) * wx.wet.v,
      })
    }

    function spawnVan(kind) {
      const v = { x: 0, z: 0, s: 0, v: 0, t: 0, amber: 1, ph: rr(0, 1), per: rr(0.75, 1.1), yaw: 0 }
      if (kind === 'rwy') {
        v.rwy = 1
        v.route = route(
          [
            [XC, 520],
            [XC, 640, 14],
            [XR + 9, 640, 14],
            [XR + 9, 2440, 14],
            [XC, 2440, 14],
            [XC, 2010, 14],
            [900, 2010],
          ],
          15.5,
        )
        v.wait = v.route.find((x) => x < XR + 95)
        v.vac = v.route.find((x, z) => z > 2430 && x > XR + 80)
      } else if (kind === 'perim') {
        v.amber = 0
        v.route = route(
          [
            [XB - 70, 40],
            [XB - 71, 900, 300],
            [XB - 67, 1900, 300],
            [XB - 70, 2700, 120],
            [-420, 2760],
          ],
          rr(8, 12),
        )
      } else {
        const d = rnd() < 0.5,
          x = rr(728, 770),
          a = [x, 560],
          b = [x + 12, 2120]
        v.amber = rnd() < 0.7 ? 1 : 0
        v.route = route(
          d
            ? [a, [x, 1200, 200], [x + 8, 1700, 200], b, [930, 2125]]
            : [[930, 2125], b, [x + 8, 1700, 200], [x, 1200, 200], a],
          rr(5, 8),
        )
      }
      vans.push(v)
      return v
    }
    function stepVan(v, dt) {
      v.t += dt
      let vt = v.route.lim(v.s + 8)
      if (v.on && v.s > v.vac) v.on = 0
      if (v.rwy && !v.on && v.s < v.wait + 1) {
        if (
          v.s > v.wait - 60 &&
          nextArrival() > 280 &&
          !runwayBusy(null) &&
          !planes.some((p) => p.kind === 'dep' && p.stage >= 1 && p.phase !== 'fly')
        )
          v.on = 1
        else {
          const d = v.wait - v.s
          vt = Math.min(vt, d < 0.5 ? 0 : Math.sqrt(1.4 * d))
        }
      }
      v.v += clamp(vt - v.v, -1.4 * dt, 1.0 * dt)
      v.s += v.v * dt
      const [x, z] = v.route.at(v.s),
        [a, b] = v.route.at(v.s + 3)
      v.x = x
      v.z = z
      v.yaw = Math.atan2(a - x, b - z)
      if (v.s > v.route.len - 5) v.dead = true
    }

    const tower = { arr: rr(150, 330), dep: rr(200, 420), van: rr(240, 700), cart: rr(20, 90) }
    function initTraffic() {
      // open mid-shift: one inbound far out in the murk, one departure somewhere on the taxiway
      spawnArrival(rr(5600, 8800))
      const d = spawnDeparture()
      d.s = rr(250, 1100)
      for (const g of GATES)
        if (rnd() < 0.62) {
          const p = new Plane(chooseType((t) => !t.heavy || rnd() < 0.3))
          p.phase = 'gate'
          p.yaw = Math.PI / 2
          p.x = 861 - p.T.zN
          p.z = g
          p.nav = p.beacon = 0
          p.cabin = rnd() < 0.6 ? rr(0.1, 0.7) : 0
          p.logo = rnd() < 0.35 ? 0.6 : 0
          parked.push(p)
        }
    }
    function stepWorld(dt) {
      T0 += dt
      wx.step(dt)
      tower.arr -= dt
      tower.dep -= dt
      tower.van -= dt
      tower.cart -= dt
      if (
        (tower.arr < 0 || want.arr) &&
        !planes.some((p) => p.phase === 'app' && p.z > ZT + 1200) &&
        !planes.some((p) => p.kind === 'dep' && p.stage >= 1 && p.phase !== 'fly')
      ) {
        spawnArrival(14000)
        want.arr = 0
        tower.arr = 240 + rexp(380)
      }
      if (
        (tower.dep < 0 || want.dep) &&
        planes.filter((p) => p.kind === 'dep').length < 2 &&
        !planes.some((p) => p.kind === 'dep' && p.z < 620)
      ) {
        spawnDeparture()
        want.dep = 0
        tower.dep = 290 + rexp(430)
      }
      if ((tower.van < 0 || want.van) && vans.length < 2) {
        spawnVan(want.van ? 'rwy' : rnd() < 0.45 ? 'rwy' : 'perim')
        want.van = 0
        tower.van = 540 + rexp(700)
      }
      if (tower.cart < 0 && vans.length < 3) {
        spawnVan('apron')
        tower.cart = 90 + rexp(200)
      }
      for (const p of [...planes]) stepPlane(p, dt)
      for (const v of vans) stepVan(v, dt)
      planes = planes.filter((p) => !p.dead)
      vans = vans.filter((v) => !v.dead)
    }
    /* ------------------------------------------------------------------ shaders */
    const f1 = (x) => {
      const s = String(+x.toFixed(6))
      return /[.e]/.test(s) ? s : s + '.'
    }
    const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`
    const COMMON =
      HEAD +
      `
uniform vec3 uCam,uCR,uCU,uCF; uniform vec2 uTan,uRes,uWind; uniform float uBeta,uTime,uWet,uGlow,uCeil;
const float XB=${f1(XB)},XR=${f1(XR)},XA=${f1(XA)},XC=${f1(XC)},ZT=${f1(ZT)};
float h21(vec2 p){ vec3 q=fract(p.xyx*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s/.9375; }
float pxa(){ return 2.*uTan.y/uRes.y; }
vec3 rayAt(vec2 fc){ vec2 n=(fc/uRes*2.-1.)*uTan; return normalize(uCF+uCR*n.x+uCU*n.y); }
/* optical depth to a point: haze that drifts in broad banks, thins with height and closes in at the cloud base */
float tauTo(vec3 p){ float d=distance(p,uCam); float b=vn(p.xz*.00125+uWind)*.65+vn(p.xz*.0036-uWind*1.6)*.35;
  return uBeta*d*(.76+.48*b)*mix(1.,.90,smoothstep(40.,320.,p.y))+10.*smoothstep(uCeil*.72,uCeil*1.2,p.y); }
/* radiance the haze settles to at the horizon: airport floodlighting on the right, a small town past the far end */
vec3 airl(float az){ float g1=exp(-pow((az-.56)/.31,2.)),g2=exp(-pow((az+.11)/.17,2.));
  return uGlow*(vec3(.0282,.0276,.0272)+g1*vec3(.0320,.0258,.0180)+g2*vec3(.0100,.0076,.0048)); }
vec3 sky(vec3 d){ float el=max(asin(clamp(d.y,-1.,1.)),0.),az=atan(d.x,d.z); vec3 a=airl(az),u=uGlow*vec3(.0104,.0108,.0116)*(1.+.35*exp(-pow((az-.56)/.5,2.)));
  vec3 c=mix(u,a,.82*exp(-el*7.2)+.18*exp(-el*34.)); vec2 q=d.xz/(max(d.y,0.)+.11);
  float n=(fbm(q*.8+uWind*5.)-.5)+.5*(fbm(q*2.1-uWind*3.)-.5); return c*(1.+n*.38*smoothstep(.02,.18,el)); }
/* apron floodlight illuminance (lux) */
float floodE(vec3 p){ float x=p.x,z=p.z; float a=smoothstep(690.,850.,x)*smoothstep(860.,960.,z)*(1.-smoothstep(1960.,2090.,z));
  float c=smoothstep(735.,800.,x)*smoothstep(2090.,2180.,z)*(1.-smoothstep(2720.,2840.,z)); return 5.2*a+1.7*c+.16*exp(-max(0.,760.-x)/260.)*exp(-pow((z-1450.)/1100.,2.)); }
float box1(float x,float a,float b,float w){ w=max(w,1e-3); return (clamp(x+.5*w,a,b)-clamp(x-.5*w,a,b))/w; }
float rect(vec2 p,vec2 a,vec2 b,vec2 w){ return box1(p.x,a.x,b.x,w.x)*box1(p.y,a.y,b.y,w.y); }
float conn(vec2 p,float z,float x0,float x1,vec2 w){ /* connector with flared throats */
  float f=max(smoothstep(x0+34.,x0,p.x),smoothstep(x1-34.,x1,p.x)); f=f*f*26.; return box1(p.x,x0,x1,w.x)*box1(p.y,z-12.-f,z+12.+f,w.y); }
/* x: runway, y: taxiway/apron, z: narrow roads */
vec3 paving(vec2 p,vec2 w){ float r=rect(p,vec2(XR-30.,-700.),vec2(XR+30.,ZT+70.),w);
  float t=rect(p,vec2(XB-13.,-700.),vec2(XB+13.,ZT-45.),w); t=max(t,rect(p,vec2(XA-13.,-700.),vec2(XA+13.,ZT-45.),w)); t=max(t,rect(p,vec2(XC-13.,-700.),vec2(XC+13.,1990.),w));
  t=max(t,conn(p,900.,XB,XR-28.,w)); t=max(t,conn(p,2440.,XB,XR-28.,w));
  t=max(t,conn(p,640.,XR+28.,XC,w)); t=max(t,conn(p,1180.,XR+28.,XC,w)); t=max(t,conn(p,1760.,XR+28.,XC,w)); t=max(t,conn(p,2440.,XR+28.,XA+13.,w)); t=max(t,conn(p,2262.,XA,740.,w));
  t=max(t,rect(p,vec2(724.,890.),vec2(885.,2020.),w)); t=max(t,rect(p,vec2(724.,2020.),vec2(806.,2700.),w));
  float n=rect(p,vec2(XB-73.+6.*sin(p.y*.004),-50.),vec2(XB-66.+6.*sin(p.y*.004),2700.),w); return vec3(r,t*(1.-r),n); }
float G1(float c,float m){ float a=c/(m*sqrt(max(1e-6,1.-c*c))); return a>1.6?1.:(3.535*a+2.181*a*a)/(1.+2.276*a+2.577*a*a); }
/* Beckmann water-film lobe, returns brdf*cos(light) */
float film(vec3 V,vec3 L,float m){ if(L.y<=0.) return 0.; vec3 H=normalize(L+V); float hy=max(H.y,1e-3); vec2 s=H.xz/hy; float e=dot(s,s)/(m*m); if(e>30.) return 0.;
  float F=.02+.98*pow(1.-clamp(dot(V,H),0.,1.),5.); return F*exp(-e)/(3.14159*m*m*hy*hy*hy*hy)*G1(max(V.y,.004),m)*G1(L.y,m)/(4.*max(V.y,.004)); }
float hg(float c,float g){ float k=1.+g*g-2.*g*c; return (1.-g*g)/(12.566*k*sqrt(k)); }
#define NB 3
uniform int uNB; uniform vec3 uBP[NB],uBD[NB],uBC[NB]; uniform vec2 uBQ[NB];
float beamI(int i,vec3 w){ float a=acos(clamp(dot(w,uBD[i]),-1.,1.)); return uBQ[i].x*exp(-a*a/.0125)+uBQ[i].y*exp(-a*a/.20); }
`
    const QUAD =
      HEAD +
      `void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,1.,1.); }`
    const PROJ = `vec4 proj(vec3 p){ vec3 r=p-uCam; float w=dot(r,uCF); return vec4(dot(r,uCR)/uTan.x,dot(r,uCU)/uTan.y,w*1.0024-24.03,w); }
` // near 12 m, far 10 km

    const FS_GROUND =
      COMMON +
      `
out vec4 o;
uniform int uNA; uniform vec4 uAC[6]; uniform vec2 uAD[6];
float treeH(float az){ float x=az*57.3; return 6.+9.*vn(vec2(x*.55,3.))+4.5*vn(vec2(x*2.3,9.))+2.*vn(vec2(x*7.,1.)); }
void main(){
  vec3 d=rayAt(gl_FragCoord.xy); float az=atan(d.x,d.z),a=pxa(); vec3 air=airl(az),c;
  if(d.y>-uCam.y/9000.){
    c=sky(d); float el=asin(d.y),D=3150.; float t=(treeH(az)-uCam.y)/D; float cov=clamp((t-el)/a+.5,0.,1.);
    float T=exp(-uBeta*D); c=mix(c,vec3(.0015)*T+air*(1.-T),cov);
  } else {
    float t=uCam.y/-d.y; vec3 p=uCam+d*t; vec2 g=normalize(d.xz); float fl=t*t*a/uCam.y,fs=t*a; vec2 w=abs(g)*fl+abs(g.yx)*fs;
    vec3 pv=paving(p.xz,w); vec3 V=-d; float vis=min(1.,1.);
    float n0=fbm(p.xz*.013),n1=mix(fbm(p.xz*vec2(.11,.05)),.5,clamp(w.y/22.,0.,1.)),n2=mix(vn(p.xz*.6),.5,clamp(w.y/3.,0.,1.));
    // turf, with mowing bands and tired patches
    float mow=mix(.5+.5*sin(p.x*.42),.5,clamp(w.x/7.,0.,1.));
    vec3 alb=vec3(.052,.056,.038)*(.30+.80*n0+.55*n1+.22*n2+.16*mow); float wet=0.,m=.09;
    // pavement
    float rw=rect(p.xz,vec2(XR-22.5,-700.),vec2(XR+22.5,ZT+60.),w);
    float slab=mix(vn(floor(p.xz/vec2(7.5,7.5))),.5,clamp(w.y/12.,0.,1.));
    vec3 asp=vec3(.062,.062,.064)*(.72+.5*n1+.10*slab); vec3 con=vec3(.115,.113,.106)*(.72+.36*n1+.22*slab);
    asp*=1.-.38*exp(-pow((abs(p.x-XR)-4.)/3.4,2.))*smoothstep(1500.,1950.,p.z)*(1.-smoothstep(2250.,2380.,p.z));   // rubber
    float paint=0.; if(rw>.01){ float dash=box1(mod(p.z,50.),0.,30.,min(w.y,50.)); dash=mix(dash,.6,clamp((w.y-20.)/40.,0.,1.));
      paint=max(paint,box1(p.x,XR-.45,XR+.45,w.x)*dash*.55); paint=max(paint,(box1(p.x,XR-22.3,XR-21.4,w.x)+box1(p.x,XR+21.4,XR+22.3,w.x))*.6);
      float ax=abs(p.x-XR); paint=max(paint,box1(ax,9.,17.,w.x)*box1(p.z,ZT-450.,ZT-400.,w.y)*.7); float key=box1(mod(ax,3.6),0.,1.8,min(w.x,3.6)); paint=max(paint,key*box1(ax,2.,21.,w.x)*box1(p.z,ZT-45.,ZT-6.,w.y)*.7); }
    asp=mix(asp,vec3(.34),paint);
    if(pv.y>.01){ float yl=box1(p.x,XA-.15,XA+.15,w.x)+box1(p.x,XB-.15,XB+.15,w.x)+box1(p.x,XC-.15,XC+.15,w.x); con=mix(con,vec3(.36,.27,.07),yl*.6); }
    float P=clamp(pv.x+pv.y+pv.z,0.,1.); alb=mix(alb,(asp*pv.x+con*pv.y+asp*pv.z)/max(P,1e-3),P);
    // standing water collects unevenly; the crowned runway drains toward its edges
    float pud=smoothstep(.40,.74,mix(fbm(p.xz*vec2(.075,.022)+3.1),.5,clamp(w.y/75.,0.,.8))+.10*pv.y);
    wet=uWet*P*(.52+.48*pud); m=mix(.085,.034,pud*uWet); alb*=mix(1.,.62,wet);
    // sky light and floodlight spill
    vec3 Esky=uGlow*vec3(.052,.053,.056); float Ef=floodE(p); float loc=.24*exp(-pow(length(p.xz-vec2(70.,60.))/150.,2.));
    vec3 col=alb/3.14159*(Esky+Ef*vec3(1.,.90,.74)+loc*vec3(1.,.80,.55));
    // wet film reflecting the low sky, blocked where an aircraft stands in the way
    vec3 r=vec3(d.x,-d.y,d.z); float fr=.02+.98*pow(1.-clamp(-d.y,0.,1.),5.); vec3 env=mix(airl(az),sky(normalize(vec3(r.x,r.y+m*1.4,r.z))),.55);
    float blk=1.; for(int i=0;i<uNA;i++){ vec3 q=p-uAC[i].xyz; float cs=cos(uAC[i].w),sn=sin(uAC[i].w); vec3 iv=1./vec3(uAD[i].y,uAD[i].y*1.15,uAD[i].x);
      vec3 ql=vec3(q.x*cs-q.z*sn,q.y,q.x*sn+q.z*cs)*iv, rl=vec3(r.x*cs-r.z*sn,r.y,r.x*sn+r.z*cs)*iv; float s=max(0.,-dot(ql,rl)/dot(rl,rl)); blk*=1.-.75*(1.-smoothstep(.7,2.1,length(ql+rl*s))); }
    col+=env*fr*wet*1.05*blk*G1(max(-d.y,.004),m*1.2);
    col+=env*fr*(1.-P)*.035;
    // aircraft landing lights on the ground
    for(int i=0;i<uNB;i++){ vec3 L=uBP[i]-p; float dl=length(L); L/=dl; float I=beamI(i,-L)/(dl*dl+9.)*exp(-uBeta*dl); col+=uBC[i]*I*(alb/3.14159*max(L.y,0.)+wet*(.7*film(V,L,m)+.3*film(V,L,.13))); }
    float T=exp(-tauTo(p)); c=col*T+air*(1.-T);
  }
  o=vec4(c,1.);
}`

    const VS_BUILD =
      COMMON +
      PROJ +
      `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aM; uniform mat3 uM; uniform vec3 uT;
out vec3 vW,vN,vL; flat out float vM; void main(){ vL=aP; vW=uM*aP+uT; vN=uM*aN; vM=aM; gl_Position=proj(vW); }`
    const FS_BUILD =
      COMMON +
      `in vec3 vW,vN,vL; flat in float vM; out vec4 o; uniform float uAmb;
void main(){ vec3 V=normalize(uCam-vW),N=normalize(vN); if(dot(N,V)<0.) N=-N; vec3 d=-V; float az=atan(d.x,d.z); vec3 air=airl(az);
  vec3 alb=vec3(.20,.20,.19),e=vec3(0.); float y=vW.y,z=vW.z; int M=int(vM+.5);
  if(M==1){ alb=vec3(.24,.235,.22); if(abs(N.x)>.5){ float bay=floor(z/9.),lit=.35+.75*h21(vec2(bay,3.)); float seg=floor(z/61.); lit*=.35+.9*h21(vec2(seg,11.));
      float mul=.78+.22*smoothstep(.10,.2,abs(fract(z/3.)-.5)); vec3 wc=mix(vec3(1.,.80,.55),vec3(.80,.95,1.),step(.62,h21(vec2(seg,5.))));
      e+=wc*lit*mul*1.35*smoothstep(4.2,5.,y)*(1.-smoothstep(8.6,9.4,y)); e+=wc*.35*step(.45,h21(vec2(floor(z/6.),8.)))*smoothstep(.4,.9,y)*(1.-smoothstep(3.,3.4,y)); } }
  else if(M==2){ alb=vec3(.15,.155,.165)*(.85+.15*step(.5,fract(z/1.4))); if(abs(N.x)>.5&&y<20.){ float od=step(.80,h21(vec2(floor(vW.z/41.),2.))); e+=vec3(1.,.74,.42)*.16*od*(1.-smoothstep(9.,12.,y)); } }
  else if(M==3){ alb=vec3(.34); e+=vec3(1.,.86,.66)*.05*smoothstep(46.,4.,y); }
  else if(M==4){ alb=vec3(.13); vec2 q=vec2(z/4.2,y/3.3); float r=h21(floor(q)+17.); e+=step(.80,r)*mix(vec3(1.,.74,.44),vec3(.85,.95,1.),step(.93,r))*.9*step(.2,fract(q.x))*step(.3,fract(q.y))*step(3.,y); }
  else if(M==5){ alb=vec3(.05); } else if(M==6){ alb=vec3(.02); e+=vec3(.34,.42,.38)*1.1; } else if(M==7){ alb=vec3(.42,.42,.38); if(vL.y>1.15&&vL.y<1.75&&(abs(vL.x)>.8||vL.z>0.)) alb=vec3(.02); }
  float up=N.y*.5+.5; float E=floodE(vW+N*6.); vec3 fl=vec3(1.,.88,.70);
  vec3 c=alb/3.14159*(mix(uGlow*vec3(.02),uGlow*vec3(.10),up)+fl*E*(.30+.55*max(0.,-N.x)*(1.-smoothstep(4.,30.,y)*.7)))+e;
  for(int i=0;i<uNB;i++){ vec3 L=uBP[i]-vW; float dl=length(L); L/=dl; c+=uBC[i]*beamI(i,-L)/(dl*dl+30.)*exp(-uBeta*dl)*alb/3.14159*max(dot(N,L),0.); }
  float T=exp(-tauTo(vW)); o=vec4(c*T+air*(1.-T),1.); }`

    const VS_PLANE =
      COMMON +
      PROJ +
      `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aM;
uniform mat3 uM; uniform vec3 uT; uniform float uGear,uFlex,uSemi; out vec3 vW,vN,vL,vNl; flat out float vM;
void main(){ vec3 p=aP; if(aM>4.5) p.y+=(1.-uGear)*2.6; else if(aM>.5&&aM<1.5||aM>2.5) p.y+=uFlex*pow(abs(p.x)/uSemi,2.); vL=p; vNl=aN; vW=uM*p+uT; vN=uM*aN; vM=aM; gl_Position=proj(vW); }`
    const FS_PLANE =
      COMMON +
      `in vec3 vW,vN,vL,vNl; flat in float vM; out vec4 o;
uniform vec3 uBody,uTail,uTip; uniform vec4 uWin,uFl,uGeo; uniform float uLand,uR; uniform mat3 uM;
/* uWin: z0,z1,y,level  uFl: strobe,beacon,logo,tailstrobe  uGeo: top y, tail z, fin base y, axis y */
vec3 pt(vec3 lp,vec3 n){ vec3 L=lp-vL; float r2=dot(L,L)+.4; return vec3(max(dot(n,L)/sqrt(r2),0.)/r2); }
void main(){ vec3 V=normalize(uCam-vW),N=normalize(vN),Nl=normalize(vNl); if(dot(N,V)<0.){ N=-N; Nl=-Nl; } int M=int(vM+.5); vec3 d=-V; float az=atan(d.x,d.z);
  vec3 alb=uBody; float gl=.55;
  if(M==0){ alb=mix(uBody,uBody*.62,smoothstep(.1,-.7,(vL.y-uGeo.w)/uR)); alb=mix(alb,uTail,smoothstep(uGeo.y+uR*5.2,uGeo.y+uR*3.6,vL.z+(vL.y-uGeo.w)*1.1)*.85); }
  else if(M==1){ alb=vec3(.40,.41,.42); gl=.4; } else if(M==2){ alb=uTail; } else if(M==3){ alb=mix(uBody,vec3(.42),.4); } else if(M==4){ alb=vec3(.03); gl=.1; } else { alb=vec3(.055); gl=.12; }
  float up=N.y*.5+.5; vec3 A=mix(uGlow*vec3(.010,.010,.010),uGlow*vec3(.052,.053,.056),up); float Ef=floodE(vW)+.10;
  vec3 c=alb/3.14159*(A*1.35+Ef*vec3(1.,.90,.74)*(.18+.9*max(dot(N,normalize(vec3(.80,.52,.05))),0.)));
  vec3 r=reflect(d,N); float F=.04+.96*pow(1.-clamp(dot(N,V),0.,1.),5.); vec3 env=r.y>0.?sky(r):airl(atan(r.x,r.z))*.35; c+=env*F*gl;
  // the aircraft's own lamps falling on its skin
  vec3 K=alb/3.14159; vec3 st=vec3(.95,.97,1.)*uFl.x*340.; c+=K*st*(pt(uTip+vec3(.3,0.,.4),Nl)+pt(uTip*vec3(-1.,1.,1.)+vec3(-.3,0.,.4),Nl)); c+=K*vec3(1.,.97,.95)*uFl.w*160.*pt(vec3(0.,uGeo.w+.6,uGeo.y-.6),Nl);
  vec3 bc=vec3(1.,.07,.045)*uFl.y*34.; c+=K*bc*(pt(vec3(0.,uGeo.w+uR*1.05+.5,uR*2.),Nl)+pt(vec3(0.,uGeo.w-uR*1.05-.6,uR*1.2),Nl));
  if(M==2) c+=K*vec3(1.,.90,.74)*uFl.z*11.*smoothstep(uGeo.x+1.,uGeo.z,vL.y); if(M==0) c+=K*uFl.z*2.2*smoothstep(uGeo.y+uR*5.5,uGeo.y+uR*2.5,vL.z);
  if(M==3||M==5) c+=K*vec3(1.,.93,.82)*uLand*(M==5?5.:1.6)*max(.25,Nl.z);
  if(M==0&&uWin.w>0.){ float y=abs(vL.y-uWin.z),s=smoothstep(uWin.x+.5,uWin.x,vL.z)*smoothstep(uWin.y-.5,uWin.y,vL.z)*step(.7,abs(Nl.x)); float cell=floor(vL.z/1.06); float bl=step(.24,h21(vec2(cell,sign(vL.x)*3.+uR)));
    e: c+=vec3(1.,.86,.66)*uWin.w*11.*s*(1.-smoothstep(.13,.24,y))*(.25+.75*bl)*smoothstep(.10,.2,abs(fract(vL.z/.53)-.5))*(.7+.5*h21(vec2(cell,9.))); }
  float T=exp(-tauTo(vW)); o=vec4(c*T+airl(az)*(1.-T),1.); }`.replace('e: ', '')

    /* lamps: a tight core plus single-scatter 1/r aureole whose strength follows optical depth */
    const VS_LAMP =
      COMMON +
      PROJ +
      `layout(location=0) in vec3 iP; layout(location=1) in vec3 iC; layout(location=2) in vec3 iX; out vec2 vP; flat out vec3 vE; flat out vec4 vK; flat out vec2 vC;
void main(){ vec3 r=iP-uCam; float D=length(r),ta=tauTo(iP),a=pxa(); vE=iC*exp(-ta)/(D*D*a*a); float L=max(vE.r,max(vE.g,vE.b));
  float kh=(.0016*ta+.0004)*iX.x; float R=clamp(L*kh/.0017,3.6,210.); vec4 q=proj(iP); vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
  if(L<.004||q.w<15.) { gl_Position=vec4(2.,2.,2.,1.); return; }
  vC=(q.xy/q.w*.5+.5)*uRes; float w=q.w-min(iX.y,q.w*.5); vec2 n=q.xy/q.w+k*R*2./uRes; gl_Position=vec4(n*w,w*1.0024-24.03,w); vP=k*R; vK=vec4(kh*(.80+.40*vn(iP.xz*.004+uWind*3.)),R,h21(iP.xz*.37),1.); }`
    const FS_LAMP =
      COMMON +
      `in vec2 vP; flat in vec3 vE; flat in vec4 vK; flat in vec2 vC; out vec4 o;
void main(){ vec2 p=gl_FragCoord.xy-vC; float r=length(p); if(r>vK.y) discard; if(vK.y<4.5){ o=vec4(vE*.283*exp(-r*r/1.125),1.); return; } float core=.283*exp(-r*r/1.125);
  float an=atan(p.y,p.x); float w=1.-r*r/(vK.y*vK.y); w*=w; float irr=.80+.40*vn(vec2(an*1.6+vK.z*40.,r*.03))*1.; irr*=mix(1.,.62,smoothstep(1.,-1.,p.y/(r*.6+1.)));
  vec3 h=vE*vK.x/(r+1.4)*w*irr; o=vec4(vE*core+h,1.); }`

    /* streaks on wet pavement */
    const VS_STREAK =
      COMMON +
      PROJ +
      `layout(location=0) in vec3 iP; layout(location=1) in vec3 iC; layout(location=2) in vec3 iX; flat out vec3 vL,vI;
void main(){ vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1); vec2 h=iP.xz-uCam.xz; float D=length(h); h/=D; float H=max(iP.y,.25); float a1=2.6*(uCam.y+H)/D+.006; float d1=max(uCam.y/a1,60.),d0=D*.995;
  float I=max(iC.r,max(iC.g,iC.b)); if(iX.z<.5||I*exp(-uBeta*D)/(D*H)<.002){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec3 P=vec3(uCam.x,0.,uCam.z)+vec3(h.x,0.,h.y)*mix(d0,min(d1,d0*.98),k.y); vec4 q=proj(P); float wd=I>30.?5.+k.y*13.:3.+k.y*4.; q.x+=(k.x*2.-1.)*wd*2./uRes.x*q.w; gl_Position=q; vL=vec3(iP.x,H,iP.z); vI=iC*iX.z; }`
    const FS_STREAK =
      COMMON +
      `flat in vec3 vL,vI; out vec4 o;
void main(){ vec3 s=vec3(0.); for(int i=0;i<2;i++){ vec3 d=rayAt(gl_FragCoord.xy+vec2(0.,float(i)*.5-.25)); if(d.y>-.002) continue; float t=uCam.y/-d.y; vec3 p=uCam+d*t; float a=pxa(); vec2 g=normalize(d.xz); vec2 w=abs(g)*t*t*a/uCam.y+abs(g.yx)*t*a;
    vec3 pv=paving(p.xz,w); float P=clamp(pv.x+pv.y+pv.z,0.,1.); if(P<.01) continue; float pud=smoothstep(.40,.74,mix(fbm(p.xz*vec2(.075,.022)+3.1),.5,clamp(w.y/75.,0.,.8))+.10*pv.y);
    float wet=uWet*P*(.45+.55*pud),m=mix(.085,.034,pud*uWet); vec3 L=vL-p; float dl=length(L); L/=dl; s+=vI/(dl*dl+.5)*wet*(.75*film(-d,L,m)+.25*film(-d,L,.14))*exp(-tauTo(p)-uBeta*dl); }
  o=vec4(s*.5*1.15,1.); }`

    const VS_PUFF =
      COMMON +
      PROJ +
      `layout(location=0) in vec3 iP; layout(location=1) in vec3 iC; layout(location=2) in vec3 iX; out vec2 vP; out vec3 vW; flat out vec3 vC,vX;
void main(){ vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vec3 p=iP+uCR*k.x*iX.x*1.5+uCU*k.y*iX.x*.9; vP=k; vC=iC; vX=iX; vW=p; gl_Position=proj(p); }`
    const FS_PUFF =
      COMMON +
      `in vec2 vP; in vec3 vW; flat in vec3 vC,vX; out vec4 o;
void main(){ float r=dot(vP,vP); if(r>1.||vW.y<0.) discard; float n=vn(vP*2.2+vX.z*31.)*.6+vn(vP*5.+vX.z*17.)*.4; float a=vX.y*(1.-r)*(1.-r)*(.35+1.1*n)*smoothstep(0.,1.2,vW.y); vec3 d=normalize(vW-uCam); float T=exp(-tauTo(vW)); vec3 c=vC*T+airl(atan(d.x,d.z))*(1.-T); o=vec4(c*a,a); }`

    /* landing-light beams integrated through haze (equi-angular sampling around the lamp) */
    const FS_BEAM =
      COMMON +
      `out vec4 o;
void main(){ vec2 fc=gl_FragCoord.xy*4.; vec3 d=rayAt(fc); float tm=d.y<-.0025?uCam.y/-d.y:14000.; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+fract(uTime*7.)*37.,vec2(.06711056,.00583715)))); vec3 s=vec3(0.);
  for(int i=0;i<uNB;i++){ vec3 q=uBP[i]-uCam; float dt=dot(q,d); float D=max(length(q-d*dt),max(.35,2.6*pxa()*dt)); float a=atan(-dt,D),b=atan(tm-dt,D); if(b<=a) continue; float k=0.; const int S=36;
    for(int n=0;n<S;n++){ float th=mix(a,b,(float(n)+j)/float(S)),t=D*tan(th); vec3 p=uCam+d*(dt+t); vec3 w=p-uBP[i]; float l=length(w)+1e-3; w/=l;
      float den=.62+.76*vn(p.xz*.016+uWind*30.+p.y*.03); k+=beamI(i,w)*(hg(dot(w,-d),.74)*.85+.012)*den*exp(-uBeta*l-uBeta*(dt+t)); }
    s+=uBC[i]*k*uBeta*(b-a)/D/float(S)*.37; }
  o=vec4(s,1.); }`

    /* lens: slightly decentred, astigmatic defocus that gets worse toward the corners; mild barrel distortion */
    const KERN = (() => {
      const k = []
      let W = 0
      for (let i = 0; i < 24; i++) {
        const r = Math.sqrt((i + 0.5) / 24),
          a = i * 2.39996
        const x = Math.cos(a) * r * 1.06 + 0.1 * r * r,
          y = Math.sin(a) * r * 0.9 - 0.06
        const w = Math.exp(-r * r * 1.9) * (1 + 0.35 * Math.cos(a - 0.8) * r)
        W += w
        k.push([x, y, w])
      }
      return k
        .map((v) => `vec3(${v[0].toFixed(4)},${v[1].toFixed(4)},${(v[2] / W).toFixed(5)})`)
        .join(',')
    })()
    const FS_LENS =
      HEAD +
      `uniform sampler2D uA,uB; uniform vec2 uRes; out vec4 o; const vec3 K[24]=vec3[24](${KERN});
void main(){ vec2 uv=gl_FragCoord.xy/uRes,c=uv-.5; c.x*=uRes.x/uRes.y; float r2=dot(c,c); float A=uRes.x/uRes.y; vec2 q=.5+(uv-.5)*(1.+.036*r2-.036*.25*(A*A+1.)); r2=min(r2,.85); float R=(1.60+1.25*r2)*uRes.y/576.; vec2 ax=normalize(c+vec2(1e-4)); vec3 s=vec3(0.);
  for(int i=0;i<24;i++){ vec2 k=K[i].xy; k+=ax*dot(k,ax)*r2*.55; vec2 p=q+k*R/uRes; s+=(texture(uA,p).rgb+texture(uB,q+k*3.4*R/uRes).rgb)*K[i].z; } o=vec4(min(s,vec3(4e3)),1.); }`
    const FS_DOWN =
      HEAD +
      `uniform sampler2D uA; uniform vec2 uPx; out vec4 o; void main(){ vec2 u=gl_FragCoord.xy*uPx*2.; vec3 s=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) s+=texture(uA,u+vec2(x,y)*uPx*1.1).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(s/16.,1.); }`
    const FS_UP =
      HEAD +
      `uniform sampler2D uA,uB; uniform vec2 uRes,uPx; uniform float uW,uK; out vec4 o; void main(){ vec2 u=gl_FragCoord.xy/uRes; vec3 s=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) s+=texture(uB,u+vec2(x,y)*uPx).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(texture(uA,u).rgb*uW+s/16.*uK,1.); }`
    /* auto exposure state, one texel: r = gain, g = velocity, b = metered level */
    const FS_AE =
      HEAD +
      `uniform sampler2D uA,uS; uniform float uE,uDt,uInit,uTgt; out vec4 o; void main(){ vec4 s=texelFetch(uS,ivec2(0),0); if(uInit>.5) s=vec4(1.,0.,0.,1.); float m=0.,W=0.;
  for(int y=0;y<14;y++) for(int x=0;x<24;x++){ vec2 u=(vec2(x,y)+.5)/vec2(24.,14.); vec3 c=texture(uA,u).rgb*uE*s.r; float w=1.-.55*length(u-.5); m+=w*dot(1.-exp(-c*1.3),vec3(.3,.55,.15)); W+=w; } m/=W;
  float g=clamp(s.r*pow(uTgt/max(m,1e-4),.55),.46,1.22); float e=log(g/s.r); if(abs(e)<.035) e=0.; float v=s.g+(e*2.6-s.g*2.9)*uDt; if(uInit>.5){ o=vec4(clamp(g,.8,1.1),0.,m,1.); return; } o=vec4(clamp(s.r*exp(v*uDt),.4,1.3),v,m,1.); }`

    /* sensor + ISP: glare, exposure, noise, response curve, motion-adaptive temporal noise reduction, caption */
    const FS_SENSOR =
      HEAD +
      `uniform sampler2D uA,uB,uB2,uE,uP; uniform vec2 uRes; uniform float uGain,uSeed,uInit; out vec4 o;
float h(vec2 p){ vec3 q=fract(p.xyx*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float gs(vec2 p){ return (h(p+uSeed)+h(p*1.31+uSeed*1.7+5.)+h(p*.77+uSeed*2.3+11.)-1.5)*2.; }
void main(){ vec2 fc=gl_FragCoord.xy,uv=fc/uRes,c=uv-.5; float asp=uRes.x/uRes.y; vec2 q=vec2(c.x*asp,c.y); float g=texelFetch(uE,ivec2(0),0).r*uGain;
  vec3 im=texture(uA,uv).rgb; vec3 bl=texture(uB,uv).rgb;
  // greasy dome: glare is stronger through smudges and drawn out along old wipe marks
  float sm=.65*vn(uv*vec2(3.1,2.3)+4.)+.35*vn(uv*vec2(9.,6.)+1.); vec3 st=vec3(0.); vec2 dr=normalize(vec2(.36,.93)); float W=0.; for(int i=-9;i<=9;i++){ if(i==0) continue; float f=float(i),w=exp(-abs(f)*.36); st+=texture(uB2,uv+dr*f*vec2(1.,asp)*.0062).rgb*w; W+=w; } st/=W;
  vec3 L=im*.93+bl*(.62+.95*sm*sm)+st*.0034*(.3+sm); L*=1.-.50*smoothstep(.12,1.05,dot(q,q)*1.02)-.10*dot(q,q); L=max(L*g*vec3(1.02,1.,.955),0.);
  // noise is mostly shot noise, partly correlated by demosaicing
  float n0=gs(fc),n1=gs(floor(fc*.5)+91.),n2=gs(floor((fc+1.)*.5)+37.); vec3 nz=vec3(.72*n0+.30*n1+.24*n2)+vec3(gs(floor(fc*.5)+211.),gs(floor(fc*.5)+307.)*.5,gs(floor(fc*.5)+401.)*1.15)*.40; float ly=dot(L,vec3(.3,.59,.11));
  L+=nz*sqrt(ly*.000330+.0000042); L+=(h(vec2(fc.x,3.))-.5)*.00030; float hp=h(floor(fc)+.5); if(hp>.99996) L+=vec3(.012,.008,.014)*fract(hp*7919.);
  L=max(L+.0024,0.); vec3 t=1.-exp(-L*1.32); t=pow(t,vec3(1./2.18)); float y=dot(t,vec3(.299,.587,.114)); t=mix(vec3(y),t,mix(.80,.88,smoothstep(.05,.45,y))); t=max(t*1.008-.018,0.);
  vec3 p=texture(uP,uv).rgb; float df=length(t-p); float k=mix(.36,1.,smoothstep(.035,.14,df)); if(uInit>.5) k=1.; t=mix(p,t,k); o=vec4(t,1.); }`
    /* sharpening, RGB to YCbCr */
    const FS_YUV =
      HEAD +
      `uniform sampler2D uA; uniform vec2 uRes; uniform float uC; out vec4 o;
vec3 smp(vec2 u){ vec3 c=texture(uA,u).rgb; if(uC<.5){ vec2 p=1.15/uRes; vec3 b=(texture(uA,u+vec2(p.x,0)).rgb+texture(uA,u-vec2(p.x,0)).rgb+texture(uA,u+vec2(0,p.y)).rgb+texture(uA,u-vec2(0,p.y)).rgb)*.25; c+=clamp((c-b)*.55,-.045,.06); }
  return clamp(c,0.,1.); }
void main(){ vec2 u=gl_FragCoord.xy/uRes; if(uC>.5) u=gl_FragCoord.xy*2./uRes; vec3 c=smp(u); float y=dot(c,vec3(.299,.587,.114)); o=uC>.5?vec4((c.b-y)*.564+.5,(c.r-y)*.713+.5,0.,1.):vec4(y,0.,0.,1.); }`
    /* closed-loop 8x8 DCT codec */
    const FS_DCT =
      HEAD +
      `uniform sampler2D uA,uP; uniform int uDir,uMode; uniform float uKeep,uQ; uniform vec2 uLim; out vec4 o; const float PI=3.14159265;
const float C[64]=float[64](${Array.from({ length: 64 }, (_, i) => {
        const k = i >> 3,
          n = i & 7
        return ((k ? 0.5 : Math.SQRT1_2 / 2) * Math.cos(((2 * n + 1) * k * Math.PI) / 16)).toFixed(
          8,
        )
      }).join(',')});
float cf(int k,int n){ return C[k*8+n]; }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy),ax=uDir==0?ivec2(1,0):ivec2(0,1); int k=(uDir==0?p.x:p.y)&7; ivec2 b=p-ax*k; vec2 s=vec2(0.);
  for(int i=0;i<8;i++){ ivec2 q=b+ax*i; vec2 v=texelFetch(uA,q,0).rg; if(uMode==0) v-=texelFetch(uP,q,0).rg*uKeep+(1.-uKeep)*.5; s+=v*(uMode<2?cf(k,i):cf(i,k)); }
  if(uMode==1){ ivec2 f=p&7; float fr=float(f.x+f.y),q=uQ*(1.+.16*fr+.030*fr*fr); if(f.x+f.y==0) q=uQ*.62; vec2 a=abs(s)/q; s=sign(s)*floor(a+(uKeep>.5?.27:.40))*q; }
  if(uMode==3) s+=texelFetch(uP,p,0).rg*uKeep+(1.-uKeep)*.5; o=vec4(s,0.,1.); }`
    /* light deblocking, then scale to the window */
    const FS_DEBLOCK =
      HEAD +
      `uniform sampler2D uY; uniform vec2 uRes; out vec4 o;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); float c=texelFetch(uY,p,0).r; for(int a=0;a<2;a++){ ivec2 d=a==0?ivec2(1,0):ivec2(0,1); int m=(a==0?p.x:p.y)&7; if(m==0||m==7){ float n=texelFetch(uY,clamp(p+(m==0?-d:d),ivec2(0),ivec2(uRes)-1),0).r; float e=n-c; c+=e*.30*(1.-smoothstep(.010,.035,abs(e))); } } o=vec4(c,0.,0.,1.); }`
    const FS_SHOW =
      HEAD +
      `uniform sampler2D uY,uC; uniform vec2 uRes,uOut; out vec4 o;
vec4 w4(float t){ vec4 x=vec4(1.+t,t,1.-t,2.-t); vec4 r; for(int i=0;i<4;i++){ float a=x[i]; r[i]=a<1.?(7.*a*a*a-12.*a*a+5.3333)/6.:(-2.3333*a*a*a+12.*a*a-20.*a+10.6667)/6.; } return r; }
void main(){ vec2 u=gl_FragCoord.xy/uOut,p=u*uRes-.5; ivec2 i=ivec2(floor(p)); vec2 f=p-vec2(i); vec4 wx=w4(f.x),wy=w4(f.y); ivec2 hi=ivec2(uRes)-1; float y=0.; for(int b=0;b<4;b++) for(int a=0;a<4;a++) y+=texelFetch(uY,clamp(i+ivec2(a-1,b-1),ivec2(0),hi),0).r*wx[a]*wy[b]; vec2 c=texture(uC,u).rg-.5; o=vec4(clamp(vec3(y+1.402*c.y,y-.344*c.x-.714*c.y,y+1.772*c.x),0.,1.),1.); }`

    /* ------------------------------------------------------------------ GL plumbing */
    let gl,
      G = null,
      W = 1024,
      H = 576

    function program(vs, fs) {
      const p = gl.createProgram()
      for (const [t, s] of [
        [gl.VERTEX_SHADER, vs],
        [gl.FRAGMENT_SHADER, fs],
      ]) {
        const o = gl.createShader(t)
        gl.shaderSource(o, s)
        gl.compileShader(o)
        if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost())
          throw new Error(gl.getShaderInfoLog(o) + '\n' + s.split('\n').slice(0, 3).join('\n'))
        gl.attachShader(p, o)
      }
      gl.linkProgram(p)
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
        throw new Error(gl.getProgramInfoLog(p))
      const L = {}
      const loc = (n) => (n in L ? L[n] : (L[n] = gl.getUniformLocation(p, n)))
      return {
        p,
        use() {
          gl.useProgram(p)
          return this
        },
        f(n, ...v) {
          const l = loc(n)
          if (l) gl['uniform' + v.length + 'f'](l, ...v)
          return this
        },
        i(n, v) {
          gl.uniform1i(loc(n), v)
          return this
        },
        v(n, k, a) {
          const l = loc(n)
          if (l) gl['uniform' + k + 'fv'](l, a)
          return this
        },
        m(n, a) {
          gl.uniformMatrix3fv(loc(n), false, a)
          return this
        },
        t(n, u, tex) {
          gl.activeTexture(gl.TEXTURE0 + u)
          gl.bindTexture(gl.TEXTURE_2D, tex)
          gl.uniform1i(loc(n), u)
          return this
        },
      }
    }
    function target(w, h, linear = true) {
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h)
      const f = linear ? gl.LINEAR : gl.NEAREST
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      const b = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, b)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
      return {
        t,
        b,
        w,
        h,
        free() {
          gl.deleteTexture(t)
          gl.deleteFramebuffer(b)
        },
      }
    }
    function meshVAO(m) {
      const a = gl.createVertexArray()
      gl.bindVertexArray(a)
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.v), gl.STATIC_DRAW)
      ;[
        [0, 3, 0],
        [1, 3, 12],
        [2, 1, 24],
      ].forEach(([l, n, o]) => {
        gl.enableVertexAttribArray(l)
        gl.vertexAttribPointer(l, n, gl.FLOAT, false, 28, o)
      })
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.i), gl.STATIC_DRAW)
      gl.bindVertexArray(null)
      return { a, n: m.i.length }
    }
    function instVAO() {
      const a = gl.createVertexArray(),
        b = gl.createBuffer()
      gl.bindVertexArray(a)
      gl.bindBuffer(gl.ARRAY_BUFFER, b)
      for (let l = 0; l < 3; l++) {
        gl.enableVertexAttribArray(l)
        gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 36, l * 12)
        gl.vertexAttribDivisor(l, 1)
      }
      gl.bindVertexArray(null)
      return { a, b }
    }

    function setup() {
      gl = canvas.getContext('webgl2', {
        antialias: false,
        alpha: false,
        depth: false,
        powerPreference: 'low-power',
        preserveDrawingBuffer: false,
      })
      if (!gl)
        return fail('This feed needs WebGL 2, which this browser or device does not provide.')
      if (!gl.getExtension('EXT_color_buffer_float'))
        return fail(
          'This feed needs floating-point render targets, which this device does not provide.',
        )
      const P = {
        ground: program(QUAD, FS_GROUND),
        build: program(VS_BUILD, FS_BUILD),
        plane: program(VS_PLANE, FS_PLANE),
        lamp: program(VS_LAMP, FS_LAMP),
        streak: program(VS_STREAK, FS_STREAK),
        puff: program(VS_PUFF, FS_PUFF),
        beam: program(QUAD, FS_BEAM),
        lens: program(QUAD, FS_LENS),
        down: program(QUAD, FS_DOWN),
        up: program(QUAD, FS_UP),
        ae: program(QUAD, FS_AE),
        sensor: program(QUAD, FS_SENSOR),
        yuv: program(QUAD, FS_YUV),
        dct: program(QUAD, FS_DCT),
        deblock: program(QUAD, FS_DEBLOCK),
        show: program(QUAD, FS_SHOW),
      }
      G = {
        P,
        mesh: {},
        structs: meshVAO(buildStructures()),
        van: meshVAO(buildVan()),
        lamps: instVAO(),
        puffs: instVAO(),
        empty: gl.createVertexArray(),
        ae: [target(1, 1, false), target(1, 1, false)],
        R: null,
        n: 0,
        init: 1,
        gop: 0,
      }
      for (const k in TYPES) G.mesh[k] = meshVAO(buildAircraft(TYPES[k]))
      gl.getError()
      resize(true)
      return true
    }
    function resize(force) {
      const dpr = Math.min(devicePixelRatio || 1, 2),
        vw = innerWidth,
        vh = innerHeight,
        asp = clamp(vw / vh, 1.0, 2.4)
      const cw = Math.min(vw, vh * asp),
        chh = Math.min(vh, vw / asp)
      canvas.style.margin = 'auto'
      canvas.style.width = cw + 'px'
      canvas.style.height = chh + 'px'
      const k = Math.min(1, 1920 / (cw * dpr))
      canvas.width = Math.round(cw * dpr * k)
      canvas.height = Math.round(chh * dpr * k)
      const h = 576,
        w = Math.round((h * asp) / 16) * 16
      if (!force && w === W && h === H && G.R) return
      W = w
      H = h
      if (G.R) G.R.free()
      const all = [],
        T = (...a) => {
          const t = target(...a)
          all.push(t)
          return t
        }
      const samples = Math.min(
        4,
        gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)[0] || 0,
      )
      const ms = gl.createFramebuffer(),
        rc = gl.createRenderbuffer(),
        rd = gl.createRenderbuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, ms)
      gl.bindRenderbuffer(gl.RENDERBUFFER, rc)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, W, H)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rc)
      gl.bindRenderbuffer(gl.RENDERBUFFER, rd)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, W, H)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rd)
      const R = {
        ms,
        scene: T(W, H),
        beam: T(W / 4, H / 4),
        lens: T(W, H),
        down: [],
        up: [],
        s: [T(W, H), T(W, H)],
        y: T(W, H, false),
        c: T(W / 2, H / 2, false),
        y1: T(W, H, false),
        y2: T(W, H, false),
        c1: T(W / 2, H / 2, false),
        c2: T(W / 2, H / 2, false),
        ry: [T(W, H, false), T(W, H, false)],
        rc: [T(W / 2, H / 2), T(W / 2, H / 2)],
        free() {
          all.forEach((t) => t.free())
          gl.deleteFramebuffer(ms)
          gl.deleteRenderbuffer(rc)
          gl.deleteRenderbuffer(rd)
        },
      }
      let bw = W,
        bh = H
      for (let i = 0; i < 7; i++) {
        bw = Math.max(2, bw >> 1)
        bh = Math.max(2, bh >> 1)
        R.down.push(T(bw, bh))
        R.up.push(T(bw, bh))
      }
      G.R = R
      G.init = 1
      // horizontal field of view stays put on wide windows; tall windows keep the vanishing point and most of the runway
      const hf =
        asp >= 1.6 ? 39 * DEG + (asp - 1.78) * 7 * DEG : lerp(30, 37.7, (asp - 1) / 0.6) * DEG
      const tx = Math.tan(hf / 2)
      G.tan = [tx, (tx * H) / W]
      const yaw = CAM.yaw + (asp < 1.6 ? -(1.6 - asp) * 4 * DEG : 0),
        pi = CAM.pitch + (asp < 1.6 ? (1.6 - asp) * 2 * DEG : 0),
        cy = Math.cos(yaw),
        sy = Math.sin(yaw),
        cp = Math.cos(pi),
        sp = Math.sin(pi),
        cr = Math.cos(CAM.roll),
        sr = Math.sin(CAM.roll)
      const F = [sy * cp, sp, cy * cp],
        r0 = [cy, 0, -sy],
        u0 = [-sy * sp, cp, -cy * sp]
      G.F = F
      G.Rt = r0.map((v, i) => v * cr + u0[i] * sr)
      G.U = u0.map((v, i) => v * cr - r0[i] * sr)
    }

    /* ------------------------------------------------------------------ lamps */
    const COL = {
      hal: [1, 0.84, 0.62],
      led: [0.9, 0.97, 1],
      warm: [1, 0.88, 0.7],
      sod: [1, 0.64, 0.3],
      blue: [0.13, 0.27, 1],
      green: [0.16, 1, 0.5],
      red: [1, 0.1, 0.06],
      amber: [1, 0.6, 0.13],
      white: [1, 0.96, 0.9],
    }
    const LAMPS = [],
      ANIM = []
    ;(() => {
      const L = (x, y, z, c, I, halo = 1, refl = 1) =>
        LAMPS.push(x, y, z, COL[c][0] * I, COL[c][1] * I, COL[c][2] * I, halo, 0.4, refl)
      // elevated edge fixtures throw most of their light along the runway, so distant ones hold up better than nearby ones
      const axis = (z) =>
        0.55 + 2.6 * Math.exp(-Math.pow(Math.atan((XR - CAM.x) / Math.max(z, 1)) / 0.17, 2))
      // runway edge: 60 m spacing, last 600 m toward the far end shows amber to this side
      for (let z = -40; z <= ZT; z += 60)
        for (const s of [-1, 1]) {
          const far = z > ZT - 600
          L(
            XR + s * 24.5,
            0.42,
            z,
            far ? 'amber' : 'hal',
            (far ? 42 : 46) * axis(z) * rr(0.62, 1.2) * (rnd() < 0.025 ? 0.2 : 1),
            1,
            2.6,
          )
        }
      for (let z = 700; z < ZT; z += 30)
        L(
          XR,
          0.05,
          z,
          z > ZT - 900 && (z / 30) & 1 ? 'red' : 'hal',
          16 * Math.exp(-Math.pow(Math.atan((XR - CAM.x) / z) / 0.15, 2)) * rr(0.6, 1.2),
          1,
        )
      for (let i = 0; i < 10; i++) L(XR - 22.5 + i * 5, 0.3, ZT + 3, 'red', 85 * rr(0.85, 1.1))
      // approach lights beyond the threshold face away; only their backscatter gets here
      for (let i = 1; i < 11; i++) L(XR, 1 + i * 0.35, ZT + i * 30, 'hal', 15, 2, 0)
      const gap = (z, list) => list.some((e) => Math.abs(z - e) < 36)
      const blue = (x, z) => L(x, 0.36, z, 'blue', 6.5 * rr(0.6, 1.25), 1)
      for (let z = 80; z < ZT - 60; z += 60) {
        for (const s of [-1, 1]) {
          if (!(s > 0 && gap(z, NEAR_CONN))) blue(XB + s * 15, z + 7)
          if (!gap(z, EXITS) && !(s > 0 && Math.abs(z - 2262) < 36)) blue(XA + s * 15, z + 21)
        }
        if (!gap(z, EXITS) && z < 1960) blue(XC - 15, z + 38)
      }
      const throat = (z, x0, x1) => {
        for (const s of [-1, 1]) {
          for (let x = x0 + 30; x < x1 - 20; x += 28) blue(x, z + s * 14)
          for (const a of [0.25, 0.6]) {
            blue(
              x0 + 15 + 24 * (1 - Math.cos(a * 1.5)),
              z + s * (14 + 24 * (1 - Math.sin(a * 1.5))),
            )
            blue(
              x1 - 15 - 24 * (1 - Math.cos(a * 1.5)),
              z + s * (14 + 24 * (1 - Math.sin(a * 1.5))),
            )
          }
        }
      }
      for (const z of NEAR_CONN) throat(z, XB, XR - 14)
      for (const z of EXITS) throat(z, XR + 14, XA)
      // green taxiway centreline (inset, seen well off their beam axis from here)
      for (let z = 330; z < 2440; z += 30) L(XA, 0.06, z, 'green', 9, 1, 0)
      for (const e of EXITS) for (let x = XR + 30; x < XC; x += 22) L(x, 0.06, e, 'green', 10, 1, 0)
      for (const e of NEAR_CONN)
        for (let x = XB + 10; x < XR - 24; x += 22) L(x, 0.06, e, 'green', 8, 1, 0)
      // stop bars on the near connectors face this way
      for (const z of NEAR_CONN)
        for (let i = -2; i <= 2; i++) L(XR - 92, 0.1, z + i * 4.6, 'red', 24, 1, 1)
      // mandatory and direction signs, faint internally lit panels
      for (const [x, z, c, I] of [
        [XR - 94, 878, 'red', 9],
        [XR - 40, 925, 'amber', 15],
        [XB + 22, 868, 'amber', 14],
        [XB + 23.4, 868, 'amber', 14],
        [XR + 40, 668, 'amber', 15],
        [XR + 40, 1208, 'amber', 15],
        [XR + 41.5, 1208, 'amber', 15],
        [XR + 40, 1788, 'amber', 15],
        [XR - 40, 1500, 'white', 12],
        [XR - 40, 2000, 'white', 12],
      ])
        L(x, 1.1, z, c, I, 0.6)
      // apron masts: twin or triple luminaire heads
      for (const m of MASTS) {
        const n = m.I > 2000 ? 3 : 2
        for (let i = 0; i < n; i++)
          L(
            m.x - 0.4,
            m.h + (i % 2) * 0.5,
            m.z + (i - (n - 1) / 2) * 1.9,
            m.c,
            (m.I / n) * rr(0.85, 1.1),
          )
      }
      // under-canopy and stand lights
      for (const g of GATES) {
        L(880, 5.8, g - 22, rnd() < 0.5 ? 'warm' : 'led', 190 * rr(0.5, 1.2))
        if (rnd() < 0.6) L(882, 4.4, g + 19, 'warm', 120 * rr(0.5, 1.2))
      }
      for (const [x, y, z, I] of [
        [804, 17, 2196, 160],
        [810, 15, 2300, 120],
        [798, 14, 2430, 170],
        [795, 9, 2610, 90],
        [818, 11, 2830, 80],
      ])
        L(x, y, z, 'sod', I)
      // landside roads and a few lamps beyond the fence
      for (let i = 0; i < 9; i++)
        L(
          1090 + rr(-20, 20),
          11,
          900 + i * 150 + rr(-20, 20),
          i % 4 ? 'sod' : 'led',
          420 * rr(0.5, 1.1),
          1,
          0,
        )
      for (const [x, z, I, c] of [
        [-155, 2786, 260, 'sod'],
        [-60, 2826, 170, 'sod'],
        [88, 2946, 150, 'warm'],
        [-300, 3080, 330, 'sod'],
        [-395, 3170, 260, 'sod'],
        [232, 3120, 240, 'sod'],
        [330, 3230, 210, 'led'],
        [560, 3200, 260, 'sod'],
        [690, 3260, 220, 'sod'],
        [905, 3080, 300, 'sod'],
      ])
        L(x, 8, z, c, I, 1, 0)
      // steady red obstruction lights
      L(294, 14.4, 2210, 'red', 26, 1, 0)
      L(1034, 35, 1702, 'red', 34, 1, 0)
      L(1034, 35, 1758, 'red', 34, 1, 0)
      L(830, 27.6, 2196, 'red', 30, 1, 0)
      ANIM.push(
        (t) => {
          for (const s of [-1, 1])
            for (let i = 0; i < 2; i++) {
              const f = 0.5 + 0.5 * Math.sin(t * TAU * 0.78 + (i ? Math.PI : 0) + s * 0.7)
              emit(XR - 92, 0.7, 900 + s * 17 + (i ? 0.7 : -0.7), COL.amber, 95 * f * f, 1, 0.4, 1)
            }
        },
        (t) => {
          const f = smooth(0.25, 0.6, 0.5 + 0.5 * Math.sin((t * TAU) / 2.35))
          emit(1015, 65, 1985, COL.red, 420 * f + 12, 1, 0.4, 0)
        },
        // rotating beacon beside the tower: one white and one green pass per turn, never pointed for long
        (t) => {
          const u = (t / 9.6) % 1
          const g = (c) => Math.exp(-Math.pow((((u - c + 1.5) % 1) - 0.5) * 46, 2))
          emit(1048, 41, 1742, COL.led, 5200 * g(0.25) + 8, 1, 0.4, 0)
          emit(1048, 41, 1742, COL.green, 3600 * g(0.75), 1, 0.4, 0)
        },
      )
    })()

    let buf = new Float32Array(9 * 3000),
      bn = 0
    function emit(x, y, z, c, I, halo, bias, refl) {
      if (I < 0.05 || bn > 2980 * 9) return
      buf[bn++] = x
      buf[bn++] = y
      buf[bn++] = z
      buf[bn++] = c[0] * I
      buf[bn++] = c[1] * I
      buf[bn++] = c[2] * I
      buf[bn++] = halo
      buf[bn++] = bias
      buf[bn++] = refl
    }
    /* a lamp on something that moves: spread across the shutter time */
    function emitV(p, v, c, I, halo, bias, refl) {
      const d = Math.hypot(p[0] - CAM.x, p[2] - CAM.z),
        px = (Math.hypot(v[0], v[1], v[2]) * 0.03) / d / ((2 * G.tan[1]) / H)
      const n = px > 0.8 ? 4 : 1
      for (let i = 0; i < n; i++) {
        const u = n > 1 ? (i / (n - 1) - 0.5) * 0.03 : 0
        emit(
          p[0] + v[0] * u,
          Math.max(0.05, p[1] + v[1] * u),
          p[2] + v[2] * u,
          c,
          I / n,
          halo,
          bias,
          refl,
        )
      }
    }
    const pulse = (t, dt, per, ph) => Math.floor(t / per + ph) !== Math.floor((t - dt) / per + ph)

    function basis(yaw, pitch, roll) {
      const sy = Math.sin(yaw),
        cy = Math.cos(yaw),
        sp = Math.sin(pitch),
        cp = Math.cos(pitch),
        sr = Math.sin(roll),
        cr = Math.cos(roll)
      const f = [sy * cp, sp, cy * cp],
        r0 = [cy, 0, -sy],
        u0 = [-sy * sp, cp, -cy * sp]
      return {
        f,
        r: r0.map((v, i) => v * cr - u0[i] * sr),
        u: u0.map((v, i) => v * cr + r0[i] * sr),
      }
    }
    const beamI = (a, q) => q[0] * Math.exp((-a * a) / 0.0125) + q[1] * Math.exp((-a * a) / 0.2)

    /* place an aircraft's lamps; returns its beam if the landing or taxi light is lit */
    function planeLamps(p, dt) {
      const T = p.T,
        b = basis(p.yaw, p.pitch, p.roll),
        at = (x, y, z) => [
          p.x + b.r[0] * x + b.u[0] * y + b.f[0] * z,
          p.y + b.r[1] * x + b.u[1] * y + b.f[1] * z,
          p.z + b.r[2] * x + b.u[2] * y + b.f[2] * z,
        ]
      p.b = b
      const cv = [CAM.x - p.x, CAM.y - p.y - 3, CAM.z - p.z],
        cd = Math.hypot(...cv),
        lx = (cv[0] * b.r[0] + cv[1] * b.r[1] + cv[2] * b.r[2]) / cd,
        lz = (cv[0] * b.f[0] + cv[1] * b.f[1] + cv[2] * b.f[2]) / cd,
        az = Math.atan2(lx, lz) / DEG
      const flex = p.y > 0.1 ? T.semi * 0.028 : 0
      p.flex = flex
      const tip = [T.tip[0], T.tip[1] + flex, T.tip[2]],
        t = T0
      if (p.nav) {
        const l = smooth(6, -4, az) * smooth(-122, -108, az),
          r = smooth(-6, 4, az) * smooth(122, 108, az),
          a = smooth(100, 125, Math.abs(az))
        emitV(at(-tip[0], tip[1], tip[2] + 0.3), p.vel, COL.red, 62 * l + 1.5, 1, 1.5, 1)
        emitV(at(tip[0], tip[1], tip[2] + 0.3), p.vel, [0.14, 1, 0.46], 58 * r + 1.5, 1, 1.5, 1)
        emitV(at(0, T.yc + T.H * 0.75, T.tz - 0.1), p.vel, COL.white, 34 * a, 1, 1.5, 1)
      }
      p.fs = p.ft = p.fb = 0
      if (p.strobe) {
        const P = p.sp,
          f = pulse(t, dt, P, p.so) || (p.dbl && pulse(t, dt, P, p.so - 0.17 / P)),
          g = pulse(t, dt, P, p.so + 0.43)
        if (f) {
          p.fs = 1
          for (const s of [-1, 1])
            emitV(at(s * tip[0], tip[1], tip[2] - 0.2), p.vel, COL.led, 2300, 1.4, 2, 1)
        }
        if (g) {
          p.ft = 1
          emitV(at(0, T.yc + T.H * 0.75, T.tz - 0.3), p.vel, COL.led, 1500, 1.4, 2, 1)
        }
      }
      if (p.beacon) {
        const u = ((t / p.bp + p.bo) % 1) * p.bp,
          f = u < 0.06 ? 1 : u < 0.12 ? 0.45 : 0
        p.fb = f
        if (f) {
          emitV(
            at(0, T.yc + T.H * (T.hump ? 1.38 : 1.04) + 0.25, T.R * 2),
            p.vel,
            COL.red,
            330 * f,
            1.2,
            0.5,
            1,
          )
          emitV(at(0, T.yc - T.H * 1.04 - 0.2, T.R * 1.2), p.vel, COL.red, 330 * f, 1.2, 1.2, 1)
        }
      }
      if (p.land < 0.01 && p.taxi < 0.01) return null
      // lamps point along the flight path, a touch below it
      const vv = Math.hypot(...p.vel),
        air = p.y > 1,
        dir = air
          ? norm([
              p.vel[0] / vv + b.f[0] * 0.4,
              p.vel[1] / vv + b.f[1] * 0.1,
              p.vel[2] / vv + b.f[2] * 0.4,
            ])
          : norm([b.f[0], -0.028, b.f[2]])
      const big = T.heavy ? 1.25 : T.prop ? 0.62 : 1,
        c = p.warm ? COL.warm : COL.led,
        qL = [4.6e5 * big, 4.2e3 * big],
        qN = [0.9e5, 3.6e3],
        ca = Math.acos(clamp((cv[0] * dir[0] + cv[1] * dir[1] + cv[2] * dir[2]) / cd, -1, 1))
      const I = (q, k) => beamI(ca, q) * k
      if (p.land > 0.01)
        for (const s of [-1, 1])
          emitV(at(s * T.root[0], T.root[1], T.root[2] + 0.4), p.vel, c, I(qL, p.land), 0, 3, 0)
      if (p.gear > 0.3)
        emitV(
          at(0, T.yc * 0.42, T.wb + 0.35),
          p.vel,
          c,
          I(qN, Math.max(p.taxi, p.land) * p.gear),
          0,
          1.5,
          0,
        )
      const q = [
        2 * qL[0] * p.land + qN[0] * Math.max(p.taxi, p.land) * p.gear,
        2 * qL[1] * p.land + qN[1] * Math.max(p.taxi, p.land) * p.gear,
      ]
      return {
        p: at(0, (T.root[1] + T.yc * 0.42) / 2, T.root[2] + 1.5),
        d: dir,
        c,
        q,
        w: I(q, 1) / (cd * cd),
      }
    }
    function vanLamps(v) {
      const b = basis(v.yaw, 0, 0),
        at = (x, y, z) => [v.x + b.r[0] * x + b.f[0] * z, y, v.z + b.r[2] * x + b.f[2] * z],
        cv = norm([CAM.x - v.x, 0, CAM.z - v.z]),
        f = cv[0] * b.f[0] + cv[2] * b.f[2],
        vel = [b.f[0] * v.v, 0, b.f[2] * v.v]
      v.b = b
      const a = Math.acos(clamp(f, -1, 1)),
        hd = 9000 * Math.exp((-a * a) / 0.02) + 420 * Math.exp((-a * a) / 0.35)
      for (const s of [-0.68, 0.68]) {
        emitV(at(s, 0.75, 2.6), vel, COL.led, hd, 1, 0.6, 1)
        emitV(at(s, 0.95, -2.6), vel, COL.red, 9 * smooth(0, -0.5, f), 1, 0.6, 1)
      }
      if (v.amber) {
        const u = (T0 / v.per + v.ph) % 1
        if (u < 0.1 || (u > 0.18 && u < 0.28))
          emitV(at(0, 2.2, 0.3), vel, COL.amber, 260, 1.2, 0.8, 1)
      }
    }

    /* ------------------------------------------------------------------ frame */
    const EXPO = 0.56,
      AE_TARGET = 0.04
    function render(dt) {
      const { P, R } = G
      G.n++
      // gather lamps and beams
      bn = 0
      buf.set(LAMPS)
      bn = LAMPS.length
      for (const f of ANIM) f(T0)
      let beams = []
      for (const p of planes) {
        const b = planeLamps(p, dt)
        if (b) beams.push(b)
      }
      for (const p of parked) {
        p.b = basis(p.yaw, 0, 0)
        p.flex = p.fs = p.ft = p.fb = 0
      }
      for (const v of vans) vanLamps(v)
      beams.sort((a, b) => b.w - a.w)
      beams = beams.slice(0, 3)
      const pad = (k, f) => {
        const a = new Float32Array((9 / 3) * k)
        beams.forEach((b, i) => a.set(f(b), i * k))
        return a
      }
      const bP = pad(3, (b) => b.p),
        bD = pad(3, (b) => b.d),
        bC = pad(3, (b) => b.c),
        bQ = pad(2, (b) => b.q)
      const common = (p) =>
        p
          .use()
          .f('uCam', CAM.x, CAM.y, CAM.z)
          .f('uCR', ...G.Rt)
          .f('uCU', ...G.U)
          .f('uCF', ...G.F)
          .f('uTan', ...G.tan)
          .f('uRes', W, H)
          .f('uWind', wx.ox, wx.oz)
          .f('uBeta', wx.b)
          .f('uTime', T0 % 1000)
          .f('uWet', wx.wet.v)
          .f('uGlow', wx.glow.v)
          .f('uCeil', wx.ceil.v)
          .i('uNB', beams.length)
          .v('uBP', 3, bP)
          .v('uBD', 3, bD)
          .v('uBC', 3, bC)
          .v('uBQ', 2, bQ)
      const tri = () => {
        gl.bindVertexArray(G.empty)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      const to = (t) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.b)
        gl.viewport(0, 0, t.w, t.h)
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, R.ms)
      gl.viewport(0, 0, W, H)
      gl.disable(gl.BLEND)
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(true)
      gl.clearDepth(1)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.depthMask(false)
      // ground + sky
      const near = planes.filter((p) => p.y < 70).slice(0, 6)
      common(P.ground).i('uNA', near.length)
      if (near.length)
        P.ground
          .v(
            'uAC',
            4,
            new Float32Array(
              near.flatMap((p) => [
                p.x,
                p.y + p.T.yc,
                p.z - Math.cos(p.yaw) * (p.T.L / 2 - p.T.zN),
                p.yaw,
              ]),
            ),
          )
          .v('uAD', 2, new Float32Array(near.flatMap((p) => [p.T.L * 0.5, p.T.R * 1.3])))
      gl.depthFunc(gl.ALWAYS)
      tri()
      gl.depthFunc(gl.LEQUAL)
      gl.depthMask(true)
      // solids
      common(P.build).m('uM', [1, 0, 0, 0, 1, 0, 0, 0, 1]).f('uT', 0, 0, 0)
      gl.bindVertexArray(G.structs.a)
      gl.drawElements(gl.TRIANGLES, G.structs.n, gl.UNSIGNED_INT, 0)
      for (const v of vans) {
        P.build.m('uM', [...v.b.r, 0, 1, 0, ...v.b.f]).f('uT', v.x, 0, v.z)
        gl.bindVertexArray(G.van.a)
        gl.drawElements(gl.TRIANGLES, G.van.n, gl.UNSIGNED_INT, 0)
      }
      common(P.plane)
      for (const p of [...parked, ...planes]) {
        const T = p.T,
          l = p.livery,
          S = P.plane
        S.m('uM', [...p.b.r, ...p.b.u, ...p.b.f])
          .f('uT', p.x, p.y, p.z)
          .f('uGear', p.gear)
          .f('uFlex', p.flex)
          .f('uSemi', T.semi)
          .f('uBody', l[0], l[1], l[2])
          .f('uTail', l[3], l[4], l[5])
          .f('uTip', T.tip[0], T.tip[1], T.tip[2])
          .f('uWin', T.winZ[0], T.winZ[1], T.winY, T.win * p.cabin)
          .f('uFl', p.fs, p.fb, p.logo, p.ft)
          .f('uGeo', T.top, T.tz, T.finBase, T.yc)
          .f('uLand', Math.max(p.land, p.taxi * 0.4))
          .f('uR', T.R)
        gl.bindVertexArray(G.mesh[p.type].a)
        gl.drawElements(gl.TRIANGLES, p.gear > 0.02 ? T.count : T.body, gl.UNSIGNED_INT, 0)
      }
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      // spray
      const pf = []
      for (const p of planes)
        for (const q of p.puffs) {
          const k = q.t / q.life,
            d2 = Math.pow(q.x - p.x, 2) + Math.pow(q.z - p.z, 2) + 90,
            fl = ((p.fs * 340) / d2) * 7 + ((p.ft * 240) / d2) * 7,
            bc = ((p.fb * 50) / d2) * 4
          pf.push(
            q.x,
            q.y,
            q.z,
            0.036 * wx.glow.v + fl + bc,
            0.034 * wx.glow.v + fl,
            0.032 * wx.glow.v + fl,
            q.r + q.g * q.t * (1.6 - 0.6 * k),
            q.a * smooth(0, 0.12, k) * (1 - k) * (1 - k),
            q.life % 1,
          )
        }
      if (pf.length) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
        common(P.puff)
        gl.bindVertexArray(G.puffs.a)
        gl.bindBuffer(gl.ARRAY_BUFFER, G.puffs.b)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pf), gl.DYNAMIC_DRAW)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pf.length / 9)
      }
      // lamps and their reflections
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.bindVertexArray(G.lamps.a)
      gl.bindBuffer(gl.ARRAY_BUFFER, G.lamps.b)
      gl.bufferData(gl.ARRAY_BUFFER, buf.subarray(0, bn), gl.DYNAMIC_DRAW)
      common(P.streak)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bn / 9)
      common(P.lamp)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bn / 9)
      gl.disable(gl.BLEND)
      gl.disable(gl.DEPTH_TEST)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, R.ms)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, R.scene.b)
      gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST)
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT])
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
      // beams in haze
      to(R.beam)
      common(P.beam)
      tri()
      // optics
      to(R.lens)
      P.lens.use().f('uRes', W, H).t('uA', 0, R.scene.t).t('uB', 1, R.beam.t)
      tri()
      let src = R.lens
      for (const d of R.down) {
        to(d)
        P.down
          .use()
          .f('uPx', 1 / src.w, 1 / src.h)
          .t('uA', 0, src.t)
        tri()
        src = d
      }
      const wts = [0.02, 0.017, 0.0145, 0.012, 0.0098, 0.0075, 0.0055]
      let last = R.down[6],
        lk = wts[6]
      for (let i = 5; i >= 0; i--) {
        to(R.up[i])
        P.up
          .use()
          .f('uRes', R.up[i].w, R.up[i].h)
          .f('uPx', 1 / last.w, 1 / last.h)
          .f('uW', wts[i])
          .f('uK', lk)
          .t('uA', 0, R.down[i].t)
          .t('uB', 1, last.t)
        tri()
        last = R.up[i]
        lk = 1
      }
      const [e0, e1] = G.ae
      to(e1)
      P.ae
        .use()
        .f('uE', EXPO)
        .f('uDt', Math.min(dt, 0.1))
        .f('uInit', G.init)
        .f('uTgt', AE_TARGET)
        .t('uA', 0, R.down[3].t)
        .t('uS', 1, e0.t)
      tri()
      G.ae = [e1, e0]
      const [s0, s1] = R.s
      to(s1)
      P.sensor
        .use()
        .f('uRes', W, H)
        .f('uGain', EXPO)
        .f('uSeed', (G.n * 17.137) % 311)
        .f('uInit', G.init)
        .t('uA', 0, R.lens.t)
        .t('uB', 1, R.up[0].t)
        .t('uB2', 2, R.down[1].t)
        .t('uE', 3, e1.t)
        .t('uP', 4, s0.t)
      tri()
      R.s = [s1, s0]
      // encode + decode
      to(R.y)
      P.yuv.use().f('uRes', W, H).f('uC', 0).t('uA', 0, s1.t)
      tri()
      to(R.c)
      P.yuv.f('uC', 1)
      tri()
      G.gop--
      const key = G.gop < 0 || G.init
      if (key) {
        G.gop = 60
        G.q = rr(0.9, 1.12)
      }
      const keep = key ? 0 : 1
      const codec = (inp, t1, t2, rec, q) => {
        const [r0, r1] = rec
        P.dct
          .use()
          .f('uKeep', keep)
          .f('uQ', (q * G.q) / 255)
        to(t1)
        P.dct.i('uDir', 0).i('uMode', 0).t('uA', 0, inp.t).t('uP', 1, r0.t)
        tri()
        to(t2)
        P.dct.i('uDir', 1).i('uMode', 1).t('uA', 0, t1.t)
        tri()
        to(t1)
        P.dct.i('uDir', 1).i('uMode', 2).t('uA', 0, t2.t)
        tri()
        to(r1)
        P.dct.i('uDir', 0).i('uMode', 3).t('uA', 0, t1.t)
        tri()
        return [r1, r0]
      }
      R.ry = codec(R.y, R.y1, R.y2, R.ry, key ? 8.0 : 7.0)
      R.rc = codec(R.c, R.c1, R.c2, R.rc, key ? 11 : 13)
      to(R.y1)
      P.deblock.use().f('uRes', W, H).t('uY', 0, R.ry[0].t)
      tri()
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, canvas.width, canvas.height)
      P.show
        .use()
        .f('uRes', W, H)
        .f('uOut', canvas.width, canvas.height)
        .t('uY', 0, R.y1.t)
        .t('uC', 1, R.rc[0].t)
      tri()
      G.init = 0
    }

    /* ------------------------------------------------------------------ run */
    const advance = (s) => {
      for (let n = Math.ceil(s / 0.05), i = 0; i < n; i++) stepWorld(s / n)
    }
    let lastT = 0,
      due = 0,
      held = false
    function loop(now) {
      if (!G || !G.R || held || gl.isContextLost()) return
      if (now < due - 3) return
      due = Math.max(due + 1000 / FPS, now - 1000 / FPS)
      let dt = lastT ? (now - lastT) / 1000 : 1 / FPS
      lastT = now
      if (dt > 0.4) {
        advance(Math.min(dt, 900) - 0.05)
        dt = 0.05
      } // tab was asleep: the airport was not
      stepWorld(dt)
      render(dt)
    }
    try {
      if (setup()) {
        initTraffic()
        advance(+Q.get('ff') || 0)
        play(loop)
      }
    } catch (e) {
      console.error(e)
      fail('The feed could not start on this device.')
    }
    addEventListener('resize', () => {
      if (G) {
        resize()
        render(1 / FPS)
      }
    })
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      G = null
    })
    canvas.addEventListener('webglcontextrestored', () => {
      try {
        setup()
      } catch (e) {
        console.error(e)
      }
    })

    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'l') want.arr = 1
      if (k === 't') want.dep = 1
      if (k === 'v') want.van = 1
    })

    /* inspection hooks for testing */
    window.runwayCam = {
      advance,
      frame: (dt = 0.05) => {
        stepWorld(dt)
        render(dt)
      },
      hold: (v) => {
        held = v
        lastT = 0
      },
      want,
      weather: wx,
      get planes() {
        return planes
      },
      get vans() {
        return vans
      },
      get time() {
        return T0
      },
      canvas,
      project(x, y, z) {
        const d = [x - CAM.x, y - CAM.y, z - CAM.z],
          q = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2],
          w = q(G.F)
        return [0.5 + q(G.Rt) / w / G.tan[0] / 2, 0.5 - q(G.U) / w / G.tan[1] / 2]
      },
      exposure() {
        gl.bindFramebuffer(gl.FRAMEBUFFER, G.ae[0].b)
        const a = new Float32Array(4)
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, a)
        return [...a]
      },
    }
  })()
}
try {
  startCamera()
} catch (error) {
  console.error(error)
  fail('The simulated camera could not start on this graphics driver.')
}
