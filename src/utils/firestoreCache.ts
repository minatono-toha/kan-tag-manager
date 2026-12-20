import { doc, getDoc, getDocs, type DocumentData, type Query } from 'firebase/firestore'
import { openDB, type IDBPDatabase } from 'idb'
import { db } from '@/firebase'
import { createMasterCache, type CacheEntry, type VersionResult } from '@/utils/masterCache'
import { encodeDocs, decodeDocs, type PlainDoc } from '@/utils/firestoreCodec'
import { reportMasterStale, reportMasterFailure } from '@/composables/useMasterDataStatus'

// getDocs の代わりに使う、端末キャッシュ付きの読み込み。
// 戻り値は QuerySnapshot と同じ使い方(docs / forEach / doc.id / doc.data())ができる。
//
// 更新確認用ドキュメント: meta/version の version フィールド(数値・文字列・Timestamp のどれでもよい)。
// マスタを更新したら、この値を必ず書き換えること(書き換えないと利用者は古いデータのまま)。
// ドキュメントが無い/読めない(権限なし)場合はキャッシュを使わず、従来どおり毎回取得する。

const VERSION_DOC = ['meta', 'version'] as const
// 札・艦娘データの DB(KanTagManagerDB 系)とは別にする(データセット削除の影響を受けない)
const CACHE_DB_NAME = 'KanTagManagerMasterCache'
const CACHE_STORE = 'collections'

let dbPromise: Promise<IDBPDatabase> | null = null
const getCacheDB = () => {
  dbPromise ??= openDB(CACHE_DB_NAME, 1, {
    upgrade(database) {
      if (!database.objectStoreNames.contains(CACHE_STORE)) database.createObjectStore(CACHE_STORE)
    },
  })
  return dbPromise
}

const readVersion = async (): Promise<VersionResult> => {
  try {
    const snap = await getDoc(doc(db, ...VERSION_DOC))
    const value = snap.exists() ? snap.data().version : undefined
    return value == null ? { kind: 'none' } : { kind: 'version', value: String(value) }
  } catch (error) {
    // ルールで読めない = 仕組みが未設定とみなし、キャッシュを使わない(古いデータを出し続けないため)
    if ((error as { code?: string })?.code === 'permission-denied') return { kind: 'none' }
    throw error
  }
}

const cache = createMasterCache<PlainDoc[]>({
  readVersion,
  storage: {
    get: async (key) => (await getCacheDB()).get(CACHE_STORE, key) as Promise<CacheEntry<PlainDoc[]> | undefined>,
    set: async (key, entry) => {
      await (await getCacheDB()).put(CACHE_STORE, entry, key)
    },
  },
  onStale: (key, error) => {
    console.warn(`[firestoreCache] ${key} の最新データを取得できず、端末に保存済みのデータを使います:`, error)
    reportMasterStale(key)
  },
  onFailure: (key, error) => {
    console.error(`[firestoreCache] ${key} を取得できませんでした:`, error)
    reportMasterFailure(key)
  },
})

export interface CachedDocSnapshot {
  id: string
  data: () => DocumentData
}

export interface CachedQuerySnapshot {
  docs: CachedDocSnapshot[]
  size: number
  empty: boolean
  forEach: (cb: (doc: CachedDocSnapshot) => void) => void
}

const toSnapshot = (docs: PlainDoc[]): CachedQuerySnapshot => {
  const wrapped = docs.map((d) => ({ id: d.id, data: () => d.data }))
  return {
    docs: wrapped,
    size: wrapped.length,
    empty: wrapped.length === 0,
    forEach: (cb) => wrapped.forEach(cb),
  }
}

/**
 * @param key キャッシュのキー。条件付きの取得は条件を含めること(例: `maintable:3`)
 */
export async function getDocsCached(key: string, q: Query): Promise<CachedQuerySnapshot> {
  const docs = await cache.read(key, async () => {
    const snap = await getDocs(q)
    return encodeDocs(snap.docs.map((d) => ({ id: d.id, data: d.data() })))
  })
  return toSnapshot(decodeDocs(docs))
}
