import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope, nextTick, ref, type EffectScope } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useUiStore } from '@/stores/uiStore'

// イベント一覧・艦種一覧はテストごとに差し替えられるよう、モジュールを置き換える
const h = vi.hoisted(() => ({
  state: null as null | {
    events: { value: { eventId: number }[] }
    filters: { value: { id: number; label: string }[] }
    selectedFilterIds: { value: number[] }
  },
}))

vi.mock('@/composables/useEvents', () => ({
  useEvents: () => ({
    events: h.state!.events,
    fetchEvents: () => Promise.resolve(),
  }),
}))
vi.mock('@/composables/useShips', () => ({
  useShips: () => ({
    selectedFilterIds: h.state!.selectedFilterIds,
    filters: h.state!.filters,
  }),
}))

import { useUrlState } from './useUrlState'

const flush = async () => {
  await Promise.resolve()
  await nextTick()
}

describe('useUrlState', () => {
  let scope: EffectScope
  let pushSpy: ReturnType<typeof vi.spyOn>
  let replaceSpy: ReturnType<typeof vi.spyOn>

  const start = async (hash = '', search = '') => {
    window.history.replaceState(null, '', `/${search}${hash}`)
    pushSpy = vi.spyOn(window.history, 'pushState')
    replaceSpy = vi.spyOn(window.history, 'replaceState')
    scope = effectScope()
    scope.run(() => useUrlState())
    await flush()
    pushSpy.mockClear()
    replaceSpy.mockClear()
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    h.state = {
      events: ref([{ eventId: 58 }, { eventId: 59 }, { eventId: 60 }]),
      filters: ref([
        { id: 1, label: 'a' },
        { id: 2, label: 'b' },
        { id: 5, label: 'c' },
      ]),
      selectedFilterIds: ref<number[]>([]),
    } as never
  })

  afterEach(() => {
    scope.stop()
    vi.restoreAllMocks()
    window.history.replaceState(null, '', '/')
  })

  it('ハッシュ → 状態: イベントと艦種を初期値にする', async () => {
    await start('#event=59&types=2,5')
    expect(useUiStore().selectedEventId).toBe(59)
    expect(h.state!.selectedFilterIds.value).toEqual([2, 5])
    expect(window.location.hash).toBe('#event=59&types=2,5')
  })

  it('ハッシュが無ければ最新イベントを選び、履歴に積まず replace で書く', async () => {
    window.history.replaceState(null, '', '/')
    const push = vi.spyOn(window.history, 'pushState')
    await start('')
    expect(useUiStore().selectedEventId).toBe(60)
    expect(window.location.hash).toBe('#event=60')
    expect(push).not.toHaveBeenCalled()
  })

  it('存在しないイベント ID・艦種 ID は無視する', async () => {
    await start('#event=999&types=2,77,abc')
    expect(useUiStore().selectedEventId).toBe(60)
    expect(h.state!.selectedFilterIds.value).toEqual([2])
    expect(window.location.hash).toBe('#event=60&types=2')
  })

  it('状態 → ハッシュ: イベント変更は pushState、艦種変更は replaceState', async () => {
    await start('#event=59')
    useUiStore().selectedEventId = 58
    expect(pushSpy).toHaveBeenCalledTimes(1)
    expect(replaceSpy).not.toHaveBeenCalled()
    expect(window.location.hash).toBe('#event=58')

    h.state!.selectedFilterIds.value = [5, 1]
    await flush()
    expect(replaceSpy).toHaveBeenCalledTimes(1)
    expect(pushSpy).toHaveBeenCalledTimes(1)
    expect(window.location.hash).toBe('#event=58&types=1,5')

    // タブをトグル(push/splice)しても履歴は増えない
    h.state!.selectedFilterIds.value.push(2)
    expect(pushSpy).toHaveBeenCalledTimes(1)
    expect(window.location.hash).toBe('#event=58&types=1,2,5')
  })

  it('艦種を全部外したら types キーを消し、何も無ければ # も残さない', async () => {
    await start('#event=59&types=2')
    h.state!.selectedFilterIds.value = []
    expect(window.location.hash).toBe('#event=59')
    useUiStore().selectedEventId = null
    expect(window.location.hash).toBe('')
    expect(window.location.href.endsWith('#')).toBe(false)
  })

  it('popstate: ハッシュから状態を読み直し、書き戻さない(ループしない)', async () => {
    await start('#event=59&types=2')
    window.history.replaceState(null, '', '/#event=58&types=5')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(useUiStore().selectedEventId).toBe(58)
    expect(h.state!.selectedFilterIds.value).toEqual([5])
    expect(pushSpy).not.toHaveBeenCalled()
    // replaceSpy は上のテスト内の手動 replaceState の1回だけ
    expect(replaceSpy).toHaveBeenCalledTimes(1)
  })

  it('hashchange(手での書き換え)でも反映し、書き戻さない', async () => {
    await start('#event=59')
    window.history.replaceState(null, '', '/#event=58&types=1')
    replaceSpy.mockClear()
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    expect(useUiStore().selectedEventId).toBe(58)
    expect(h.state!.selectedFilterIds.value).toEqual([1])
    expect(pushSpy).not.toHaveBeenCalled()
    expect(replaceSpy).not.toHaveBeenCalled()
  })

  it('戻ったハッシュにイベントが無ければ最新を選ぶ', async () => {
    await start('#event=58')
    window.history.replaceState(null, '', '/')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(useUiStore().selectedEventId).toBe(60)
  })

  it('?qa=true などのクエリをハッシュ更新で消さない', async () => {
    await start('#event=59', '?qa=true')
    useUiStore().selectedEventId = 58
    expect(window.location.search).toBe('?qa=true')
    expect(window.location.hash).toBe('#event=58')
    h.state!.selectedFilterIds.value = [2]
    await flush()
    expect(window.location.search).toBe('?qa=true')
    expect(window.location.hash).toBe('#event=58&types=2')
  })

  it('破棄後は popstate に反応しない', async () => {
    await start('#event=59')
    scope.stop()
    window.history.replaceState(null, '', '/#event=58')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(useUiStore().selectedEventId).toBe(59)
  })
})
