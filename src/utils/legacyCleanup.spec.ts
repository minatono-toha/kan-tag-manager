import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, it, expect, beforeEach } from 'vitest'
import { removeV1MasterCache, V1_MASTER_CACHE_DB } from './legacyCleanup'

const open = (name: string) =>
  new Promise<void>((resolve, reject) => {
    const req = indexedDB.open(name, 1)
    req.onupgradeneeded = () => req.result.createObjectStore('s')
    req.onsuccess = () => {
      req.result.close()
      resolve()
    }
    req.onerror = () => reject(req.error)
  })
const names = async () => (await indexedDB.databases()).map((d) => d.name)

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

describe('removeV1MasterCache', () => {
  it('Ver.1.0 のマスタのキャッシュ DB だけを消し、利用者のデータの DB は残す', async () => {
    await open(V1_MASTER_CACHE_DB)
    await open('KanTagManagerDB')
    await removeV1MasterCache()
    expect(await names()).toEqual(['KanTagManagerDB'])
  })

  it('キャッシュ DB が無くても何もしない', async () => {
    await removeV1MasterCache()
    expect(await names()).toEqual([])
  })
})
