import { openDB } from 'idb'

// テスト用: Ver.1.0 が作っていた DB / localStorage を再現・検査する。本番コードからは使わない。

export interface V1Fixture {
  version: number
  userShips?: Record<string, unknown>[]
  tags?: Record<string, unknown>[]
  // v7 より前の版に残っていた、v1 では使われなくなったストア
  oldStores?: Record<string, Record<string, unknown>[]>
}

export async function createV1Db(name: string, fx: V1Fixture): Promise<void> {
  const db = await openDB(name, fx.version, {
    upgrade(db) {
      if (fx.version >= 7) db.createObjectStore('userShips', { keyPath: 'id' })
      const tag = db.createObjectStore('tagManagement', { keyPath: 'id' })
      tag.createIndex('eventId', 'eventId', { unique: false })
      tag.createIndex('eventId_orig_shipIndex', ['eventId', 'orig', 'shipIndex'], { unique: true })
      for (const store of Object.keys(fx.oldStores ?? {})) {
        db.createObjectStore(store, { keyPath: 'id' })
      }
    },
  })
  for (const r of fx.userShips ?? []) await db.put('userShips', r)
  for (const r of fx.tags ?? []) await db.put('tagManagement', r)
  for (const [store, rows] of Object.entries(fx.oldStores ?? {})) {
    for (const r of rows) await db.put(store, r)
  }
  db.close()
}

export interface DbDump {
  version: number
  stores: Record<string, { rows: unknown[]; indexes: string[] }>
}

// バージョン指定なしで開いて中身とバージョンを丸ごと取り出す(読み取り専用)。
export async function dumpDb(name: string): Promise<DbDump> {
  const db = await openDB(name)
  const stores: DbDump['stores'] = {}
  for (const s of Array.from(db.objectStoreNames)) {
    const store = db.transaction(s, 'readonly').store
    stores[s] = { rows: await store.getAll(), indexes: Array.from(store.indexNames) }
  }
  const version = db.version
  db.close()
  return { version, stores }
}

export async function listDbs(): Promise<{ name: string; version: number }[]> {
  const list = await indexedDB.databases()
  return list
    .map((d) => ({ name: d.name ?? '', version: d.version ?? 0 }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function snapshotLocalStorage(): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!
    out[k] = localStorage.getItem(k)
  }
  return out
}
