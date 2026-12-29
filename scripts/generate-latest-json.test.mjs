import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { archFromName, buildManifest } from './generate-latest-json.mjs'

const BASE_URL = 'https://github.com/Hanp4n/pomidori_clock/releases/download/v1.0.3'
const tempDirs = []

afterEach(() => {
  while (tempDirs.length) rmSync(tempDirs.pop(), { recursive: true, force: true })
})

/** Writes a fake build-artifact tree and returns every file path in it. */
function makeArtifacts(specs) {
  const root = mkdtempSync(join(tmpdir(), 'pomidori-updater-'))
  tempDirs.push(root)
  const files = []
  for (const [rel, content] of specs) {
    const full = join(root, rel)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, content)
    files.push(full)
  }
  return files
}

function manifestFor(files, extra = {}) {
  return buildManifest({
    version: '1.0.3',
    notes: '## Fixes\n- Something',
    pubDate: '2026-12-29T00:00:00.000Z',
    baseUrl: BASE_URL,
    files,
    ...extra,
  })
}

describe('archFromName', () => {
  it.each([
    ['Pomidori.Clock_1.0.3_x64-setup.exe', 'x86_64'],
    ['Pomidori.Clock_1.0.3_aarch64.dmg', 'aarch64'],
    ['Pomidori.Clock_1.0.3_amd64.AppImage', 'x86_64'],
    ['Pomidori.Clock_1.0.3_amd64.deb', 'x86_64'],
    ['Pomidori.Clock-1.0.3-1.x86_64.rpm', 'x86_64'],
    ['Pomidori.Clock_1.0.3_x64_en-US.msi', 'x86_64'],
  ])('%s → %s', (name, expected) => {
    expect(archFromName(name)).toBe(expected)
  })

  it('returns null when there is no arch token', () => {
    expect(archFromName('Pomidori Clock.app.tar.gz')).toBeNull()
  })
})

describe('buildManifest', () => {
  it('maps every desktop bundle and picks a default per platform', () => {
    const files = makeArtifacts([
      ['windows/nsis/Pomidori.Clock_1.0.3_x64-setup.exe', 'exe'],
      ['windows/nsis/Pomidori.Clock_1.0.3_x64-setup.exe.sig', 'sig-windows\n'],
      ['macos/Pomidori.Clock_1.0.3_aarch64.dmg', 'dmg'],
      ['macos/Pomidori Clock.app.tar.gz', 'app'],
      ['macos/Pomidori Clock.app.tar.gz.sig', 'sig-macos\n'],
      ['linux/appimage/Pomidori.Clock_1.0.3_amd64.AppImage', 'appimage'],
      ['linux/appimage/Pomidori.Clock_1.0.3_amd64.AppImage.sig', 'sig-appimage\n'],
      ['linux/deb/Pomidori.Clock_1.0.3_amd64.deb', 'deb'],
      ['linux/deb/Pomidori.Clock_1.0.3_amd64.deb.sig', 'sig-deb\n'],
      ['linux/rpm/Pomidori.Clock-1.0.3-1.x86_64.rpm', 'rpm'],
      ['linux/rpm/Pomidori.Clock-1.0.3-1.x86_64.rpm.sig', 'sig-rpm\n'],
      ['android/app-universal-release.apk', 'apk'],
    ])

    const manifest = manifestFor(files)

    expect(manifest.version).toBe('1.0.3')
    expect(manifest.notes).toBe('## Fixes\n- Something')
    expect(manifest.pub_date).toBe('2026-12-29T00:00:00.000Z')
    expect(Object.keys(manifest.platforms)).toEqual([
      'darwin-aarch64',
      'darwin-aarch64-app',
      'linux-x86_64',
      'linux-x86_64-appimage',
      'linux-x86_64-deb',
      'linux-x86_64-rpm',
      'windows-x86_64',
      'windows-x86_64-nsis',
    ])

    // Generic keys are what the updater falls back to when no bundle-specific key exists.
    expect(manifest.platforms['windows-x86_64']).toEqual({
      signature: 'sig-windows',
      url: `${BASE_URL}/Pomidori.Clock_1.0.3_x64-setup.exe`,
    })
    expect(manifest.platforms['linux-x86_64'].url).toBe(`${BASE_URL}/Pomidori.Clock_1.0.3_amd64.AppImage`)
    expect(manifest.platforms['linux-x86_64-rpm']).toEqual({
      signature: 'sig-rpm',
      url: `${BASE_URL}/Pomidori.Clock-1.0.3-1.x86_64.rpm`,
    })
    expect(manifest.platforms['darwin-aarch64'].url).toBe(`${BASE_URL}/Pomidori%20Clock.app.tar.gz`)
    expect(manifest.platforms['darwin-aarch64-app'].signature).toBe('sig-macos')
  })

  it('handles a compressed AppImage updater artifact', () => {
    const files = makeArtifacts([
      ['Pomidori.Clock_1.0.3_amd64.AppImage.tar.gz', 'appimage'],
      ['Pomidori.Clock_1.0.3_amd64.AppImage.tar.gz.sig', 'sig-appimage'],
    ])

    const manifest = manifestFor(files)

    expect(manifest.platforms['linux-x86_64']).toEqual({
      signature: 'sig-appimage',
      url: `${BASE_URL}/Pomidori.Clock_1.0.3_amd64.AppImage.tar.gz`,
    })
    expect(manifest.platforms['linux-x86_64-appimage']).toEqual(manifest.platforms['linux-x86_64'])
  })

  it('skips signatures without a matching artifact and unknown files', () => {
    const files = makeArtifacts([
      ['Pomidori.Clock_1.0.3_x64-setup.exe', 'exe'],
      ['Pomidori.Clock_1.0.3_x64-setup.exe.sig', 'sig-windows'],
      ['orphan.deb.sig', 'sig-orphan'],
      ['notes.txt.sig', 'sig-notes'],
    ])

    const manifest = manifestFor(files)

    expect(Object.keys(manifest.platforms)).toEqual(['windows-x86_64', 'windows-x86_64-nsis'])
  })

  it('throws when there are no updater artifacts', () => {
    const files = makeArtifacts([['Pomidori.Clock_1.0.3_amd64.deb', 'deb']])
    expect(() => manifestFor(files)).toThrow(/No updater artifacts found/)
  })

  it('throws for duplicate bundles and missing macOS arch', () => {
    const duplicate = makeArtifacts([
      ['a/Pomidori.Clock_1.0.3_x64-setup.exe', 'exe'],
      ['a/Pomidori.Clock_1.0.3_x64-setup.exe.sig', 'sig-a'],
      ['b/Pomidori.Clock_1.0.3_x64-setup.exe', 'exe'],
      ['b/Pomidori.Clock_1.0.3_x64-setup.exe.sig', 'sig-b'],
    ])
    expect(() => manifestFor(duplicate)).toThrow(/Multiple updater artifacts/)

    const noDmg = makeArtifacts([
      ['Pomidori Clock.app.tar.gz', 'app'],
      ['Pomidori Clock.app.tar.gz.sig', 'sig'],
    ])
    expect(() => manifestFor(noDmg)).toThrow(/Could not determine the architecture/)
    expect(manifestFor(noDmg, { darwinArch: 'aarch64' }).platforms['darwin-aarch64-app']).toBeDefined()
  })

  it('rejects invalid versions and non-https base URLs', () => {
    const files = makeArtifacts([
      ['Pomidori.Clock_1.0.3_x64-setup.exe', 'exe'],
      ['Pomidori.Clock_1.0.3_x64-setup.exe.sig', 'sig'],
    ])
    expect(() => manifestFor(files, { version: 'latest' })).toThrow(/SemVer/)
    expect(() => manifestFor(files, { baseUrl: 'http://example.com/releases' })).toThrow(/https/)
  })
})
