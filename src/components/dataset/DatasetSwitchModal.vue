<template>
  <BaseShipModal
    :visible="visible"
    title="データセットの切り替え"
    @close="$emit('close')"
    @confirm="$emit('confirm')"
    confirm-text="切り替え"
  >
    <p
      class="text-sm mb-2 text-fg-soft"
    >
      データセットを切り替えますか？<br>
      ページがリロードされます。
    </p>

    <template #footer>
      <div class="flex justify-end gap-2">
        <button
          type="button"
          @click="$emit('close')"
          class="px-4 py-2 text-sm rounded-md transition-colors text-fg-soft hover:bg-ghost-hover"
        >
          キャンセル
        </button>
        <button
          type="button"
          @click="$emit('confirm')"
          class="px-4 py-2 text-sm text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors"
        >
          切り替え
        </button>
      </div>
    </template>
  </BaseShipModal>
</template>

<script setup lang="ts">
import BaseShipModal from '@/components/common/BaseShipModal.vue'

defineProps<{
  visible: boolean
}>()

defineEmits(['close', 'confirm'])

</script>
