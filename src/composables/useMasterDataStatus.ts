import { ref, computed } from 'vue'

// マスタデータ(同梱データ)の読み込み状況。画面上部の案内表示に使う。
// Singleton State
const failedKeys = ref<string[]>([])
const dismissed = ref(false)

export const reportMasterFailure = (key: string) => {
  if (!failedKeys.value.includes(key)) failedKeys.value = [...failedKeys.value, key]
  dismissed.value = false
}

export function useMasterDataStatus() {
  const failed = computed(() => failedKeys.value.length > 0)
  const visible = computed(() => failed.value && !dismissed.value)
  const dismiss = () => {
    dismissed.value = true
  }
  return { failed, visible, dismiss, failedKeys }
}
