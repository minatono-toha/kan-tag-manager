import { ref, computed } from 'vue'
import { loadMaster } from '@/utils/masterData'
import type { EventInfo } from '@/types/interfaces'

// Singleton State
const events = ref<EventInfo[]>([])
const loading = ref(false)
const loaded = ref(false)
let inflight: Promise<void> | null = null

export function useEvents() {

  const fetchEvents = async (force = false) => {
    if (!force && loaded.value) return
    // 同時に呼ばれたら1回の読み込みにまとめる(呼んだ順に完了処理が走る)
    if (inflight) return inflight

    loading.value = true
    inflight = (async () => {
      try {
        events.value = (await loadMaster('eventinfo')) as EventInfo[]
        loaded.value = true
      } catch (error) {
        console.error('Failed to fetch events:', error)
        throw error
      } finally {
        loading.value = false
        inflight = null
      }
    })()
    return inflight
  }

  const sortedEvents = computed(() => {
    return [...events.value].sort((a, b) => b.eventId - a.eventId)
  })

  return {
    events,
    sortedEvents,
    loading,
    fetchEvents
  }
}
