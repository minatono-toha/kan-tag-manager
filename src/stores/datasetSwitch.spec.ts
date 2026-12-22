import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { setActivePinia, createPinia } from 'pinia'
import type { Ship, TagManagement } from '@/types/interfaces'
import { useDatasetStore } from './datasetStore'
import { useOwnershipStore } from './ownershipStore'
import { useMasterStore } from './masterStore'
import { useUiStore } from './uiStore'
import { useTagStore } from './tagStore'
import { resetDBConnection, getAllTagManagement } from '@/utils/indexedDB'

// 実物の IndexedDB(fake-indexeddb)と本物のストアで、データセットを再読み込みなしに切り替えたとき
// 所持データ・札データが入れ替わることを確認する。

const EVENT_ID = 3
const YUKIKAZE = { name: '雪風', bannerId: 20, orig: 20, spGroupId: 20, filterId: 1, shipType: '駆逐艦' } as Ship
const tag = (tagId: number): TagManagement => ({
  eventId: EVENT_ID, orig: 20, shipIndex: 0, assigned: true, preserve: false, targetStage: 'E-1', tagId, comment: '',
})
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

// 値の反映(watch → 非同期の読み込み)が落ち着くまで待つ
const settle = async () => {
  for (let i = 0; i < 20; i++) {
    await nextTick()
    await new Promise((r) => setTimeout(r, 5))
  }
}

const setup = async () => {
  const master = useMasterStore()
  master.uniqueOrigs = [YUKIKAZE] as never
  master.allShips = [YUKIKAZE] as never
  const ui = useUiStore()
  ui.selectedEventId = EVENT_ID
  ui.toggleFilter(1)
  const datasets = useDatasetStore()
  await datasets.loadDatasets()
  const ownership = useOwnershipStore()
  const tags = useTagStore()
  await ownership.loadUserShips()
  await settle()
  return { datasets, ownership, tags }
}

beforeEach(async () => {
  await resetDBConnection()
  globalThis.indexedDB = new IDBFactory()
  localStorage.clear()
  setActivePinia(createPinia())
})

afterEach(async () => {
  await resetDBConnection()
})

describe('データセットの切替(再読み込みなし)', () => {
  it('切替で所持データ・札データが新しいデータセットのものに入れ替わり、戻すと元に戻る', async () => {
    const { datasets, ownership, tags } = await setup()
    const first = datasets.activeDatasetId

    await ownership.incrementShipCount(20)
    await ownership.incrementShipCount(20)
    await tags.updateTagManagement(tag(5))
    await settle()

    const second = await datasets.addDataset('2つ目')
    await datasets.switchDataset(second)
    await settle()
    expect(ownership.getOwnershipCount(20)).toBe(0)
    expect(tags.tagManagementData.get('20_0')?.tagId).toBe(0)

    await ownership.incrementShipCount(20)
    await tags.updateTagManagement(tag(7))
    await settle()
    expect(ownership.getOwnershipCount(20)).toBe(1)

    await datasets.switchDataset(first)
    await settle()
    expect(ownership.getOwnershipCount(20)).toBe(2)
    expect(tags.tagManagementData.get('20_0')?.tagId).toBe(5)

    await datasets.switchDataset(second)
    await settle()
    expect(ownership.getOwnershipCount(20)).toBe(1)
    expect(tags.tagManagementData.get('20_0')?.tagId).toBe(7)
  })

  it('保存前(デバウンス中)の札の編集は、切替前のデータセットへ書き出される', async () => {
    const { datasets, tags } = await setup()
    const first = datasets.activeDatasetId
    const second = await datasets.addDataset('2つ目')

    await tags.updateTagManagement(tag(5))
    await datasets.switchDataset(second) // 保存の待ち時間(1秒)より前に切り替える
    await settle()
    expect(tags.tagManagementData.get('20_0')?.tagId).toBe(0)

    await datasets.switchDataset(first)
    await settle()
    expect(tags.tagManagementData.get('20_0')?.tagId).toBe(5)
    expect((await getAllTagManagement()).map((t) => t.tagId)).toEqual([5])
  })

  it('別々の艦への続けての編集は、どちらも保存される', async () => {
    const { datasets, tags } = await setup()
    const second = await datasets.addDataset('2つ目')
    await tags.updateTagManagement(tag(5))
    await tags.updateTagManagement({ ...tag(6), shipIndex: 1 })
    await datasets.switchDataset(second)
    await datasets.switchDataset(datasets.datasets[0].id)
    expect((await getAllTagManagement()).map((t) => t.tagId).sort()).toEqual([5, 6])
  })

  it('使用中のデータセットを削除すると、残りのデータセットの内容に入れ替わる', async () => {
    const { datasets, ownership } = await setup()
    const first = datasets.activeDatasetId
    await ownership.incrementShipCount(20)
    const second = await datasets.addDataset('2つ目')
    await datasets.switchDataset(second)
    await settle()
    await ownership.incrementShipCount(20)
    await ownership.incrementShipCount(20)
    await ownership.incrementShipCount(20)
    expect(ownership.getOwnershipCount(20)).toBe(3)

    expect(await datasets.deleteDataset(second)).toBe(true)
    await settle()
    expect(datasets.activeDatasetId).toBe(first)
    expect(ownership.getOwnershipCount(20)).toBe(1)
  })

  it('取り込み(新規・上書き)の直後に、所持データ・札データへ反映される', async () => {
    const { datasets, ownership, tags } = await setup()
    const first = datasets.activeDatasetId
    await ownership.incrementShipCount(20)
    await ownership.incrementShipCount(20)

    await datasets.importDataset(importOptions('new', '新規取り込み'))
    await settle()
    expect(datasets.activeDatasetId).not.toBe(first)
    expect(ownership.getOwnershipCount(20)).toBe(1)
    expect(ownership.userShipMap.get('20_0')?.lv).toBe(50)
    expect(tags.tagManagementData.get('20_0')?.tagId).toBe(5)

    await datasets.switchDataset(first)
    await settle()
    expect(ownership.getOwnershipCount(20)).toBe(2)
    expect(tags.tagManagementData.get('20_0')?.tagId).toBe(0)

    await datasets.importDataset(importOptions('overwrite'))
    await settle()
    expect(ownership.getOwnershipCount(20)).toBe(1)
    expect(tags.tagManagementData.get('20_0')?.tagId).toBe(5)
  })

  it('連打しても最後に押した切替が使用中として残る', async () => {
    const { datasets, ownership } = await setup()
    const first = datasets.activeDatasetId
    const second = await datasets.addDataset('2つ目')
    const third = await datasets.addDataset('3つ目')
    await ownership.incrementShipCount(20)
    await Promise.all([
      datasets.switchDataset(second),
      datasets.switchDataset(third),
      datasets.switchDataset(first),
    ])
    await settle()
    expect(datasets.activeDatasetId).toBe(first)
    expect(ownership.getOwnershipCount(20)).toBe(1)
  })
})
