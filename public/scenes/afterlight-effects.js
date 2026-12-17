// A small volume follows the flight path. Bake each billboard's light into
// nearby cells so a visible surface costs one trilinear lookup, even in rain.
export function lightField(gl, campaigns) {
  const colors = campaigns.map(([, , , ink]) =>
    [1, 3, 5].map((i) => (parseInt(ink.slice(i, i + 2), 16) / 255) ** 2),
  )
  const texture = gl.createTexture()
  const grid = new Uint8Array(32 * 32 * 96 * 4)
  gl.activeTexture(gl.TEXTURE7)
  gl.bindTexture(gl.TEXTURE_3D, texture)
  gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, 32, 32, 96)
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
    gl.texParameteri(gl.TEXTURE_3D, axis, gl.CLAMP_TO_EDGE)
  let start
  return (chunks, z, enabled, programs) => {
    const base = Math.floor(z / 128) * 128 - 128
    if (enabled && start !== base) {
      start = base
      grid.fill(0)
      for (const chunk of chunks.values()) {
        for (const [x, y, depth, index] of chunk.signs) {
          const cx = (x + 128) / 8 - 0.5,
            cy = y / 8 - 0.5,
            cz = (depth - base) / 8 - 0.5
          if (cx < -5 || cx > 36 || cz < -5 || cz > 100) continue
          const color = colors[index]
          for (let k = Math.max(0, Math.ceil(cz - 5)); k <= Math.min(95, cz + 5); k++)
            for (let j = Math.max(0, Math.ceil(cy - 5)); j <= Math.min(31, cy + 5); j++)
              for (let i = Math.max(0, Math.ceil(cx - 5)); i <= Math.min(31, cx + 5); i++) {
                const d = (i - cx) ** 2 + (j - cy) ** 2 + (k - cz) ** 2
                if (d >= 25) continue
                const energy = (180 * (1 - d / 25) ** 2) / (1 + d * 0.32)
                const offset = 4 * (i + 32 * (j + 32 * k))
                for (let channel = 0; channel < 3; channel++)
                  grid[offset + channel] = Math.min(
                    255,
                    grid[offset + channel] + Math.round(energy * color[channel]),
                  )
              }
        }
      }
      gl.activeTexture(gl.TEXTURE7)
      gl.bindTexture(gl.TEXTURE_3D, texture)
      gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, 32, 32, 96, gl.RGBA, gl.UNSIGNED_BYTE, grid)
    }
    for (const p of programs) {
      gl.useProgram(p)
      gl.uniform1i(gl.getUniformLocation(p, 'irradiance'), 7)
      gl.uniform1f(gl.getUniformLocation(p, 'fieldStart'), base)
      gl.uniform1i(gl.getUniformLocation(p, 'spill'), enabled)
    }
  }
}

export const lighting = `
uniform highp sampler3D irradiance;
uniform float fieldStart;
uniform bool spill;
vec3 cityLight(vec3 p){
 if(!spill)return vec3(0.);
 vec3 uv=(p-vec3(-128.,0.,fieldStart))/vec3(256.,256.,768.);
 float edge=max(abs(uv.x-.5),abs(uv.z-.5));
 return .75 * texture(irradiance,uv).rgb*(1.-smoothstep(.39,.5,edge))*(1.-smoothstep(.85,1.,uv.y));
}`

const vertex = `#version 300 es
out vec2 uv;
uniform mat4 currentVP,previousVP;
flat out mat4 reprojection;
void main(){
 uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 gl_Position=vec4(uv*2.-1.,0.,1.);
 reprojection=previousVP*inverse(currentVP);
}`

const resolve = `
flat in mat4 reprojection;
uniform sampler2D depthMap, history;
uniform float weight;
void main(){
 float d=texture(depthMap,uv).r;
 vec3 color=texture(source,uv).rgb;
 // Encode inverse distance in alpha with extra precision near the horizon.
 result=vec4(color,sqrt(1.-d));
 if(weight==0. || d>=1.)return;
 vec4 projected=reprojection*vec4(vec3(uv,d)*2.-1.,1.);
 vec3 old=projected.xyz/projected.w*.5+.5;
 if(projected.w<=0.||any(lessThan(old,vec3(0)))||any(greaterThan(old,vec3(1))))return;
 vec4 sampleOld=texture(history,old.xy);
 if(abs(sampleOld.a-sqrt(1.-old.z))>.009)return;
 // Clip history to the current neighbourhood to limit trails from cars and signs.
 vec3 low=color,high=color;
 vec2 stepUV=1./vec2(textureSize(source,0));
 for(int i=0;i<4;i++){
 vec2 axis=i<2?vec2(1,0):vec2(0,1);
 vec3 v=texture(source,uv+axis*stepUV*(i%2==0?1.:-1.)).rgb;
 low=min(low,v);high=max(high,v);
 }
 result.rgb=mix(color,clamp(sampleOld.rgb,low,high),weight);
}`

const blur = `
uniform vec2 axis;
uniform bool extract;
vec3 tap(float i){
 vec3 s=texture(source,uv+i*axis).rgb;
 return extract?s*s*s:s;
}
void main(){
 vec3 sum=.227027*tap(0.);
 sum+=.316216*(tap(1.384615)+tap(-1.384615));
 sum+=.070270*(tap(3.230769)+tap(-3.230769));
 result=vec4(sum,1.);
}`
const finish = `
uniform sampler2D glow;
uniform bool cinematic;
void main(){
 vec3 color=texture(source,uv).rgb;
 if(cinematic){
 vec3 lit=color+texture(glow,uv).rgb*.85;
 // Soft highlight roll-off and gentle lens falloff.
 color=lit*(1.08+.16*lit)/(1.+.28*lit);
 color*=1.-.24*dot(uv-.5,uv-.5);
 }
 result=vec4(color,1.);
}`

export function postProcess(gl, program, empty) {
  const pass = (body) =>
    program(
      vertex,
      `#version 300 es
 precision highp float;
 in vec2 uv;
 uniform sampler2D source;
 out vec4 result;
 ${body}`,
    )
  const temporal = pass(resolve),
    gaussian = pass(blur),
    output = pass(finish)
  const scene = gl.createFramebuffer()
  const targets = Array.from({ length: 4 }, () => ({ fbo: gl.createFramebuffer() }))
  let width,
    height,
    depth,
    color,
    previous,
    index = 0,
    samples = 0
  function allocate(old, w, h, isDepth = false) {
    if (old) gl.deleteTexture(old)
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texStorage2D(gl.TEXTURE_2D, 1, isDepth ? gl.DEPTH_COMPONENT24 : gl.RGBA8, w, h)
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, key, isDepth ? gl.NEAREST : gl.LINEAR)
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE)
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      isDepth ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      tex,
      0,
    )
    return tex
  }
  function reset() {
    samples = 0
    previous = null
  }
  function begin(w, h, vp, taa) {
    if (width !== w || height !== h) {
      width = w
      height = h
      reset()
      gl.activeTexture(gl.TEXTURE3)
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene)
      color = allocate(color, w, h)
      depth = allocate(depth, w, h, true)
      targets.forEach((target, i) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo)
        target.w = i < 2 ? w : Math.ceil(w / 4)
        target.h = i < 2 ? h : Math.ceil(h / 4)
        target.tex = allocate(target.tex, target.w, target.h)
      })
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene)
    if (taa) {
      const offsets = [
        [0, 0],
        [-0.32, 0.12],
        [0.2, -0.35],
        [0.12, 0.23],
        [-0.15, 0.28],
        [-0.375, -0.28],
        [0.15, -0.39],
        [0.375, 0.39],
      ]
      const [dx, dy] = offsets[samples % 8]
      for (let i = 0; i < 16; i += 4) {
        vp[i] += ((2 * dx) / w) * vp[i + 3]
        vp[i + 1] += ((2 * dy) / h) * vp[i + 3]
      }
    }
  }
  function bind(p, name, tex, unit) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.uniform1i(gl.getUniformLocation(p, name), unit)
  }
  function draw(p, target, input) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null)
    gl.viewport(0, 0, target?.w ?? width, target?.h ?? height)
    bind(p, 'source', input, 3)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  function end(vp, taa, bloom) {
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)
    gl.bindVertexArray(empty)
    let input = color
    if (taa) {
      gl.useProgram(temporal)
      bind(temporal, 'depthMap', depth, 4)
      bind(temporal, 'history', targets[1 - index].tex, 5)
      gl.uniformMatrix4fv(gl.getUniformLocation(temporal, 'previousVP'), false, previous ?? vp)
      gl.uniformMatrix4fv(gl.getUniformLocation(temporal, 'currentVP'), false, vp)
      gl.uniform1f(
        gl.getUniformLocation(temporal, 'weight'),
        Math.min(0.84, samples / (samples + 1)),
      )
      draw(temporal, targets[index], input)
      input = targets[index].tex
      index = 1 - index
      previous = vp
      samples++
    }
    if (bloom) {
      gl.useProgram(gaussian)
      const axis = gl.getUniformLocation(gaussian, 'axis')
      const extract = gl.getUniformLocation(gaussian, 'extract')
      gl.uniform1i(extract, 1)
      gl.uniform2f(axis, 1 / targets[2].w, 0)
      draw(gaussian, targets[2], input)
      gl.uniform1i(extract, 0)
      gl.uniform2f(axis, 0, 1 / targets[2].h)
      draw(gaussian, targets[3], targets[2].tex)
    }
    gl.useProgram(output)
    gl.uniform1i(gl.getUniformLocation(output, 'cinematic'), bloom)
    bind(output, 'glow', targets[3].tex, 4)
    draw(output, null, input)
  }
  return {
    begin,
    end,
    reset,
    resume() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene)
    },
    get samples() {
      return samples
    },
  }
}

export function effectControls(refresh) {
  const panel = document.createElement('details')
  panel.className = 'afterlight-effects'
  panel.innerHTML = `<summary>Effects</summary>
 <label><input type="checkbox" checked name="enabled"> Enable effects</label>
 <fieldset aria-label="Rendering effects">
 <label><input type="checkbox" checked name="taa"> Temporal antialiasing</label>
 <label><input type="checkbox" checked name="adaptive"> Adaptive resolution</label>
 <label><input type="checkbox" checked name="spill"> Environmental light spill</label>
 <label><input type="checkbox" checked name="bloom"> Bloom and cinematic color</label>
 </fieldset>
 <small></small>`
  document.querySelector('main').append(panel)
  const inputs = Object.fromEntries([...panel.querySelectorAll('input')].map((el) => [el.name, el]))
  const status = panel.querySelector('small')
  const settings = {}
  let scale = 1,
    frames = 0,
    start = 0,
    fast = 0,
    fps = 0
  function restart() {
    frames = start = fast = fps = 0
  }
  function sync() {
    const enabled = inputs.enabled.checked
    panel.querySelector('fieldset').disabled = !enabled
    for (const [name, input] of Object.entries(inputs)) settings[name] = enabled && input.checked
    restart()
  }
  sync()
  panel.addEventListener('change', () => {
    sync()
    refresh()
  })
  document.addEventListener('visibilitychange', restart)
  function resolution(playing) {
    const now = performance.now()
    if (!playing) restart()
    else if (!start) start = now
    else {
      frames++
      const elapsed = now - start
      if (elapsed >= 1000) {
        fps = Math.round((frames * 1000) / elapsed)
        if (settings.adaptive) {
          // Hysteresis prevents oscillation when close to the display refresh rate.
          fast = fps >= 58 ? fast + 1 : 0
          if (fps < 50) scale = Math.max(0.55, scale - 0.1)
          else if (fast >= 3) {
            scale = Math.min(1, scale + 0.05)
            fast = 0
          }
        }
        start = now
        frames = 0
      }
    }
    const factor = settings.adaptive ? scale : 1
    const text =
      (playing ? (fps ? fps + ' fps' : 'Measuring…') : 'Paused') +
      ' · ' +
      Math.round(factor * 100) +
      '% resolution'
    if (status.textContent !== text) status.textContent = text
    return factor
  }
  return { settings, resolution }
}
