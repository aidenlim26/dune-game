import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, symlinkSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { launch } from '../launch.mjs'

test('launcher binds only loopback and snapshots only packaged files, even if its port is busy', async t => {
  const root = mkdtempSync(join(tmpdir(), 'windscar-release-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const directory = join(root, 'dist')
  mkdirSync(directory)
  await assert.rejects(launch({ directory, port: 0 }), /npm run build/)
  writeFileSync(join(directory, 'index.html'), '<title>Play</title>')
  writeFileSync(join(root, 'private.txt'), 'not part of the release')
  symlinkSync(join(root, 'private.txt'), join(directory, 'alias.txt'))
  writeFileSync(join(directory, 'sample.flac'), Buffer.from([1, 2, 3, 4]))
  const first = await launch({ directory, port: 0 })
  t.after(() => first.server.close())
  assert.equal(first.server.address().address, '127.0.0.1')
  const second = await launch({ directory, port: first.server.address().port })
  t.after(() => second.server.close())
  assert.notEqual(first.url, second.url)
  writeFileSync(join(directory, 'index.html'), '<title>Rebuilt</title>')
  assert.equal(await (await fetch(first.url)).text(), '<title>Play</title>')
  const sample = await fetch(second.url + 'sample.flac?v=safe', { method: 'HEAD' })
  assert.equal(sample.headers.get('content-type'), 'audio/flac')
  assert.equal(sample.headers.get('content-length'), '4')
  for (const path of ['alias.txt', '../private.txt', '%2e%2e%2fprivate.txt', 'src/main.ts', 'assets/']) {
    assert.equal((await fetch(first.url + path)).status, 404)
  }
  assert.equal((await fetch(first.url, { method: 'POST' })).status, 405)
})
