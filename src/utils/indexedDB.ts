import { openDB, type IDBPDatabase } from 'idb'
import type { TagManagement, UserShip } from '@/types/interfaces'
import {
  DB_NAME,
  DB_VERSION,
  META_ACTIVE_DATASET,
  META_PREF_PREFIX,
  type DatasetRecord,
  type KanTagDB,
  type StoredTagManagement,
  type StoredUserShip,
} from './indexedDBSchema'
import { FALLBACK_DATASET_ID, migrateFromV1 } from './legacyMigration'

// Ver.2.0 のブラウザ内保存。全データセットを 1 つの DB('KanTagManager-v2')に入れ、
// 各レコードに datasetId を持たせる。Ver.1.0 の DB / localStorage には書き込まない(読むだけ。legacyMigration.ts)。

type DB = IDBPDatabase<KanTagDB>

let dbPromise: Promise<DB> | null = null
// 使用中のデータセット ID。initDB() が meta から読み込み、setActiveDatasetId() が更新する。
let activeDatasetId: string | null = null

export async function resetDBConnection() {
  const pending = dbPromise
  dbPromise = null
  activeDatasetId = null
  if (pending) {
    try {
      const db = await pending
      db.close()
    } catch {
      // 開けていなければ閉じるものも無い
    }
  }
}

// 使用中データセットが無い(メタが無い/指すデータセットが消えている)場合に補正し、その ID を返す。
// データセットが 1 つも無ければ既定のデータセットを作る。
async function ensureActiveDataset(db: DB): Promise<string> {
  const tx = db.transaction(['datasets', 'meta'], 'readwrite')
  let all = await tx.objectStore('datasets').getAll()
  if (all.length === 0) {
    const fallback: DatasetRecord = {
      id: FALLBACK_DATASET_ID,
      name: 'Default',
      createdAt: Date.now(),
    }
    await tx.objectStore('datasets').put(fallback)
    all = [fallback]
  }
  const stored = (await tx.objectStore('meta').get(META_ACTIVE_DATASET))?.value
  let active = typeof stored === 'string' && all.some((d) => d.id === stored) ? stored : ''
  if (!active) {
    active = [...all].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))[0].id
    await tx.objectStore('meta').put({ key: META_ACTIVE_DATASET, value: active })
  }
  await tx.done
  return active
}

// DB を開き、v1 からの移行(初回のみ)と使用中データセットの確定まで済ませて返す。
// すべての読み書きはこれを経由するので、移行が終わる前に他の読み込みが始まることはない。
export async function initDB(): Promise<DB> {
  if (dbPromise) return dbPromise

  const promise = (async () => {
    const db = await openDB<KanTagDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        db.createObjectStore('datasets', { keyPath: 'id' })

        const ships = db.createObjectStore('userShips', {
          keyPath: ['datasetId', 'orig', 'shipIndex'],
        })
        ships.createIndex('datasetId', 'datasetId', { unique: false })

        const tags = db.createObjectStore('tagManagement', {
          keyPath: ['datasetId', 'eventId', 'orig', 'shipIndex'],
        })
        tags.createIndex('datasetId', 'datasetId', { unique: false })
        tags.createIndex('datasetId_eventId', ['datasetId', 'eventId'], { unique: false })

        db.createObjectStore('meta', { keyPath: 'key' })
      },
      blocked() {
        console.warn('IndexedDB open blocked by another tab.')
      },
      blocking() {
        // 将来のバージョンアップを妨げないよう、接続を閉じる。
        console.warn('IndexedDB upgrade is waiting for this tab; closing the connection.')
        const pending = dbPromise
        dbPromise = null
        activeDatasetId = null
        pending?.then((d) => d.close()).catch(() => undefined)
      },
      terminated() {
        console.error('IndexedDB connection terminated unexpectedly.')
        dbPromise = null
        activeDatasetId = null
      },
    })

    try {
      await migrateFromV1(db)
    } catch (e) {
      // 移行に失敗しても起動は続ける(完了記録は付かないので、次回起動でやり直す)。
      console.error('Migration from v1 failed; continuing with the default dataset', e)
    }
    activeDatasetId = await ensureActiveDataset(db)
    return db
  })()

  dbPromise = promise
  promise.catch(() => {
    if (dbPromise === promise) dbPromise = null
  })
  return promise
}

// ===== Dataset functions =====

export async function getActiveDatasetId(): Promise<string> {
  await initDB()
  if (!activeDatasetId) throw new Error('active dataset is not resolved')
  return activeDatasetId
}

export async function setActiveDatasetId(id: string): Promise<void> {
  const db = await initDB()
  const tx = db.transaction(['datasets', 'meta'], 'readwrite')
  if (!(await tx.objectStore('datasets').get(id))) {
    tx.abort()
    await tx.done.catch(() => undefined)
    throw new Error(`dataset not found: ${id}`)
  }
  await tx.objectStore('meta').put({ key: META_ACTIVE_DATASET, value: id })
  await tx.done
  activeDatasetId = id
}

// 利用者の設定(全データセット共通)。取り込み・書き出し・データセットの削除の対象外。
export async function getPreference<T>(name: string): Promise<T | undefined> {
  const db = await initDB()
  return (await db.get('meta', META_PREF_PREFIX + name))?.value as T | undefined
}

export async function setPreference(name: string, value: unknown): Promise<void> {
  const db = await initDB()
  await db.put('meta', { key: META_PREF_PREFIX + name, value })
}

export async function listDatasets(): Promise<DatasetRecord[]> {
  const db = await initDB()
  const all = await db.getAll('datasets')
  return all.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
}

export async function putDataset(record: DatasetRecord): Promise<void> {
  const db = await initDB()
  await db.put('datasets', record)
}

// データセットの行と、そのデータセットの艦・札の行だけを消す(他のデータセットには触れない)。
export async function deleteDatasetData(id: string): Promise<void> {
  const db = await initDB()
  const tx = db.transaction(['datasets', 'userShips', 'tagManagement'], 'readwrite')
  const shipKeys = await tx.objectStore('userShips').index('datasetId').getAllKeys(id)
  const tagKeys = await tx.objectStore('tagManagement').index('datasetId').getAllKeys(id)
  await Promise.all([
    tx.objectStore('datasets').delete(id),
    ...shipKeys.map((k) => tx.objectStore('userShips').delete(k)),
    ...tagKeys.map((k) => tx.objectStore('tagManagement').delete(k)),
  ])
  await tx.done
}

// ===== 共通 =====

// 呼び出し元は Vue の reactive な Map(userShipMap 等)から取り出した値をスプレッドして渡すことがある。
// スプレッドは浅いコピーのため、st/exp/sp のような配列プロパティは reactive Proxy のまま残る。
// IndexedDB の構造化複製は Proxy を複製できず "DataCloneError: ... could not be cloned" で失敗するため、
// put() に渡す直前でプレーンなデータに戻す。JSON往復は Proxy の get トラップを素通りして値だけ読むので、
// ネストした配列の Proxy も含めて剥がせる(このストアのデータは数値・配列のみで往復による欠損は無い)。
const toPlain = <T>(data: T): T => JSON.parse(JSON.stringify(data))

// 旧形式の id(`${orig}_${shipIndex}` 等)は v2 ではキーから導けるので保存しない。
function toStoredShip(data: UserShip, datasetId: string): StoredUserShip {
  const plain = toPlain(data)
  delete plain.id
  return { ...plain, datasetId }
}

function toStoredTag(data: TagManagement, datasetId: string): StoredTagManagement {
  const plain = toPlain(data)
  delete plain.id
  return { ...plain, datasetId }
}

// 呼び出し元には datasetId を見せない(従来の UserShip / TagManagement と同じ形で返す)。
function toShip({ datasetId: _datasetId, ...rest }: StoredUserShip): UserShip {
  void _datasetId
  return rest
}

function toTag({ datasetId: _datasetId, ...rest }: StoredTagManagement): TagManagement {
  void _datasetId
  return rest
}

// ===== User Ship Functions =====

export async function saveUserShip(data: UserShip): Promise<void> {
  const datasetId = await getActiveDatasetId()
  const db = await initDB()
  await db.put('userShips', toStoredShip(data, datasetId))
}

export async function getUserShip(orig: number, shipIndex: number): Promise<UserShip | null> {
  const datasetId = await getActiveDatasetId()
  const db = await initDB()
  const result = await db.get('userShips', [datasetId, orig, shipIndex])
  return result ? toShip(result) : null
}

export async function getAllUserShips(): Promise<UserShip[]> {
  const datasetId = await getActiveDatasetId()
  const db = await initDB()
  return (await db.getAllFromIndex('userShips', 'datasetId', datasetId)).map(toShip)
}

export async function deleteUserShip(orig: number, shipIndex: number): Promise<void> {
  const datasetId = await getActiveDatasetId()
  const db = await initDB()
  await db.delete('userShips', [datasetId, orig, shipIndex])
}

// ===== Tag Management Functions =====

export async function saveTagManagement(data: TagManagement): Promise<void> {
  const datasetId = await getActiveDatasetId()
  const db = await initDB()
  await db.put('tagManagement', toStoredTag(data, datasetId))
}

export async function getTagManagement(
  eventId: number,
  orig: number,
  shipIndex: number,
): Promise<TagManagement | null> {
  const datasetId = await getActiveDatasetId()
  const db = await initDB()
  const result = await db.get('tagManagement', [datasetId, eventId, orig, shipIndex])
  return result ? toTag(result) : null
}

export async function getTagManagementForShip(
  eventId: number,
  orig: number,
): Promise<TagManagement[]> {
  const records = await getAllTagManagementForEvent(eventId)
  return records.filter((record) => record.orig === orig)
}

type ReplaceableStore = 'tagManagement' | 'userShips'

export interface ReplaceDatasetOptions {
  // 指定すると、同じトランザクションでこのデータセットを作る(書き込みに失敗すれば作られない)。
  createDataset?: DatasetRecord
  // true なら、同じトランザクションで使用中のデータセットをこの ID に切り替える。
  activate?: boolean
}

// 指定したデータセットの `stores` の行をすべて消し、`data` の行を書く。
// 削除・書き込み(・データセット作成・使用中の切替)を 1 つの readwrite トランザクションで行うので、
// 途中で失敗すれば abort され、元のデータはそのまま残る。他のデータセットには触れない。
export async function replaceDatasetData(
  datasetId: string,
  data: { userShips?: UserShip[]; tagManagement?: TagManagement[] },
  stores: ReplaceableStore[],
  options: ReplaceDatasetOptions = {},
): Promise<void> {
  const db = await initDB()
  const tables = new Set<ReplaceableStore>(stores)
  if (data.userShips) tables.add('userShips')
  if (data.tagManagement) tables.add('tagManagement')
  const names: ('datasets' | 'meta' | ReplaceableStore)[] = [...tables]
  if (options.createDataset) names.push('datasets')
  if (options.activate) names.push('meta')

  // 複製(toPlain)はトランザクションを開く前に済ませる。ここで失敗しても何も変わらない。
  const ships = (data.userShips ?? []).map((d) => toStoredShip(d, datasetId))
  const tags = (data.tagManagement ?? []).map((d) => toStoredTag(d, datasetId))

  const tx = db.transaction(names, 'readwrite')
  // abort() 後の tx.done の拒否は下で扱うので、未処理の拒否にしない。
  const done = tx.done.catch(() => undefined)
  // abort で拒否される個々のリクエストが未処理の拒否にならないよう、すべて控えておく。
  const pending: Promise<unknown>[] = []
  const track = <T>(p: Promise<T>): Promise<T> => {
    pending.push(p)
    return p
  }
  try {
    if (options.createDataset) await tx.objectStore('datasets').put(options.createDataset)
    for (const name of tables) {
      const store = tx.objectStore(name)
      const keys = await store.index('datasetId').getAllKeys(datasetId)
      await Promise.all(keys.map((k) => track(store.delete(k))))
    }
    await Promise.all([
      ...ships.map((r) => track(tx.objectStore('userShips').put(r))),
      ...tags.map((r) => track(tx.objectStore('tagManagement').put(r))),
    ])
    if (options.activate) {
      await tx.objectStore('meta').put({ key: META_ACTIVE_DATASET, value: datasetId })
    }
  } catch (e) {
    try {
      tx.abort()
    } catch {
      // すでに終了している
    }
    await Promise.allSettled(pending)
    await done
    throw e
  }
  await tx.done
  if (options.activate) activeDatasetId = datasetId
}

export async function getAllTagManagementForEvent(eventId: number): Promise<TagManagement[]> {
  const datasetId = await getActiveDatasetId()
  const db = await initDB()
  const records = await db.getAllFromIndex('tagManagement', 'datasetId_eventId', [
    datasetId,
    eventId,
  ])
  return records.map(toTag)
}

export async function getAllTagManagement(): Promise<TagManagement[]> {
  const datasetId = await getActiveDatasetId()
  const db = await initDB()
  return (await db.getAllFromIndex('tagManagement', 'datasetId', datasetId)).map(toTag)
}

export async function deleteTagManagement(
  eventId: number,
  orig: number,
  shipIndex: number,
): Promise<void> {
  const datasetId = await getActiveDatasetId()
  const db = await initDB()
  await db.delete('tagManagement', [datasetId, eventId, orig, shipIndex])
}
