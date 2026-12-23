import { describe, expect, it } from 'vitest'
import { readableTextColor } from './utils'

describe('readableTextColor', () => {
  it('uses black text on bright backgrounds', () => {
    expect(readableTextColor('#ffffff')).toBe('#000000')
    expect(readableTextColor('#ffff00')).toBe('#000000')
  })

  it('uses white text on dark backgrounds', () => {
    expect(readableTextColor('#000000')).toBe('#ffffff')
    expect(readableTextColor('#3A34EB')).toBe('#ffffff')
  })

  it('handles 8-digit hex and invalid input', () => {
    expect(readableTextColor('#ffffffff')).toBe('#000000')
    expect(readableTextColor('nope')).toBe('#000000')
  })
})
