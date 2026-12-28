import { cameraDisplay } from './display.js'
const { canvas, play, fail } = cameraDisplay('03')
function startCamera() {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
  })
  if (!gl) fail('This simulated feed needs WebGL 2.')
  else harbor()
  function harbor() {
    const { sin, cos, PI, exp, sqrt, hypot, abs, max, min, pow } = Math,
      tau = PI * 2
    let seed = 310703
    function rand() {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      return seed / 4294967296
    }
    const range = (a, b) => a + rand() * (b - a)
    const add = (a, b) => a.map((v, i) => v + b[i]),
      sub = (a, b) => a.map((v, i) => v - b[i]),
      mul = (a, s) => a.map((v) => v * s),
      cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a],
      unit = (a) => mul(a, 1 / (hypot(...a) || 1)),
      lerp = (a, b, t) => add(a, mul(sub(b, a), t))
    const verts = [],
      bulbs = [],
      boats = [null]
    let part = 0
    const iron = [0.049, 0.058, 0.061],
      black = [0.019, 0.026, 0.031],
      wood = [0.102, 0.089, 0.073],
      zinc = [0.153, 0.171, 0.172],
      ivory = [0.26, 0.27, 0.248],
      red = [0.23, 0.056, 0.03],
      rubber = [0.024, 0.027, 0.026]
    const amber = [1, 0.59, 0.265],
      cream = [1, 0.84, 0.56],
      led = [0.73, 0.92, 1],
      signal = [1, 0.075, 0.025],
      green = [0.07, 1, 0.61]
    function bulb(x, y, z, c, p = 1, size = 1, reflect = 0, mode = 0) {
      bulbs.push({ pos: [x, y, z], part, c, p, size, reflect, mode })
    }
    function tri(a, b, c, col) {
      const n = unit(cross(sub(b, a), sub(c, a)))
      for (let p of [a, b, c]) verts.push(...p, ...n, ...col, part)
    }
    function quad(a, b, c, d, col) {
      tri(a, b, c, col)
      tri(a, c, d, col)
    }
    function span(a, b, col) {
      for (let i = 0; i < a.length; i++) {
        let j = (i + 1) % a.length
        quad(a[i], a[j], b[j], b[i], col)
      }
    }
    function cap(a, col) {
      for (let i = 2; i < a.length; i++) tri(a[0], a[i - 1], a[i], col)
    }
    function slab(x, y, z, w, h, d, c, dx = 0, dz = 0, dw = 0, dd = 0) {
      const ring = (x, y, z, w, d) => [
        [x - w / 2, y, z - d / 2],
        [x + w / 2, y, z - d / 2],
        [x + w / 2, y, z + d / 2],
        [x - w / 2, y, z + d / 2],
      ]
      let a = ring(x, y - h / 2, z, w, d),
        b = ring(x + dx, y + h / 2, z + dz, w + dw, d + dd)
      span(a, b, c)
      cap(a, c)
      cap(b, c)
    }
    function rod(a, b, r, col, n = 7, r2 = r) {
      const v = unit(sub(b, a)),
        u = unit(cross(v, abs(v[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
        w = cross(v, u)
      const A = [],
        B = []
      for (let i = 0; i < n; i++) {
        let t = (i * tau) / n,
          q = add(mul(u, cos(t)), mul(w, sin(t)))
        A.push(add(a, mul(q, r)))
        B.push(add(b, mul(q, r2)))
      }
      span(A, B, col)
      cap(A, col)
      cap(B, col)
    }
    function pipe(x, z, y, Y, r, c, n = 9, r2 = r) {
      rod([x, y, z], [x, Y, z], r, c, n, r2)
    }
    function line(a, b, r = 0.015, col = black, sag = 0, N = 8) {
      if (!sag) return rod(a, b, r, col, 4)
      let last = a
      for (let i = 1; i <= N; i++) {
        let t = i / N,
          p = lerp(a, b, t)
        p[1] -= 4 * sag * t * (1 - t)
        line(last, p, r, col)
        last = p
      }
    }
    function tire(x, y, z, R, side = 1) {
      const loop = (r, z1) =>
        Array.from({ length: 16 }, (_, i) => [
          x + r * cos((i * tau) / 16),
          y + r * sin((i * tau) / 16),
          z + side * z1,
        ])
      const rings = [
        loop(0.58 * R, -0.09),
        loop(R, -0.08),
        loop(R, 0.065),
        loop(0.85 * R, 0.115),
        loop(0.56 * R, 0.105),
      ]
      for (let i = 1; i < rings.length; i++) span(rings[i - 1], rings[i], rubber)
      span(rings[4], rings[0], black)
    }
    // Local axes run from stern to bow, keel to masthead, and starboard to port.
    function trawler(x, z, yaw, s, type = 0, lit = false) {
      part = boats.length
      boats.push({ x, z, yaw, s, phase: range(0, 6.28) })
      const hull = [
        [0.036, 0.074, 0.094],
        [0.115, 0.062, 0.046],
        [0.08, 0.122, 0.126],
        [0.12, 0.134, 0.132],
      ][type % 4]
      const rim = type % 2 ? wood : zinc,
        paint = type === 1 ? zinc : ivory
      const sheer = [
        [-6.75, 1.48, 1.78],
        [-6.2, 1.87, 1.64],
        [-4.7, 2.05, 1.5],
        [-1, 2.14, 1.47],
        [1.75, 2.09, 1.62],
        [3.5, 1.91, 1.96],
        [5, 1.45, 2.27],
        [6.2, 0.8, 2.57],
        [7.16, 0.035, 2.84],
      ]
      function section(k, h, t = 0) {
        let a = [],
          b = []
        for (let [x, w, y] of sheer) {
          let X = x * (x > 0 ? 0.14 + 0.86 * k : 0.78 + 0.22 * k),
            Y = h + y * t
          a.push([X, Y, -w * k])
          b.unshift([X, Y, w * k])
        }
        return a.concat(b)
      }
      let keel = section(0.55, -1),
        belt = section(0.93, 0.12),
        top = section(1, 0, 1)
      cap(keel, black)
      span(keel, belt, [0.16, 0.045, 0.022])
      span(belt, top, hull)
      span(section(1.005, -0.195, 1), section(1.01, -0.114, 1), black)
      span(section(1.013, -0.065, 1), section(1.013, 0.02, 1), rim)
      span(top, section(0.92, -0.2, 1), iron)
      cap(section(0.92, -0.2, 1), wood)
      for (let side of [-1, 1]) {
        let prev
        for (let i = 4; i < sheer.length; i++) {
          const [X, W, Y] = sheer[i],
            A = [X, Y, side * W],
            B = [X, Y + 0.62, side * W]
          line(A, B, 0.027, zinc)
          if (prev) line(prev, B, 0.027, zinc)
          prev = B
        }
        for (let a of [-5.1, -2.8, 0.25, 2.16]) {
          const y = a > 1 ? 1.67 : 1.49,
            Z = side * (a < -4 ? 2.1 : 2.22)
          line([a - 0.13, y, Z], [a, y - 0.42, Z], 0.027, wood)
          tire(a, y - 0.55, Z, 0.34, side)
        }
        for (let i = 0; i < 4; i++)
          slab(-5.5 + i * 1.16, 1.25, side * 2.126, 0.31, 0.105, 0.05, black)
      }
      const cx = type === 1 ? -0.73 : 1.02
      slab(cx - 1, 2.01, 0, 4.8, 1.28, 3.2, paint)
      slab(cx, 2.5, 0, 3.34, 1.81, 3.4, paint)
      slab(cx, 3.69, 0, 3.41, 1.2, 3.38, paint, 0.13, 0, 0.24, 0.07)
      slab(cx + 0.1, 4.34, 0, 3.99, 0.18, 3.78, iron)
      slab(cx + 0.1, 4.43, 0, 3.93, 0.06, 3.8, rim)
      const glass = [0.024, 0.052, 0.065]
      for (let side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          let color =
            lit && i > 0 ? mul([0.94, 0.613, 0.328], range(0.5, 0.85)) : mul(glass, range(0.7, 1.5))
          slab(cx - 1.19 + i * 0.82, 3.74, side * 1.72, 0.715, 0.78, 0.042, black, 0.08)
          slab(cx - 1.19 + i * 0.82, 3.74, side * 1.749, 0.616, 0.652, 0.045, color, 0.08)
        }
        slab(cx - 2.59, 2.02, side * 1.615, 0.83, 1.36, 0.05, iron)
        slab(cx - 2.59, 2.29, side * 1.65, 0.49, 0.45, 0.05, glass)
        for (let i = 0; i < 2; i++)
          rod(
            [cx + 0.33 + i * 0.91, 2.43, side * 1.7],
            [cx + 0.33 + i * 0.91, 2.43, side * 1.76],
            0.185,
            black,
          )
        if (lit && side < 0) bulb(cx + 0.49, 3.73, side * 1.77, amber, 0.106, 1.1)
      }
      for (let i = -1; i <= 1; i++)
        slab(
          cx + 1.746,
          3.75,
          i * 1.02,
          0.055,
          0.76,
          0.86,
          lit ? mul(amber, 0.36 + 0.075 * i) : glass,
          0.18,
        )
      slab(cx + 0.31, 4.61, 0.25, 1.03, 0.38, 0.77, zinc)
      pipe(cx + 0.4, 0.25, 4.64, 5.21, 0.09, iron)
      slab(cx + 0.4, 5.24, 0.25, 1.53, 0.17, 0.28, ivory)
      const mx = cx - 0.89,
        my = [8.86, 7.7, 9.5, 8.13][type]
      pipe(mx, 0, 4.4, my, 0.103, zinc, 7, 0.055)
      pipe(mx, 0, my, my + 1.07, 0.019, iron)
      if (part === 4) {
        // Twin lifting booms and guy wires on the net boats.
        for (let k of [-1, 1]) {
          const hook = [-1.35, 8.65, 4.5 * k]
          rod([-2.9, 1.65, 1.36 * k], hook, 0.088, zinc, 8, 0.05)
          line(hook, [mx, my, 0], 0.02, iron, 0.09)
          line(hook, [-5.9, 4.4, 1.62 * k], 0.023, black, 0.22)
          line(hook, [-1.4, 6.6, k * 4.48], 0.014, iron)
          rod([-1.4, 6.6, k * 4.48], [-1.4, 6.34, k * 4.48], 0.091, iron)
          line(hook, [4, 2.58, 1.69 * k], 0.023, black, 0.26)
        }
        slab(2.44, 2.19, 0, 2.9, 1.52, 3.1, zinc, -0.27, 0, -0.15, -0.6)
        for (let k = 0; k < 3; k++)
          slab(3.77, 2.46, k * 0.82 - 0.82, 0.09, 0.45, 0.67, glass, -0.088)
      }
      for (let i = 0; i < 3; i++)
        pipe(cx + range(-1.5, 1.5), range(-1.5, 1.5), 4.42, range(5.72, 7.9), 0.018, black)
      for (let j of [0, 1]) {
        let y = my - 1.09 - j * 1.1
        slab(mx, y, 0, 1.39 + j * 0.88, 0.093, 0.1, zinc)
        line([mx - 0.86, y, 0], [mx, y + 0.66, 0], 0.024, iron)
      }
      pipe(mx, 0, my - 0.08, my + 0.14, 0.114, rubber)
      if (type === 3 || (lit && part === 1))
        bulb(mx, my + 0.084, 0, type === 3 ? cream : signal, 0.76, 0.63, 0, type === 3 ? 0 : 1)
      if (type === 3) {
        bulb(cx, 4.62, -1.8, green, 1.22, 0.95, 1.1)
        bulb(-6, 2.16, 0, amber, 0.73, 0.67)
      }
      pipe(cx - 2.01, 0.77, 2.52, 5.08, 0.309, iron)
      pipe(cx - 2.01, 0.77, 4.71, 5.09, 0.321, rubber)
      for (let i = 0; i < 3; i++)
        slab(-4.7, 1.69 + i * 0.48, 0.76, 1.73, 0.451, 1.64, i === 2 ? wood : iron)
      const by = type % 2 ? 4.92 : 5.71
      for (let k of [-1, 1]) {
        const end = [-5.74, by, k * 1.45]
        rod([-5, 1.37, k * 1.74], end, 0.089, iron)
        rod([-6.3, 1.49, k * 1.63], end, 0.064, iron)
        line(end, [mx, my - 0.77, 0], 0.018, black, 0.22)
        line([mx, my - 0.17, 0], [6.13, 3.19, k * 0.78], 0.014, iron, 0.16)
        line([mx, my - 0.69, 0], [cx - 0.8, 4.41, k * 1.65], 0.018, iron)
        line(end, [-5.72, 2, k * 0.86], 0.019, black, 0.13)
        if (type !== 2) {
          let B = [-7.8, by + 0.63, k * 1.98]
          rod([-3, 1.5, k * 1.43], B, 0.071, zinc)
          line(B, [mx, my - 0.23, 0], 0.016, black, 0.3)
          line(B, [-7.56, by - 1.19, k * 1.98], 0.022, black)
        }
      }
      rod([-5.74, by, -1.54], [-5.74, by, 1.54], 0.113, iron)
      rod([-4.72, 2.19, -1.81], [-4.72, 2.19, -0.11], 0.64, iron)
      for (let k = 0; k < 5; k++)
        rod([-4.72, 2.19, -1.82 + k * 0.41], [-4.72, 2.19, -1.77 + k * 0.41], 0.69, black)
      if (part === 1) {
        bulb(cx - 1.84, 4.16, -1.9, cream, 0.79, 0.66, 0.48)
        // Life ring, access ladder and guard rail under the wheelhouse.
        for (let i = 0; i < 20; i++) {
          const p = (t) => [cx - 0.77 + cos(t) * 0.334, 2.46 + sin(t) * 0.334, -1.84]
          rod(p((i * tau) / 20), p(((i + 1) * tau) / 20), 0.071, i % 5 !== 0 ? red : ivory, 6)
        }
        for (let x of [-1.31, -0.88]) line([x, 1.45, -1.95], [x, 4.36, -1.95], 0.029, zinc)
        for (let i = 0; i < 9; i++)
          line([-1.31, 1.64 + i * 0.31, -1.95], [-0.88, 1.64 + i * 0.31, -1.95], 0.025, zinc)
        for (let x of [-4.21, -2.51, -0.8, 0.91, 1.62])
          line([x, 1.44, -2.11], [x, 2.13, -2.11], 0.021, iron)
        line([-4.21, 2.13, -2.11], [1.62, 2.13, -2.11], 0.026, zinc)
        for (let i = 0; i < 3; i++) {
          let a = 3.5 + i * 0.278
          line(
            [a, 1.43, -1.867 + 0.298 * (a - 3.5)],
            [a + 0.18, 1.43, -1.819 + 0.298 * (a - 3.5)],
            0.036,
            zinc,
          )
        }
        slab(cx - 1.88, 4.25, -1.82, 0.34, 0.15, 0.29, black)
        line([cx - 1.88, 4.22, -1.82], [-5.75, by, -1.54], 0.019, black, 0.4)
        for (let i = 0; i < 7; i++) {
          rod([-4.3, 1.5 + i * 0.205, -1.8], [-3.05, 1.5 + i * 0.205, -1.8], 0.087, wood)
        }
        for (let x of [3.6, 4.71, 5.81]) {
          let z = x < 4 ? -1.9 : x < 5 ? -1.54 : -1.014
          rod([x, 1.39, z], [x, 1.39, z - 0.057], 0.103, black)
        }
      }
      part = 0
    }
    trawler(-10.95, 35.7, -0.58, 0.99, 0, true)
    trawler(-22.5, 47, -0.73, 1.24, 1)
    trawler(-14.8, 53, -0.49, 0.97, 2)
    trawler(18.97, 49, 3.87, 1.14, 1)
    trawler(29.27, 58, 3.67, 1.27, 0, true)
    trawler(12.78, 66, 3.74, 0.81, 2)
    trawler(31, 64, 3.51, 1.2, 2)
    trawler(-26, 73, -0.31, 1.35, 0)
    trawler(-80, 89, 0.095, 0.86, 3, true)
    const mobile = boats.length - 1
    function piling(x, z, H, r = 0.21, fancy = false) {
      pipe(x, z, -1, H, r, wood, 13, r * 0.9)
      for (let h of [0.32, H - 0.24, H - 0.096])
        pipe(x, z, h, h + 0.066, r * (h < 0.5 ? 1.04 : 0.95), iron, 13)
      pipe(x, z, H, H + 0.055, r * 0.94, zinc, 13)
      if (fancy) {
        for (let i = 0; i < 7; i++) {
          let t = range(0, tau)
          line(
            [x + cos(t) * r * 0.9, H + 0.063, z + sin(t) * r * 0.9],
            [x, H + 0.059, z],
            0.006,
            black,
          )
        }
        for (let i = 0; i < 5; i++)
          pipe(x, z, 1.25 + 0.052 * i, 1.3 + 0.052 * i, r * 1.06, mul(wood, 1.82), 15)
      }
    }
    function wharf(a, b, z, y = 1.02) {
      const L = b - a,
        x = (a + b) * 0.5
      slab(x, y - 0.34, z, L, 0.64, 3.7, iron)
      slab(x, y - 0.073, z, L + 0.1, 0.155, 3.86, wood)
      slab(x, y - 0.32, z - 1.91, L, 0.19, 0.17, wood)
      for (let X = a + 0.35; X < b; X += 3.1) {
        piling(X, z - 1.97, range(y + 0.36, y + 1.22))
        pipe(X, z + 1.4, -0.7, y + 0.05, 0.22, iron)
        if (rand() < 0.45) slab(X, y + 0.43, z, 1.15, 0.86, 1.54, wood)
        if (rand() < 0.72) tire(X + 1, y - 0.36, z - 2.09, 0.435, -1)
      }
    }
    function lamp(x, z, h, arm, c, p, refl, mode = 0) {
      pipe(x, z, 1, h - 0.23, 0.113, iron, 10, 0.064)
      pipe(x, z, 1, 1.81, 0.172, black)
      rod([x, h - 0.26, z], [x + arm * 0.26, h, z], 0.067, iron)
      rod([x + arm * 0.26, h, z], [x + arm, h, z], 0.056, iron)
      line([x, h - 0.87, z], [x + arm * 0.72, h, z], 0.023, iron)
      x += arm
      pipe(x, z, h - 0.25, h, 0.07, iron)
      pipe(x, z, h - 0.355, h - 0.19, 0.34, iron, 12, 0.13)
      pipe(x, z, h - 0.45, h - 0.35, 0.2, mul(c, 1.4))
      bulb(x, h - 0.51, z, c, p, 1.16, refl, mode)
    }
    wharf(-35, -14.8, 28.5)
    lamp(-16.44, 28.8, 7.34, 2.29, amber, 1.45, 1.76)
    piling(-13.98, 25.9, 2.45, 0.246)
    line([-13.98, 2.21, 25.9], [-13.8, 1.55, 35.5], 0.043, black, 0.59)
    wharf(-40, -6, 61)
    lamp(-10, 60, 7.25, 1.27, cream, 1.35, 1.3, 2)
    lamp(-24, 61, 8.4, 1.3, amber, 1.27, 0.73)
    pipe(-6.5, 60, 1, 3.04, 0.19, iron)
    bulb(-6.5, 3.18, 60, signal, 0.93, 0.81, 0.59, 3)
    wharf(19.34, 52, 41.65)
    lamp(21.56, 41.1, 8.38, -1.99, [0.85, 0.962, 1], 1.52, 1.47)
    lamp(29, 41, 7.62, -1, amber, 1.34, 0.97)
    piling(18.6, 39.1, 2.55, 0.27)
    piling(15.28, 40.45, 2.16, 0.22)
    line([15.28, 2.01, 40.45], [13.5, 2, 44.85], 0.036, black, 0.6)
    wharf(9.3, 50, 72)
    lamp(12.22, 71, 8.55, -1, amber, 1.45, 1.33)
    lamp(32, 71, 9.3, -1.6, cream, 1.22, 0.54)
    pipe(8.28, 69, -1, 2.5, 0.34, iron)
    pipe(8.28, 69, 2.5, 3.07, 0.18, iron)
    bulb(8.28, 3.08, 69, green, 1.15, 0.75, 0.71, 4)
    for (let j = 0; j < 3; j++) {
      let X = 7.4 + j * 0.51
      pipe(X, 70, -0.2, 2.1, 0.088, iron)
    }
    line([8.25, 2.11, 69], [10.27, 1.51, 70.3], 0.034, black, 0.23)
    // Near landing. Individual planks, wet curb, mooring hardware and cable.
    function pier(p, q, w, h, c) {
      let [x, , z] = p,
        [X, , Z] = q,
        d = mul(unit([z - Z, 0, X - x]), w * 0.5)
      const low = [sub(p, d), add(p, d), add(q, d), sub(q, d)],
        high = low.map((a) => add(a, [0, h, 0]))
      cap(high, c)
      span(low, high, c)
    }
    const corner = [0.21, 0.91, 5.91],
      end = [7.56, 0.91, 14.2]
    const deck = (t, w, h = 0) => add(lerp(corner, end, t), [w * 0.748, h, -w * 0.663])
    pier(deck(-0.65, 1.79, -0.48), deck(1, 1.79, -0.48), 3.64, 0.47, black)
    for (let i = -34; i < 52; i++) {
      let t = (i + 0.5) / 52
      pier(deck(t, 0), deck(t, 3.62), 0.203, range(0.118, 0.13), mul(wood, range(0.69, 1.22)))
    }
    pier(deck(-0.65, 0.035, -0.17), deck(1, 0.035, -0.17), 0.24, 0.365, wood)
    for (let i of [-0.16, 0.14, 0.43, 0.78, 0.985]) {
      let [x, , z] = deck(i, -0.17)
      piling(x, z, i === 0.78 ? 2.57 : 1.84, 0.228, true)
      for (let j = 0; j < 2; j++) {
        let [X, Y, Z] = deck(i + 0.04 + j * 0.024, 0.05, 0.205)
        pipe(X, Z, Y - 0.01, Y + 0.013, 0.03, iron, 6)
      }
    }
    for (let k of [0.52, 0.9]) {
      let [x, y, z] = deck(k, 0.465, 0.13)
      slab(x, y + 0.035, z, 0.53, 0.07, 0.47, iron)
      pipe(x, z, y + 0.04, y + 0.41, 0.133, iron, 12, 0.175)
      pipe(x, z, y + 0.4, y + 0.46, 0.22, iron, 14)
      rod([x - 0.156, y + 0.265, z - 0.15], [x + 0.156, y + 0.265, z + 0.15], 0.063, iron)
    }
    for (let j = 0; j < 8; j++) {
      let last
      for (let i = 0; i <= 34; i++) {
        let t = (tau * i) / 34,
          r = 0.49 - 0.034 * j + 0.038 * sin(3 * t + j)
        let p = deck(
          0.646 + cos(t) * r * 0.118,
          0.85 + sin(t) * r,
          0.16 + 0.022 * j + 0.013 * sin(5 * t),
        )
        if (last) line(last, p, 0.028, mul(wood, 1.67))
        last = p
      }
    }
    line(deck(0.645, 0.42, 0.18), deck(0.78, -0.18, 0.55), 0.047, wood, 0.125)
    line(deck(0.78, -0.18, 0.55), deck(0.43, -0.18, 0.52), 0.046, mul(wood, 1.49), 0.43)
    line(deck(0.43, -0.18, 0.48), deck(0.14, -0.18, 0.48), 0.045, wood, 0.336)
    line(deck(0.14, -0.18, 0.48), deck(-0.16, -0.18, 0.5), 0.045, wood, 0.37)
    line(deck(-0.16, -0.18, 0.5), deck(-0.46, -0.18, 0.49), 0.045, wood, 0.33)
    // Shore beyond the entrance
    slab(0, 0.02, 132, 260, 3.1, 30, black)
    for (let i = -6; i <= 6; i++) {
      let x = i * 17 + range(-2, 2),
        z = range(120, 140),
        h = range(3.8, 8),
        w = range(12, 21)
      slab(x, h * 0.5, z, w, h, 16, iron)
      slab(x, h + 1, z, w + 0.6, 2, 17, black, 0, 0, -w)
      for (let j = 0; j < 3; j++)
        pipe(x + range(-6, 6), z, h, h + range(1, 5), range(0.15, 0.63), iron)
      for (let j = 0; j < 7; j++) {
        if (rand() > 0.7) slab(x - 7 + 2 * j, h - 2, z - 8.1, 1.46, 0.71, 0.2, mul(cream, 1.6))
      }
    }
    for (let x of [-17, -5, 3, 5, 7, 16, 23, 26]) {
      const y = 2.93 + 1.5 * sin(x)
      bulb(x, y, 101.6, cos(x) < 0 ? amber : cream, 0.89, 0.6, x === 3 || x === -5 ? 0.94 : 0)
    }
    for (let i = 0; i < 38; i++) {
      let x = range(-78, 80),
        z = range(105, 124),
        y = range(3, 8)
      pipe(x, z, 0, y, 0.11, black)
      bulb(x, y, z, rand() < 0.7 ? amber : led, range(0.45, 1.13), range(0.5, 1), i % 7 ? 0 : 0.4)
    }
    function crane(x, z, h, dir) {
      slab(x, h * 0.29, z, 2.51, h * 0.58, 3.2, black)
      slab(x, h * 0.55, z, 8, 3.21, 4, iron)
      const apex = [x - dir * 3, h, z],
        base = [x + 2 * dir, h * 0.59, z],
        tip = [x + dir * h * 0.92, h * 1.28, z]
      for (let p of [[x - 3, h * 0.6, z], [x + 3, h * 0.6, z], tip]) line(apex, p, 0.149, black)
      rod(base, tip, 0.73, iron, 5, 0.29)
      for (let i = 0; i < 2; i++)
        line(add(tip, [i * 0.46, 0, 0]), add(tip, [i * 0.46, -h * 0.64, 0]), 0.055, black)
      slab(tip[0], h * 0.64, z, 0.66, 0.97, 0.62, iron)
      bulb(...apex, signal, 0.86, 0.67, 0, 1)
    }
    slab(42, 0.79, 111, 48, 2.74, 8, iron)
    slab(-44, 0.79, 114, 44, 2.74, 6, iron)
    crane(30, 109, 17.7, -1)
    crane(45, 113, 15, -1)
    crane(-35, 113, 12.3, 1)
    const glsl = `#version 300 es
precision highp float;
precision highp int;
uniform float T, flip, wind;
uniform vec2 F, res;
uniform sampler2D noiseMap, mirrorMap, scene;
uniform mat4 pose[10];
const vec2 center=vec2(.5,.637);
const float eye=4.08;
vec3 ray(vec2 uv){return vec3((uv-center)/F,1.);}
vec4 project(vec3 p){
 return vec4(2.*F*vec2(p.x,p.y*flip-eye)+p.z*(2.*center-1.),p.z*1.002-1.,p.z);
}
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float rnd(vec2 p){
 vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return textureLod(noiseMap,(i+f+.5)/256.,0.).r;
}
// Shearing mist layers move at different velocities and evolve as they mix.
float vapor(vec2 q){
 vec2 a=q+vec2(-.033,.006)*T;
 vec2 b=mat2(.84,.55,-.55,.84)*q+vec2(-.017,-.009)*T;
 float m=rnd(a*.74)+.53*rnd(b*1.9+4.);
 return m*.54+.26*rnd(a*3.7+m)+.128*rnd(b*8.2+m)+.065*rnd(a*17.+m)-.64;
}
float mist(vec2 r){return vapor(r*vec2(6.,9.)+vec2(31.,7.));}
vec3 air(vec2 r,float n){
 float h=max(r.y,0.);
 float glow=exp(-2.7*h-1.1*abs(r.x+.06));
 vec3 c=mix(vec3(.059,.095,.144),vec3(.265,.357,.395),glow);
 c+=vec3(.08,.066,.048)*exp(-12.*length((r-vec2(.07,.045))*vec2(.44,1.3)));
 return c*max(.42,1.+n*.46);
}
float fog(vec3 p,float n){
 float d=length(p)*.0188;
 float field=rnd(p.xz*.036+vec2(-.019,.003)*T+17.8);
 float k=exp(n*1.49+(field-.5)*.67+.28*sin(.042*T+.037*p.x)+.1);
 float bank=smoothstep(.64,.935,rnd(p.xz*.017+vec2(-.015,-.006)*T+4.2));
 k+=1.42*bank*exp(-max(0.,p.y)*.1);
 return 1.-exp(-d*d*k-.105*d);
}
`
    const screen = `
out vec2 uv;
void main(){
 uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 gl_Position=vec4(uv*2.-1.,0.,1.);
}`
    const sky = `
in vec2 uv;out vec4 color;
void main(){
 vec2 r=ray(uv).xy*vec2(1,flip);
 color=vec4(air(r,mist(r)),1);
}`
    const meshVS = `
layout(location=0)in vec3 position;
layout(location=1)in vec3 normal;
layout(location=2)in vec3 paint;
layout(location=3)in float id;
out vec3 P,N,C,local;
void main(){
 mat4 m=pose[int(id)];
 P=(m*vec4(position,1)).xyz;N=mat3(m)*normal;C=paint;local=position;
 gl_Position=project(P);
}`
    const meshFS = `
in vec3 P,N,C,local;out vec4 color;
vec3 lamp(vec3 pos,vec3 tint,vec3 n,vec3 v){
 vec3 l=pos-P;float d=length(l);l/=d;
 return tint*(sat(dot(n,l))+.35*pow(sat(dot(n,normalize(l+v))),24.))/(1.+d*d*.115);
}
void main(){
 if(P.y<-.102)discard;
 vec3 v=normalize(vec3(0,eye*flip,0)-P),n=normalize(N);
 if(dot(n,v)<0.)n=-n;
 vec2 r=(P.xy-vec2(0,eye*flip))/P.z;
 float grain=rnd(local.xz*4.5+local.y*9.);
 vec2 uv=vec2(local.x*.75-local.z*.66,local.x*.66+local.z*.75+local.y);
 if(abs(n.y)<.35)uv=vec2(local.x+local.z,local.y);
 float stain=texture(noiseMap,uv*vec2(.26,.018)).r;
 float tex=.51+.31*grain+.48*stain+.23*(texture(noiseMap,uv*.064).g-.5);
 vec3 tint=vec3(.33,.46,.56)*(.63+.5*max(0.,n.y));
 tint+=lamp(vec3(-14.15,6.83,28.8),vec3(5.1,2.69,1.12),n,v);
 tint+=lamp(vec3(19.57,7.87,41.1),vec3(3.65,4.12,4.7),n,v);
 tint+=lamp(vec3(11.22,8.,71.),vec3(3.4,1.97,1.),n,v);
 tint+=lamp(vec3(-10.,6.7,60.),vec3(3.,2.,1.41),n,v);
 tint+=lamp(vec3(9.,5.,7.),vec3(2.62,1.46,.72),n,v);
 vec3 col=C*tint*tex*(.4+.6*smoothstep(.0,.76,P.y));
 tint=lamp(vec3(-13.7,4.,35.),vec3(3.9,2.72,1.66),n,v);
 col+=C*tint;
 if(C.r>.31||C.b>.49){
  float shadow=smoothstep(3.32,4.12,local.y);
  float detail=rnd(local.xy*vec2(11.,2.)+local.z*vec2(13.,.6));
  col=C*(.32+.79*shadow)*(.57+.77*detail);
 }
 if(P.z<17.){
  float wet=max(0.,n.y)*(.28+stain)*(.24+.76*grain);
  float gloss=.62+.59*rnd(uv*vec2(8.,5.));
  col+=wet*vec3(.104,.123,.134)*gloss;
  col+=wet*vec3(.21,.146,.08)*smoothstep(.56,.85,stain)*exp(-abs(P.x-4.2));
 }
 float m=mist(r);
 float a=fog(P,m);
 // A low bank of sea mist collects along the distant waterfront.
 a+=.57*(1.-a)*smoothstep(48.,118.,P.z)*exp(-.09*abs(P.y));
 color=vec4(mix(col,air(r,m),a),1.);
}`
    const water = `
in vec2 uv;out vec4 color;
uniform vec4 lights[18],power[18];
uniform vec2 ship;
// Directional gravity waves with spatial phase modulation.
vec2 swell(vec2 p,vec2 dir,float k,float amp,float phase,float warp){
 vec2 D=normalize(dir);
 float t=dot(p,D)*k+T*sqrt(9.81*k)*.81+phase+warp;
 return D*amp*(sin(t)+.16*sin(t*2.+.57));
}
vec2 slope(vec2 p,float z,out float height){
 vec2 q=p+vec2(-.31,.13)*T;
 vec2 eddy=texture(noiseMap,q*.00095).rg-.5;
 float w=eddy.x*2.;
 height=.018*cos(dot(p,vec2(.614,1.575))+T*3.298+w)
       +.012*cos(dot(p,vec2(-1.26,1.815))+T*3.77+1.3+eddy.y)
       +.008*eddy.y;
 vec2 n=swell(p,vec2(.39,1),1.69,.029,0.,w)
       +swell(p,vec2(-.64,.92),2.21,.021,1.3,eddy.y)
       +swell(p,vec2(.87,-.33),3.53,.012,3.,w)
       +swell(p,vec2(-.15,1),4.28,.021,2.,-w);
 vec2 displaced=p+.43*n+.29*eddy;
 n+=swell(displaced,vec2(.27,1.),6.51,.017,.3,w)
   +swell(displaced,vec2(.79,.71),9.17,.012,3.,-w);
 vec2 r=displaced+vec2(.09,.28)*T;
 vec2 a=texture(noiseMap,r*vec2(.006,.014)).rg-.5;
 vec2 b=texture(noiseMap,(displaced+vec2(-.16,.23)*T)*vec2(.015,.036)).gb-.5;
 vec2 c=texture(noiseMap,(displaced+vec2(.045,.104)*T)*vec2(.043,.103)).br-.5;
 vec2 capillary=texture(noiseMap,(r+vec2(-.015,-.217)*T)*vec2(.102,.245)).rg-.5;
 n+=(a*.14+b*.111+c*.099+capillary*.093)*vec2(.81,1.)*(.91+.67*eddy.y);
 vec2 d=p-ship;float wake=abs(d.y)+.32*d.x;
 n.y+=.055*sin(wake*4.45)*exp(-.45*abs(wake)+.044*min(d.x,0.))*smoothstep(0.,4.,-d.x);
 return n*wind;
}
void main(){
 vec3 R=ray(uv);
 if(R.y>-.017)discard;
 float z=-eye/R.y;
 vec3 P=vec3(R.x*z,0.,z);
 float elevation;
 vec2 n=slope(P.xz,z,elevation);
 gl_FragDepth=1.001-.5/(z*(1.-elevation/eye));
 vec3 normal=normalize(vec3(n.x,1,n.y)), V=normalize(-R);
 vec3 bounce=reflect(-V,normal);
 vec2 mUV=center+F*vec2(bounce.x,-abs(bounce.y))/max(.35,bounce.z);
 mUV.y=min(center.y-.001,mUV.y);
 vec3 env=textureLod(mirrorMap,mUV,0.).rgb;
 float angle=sat(dot(normal,V));
 float fresnel=.107+.84*pow(1.-angle,2.9);
 vec3 base=vec3(.023,.051,.072);
 vec3 col=mix(base,env,fresnel);
 col*=.84+.16*smoothstep(.0,.115,angle);
 col*=1.+.24*sin(n.y*13.+n.x*4.);
 float haze=1.-exp(-.000222*z*z);
 col=mix(col,air(R.xy,mist(R.xy)),haze*.88);
 // Match the distribution of wave slopes to each light's half vector.
 for(int i=0;i<18;i++){
  vec3 L=lights[i].xyz-P;
  if(L.z<-.2||lights[i].w==0.)continue;
  float dx=L.x-L.z*R.x;
  if(abs(dx)>L.z*.26+2.4)continue;
  vec3 H=normalize(normalize(L)+V);
  vec2 err=(H.xz-n*H.y);
  float rough=.024+.013*smoothstep(19.,61.,z);
  float dist=dot(err,err)/(rough*rough);
  float spec=1.96*exp(-dist*.62)+.255*exp(-dist*.086)+.065*exp(-dist*.013);
  col+=power[i].rgb*spec*lights[i].w*(.46+.54*smoothstep(.0,.21,angle));
 }
 float fade=smoothstep(104.,225.,z);
 color=vec4(mix(col,air(R.xy,mist(R.xy)),fade),1.);
}`
    const haloVS = `
layout(location=0)in vec3 pos;
layout(location=1)in vec3 power;
layout(location=2)in float size;
out vec2 q;out vec3 tint;out float core;
void main(){
 vec2 corners[6]=vec2[6](vec2(-1,-1),vec2(1,-1),vec2(1,1),vec2(-1,-1),vec2(1,1),vec2(-1,1));
 q=corners[gl_VertexID%6];
 vec4 c=project(pos);
 vec2 ray=(pos.xy-vec2(0,eye))/pos.z;
 float n=mist(ray),f=fog(pos,n);
 float radius=size*(.037+6.24/pos.z);
 c.xy+=2.*q*radius*F*pos.z;
 c.z=c.w*(1.002-1./max(1.,pos.z-3.2));
 core=(.0011+.078*size/pos.z)/radius;
 tint=power*mix(1.,.211,f)*max(.47,1.+n*.96);
 gl_Position=c;
}`
    const haloFS = `
in vec2 q;in vec3 tint;in float core;out vec4 color;
void main(){
 float r=length(q);if(r>1.)discard;
 float m=vapor(q*1.56+gl_FragCoord.xy/res*8.);
 float f=r*(1.+.28*m);
 float k=exp(-sq(r/core)*.61);
 float foggy=.79*exp(-f*34.)+.37*exp(-f*7.05)+.093*exp(-f*2.72);
 vec3 glow=tint*(2.31*k+foggy*(1.-smoothstep(.6,1.,r)));
 glow+=tint*tint*(k*.8+exp(-f*44.));
 float star=exp(-abs(q.x)*20.-abs(q.y)*285.)+.51*exp(-abs(q.y)*14.-abs(q.x)*225.);
 glow+=.186*tint*tint*star;
 color=vec4(glow,0);
}`
    const finish = `
in vec2 uv;out vec4 color;
uniform vec4 drops[6];
uniform sampler2D history;
uniform float persistence;
float hash(vec2 p){
 vec3 p3=fract(p.xyx*vec3(.1031,.11369,.13787));p3+=dot(p3,p3.yzx+19.19);
 return fract((p3.x+p3.y)*p3.z);
}
void main(){
 vec2 pc=uv-.5,u=uv,px=1./res;
 float lens=0.;
 for(int i=0;i<6;i++){
  vec2 p=(u-drops[i].xy)/F/drops[i].z;
  float a=drops[i].w*exp(-dot(p,p)*1.83);
  u+=a*p*vec2(.012,.018);lens+=a;
 }
 float edge=dot(pc,pc);
 vec2 stepUV=px*(1.06+.83*edge+2.*lens);
 vec3 c=texture(scene,u).rgb*.4;
 c+=.15*(texture(scene,u+stepUV*vec2(.86,.51)).rgb+texture(scene,u-stepUV*vec2(.86,.51)).rgb+
 texture(scene,u+stepUV*vec2(-.51,.86)).rgb+texture(scene,u-stepUV*vec2(-.51,.86)).rgb);
 vec3 old=.5*(texture(history,u-.42*stepUV).rgb+texture(history,u+.42*stepUV).rgb);
 c=mix(c,old,persistence)+.015*lens;
 vec3 halo=(texture(scene,u+px*vec2(3.,2.)).rgb+texture(scene,u-px*vec2(3.,2.)).rgb+
 texture(scene,u+px*vec2(-2.,3.)).rgb+texture(scene,u-px*vec2(-2.,3.)).rgb)*.25;
 c=mix(c,halo,.105)+.35*max(halo-.23,0.);
 // Chroma is sampled more coarsely than brightness on the night feed.
 vec3 luma=vec3(.25,.64,.11);
 float y=dot(c,luma);
 vec2 cell=(floor(u*res*.5)*2.+1.)*px;
 vec3 chroma=.57*c+.32*texture(scene,cell).rgb+.11*halo;
 c=vec3(y)+(chroma-dot(chroma,luma))*(.49+.39*smoothstep(.075,.41,y));
 c=max(vec3(.0),c*vec3(.962,1.017,1.015)-.008);
 c=pow(c,vec3(1.06,1.056,1.049))*vec3(.97,1.,1.037);
 c*=1.0-.82*dot(pc,pc);
 vec2 pix=gl_FragCoord.xy;
 float frame=floor(T*15.);
 float g=hash(pix+mod(frame,501.)*.73)+hash(pix.yx+mod(frame,349.))-.99;
 float block=hash(floor(pix/8.)+mod(floor(T*3.),373.))-.5;
 float row=hash(vec2(pix.y,mod(frame,179.)))-.5;
 float fixedPattern=hash(pix)-.5;
 float gain=.018+.012*(1.-smoothstep(.04,.33,y));
 c+=gain*g+.012*block+.008*fixedPattern+.006*row;
 // Slight staircase in the low-light signal before enlargement.
 c=floor(c*146.+.5)/146.;
 color=vec4(c,1.);
}`
    function program(v, f) {
      const p = gl.createProgram()
      for (const [kind, body] of [
        [gl.VERTEX_SHADER, v],
        [gl.FRAGMENT_SHADER, f],
      ]) {
        const sh = gl.createShader(kind)
        gl.shaderSource(sh, glsl + body)
        gl.compileShader(sh)
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh))
        gl.attachShader(p, sh)
      }
      gl.linkProgram(p)
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
      const loc = {}
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        let name = gl.getActiveUniform(p, i).name
        loc[name.split('[')[0]] = gl.getUniformLocation(p, name)
      }
      return { p, loc }
    }
    const skyP = program(screen, sky),
      boatP = program(meshVS, meshFS),
      seaP = program(screen, water),
      glowP = program(haloVS, haloFS),
      postP = program(screen, finish)
    function layout(sizes, data) {
      let vao = gl.createVertexArray(),
        b = gl.createBuffer()
      gl.bindVertexArray(vao)
      gl.bindBuffer(gl.ARRAY_BUFFER, b)
      let stride = sizes.reduce((a, b) => a + b) * 4,
        o = 0
      sizes.forEach((s, i) => {
        gl.enableVertexAttribArray(i)
        gl.vertexAttribPointer(i, s, gl.FLOAT, false, stride, o)
        gl.vertexAttribDivisor(i, data ? 0 : 1)
        o += s * 4
      })
      if (data) gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW)
      gl.bindVertexArray(null)
      return { vao, b }
    }
    const mesh = layout([3, 3, 3, 1], verts),
      halos = layout([3, 3, 1])
    const count = verts.length / 10
    verts.length = 0
    function texture(unit, repeat = false) {
      gl.activeTexture(gl.TEXTURE0 + unit)
      const tex = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, tex)
      for (let ax of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, ax, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        repeat ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
      )
      return tex
    }
    texture(0, true)
    const grains = Uint8Array.from({ length: 256 * 256 * 4 }, () => rand() * 256)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, grains)
    gl.generateMipmap(gl.TEXTURE_2D)
    function target(unit) {
      const fbo = gl.createFramebuffer(),
        tex = texture(unit),
        depth = gl.createRenderbuffer()
      return { fbo, tex, depth, unit }
    }
    const mirror = target(1)
    let frame = target(2),
      previous = target(3),
      exposed = -1
    function sizeBuffer(b, w, h) {
      b.w = w
      b.h = h
      gl.activeTexture(gl.TEXTURE0 + b.unit)
      gl.bindTexture(gl.TEXTURE_2D, b.tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, b.fbo)
      gl.bindRenderbuffer(gl.RENDERBUFFER, b.depth)
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, b.tex, 0)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, b.depth)
    }
    let W, H, fx, fy
    function resize() {
      let w = max(1, innerWidth),
        h = max(1, innerHeight),
        a = w / h
      const scale = min(devicePixelRatio || 1, 768 / w, 704 / h, sqrt(331776 / (w * h)))
      W = canvas.width = max(2, Math.round(w * scale))
      H = canvas.height = max(2, Math.round(h * scale))
      fx = max(min(0.71, 1.93 / a), min(0.79, 1.62 / a), min(1.23, 0.94 / a))
      fy = fx * a
      sizeBuffer(mirror, Math.ceil(W * 0.72), Math.ceil(H * 0.72)) // Average four subpixels per sensor pixel to keep thin wires from flickering.
      sizeBuffer(frame, W * 2, H * 2)
      sizeBuffer(previous, W * 2, H * 2)
      exposed = -1
    }
    resize()
    addEventListener('resize', () => {
      resize()
      render()
    })
    const matrices = new Float32Array(160),
      lights = new Float32Array(72),
      power = new Float32Array(72),
      halodata = new Float32Array(7 * bulbs.length),
      drops = new Float32Array(24)
    matrices.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
    let t = 0,
      windNow = 1
    const pass = { start: 40, duration: 198, depth: 89 }
    const pts = (i, p) =>
      [0, 1, 2].map(
        (j) =>
          matrices[16 * i + j + 12] +
          p[0] * matrices[16 * i + j] +
          p[1] * matrices[16 * i + j + 4] +
          p[2] * matrices[16 * i + j + 8],
      )
    function motion() {
      windNow =
        0.98 + 0.113 * sin(t * 0.073) + 0.084 * sin(t * 0.129 + 1.3) + 0.043 * cos(0.337 * t)
      if (t > pass.start + pass.duration) {
        pass.start = t + range(74, 255)
        pass.duration = range(161, 240)
        pass.depth = range(85, 96)
      }
      boats.forEach((b, i) => {
        if (!i) return
        const { s, phase: a } = b
        if (i === mobile) {
          let u = max(0, min(1, (t - pass.start) / pass.duration))
          b.x = -81 + 162 * (u - 0.034 * sin(tau * u))
          b.z = pass.depth + 5 * sin(u * PI)
          b.yaw = 0.1 * cos(u * PI)
        }
        const wave = (f, k) => sin(f * t + a * k)
        const y = (0.038 * wave(1.09, 1) + 0.016 * wave(1.79, 3) + 0.019 * wave(0.67, 2)) * windNow
        const yaw = b.yaw + 0.012 * wave(0.32, 1) + 0.006 * wave(0.47, 2)
        const pitch = (0.0053 * wave(0.96, 2.1) + 0.0035 * wave(1.54, 4.2)) * windNow
        const roll = (0.0115 * wave(1.2, 3.2) + 0.005 * wave(1.77, 1.31)) * windNow
        const X = [cos(yaw) * cos(pitch), sin(pitch), sin(yaw) * cos(pitch)]
        const Z0 = [-sin(yaw), 0, cos(yaw)],
          Y0 = cross(Z0, X)
        const Y = add(mul(Y0, cos(roll)), mul(Z0, sin(roll))),
          Z = cross(X, Y)
        matrices.set(
          [
            ...mul(X, s),
            0,
            ...mul(Y, s),
            0,
            ...mul(Z, s),
            0,
            b.x + 0.09 * wave(0.385, 2),
            y,
            b.z + 0.12 * wave(0.35, 3),
            1,
          ],
          i * 16,
        )
      })
      const flick = t % 137.83
      let i = 0
      bulbs.forEach((l, j) => {
        const [x, y, z] = pts(l.part, l.pos)
        let pulse = 1
        if (l.mode === 1) pulse = 0.72 + 0.28 * pow(0.5 + 0.5 * cos(t * 2.147), 12)
        if (l.mode === 2 && flick > 98 && flick < 98.6) pulse = 0.3 + 0.7 * abs(sin(37 * t))
        if (l.mode === 3) pulse = 0.38 + 0.62 * pow(0.5 + 0.5 * cos(1.47 * t), 6)
        if (l.mode === 4) pulse = 0.64 + 0.36 * pow(0.5 + 0.5 * sin(1.04 * t), 3)
        const p = l.p * pulse
        halodata.set([x, y, z, ...mul(l.c, p), l.size], 7 * j)
        if (l.reflect && i < 18) {
          // Hulls and the two breakwaters interrupt the channel's light path.
          const path = l.part === mobile ? max(0, min(1, (0.159 - abs(x / z)) / 0.066)) : 1
          lights.set([x, y, z, l.reflect * pulse * path * exp(-0.000141 * (x * x + z * z))], i * 4)
          power.set([...l.c, 1], i * 4)
          i++
        }
      })
      gl.bindBuffer(gl.ARRAY_BUFFER, halos.b)
      gl.bufferData(gl.ARRAY_BUFFER, halodata, gl.DYNAMIC_DRAW)
      for (let i = 0; i < 6; i++) {
        let age = t + i * 22.9,
          cycle = 67.36 + i * 6.19,
          j = Math.floor(age / cycle)
        let f = (age % cycle) / cycle
        const v = (k) => 0.5 + 0.47 * sin(745.7 * k + i * 273.94 + j * 32.42)
        drops.set(
          [
            v(1),
            v(2) - 0.03 * f * f,
            0.007 + 0.018 * v(3),
            0.61 * min(1, f * 45) * max(0, 1 - f * 2.8),
          ],
          i * 4,
        )
      }
    }
    function use(prog, flip = 1) {
      gl.useProgram(prog.p)
      const u = prog.loc
      if (u.F) gl.uniform2f(u.F, fx, fy)
      if (u.res) gl.uniform2f(u.res, prog === glowP ? frame.w : W, prog === glowP ? frame.h : H)
      if (u.T) gl.uniform1f(u.T, t)
      if (u.wind) gl.uniform1f(u.wind, windNow)
      if (u.flip) gl.uniform1f(u.flip, flip)
      if (u.pose) gl.uniformMatrix4fv(u.pose, false, matrices)
      if (u.scene) gl.uniform1i(u.scene, frame.unit)
      if (u.history) gl.uniform1i(u.history, previous.unit)
      if (u.persistence) gl.uniform1f(u.persistence, t - exposed < 0.16 ? 0.2 : 0)
      if (u.mirrorMap) gl.uniform1i(u.mirrorMap, 1)
      return u
    }
    function screenPass() {
      gl.bindVertexArray(null)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    function render() {
      motion()
      for (const b of [mirror, frame]) {
        const flip = b === frame ? 1 : -1
        gl.bindFramebuffer(gl.FRAMEBUFFER, b.fbo)
        gl.viewport(0, 0, b.w, b.h)
        gl.clear(gl.DEPTH_BUFFER_BIT)
        gl.disable(gl.DEPTH_TEST)
        use(skyP, flip)
        screenPass()
        gl.enable(gl.DEPTH_TEST)
        use(boatP, flip)
        gl.bindVertexArray(mesh.vao)
        gl.drawArrays(gl.TRIANGLES, 0, count)
      }
      let u = use(seaP)
      gl.uniform4fv(u.lights, lights)
      gl.uniform4fv(u.power, power)
      gl.uniform2f(u.ship, boats[mobile].x, boats[mobile].z)
      screenPass()
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.depthMask(false)
      use(glowP)
      gl.bindVertexArray(halos.vao)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, bulbs.length)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
      gl.disable(gl.DEPTH_TEST)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, W, H)
      u = use(postP)
      gl.uniform4fv(u.drops, drops)
      screenPass()
      exposed = t
      ;[frame, previous] = [previous, frame]
    }
    let last = -100
    function update(now) {
      if (now - last >= 1000 / 15 - 1.2) {
        t = now * 0.001
        render()
        last = now
      }
    }
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
    canvas.addEventListener('webglcontextrestored', () => location.reload())
    play(update)
  }
}
try {
  startCamera()
} catch (error) {
  console.error(error)
  fail('The simulated camera could not start on this graphics driver.')
}
