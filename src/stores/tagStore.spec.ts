import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/utils/indexedDB', () => ({
  saveTagManagement: vi.fn(async () => {}),
  getAllTagManagementForEvent: vi.fn(async () => []),
}))

import { useTagStore } from './tagStore'

describe('tagStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('初期状態は空で、updateTagManagement で即座に反映される', async () => {
    const store = useTagStore()
    expect(store.tagManagementData.size).toBe(0)
    expect(store.stageOptions).toEqual([])
    await store.updateTagManagement({
      eventId: 1, orig: 10, shipIndex: 0, assigned: true,
      preserve: false, targetStage: 'E-1', tagId: 3, comment: '',
    })
    expect(store.tagManagementData.get('10_0')?.tagId).toBe(3)
  })
})
