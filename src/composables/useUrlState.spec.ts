import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope, nextTick, type EffectScope } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useUiStore } from '@/stores/uiStore'
import { useMasterStore } from '@/stores/masterStore'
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
    // イベント一覧・艦種一覧は読み込み済みの状態にする(読み込み自体はスタブ)
    const master = useMasterStore()
    master.events = [{ eventId: 58 }, { eventId: 59 }, { eventId: 60 }] as never
    master.filters = [
      { id: 1, label: 'a' },
      { id: 2, label: 'b' },
      { id: 5, label: 'c' },
    ]
    vi.spyOn(master, 'fetchEvents').mockResolvedValue()
  })

  afterEach(() => {
    scope.stop()
    vi.restoreAllMocks()
    window.history.replaceState(null, '', '/')
  })

  it('ハッシュ → 状態: イベントと艦種を初期値にする', async () => {
    await start('#event=59&types=2,5')
    expect(useUiStore().selectedEventId).toBe(59)
    expect(useUiStore().selectedFilterIds).toEqual([2, 5])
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
    expect(useUiStore().selectedFilterIds).toEqual([2])
    expect(window.location.hash).toBe('#event=60&types=2')
  })

  it('状態 → ハッシュ: イベント変更は pushState、艦種変更は replaceState', async () => {
    await start('#event=59')
    useUiStore().selectedEventId = 58
    expect(pushSpy).toHaveBeenCalledTimes(1)
    expect(replaceSpy).not.toHaveBeenCalled()
    expect(window.location.hash).toBe('#event=58')

    useUiStore().selectedFilterIds = [5, 1]
    await flush()
    expect(replaceSpy).toHaveBeenCalledTimes(1)
    expect(pushSpy).toHaveBeenCalledTimes(1)
    expect(window.location.hash).toBe('#event=58&types=1,5')

    // タブをトグル(push/splice)しても履歴は増えない
    useUiStore().selectedFilterIds.push(2)
    expect(pushSpy).toHaveBeenCalledTimes(1)
    // 全艦種がそろったら types=all にまとめる
    expect(window.location.hash).toBe('#event=58&types=all')
  })

  it('types=all は全艦種の選択として読み、全選択は types=all で書く', async () => {
    await start('#event=59&types=all')
    expect([...useUiStore().selectedFilterIds].sort((a, b) => a - b)).toEqual([1, 2, 5])
    expect(window.location.hash).toBe('#event=59&types=all')

    // 1つ外すと ID の並びに戻る
    useUiStore().selectedFilterIds = [1, 5]
    expect(window.location.hash).toBe('#event=59&types=1,5')
  })

  it('従来の全 ID 列挙のリンクも読め、types=all に書き直す', async () => {
    await start('#event=59&types=1,2,5')
    expect([...useUiStore().selectedFilterIds].sort((a, b) => a - b)).toEqual([1, 2, 5])
    expect(window.location.hash).toBe('#event=59&types=all')
  })

  it('艦種を全部外したら types キーを消し、何も無ければ # も残さない', async () => {
    await start('#event=59&types=2')
    useUiStore().selectedFilterIds = []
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
    expect(useUiStore().selectedFilterIds).toEqual([5])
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
    expect(useUiStore().selectedFilterIds).toEqual([1])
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
    useUiStore().selectedFilterIds = [2]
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
