/* Perspective view from a low-Earth-orbit camera. Textures are local NASA composites. */

import { vertex, fragment } from './orbit-shader.js'
const legacy = typeof document !== 'undefined' && document.body.classList.contains('legacy')
const PI = Math.PI,
  TAU = 2 * PI,
  DIST = 1 + 420 / 6371,
  TANGENT = Math.tan((55 * PI) / 360)
// A circular 420 km orbit in a fixed inertial plane, at real-time speed.
const ORBIT_SECONDS = 92.7 * 60
const INCLINATION = (51.6 * PI) / 180,
  ORBIT_RATE = TAU / ORBIT_SECONDS
// Sixteen revolutions close the ground track. The simulated Earth rotation
// is about 3% slower than sidereal rotation to make the loop seamless.
const LOOP_SECONDS = 16 * ORBIT_SECONDS,
  EARTH_RATE = TAU / LOOP_SECONDS
function loopTime(time) {
  return ((time % LOOP_SECONDS) + LOOP_SECONDS) % LOOP_SECONDS
}
function sunLongitude(time) {
  return 0.55 - EARTH_RATE * loopTime(time)
}
function sunDot(p, time) {
  return (
    Math.sin(p.lat) * Math.sin(0.16) +
    Math.cos(p.lat) * Math.cos(0.16) * Math.cos(p.lon - sunLongitude(time))
  )
}
function orbit(time) {
  time = loopTime(time)
  const phase = time * ORBIT_RATE + 0.48
  const si = Math.sin(INCLINATION),
    ci = Math.cos(INCLINATION)
  const lat = Math.asin(si * Math.sin(phase))
  const lon = Math.atan2(ci * Math.sin(phase), Math.cos(phase)) - 0.9 - EARTH_RATE * time
  // Earth-fixed velocity defines the camera's forward direction.
  const east = (ci * ORBIT_RATE) / Math.cos(lat) - EARTH_RATE * Math.cos(lat)
  const north = (si * Math.cos(phase) * ORBIT_RATE) / Math.cos(lat)
  return {
    lat,
    lon,
    heading: Math.atan2(east, north),
  }
}
function makeGL(canvas, images, invalidate) {
  const options = {
    alpha: false,
    antialias: false,
    preserveDrawingBuffer: !legacy,
  }
  const gl =
    canvas.getContext('webgl', options) ||
    (legacy && canvas.getContext('experimental-webgl', options))
  if (!gl) return null
  if (legacy) {
    const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)
    if (!precision || precision.precision < 20) return null
  }
  function shader(type, source) {
    const s = gl.createShader(type)
    gl.shaderSource(s, source)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s))
    return s
  }
  const program = gl.createProgram()
  gl.attachShader(program, shader(gl.VERTEX_SHADER, vertex))
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const pos = gl.getAttribLocation(program, 'position')
  gl.enableVertexAttribArray(pos)
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0)
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  images.forEach((image, i) => {
    let source = image
    if (image.width > max) {
      source = document.createElement('canvas')
      source.width = max
      source.height = max / 2
      source.getContext('2d').drawImage(image, 0, 0, source.width, source.height)
    }
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      legacy ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR,
    )
    if (!legacy) gl.generateMipmap(gl.TEXTURE_2D)
    gl.uniform1i(gl.getUniformLocation(program, ['dayMap', 'nightMap', 'cloudMap'][i]), i)
  })
  const anisotropy = !legacy && gl.getExtension('EXT_texture_filter_anisotropic')
  function sharpenSampling() {
    if (anisotropy)
      gl.texParameterf(
        gl.TEXTURE_2D,
        anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(8, gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)),
      )
  }
  gl.activeTexture(gl.TEXTURE0)
  sharpenSampling()
  gl.activeTexture(gl.TEXTURE0 + 3)
  const detailTexture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, detailTexture)
  if (legacy) {
    // Reuse the unused regional texture slot for a repeatable 64 KiB noise tile.
    const noise = new Uint8Array(256 * 256)
    let seed = 9703
    for (let i = 0; i < noise.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      noise[i] = seed >>> 24
    }
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.LUMINANCE,
      256,
      256,
      0,
      gl.LUMINANCE,
      gl.UNSIGNED_BYTE,
      noise,
    )
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  } else {
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGB,
      1,
      1,
      0,
      gl.RGB,
      gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0]),
    )
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  }
  gl.uniform1i(gl.getUniformLocation(program, 'detailMap'), 3)
  const tileInfo = gl.getUniformLocation(program, 'tileInfo')
  let requested = '',
    available = ''
  function requestTile(lat, lon) {
    const u = (((lon / TAU + 0.5) % 1) + 1) % 1
    const x = Math.min(3, Math.floor(u * 4))
    const y = Math.max(0, Math.min(1, Math.floor((0.5 - lat / PI) * 2)))
    const key = x + '-' + y
    if (max >= 4096 && key !== requested) {
      requested = key
      const image = new Image()
      image.onload = () => {
        if (requested !== key || gl.isContextLost()) return
        gl.activeTexture(gl.TEXTURE0 + 3)
        gl.bindTexture(gl.TEXTURE_2D, detailTexture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image)
        gl.generateMipmap(gl.TEXTURE_2D)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
        sharpenSampling()
        available = key
        invalidate()
      }
      image.src = new URL('../earth/' + key + '.jpg', import.meta.url).href
    }
    gl.uniform3f(tileInfo, x, y, available === key ? 1 : 0)
  }
  const location = gl.getUniformLocation(program, 'location')
  const offset = gl.getUniformLocation(program, 'cloudOffset')
  const heading = gl.getUniformLocation(program, 'heading')
  const sun = gl.getUniformLocation(program, 'sun')
  return (lat, lon, time, direction) => {
    gl.viewport(0, 0, canvas.width, canvas.height)
    if (!legacy) requestTile(lat, lon)
    const solar = sunLongitude(time)
    gl.uniform1f(heading, direction)
    gl.uniform3f(
      sun,
      Math.sin(solar) * Math.cos(0.16),
      Math.sin(0.16),
      Math.cos(solar) * Math.cos(0.16),
    )
    gl.uniform2f(location, lat, lon)
    gl.uniform1f(offset, Math.sin((loopTime(time) * TAU) / LOOP_SECONDS) * 0.001)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
}
// Software projection for browsers without WebGL. Geometry is calculated once.
function makeCPU(canvas, images) {
  const w = canvas.width,
    h = canvas.height,
    ctx = canvas.getContext('2d')
  const out = ctx.createImageData(w, h),
    data = out.data
  const maps = images.map((img) => {
    const c = document.createElement('canvas')
    c.width = Math.min(img.width, 4096)
    c.height = c.width / 2
    const g = c.getContext('2d')
    g.drawImage(img, 0, 0, c.width, c.height)
    return { w: c.width, h: c.height, p: g.getImageData(0, 0, c.width, c.height).data }
  })
  const samples = []
  const tilt = (55 * PI) / 180,
    ca = Math.cos(tilt),
    sa = Math.sin(tilt)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = (((x + 0.5) / w) * 2 - 1) * TANGENT * (1200 / 760),
        b = (1 - ((y + 0.5) / h) * 2) * TANGENT
      let rx = a,
        ry = b * ca + sa,
        rz = b * sa - ca
      const length = Math.sqrt(rx * rx + ry * ry + rz * rz)
      rx /= length
      ry /= length
      rz /= length
      const along = -DIST * rz,
        impact = Math.sqrt(Math.max(0, DIST * DIST - along * along))
      if (along > 0 && impact < 1) {
        const d = along - Math.sqrt(1 - impact * impact)
        const nx = d * rx,
          ny = d * ry,
          nz = DIST + d * rz
        const facing = Math.max(0, -nx * rx - ny * ry - nz * rz)
        samples.push([nx, ny, nz, Math.pow(1 - facing, 3), (y * w + x) * 4])
      } else {
        const glow = along > 0 ? Math.exp(-Math.max(0, impact - 1) / 0.0055) * 0.8 : 0
        const k = (y * w + x) * 4
        data[k] = 1 + glow * 35
        data[k + 1] = 2 + glow * 85
        data[k + 2] = 4 + glow * 150
        data[k + 3] = 255
      }
    }
  const base = new Uint8ClampedArray(data)
  function sample(map, u, v, channel) {
    const x = u * map.w - 0.5,
      y = Math.max(0, Math.min(map.h - 1, v * map.h - 0.5))
    const ix = Math.floor(x),
      iy = Math.floor(y),
      fx = x - ix,
      fy = y - iy
    const x0 = (ix + map.w) % map.w,
      x1 = (x0 + 1) % map.w,
      y1 = Math.min(iy + 1, map.h - 1)
    const a = map.p[(iy * map.w + x0) * 4 + channel],
      b = map.p[(iy * map.w + x1) * 4 + channel]
    const d = map.p[(y1 * map.w + x0) * 4 + channel],
      e = map.p[(y1 * map.w + x1) * 4 + channel]
    return (a + (b - a) * fx) * (1 - fy) + (d + (e - d) * fx) * fy
  }
  return (lat, lon, time, heading) => {
    data.set(base)
    const a = Math.sin(lat),
      b = Math.cos(lat),
      sl = Math.sin(lon),
      cl = Math.cos(lon)
    const sh = Math.sin(heading),
      ch = Math.cos(heading),
      solar = sunLongitude(time)
    const sun = [Math.sin(solar) * Math.cos(0.16), Math.sin(0.16), Math.cos(solar) * Math.cos(0.16)]
    for (const [sx, sy, z, haze, k] of samples) {
      const x = sx * ch + sy * sh,
        y = -sx * sh + sy * ch
      const nx = x * cl - y * a * sl + z * b * sl,
        ny = y * b + z * a,
        nz = -x * sl - y * a * cl + z * b * cl
      const u = (((Math.atan2(nx, nz) / TAU + 0.5) % 1) + 1) % 1,
        v = 0.5 - Math.asin(Math.max(-1, Math.min(1, ny))) / PI
      const dot = nx * sun[0] + ny * sun[1] + nz * sun[2]
      let f = Math.max(0, Math.min(1, (dot + 0.12) / 0.28))
      f = f * f * (3 - 2 * f)
      const day = maps[0],
        night = maps[1]
      const nr = sample(night, u, v, 0),
        ng = sample(night, u, v, 1)
      const red = sample(day, u, v, 0),
        green = sample(day, u, v, 1),
        blue = sample(day, u, v, 2)
      const ocean = 1 - Math.max(0, Math.min(1, (Math.max(red, green, blue) / 255 - 0.028) / 0.057))
      const cloudMap = maps[2],
        cu = (u + Math.sin((loopTime(time) * TAU) / LOOP_SECONDS) * 0.001 + 1) % 1
      let cloud = Math.max(0, Math.min(1, (sample(cloudMap, cu, v, 0) / 255 - 0.2) / 0.74))
      cloud = cloud * cloud * (3 - 2 * cloud)
      const opacity = 1 - Math.exp(-cloud * 1.25)
      const light = Math.max(0, Math.min(1, (Math.max(nr, ng) / 255 - 0.2) / 0.54))
      for (let j = 0; j < 3; j++) {
        const base = [red, green, blue][j] * (1 - ocean) + [23, 66, 95][j] * ocean
        const d =
          (base * (1 - opacity) + [219, 226, 231][j] * opacity) * (0.72 + 0.28 * Math.max(dot, 0))
        const dark =
          2 + d * [0.024, 0.036, 0.065][j] + light * [255, 176, 82][j] * 0.95 * (1 - cloud * 0.7)
        const air = [0.025, 0.055, 0.13][j] * (1 - f) + [0.24, 0.53, 0.79][j] * f
        data[k + j] = (d * f + dark * (1 - f)) * (1 - haze * 0.57) + 255 * air * haze * 0.57
      }
      data[k + 3] = 255
    }
    ctx.putImageData(out, 0, 0)
  }
}
function create(invalidate) {
  const surface = document.createElement('canvas')
  surface.width = legacy ? 768 : 1200
  surface.height = legacy ? 486 : 760
  let render = null,
    ready = false,
    last = -1,
    mode = 'loading'

  let surfaceCPU = null
  if (typeof Image !== 'undefined') {
    const images = [new Image(), new Image(), new Image()]
    let loaded = 0
    const software = () => {
      if (surface.parentNode) surface.parentNode.removeChild(surface)
      const cpu = document.createElement('canvas')
      cpu.width = legacy ? 300 : 600
      cpu.height = legacy ? 190 : 380
      try {
        render = makeCPU(cpu, images)
        surfaceCPU = cpu
        mode = 'cpu'
        ready = true
      } catch {
        render = null
        ready = false
        mode = 'unavailable'
      }
      last = -1
      invalidate()
    }
    const initialize = () => {
      try {
        render = makeGL(surface, images, () => {
          last = -1
          invalidate()
        })
        mode = render ? 'webgl' : 'cpu'
      } catch {
        render = null
        mode = 'cpu'
      }
      if (!render) {
        software()
        return
      }
      if (legacy && !surface.parentNode) {
        const overlay = document.getElementById('scene')
        surface.className = 'orbit-earth'
        surface.setAttribute('aria-hidden', 'true')
        overlay.parentNode.insertBefore(surface, overlay)
      }
      surfaceCPU = null
      ready = true
      last = -1
      invalidate()
    }
    images.forEach((img, i) => {
      img.onload = () => {
        if (++loaded === 3) initialize()
      }
      img.onerror = () => {
        mode = 'unavailable'
        invalidate()
      }
      const name = ['day', 'night', 'clouds'][i]
      img.src = legacy
        ? 'scenes/earth/' + (name === 'night' ? '' : 'legacy/') + name + '.jpg'
        : new URL('../earth/' + name + '.jpg', import.meta.url).href
    })
    surface.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      ready = false
      if (loaded === 3) software()
    })
    surface.addEventListener('webglcontextrestored', () => {
      if (loaded === 3) initialize()
    })
  }

  return {
    draw(c, t) {
      if (!ready) return false
      if (legacy && mode === 'webgl') {
        const p = orbit(t)
        render(p.lat, p.lon, t, p.heading)
        return true
      }
      const samplesPerSecond = mode === 'webgl' ? 30 : legacy ? 4 : 8
      const tick = Math.floor(t * samplesPerSecond)
      if (tick !== last) {
        const time = tick / samplesPerSecond
        const p = orbit(time)
        render(p.lat, p.lon, time, p.heading)
        last = tick
      }
      c.drawImage(surfaceCPU || surface, 0, 0, 1200, 760)
      return true
    },
    get mode() {
      return mode
    },
  }
}
export { create, orbit, sunDot }
