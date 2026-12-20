import { describe, it, expect, vi } from 'vitest'
import { createMasterCache, type CacheEntry, type VersionResult } from './masterCache'

type Docs = string[]

const memoryStorage = (initial: Record<string, CacheEntry<Docs>> = {}) => {
  const map = new Map(Object.entries(initial))
  return {
    map,
    get: vi.fn(async (key: string) => map.get(key)),
    set: vi.fn(async (key: string, entry: CacheEntry<Docs>) => {
      map.set(key, entry)
    }),
  }
}

const version = (value: string): VersionResult => ({ kind: 'version', value })
const entry = (v: string, docs: Docs): CacheEntry<Docs> => ({ version: v, savedAt: 0, docs })

describe('マスタの端末キャッシュ', () => {
  it('版が同じなら Firestore を読まず、端末の保存分を返す', async () => {
    const storage = memoryStorage({ shiplist: entry('5', ['cached']) })
    const fetcher = vi.fn(async () => ['fresh'])
    const cache = createMasterCache<Docs>({ readVersion: async () => version('5'), storage })

    expect(await cache.read('shiplist', fetcher)).toEqual(['cached'])
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('保存分が無ければ取得し、版付きで保存する', async () => {
    const storage = memoryStorage()
    const cache = createMasterCache<Docs>({ readVersion: async () => version('5'), storage, now: () => 123 })

    expect(await cache.read('shiplist', async () => ['fresh'])).toEqual(['fresh'])
    expect(storage.map.get('shiplist')).toEqual({ version: '5', savedAt: 123, docs: ['fresh'] })
  })

  it('版が変わっていたら取り直して上書きする', async () => {
    const storage = memoryStorage({ shiplist: entry('4', ['old']) })
    const cache = createMasterCache<Docs>({ readVersion: async () => version('5'), storage })

    expect(await cache.read('shiplist', async () => ['new'])).toEqual(['new'])
    expect(storage.map.get('shiplist')?.version).toBe('5')
  })

  it('更新確認用ドキュメントが無ければ、毎回取得し保存もしない(従来どおりの動作)', async () => {
    const storage = memoryStorage({ shiplist: entry('5', ['cached']) })
    const fetcher = vi.fn(async () => ['fresh'])
    const cache = createMasterCache<Docs>({ readVersion: async () => ({ kind: 'none' }), storage })

    expect(await cache.read('shiplist', fetcher)).toEqual(['fresh'])
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(storage.set).not.toHaveBeenCalled()
  })

  it('更新確認自体に失敗したら、保存分を信用せずまず取得を試み、保存はしない', async () => {
    const storage = memoryStorage({ shiplist: entry('5', ['cached']) })
    const cache = createMasterCache<Docs>({
      readVersion: async () => {
        throw new Error('offline')
      },
      storage,
    })

    expect(await cache.read('shiplist', async () => ['fresh'])).toEqual(['fresh'])
    expect(storage.set).not.toHaveBeenCalled()
  })

  it('取得に失敗しても保存分があれば、それを返して onStale で知らせる', async () => {
    const storage = memoryStorage({ shiplist: entry('4', ['old']) })
    const onStale = vi.fn()
    const onFailure = vi.fn()
    const cache = createMasterCache<Docs>({
      readVersion: async () => version('5'),
      storage,
      onStale,
      onFailure,
    })

    const quota = Object.assign(new Error('quota'), { code: 'resource-exhausted' })
    expect(
      await cache.read('shiplist', async () => {
        throw quota
      }),
    ).toEqual(['old'])
    expect(onStale).toHaveBeenCalledWith('shiplist', quota)
    expect(onFailure).not.toHaveBeenCalled()
  })

  it('取得に失敗し保存分も無ければ、onFailure で知らせて例外を投げる', async () => {
    const onFailure = vi.fn()
    const cache = createMasterCache<Docs>({ readVersion: async () => version('5'), storage: memoryStorage(), onFailure })

    await expect(
      cache.read('shiplist', async () => {
        throw new Error('quota')
      }),
    ).rejects.toThrow('quota')
    expect(onFailure).toHaveBeenCalledWith('shiplist', expect.any(Error))
  })

  it('更新確認は1回の表示につき1回だけ読む', async () => {
    const readVersion = vi.fn(async () => version('5'))
    const cache = createMasterCache<Docs>({ readVersion, storage: memoryStorage() })

    await cache.read('shiplist', async () => ['a'])
    await cache.read('filter', async () => ['b'])
    await cache.read('eventmap:3', async () => ['c'])
    expect(readVersion).toHaveBeenCalledTimes(1)
  })

  it('同じキーの同時読み込みは1回の取得にまとめる', async () => {
    const fetcher = vi.fn(async () => ['maps'])
    const cache = createMasterCache<Docs>({ readVersion: async () => version('5'), storage: memoryStorage() })

    const results = await Promise.all([
      cache.read('eventmap:3', fetcher),
      cache.read('eventmap:3', fetcher),
      cache.read('eventmap:3', fetcher),
    ])
    expect(results).toEqual([['maps'], ['maps'], ['maps']])
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('保存領域が壊れていても取得結果は返す', async () => {
    const cache = createMasterCache<Docs>({
      readVersion: async () => version('5'),
      storage: {
        get: async () => {
          throw new Error('indexedDB is not defined')
        },
        set: async () => {
          throw new Error('indexedDB is not defined')
        },
      },
    })

    expect(await cache.read('shiplist', async () => ['fresh'])).toEqual(['fresh'])
  })
})
