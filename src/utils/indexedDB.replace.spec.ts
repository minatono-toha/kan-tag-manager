import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type { TagManagement, UserShip } from '@/types/interfaces'
import {
  resetDBConnection,
  replaceDatasetData,
  getActiveDatasetId,
  getAllUserShips,
  getAllTagManagement,
  saveUserShip,
  saveTagManagement,
  listDatasets,
} from './indexedDB'

const ship = (orig: number, lv = 99): UserShip => ({
  orig,
  shipIndex: 0,
  variantId: orig,
  lv,
  st: [0, 0, 0, 0, 0, 0, 0],
  exp: [0, 0, 0],
  ex: 0,
  sp: [],
})
const tag = (orig: number): TagManagement => ({
  eventId: 3,
  orig,
  shipIndex: 0,
  assigned: true,
  preserve: false,
  targetStage: 'E-1',
  tagId: 5,
  comment: '',
})

beforeEach(async () => {
  await resetDBConnection()
  globalThis.indexedDB = new IDBFactory()
})
afterEach(async () => {
  await resetDBConnection()
})

describe('replaceDatasetData', () => {
  it('既存の行を消して新しい行に置き換える', async () => {
    const id = await getActiveDatasetId()
    await saveUserShip(ship(1))
    await saveTagManagement(tag(1))
    await replaceDatasetData(id, { userShips: [ship(2)], tagManagement: [] }, [
      'userShips',
      'tagManagement',
    ])
    expect((await getAllUserShips()).map((s) => s.orig)).toEqual([2])
    expect(await getAllTagManagement()).toEqual([])
  })

  it('書き込み途中で失敗しても元のデータが残る(ロールバック)', async () => {
    const id = await getActiveDatasetId()
    await saveUserShip(ship(1))
    await saveTagManagement(tag(1))
    // orig が undefined だとキーが作れず put が例外になる(2件目で失敗)
    const broken = { ...ship(3), orig: undefined } as unknown as UserShip
    await expect(
      replaceDatasetData(id, { userShips: [ship(2), broken], tagManagement: [tag(2)] }, [
        'userShips',
        'tagManagement',
      ]),
    ).rejects.toThrow()
    expect((await getAllUserShips()).map((s) => s.orig)).toEqual([1])
    expect((await getAllTagManagement()).map((t) => t.orig)).toEqual([1])
  })

  it('新規データセット作成つきの書き込みが失敗すると、データセットも残らず使用中も変わらない', async () => {
    const original = await getActiveDatasetId()
    const before = await listDatasets()
    const broken = { ...ship(3), orig: undefined } as unknown as UserShip
    await expect(
      replaceDatasetData('ds_new', { userShips: [ship(2), broken] }, ['userShips'], {
        createDataset: { id: 'ds_new', name: '新規', createdAt: 1 },
        activate: true,
      }),
    ).rejects.toThrow()
    expect(await listDatasets()).toEqual(before)
    expect(await getActiveDatasetId()).toBe(original)
  })

  it('新規データセット作成つきの書き込みが成功すると使用中になる', async () => {
    await replaceDatasetData('ds_new', { userShips: [ship(2)] }, ['userShips'], {
      createDataset: { id: 'ds_new', name: '新規', createdAt: 1 },
      activate: true,
    })
    expect(await getActiveDatasetId()).toBe('ds_new')
    expect((await getAllUserShips()).map((s) => s.orig)).toEqual([2])
  })
})
