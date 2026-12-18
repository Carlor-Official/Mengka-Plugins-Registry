import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateRegistryObject } from '../scripts/validate-registry.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const registry = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'plugins.json'), 'utf8'))

test('official plugins.json passes all validation rules with 0 errors', () => {
  assert.deepEqual(validateRegistryObject(registry), [])
})

test('validator rejects duplicate plugin_id, invalid platforms, bad sha256, and untrusted URLs', () => {
  const broken = structuredClone(registry)
  broken.plugins.push({
    ...structuredClone(registry.plugins[0]),
    platforms: ['QQbot', 'InvalidOS'],
    permissions: { actions: ['get_bot_list'], events: ['unknown_event'] },
    packages: {
      'windows/amd64': {
        filename: 'bad.zip',
        url: 'http://untrusted.example.com/bad.zip',
        size: -5,
        sha256: 'not-a-sha256',
      },
    },
  })
  const errors = validateRegistryObject(broken)
  assert.ok(errors.some(e => e.includes('duplicate plugin_id')))
  assert.ok(errors.some(e => e.includes('invalid platform "InvalidOS"')))
  assert.ok(errors.some(e => e.includes('invalid v3.1 event name "unknown_event"')))
  assert.ok(errors.some(e => e.includes('trusted HTTPS')))
  assert.ok(errors.some(e => e.includes('positive integer')))
  assert.ok(errors.some(e => e.includes('64-character lowercase hex')))
})
