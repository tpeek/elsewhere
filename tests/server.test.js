import test from 'node:test'
import assert from 'node:assert/strict'
import { server } from '../tools/serve.js'

test('serve the collection and keep repository files private', async t => {
  server.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  t.after(() => server.close())
  const get = path => fetch('http://127.0.0.1:' + server.address().port + path)
  assert.equal((await get('/')).status, 200)
  for (const path of ['/.git/config', '/package.json', '/tools/serve.js', '/..%2ftools/serve.js']) {
    assert.equal((await get(path)).status, 404)
  }
})
