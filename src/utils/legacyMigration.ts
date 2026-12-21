import type { IDBPDatabase } from 'idb'
import {
  META_ACTIVE_DATASET,
  META_V1_MIGRATION,
  type DatasetRecord,
  type KanTagDB,
  type StoredTagManagement,
  type StoredUserShip,
} from './indexedDBSchema'

// ===== Ver.1.0 のデータの読み取りと v2 への移行 =====
//
// 厳守事項: v1 のデータベースと localStorage は「読むだけ」。
//  - indexedDB.open(name) は必ずバージョン指定なしで呼ぶ(既存 DB ならバージョンは上がらない)。
//  - 存在しない DB を開くと空 DB が作られてしまうため、databases() で存在を確認し、
//    databases() が無い環境では onupgradeneeded(=新規作成)が起きたらその場で abort して作成を取り消す。
//  - 使うのは transaction(..., 'readonly') と getAll と close だけ。put / delete / deleteDatabase は使わない。
//  - localStorage は getItem だけ。

const LEGACY_DATASETS_KEY = 'kan-tag-datasets'
const LEGACY_ACTIVE_DB_KEY = 'kan-tag-active-db'
const LEGACY_DEFAULT_DB = 'KanTagManagerDB'
const LEGACY_USER_SHIPS_STORE = 'userShips'
const LEGACY_TAG_STORE = 'tagManagement'

// 移行できず起動時に作る既定データセット(v1 に何も無い場合・移行失敗時)。
export const FALLBACK_DATASET_ID = 'default'

interface LegacyDatasetMeta {
  id: string // v1 では DB 名と同じ
  name: string
  createdAt: number
}

export interface LegacyDataset extends LegacyDatasetMeta {
  userShips: unknown[]
  tags: unknown[]
}

export interface LegacySnapshot {
  datasets: LegacyDataset[]
  activeId: string | null
}

const reqToPromise = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

// バージョン指定なしで既存 DB を開く。DB が存在しなかった場合は(作成を取り消して) null を返す。
function openExistingReadOnly(name: string): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    let wouldCreate = false
    const req = indexedDB.open(name)
    req.onupgradeneeded = () => {
      // 既存 DB ならバージョン指定なしで upgradeneeded は起きない。起きた=今まさに新規作成された。
      wouldCreate = true
      req.transaction?.abort()
    }
    req.onsuccess = () => {
      if (wouldCreate) {
        // 通常は到達しないが、念のため接続を閉じて「存在しない」扱いにする。
        req.result.close()
        resolve(null)
      } else {
        resolve(req.result)
      }
    }
    req.onerror = (event) => {
      event.preventDefault()
      if (wouldCreate) resolve(null)
      else reject(req.error)
    }
  })
}

async function listExistingDatabaseNames(): Promise<Set<string> | null> {
  if (typeof indexedDB.databases !== 'function') return null
  try {
    const list = await indexedDB.databases()
    return new Set(list.map((d) => d.name).filter((n): n is string => !!n))
  } catch (e) {
    console.warn('legacy migration: indexedDB.databases() failed, falling back to opening by name', e)
    return null
  }
}

async function readLegacyStores(
  name: string,
  existingNames: Set<string> | null,
): Promise<{ exists: boolean; userShips: unknown[]; tags: unknown[] }> {
  if (existingNames && !existingNames.has(name)) {
    return { exists: false, userShips: [], tags: [] }
  }
  const db = await openExistingReadOnly(name)
  if (!db) return { exists: false, userShips: [], tags: [] }
  try {
    const present = [LEGACY_USER_SHIPS_STORE, LEGACY_TAG_STORE].filter((s) =>
      db.objectStoreNames.contains(s),
    )
    if (present.length === 0) return { exists: true, userShips: [], tags: [] }
    const tx = db.transaction(present, 'readonly')
    const userShips = present.includes(LEGACY_USER_SHIPS_STORE)
      ? await reqToPromise(tx.objectStore(LEGACY_USER_SHIPS_STORE).getAll())
      : []
    const tags = present.includes(LEGACY_TAG_STORE)
      ? await reqToPromise(tx.objectStore(LEGACY_TAG_STORE).getAll())
      : []
    return { exists: true, userShips, tags }
  } finally {
    db.close()
  }
}

function parseLegacyDatasetList(): LegacyDatasetMeta[] {
  const stored = localStorage.getItem(LEGACY_DATASETS_KEY)
  if (!stored) return []
  try {
    const parsed: unknown = JSON.parse(stored)
    if (!Array.isArray(parsed)) return []
    const out: LegacyDatasetMeta[] = []
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue
      const r = item as Record<string, unknown>
      if (typeof r.id !== 'string' || !r.id) continue
      out.push({
        id: r.id,
        name: typeof r.name === 'string' && r.name ? r.name : r.id,
        createdAt: Number.isFinite(r.createdAt) ? (r.createdAt as number) : Date.now(),
      })
    }
    return out
  } catch (e) {
    console.error('legacy migration: v1 dataset list is not valid JSON, ignoring it', e)
    return []
  }
}

// v1 のデータセット一覧と各 DB の中身を読み取る(何も書き換えない)。
export async function readLegacySnapshot(): Promise<LegacySnapshot> {
  const listed = parseLegacyDatasetList()
  const activeKey = localStorage.getItem(LEGACY_ACTIVE_DB_KEY) || LEGACY_DEFAULT_DB
  const existingNames = await listExistingDatabaseNames()

  // v1 の loadDatasets と同じ補完: 一覧が空なら既定、使用中が一覧に無ければ Imported/Legacy。
  // 一覧に無いものは、DB が実在する場合だけ採用する(空のデータセットを増やさない)。
  const candidates: { meta: LegacyDatasetMeta; mustExist: boolean }[] = listed.map((meta) => ({
    meta,
    mustExist: false,
  }))
  if (listed.length === 0) {
    candidates.push({
      meta: { id: LEGACY_DEFAULT_DB, name: 'Default', createdAt: Date.now() },
      mustExist: true,
    })
  }
  if (!candidates.some((c) => c.meta.id === activeKey)) {
    candidates.push({
      meta: { id: activeKey, name: 'Imported/Legacy', createdAt: Date.now() },
      mustExist: true,
    })
  }

  const datasets: LegacyDataset[] = []
  for (const { meta, mustExist } of candidates) {
    const data = await readLegacyStores(meta.id, existingNames)
    if (mustExist && !data.exists) continue
    datasets.push({ ...meta, userShips: data.userShips, tags: data.tags })
  }
  return { datasets, activeId: datasets.some((d) => d.id === activeKey) ? activeKey : null }
}

// ===== 正規化(v1 の各スキーマ版の欠け・旧形式を吸収する) =====
// v1 の upgrade は DB_VERSION 7 未満で shipOwnership / shipVariant / externalMetadata を捨てるだけで、
// tagManagement は(あれば)そのまま使い続けていた。同じ扱いにするため、userShips が無い旧版 DB からは
// 艦の所持情報は移さず、tagManagement だけを移す。レコードの欠けた項目は既定値で補う。

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const numArray = (v: unknown, fallback: number[]): number[] =>
  Array.isArray(v) && v.every(isNum) ? (v as number[]) : fallback

export function normalizeLegacyUserShip(raw: unknown, datasetId: string): StoredUserShip | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!isNum(r.orig) || !isNum(r.shipIndex)) return null
  // 旧 id('${orig}_${shipIndex}')は v2 ではキーから導けるので持ち越さない。
  const rest = { ...r }
  delete rest.id
  return {
    ...rest,
    datasetId,
    ...(isNum(r.uniqueId) ? { uniqueId: r.uniqueId } : {}),
    orig: r.orig,
    shipIndex: r.shipIndex,
    variantId: isNum(r.variantId) ? r.variantId : r.orig,
    lv: isNum(r.lv) ? r.lv : 99,
    st: numArray(r.st, [0, 0, 0, 0, 0, 0, 0]),
    exp: numArray(r.exp, [0, 0, 0]),
    ex: isNum(r.ex) ? r.ex : 0,
    sp: numArray(r.sp, []),
  } as StoredUserShip
}

export function normalizeLegacyTag(raw: unknown, datasetId: string): StoredTagManagement | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!isNum(r.eventId) || !isNum(r.orig) || !isNum(r.shipIndex)) return null
  const rest = { ...r }
  delete rest.id
  return {
    ...rest,
    datasetId,
    eventId: r.eventId,
    orig: r.orig,
    shipIndex: r.shipIndex,
    assigned: Boolean(r.assigned),
    preserve: Boolean(r.preserve),
    targetStage: typeof r.targetStage === 'string' ? r.targetStage : '',
    tagId: isNum(r.tagId) ? r.tagId : 0,
    comment: typeof r.comment === 'string' ? r.comment : '',
  } as StoredTagManagement
}

// ===== 移行本体 =====

// v1 から v2 へコピーする。冪等: 完了記録(meta)があれば何もしない。
// 書き込みは 1 トランザクション。途中で失敗したら abort し、v2 側には何も残らず完了記録も付かない。
export async function migrateFromV1(db: IDBPDatabase<KanTagDB>): Promise<void> {
  if (await db.get('meta', META_V1_MIGRATION)) return

  // v1 の読み取りは v2 の書き込みトランザクションの外で全部済ませる(v1 には触れ続けない)。
  const snapshot = await readLegacySnapshot()

  const tx = db.transaction(['datasets', 'userShips', 'tagManagement', 'meta'], 'readwrite')
  try {
    // 別タブが先に移行を終えていたら何もしない(同じキーで上書きするだけなので衝突はしないが無駄を避ける)。
    if (await tx.objectStore('meta').get(META_V1_MIGRATION)) {
      await tx.done
      return
    }

    let skipped = 0
    // put の失敗はトランザクションの abort として tx.done に現れるので、個々の Promise は握りつぶす。
    const queue = (p: Promise<unknown>) => void p.catch(() => undefined)
    for (const ds of snapshot.datasets) {
      const record: DatasetRecord = {
        id: ds.id,
        name: ds.name,
        createdAt: ds.createdAt,
        migratedFrom: ds.id,
      }
      queue(tx.objectStore('datasets').put(record))
      for (const raw of ds.userShips) {
        const item = normalizeLegacyUserShip(raw, ds.id)
        if (item) queue(tx.objectStore('userShips').put(item))
        else skipped++
      }
      for (const raw of ds.tags) {
        const item = normalizeLegacyTag(raw, ds.id)
        if (item) queue(tx.objectStore('tagManagement').put(item))
        else skipped++
      }
    }
    if (skipped > 0) console.warn(`legacy migration: skipped ${skipped} malformed v1 records`)

    if (snapshot.datasets.length > 0) {
      // 移行失敗時に作った空の既定データセットが残っていれば片付け、使用中を v1 のものにする。
      const metaStore = tx.objectStore('meta')
      const current = (await metaStore.get(META_ACTIVE_DATASET))?.value
      const fallback = await tx.objectStore('datasets').get(FALLBACK_DATASET_ID)
      let fallbackRemoved = false
      if (fallback && !snapshot.datasets.some((d) => d.id === FALLBACK_DATASET_ID)) {
        const hasShips = await tx.objectStore('userShips').index('datasetId').count(FALLBACK_DATASET_ID)
        const hasTags = await tx.objectStore('tagManagement').index('datasetId').count(FALLBACK_DATASET_ID)
        if (hasShips === 0 && hasTags === 0) {
          await tx.objectStore('datasets').delete(FALLBACK_DATASET_ID)
          fallbackRemoved = true
        }
      }
      if (!current || fallbackRemoved || current === FALLBACK_DATASET_ID) {
        const active = snapshot.activeId ?? snapshot.datasets[0].id
        await metaStore.put({ key: META_ACTIVE_DATASET, value: active })
      }
    }

    await tx.objectStore('meta').put({
      key: META_V1_MIGRATION,
      value: {
        completedAt: Date.now(),
        datasetIds: snapshot.datasets.map((d) => d.id),
      },
    })
    await tx.done
  } catch (e) {
    try {
      tx.abort()
    } catch {
      // すでに終了している場合は何もしない
    }
    // tx.done の reject(AbortError)は握りつぶし、元のエラーを投げ直す。
    await tx.done.catch(() => undefined)
    throw e
  }
}
