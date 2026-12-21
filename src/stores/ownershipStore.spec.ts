import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { UserShip } from '@/types/interfaces'

const db = new Map<string, UserShip>()
vi.mock('@/utils/indexedDB', () => ({
  saveUserShip: vi.fn(async (d: UserShip) => { db.set(`${d.orig}_${d.shipIndex}`, { ...d }) }),
  getAllUserShips: vi.fn(async () => Array.from(db.values())),
  deleteUserShip: vi.fn(async (orig: number, i: number) => { db.delete(`${orig}_${i}`) }),
}))

import { useOwnershipStore } from './ownershipStore'
import { useMasterStore } from './masterStore'

describe('ownershipStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    db.clear()
  })

  it('着任・退役で所持数と保存内容が増減し、上限(30)と下限(0)で止まる', async () => {
    const s = useOwnershipStore()
    await s.incrementShipCount(7)
    await s.incrementShipCount(7)
    expect(s.getOwnershipCount(7)).toBe(2)
    expect(db.size).toBe(2)
    await s.decrementShipCount(7)
    expect(s.getOwnershipCount(7)).toBe(1)
    expect(s.userShipMap.has('7_1')).toBe(false)
    await s.decrementShipCount(7)
    await s.decrementShipCount(7)
    expect(s.getOwnershipCount(7)).toBe(0)
    for (let i = 0; i < 31; i++) await s.incrementShipCount(8)
    expect(s.getOwnershipCount(8)).toBe(30)
  })

  it('更新のたびに Map を作り直す(v-memo / computed が変更を拾う)', async () => {
    const s = useOwnershipStore()
    await s.incrementShipCount(7)
    const before = s.userShipMap
    const beforeCount = s.ownershipCountMap
    await s.updateShipVariant(7, 0, 99)
    expect(s.userShipMap).not.toBe(before)
    expect(s.userShipMap.get('7_0')?.variantId).toBe(99)
    await s.incrementShipCount(7)
    expect(s.ownershipCountMap).not.toBe(beforeCount)
  })

  it('既定の変種は基本艦の bannerId。保存データは loadUserShips で読み戻せる', async () => {
    const master = useMasterStore()
    master.uniqueOrigs = [{ spGroupId: 7, bannerId: 123 }] as never
    const s = useOwnershipStore()
    await s.incrementShipCount(7)
    expect(s.userShipMap.get('7_0')?.variantId).toBe(123)
    setActivePinia(createPinia())
    const fresh = useOwnershipStore()
    await fresh.loadUserShips()
    expect(fresh.getOwnershipCount(7)).toBe(1)
  })
})
