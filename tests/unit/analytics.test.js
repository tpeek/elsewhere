import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { countView } from '../../public/analytics.js'

test('production visits use only the gallery or scene path and respect privacy preferences', () => {
  const pixels = []
  const window = {}
  window.top = window
  const context = {
    window,
    location: new URL('https://tpeek.github.io/elsewhere/view.html?search=private'),
    navigator: {},
    URLSearchParams,
    Image: class {
      constructor() {
        pixels.push(this)
      }
    },
  }
  const count = () => runInNewContext('(' + countView.toString() + ')(id)', context)
  context.id = undefined
  count()
  context.id = 'jellyfish'
  count()
  context.navigator.doNotTrack = '1'
  count()
  context.navigator = { globalPrivacyControl: true }
  count()
  context.navigator = {}
  window.top = {}
  count()
  window.top = window
  context.location = new URL('http://localhost/elsewhere/')
  count()
  assert.deepEqual(
    pixels.map((pixel) => new URL(pixel.src).searchParams.get('p')),
    ['/', '/view/jellyfish'],
  )
  for (const pixel of pixels) {
    assert.equal(new URL(pixel.src).origin, 'https://tpeek-elsewhere.goatcounter.com')
    assert.equal(pixel.referrerPolicy, 'no-referrer')
    assert(!pixel.src.includes('private'))
  }
})
