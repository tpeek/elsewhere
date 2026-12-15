import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

export const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0]
  const file = path === '/' ? '/index.html' : path
  const type = types[extname(file)]
  try {
    if (!type || !/^\/(?:[\w-]+\/)*[\w-]+\.\w+$/.test(file)) throw Error()
    const data = await readFile(new URL('../public' + file, import.meta.url))
    res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }).end(data)
  } catch {
    res.writeHead(404).end()
  }
})

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 48212)
  server.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port))
}
