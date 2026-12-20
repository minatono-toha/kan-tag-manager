<template>
  <div class="app-container h-screen flex flex-col overflow-hidden" :class="`theme-${theme}`">
    <!-- 小画面向けPC推奨バナー -->
    <div
      v-if="showMobileNotice"
      class="flex-none flex items-center justify-between gap-2 bg-amber-100 text-amber-900 text-sm px-3 py-2 border-b border-amber-300 z-[110]"
    >
      <span>本サイトはPCでの利用を想定しています。スマートフォン等の小さな画面では正しく表示されない場合があります。</span>
      <button
        class="flex-none px-2 py-0.5 rounded border border-amber-400 hover:bg-amber-200"
        aria-label="この案内を閉じる"
        @click="dismissMobileNotice"
      >
        ✕
      </button>
    </div>
    <!-- マスタデータ(Firestore)取得失敗の案内 -->
    <div
      v-if="masterStatusVisible"
      role="alert"
      class="flex-none flex items-center justify-between gap-2 text-sm px-3 py-2 border-b z-[110]"
      :class="
        masterStatus === 'failed'
          ? 'bg-red-100 text-red-900 border-red-300'
          : 'bg-amber-100 text-amber-900 border-amber-300'
      "
    >
      <span v-if="masterStatus === 'failed'">
        サーバーから表示用のデータを取得できませんでした(アクセス集中による一時的な制限の可能性があります)。
        登録した札や艦娘のデータはお使いの端末に保存されており、失われていません。時間をおいて再読み込みしてください。
      </span>
      <span v-else>
        最新のデータを取得できなかったため、前回保存したデータで表示しています。時間をおいて再読み込みすると最新になります。
      </span>
      <button
        class="flex-none px-2 py-0.5 rounded border hover:bg-white/50"
        :class="masterStatus === 'failed' ? 'border-red-400' : 'border-amber-400'"
        aria-label="この案内を閉じる"
        @click="dismissMasterStatus"
      >
        ✕
      </button>
    </div>
    <!-- 固定ヘッダーエリア -->
    <div class="flex-none bg-white z-[100] shadow-md border-b">
      <!-- Dataset Control Bar (Top) -->
      <DatasetControlBar
         :selectedEventId="selectedEventId || 0"
         :all-ships="allShips"
         :theme="theme"
      />

      <!-- イベント選択 -->
      <div class="px-1 pt-0.5 pb-0.5">
        <EventSelect
          :selectedEventId="selectedEventId"
          @event-selected="handleEventSelected"
        />
      </div>

      <!-- タブ and Theme Selector -->
      <div class="flex items-end justify-between pb-1 px-1 -mt-[5px]">
        <ShipFilterTabs
          :filters="filters"
          :selectedFilterIds="selectedFilterIds"
          :isAllSelected="isAllSelected"
          :theme="theme"
          :filterActive="isTableFilterActive"
          :filteredCount="filteredShipCount"
          @toggle-filter="toggleFilter"
          @toggle-all="toggleAllFilters"
        />
        <ThemeSelector :currentTheme="theme" @theme-change="handleThemeChange" />
      </div>
    </div>

    <!-- 表のタイトル・操作・ヘッダ行の帯。
         縦スクロール領域の外に置いてあるので、スクロールしても常に見えている。
         3表のヘッダは同じ flex 行に並ぶため高さがブラウザ側で自動的に揃い、
         実測して配り直す必要がない(＝本体の開始位置が必ず一致する)。
         横方向だけ本体のスクロールに追従させる。 -->
    <div class="table-head-band flex-none px-1" ref="headBandRef">
      <div
        class="head-band-inner tables-row w-fit min-w-full"
        ref="headBandInnerRef"
        :style="{ fontSize: `${scaleFactor * 100}%` }"
      >
        <!-- 札管理（左側） -->
        <div class="tag-manage-container flex-none flex flex-col" :style="tagManageColumnStyle">
          <TableTitle title="制御札管理" type="tag" />
          <div class="p-1 pb-0">
            <div class="flex items-center mb-1 flex-nowrap" style="min-height: 44px;">
              <button
                @click="handleTagManageShowCommentChange(!tagManageShowComment)"
                class="px-3 py-1 bg-gray-500 text-white rounded hover:bg-gray-600 text-sm whitespace-nowrap"
              >
                {{ tagManageShowComment ? 'コメント欄非表示' : 'コメント欄表示' }}
              </button>
            </div>
          </div>
          <div class="mt-auto" :id="headerSlotIds.tagManage"></div>
        </div>

        <!-- 艦船一覧（中央） -->
        <div class="list-container flex flex-col flex-none" :style="shipListColumnStyle">
          <TableTitle title="艦船情報" type="ship" />
          <div class="p-1 pb-0">
            <div class="flex items-center mb-1 flex-nowrap" style="min-height: 44px;">
              <button
                @click="handleDisplayModeChange(shipListDisplayMode === 'detail' ? 'nameOnly' : 'detail')"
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
          <div class="mt-auto" :id="headerSlotIds.shipList"></div>
        </div>

        <!-- 特攻情報（右側） -->
        <div class="attack-container flex-1 flex flex-col">
          <TableTitle v-if="selectedEventId" title="海域特攻情報" type="attack" />
          <div v-if="selectedEventId" class="p-1 pb-0">
            <div class="flex items-center mb-1 flex-nowrap" style="min-height: 44px;">
              <button
                @click="handleToggleSortMode"
                class="px-3 py-1 bg-gray-500 text-white rounded hover:bg-gray-600 text-sm whitespace-nowrap mr-2"
              >
                {{ attackSortByMode === 'area' ? '札で並べ替え' : '海域で並べ替え' }}
              </button>
              <button
                @click="handleToggleAllStages"
                class="px-3 py-1 bg-gray-500 text-white rounded hover:bg-gray-600 text-sm whitespace-nowrap"
              >
                {{ attackIsAllExpanded ? '全格納' : '全展開' }}
              </button>
              <a
                :href="attackSource.url"
                target="_blank"
                rel="noopener noreferrer"
                class="attack-source ml-auto pl-4 text-xs text-gray-500 hover:text-blue-600 underline whitespace-nowrap"
              >
                {{ attackSourceLabel }}
              </a>
            </div>
          </div>
          <div class="mt-auto" :id="headerSlotIds.attack"></div>
        </div>
      </div>
    </div>

    <!-- メインコンテンツ：表本体だけをここで縦スクロールさせる -->
    <div
      class="main-scroll-container flex-1 overflow-y-auto overflow-x-auto px-1 pb-1"
      ref="scrollRef"
      @scroll="onScroll"
      :style="{ fontSize: `${scaleFactor * 100}%` }"
    >
      <!-- 動的幅拡張と最下部固定のためのラッパー -->
      <div class="flex flex-col min-h-full w-fit min-w-full">
        <div class="main-content tables-row flex-1 min-h-[calc(100%-60px)]">
          <div
            class="tag-manage-container flex-none flex flex-col"
            ref="tagManageContainerRef"
            :style="tagManageColumnStyle"
          >
            <TagManageTable
              :ships="finalShips"
              :sourceShips="shipsToDisplay"
              :selectedEventId="selectedEventId"
              :loading="loading"
              :header-target="headerSlotSelectors.tagManage"
              :tagManagementData="tagManagementData"
              :stageOptions="stageOptions"
              :stageTagMap="stageTagMap"
              :tagMap="tagMap"
              :updateTagManagement="updateTagManagement"
              :showComment="tagManageShowComment"
              :theme="theme"
              @filter-change="handleTagFilterChange"
            />
          </div>

          <!-- 表は内容幅にする(flex-1 で引き伸ばすと列に不要な余白が入る)。余った幅は特攻表が使う。 -->
          <div class="list-container flex flex-col flex-none" ref="shipListContainerRef" :style="shipListColumnStyle">
            <ShipListTable
              :ships="finalShips"
              :loading="loading"
              :header-target="headerSlotSelectors.shipList"
              :hasFiltersSelected="selectedFilterIds.length > 0"
              :displayMode="shipListDisplayMode"
               :show-unowned-ships="showUnownedShips"
               :selectedEventId="selectedEventId"
              :tagManagementData="tagManagementData"
              :theme="theme"
              :all-ships="allShips"
               :variant-map="shipVariantMap"
               :source-ships="expandedShips"
               @update-variant="handleSafeUpdateVariant"
              @select="openModal"
              @filter-change="handleSafeShipFilterChange"
              @increment-ship="incrementShipCount"
              @decrement-ship="decrementShipCount"
            />
          </div>

          <div class="attack-container flex-1 flex flex-col" ref="attackContainerRef">
            <AttackTable
              v-if="selectedEventId"
              :filteredUniqueOrigs="intersectedShips"
              :selectedEventId="selectedEventId!"
              :header-target="headerSlotSelectors.attack"
              @update-sorted-ships="handleSortedShipsUpdate"
              @loading="handleLoading"
              @update-sort-mode="handleSortModeUpdate"
              @update-is-all-expanded="handleIsAllExpandedUpdate"
              ref="attackTableRef"
            />
            <div v-else class="p-4 text-center text-gray-500">
              イベントを選択してください
            </div>
          </div>
        </div>

         <!-- フッター (スクロールエリア内) -->
        <footer class="relative bg-gray-50 border-t border-gray-300 py-2 px-6 flex items-center justify-center min-h-[80px] mt-3">
          <div class="text-xxs text-gray-500 space-y-0.5">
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
    <DatasetTabs class="flex-none z-[100]" :theme="theme" />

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
      :selectedEventId="selectedEventId"
      :tagManagementData="tagManagementData"
      :stageOptions="stageOptions"
      :stageTagMap="stageTagMap"
      :tagMap="tagMap"
      :updateTagManagement="updateTagManagement"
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
      @close="cancelTypeChange"
    />
  </div>
</template>

<script lang="ts">
import { defineComponent, ref, onMounted, onUnmounted, computed } from 'vue'
import { Ship, ExpandedShip } from '@/types/interfaces'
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
import { useShips } from '@/composables/useShips'
import { hasSpGroupSplit, getSpGroupSplitSiblings } from '@/utils/shipSort'
import { useTagManagement } from '@/composables/useTagManagement'
import { useMasterDataStatus } from '@/composables/useMasterDataStatus'
import { HEADER_SLOT_IDS, headerSlotSelector } from '@/constants/tableHeaderSlots'
import { tagManageTableWidth } from '@/constants/tagManageColumns'
import { shipListTableWidth, SHOW_LIBRARY_ID } from '@/constants/shipListColumns'
import { ATTACK_SOURCE, ATTACK_SOURCE_LABEL } from '@/constants/attackSource'

export default defineComponent({
  components: {
    ShipFilterTabs,
    TableTitle,
    ShipListTable,
    ShipModal,
    AttackTable,
    TagManageTable,
    EventSelect,
    ThemeSelector,
    DatasetTabs,
    DatasetControlBar,
    BaseDialog,
    FairyTips
  },
  setup() {
    const { theme, handleThemeChange } = useTheme()
    const {
      allShips,
      filters,
      selectedFilterIds,
      ships,
      expandedShips,
      shipsToDisplay,
      fetchShips,
      fetchFilters,
      toggleFilter,
      toggleAllFilters,
      isAllSelected,
      handleShipFilterChange,
      filteredShipsFromSearch,
      isSearchActive,
      loadUserShips,
      incrementShipCount,
      decrementShipCount,
      userShipMap,
      updateShipVariant,
      getOwnershipCount
    } = useShips()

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
    const scrollRef = ref<HTMLElement | null>(null)
    const scrollPositions = ref<{ [key: string]: number }>({})

    // Refs for table containers
    const tagManageContainerRef = ref<HTMLElement | null>(null)
    const shipListContainerRef = ref<HTMLElement | null>(null)
    const attackContainerRef = ref<HTMLElement | null>(null)

    const sortedShipsFromAttackTable = ref<ExpandedShip[]>([])
    const selectedEventId = ref<number | null>(null)
    const loading = ref(false)
    const shipListDisplayMode = ref<'detail' | 'nameOnly'>('nameOnly')
    const showUnownedShips = ref(true)
    const attackSortByMode = ref<string>('area')
    const attackIsAllExpanded = ref<boolean>(false)

    // Dynamic scaling
    const scaleFactor = ref(1)

    // 小画面向けPC推奨バナー(セッション中に一度閉じたら再表示しない)
    const MOBILE_NOTICE_WIDTH = 768
    const windowWidth = ref(window.innerWidth)
    const mobileNoticeDismissed = ref(sessionStorage.getItem('mobile-notice-dismissed') === '1')
    const showMobileNotice = computed(
      () => windowWidth.value < MOBILE_NOTICE_WIDTH && !mobileNoticeDismissed.value,
    )
    const dismissMobileNotice = () => {
      mobileNoticeDismissed.value = true
      sessionStorage.setItem('mobile-notice-dismissed', '1')
    }

    // マスタデータ取得失敗の案内
    const {
      status: masterStatus,
      visible: masterStatusVisible,
      dismiss: dismissMasterStatus,
    } = useMasterDataStatus()

    // Initialize tag management with expandedShips
    const { tagManagementData, stageOptions, stageTagMap, tagMap, updateTagManagement } = useTagManagement(selectedEventId, expandedShips)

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

    const handleDisplayModeChange = (mode: 'detail' | 'nameOnly') => {
      shipListDisplayMode.value = mode
    }

    // 制御札管理の表示切替はコメント欄の出し入れのみ(既定は非表示)
    const tagManageShowComment = ref(false)
    const handleTagManageShowCommentChange = (show: boolean) => {
      tagManageShowComment.value = show
    }

    // ヘッダ帯は縦スクロールしないので、横方向だけ本体に追従させる。
    // scrollLeft ではなく transform で動かすので、帯側の内容幅が本体と1pxずれても破綻しない。
    const headBandRef = ref<HTMLElement | null>(null)
    const headBandInnerRef = ref<HTMLElement | null>(null)
    const syncHeadBandScroll = (scrollLeft: number) => {
      if (!headBandInnerRef.value) return
      headBandInnerRef.value.style.transform = `translateX(${-scrollLeft}px)`
    }

    const handleLoading = (isLoading: boolean) => {
      loading.value = isLoading
    }

    const handleSortedShipsUpdate = (updated: ExpandedShip[]) => {
      sortedShipsFromAttackTable.value = updated
    }

    const handleEventSelected = (eventId: number) => {
      selectedEventId.value = eventId
    }

    const handleSortModeUpdate = (mode: string) => {
      attackSortByMode.value = mode
    }

    const handleIsAllExpandedUpdate = (expanded: boolean) => {
      attackIsAllExpanded.value = expanded
    }

    const attackTableRef = ref<InstanceType<typeof AttackTable> | null>(null)

    const handleToggleSortMode = () => {
      if (attackTableRef.value?.toggleSortMode) {
        attackTableRef.value.toggleSortMode()
      }
    }

    const handleToggleAllStages = () => {
      if (attackTableRef.value?.toggleAllStages) {
        attackTableRef.value.toggleAllStages()
      }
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

    const onScroll = () => {
      if (scrollRef.value) {
        const scrollTop = scrollRef.value.scrollTop
        scrollPositions.value = { ...scrollPositions.value, main: scrollTop }
        syncHeadBandScroll(scrollRef.value.scrollLeft)
      }
    }

    // Handle window resize (includes zoom changes)
    const handleResize = () => {
      // Calculate scale factor based on window width
      // Base width 1500px, min scale 0.7, max scale 1.0
      const baseWidth = 1500
      const currentWidth = window.innerWidth
      scaleFactor.value = Math.max(0.7, Math.min(1, currentWidth / baseWidth))
      windowWidth.value = currentWidth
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

    return {
      filters,
      selectedFilterIds,
      isAllSelected,
      toggleFilter,
      toggleAllFilters,
      allShips,
      ships,
      expandedShips,
      modalShips,
      modalVisible,
      modalShipIndex,
      openModal,
      closeModal,
      scrollRef,
      scrollPositions,
      onScroll,
      showMobileNotice,
      dismissMobileNotice,
      masterStatus,
      masterStatusVisible,
      dismissMasterStatus,
      sortedShipsFromAttackTable,
      handleSortedShipsUpdate,
      selectedEventId,
      handleEventSelected,
      loading,
      handleLoading,
      headBandRef,
      headBandInnerRef,
      headerSlotIds: HEADER_SLOT_IDS,
      headerSlotSelectors: {
        tagManage: headerSlotSelector('tagManage'),
        shipList: headerSlotSelector('shipList'),
        attack: headerSlotSelector('attack'),
      },
      modalHasSpGroupSplit,
      modalSpGroupSiblings,
      shipsToDisplay,
      handleShipFilterChange,
      theme,
      handleThemeChange,
      shipListDisplayMode,
      handleDisplayModeChange,
      attackSortByMode,
      attackIsAllExpanded,
      attackSource: ATTACK_SOURCE,
      attackSourceLabel: ATTACK_SOURCE_LABEL,
      showUnownedShips,
      handleToggleSortMode,
      handleToggleAllStages,
      attackTableRef,
      handleSortModeUpdate,
      handleIsAllExpandedUpdate,
      tagManageContainerRef,
      shipListContainerRef,
      attackContainerRef,
      scaleFactor,
      tagManagementData,
      stageOptions,
      stageTagMap,
      tagMap,
      updateTagManagement,
      filteredShipsFromTagTable,
      tagFilterActive,
      tagSortActive,
      handleTagFilterChange,
      intersectedShips,
      isTableFilterActive,
      filteredShipCount,
      filteredShipsFromSearch,
      isSearchActive,
      handleSafeShipFilterChange,
      tagManageShowComment,
      handleTagManageShowCommentChange,
      // ヘッダ帯と表本体は別々の要素なので、列の幅が1pxでも違うと横位置がずれる。
      // どちらの列にも表と同じ幅定義から算出した同じ値を与える(数値の二重管理をしない)。
      // 幅は表に合わせて固定する。タイトルやボタンが表より広くても列を広げない
      // (広がると本体側の列とずれるため。ボタンは折り返して収める)。
      tagManageColumnStyle: computed(() => {
        const w = `${tagManageTableWidth(tagManageShowComment.value)}px`
        return { width: w, minWidth: w }
      }),
      shipListColumnStyle: computed(() => {
        const w = `${shipListTableWidth(shipListDisplayMode.value, SHOW_LIBRARY_ID)}px`
        return { width: w, minWidth: w }
      }),
      incrementShipCount,
      decrementShipCount,
      shipVariantMap,
      updateShipVariant,
      handleSafeUpdateVariant,
      showTypeChangeDialog,
      typeChangeDialogMessage,
      confirmTypeChange,
      cancelTypeChange,
      handleVariantSelectFromModal,
      arriveModalShip,
      finalShips: computed(() => {
        // If an event is selected, we want to show ships in the order determined by AttackTable.
        if (selectedEventId.value) {
          // Guard: Only use the sorted list if it matches the current filtered set's size.
          // This prevents "lag" or "flicker" when clearing filters.
          if (sortedShipsFromAttackTable.value.length === intersectedShips.value.length && intersectedShips.value.length > 0) {
            return sortedShipsFromAttackTable.value
          }

          // If no ships match after filtering, return empty.
          if (isSearchActive.value || tagFilterActive.value || !isAllSelected.value) {
            return []
          }
        }

        // Fallback to active filtered list (Search + Category + Tag)
        return intersectedShips.value
      }),
      getOwnershipCount,
      isModalShipUnowned: computed(() => {
        if (!modalShips.value.length) return false
        // 所持数はグルーピングID(spGroupId)で数えている。系統ID(orig)で引くと
        // 分割行(千歳航 等)が分割元(千歳)の所持数を見てしまう。
        return getOwnershipCount(modalShips.value[0].spGroupId) === 0
      })
    }
  },
})
</script>

<style>
@import '@/assets/zoom-responsive.css';

/* ヘッダ帯と表本体は別々の要素なので、列の並びが少しでも違うと横位置がずれる。
   両方がこの1つの定義を使うことで、間隔と折り返しの指定が食い違わないようにする。 */
.tables-row {
  display: flex;
  gap: 20px;
  flex-wrap: nowrap; /* Prevent wrapping - always horizontal */
}

/* 列幅は表に合わせて固定してあるので、タイトル行のボタンが収まらない場合は
   ボタン側を折り返す(列を広げると本体側の列と横位置がずれる)。 */
.head-band-inner .flex-nowrap {
  flex-wrap: wrap;
}

/* 表のタイトル・操作・ヘッダ行の帯。縦スクロール領域の外にあるので常に見えている。
   本体の横スクロールには transform で追従する(はみ出しは overflow で隠す)。 */
.table-head-band {
  overflow: hidden;
  background: var(--bg-primary, #fff);
}

.head-band-inner {
  flex-wrap: nowrap;
  will-change: transform;
}

/* 各列のヘッダ行を列の下端に寄せる。帯の高さは最も高いヘッダで決まり、
   3表のヘッダの下端＝表本体の開始位置が必ず一致する。 */
.head-band-inner > div {
  min-height: 100%;
}

/* .tag-manage-container の min-width は tagManageColumns の列幅定義から算出して
   :style で与える(ここに数値を書くと表側の列幅とずれる) */

/* 列幅は内容に合わせて決まる(セルは nowrap)。ここで下限を作ると余白になるため min-width は置かない。 */
.list-container {
  min-width: 160px;
}

.attack-container {
  flex: 1;
  min-width: 400px; /* Minimum width for attack table */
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
