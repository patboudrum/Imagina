import { describe, expect, it } from 'vitest'
import { nextThemeSource, resolveTheme } from '@renderer/lib/theme'

describe('thème', () => {
  it('résout le thème système selon la préférence du système', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('respecte un choix manuel quel que soit le système', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })

  it('fait défiler clair → sombre → système → clair', () => {
    expect(nextThemeSource('light')).toBe('dark')
    expect(nextThemeSource('dark')).toBe('system')
    expect(nextThemeSource('system')).toBe('light')
  })
})
