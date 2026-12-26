import { defineConfig } from 'vite'

// Keep the rendering engine cacheable when only fight logic or the UI changes.
export default defineConfig({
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
