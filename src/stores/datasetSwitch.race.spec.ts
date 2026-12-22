import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import type { TagManagement, UserShip } from '@/types/interfaces'

// 読み込み中にさらに切り替わったとき、古い読み込みの結果が新しい状態を上書きしないこと。
// 読み込みの完了順を自分で決めるため、indexedDB は差し替える。

const ship = (orig: number): UserShip => ({
  orig, shipIndex: 0, variantId: orig, lv: 99, st: [0, 0, 0, 0, 0, 0, 0], exp: [0, 0, 0], ex: 0, sp: [],
})
const tagRow = (tagId: number): TagManagement => ({
  eventId: 3, orig: 20, shipIndex: 0, assigned: true, preserve: false, targetStage: 'E-1', tagId, comment: '',
})

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void }
const deferred = <T>(): Deferred<T> => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

const shipLoads: Deferred<UserShip[]>[] = []
const tagLoads: Deferred<TagManagement[]>[] = []
vi.mock('@/utils/indexedDB', () => ({
  getAllUserShips: vi.fn(() => {
    const d = deferred<UserShip[]>()
    shipLoads.push(d)
    return d.promise
  }),
  getAllTagManagementForEvent: vi.fn(() => {
    const d = deferred<TagManagement[]>()
    tagLoads.push(d)
    return d.promise
  }),
  saveUserShip: vi.fn(async () => {}),
  deleteUserShip: vi.fn(async () => {}),
  saveTagManagement: vi.fn(async () => {}),
}))

import { useDatasetStore } from './datasetStore'
import { useOwnershipStore } from './ownershipStore'
import { useTagStore } from './tagStore'
import { useMasterStore } from './masterStore'
import { useUiStore } from './uiStore'

describe('データセット切替中の読み直しの競合', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    shipLoads.length = 0
    tagLoads.length = 0
  })

  it('所持データ: 先に始めた読み込みが後で終わっても、新しい読み込みの結果が残る', async () => {
    const datasets = useDatasetStore()
    const ownership = useOwnershipStore()
    datasets.datasetRevision++
    await nextTick()
    datasets.datasetRevision++
    await nextTick()
    expect(shipLoads).toHaveLength(2)
    shipLoads[1].resolve([ship(2), ship(3)])
    await vi.waitFor(() => expect(ownership.userShipMap.size).toBe(2))
    shipLoads[0].resolve([ship(1)])
    await new Promise((r) => setTimeout(r, 10))
    expect(Array.from(ownership.userShipMap.keys()).sort()).toEqual(['2_0', '3_0'])
    expect(ownership.getOwnershipCount(1)).toBe(0)
  })

  it('札データ: 先に始めた読み込みが後で終わっても、新しい読み込みの結果が残る', async () => {
    const master = useMasterStore()
    master.uniqueOrigs = [{ name: '雪風', bannerId: 20, orig: 20, spGroupId: 20, filterId: 1 }] as never
    useUiStore().selectedEventId = 3
    useUiStore().toggleFilter(1)
    const datasets = useDatasetStore()
    const tags = useTagStore()
    await nextTick()
    tagLoads.length = 0 // 艦一覧の変化で始まった読み込みは対象外

    datasets.datasetRevision++
    await nextTick()
    datasets.datasetRevision++
    await nextTick()
    // 所持データの入れ替えに伴う艦の行の更新でも読み込みが走るので、件数ではなく「最後に始めたもの」が残ることを見る
    expect(tagLoads.length).toBeGreaterThanOrEqual(2)
    const last = tagLoads[tagLoads.length - 1]
    last.resolve([tagRow(9)])
    await vi.waitFor(() => expect(tags.tagManagementData.get('20_0')?.tagId).toBe(9))
    for (const older of tagLoads.slice(0, -1)) older.resolve([tagRow(4)])
    await new Promise((r) => setTimeout(r, 10))
    expect(tags.tagManagementData.get('20_0')?.tagId).toBe(9)
  })

  it('保存中に切り替わった場合、旧データセットの着任は画面に反映されない', async () => {
    const datasets = useDatasetStore()
    const ownership = useOwnershipStore()
    const p = ownership.incrementShipCount(5)
    datasets.datasetRevision++
    await p
    expect(ownership.getOwnershipCount(5)).toBe(0)
  })
})
