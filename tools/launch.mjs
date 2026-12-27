import { createServer } from 'node:http'
import { readdirSync, readFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const publicRoot = fileURLToPath(new URL('../dist/', import.meta.url))
const host = '127.0.0.1'
const mime = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.flac': 'audio/flac',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
}))

// A single release fits in memory. Snapshot only packaged regular files, so a
// rebuild cannot interrupt a round. Request paths never reach the filesystem.
function loadRelease(root) {
  const files = new Map()
  function add(folder, prefix) {
    for (const ent of readdirSync(folder, { withFileTypes: true })) {
      if (ent.name.startsWith('.')) continue
      const name = prefix + '/' + ent.name
      const path = join(folder, ent.name)
      if (ent.isDirectory()) add(path, name)
      else if (ent.isFile() && mime.has(extname(ent.name))) {
        files.set(name, { data: readFileSync(path), type: mime.get(extname(ent.name)) })
      }
    }
  }
  add(root, '')
  if (!files.has('/index.html')) throw new Error('Build the game with npm run build before launching.')
  // The standalone snapshot has no multiplayer server. Offer an explicit
  // link to the hosted lobby, so a friend never receives a loopback invite.
  const page = files.get('/index.html')
  page.data = Buffer.from(page.data.toString().replace('<body ', '<body data-offline '))
  files.set('/', page)
  return files
}

export async function launch({ directory = publicRoot, port = 4173 } = {}) {
  const files = loadRelease(directory)
  const server = createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'")
    const authority = host + ':' + server.address().port
    if (req.headers.host !== authority && req.headers.host !== 'localhost:' + server.address().port) {
      res.writeHead(403).end()
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    const path = req.url.split('?', 1)[0]
    const file = files.get(path)
    if (!file) return res.writeHead(404).end()
    res.writeHead(200, {
      'Content-Type': file.type, 'Content-Length': file.data.length,
      'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    res.end(req.method === 'HEAD' ? undefined : file.data)
  })
  const listen = number => new Promise((ok, fail) => {
    server.once('error', fail)
    server.listen(number, host, () => {
      server.off('error', fail)
      ok()
    })
  })
  try { await listen(port) } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error
    await listen(0)
  }
  const url = 'http://' + host + ':' + server.address().port + '/'
  return { server, url }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await launch()
  console.log('\n  Windscar   ·   The Salt Pass\n\n  ' + url + '\n\n  Keep this window open while you play. Press Control-C to stop.\n')
  if (process.argv.includes('--open') && process.platform === 'darwin') {
    const open = spawn('/usr/bin/open', [url], { stdio: 'ignore' })
    open.on('error', () => console.log('Open ' + url + ' in your browser.'))
  }
}
