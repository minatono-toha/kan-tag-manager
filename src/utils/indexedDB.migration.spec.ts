import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  initDB,
  resetDBConnection,
  listDatasets,
  getActiveDatasetId,
  setActiveDatasetId,
  getAllUserShips,
  getAllTagManagement,
  saveUserShip,
  saveTagManagement,
  deleteDatasetData,
  putDataset,
} from './indexedDB'
import { createV1Db, dumpDb, listDbs, snapshotLocalStorage } from './legacyV1TestHelpers'

const ship = (orig: number, shipIndex: number, p: Record<string, unknown> = {}) => ({
  id: `${orig}_${shipIndex}`,
  orig,
  shipIndex,
  variantId: orig,
  lv: 99,
  st: [0, 0, 0, 0, 0, 0, 0],
  exp: [0, 0, 0],
  ex: 0,
  sp: [],
  ...p,
})

const tag = (eventId: number, orig: number, shipIndex: number, p: Record<string, unknown> = {}) => ({
  id: `${eventId}_${orig}_${shipIndex}`,
  eventId,
  orig,
  shipIndex,
  assigned: true,
  preserve: false,
  targetStage: 'E-1',
  tagId: 3,
  comment: 'memo',
  ...p,
})

const V1_LIST = [
  { id: 'KanTagManagerDB', name: 'Default', createdAt: 1000 },
  { id: 'KanTagManagerDB_200', name: 'サブ', createdAt: 2000 },
  { id: 'KanTagManagerDB_old', name: '古い版', createdAt: 3000 },
]

async function setupV1() {
  await createV1Db('KanTagManagerDB', { version: 7, userShips: [ship(1, 0), ship(1, 1)], tags: [tag(5, 1, 0)] })
  await createV1Db('KanTagManagerDB_200', {
    version: 7,
    userShips: [ship(1, 0, { lv: 50, variantId: 77 }), ship(2, 0)],
    tags: [tag(5, 2, 0, { comment: 'sub' }), tag(6, 2, 0)],
  })
  // v4 相当: userShips が無く、旧ストア(shipOwnership 等)と、項目の欠けた tagManagement がある。
  await createV1Db('KanTagManagerDB_old', {
    version: 4,
    tags: [
      { id: '3_9_0', eventId: 3, orig: 9, shipIndex: 0, assigned: true, targetStage: 'E-2 (札)' },
      { id: 'broken', note: 'キーが無い壊れた行' },
    ],
    oldStores: { shipOwnership: [{ id: '9', orig: 9, count: 2 }], shipVariant: [] },
  })
  localStorage.setItem('kan-tag-datasets', JSON.stringify(V1_LIST))
  localStorage.setItem('kan-tag-active-db', 'KanTagManagerDB_200')
}

const v1Names = V1_LIST.map((d) => d.id)

beforeEach(async () => {
  await resetDBConnection()
  globalThis.indexedDB = new IDBFactory()
  localStorage.clear()
})

afterEach(async () => {
  vi.restoreAllMocks()
  await resetDBConnection()
})

describe('v1 からの移行', () => {
  it('複数の v1 DB(古い版を含む)を v2 にコピーし、使用中を引き継ぎ、v1 は何も変わらない', async () => {
    await setupV1()
    const dbsBefore = await listDbs()
    const dumpsBefore = await Promise.all(v1Names.map(dumpDb))
    const lsBefore = snapshotLocalStorage()

    await initDB()

    // v2 の内容
    const datasets = await listDatasets()
    expect(datasets.map((d) => [d.id, d.name, d.migratedFrom])).toEqual([
      ['KanTagManagerDB', 'Default', 'KanTagManagerDB'],
      ['KanTagManagerDB_200', 'サブ', 'KanTagManagerDB_200'],
      ['KanTagManagerDB_old', '古い版', 'KanTagManagerDB_old'],
    ])
    expect(await getActiveDatasetId()).toBe('KanTagManagerDB_200')

    const sub = await getAllUserShips()
    expect(sub).toHaveLength(2)
    expect(sub.find((s) => s.orig === 1)).toMatchObject({ lv: 50, variantId: 77 })
    expect(sub.every((s) => !('datasetId' in s) && !('id' in s))).toBe(true)
    expect((await getAllTagManagement()).map((t) => t.eventId).sort()).toEqual([5, 6])

    await setActiveDatasetId('KanTagManagerDB')
    expect(await getAllUserShips()).toHaveLength(2)
    expect(await getAllTagManagement()).toEqual([
      { eventId: 5, orig: 1, shipIndex: 0, assigned: true, preserve: false, targetStage: 'E-1', tagId: 3, comment: 'memo' },
    ])

    // 古い版: 欠けた項目は既定値で補い、キーの無い壊れた行と旧ストアは持ち越さない。
    await setActiveDatasetId('KanTagManagerDB_old')
    expect(await getAllUserShips()).toEqual([])
    expect(await getAllTagManagement()).toEqual([
      { eventId: 3, orig: 9, shipIndex: 0, assigned: true, preserve: false, targetStage: 'E-2 (札)', tagId: 0, comment: '' },
    ])

    // v1 は何も変わらない(内容・バージョン・インデックス・localStorage・DB の一覧)
    expect(await Promise.all(v1Names.map(dumpDb))).toEqual(dumpsBefore)
    expect(dumpsBefore[2].version).toBe(4)
    expect(snapshotLocalStorage()).toEqual(lsBefore)
    const dbsAfter = await listDbs()
    expect(dbsAfter).toEqual(
      [...dbsBefore, { name: 'KanTagManager-v2', version: 1 }].sort((a, b) => a.name.localeCompare(b.name)),
    )
  })

  it('2回目の起動では再移行しない(v2 で消したデータセットが復活しない)', async () => {
    await setupV1()
    await initDB()
    await deleteDatasetData('KanTagManagerDB_old')
    await saveUserShip(ship(1, 5))

    await resetDBConnection()
    await initDB()
    expect((await listDatasets()).map((d) => d.id)).toEqual(['KanTagManagerDB', 'KanTagManagerDB_200'])
    // 使用中(_200)は v1 の 2 隻 + v2 で足した 1 隻。再移行で上書きされない。
    expect((await getAllUserShips()).map((s) => s.shipIndex).sort()).toEqual([0, 0, 5])
  })

  it('途中で失敗したら完了記録も v2 のデータも残らず、再実行で正しく移る', async () => {
    await setupV1()
    const dumpsBefore = await Promise.all(v1Names.map(dumpDb))

    const realPut = IDBObjectStore.prototype.put
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['put']>
    ) {
      if (this.name === 'tagManagement') throw new Error('disk full')
      return realPut.apply(this, args)
    })
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const db = await initDB()
    expect(errorLog).toHaveBeenCalled()
    expect(await db.get('meta', 'migrationFromV1')).toBeUndefined()
    expect(await db.count('userShips')).toBe(0)
    expect(await db.count('tagManagement')).toBe(0)
    // アプリは既定データセットで起動を続ける
    expect((await listDatasets()).map((d) => d.id)).toEqual(['default'])
    expect(await getActiveDatasetId()).toBe('default')

    spy.mockRestore()
    errorLog.mockRestore()
    await resetDBConnection()
    await initDB()

    // 空だった失敗時の既定データセットは片付き、v1 の使用中が使用中になる。
    expect((await listDatasets()).map((d) => d.id)).toEqual(v1Names)
    expect(await getActiveDatasetId()).toBe('KanTagManagerDB_200')
    expect(await getAllUserShips()).toHaveLength(2)
    expect(await getAllTagManagement()).toHaveLength(2)
    expect(await Promise.all(v1Names.map(dumpDb))).toEqual(dumpsBefore)
  })

  it('失敗中に既定データセットへ書いたデータは、再移行後も消えない', async () => {
    await setupV1()
    const realPut = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['put']>
    ) {
      if (this.name === 'tagManagement' && (args[0] as { datasetId?: string }).datasetId !== 'default') {
        throw new Error('disk full')
      }
      return realPut.apply(this, args)
    })
    vi.spyOn(console, 'error').mockImplementation(() => undefined)

    await initDB()
    await saveTagManagement({
      eventId: 1, orig: 1, shipIndex: 0, assigned: false, preserve: false, targetStage: '', tagId: 0, comment: 'keep',
    })
    vi.restoreAllMocks()
    await resetDBConnection()
    await initDB()

    const ids = (await listDatasets()).map((d) => d.id)
    expect(ids).toContain('default')
    await setActiveDatasetId('default')
    expect((await getAllTagManagement()).map((t) => t.comment)).toEqual(['keep'])
  })

  it('v1 にデータが無ければ既定データセットを1つ作り、v1 の DB を作らない', async () => {
    await initDB()
    const datasets = await listDatasets()
    expect(datasets).toHaveLength(1)
    expect(datasets[0].name).toBe('Default')
    expect(await getActiveDatasetId()).toBe(datasets[0].id)
    expect(await listDbs()).toEqual([{ name: 'KanTagManager-v2', version: 1 }])
    expect(localStorage.length).toBe(0)

    // 2回目も増えない
    await resetDBConnection()
    await initDB()
    expect(await listDatasets()).toHaveLength(1)
  })

  it('databases() が無い環境でも、無い DB を作らず・v1 を変えずに移行できる', async () => {
    await createV1Db('KanTagManagerDB', { version: 7, userShips: [ship(1, 0)], tags: [] })
    localStorage.setItem(
      'kan-tag-datasets',
      JSON.stringify([
        { id: 'KanTagManagerDB', name: 'Default', createdAt: 1 },
        { id: 'KanTagManagerDB_ghost', name: '実体なし', createdAt: 2 },
      ]),
    )
    const v1Before = await dumpDb('KanTagManagerDB')
    const lsBefore = snapshotLocalStorage()
    const realFactory = globalThis.indexedDB
    // databases だけが無いファクトリを装う
    const noDatabases = new Proxy(realFactory, {
      get(target, prop) {
        if (prop === 'databases') return undefined
        const v = Reflect.get(target, prop, target)
        return typeof v === 'function' ? v.bind(target) : v
      },
    })
    globalThis.indexedDB = noDatabases

    await initDB()

    globalThis.indexedDB = realFactory
    expect((await listDatasets()).map((d) => d.id)).toEqual(['KanTagManagerDB', 'KanTagManagerDB_ghost'])
    expect((await listDbs()).map((d) => d.name)).toEqual(['KanTagManager-v2', 'KanTagManagerDB'])
    expect(await dumpDb('KanTagManagerDB')).toEqual(v1Before)
    expect(snapshotLocalStorage()).toEqual(lsBefore)
  })

  it('v1 の一覧が壊れていても起動できる', async () => {
    localStorage.setItem('kan-tag-datasets', '{broken')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await initDB()
    expect(await listDatasets()).toHaveLength(1)
  })

  it('v1 の一覧に無い使用中の DB も Imported/Legacy として移す', async () => {
    await createV1Db('KanTagManagerDB_x', { version: 7, userShips: [ship(1, 0)] })
    localStorage.setItem('kan-tag-active-db', 'KanTagManagerDB_x')
    await initDB()
    expect(await listDatasets()).toMatchObject([{ id: 'KanTagManagerDB_x', name: 'Imported/Legacy' }])
    expect(await getActiveDatasetId()).toBe('KanTagManagerDB_x')
    expect(await getAllUserShips()).toHaveLength(1)
  })
})

describe('v2 のデータセット分離', () => {
  it('データセットごとに艦・札が分かれ、削除は該当行だけを消す', async () => {
    await initDB()
    const first = await getActiveDatasetId()
    await putDataset({ id: 'second', name: '2つ目', createdAt: Date.now() + 1 })

    const base = { eventId: 1, orig: 1, shipIndex: 0, assigned: false, preserve: false, targetStage: '', tagId: 0, comment: '' }
    const sh = { orig: 1, shipIndex: 0, variantId: 1, lv: 1, st: [], exp: [], ex: 0, sp: [] }
    await saveUserShip(sh)
    await saveTagManagement({ ...base, comment: 'first' })
    await setActiveDatasetId('second')
    expect(await getAllUserShips()).toEqual([])
    await saveUserShip({ ...sh, lv: 2 })
    await saveTagManagement({ ...base, comment: 'second' })

    await deleteDatasetData('second')
    expect((await listDatasets()).map((d) => d.id)).toEqual([first])
    await setActiveDatasetId(first)
    expect((await getAllTagManagement()).map((t) => t.comment)).toEqual(['first'])
    expect((await getAllUserShips()).map((s) => s.lv)).toEqual([1])
    await expect(setActiveDatasetId('second')).rejects.toThrow()
  })
})
