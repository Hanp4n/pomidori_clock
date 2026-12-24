import { describe, expect, it } from 'vitest'
import { resolveDark } from './useTheme'

describe('resolveDark', () => {
  it('follows system when no preference is stored', () => {
    expect(resolveDark(null, true)).toBe(true)
    expect(resolveDark(null, false)).toBe(false)
  })

  it('uses the stored preference over the system', () => {
    expect(resolveDark('dark', false)).toBe(true)
    expect(resolveDark('light', true)).toBe(false)
  })
})
