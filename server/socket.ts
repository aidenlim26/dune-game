import type { Server } from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import { Rooms, type Peer } from './rooms.ts'

const seconds = () => performance.now() / 1000

export function serveDuels(server: Server, shared = false) {
  const rooms = new Rooms()
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 512, perMessageDeflate: false })
  let pump: ReturnType<typeof setInterval> | undefined
  server.on('upgrade', (req, stream, head) => {
    if (shared && req.url?.split('?')[0] !== '/api/duel') return
    const { host, origin } = req.headers
    if (!host || (origin !== 'https://' + host && !(shared && origin === 'http://' + host)) || sockets.clients.size >= 80) {
      stream.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    sockets.handleUpgrade(req, stream, head, ws => sockets.emit('connection', ws, req))
  })
  sockets.on('connection', ws => {
    // Evict abandoned rooms even after the idle pump was stopped.
    if (!pump) rooms.pump(seconds())
    pump ??= setInterval(() => rooms.pump(seconds()), 1000 / 120).unref()
    const peer: Peer = {
      send(message) {
        if (ws.readyState !== WebSocket.OPEN) return
        if (ws.bufferedAmount > 128 * 1024) return ws.terminate()
        ws.send(JSON.stringify(message))
      },
      end(reason) {
        peer.send({ type: 'error', reason })
        ws.close(1000)
      },
    }
    let last = seconds(), budget = 160
    const idle = setInterval(() => {
      if (!rooms.seated(peer) || seconds() - last > 7) ws.terminate()
    }, 3000).unref()
    ws.on('message', (data, binary) => {
      if (ws.readyState !== WebSocket.OPEN) return
      const now = seconds()
      budget = Math.min(160, budget + (now - last) * 100) - 1
      last = now
      if (binary || budget < 0) return ws.close(1008)
      let message: unknown
      try { message = JSON.parse(data.toString()) } catch { return ws.close(1007) }
      rooms.receive(peer, message, now)
    })
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      clearInterval(idle)
      rooms.disconnect(peer, seconds())
      if (!sockets.clients.size) {
        clearInterval(pump)
        pump = undefined
      }
    })
  })
  server.once('close', () => {
    clearInterval(pump)
    for (const socket of sockets.clients) socket.terminate()
    sockets.close()
  })
}
