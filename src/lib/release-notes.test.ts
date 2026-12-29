import { describe, expect, it } from 'vitest'
import { formatReleaseNotes, formatUpdateDate } from './release-notes'

describe('formatReleaseNotes', () => {
  it('returns an empty string for missing notes', () => {
    expect(formatReleaseNotes()).toBe('')
    expect(formatReleaseNotes(null)).toBe('')
    expect(formatReleaseNotes('   ')).toBe('')
  })

  it('strips Markdown chrome from GitHub generated notes', () => {
    const markdown = [
      "<!-- Release notes generated using configuration in .github/release.yml at v1.0.3 -->",
      "## What's Changed",
      '* **Fix** timer by @diego in [#12](https://github.com/Hanp4n/pomidori_clock/pull/12)',
      '* Add `updater` support',
      '',
      '',
      '',
      '**Full Changelog**: https://github.com/Hanp4n/pomidori_clock/compare/v1.0.2...v1.0.3',
    ].join('\r\n')

    expect(formatReleaseNotes(markdown)).toBe(
      [
        "What's Changed",
        '• Fix timer by @diego in #12',
        '• Add updater support',
        '',
        'Full Changelog: https://github.com/Hanp4n/pomidori_clock/compare/v1.0.2...v1.0.3',
      ].join('\n'),
    )
  })

  it('keeps plain text notes untouched', () => {
    expect(formatReleaseNotes('- one\n- two')).toBe('• one\n• two')
  })
})

describe('formatUpdateDate', () => {
  it('formats valid dates and ignores invalid ones', () => {
    expect(formatUpdateDate('2026-12-29T10:00:00.000Z')).toMatch(/2026/)
    expect(formatUpdateDate('not a date')).toBe('')
    expect(formatUpdateDate(undefined)).toBe('')
  })
})
