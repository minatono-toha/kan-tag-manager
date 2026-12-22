import { ref, computed } from 'vue'
import { loadMaster } from '@/utils/masterData'
import { toJsDate } from '@/utils/date'
import type { QA } from '@/types/interfaces'

export function useQASheet() {
  const qas = ref<QA[]>([])
  const loading = ref(false)
  const searchQuery = ref('')
  const selectedCategory = ref<number | null>(null)

  const fetchQAs = async () => {
    // Only fetch if not already fetched or to refresh
    if (qas.value.length > 0 && !loading.value) return

    try {
      loading.value = true
      // 記載日の新しい順。描画用の key は qa_id(未設定ならシートの id 列 = 移行元の Firestore ドキュメントID)
      const time = (qa: QA) => toJsDate(qa.qa_createDate)?.getTime() ?? 0
      qas.value = ((await loadMaster('qasheet')) as (QA & { _id?: string })[])
        .map(({ _id, ...qa }) => ({ ...qa, id: String(qa.qa_id ?? _id) }))
        .sort((a, b) => time(b) - time(a))
    } catch (error) {
      console.error('Failed to fetch QAs:', error)
    } finally {
      loading.value = false
    }
  }

  const filteredQAs = computed(() => {
    return qas.value.filter((qa) => {
      const matchCategory = selectedCategory.value === null || qa.qa_category === selectedCategory.value
      const matchSearch =
        !searchQuery.value ||
        qa.qa_question.toLowerCase().includes(searchQuery.value.toLowerCase()) ||
        qa.qa_answer.toLowerCase().includes(searchQuery.value.toLowerCase())
      return matchCategory && matchSearch
    })
  })

  const setCategory = (category: number | null) => {
    selectedCategory.value = category
  }

  const setSearchQuery = (query: string) => {
    searchQuery.value = query
  }

  return {
    qas,
    loading,
    searchQuery,
    selectedCategory,
    fetchQAs,
    filteredQAs,
    setCategory,
    setSearchQuery,
  }
}
