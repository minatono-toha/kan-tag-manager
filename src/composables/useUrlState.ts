import { computed, onScopeDispose, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useUiStore } from '@/stores/uiStore'
import { useShips } from '@/composables/useShips'
import { useEvents } from '@/composables/useEvents'

// 選択中のイベントと艦種タブを URL のハッシュに載せる(共有リンク・ブラウザの「戻る」用)。
//   #event=60&types=2,5
// 既定値(イベント未選択・艦種未選択)のキーは書かず、何も無ければハッシュ自体を消す。
// ?qa=true などのクエリはそのまま保つ。App.vue から1回だけ呼ぶ。
const KEY_EVENT = 'event'
const KEY_TYPES = 'types'

const parseId = (s: string | null): number | null => (s !== null && /^\d+$/.test(s) ? Number(s) : null)

const readHash = () => {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const types = (params.get(KEY_TYPES) ?? '')
    .split(',')
    .map((s) => parseId(s.trim()))
    .filter((n): n is number => n !== null)
  return { event: parseId(params.get(KEY_EVENT)), types }
}

const buildHash = (eventId: number | null, typeIds: number[]) => {
  const params = new URLSearchParams()
  if (eventId) params.set(KEY_EVENT, String(eventId))
  if (typeIds.length > 0) params.set(KEY_TYPES, [...typeIds].sort((a, b) => a - b).join(','))
  // URLSearchParams は「,」を %2C にするが、読みやすさのため戻す
  return params.toString().replace(/%2C/g, ',')
}

export function useUrlState() {
  const { selectedEventId } = storeToRefs(useUiStore())
  const { selectedFilterIds, filters } = useShips()
  const { events, fetchEvents } = useEvents()

  // イベント一覧・艦種一覧が読み込まれて URL を検証できるまでは、ハッシュに書かない
  // (起動直後の空の状態でハッシュを消してしまわないため)。
  let eventsReady = false
  let filtersReady = false
  const isReady = () => eventsReady && filtersReady
  // ハッシュから状態を反映している間は、状態→ハッシュの書き込みを止める(ループ防止)
  let applying = false

  const latestEventId = () =>
    events.value.length > 0 ? Math.max(...events.value.map((e) => e.eventId)) : null

  const write = (mode: 'push' | 'replace') => {
    const hash = buildHash(selectedEventId.value, selectedFilterIds.value)
    if (hash === window.location.hash.replace(/^#/, '')) return
    const { pathname, search } = window.location
    const url = pathname + search + (hash ? `#${hash}` : '')
    if (mode === 'push') window.history.pushState(null, '', url)
    else window.history.replaceState(null, '', url)
  }

  const applyEventFromHash = () => {
    const { event } = readHash()
    const valid = event !== null && events.value.some((e) => e.eventId === event)
    // URL に無い・存在しないイベントは従来どおり最新を選ぶ
    const target = valid ? event : latestEventId()
    if (target !== null && selectedEventId.value !== target) selectedEventId.value = target
  }

  const applyTypesFromHash = () => {
    const known = new Set(filters.value.map((f) => f.id))
    const next = [...new Set(readHash().types)].filter((id) => known.has(id))
    const cur = [...selectedFilterIds.value].sort((a, b) => a - b).join(',')
    if ([...next].sort((a, b) => a - b).join(',') !== cur) selectedFilterIds.value = next
  }

  const applyFromHash = () => {
    applying = true
    try {
      if (eventsReady) applyEventFromHash()
      if (filtersReady) applyTypesFromHash()
    } finally {
      applying = false
    }
  }

  // --- 起動時: ハッシュ → 状態 ---
  // EventSelect の「最新を自動選択」より先にイベント一覧を読み、URL の指定を優先する。
  // (fetchEvents は同時呼び出しを1回にまとめるので、EventSelect 側の呼び出しより先に完了処理が走る)
  fetchEvents()
    .then(() => {
      eventsReady = true
      applyFromHash()
      if (isReady()) write('replace')
    })
    .catch(() => {
      // 失敗は画面上部の案内(useMasterDataStatus)で知らせる
    })

  watch(
    () => filters.value.length > 0,
    (loaded) => {
      if (!loaded || filtersReady) return
      filtersReady = true
      applyFromHash()
      if (isReady()) write('replace')
    },
    { immediate: true, flush: 'sync' },
  )

  // --- 状態 → ハッシュ ---
  // イベントの変更は履歴に積み(「戻る」で前のイベントへ)、艦種タブはタブごとに履歴を増やさない。
  // 初回の自動選択(null → 最新)は履歴に積まない。
  watch(
    selectedEventId,
    (next, prev) => {
      if (applying || !isReady()) return
      write(prev === null ? 'replace' : 'push')
    },
    { flush: 'sync' },
  )
  const typesKey = computed(() => selectedFilterIds.value.join(','))
  watch(
    typesKey,
    () => {
      if (applying || !isReady()) return
      write('replace')
    },
    { flush: 'sync' },
  )

  // --- 戻る・進む・手でのハッシュ書き換え: ハッシュ → 状態 ---
  const onNavigate = () => {
    if (isReady()) applyFromHash()
  }
  window.addEventListener('popstate', onNavigate)
  window.addEventListener('hashchange', onNavigate)
  onScopeDispose(() => {
    window.removeEventListener('popstate', onNavigate)
    window.removeEventListener('hashchange', onNavigate)
  })
}
