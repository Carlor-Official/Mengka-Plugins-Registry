#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_REGISTRY_PATH = path.resolve(__dirname, '..', 'plugins.json')

const REQUIRED_CATEGORIES = ['official', 'bilibili', 'group', 'user', 'ai', 'utility']
const VALID_PLATFORMS = new Set(['QQbot', 'Android', 'Linux'])
const VALID_MODES = new Set(['ipc', 'external'])
const VALID_BADGES = new Set(['official', 'verified', 'community'])
const VALID_SOURCES = new Set(['github', 'gitee', 'discord'])
const VALID_PACKAGE_ARCHES = new Set(['windows/amd64', 'linux/amd64', 'linux/arm64'])
const VALID_EVENTS = new Set([
  'group_message',
  'friend_message',
  'group_event',
  'friend_event',
  'official_interaction',
  'official_guild',
  'bot_online',
  'bot_offline',
  'system_event',
])

const TRUSTED_WEB_HOSTS = new Set([
  'github.com',
  'www.github.com',
  'gitee.com',
  'www.gitee.com',
  'mengka.net',
  'www.mengka.net',
])

const TRUSTED_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'gitee.com',
  'foruda.gitee.com',
  'mengka.net',
  'releases.mengka.net',
])

function isTrustedHttpsUrl(raw, allowedHosts) {
  if (typeof raw !== 'string' || !raw.trim()) return false
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'https:') return false
    return allowedHosts.has(parsed.hostname.toLowerCase())
  } catch {
    return false
  }
}

export function validateRegistryObject(registry) {
  const errors = []

  if (!registry || typeof registry !== 'object' || Array.isArray(registry)) {
    return ['Root JSON must be an object.']
  }

  if (registry.schema_version !== 1) {
    errors.push(`Root schema_version must be 1 (got ${JSON.stringify(registry.schema_version)}).`)
  }

  const meta = registry.$meta
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    errors.push('$meta must be an object.')
  } else {
    if (meta.schema_version !== 1) {
      errors.push(`$meta.schema_version must be 1 (got ${JSON.stringify(meta.schema_version)}).`)
    }
    if (typeof meta.name !== 'string' || !meta.name.trim()) {
      errors.push('$meta.name must be a non-empty string.')
    }
    if (typeof meta.updated_at !== 'string' || Number.isNaN(Date.parse(meta.updated_at))) {
      errors.push('$meta.updated_at must be a valid ISO-8601 date-time string.')
    }
    if (!meta.categories || typeof meta.categories !== 'object' || Array.isArray(meta.categories)) {
      errors.push('$meta.categories must be an object mapping category IDs to display labels.')
    } else {
      for (const cat of REQUIRED_CATEGORIES) {
        if (typeof meta.categories[cat] !== 'string' || !meta.categories[cat].trim()) {
          errors.push(`$meta.categories is missing required category "${cat}".`)
        }
      }
    }
  }

  const validCategories = new Set(
    meta && meta.categories && typeof meta.categories === 'object' && !Array.isArray(meta.categories)
      ? Object.keys(meta.categories)
      : REQUIRED_CATEGORIES,
  )

  if (!Array.isArray(registry.plugins) || registry.plugins.length === 0) {
    errors.push('plugins must be a non-empty array.')
    return errors
  }

  const seenIds = new Set()

  registry.plugins.forEach((plugin, index) => {
    const label = plugin && typeof plugin.plugin_id === 'string' ? `plugin "${plugin.plugin_id}"` : `plugins[${index}]`
    if (!plugin || typeof plugin !== 'object' || Array.isArray(plugin)) {
      errors.push(`${label}: entry must be an object.`)
      return
    }

    if (typeof plugin.plugin_id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(plugin.plugin_id)) {
      errors.push(`${label}: plugin_id must match ^[a-z0-9]+(?:-[a-z0-9]+)*$.`)
    } else if (seenIds.has(plugin.plugin_id)) {
      errors.push(`${label}: duplicate plugin_id "${plugin.plugin_id}".`)
    } else {
      seenIds.add(plugin.plugin_id)
    }

    for (const field of ['name', 'author', 'short_desc', 'description']) {
      if (typeof plugin[field] !== 'string' || !plugin[field].trim()) {
        errors.push(`${label}: "${field}" must be a non-empty string.`)
      }
    }

    if (typeof plugin.version !== 'string' || !/^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(plugin.version)) {
      errors.push(`${label}: invalid version "${plugin.version}".`)
    }

    if (!VALID_BADGES.has(plugin.badge)) {
      errors.push(`${label}: badge must be one of [official, verified, community] (got "${plugin.badge}").`)
    }

    if (!VALID_MODES.has(plugin.mode)) {
      errors.push(`${label}: mode must be one of [ipc, external] (got "${plugin.mode}").`)
    }

    if (plugin.source !== undefined && !VALID_SOURCES.has(plugin.source)) {
      errors.push(`${label}: source must be one of [github, gitee, discord] (got "${plugin.source}").`)
    }

    if (typeof plugin.category !== 'string' || !validCategories.has(plugin.category)) {
      errors.push(`${label}: invalid category "${plugin.category}".`)
    }

    if (!Array.isArray(plugin.platforms) || plugin.platforms.length === 0) {
      errors.push(`${label}: platforms must be a non-empty array.`)
    } else {
      const seenPlatforms = new Set()
      for (const pf of plugin.platforms) {
        if (!VALID_PLATFORMS.has(pf)) {
          errors.push(`${label}: invalid platform "${pf}" (expected QQbot, Android, or Linux).`)
        }
        if (seenPlatforms.has(pf)) {
          errors.push(`${label}: duplicate platform "${pf}".`)
        }
        seenPlatforms.add(pf)
      }
    }

    if (!Array.isArray(plugin.tags) || plugin.tags.some(t => typeof t !== 'string' || !t.trim())) {
      errors.push(`${label}: tags must be an array of non-empty strings.`)
    }

    if (!isTrustedHttpsUrl(plugin.repo, TRUSTED_WEB_HOSTS)) {
      errors.push(`${label}: repo must be a trusted HTTPS GitHub/Gitee/Mengka URL (got "${plugin.repo}").`)
    }

    if (!isTrustedHttpsUrl(plugin.docs_url, TRUSTED_WEB_HOSTS)) {
      errors.push(`${label}: docs_url must be a trusted HTTPS GitHub/Gitee/Mengka URL (got "${plugin.docs_url}").`)
    }

    if (typeof plugin.min_framework !== 'string' || !/^\d+\.\d+\.\d+$/.test(plugin.min_framework)) {
      errors.push(`${label}: min_framework must be a X.Y.Z version string (got "${plugin.min_framework}").`)
    }

    if (typeof plugin.admin_webui !== 'boolean') {
      errors.push(`${label}: admin_webui must be a boolean.`)
    }

    if (!plugin.permissions || typeof plugin.permissions !== 'object' || Array.isArray(plugin.permissions)) {
      errors.push(`${label}: permissions must be an object with actions and events arrays.`)
    } else {
      const { actions, events } = plugin.permissions
      if (!Array.isArray(actions)) {
        errors.push(`${label}: permissions.actions must be an array.`)
      } else {
        const seenActions = new Set()
        for (const act of actions) {
          if (typeof act !== 'string' || !/^[a-z][a-z0-9_]*$/.test(act)) {
            errors.push(`${label}: invalid action name "${act}" in permissions.actions.`)
          }
          if (seenActions.has(act)) {
            errors.push(`${label}: duplicate action "${act}" in permissions.actions.`)
          }
          seenActions.add(act)
        }
      }

      if (!Array.isArray(events)) {
        errors.push(`${label}: permissions.events must be an array.`)
      } else {
        const seenEvents = new Set()
        for (const ev of events) {
          if (!VALID_EVENTS.has(ev)) {
            errors.push(`${label}: invalid v3.1 event name "${ev}" in permissions.events.`)
          }
          if (seenEvents.has(ev)) {
            errors.push(`${label}: duplicate event "${ev}" in permissions.events.`)
          }
          seenEvents.add(ev)
        }
      }
    }

    if (!plugin.packages || typeof plugin.packages !== 'object' || Array.isArray(plugin.packages)) {
      errors.push(`${label}: packages must be a non-empty object.`)
    } else {
      const archKeys = Object.keys(plugin.packages)
      if (archKeys.length === 0) {
        errors.push(`${label}: packages must contain at least one target architecture.`)
      }
      for (const arch of archKeys) {
        if (!VALID_PACKAGE_ARCHES.has(arch)) {
          errors.push(`${label}: unsupported package architecture "${arch}" (allowed: windows/amd64, linux/amd64, linux/arm64).`)
        }
        const pkg = plugin.packages[arch]
        const pkgLabel = `${label} packages["${arch}"]`
        if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) {
          errors.push(`${pkgLabel}: must be an object.`)
          continue
        }
        if (typeof pkg.filename !== 'string' || !/^[A-Za-z0-9._-]+\.(zip|tar\.gz|tgz)$/.test(pkg.filename)) {
          errors.push(`${pkgLabel}: filename "${pkg.filename}" must be a safe archive filename (.zip, .tar.gz, .tgz).`)
        }
        if (!isTrustedHttpsUrl(pkg.url, TRUSTED_DOWNLOAD_HOSTS)) {
          errors.push(`${pkgLabel}: url "${pkg.url}" must be a trusted HTTPS GitHub/Gitee Releases / Mengka URL.`)
        } else if (typeof pkg.filename === 'string' && !new URL(pkg.url).pathname.endsWith(`/${pkg.filename}`)) {
          errors.push(`${pkgLabel}: url "${pkg.url}" must end with "/${pkg.filename}".`)
        }
        if (!Number.isInteger(pkg.size) || pkg.size <= 0) {
          errors.push(`${pkgLabel}: size must be a positive integer byte size (got ${JSON.stringify(pkg.size)}).`)
        }
        if (typeof pkg.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(pkg.sha256)) {
          errors.push(`${pkgLabel}: sha256 must be a 64-character lowercase hex string.`)
        }
      }
    }
  })

  return errors
}

async function checkRemotePackages(registry) {
  const errors = []
  for (const plugin of registry.plugins) {
    for (const [arch, pkg] of Object.entries(plugin.packages || {})) {
      const pkgLabel = `plugin "${plugin.plugin_id}" packages["${arch}"]`
      try {
        const res = await fetch(pkg.url, {
          method: 'HEAD',
          redirect: 'follow',
          headers: { 'User-Agent': 'Mengka-Registry-Validator/1.0' },
        })
        if (!res.ok) {
          errors.push(`${pkgLabel}: remote HEAD failed with HTTP ${res.status} (${pkg.url}).`)
          continue
        }
        const lenHeader = res.headers.get('content-length')
        if (lenHeader && Number(lenHeader) > 0 && Number(lenHeader) !== pkg.size) {
          errors.push(`${pkgLabel}: remote Content-Length ${lenHeader} does not match declared size ${pkg.size}.`)
        }
      } catch (err) {
        errors.push(`${pkgLabel}: remote HEAD error for ${pkg.url}: ${err?.message || err}`)
      }
    }
  }
  return errors
}

async function main() {
  const args = process.argv.slice(2)
  const checkRemote = args.includes('--check-remote')
  const fileArg = args.find(arg => !arg.startsWith('--'))
  const targetPath = fileArg ? path.resolve(process.cwd(), fileArg) : DEFAULT_REGISTRY_PATH

  if (!fs.existsSync(targetPath)) {
    console.error(`[ERROR] Registry file not found: ${targetPath}`)
    process.exit(1)
  }

  let registry
  try {
    registry = JSON.parse(fs.readFileSync(targetPath, 'utf8'))
  } catch (err) {
    console.error(`[ERROR] Invalid JSON in ${targetPath}: ${err.message}`)
    process.exit(1)
  }

  const errors = validateRegistryObject(registry)
  if (checkRemote && errors.length === 0) {
    console.log('Checking remote package URLs via HTTP HEAD...')
    const remoteErrors = await checkRemotePackages(registry)
    errors.push(...remoteErrors)
  }

  if (errors.length > 0) {
    console.error(`Registry validation failed with ${errors.length} error(s):`)
    for (const err of errors) {
      console.error(`  - ${err}`)
    }
    process.exit(1)
  }

  const totalPackages = registry.plugins.reduce(
    (sum, plugin) => sum + Object.keys(plugin.packages || {}).length,
    0,
  )
  console.log(
    JSON.stringify({
      status: 'ok',
      schema_version: registry.schema_version,
      plugins: registry.plugins.length,
      packages: totalPackages,
      remoteChecked: checkRemote,
    }),
  )
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}
