#!/usr/bin/env node
// Builds the Tauri updater manifest (latest.json) from the bundles and .sig
// files collected from the desktop build jobs. The release job in
// .github/workflows/build.yml runs this before publishing the GitHub Release.
//
// Usage:
//   node scripts/generate-latest-json.mjs \
//     --artifacts artifacts \
//     --base-url https://github.com/Hanp4n/pomidori_clock/releases/download/v1.0.3 \
//     [--version 1.0.3] [--notes-file notes.md] [--notes "text"] [--out artifacts/latest.json]

import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Lower number = preferred when picking the generic `<os>-<arch>` entry. */
const BUNDLE_PRIORITY = {
  windows: { nsis: 0, msi: 1 },
  linux: { appimage: 0, deb: 1, rpm: 2 },
  darwin: { app: 0 },
}

export function normalizeArch(token) {
  switch (String(token).toLowerCase()) {
    case 'x64':
    case 'amd64':
    case 'x86_64':
      return 'x86_64'
    case 'arm64':
    case 'aarch64':
      return 'aarch64'
    case 'arm':
    case 'armv7':
      return 'armv7'
    case 'x86':
    case 'i386':
    case 'i686':
      return 'i686'
    case 'universal':
      return 'universal'
    default:
      return null
  }
}

/** Finds an architecture token in a Tauri bundle filename. */
export function archFromName(name) {
  const match = /(?:^|[_.-])(x86_64|amd64|x64|aarch64|arm64|armv7|i686|i386|x86|universal)(?=[_.-]|$)/i.exec(name)
  return match ? normalizeArch(match[1]) : null
}

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out.sort()
}

/**
 * Works out which platform a `.sig` file belongs to.
 * Returns null for signatures of artifacts the updater cannot use.
 */
export function classifySignature(sigPath, allFiles, darwinArchOverride) {
  const artifactPath = sigPath.slice(0, -'.sig'.length)
  const name = basename(artifactPath)

  if (/-setup\.exe$/i.test(name)) {
    return { os: 'windows', arch: archFromName(name), bundle: 'nsis', artifactPath }
  }
  if (/\.msi$/i.test(name)) {
    return { os: 'windows', arch: archFromName(name), bundle: 'msi', artifactPath }
  }
  if (/\.app\.tar\.gz$/i.test(name)) {
    let arch = darwinArchOverride
    if (!arch) {
      // The macOS build only publishes an arm64 DMG today; read the arch from
      // it so a future Intel/universal job is picked up without code changes.
      const dmgArch = allFiles
        .filter(file => /\.dmg$/i.test(file))
        .map(file => archFromName(basename(file)))
        .find(Boolean)
      arch = dmgArch ?? null
    }
    return { os: 'darwin', arch, bundle: 'app', artifactPath }
  }
  if (/\.AppImage(?:\.tar\.gz)?$/i.test(name)) {
    return { os: 'linux', arch: archFromName(name), bundle: 'appimage', artifactPath }
  }
  if (/\.deb$/i.test(name)) {
    return { os: 'linux', arch: archFromName(name), bundle: 'deb', artifactPath }
  }
  if (/\.rpm$/i.test(name)) {
    return { os: 'linux', arch: archFromName(name), bundle: 'rpm', artifactPath }
  }
  return null
}

function normalizeVersion(version) {
  const clean = String(version).trim().replace(/^v/i, '')
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(clean)) {
    throw new Error(`"${version}" is not a valid SemVer version`)
  }
  return clean
}

/**
 * @param {object} options
 * @param {string} options.version
 * @param {string} options.notes
 * @param {string} [options.pubDate]
 * @param {string} options.baseUrl Base URL the release assets are served from.
 * @param {string[]} options.files Every file collected from the build artifacts.
 * @param {string} [options.darwinArch] Override macOS arch detection.
 */
export function buildManifest({ version, notes = '', pubDate, baseUrl, files, darwinArch, readFile = readFileSync }) {
  const cleanVersion = normalizeVersion(version)
  const base = String(baseUrl).replace(/\/+$/, '')
  if (!/^https:\/\//.test(base)) throw new Error('--base-url must be an https:// URL')

  const fileSet = new Set(files.map(file => resolve(file)))
  const candidates = []

  for (const sigPath of files.filter(file => file.endsWith('.sig'))) {
    const resolvedSig = resolve(sigPath)
    const info = classifySignature(resolvedSig, files, darwinArch ? normalizeArch(darwinArch) : null)
    if (!info) {
      console.warn(`Skipping ${basename(sigPath)}: not a supported updater artifact`)
      continue
    }
    if (!fileSet.has(resolve(info.artifactPath))) {
      console.warn(`Skipping ${basename(sigPath)}: ${basename(info.artifactPath)} was not uploaded`)
      continue
    }
    if (!info.arch) {
      throw new Error(`Could not determine the architecture of ${basename(info.artifactPath)}`)
    }
    candidates.push({
      ...info,
      signature: readFile(resolvedSig, 'utf8').trim(),
      url: `${base}/${encodeURIComponent(basename(info.artifactPath))}`,
    })
  }

  if (candidates.length === 0) {
    throw new Error('No updater artifacts found. Did the build run with createUpdaterArtifacts and the signing key?')
  }

  // One artifact per bundle target; a duplicate means two builds produced the
  // same updater package and we cannot tell which one is current.
  const seen = new Set()
  for (const candidate of candidates) {
    const key = `${candidate.os}-${candidate.arch}-${candidate.bundle}`
    if (seen.has(key)) throw new Error(`Multiple updater artifacts map to ${key}`)
    seen.add(key)
  }

  const platforms = {}
  const add = (key, candidate) => {
    platforms[key] = { signature: candidate.signature, url: candidate.url }
  }

  const generic = new Map()
  for (const candidate of candidates) {
    add(`${candidate.os}-${candidate.arch}-${candidate.bundle}`, candidate)

    if (candidate.os === 'darwin' && candidate.arch === 'universal') {
      for (const arch of ['aarch64', 'x86_64']) {
        add(`darwin-${arch}-app`, candidate)
        generic.set(`darwin-${arch}`, candidate)
      }
      continue
    }

    const key = `${candidate.os}-${candidate.arch}`
    const current = generic.get(key)
    const priority = BUNDLE_PRIORITY[candidate.os]?.[candidate.bundle] ?? Number.MAX_SAFE_INTEGER
    const currentPriority = current
      ? BUNDLE_PRIORITY[current.os]?.[current.bundle] ?? Number.MAX_SAFE_INTEGER
      : Number.MAX_SAFE_INTEGER
    if (!current || priority < currentPriority) generic.set(key, candidate)
  }

  for (const [key, candidate] of generic) add(key, candidate)

  return {
    version: cleanVersion,
    notes: String(notes).trim(),
    pub_date: pubDate ?? new Date().toISOString(),
    platforms: Object.fromEntries(Object.entries(platforms).sort(([a], [b]) => a.localeCompare(b))),
  }
}

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i]
    if (!raw.startsWith('--')) throw new Error(`Unexpected argument: ${raw}`)
    const eq = raw.indexOf('=')
    if (eq !== -1) {
      args[raw.slice(2, eq)] = raw.slice(eq + 1)
    } else {
      const value = argv[++i]
      if (value === undefined) throw new Error(`Missing value for ${raw}`)
      args[raw.slice(2)] = value
    }
  }
  return args
}

function main(argv) {
  const args = parseArgs(argv)
  const conf = JSON.parse(readFileSync(join(REPO_ROOT, 'src-tauri/tauri.conf.json'), 'utf8'))
  const version = args.version ?? conf.version
  if (!args['base-url']) throw new Error('--base-url is required')

  let notes = args.notes ?? process.env.RELEASE_NOTES ?? ''
  if (args['notes-file']) notes = readFileSync(resolve(args['notes-file']), 'utf8')

  const artifactsDir = resolve(args.artifacts ?? 'artifacts')
  const files = walk(artifactsDir)
  const manifest = buildManifest({
    version,
    notes,
    pubDate: args['pub-date'],
    baseUrl: args['base-url'],
    files,
    darwinArch: args['darwin-arch'],
  })

  const out = resolve(args.out ?? join(artifactsDir, 'latest.json'))
  writeFileSync(out, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`Wrote ${out} for v${manifest.version}: ${Object.keys(manifest.platforms).join(', ')}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
}
