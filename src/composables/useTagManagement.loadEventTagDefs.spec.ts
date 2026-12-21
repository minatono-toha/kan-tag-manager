import { describe, it, expect, vi, beforeEach } from 'vitest'
import { loadEventTagDefs } from './useTagManagement'
import { GIMMICK_STAGE } from '@/utils/gimmickTags'

type Doc = Record<string, unknown>
let tags: Doc[] = []
let eventmap: Doc[] = []

vi.mock('@/utils/masterData', () => ({
  loadEventMaster: async (name: string) => (name === 'tags' ? tags : eventmap),
}))

const map = (stage: string, ids: number[]): Doc => ({
  stage,
  tagId1: ids[0] ?? 0,
  tagId2: ids[1] ?? 0,
  tagId3: ids[2] ?? 0,
  tagId4: ids[3] ?? 0,
})

beforeEach(() => {
  tags = [
    { tagId: 1, tagName: 'A', tagColor: '#111' },
    { tagId: 2, tagName: 'B', tagColor: '#222' },
    { tagId: 0, tagName: 'zero', tagColor: '#000' },
  ]
  eventmap = []
})

describe('loadEventTagDefs', () => {
  it('tagId 0 は札として扱わない', async () => {
    const r = await loadEventTagDefs(1)
    expect(Object.keys(r.tagMap).sort()).toEqual(['1', '2'])
  })

  it('全札が海域に使われていればギミック用は作らない', async () => {
    eventmap = [map('E-1-1', [1]), map('E-1-2', [2])]
    const r = await loadEventTagDefs(1)
    expect(r.stageTagMap[GIMMICK_STAGE]).toBeUndefined()
    expect(r.stageTagMap['E-1-1'].map((t) => t.tagId)).toEqual([1])
  })

  it('どの海域にも出ない札はギミック用に入る', async () => {
    eventmap = [map('E-1-1', [1])]
    const r = await loadEventTagDefs(1)
    expect(r.stageTagMap[GIMMICK_STAGE].map((t) => t.tagId)).toEqual([2])
    // stageOptions にギミック用は含めない
    expect(r.stageOptions).toEqual(['E-1-1'])
  })

  it('同一海域内の tagId の重複と未登録札・0 を除く', async () => {
    eventmap = [map('E-1-1', [1, 1, 99, 2])]
    const r = await loadEventTagDefs(1)
    expect(r.stageTagMap['E-1-1'].map((t) => t.tagId)).toEqual([1, 2])
  })

  it('stageOptions は海域の数値順で重複しない', async () => {
    eventmap = [
      map('E-2-1', [1]),
      map('E-10-1', [1]),
      map('E-1-2', [1]),
      map('E-1-1', [1]),
      map('E-1-2', [2]),
    ]
    const r = await loadEventTagDefs(1)
    expect(r.stageOptions).toEqual(['E-1-1', 'E-1-2', 'E-2-1', 'E-10-1'])
  })
})
