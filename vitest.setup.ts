import { afterEach } from 'vitest'
import { __resetThemeForTest } from '@/composables/useTheme'

// jsdom に無いブラウザAPIをテスト全体で補う。
// 3つの表はヘッダの高さを ResizeObserver で実測しているため、
// これが無いとマウントしただけで落ちる。
// 既に個別のテストがスタブしている場合はそちらを優先する(??=)。
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver

// テーマ状態はモジュールスコープで共有されるため、テスト間で漏れないよう毎回初期化する。
afterEach(() => {
  __resetThemeForTest()
  localStorage.removeItem('app-theme')
})
