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

test('validator accepts Gitee web hosts, gitee.com / foruda.gitee.com download hosts, and source="gitee"', () => {
  const withGitee = structuredClone(registry)
  withGitee.plugins.push({
    ...structuredClone(registry.plugins[0]),
    plugin_id: 'gitee-demo-plugin',
    source: 'gitee',
    repo: 'https://gitee.com/demo-org/gitee-demo-plugin',
    docs_url: 'https://gitee.com/demo-org/gitee-demo-plugin#readme',
    packages: {
      'windows/amd64': {
        filename: 'gitee-demo-plugin-1.0.0-windows-amd64.zip',
        url: 'https://gitee.com/demo-org/gitee-demo-plugin/releases/download/v1.0.0/gitee-demo-plugin-1.0.0-windows-amd64.zip',
        size: 102400,
        sha256: 'a'.repeat(64),
      },
      'linux/amd64': {
        filename: 'gitee-demo-plugin-1.0.0-linux-amd64.tar.gz',
        url: 'https://foruda.gitee.com/attach_file/123456/gitee-demo-plugin-1.0.0-linux-amd64.tar.gz?token=demo',
        size: 204800,
        sha256: 'b'.repeat(64),
      },
    },
  })
  assert.deepEqual(validateRegistryObject(withGitee), [])

  const badSource = structuredClone(withGitee)
  badSource.plugins[badSource.plugins.length - 1].source = 'gitlab'
  const sourceErrors = validateRegistryObject(badSource)
  assert.ok(sourceErrors.some(e => e.includes('source must be one of [github, gitee, discord]')))
})
