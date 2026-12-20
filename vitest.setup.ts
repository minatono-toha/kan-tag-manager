import { vi } from 'vitest'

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

// マスタの端末キャッシュ(firestoreCache)は専用のテスト(masterCache.spec.ts)で検証する。
// 他のテストでは素通しにして、各テストが用意した firebase/firestore のモック(getDocs)をそのまま使う。
// (キャッシュ・更新確認・IndexedDB を挟むと、テスト間で状態が残ったりモックに無い関数を呼んだりする)
vi.mock('@/utils/firestoreCache', async () => {
  const { getDocs } = await import('firebase/firestore')
  return { getDocsCached: (_key: string, q: Parameters<typeof getDocs>[0]) => getDocs(q) }
})
