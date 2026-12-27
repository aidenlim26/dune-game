import { createServer } from 'node:http'
import { serveDuels } from '../server/socket.ts'

const server = createServer((_, res) => {
  res.writeHead(426, { Upgrade: 'websocket', 'Cache-Control': 'no-store' }).end('WebSocket required')
})
serveDuels(server)
export default server
