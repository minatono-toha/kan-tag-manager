<template>
  <div class="tabs-container shadow-sm transition-colors duration-300">
    <div class="px-1 pt-[2px] text-sm font-bold text-fg-label">艦種選択ボタン</div>
    <div class="flex flex-wrap gap-0 px-1 pb-0 pt-[1px]">
      <!-- 全選択ボタン -->
      <button
        class="px-4 py-1 rounded-t-lg rounded-b-none text-sm font-medium transition-colors duration-200 border-r last:border-r-0 border-chip-line"
        :class="allSelectedClass"
        @click="$emit('toggle-all')"
      >
        全選択
      </button>

      <!-- フィルターボタン -->
      <button
        v-for="filter in filters"
        :key="filter.id"
        class="px-4 py-1 rounded-t-lg rounded-b-none text-sm font-medium transition-colors duration-200 border-r last:border-r-0 border-chip-line"
        :class="getFilterButtonClass(filter.id)"
        @click="$emit('toggle-filter', filter.id)"
      >
        {{ filter.label }}
      </button>

      <!-- 各表の絞り込みが効いているときだけ、最後の艦種ボタン(補助艦級)の隣に表示中の隻数を出す。
           「未所持艦を表示する/しない」だけの状態では出さない(絞り込みとは扱わないため)。 -->
      <span
        v-if="filterActive"
        class="self-center ml-3 text-xs whitespace-nowrap text-fg-subtle"
      >
        フィルタ中：{{ filteredCount }}隻
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  filters: { id: number; label: string }[]
  selectedFilterIds: number[]
  isAllSelected: boolean
  // 各表の絞り込みが効いているか(未所持艦の表示切替は含めない)と、そのときの表示行数。
  filterActive?: boolean
  filteredCount?: number
}>(), {
  filterActive: false,
  filteredCount: 0
})

defineEmits<{
  (e: 'toggle-filter', id: number): void
  (e: 'toggle-all'): void
}>()



// 非選択の艦種ボタン(色はトークン側でテーマごとに決まる)
const IDLE_CLASS = 'bg-chip-bg text-chip-fg hover:bg-chip-hover'

// "Select All" Button Class
const allSelectedClass = computed(() => {
  if (props.isAllSelected) {
    // Active: Blue (Consistent across themes for 'All')
    return 'bg-blue-600 text-white hover:bg-blue-700'
  } else {
    return IDLE_CLASS
  }
})

// Filter Button Class
const getFilterButtonClass = (id: number) => {
  const isSelected = props.selectedFilterIds.includes(id)

  if (isSelected) {
    // Active: Dark Gray (Lighter than before for contrast)
    return 'bg-gray-500 text-white hover:bg-gray-400'
  } else {
    return IDLE_CLASS
  }
}
</script>

<style scoped>
.tabs-container {
  position: sticky;
  top: 120px; /* イベント選択の高さ分下に配置 */
  z-index: 10;
}
</style>
