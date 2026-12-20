<template>
  <div v-if="modalVisible" class="modal-overlay" @click.self="closeModal">
    <div class="modal-content">
      <div class="mb-4 text-left">
        <div
          v-if="isUnowned"
          class="bg-red-500/60 text-white text-xs font-bold px-2 py-1 rounded shadow-md mb-2 w-fit"
        >
          未着任
        </div>
        <div
          v-else
          class="bg-blue-500/60 text-white text-xs font-bold px-2 py-1 rounded shadow-md mb-2 w-fit"
        >
          着任済({{ modalShipIndex + 1 }}隻目)
        </div>
        <div
          v-if="hasSpGroupSplit"
          class="text-xs mb-2"
          :class="theme !== 'light' ? 'text-gray-400' : 'text-gray-500'"
        >
          {{ SP_GROUP_SPLIT_NOTE }}
        </div>
        <span
          @click="showOnlySelected = !showOnlySelected"
          class="cursor-pointer text-sm text-blue-600 hover:underline select-none"
        >
          {{ showOnlySelected ? 'すべての改装段階を表示' : '選択された改装段階を表示' }}
        </span>
      </div>

      <!-- 艦船ごとの詳細情報を表示 -->
      <ul class="ship-list">
        <li
          v-for="ship in displayShips"
          :key="ship.bannerId"
          class="ship-item cursor-pointer"
          :class="[
            shipItemClass,
            {
              'selected-variant': ship.bannerId === currentVariantId,
              'opacity-50 cursor-not-allowed': isDisplayShipDisabled(ship)
            }
          ]"
          @click="handleShipItemClick(ship, $event)"
          @mouseenter="handleShipItemMouseEnter($event, ship)"
          @mouseleave="hideTooltip"
        >
          <div class="ship-item-main">
            <a
              v-if="safeWikiUrl(ship.wiki_url)"
              :href="safeWikiUrl(ship.wiki_url)"
              target="_blank"
              rel="noopener noreferrer"
              class="ship-banner-link"
              @click="handleBannerClick($event, ship)"
            >
              <div class="ship-banner">
                <ShipCard
                  :ship="ship"
                  :showBanner="true"
                  @select="() => {}"
                  @openCard="handleCardOpen"
                />
              </div>
            </a>
            <div v-else class="ship-banner">
              <ShipCard
                :ship="ship"
                :showBanner="true"
                @select="() => {}"
                @openCard="openCardModal"
              />
            </div>
            <div class="ship-info">
              <p>
                <strong>艦名:</strong>
                <a
                  v-if="safeWikiUrl(ship.wiki_url)"
                  :href="safeWikiUrl(ship.wiki_url)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="wiki-link"
                >
                  {{ ship.name }}
                </a>
                <span v-else>{{ ship.name }}</span>
              </p>
              <p><strong>艦型・艦番:</strong> {{ ship.class }} {{ ship.shipType }}</p>
              <p class="flex items-center gap-1">
                <strong>国籍:</strong>
                <img
                  v-if="nationalityFlagSrc(ship.nationality)"
                  :src="nationalityFlagSrc(ship.nationality)"
                  :alt="ship.nationality"
                  class="w-4 h-3 flex-none border border-gray-300"
                />
                {{ nationalityName(ship.nationality) }}
              </p>
              <p><strong>速力:</strong> {{ ship.speed }}</p>
              <p><strong>改造段階:</strong> {{ ship.updateLevel ?? '未設定' }}</p>
              <p><strong>対地:</strong> {{ groundAtkLabel(ship) }}</p>
            </div>
          </div>
          <!-- 実装日は参考情報のため、バナーの左端に揃えて控えめな色で表示する -->
          <p class="ship-added-at text-xs text-gray-500">
            実装日: {{ ship.addSummaryJP || '未設定' }}
          </p>
        </li>
      </ul>

      <!-- Tag Management Section -->
      <div v-if="selectedEventId && filteredShips.length > 0" class="mt-4">
        <ModalTagManagement
          :ship="filteredShips[0]"
          :shipIndex="modalShipIndex"
          :selectedEventId="selectedEventId"
          :tagManagementData="tagManagementData"
          :stageOptions="stageOptions"
          :stageTagMap="stageTagMap"
          :tagMap="tagMap"
          :updateTagManagement="updateTagManagement"
          :arriveShip="arriveShip"
          :isUnowned="isUnowned"
        />
      </div>

      <button @click="closeModal">閉じる</button>
    </div>

    <!-- 子モーダル -->
    <div v-if="cardModalVisible" class="card-modal-overlay" @click.self="closeCardModal">
      <div class="card-modal-content">
        <img :src="`${baseUrl}img/ship/card/${cardBannerId}.png`" alt="カード画像" />
      </div>
    </div>

    <!-- Custom Tooltip UI (title 属性のOS標準ディレイを避け、即時表示するため) -->
    <Teleport to="body">
      <div
        v-if="tooltipState.show"
        class="fixed z-[9999] px-2 py-1 bg-gray-800 text-white text-xs rounded shadow-lg pointer-events-none whitespace-nowrap -translate-x-1/2 -translate-y-full mb-2 border border-gray-600"
        :style="{ top: tooltipState.y + 'px', left: tooltipState.x + 'px' }"
      >
        {{ tooltipState.content }}
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, computed, onMounted, onUnmounted } from 'vue'
import type { Ship, TagManagement } from '@/types/interfaces'
import ShipCard from './ShipCard.vue'
import ModalTagManagement from './ModalTagManagement.vue'
import { isVariantDisabled } from '@/components/attack/SPAttackException'
import { useTheme } from '@/composables/useTheme'
import { useTooltip } from '@/composables/useTooltip'
import { SP_GROUP_SPLIT_NOTE } from '@/utils/shipSort'
import { nationalityFlagSrc } from '@/constants/nationalityFlags'
import { nationalityName } from '@/constants/nationalityNames'
import { groundAtkLabel } from '@/constants/groundAtk'

const props = withDefaults(defineProps<{
  ships: Ship[]
  modalVisible: boolean
  isUnowned?: boolean
  selectedShipOrig: number | null
  modalShipIndex: number
  currentVariantId: number | null
  selectedEventId: number | null
  tagManagementData: Map<string, TagManagement>
  stageOptions: string[]
  stageTagMap: Record<string, { tagId: number; tagName: string; tagColor: string }[]>
  tagMap: Record<number, { tagId: number; tagName: string; tagColor: string }>
  updateTagManagement: (data: TagManagement) => Promise<void>
  // 未着任の艦の札を変更したとき、確認のうえ着任(所持数+1)させる。
  arriveShip: () => Promise<void>
  // このロットの系統が別の spGroupId に分割されている(=他行に別の改装段階がある)か。
  // props.ships は既に1グループ分に絞られているため、判定は呼び出し側(App.vue)で行い渡す。
  hasSpGroupSplit?: boolean
  // 別の spGroupId に分割されている艦(=他行で扱っている改装段階)そのもの。
  // 「すべての改装段階を表示」時に、選べない選択肢としてグレーアウト表示するために使う。
  // props.ships と同様、判定は呼び出し側(App.vue)で行い渡す。
  spGroupSiblings?: Ship[]
}>(), {
  isUnowned: false,
  hasSpGroupSplit: false,
  spGroupSiblings: () => []
})

const { theme } = useTheme()

const emit = defineEmits(['close', 'select-variant'])

const selectedShip = ref<Ship | null>(null)
const filteredShips = ref<Ship[]>([])

// 子モーダル用
const cardModalVisible = ref(false)
const cardBannerId = ref<number | null>(null)
const showOnlySelected = ref(true)

const shipItemClass = computed(() => {
  if (theme.value === 'dark' || theme.value === 'gradient') {
    return 'hover:bg-gray-700 text-gray-100 border-gray-600'
  }
  return 'hover:bg-blue-50 border-gray-200'
})

// Firestore由来のURLをそのままhrefに束縛しない(javascript:等のスキームを排除)
const safeWikiUrl = (url?: string): string | undefined => {
  if (url && /^https?:\/\//i.test(url)) {
    return url
  }
  return undefined
}

// spGroupForeign: 特攻グループ分割で別行に切り出された艦(=クリックしても選べない)。
// 「すべての改装段階を表示」で、実装漏れと誤認されないよう選択肢として並べて出す。
type DisplayShip = Ship & { spGroupForeign: boolean }

const displayShips = computed<DisplayShip[]>(() => {
  if (showOnlySelected.value && props.currentVariantId !== null) {
    return filteredShips.value
      .filter((s) => s.bannerId === props.currentVariantId)
      .map((s) => ({ ...s, spGroupForeign: false }))
  }
  const own: DisplayShip[] = filteredShips.value.map((s) => ({ ...s, spGroupForeign: false }))
  const foreign: DisplayShip[] = props.spGroupSiblings.map((s) => ({ ...s, spGroupForeign: true }))
  return [...own, ...foreign].sort((a, b) => (a.updateLevel ?? 0) - (b.updateLevel ?? 0))
})

// 特攻倍率が異なる(SPAttackException)の判定。別 spGroupId への分割はこの対象外
// (isDisplayShipDisabled 側で spGroupForeign として別途判定する)。
const isAttackMismatchDisabled = (ship: Ship): boolean =>
  !!selectedShip.value && isVariantDisabled(selectedShip.value.name, ship.name)

const isDisplayShipDisabled = (ship: DisplayShip): boolean =>
  ship.spGroupForeign || isAttackMismatchDisabled(ship)

const displayShipDisabledReason = (ship: DisplayShip): string => {
  if (ship.spGroupForeign) return SP_GROUP_SPLIT_NOTE
  if (isAttackMismatchDisabled(ship)) return '改装元と特攻倍率が異なるため、改装後の行を参照してください'
  return ''
}

// title 属性(ネイティブtooltip)はOS標準の表示ディレイ(1秒弱)があるため、
// カスタムtooltipで即時表示する。
const { state: tooltipState, show: showTooltip, hide: hideTooltip } = useTooltip()

const handleShipItemMouseEnter = (event: MouseEvent, ship: DisplayShip) => {
  const reason = displayShipDisabledReason(ship)
  if (reason) showTooltip(event, reason)
}

const openCardModal = (bannerId: number) => {
  cardBannerId.value = bannerId
  cardModalVisible.value = true
}

const closeCardModal = () => {
  cardModalVisible.value = false
  cardBannerId.value = null
}

const handleCardOpen = (bannerId: number) => {
  // When the image is clicked, we want to open the modal, not navigate to the wiki
  openCardModal(bannerId)
}

const handleBannerClick = (event: MouseEvent, ship: DisplayShip) => {
  // Check if disabled (for variant selection logic via frame click)
  const target = event.target as HTMLElement

  if (target.tagName === 'IMG') {
    // Single click on image - don't open card, just select variant
    // We used @dblclick on ShipCard, so click event reaches here.
    event.preventDefault()
  }

  // Clicking the frame (outside the image) - select variant
  event.preventDefault()

  if (isDisplayShipDisabled(ship)) {
    return
  }

  emit('select-variant', ship.spGroupId, ship.bannerId)
}

const handleShipItemClick = (ship: DisplayShip, event: MouseEvent) => {
  if (isDisplayShipDisabled(ship)) {
    return
  }

  const target = event.target as HTMLElement
  const isBannerClick = target.closest('.ship-banner') !== null

  if (!isBannerClick) {
    emit('select-variant', ship.spGroupId, ship.bannerId)
  }
}

const baseUrl = import.meta.env.BASE_URL
watch(
  () => props.selectedShipOrig,
  (newOrig) => {
    if (newOrig === null) {
      selectedShip.value = null
      filteredShips.value = []
      return
    }

    const filtered = props.ships.filter((s) => s.spGroupId === newOrig)
    if (filtered.length > 0) {
      selectedShip.value = filtered[0]
      filteredShips.value = filtered.sort((a, b) => (a.updateLevel ?? 0) - (b.updateLevel ?? 0))
    } else {
      selectedShip.value = null
      filteredShips.value = []
    }
  },
  { immediate: true },
)

const closeModal = () => {
  selectedShip.value = null
  filteredShips.value = []
  emit('close')
}

// Esc キーでモーダルを閉じる。カード画像モーダルが開いていればそちらを先に閉じる。
// 子コンポーネント(ModalTagManagement)のステージ選択ポップアップは capture フェーズで
// Esc を処理し伝播を止めるため、ここには届かない。確認/警告ダイアログ(BaseDialog)が
// 開いているときは、そのダイアログ側に Esc を委ねる。
const handleKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'Escape') return
  if (!props.modalVisible) return
  if (document.querySelector('[role="alertdialog"]')) return
  event.preventDefault()
  if (cardModalVisible.value) {
    closeCardModal()
  } else {
    closeModal()
  }
}

onMounted(() => document.addEventListener('keydown', handleKeydown))
onUnmounted(() => document.removeEventListener('keydown', handleKeydown))
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: rgba(0, 0, 0, 0.7);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;
}

.modal-content {
  background-color: var(--bg-modal);
  color: var(--text-modal);
  padding: 20px;
  border-radius: 8px;
  width: fit-content;
  min-width: 500px;
  max-width: 90vw;
  max-height: 90vh;
  overflow-y: auto;
  text-align: center;
}

.ship-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 10px;
}

.ship-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border: 2px solid var(--border-color);
  border-radius: 8px;
  background-color: var(--bg-secondary);
  transition: all 0.2s ease;
}

.ship-item.selected-variant {
  border-color: #4a90e2;
  box-shadow: 0 0 8px rgba(74, 144, 226, 0.3);
  background-color: var(--hover-bg);
}

.ship-info {
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* バナー+情報の行。バナーは情報欄の高さに対して中央揃え */
.ship-item-main {
  display: flex;
  flex-direction: row;
  gap: 15px;
  align-items: center;
}

/* 下段に置き、バナーと同じ左端から始める。
   width:0 + min-width:100% でカード幅の計算に加わらず、上段の幅に合わせて折り返す */
.ship-added-at {
  width: 0;
  min-width: 100%;
  text-align: left;
}

.ship-banner-link {
  display: block;
  text-decoration: none;
  color: inherit;
}

button {
  margin-top: 20px;
  padding: 8px 16px;
  border-radius: 4px;
  background-color: #4a90e2;
  color: white;
  border: none;
  cursor: pointer;
}

/* 子モーダルのスタイル */
.card-modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: rgba(0, 0, 0, 0.6);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1100;
}

.card-modal-content {
  background-color: var(--bg-modal);
  padding: 2px;
  border-radius: 0;
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.2);
  max-width: 90vw;
  max-height: 90vh;
}

.card-modal-content img {
  max-width: 100%;
  max-height: 100%;
}

.wiki-link {
  color: #4a90e2;
  text-decoration: none;
  cursor: pointer;
}

.wiki-link:hover {
  text-decoration: underline;
}
</style>
