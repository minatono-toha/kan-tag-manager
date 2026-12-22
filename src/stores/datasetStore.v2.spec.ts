import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { Ship, TagManagement } from '@/types/interfaces'
import { useDatasetStore } from './datasetStore'
import {
  resetDBConnection,
  getAllUserShips,
  getAllTagManagement,
  saveUserShip,
  saveTagManagement,
  getActiveDatasetId,
} from '@/utils/indexedDB'
import { createV1Db, dumpDb } from '@/utils/legacyV1TestHelpers'

// 実物の IndexedDB(fake-indexeddb)で、データセットの作成・切替・削除・取り込み・書き出しを確認する。

const EVENT_ID = 3
const YUKIKAZE = { name: '雪風', bannerId: 20, orig: 20, spGroupId: 20, shipType: '駆逐艦' } as Ship
const SHIP = { orig: 20, shipIndex: 0, variantId: 20, lv: 99, st: [0, 0, 0, 0, 0, 0, 0], exp: [0, 0, 0], ex: 0, sp: [] }
const TAG: TagManagement = {
  eventId: EVENT_ID, orig: 20, shipIndex: 0, assigned: true, preserve: false, targetStage: 'E-1', tagId: 5, comment: '',
}
const FLEET = JSON.stringify([
  { id: 1, ship_id: 20, lv: 50, st: [0, 0, 0, 0, 0, 0, 0], exp: [0, 0, 0], area: 5, ex: 0, sp: [], ktm_assigned: true, ktm_stage: 'E-1' },
])
const importOptions = (mode: 'overwrite' | 'new', name = '取り込み') => ({
  fileContent: FLEET,
  newDatasetName: name,
  allShips: [YUKIKAZE],
  selectedEventId: EVENT_ID,
  tagMap: { 5: { tagId: 5, tagName: '札' } },
  stageTagMap: { 'E-1': [{ tagId: 5, tagName: '札' }] },
  stageOptions: ['E-1'],
  mode,
})

beforeEach(async () => {
  await resetDBConnection()
  globalThis.indexedDB = new IDBFactory()
  localStorage.clear()
  setActivePinia(createPinia())
})

afterEach(async () => {
  await resetDBConnection()
})

describe('datasetStore (v2 DB)', () => {
  it('初回起動で既定データセットが1つでき、使用中になる', async () => {
    const store = useDatasetStore()
    await store.loadDatasets()
    expect(store.datasets).toHaveLength(1)
    expect(store.activeDatasetId).toBe(store.datasets[0].id)
  })

  it('作成・切替・名前変更・削除ができ、データはデータセットごとに分かれる', async () => {
    const store = useDatasetStore()
    await store.loadDatasets()
    const first = store.activeDatasetId
    await saveUserShip(SHIP)
    await saveTagManagement(TAG)

    const second = await store.addDataset('2つ目')
    await store.switchDataset(second)
    expect(store.activeDatasetId).toBe(second)
    expect(await getAllUserShips()).toEqual([])
    await saveUserShip({ ...SHIP, lv: 10 })

    await store.renameDataset(second, '改名')
    const reloaded = useDatasetStore()
    await reloaded.loadDatasets()
    expect(reloaded.datasets.map((d) => d.name)).toContain('改名')
    expect(reloaded.activeDatasetId).toBe(second)

    // 使用中の削除: 残りに切り替わり、再読み込みが必要(true)。他のデータセットは残る。
    expect(await store.deleteDataset(second)).toBe(true)
    expect(store.datasets.map((d) => d.id)).toEqual([first])
    expect(await getActiveDatasetId()).toBe(first)
    expect((await getAllUserShips()).map((s) => s.lv)).toEqual([99])

    // 最後の1つは消せない
    expect(await store.deleteDataset(first)).toBe(false)
    expect(store.datasets).toHaveLength(1)
  })

  it('使用中でないデータセットの削除は再読み込み不要で、その行だけが消える', async () => {
    const store = useDatasetStore()
    await store.loadDatasets()
    const first = store.activeDatasetId
    const second = await store.addDataset('2つ目')
    await saveUserShip(SHIP)
    expect(await store.deleteDataset(second)).toBe(false)
    expect(store.activeDatasetId).toBe(first)
    expect(await getAllUserShips()).toHaveLength(1)
  })

  it('取り込み(新規/上書き)と書き出しが動く', async () => {
    const store = useDatasetStore()
    await store.loadDatasets()
    await saveUserShip({ ...SHIP, lv: 1 })
    const first = store.activeDatasetId

    await store.importDataset(importOptions('new', '新規取り込み'))
    expect(store.datasets.map((d) => d.name)).toContain('新規取り込み')
    expect(await getActiveDatasetId()).not.toBe(first)
    expect((await getAllUserShips()).map((s) => s.lv)).toEqual([50])
    expect(await getAllTagManagement()).toMatchObject([{ eventId: EVENT_ID, tagId: 5, targetStage: 'E-1' }])

    const exported = JSON.parse(await store.exportDataset([], EVENT_ID))
    expect(exported[0]).toMatchObject({ ship_id: 20, lv: 50, area: 5, ktm_stage: 'E-1' })

    // 元のデータセットは変わっていない
    await store.switchDataset(first)
    expect((await getAllUserShips()).map((s) => s.lv)).toEqual([1])

    // 上書き取り込みは使用中のデータセットだけを置き換える
    await store.importDataset(importOptions('overwrite'))
    expect((await getAllUserShips()).map((s) => s.lv)).toEqual([50])
    await store.switchDataset(store.datasets.find((d) => d.name === '新規取り込み')!.id)
    expect((await getAllUserShips()).map((s) => s.lv)).toEqual([50])
  })

  it('壊れた取り込みコードは DB に触れず、新規のデータセットも作らない', async () => {
    const store = useDatasetStore()
    await store.loadDatasets()
    await saveUserShip(SHIP)
    const bad = { ...importOptions('new'), fileContent: '[{"id":1}]' }
    await expect(store.importDataset(bad)).rejects.toThrow('必須の項目')
    await expect(store.importDataset({ ...bad, mode: 'overwrite' })).rejects.toThrow()
    expect(store.datasets).toHaveLength(1)
    expect(await getAllUserShips()).toHaveLength(1)
  })

  it('CSV 取り込み(新規)で艦が入り、v1 の DB はデータセット削除でも消えない', async () => {
    await createV1Db('KanTagManagerDB', { version: 7, userShips: [{ id: '20_0', ...SHIP }], tags: [] })
    localStorage.setItem('kan-tag-datasets', JSON.stringify([{ id: 'KanTagManagerDB', name: 'Default', createdAt: 1 }]))
    const v1Before = await dumpDb('KanTagManagerDB')

    const store = useDatasetStore()
    await store.loadDatasets()
    expect(store.datasets.map((d) => d.id)).toEqual(['KanTagManagerDB'])
    const result = await store.importShipCsv('雪風', 'new', [YUKIKAZE], 'CSV')
    expect(result?.success).toBe(1)
    expect(await getAllUserShips()).toHaveLength(1)

    // 移行したデータセットを削除しても v1 の DB と localStorage は残る
    await store.deleteDataset('KanTagManagerDB')
    expect(await dumpDb('KanTagManagerDB')).toEqual(v1Before)
    expect(localStorage.getItem('kan-tag-datasets')).toContain('KanTagManagerDB')
  })
})
