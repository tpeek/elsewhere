import * as MeanwhileEarth from './earth-renderer.js'
import { mount } from './ambient.js'
;(() => {
  'use strict'
  mount(({ W, H, random, linear, layer, invalidate }) => {
    const r = random(9703)
    const earth = MeanwhileEarth.create(invalidate)
    function housing(c) {
      c.beginPath()
      if (c.roundRect) c.roundRect(-6, -14, 205, 74, 20)
      else {
        c.moveTo(14, -14)
        c.arcTo(199, -14, 199, 60, 20)
        c.arcTo(199, 60, -6, 60, 20)
        c.arcTo(-6, 60, -6, -14, 20)
        c.arcTo(-6, -14, 199, -14, 20)
        c.closePath()
      }
    }
    function hardware(dim) {
      return layer((c) => {
        c.globalAlpha = 1
        // A truss and a cropped solar wing sit outside the camera, at the edge of view.
        c.save()
        c.translate(922, -18)
        c.rotate(0.28)
        c.fillStyle = '#4e5559'
        c.fillRect(0, 0, 390, 19)
        c.fillStyle = linear(c, 0, 0, 0, 17, [
          [0, '#e3e2d5'],
          [0.4, '#a9b0ae'],
          [1, '#596469'],
        ])
        c.fillRect(0, 1, 390, 6)
        c.strokeStyle = '#adb4b1'
        c.lineWidth = 3
        for (let x = 0; x < 380; x += 23) {
          c.beginPath()
          c.moveTo(x, 7)
          c.lineTo(x + 12, 18)
          c.lineTo(x + 23, 7)
          c.stroke()
        }
        c.fillStyle = '#687275'
        c.fillRect(240, 17, 12, 87)
        c.fillStyle = '#343d43'
        c.fillRect(217, 83, 165, 100)
        c.fillStyle = '#76522d'
        c.fillRect(220, 86, 160, 94)
        for (let x = 223; x < 380; x += 13)
          for (let y = 89; y < 178; y += 11) {
            c.fillStyle = (x + y) % 3 ? '#976e3b' : '#a87d46'
            c.fillRect(x, y, 11, 9)
            c.fillStyle = 'rgba(232,191,112,.42)'
            c.fillRect(x + 1, y + 1, 9, 1)
          }
        c.restore()
        // White thermal blankets on a cylindrical external module.
        c.save()
        c.translate(1098, -15)
        c.rotate(0.32)
        c.fillStyle = '#525e64'
        c.beginPath()
        if (c.ellipse) c.ellipse(-5, 22, 18, 35, 0, 0, Math.PI * 2)
        else {
          c.save()
          c.translate(-5, 22)
          c.scale(18, 35)
          c.arc(0, 0, 1, 0, Math.PI * 2)
          c.restore()
        }
        c.fill()
        c.fillStyle = linear(c, 0, -14, 0, 60, [
          [0, '#7a8486'],
          [0.18, '#e5e3d8'],
          [0.43, '#f5f0dd'],
          [0.77, '#b6b8ae'],
          [1, '#646f72'],
        ])
        housing(c)
        c.fill()
        c.save()
        housing(c)
        c.clip()
        for (let x = 12; x < 200; x += 18) {
          c.strokeStyle = 'rgba(83,91,88,.27)'
          c.lineWidth = 1
          c.beginPath()
          c.moveTo(x, -14)
          c.quadraticCurveTo(x - 7, 20, x, 60)
          c.stroke()
        }
        for (let i = 0; i < 90; i++) {
          const x = r() * 200,
            y = -10 + r() * 67
          c.strokeStyle = r() > 0.5 ? 'rgba(255,255,241,.22)' : 'rgba(72,80,79,.14)'
          c.beginPath()
          c.moveTo(x, y)
          c.lineTo(x + 4 + r() * 8, y + 2)
          c.stroke()
        }
        c.restore()
        c.fillStyle = '#7a8484'
        c.fillRect(13, -13, 4, 71)
        c.fillRect(147, -13, 5, 71)
        c.restore()
        if (dim) {
          c.globalCompositeOperation = 'source-atop'
          c.fillStyle = 'rgba(4,10,19,.62)'
          c.fillRect(0, 0, W, H)
          c.globalCompositeOperation = 'source-over'
        }
      })
    }
    const sunlit = hardware(false),
      shadow = hardware(true)
    const legacy = document.body.classList.contains('legacy')
    let paintedLight = -1
    if (legacy)
      window.addEventListener('resize', () => {
        paintedLight = -1
      })
    let second = -1
    const readout = document.getElementById('orbit-readout')
    const rendererLabel = document.getElementById('renderer-mode')
    let lastMode = ''

    return (c, t) => {
      if (rendererLabel && earth.mode !== lastMode) {
        lastMode = earth.mode
        rendererLabel.textContent =
          'Renderer · ' +
          ({ webgl: 'WebGL', cpu: 'Software', loading: 'Loading', unavailable: 'Unavailable' }[
            lastMode
          ] || lastMode)
      }
      c.save()
      c.translate(W / 2, H / 2)
      c.rotate(Math.sin(t * 0.31) * 0.00065)
      c.scale(1.004, 1.004)
      c.translate(-W / 2 + Math.sin(t * 0.43) * 0.65, -H / 2 + Math.cos(t * 0.37) * 0.55)
      if (!earth.draw(c, t)) {
        // Keep the scene legible while the local textures load or if graphics fail.
        c.fillStyle = linear(c, 0, 0, 0, H, [
          [0, '#050912'],
          [0.28, '#071221'],
          [0.31, '#387ba5'],
          [0.55, '#205b80'],
          [1, '#15364e'],
        ])
        c.fillRect(0, 0, W, H)
      }
      c.restore()
      const orbit = MeanwhileEarth.orbit(t)
      const sun = MeanwhileEarth.sunDot(orbit, t)
      const light = Math.max(0, Math.min(1, (sun + 0.12) / 0.28))
      // WebGL presents Earth directly behind this stationary hardware layer.
      const direct = legacy && earth.mode === 'webgl'
      if (!direct || paintedLight !== light) {
        if (direct) c.clearRect(0, 0, W, H)
        paintedLight = direct ? light : -1
        c.drawImage(sunlit, 0, 0)
        if (light < 1) {
          c.globalAlpha = 1 - light
          c.drawImage(shadow, 0, 0)
          c.globalAlpha = 1
        }
      }
      const sec = Math.floor(t)
      if (sec !== second && readout) {
        second = sec
        const deg = (x) => Math.abs((x * 180) / Math.PI).toFixed(1)
        const lon =
          ((((orbit.lon + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI
        const state = sun > 0.16 ? 'Daylight' : sun < -0.12 ? 'Night pass' : 'Twilight'
        readout.textContent =
          deg(orbit.lat) +
          '° ' +
          (orbit.lat >= 0 ? 'N' : 'S') +
          '  ·  ' +
          deg(lon) +
          '° ' +
          (lon >= 0 ? 'E' : 'W') +
          '  ·  ' +
          state
      }
    }
  })
})()
