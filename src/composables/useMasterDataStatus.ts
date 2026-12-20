import { ref, computed } from 'vue'

// マスタデータ(Firestore)の取得状況。画面上部の案内表示に使う。
// Singleton State
const staleKeys = ref<string[]>([])
const failedKeys = ref<string[]>([])
const dismissed = ref(false)

const addKey = (list: typeof staleKeys, key: string) => {
  if (!list.value.includes(key)) list.value = [...list.value, key]
  dismissed.value = false
}

export const reportMasterStale = (key: string) => addKey(staleKeys, key)
export const reportMasterFailure = (key: string) => addKey(failedKeys, key)

export function useMasterDataStatus() {
  const status = computed<'ok' | 'stale' | 'failed'>(() => {
    if (failedKeys.value.length > 0) return 'failed'
    if (staleKeys.value.length > 0) return 'stale'
    return 'ok'
  })
  const visible = computed(() => status.value !== 'ok' && !dismissed.value)
  const dismiss = () => {
    dismissed.value = true
  }
  return { status, visible, dismiss, staleKeys, failedKeys }
}
