import { describe, it, expect, afterEach, vi } from 'vitest'
import { useTheme, __resetThemeForTest } from './useTheme'

const mockMatchMedia = (dark: boolean) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: dark }) as unknown as typeof window.matchMedia
}

describe('useTheme(シングルトン)', () => {
  afterEach(() => {
    __resetThemeForTest()
    localStorage.removeItem('app-theme')
  })

  it('保存値が無ければ prefers-color-scheme で決める', () => {
    mockMatchMedia(true)
    expect(useTheme().theme.value).toBe('dark')
    __resetThemeForTest()
    mockMatchMedia(false)
    expect(useTheme().theme.value).toBe('light')
  })

  it('localStorage の値を優先する', () => {
    mockMatchMedia(true)
    localStorage.setItem('app-theme', 'gradient')
    expect(useTheme().theme.value).toBe('gradient')
    expect(document.body.classList.contains('theme-gradient')).toBe(true)
    expect(document.documentElement.dataset.theme).toBe('gradient')
  })

  it('どこから呼んでも同じ状態を共有し、切替が全員に反映される', () => {
    mockMatchMedia(false)
    const a = useTheme()
    const b = useTheme()
    a.handleThemeChange('dark')
    expect(b.theme.value).toBe('dark')
    expect(localStorage.getItem('app-theme')).toBe('dark')
    expect(document.body.classList.contains('theme-dark')).toBe(true)
    expect(document.body.classList.contains('theme-light')).toBe(false)
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('matchMedia が無くても落ちず light になる', () => {
    // @ts-expect-error 非対応環境の再現
    window.matchMedia = undefined
    expect(useTheme().theme.value).toBe('light')
  })
})
