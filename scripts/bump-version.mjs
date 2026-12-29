#!/usr/bin/env node
// Keeps the version in sync everywhere Tauri and npm read it from.
//
// Usage: npm run version:bump -- 1.0.3

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

const read = rel => readFileSync(join(REPO_ROOT, rel), 'utf8')
const write = (rel, content) => writeFileSync(join(REPO_ROOT, rel), content)

function updateJson(rel, mutate) {
  const before = read(rel)
  const data = JSON.parse(before)
  mutate(data)
  const after = `${JSON.stringify(data, null, 2)}\n`
  if (after !== before) write(rel, after)
  return before !== after
}

function replaceOrThrow(content, pattern, replacement, label) {
  if (!pattern.test(content)) throw new Error(`Could not find the version field in ${label}`)
  return content.replace(pattern, replacement)
}

export function bumpVersion(version) {
  if (!SEMVER.test(version)) {
    throw new Error(`"${version}" is not a valid SemVer version (expected e.g. 1.0.3)`)
  }
  const changed = []

  if (updateJson('package.json', data => { data.version = version })) changed.push('package.json')
  if (updateJson('package-lock.json', data => {
    data.version = version
    if (data.packages?.['']) data.packages[''].version = version
  })) changed.push('package-lock.json')
  if (updateJson('src-tauri/tauri.conf.json', data => { data.version = version })) changed.push('src-tauri/tauri.conf.json')

  // Cargo.toml: only the [package] version, not dependency versions.
  const cargoToml = read('src-tauri/Cargo.toml')
  const packageStart = cargoToml.indexOf('[package]')
  if (packageStart === -1) throw new Error('Could not find [package] in src-tauri/Cargo.toml')
  const nextSection = cargoToml.indexOf('\n[', packageStart + 1)
  const packageEnd = nextSection === -1 ? cargoToml.length : nextSection
  const cargoPackage = cargoToml.slice(packageStart, packageEnd)
  const nextCargoPackage = replaceOrThrow(cargoPackage, /^version = "[^"]+"/m, `version = "${version}"`, 'src-tauri/Cargo.toml')
  if (nextCargoPackage !== cargoPackage) {
    write('src-tauri/Cargo.toml', cargoToml.slice(0, packageStart) + nextCargoPackage + cargoToml.slice(packageEnd))
    changed.push('src-tauri/Cargo.toml')
  }

  // Cargo.lock: the app crate entry, so the next cargo build does not dirty the tree.
  const cargoLock = read('src-tauri/Cargo.lock')
  const nextCargoLock = replaceOrThrow(
    cargoLock,
    /(\[\[package\]\]\nname = "app"\nversion = ")[^"]+(")/,
    `$1${version}$2`,
    'src-tauri/Cargo.lock',
  )
  if (nextCargoLock !== cargoLock) {
    write('src-tauri/Cargo.lock', nextCargoLock)
    changed.push('src-tauri/Cargo.lock')
  }

  return changed
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const version = process.argv[2]
  if (!version) {
    console.error('Usage: npm run version:bump -- <version>')
    process.exit(1)
  }
  try {
    const changed = bumpVersion(version)
    console.log(changed.length ? `Updated to ${version}: ${changed.join(', ')}` : `Everything is already at ${version}`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
}
