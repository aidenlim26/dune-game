import { Server } from 'node:http'
import { defineConfig } from 'vite'
import { serveDuels } from './server/socket.ts'

// Keep the rendering engine cacheable when only fight logic or the UI changes.
export default defineConfig({
  plugins: [{
    name: 'private-duels',
    configureServer({ httpServer }) { if (httpServer instanceof Server) serveDuels(httpServer, true) },
    configurePreviewServer({ httpServer }) { if (httpServer instanceof Server) serveDuels(httpServer, true) },
  }],
  build: {
    rolldownOptions: {
      input: { game: 'index.html', movement: 'tools/poses/index.html' },
      output: {
        codeSplitting: {
          groups: [
            { name: 'scene', test: /three.core\.js$/ },
            { name: 'renderer', test: /three.module\.js$/ },
          ],
        },
      },
    },
  },
})
