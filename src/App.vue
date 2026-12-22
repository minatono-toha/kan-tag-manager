<template>
  <div class="app-container h-screen flex flex-col overflow-hidden">
    <!-- 小画面向けPC推奨バナー -->
    <div
      v-if="showMobileNotice"
      class="flex-none flex items-center justify-between gap-2 bg-amber-100 text-amber-900 text-sm px-3 py-2 border-b border-amber-300 z-[110]"
    >
      <span>本サイトはPCでの利用を想定しています。スマートフォン等の小さな画面では正しく表示されない場合があります。</span>
      <button
        class="flex-none px-2 py-0.5 rounded border border-amber-400 hover:bg-amber-200"
        aria-label="この案内を閉じる"
        @click="ui.dismissMobileNotice"
      >
        ✕
      </button>
    </div>
    <!-- マスタデータ(同梱データ)読み込み失敗の案内 -->
    <div
      v-if="masterStatusVisible"
      role="alert"
      class="flex-none flex items-center justify-between gap-2 text-sm px-3 py-2 border-b z-[110] bg-red-100 text-red-900 border-red-300"
    >
      <span>
        表示用のデータを読み込めませんでした。通信状態を確認し、ページを再読み込みしてください。
        登録した札や艦娘のデータはお使いの端末に保存されており、失われていません。
      </span>
      <button
        class="flex-none px-2 py-0.5 rounded border border-red-400 hover:bg-white/50"
        aria-label="この案内を閉じる"
        @click="dismissMasterStatus"
      >
        ✕
      </button>
    </div>
    <!-- 固定ヘッダーエリア -->
    <div class="flex-none bg-surface z-[100] shadow-md border-b">
      <!-- Dataset Control Bar (Top) -->
      <DatasetControlBar :all-ships="allShips" />

      <!-- イベント選択 -->
      <div class="px-1 pt-0.5 pb-0.5">
        <EventSelect />
      </div>

      <!-- タブ and Theme Selector -->
      <div class="flex items-end justify-between pb-1 px-1 -mt-[5px]">
        <ShipFilterTabs
          :filters="filters"
          :selectedFilterIds="selectedFilterIds"
          :isAllSelected="isAllSelected"
          :filterActive="isTableFilterActive"
          :filteredCount="filteredShipCount"
          @toggle-filter="toggleFilter"
          @toggle-all="toggleAllFilters"
        />
        <ThemeSelector :currentTheme="theme" @theme-change="handleThemeChange" />
      </div>
    </div>

    <!-- 3表を1つの grid に置き、縦横ともこの1つのスクロール領域で動かす。
         1行目: タイトル・操作・見出し(position: sticky で上端に固定。高さは grid が最大に揃える)
         2行目: 表本体
         各表コンポーネントは見出し部と本体部の2ルートを返し、列ごとの display: contents の
         ラッパーで包んで grid の同じ列・別の行に置く。 -->
    <div
      class="main-scroll-container flex-1 overflow-y-auto overflow-x-auto px-1 pb-1"
      :style="{ fontSize: `${scaleFactor * 100}%` }"
    >
      <!-- 動的幅拡張と最下部固定のためのラッパー -->
      <div class="flex flex-col min-h-full w-fit min-w-full">
        <div class="tables-grid flex-1 min-h-[calc(100%-60px)]" :style="tablesGridStyle">
          <!-- 札管理（左側） -->
          <div class="table-col table-col-1">
            <TagManageTable
              :ships="finalShips"
              :sourceShips="shipsToDisplay"
              :selectedEventId="selectedEventId"
              :loading="loading"
              :tagManagementData="tagManagementData"
              :stageOptions="stageOptions"
              :stageTagMap="stageTagMap"
              :tagMap="tagMap"
              :updateTagManagement="updateTagManagement"
              :showComment="tagManageShowComment"
              :resetKey="datasetRevision"
              @filter-change="handleTagFilterChange"
            >
              <template #head>
                <TableTitle title="制御札管理" type="tag" />
                <div class="p-1 pb-0">
                  <div class="flex items-center mb-1 flex-nowrap" style="min-height: 44px;">
                    <button
                      @click="tagManageShowComment = !tagManageShowComment"
                      class="px-3 py-1 bg-gray-500 text-white rounded hover:bg-gray-600 text-sm whitespace-nowrap"
                    >
                      {{ tagManageShowComment ? 'コメント欄非表示' : 'コメント欄表示' }}
                    </button>
                  </div>
                </div>
              </template>
            </TagManageTable>
          </div>

          <!-- 艦船一覧（中央）。表は内容幅にする(引き伸ばすと列に不要な余白が入る)。余った幅は特攻表が使う。 -->
          <div class="table-col table-col-2">
            <ShipListTable
              :ships="finalShips"
              :loading="loading"
              :hasFiltersSelected="selectedFilterIds.length > 0"
              :displayMode="shipListDisplayMode"
              :show-unowned-ships="showUnownedShips"
              :selectedEventId="selectedEventId"
              :tagManagementData="tagManagementData"
              :all-ships="allShips"
              :variant-map="shipVariantMap"
              :source-ships="expandedShips"
              :reset-key="datasetRevision"
              @update-variant="handleSafeUpdateVariant"
              @select="openModal"
              @filter-change="handleSafeShipFilterChange"
              @increment-ship="incrementShipCount"
              @decrement-ship="decrementShipCount"
            >
              <template #head>
                <TableTitle title="艦船情報" type="ship" />
                <div class="p-1 pb-0">
                  <div class="flex items-center mb-1 flex-nowrap" style="min-height: 44px;">
                    <button
                      @click="shipListDisplayMode = (shipListDisplayMode === 'detail' ? 'nameOnly' : 'detail')"
                      class="px-3 py-1 bg-gray-500 text-white rounded hover:bg-gray-600 text-sm whitespace-nowrap mr-2"
                    >
                      {{ shipListDisplayMode === 'detail' ? '艦名のみ' : '詳細表示' }}
                    </button>
                    <button
                      @click="showUnownedShips = !showUnownedShips"
                      class="px-3 py-1 bg-gray-500 text-white rounded hover:bg-gray-600 text-sm whitespace-nowrap"
                    >
                      {{ showUnownedShips ? '未所持艦を表示しない' : '未所持艦を表示する' }}
                    </button>
                  </div>
                </div>
              </template>
            </ShipListTable>
          </div>

          <!-- 特攻情報（右側） -->
          <div class="table-col table-col-3">
            <AttackTable
              v-if="selectedEventId"
              :filteredUniqueOrigs="intersectedShips"
              :selectedEventId="selectedEventId!"
              :sort-mode="attackSortByMode"
              :all-expanded="attackIsAllExpanded"
              @update-sorted-ships="handleSortedShipsUpdate"
              @loading="handleLoading"
              @update-sort-mode="(mode: AttackSortMode) => (attackSortByMode = mode)"
              @update-is-all-expanded="(expanded: boolean) => (attackIsAllExpanded = expanded)"
            >
              <template #head>
                <TableTitle title="海域特攻情報" type="attack" />
                <div class="p-1 pb-0">
                  <div class="flex items-center mb-1 flex-nowrap" style="min-height: 44px;">
                    <button
                      @click="ui.toggleAttackSortMode"
                      class="px-3 py-1 bg-gray-500 text-white rounded hover:bg-gray-600 text-sm whitespace-nowrap mr-2"
                    >
                      {{ attackSortByMode === 'area' ? '札で並べ替え' : '海域で並べ替え' }}
                    </button>
                    <button
                      @click="ui.toggleAttackAllExpanded"
                      class="px-3 py-1 bg-gray-500 text-white rounded hover:bg-gray-600 text-sm whitespace-nowrap"
                    >
                      {{ attackIsAllExpanded ? '全格納' : '全展開' }}
                    </button>
                    <a
                      :href="attackSource.url"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="attack-source ml-auto pl-4 text-xs text-fg-muted hover:text-link underline whitespace-nowrap"
                    >
                      {{ attackSourceLabel }}
                    </a>
                  </div>
                </div>
              </template>
            </AttackTable>
            <template v-else>
              <div class="table-head-cell"></div>
              <div class="table-body-cell p-4 text-center text-fg-muted">
                イベントを選択してください
              </div>
            </template>
          </div>
        </div>

         <!-- フッター (スクロールエリア内) -->
        <footer class="relative bg-surface-muted border-t border-gray-300 py-2 px-6 flex items-center justify-center min-h-[80px] mt-3">
          <div class="text-xxs text-fg-muted space-y-0.5">
            <p>本サイトは、ゲーム内イベントの攻略支援を目的とした非公式サイトです。</p>
            <p>バナー等ゲーム内で使用されている画像は、著作権法第32条に基づき、説明・識別のために必要最小限の範囲で引用しています。</p>
            <p>画像の著作権は、DMM GAMES様および原著作物の権利者に帰属します。</p>
          </div>
          <!-- 妖精さんをフッター内に配置 -->
          <FairyTips class="absolute right-4 bottom-0" />
        </footer>
      </div>
    </div>

    <!-- Dataset Tabs (Bottom Fixed) -->
    <DatasetTabs class="flex-none z-[100]" />

    <!-- モーダル -->
    <ShipModal
      v-if="modalVisible"
      :ships="modalShips"
      :modalVisible="modalVisible"
      :selectedShipOrig="modalShips.length ? modalShips[0].spGroupId : null"
      :modalShipIndex="modalShipIndex"
      :currentVariantId="modalShips.length ? (shipVariantMap.get(`${modalShips[0].spGroupId}_${modalShipIndex}`) || modalShips[0].bannerId) : null"
      :isUnowned="isModalShipUnowned"
      :hasSpGroupSplit="modalHasSpGroupSplit"
      :spGroupSiblings="modalSpGroupSiblings"
      :arriveShip="arriveModalShip"
      @close="closeModal"
      @select-variant="handleVariantSelectFromModal"
    />
    <BaseDialog
      :show="showTypeChangeDialog"
      title="艦種変更確認"
      :message="typeChangeDialogMessage"
      confirmText="変更する"
      cancelText="キャンセル"
      @confirm="confirmTypeChange"
      @cancel="cancelTypeChange"
    />
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { ref, onMounted, onUnmounted, computed, watch } from 'vue'
import { Ship, ExpandedShip } from '@/types/interfaces'
import type { AttackSortMode } from '@/types/ui'
import ShipFilterTabs from './components/ship/ShipFilterTabs.vue'
import TableTitle from './components/common/TableTitle.vue'
import ShipListTable from './components/ship/ShipListTable.vue'
import ShipModal from './components/ship/ShipModal.vue'
import AttackTable from './components/attack/AttackTable.vue'
import TagManageTable from './components/tag-manage/TagManageTable.vue'
import EventSelect from './components/eventselect/EventSelect.vue'
import ThemeSelector from './components/theme/ThemeSelector.vue'
import DatasetTabs from './components/dataset/DatasetTabs.vue'
import DatasetControlBar from './components/dataset/DatasetControlBar.vue'
import BaseDialog from './components/common/BaseDialog.vue'
import FairyTips from './tips/FairyTips.vue'
import { useTheme } from '@/composables/useTheme'
import { useUrlState } from '@/composables/useUrlState'
import { hasSpGroupSplit, getSpGroupSplitSiblings } from '@/utils/shipSort'
import { useUiStore } from '@/stores/uiStore'
import { useTagStore } from '@/stores/tagStore'
import { useMasterStore } from '@/stores/masterStore'
import { useOwnershipStore } from '@/stores/ownershipStore'
import { useDatasetStore } from '@/stores/datasetStore'
import { useShipListStore } from '@/stores/shipListStore'
import { useMasterDataStatus } from '@/composables/useMasterDataStatus'
import { tagManageTableWidth } from '@/constants/tagManageColumns'
import { shipListTableWidth, SHOW_LIBRARY_ID } from '@/constants/shipListColumns'
import { ATTACK_SOURCE, ATTACK_SOURCE_LABEL } from '@/constants/attackSource'

const { theme, handleThemeChange } = useTheme()
// マスタ(艦・艦種)・所持データ・艦一覧の表示行は Pinia のストアが持つ。
const master = useMasterStore()
const { allShips, filters } = storeToRefs(master)
const { fetchShips, fetchFilters } = master
const ownership = useOwnershipStore()
const { userShipMap } = storeToRefs(ownership)
const { loadUserShips, incrementShipCount, decrementShipCount, updateShipVariant, getOwnershipCount } = ownership
const shipList = useShipListStore()
const { expandedShips, shipsToDisplay, isAllSelected } = storeToRefs(shipList)
const { toggleAllFilters } = shipList

// Backward compatibility for components expecting simple variant ID map
const shipVariantMap = computed(() => {
  const map = new Map<string, number>()
  userShipMap.value.forEach((userShip, key) => {
    map.set(key, userShip.variantId)
  })
  return map
})

const modalShips = ref<Ship[]>([])
const modalVisible = ref(false)
const modalShipIndex = ref<number>(0)

const sortedShipsFromAttackTable = ref<ExpandedShip[]>([])
const loading = ref(false)

// 画面の表示状態と札の割り当ては Pinia のストアが持つ。
const ui = useUiStore()
const {
  selectedEventId,
  selectedFilterIds,
  filteredShipsFromSearch,
  isSearchActive,
  shipListDisplayMode,
  showUnownedShips,
  tagManageShowComment,
  attackSortByMode,
  attackIsAllExpanded,
  showMobileNotice,
} = storeToRefs(ui)
const { toggleFilter, handleShipFilterChange } = ui
// イベントと艦種タブを URL のハッシュに載せる(共有リンク・「戻る」)
useUrlState()
const tagStore = useTagStore()
const { tagManagementData, stageOptions, stageTagMap, tagMap } = storeToRefs(tagStore)
const { updateTagManagement } = tagStore

// Dynamic scaling
const scaleFactor = ref(1)

// マスタデータ取得失敗の案内
const {
  visible: masterStatusVisible,
  dismiss: dismissMasterStatus,
} = useMasterDataStatus()

// Store filtered ships from tag management table
const filteredShipsFromTagTable = ref<ExpandedShip[]>([])
const tagFilterActive = ref(false)

// Type Change Dialog Logic
const showTypeChangeDialog = ref(false)
const typeChangeDialogMessage = ref('')
const pendingVariantUpdate = ref<{ orig: number; shipIndex: number; variantId: number; newFilterId: number } | null>(null)

const handleSafeUpdateVariant = async (orig: number, shipIndex: number, variantId: number) => {
  // Find current ship instance
  const ship = expandedShips.value.find(s => s.orig === orig && s.shipIndex === shipIndex)
  if (!ship) return

  // Determine current filterId (displayed)
  let currentFilterId = ship.filterId
  const key = `${orig}_${shipIndex}`
  const currentVariantId = shipVariantMap.value.get(key)
  if (currentVariantId) {
    const v = allShips.value.find(s => s.bannerId === currentVariantId)
    if (v) currentFilterId = v.filterId
  }

  // Determine new filterId
  let newFilterId = ship.filterId
  const newVariant = allShips.value.find(s => s.bannerId === variantId)
  if (newVariant) {
    newFilterId = newVariant.filterId
  }

  // If filter IDs differ and we have filters active (and neither involves keeping the ship visible), warn user
  // Actually, user wants warning if it "moves to another tab".
  // If no filters are active (All displayed), no warning needed? "改装段階によって艦種が変わるため、変更後の艦種フィルタに組み込みます"
  // Suggests we should warn if it affects filtering.
  // If I am in "Aux" tab and change to "CVL", it disappears.
  // If I am in "All" tab, it doesn't disappear.
  // User request: "改装段階によって艦種が変わるものは、改装後の艦種タブの一覧に表示するようにしたいです"
  // "プルダウンから選択して別の艦種になる場合は ... ダイアログを出して"

  if (currentFilterId !== newFilterId) {
    // Construct detailed message
    const currentFilterLabel = filters.value.find(f => f.id === currentFilterId)?.label || '不明'
    const newFilterLabel = filters.value.find(f => f.id === newFilterId)?.label || '不明'

    typeChangeDialogMessage.value = `改装段階によって艦種が変わるため、変更後の艦種フィルタに組み込みます。よろしいですか？\n${currentFilterLabel} → ${newFilterLabel}`

    pendingVariantUpdate.value = { orig, shipIndex, variantId, newFilterId }
    showTypeChangeDialog.value = true
    return
  }

  await updateShipVariant(orig, shipIndex, variantId)
}

const confirmTypeChange = async () => {
  if (pendingVariantUpdate.value) {
    const { orig, shipIndex, variantId, newFilterId } = pendingVariantUpdate.value
    await updateShipVariant(orig, shipIndex, variantId)
    // Automatically switch to the new filter tab to ensure visibility
    selectedFilterIds.value = [newFilterId]
    pendingVariantUpdate.value = null
  }
  showTypeChangeDialog.value = false
}

const cancelTypeChange = () => {
  pendingVariantUpdate.value = null
  showTypeChangeDialog.value = false
}

// 制御札管理表の札順ソートが効いているか。絞り込みとは別に持つ(「絞り込み中」表示には出さない)。
const tagSortActive = ref(false)

const handleTagFilterChange = (
  filteredShips: ExpandedShip[],
  isFiltering: boolean,
  isSorting = false,
) => {
  filteredShipsFromTagTable.value = filteredShips
  tagFilterActive.value = isFiltering
  tagSortActive.value = isSorting
}

const intersectedShips = computed(() => {
  // 札順ソート中は絞り込みが無くても、並べ替え済みの行順を3表へ流す必要がある。
  if (tagFilterActive.value || tagSortActive.value) {
    return filteredShipsFromTagTable.value
  }
  return shipsToDisplay.value
})

// 「未所持艦を表示する/しない」は絞り込みとして扱わない(艦種選択ボタンも同様に、
// 選択状態がボタンで見えているため対象にしない)。
const isTableFilterActive = computed(() => tagFilterActive.value || shipListColumnFilterActive.value)
// 3表は同じ行集合を描くので、絞り込み後の行数がそのまま表示中の隻数になる。
// finalShips は特攻表の並べ替え待ちで一瞬空になることがあるため、こちらを数える。
const filteredShipCount = computed(() => intersectedShips.value.length)

// 艦船情報表の列の絞り込みが効いているか(未所持艦の表示切替は除く)。
const shipListColumnFilterActive = ref(false)

// データセットの切替前の確認(DatasetTabs)が見るので、ストアにも反映する。
watch(isTableFilterActive, (active) => { ui.tableFilterActive = active }, { immediate: true })

// Loop prevention: Only update if IDs change or length changes
const handleSafeShipFilterChange = (filtered: ExpandedShip[], isActive: boolean, columnFiltered = false) => {
  // 行の同一性チェックで早期 return する経路があるので、絞り込み中の表示に使う
  // フラグはその前に必ず反映しておく。
  shipListColumnFilterActive.value = columnFiltered

  // If active state changes, update immediately
  if (isSearchActive.value !== isActive) {
    handleShipFilterChange(filtered, isActive)
    return
  }

  // If length differs, update
  if (filteredShipsFromSearch.value.length !== filtered.length) {
    handleShipFilterChange(filtered, isActive)
    return
  }

  // Check for ID mismatch (order matters if we want to preserve sort?
  // Actually ShipListTable output determines 'filteredShipsFromSearch'.
  // If we want to accept Sorted feedback, we should allow order change?
  // If Input changes order, Output changes order.
  // If we update 'filteredShipsFromSearch', AttackTable updates.
  // So yes, we should allow order updates but ensure stability.

  // Optimized check: Compare IDs manually to avoid JSON.stringify overhead
  const currentShips = filteredShipsFromSearch.value
  const len = currentShips.length

  for (let i = 0; i < len; i++) {
    if (currentShips[i].orig !== filtered[i].orig) {
      handleShipFilterChange(filtered, isActive)
      return
    }
  }
}

const handleLoading = (isLoading: boolean) => {
  loading.value = isLoading
}

const handleSortedShipsUpdate = (updated: ExpandedShip[]) => {
  sortedShipsFromAttackTable.value = updated
}

const openModal = (orig: number, shipIndex: number) => {
  // orig はクリックされた行のグルーピングID(spGroupId)。同一グループの変種を集める。
  modalVisible.value = true
  modalShipIndex.value = shipIndex
  modalShips.value = allShips.value
    .filter((ship) => ship.spGroupId === orig)
    .sort((a, b) => a.updateLevel - b.updateLevel)
}

// modalShips は既に1グループ分に絞られているため、系統(orig)全体を見ないと判定できない
// 分割の有無・分割先の艦そのものは、ここ(allShips 全体を持つ側)で計算し、
// ShipModal には結果だけ渡す。
const modalHasSpGroupSplit = computed(() =>
  modalShips.value.length > 0 ? hasSpGroupSplit(allShips.value, modalShips.value[0].spGroupId) : false,
)
const modalSpGroupSiblings = computed(() =>
  modalShips.value.length > 0 ? getSpGroupSplitSiblings(allShips.value, modalShips.value[0].spGroupId) : [],
)

const closeModal = () => {
  modalVisible.value = false
  modalShips.value = []
  modalShipIndex.value = 0
}

// データセットが切り替わったら、旧データセットの内容を見せている艦のモーダルや
// 艦種変更の確認ダイアログは閉じる(所持データ・札データの読み直しは各ストアが行う)。
// 表の列の絞り込みは、各表が resetKey(= datasetRevision)の変化で解除する。
const { datasetRevision } = storeToRefs(useDatasetStore())
watch(datasetRevision, () => {
  closeModal()
  cancelTypeChange()
})

// モーダルで未着任の艦の札を変更したときの自動着任。所持数は
// グルーピングID(spGroupId)で数えているため、系統ID(orig)ではなくそちらで増やす。
const arriveModalShip = async () => {
  if (!modalShips.value.length) return
  await incrementShipCount(modalShips.value[0].spGroupId)
}

const handleVariantSelectFromModal = async (orig: number, variantId: number) => {
  // Check ownership first
  const count = getOwnershipCount(orig)
  if (count === 0) {
    // Auto-arrive: Add ship first
    // Since we are adding the first ship, the index will be 0
    await incrementShipCount(orig)
    // After increment, we need to update the variant
    // Since it's the first ship (index 0), we use shipIndex 0
    await handleSafeUpdateVariant(orig, 0, variantId)
    return
  }

  // Existing logic for owned ships
  const clickedShipIndex = modalShipIndex.value

  // Verify the ship instance exists
  const targetShip = expandedShips.value.find(
    (ship) => ship.orig === orig && ship.shipIndex === clickedShipIndex
  )

  if (targetShip) {
    // Update the variant for the clicked ship instance
    handleSafeUpdateVariant(orig, clickedShipIndex, variantId)
  } else {
    console.warn('[App] Target ship not found in expandedShips', orig, clickedShipIndex)
  }
}

// Handle window resize (includes zoom changes)
const handleResize = () => {
  // Calculate scale factor based on window width
  // Base width 1500px, min scale 0.7, max scale 1.0
  const baseWidth = 1500
  const currentWidth = window.innerWidth
  scaleFactor.value = Math.max(0.7, Math.min(1, currentWidth / baseWidth))
  ui.setWindowWidth(currentWidth)
}

onMounted(async () => {
  // マスタの取得に失敗しても、端末に保存した札・艦娘データの読み込みは必ず行う。
  // 失敗は画面上部の案内(useMasterDataStatus)で知らせる。
  try {
    await fetchShips()
  } catch (error) {
    console.error('Failed to fetch ships:', error)
  }
  try {
    await fetchFilters()
  } catch (error) {
    console.error('Failed to fetch filters:', error)
  }
  await loadUserShips()

  // Add resize event listener for zoom changes
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  // Remove resize event listener
  window.removeEventListener('resize', handleResize)
})
// テンプレートから参照する定数
const attackSource = ATTACK_SOURCE
const attackSourceLabel = ATTACK_SOURCE_LABEL

// 列幅は表と同じ幅定義から算出する(数値の二重管理をしない)。幅は表に合わせて固定する。
// タイトルやボタンが表より広くても列を広げない(ボタンは折り返して収める)。
// 特攻表の列は残りの幅を使う。
const tablesGridStyle = computed(() => {
  const tag = `${tagManageTableWidth(tagManageShowComment.value)}px`
  const ship = `${shipListTableWidth(shipListDisplayMode.value, SHOW_LIBRARY_ID)}px`
  return { gridTemplateColumns: `${tag} ${ship} minmax(min-content, 1fr)` }
})

const finalShips = computed(() => {
  // If an event is selected, we want to show ships in the order determined by AttackTable.
  if (selectedEventId.value) {
    // Guard: Only use the sorted list if it matches the current filtered set's size.
    // This prevents "lag" or "flicker" when clearing filters.
    if (sortedShipsFromAttackTable.value.length === intersectedShips.value.length && intersectedShips.value.length > 0) {
      return sortedShipsFromAttackTable.value
    }

    // 並べ替え待ちの間は、絞り込み済みの一覧をそのまま出す。ここで空にすると、
    // 艦種タブの切替などのたびに3表の全行が外れて作り直しになる(特攻表の並べ替えは
    // 同じ更新の中で追いつくので、画面には出ない)。絞り込みの結果が0件のときは、
    // intersectedShips 自体が空なのでそのまま空になる。
  }

  // Fallback to active filtered list (Search + Category + Tag)
  return intersectedShips.value
})

const isModalShipUnowned = computed(() => {
  if (!modalShips.value.length) return false
  // 所持数はグルーピングID(spGroupId)で数えている。系統ID(orig)で引くと
  // 分割行(千歳航 等)が分割元(千歳)の所持数を見てしまう。
  return getOwnershipCount(modalShips.value[0].spGroupId) === 0
})
</script>

<style>
@import '@/assets/zoom-responsive.css';

/* 3表を並べる grid。列幅は :style(tablesGridStyle)で与える。行は 1行目=見出し、2行目=本体。
   列のラッパーは display: contents なので、表の見出し部・本体部が grid の直接の子として置かれる。 */
.tables-grid {
  display: grid;
  grid-template-rows: auto 1fr;
  column-gap: 20px;
}

.table-col {
  display: contents;
}

.table-col-1 > :is(.table-head-cell, .table-body-cell) { grid-column: 1; }
.table-col-2 > :is(.table-head-cell, .table-body-cell) { grid-column: 2; }
.table-col-3 > :is(.table-head-cell, .table-body-cell) { grid-column: 3; }
/* 特攻表の列は残りの幅を使う。内容幅を下限にし(列が内容より狭くならない)、最小でも 400px。 */
.table-col-3 > :is(.table-head-cell, .table-body-cell) { min-width: 400px; }
.table-col > .table-head-cell { grid-row: 1; }
.table-col > .table-body-cell { grid-row: 2; }

/* 1行目(タイトル・操作・見出し)は縦スクロールしても上端に残す。高さは grid が最も高いものに揃える。
   列幅は表に合わせて固定してあるので、タイトル行のボタンが収まらない場合はボタン側を折り返す。 */
.table-head-cell {
  position: sticky;
  top: 0;
  z-index: 55;
  background: var(--page-bg, #fff);
}

/* タイトルの注釈ポップアップ(.popup-container)が開いている間は、隣の列の見出しより前に出す */
.table-head-cell:has(.popup-container) {
  z-index: 65;
}

.table-head-cell .flex-nowrap {
  flex-wrap: wrap;
}

/* 出典名には簡体字専用の字(运/贴/备/档)が混ざる。日本語フォントがこれらを持たないため
   1文字ずつ別フォントにフォールバックし、多くの環境で明朝系(SimSun)が当たって字面が崩れる。
   日本語ゴシックを先頭に置いて日本語部分の字形を保ちつつ、日本語フォントに無い簡体字だけが
   落ちる先を簡体字ゴシックに固定する。2書体になるがどちらもゴシックで字面は揃う。 */
.attack-source {
  font-family:
    'Yu Gothic UI',
    'Yu Gothic',
    'Hiragino Sans',
    Meiryo,
    'Noto Sans JP',
    'Microsoft YaHei',
    'PingFang SC',
    'Noto Sans CJK SC',
    'Noto Sans SC',
    sans-serif;
}
</style>
