<template>
  <div
    class="dataset-tabs-container border-b flex items-center px-4 pb-1 select-none transition-colors duration-300 bg-tab-bar-bg border-tab-line"
  >
    <!-- Tabs List -->
    <div class="flex items-end overflow-x-auto w-full no-scrollbar">
      <div
        v-for="ds in datasetStore.datasets"
        :key="ds.id"
        class="tab-item px-3 py-0.5 -ml-px rounded-b-md text-sm cursor-pointer border-b border-l border-r relative group flex items-center justify-between gap-2 transition-all duration-200"
        :class="[
          'border-tab-line',
          ds.id === datasetStore.activeDatasetId
            ? 'bg-surface font-medium z-10 -mt-[1px] border-t-surface pt-1 text-fg'
            : 'bg-chip-bg text-tab-idle-fg hover:bg-chip-hover'
        ]"
        @click="switchDataset(ds.id)"
      >
        <span
          v-if="editingDatasetId !== ds.id"
          class="truncate max-w-[100px] flex-1 text-left"
          :title="ds.name"
          @dblclick.stop="startEditing(ds)"
        >
          {{ ds.name }}
        </span>
        <input
          v-else
          :ref="el => { if (el) editInputRefs[ds.id] = el as HTMLInputElement }"
          v-model="editingName"
          class="flex-1 min-w-0 px-1 py-0 text-sm border border-blue-400 rounded outline-none bg-surface text-gray-900"
          @keydown.enter="saveEdit"
          @keydown.esc="cancelEdit"
          @blur="cancelEdit"
          @click.stop
        />

        <!-- Delete Button (always visible if more than 1 dataset) -->
        <button
           v-if="datasetStore.datasets.length > 1"
           @click.stop="confirmDelete(ds.id)"
           class="flex-shrink-0 text-gray-400 hover:text-red-500 transition-colors rounded-full p-0.5 hover:bg-gray-200 bg-transparent"
           title="削除"
        >
           <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
        </button>
      </div>

      <!-- Add Button -->
      <button
        @click="openAddModal"
        class="ml-1 p-1 text-gray-400 hover:bg-gray-200 hover:text-gray-600 rounded-full"
        title="新規作成"
      >
         <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
        </svg>
      </button>
    </div>

    <DatasetNameModal
      :visible="showNameModal"
      :initial-name="newDatasetName"
      @close="showNameModal = false"
      @confirm="handleCreateDataset"
    />

    <DatasetDeleteModal
      :visible="showDeleteModal"
      @close="showDeleteModal = false"
      @confirm="handleDeleteDataset"
    />

    <BaseDialog
      :show="switchConfirmTargetId !== null"
      title="データセットの切り替え"
      message="データセットを切り替えると、表の絞り込みは解除されます。"
      confirmText="切り替える"
      cancelText="キャンセル"
      @confirm="handleConfirmSwitch"
      @cancel="switchConfirmTargetId = null"
    >
      <label class="filter-reset-suppress mt-3 flex items-center justify-center gap-2 text-sm text-fg-muted cursor-pointer">
        <input v-model="suppressChecked" type="checkbox" />
        今後表示しない
      </label>
    </BaseDialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, computed, nextTick } from 'vue'
import { useDatasetStore } from '@/stores/datasetStore'
import DatasetNameModal from './DatasetNameModal.vue'
import DatasetDeleteModal from './DatasetDeleteModal.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { useUiStore } from '@/stores/uiStore'
import { getPreference, setPreference } from '@/utils/indexedDB'
import { formatTimestampName } from '@/utils/date'

interface Dataset {
  id: string
  name: string
  createdAt: number
}

const datasetStore = useDatasetStore()
const ui = useUiStore()
const showNameModal = ref(false)
const newDatasetName = ref('')
const showDeleteModal = ref(false)
const deleteTargetId = ref<string | null>(null)

const editingDatasetId = ref<string | null>(null)
const editingName = ref('')
const editInputRefs = ref<Record<string, HTMLInputElement>>({})

// Guard to prevent multiple modals
const isAnyModalOpen = computed(
  () => showNameModal.value || showDeleteModal.value || switchConfirmTargetId.value !== null,
)

onMounted(() => {
   datasetStore.loadDatasets()
})

// 切替で表の絞り込みが解除されることの確認。絞り込み中のタブ切替のときだけ出す。
// 「今後表示しない」は IndexedDB の利用者設定に保存する(全データセット共通)。
const PREF_SUPPRESS_FILTER_RESET_NOTICE = 'suppressFilterResetNotice'
const switchConfirmTargetId = ref<string | null>(null)
const suppressChecked = ref(false)

const doSwitch = async (id: string) => {
  if (id === datasetStore.activeDatasetId) return
  try {
    await datasetStore.switchDataset(id)
  } catch (e) {
    console.error('Failed to switch dataset:', e)
  }
}

// タブを押すとその場で切り替わる(ページは再読み込みしない)。
const switchDataset = async (id: string) => {
  if (isAnyModalOpen.value) return
  if (id === datasetStore.activeDatasetId) return
  if (ui.tableFilterActive) {
    const suppressed = await getPreference<boolean>(PREF_SUPPRESS_FILTER_RESET_NOTICE).catch(() => false)
    if (!suppressed) {
      suppressChecked.value = false
      switchConfirmTargetId.value = id
      return
    }
  }
  await doSwitch(id)
}

const handleConfirmSwitch = async () => {
  const id = switchConfirmTargetId.value
  switchConfirmTargetId.value = null
  if (!id) return
  if (suppressChecked.value) {
    await setPreference(PREF_SUPPRESS_FILTER_RESET_NOTICE, true).catch((e) =>
      console.error('Failed to save preference:', e),
    )
  }
  await doSwitch(id)
}

const openAddModal = () => {
  if (isAnyModalOpen.value) return
  // 開いた時刻で作り直す(モーダルを開き直したら名前も今の時刻になる)
  newDatasetName.value = formatTimestampName()
  showNameModal.value = true
}

// 新規作成したデータセットには自動で切り替わる。
const handleCreateDataset = async (name: string) => {
  const id = await datasetStore.addDataset(name)
  showNameModal.value = false
  // 作成を決めた時点で切替は避けられないので、絞り込みの確認は出さない
  await doSwitch(id)
}

const confirmDelete = (id: string) => {
  if (isAnyModalOpen.value) return
  deleteTargetId.value = id
  showDeleteModal.value = true
}

const handleDeleteDataset = async () => {
  if (deleteTargetId.value) {
    // 使用中のデータセットを消した場合も、残りへの切替は datasetStore が済ませる(再読み込み不要)。
    await datasetStore.deleteDataset(deleteTargetId.value)
    showDeleteModal.value = false
    deleteTargetId.value = null
  }
}

const startEditing = (ds: Dataset) => {
  editingDatasetId.value = ds.id
  editingName.value = ds.name
  nextTick(() => {
    const input = editInputRefs.value[ds.id]
    if (input) {
      input.focus()
      input.select()
    }
  })
}

const saveEdit = async () => {
  const id = editingDatasetId.value
  if (!id) return
  const name = editingName.value.trim()
  editingDatasetId.value = null
  if (name && name !== datasetStore.datasets.find(d => d.id === id)?.name) {
    await datasetStore.renameDataset(id, name)
  }
}

const cancelEdit = () => {
  editingDatasetId.value = null
}
</script>

<style scoped>
.dataset-tabs-container {
  box-shadow: 0 -1px 3px rgba(0,0,0,0.05);
  z-index: 200;
}
.tab-item {
  transition: all 0.2s;
  white-space: nowrap;
  min-width: 100px;
  justify-content: center;
  align-self: flex-start;
}
.no-scrollbar::-webkit-scrollbar {
  display: none;
}
.no-scrollbar {
  -ms-overflow-style: none;
  scrollbar-width: none;
}
</style>
