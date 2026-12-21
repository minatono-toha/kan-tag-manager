import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const h = vi.hoisted(() => ({ loadMaster: vi.fn() }))
vi.mock('@/utils/masterData', () => ({ loadMaster: h.loadMaster }))

import { useMasterStore } from './masterStore'

const ship = (over: Record<string, unknown>) => ({
  name: 'x', bannerId: 1, orig: 1, filterId: 1, libraryId: 1, updateLevel: 0, ...over,
})

describe('masterStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    h.loadMaster.mockReset()
  })

  it('艦を読み込み、spGroupId の既定値・bannerId 索引・基本艦の代表を作る', async () => {
    h.loadMaster.mockResolvedValue([
      ship({ name: 'A', bannerId: 1, orig: 10, updateLevel: 1 }),
      ship({ name: 'A改', bannerId: 2, orig: 10, updateLevel: 2 }),
      ship({ name: 'B', bannerId: 3, orig: 20, spGroupId: 21 }),
    ])
    const s = useMasterStore()
    await s.fetchShips()
    expect(s.allShips.map((x) => x.spGroupId)).toEqual([10, 10, 21])
    expect(s.shipByBannerId.get(3)?.name).toBe('B')
    expect(s.uniqueOrigs.map((x) => x.name).sort()).toEqual(['A', 'B'])
    // 読み込み済みなら再読み込みしない。force なら読む
    await s.fetchShips()
    expect(h.loadMaster).toHaveBeenCalledTimes(1)
    await s.fetchShips(true)
    expect(h.loadMaster).toHaveBeenCalledTimes(2)
  })

  it('艦種フィルタは id 昇順で、数値にならないものを除く', async () => {
    h.loadMaster.mockResolvedValue([
      { filterId: '5', filtertype_jp: 'c' },
      { filterId: 'x', filtertype_jp: 'bad' },
      { filterId: '2', filtertype_jp: 'b' },
    ])
    const s = useMasterStore()
    await s.fetchFilters()
    expect(s.filters).toEqual([{ id: 2, label: 'b' }, { id: 5, label: 'c' }])
  })

  it('イベントの同時呼び出しは1回にまとめ、新しい順に並べる', async () => {
    h.loadMaster.mockResolvedValue([{ eventId: 1 }, { eventId: 3 }, { eventId: 2 }])
    const s = useMasterStore()
    const p = Promise.all([s.fetchEvents(), s.fetchEvents()])
    expect(s.eventsLoading).toBe(true)
    await p
    expect(h.loadMaster).toHaveBeenCalledTimes(1)
    expect(s.eventsLoading).toBe(false)
    expect(s.sortedEvents.map((e) => e.eventId)).toEqual([3, 2, 1])
  })

  it('イベントの読み込みに失敗したら投げ直し、loading を戻して再試行できる', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    h.loadMaster.mockRejectedValueOnce(new Error('boom'))
    const s = useMasterStore()
    await expect(s.fetchEvents()).rejects.toThrow('boom')
    expect(s.eventsLoading).toBe(false)
    h.loadMaster.mockResolvedValue([{ eventId: 1 }])
    await s.fetchEvents()
    expect(s.events).toHaveLength(1)
  })
})
