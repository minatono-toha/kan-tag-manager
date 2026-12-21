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
            ? 'bg-surface font-medium z-10 -mt-[1px] border-t-surface pt-1 text-fg-strong'
            : 'bg-tab-idle-bg text-tab-idle-fg hover:bg-tab-idle-hover'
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

    <DatasetSwitchModal
      :visible="showSwitchModal"
      @close="showSwitchModal = false"
      @confirm="handleSwitchDataset"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, computed, nextTick } from 'vue'
import { useDatasetStore } from '@/stores/datasetStore'
import DatasetNameModal from './DatasetNameModal.vue'
import DatasetDeleteModal from './DatasetDeleteModal.vue'
import DatasetSwitchModal from './DatasetSwitchModal.vue'
import { formatTimestampName } from '@/utils/date'

interface Dataset {
  id: string
  name: string
  createdAt: number
}

const datasetStore = useDatasetStore()
const showNameModal = ref(false)
const newDatasetName = ref('')
const showDeleteModal = ref(false)
const showSwitchModal = ref(false)
const deleteTargetId = ref<string | null>(null)
const switchTargetId = ref<string | null>(null)

const editingDatasetId = ref<string | null>(null)
const editingName = ref('')
const editInputRefs = ref<Record<string, HTMLInputElement>>({})

// Guard to prevent multiple modals
const isAnyModalOpen = computed(() => showNameModal.value || showDeleteModal.value || showSwitchModal.value)

onMounted(() => {
   datasetStore.loadDatasets()
})

const switchDataset = (id: string) => {
  if (isAnyModalOpen.value) return
  if (id === datasetStore.activeDatasetId) return
  switchTargetId.value = id
  showSwitchModal.value = true
}

const handleSwitchDataset = async () => {
  if (switchTargetId.value) {
    await datasetStore.switchDataset(switchTargetId.value)
    showSwitchModal.value = false
    switchTargetId.value = null
    window.location.reload()
  }
}

const openAddModal = () => {
  if (isAnyModalOpen.value) return
  // 開いた時刻で作り直す(モーダルを開き直したら名前も今の時刻になる)
  newDatasetName.value = formatTimestampName()
  showNameModal.value = true
}

// Creating a new dataset automatically switches to it.
// We can reuse handleSwitchLogic or call store directly.
const handleCreateDataset = async (name: string) => {
  const id = await datasetStore.addDataset(name)
  showNameModal.value = false
  // Auto switch
  switchDataset(id)
}

const confirmDelete = (id: string) => {
  if (isAnyModalOpen.value) return
  deleteTargetId.value = id
  showDeleteModal.value = true
}

const handleDeleteDataset = async () => {
  if (deleteTargetId.value) {
    const reloadNeeded = await datasetStore.deleteDataset(deleteTargetId.value)
    showDeleteModal.value = false
    deleteTargetId.value = null
    if (reloadNeeded) window.location.reload()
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
