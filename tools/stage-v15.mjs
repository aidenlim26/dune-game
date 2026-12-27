import { build } from 'esbuild'
import { cp, mkdir, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

// Stage the static build and exactly one self-contained function. Preserve the
// CLI's local project link. No source tree or environment files get copied.
const output = '.playtest/v15/windscar'
await mkdir(output, { recursive: true })
for (const file of await readdir(output)) {
  if (file === '.vercel' || file === '.gitignore') continue
  if (file.startsWith('.env')) throw new Error('Move local environment files out of ' + output)
  await rm(join(output, file), { recursive: true, force: true })
}
await cp('dist', output, { recursive: true })
await cp('vercel.json', join(output, 'vercel.json'))
await build({
  entryPoints: ['api/duel.ts'], bundle: true, platform: 'node', target: 'node22',
  format: 'esm', outfile: join(output, 'api/duel.mjs'),
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
})
