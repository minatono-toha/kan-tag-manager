<template>
  <!-- 3表(札管理・艦船情報・特攻情報)共通の外枠。見出し部と本体部は別々のルート(フラグメント)で、
       App の grid が別の行のセルに置く。見出しと本体は別の table なので、同じ colgroup と
       同じ表幅(widths)を両方に与えて列を揃える。 -->
  <div class="table-head-cell flex flex-col">
    <!-- 見出しの上のタイトル・操作ボタン -->
    <slot name="head" />
    <div class="mt-auto relative">
      <!-- 見出しの表のすぐ上に重ねて出す注記(高さを取らない。各表が位置と見た目を決める) -->
      <slot name="above-table" />
      <table ref="headTable" :class="['data-table', 'data-table--head', 'text-sm', tableClass, { 'data-table--lined': rowLines }]" :style="headStyle">
        <TableColgroup v-if="!autoHead && widths.length" :widths="widths" />
        <thead>
          <slot name="thead" />
        </thead>
      </table>
    </div>
  </div>

  <div class="table-body-cell">
    <slot v-if="loading" name="loading">
      <div>読み込み中...</div>
    </slot>
    <table v-else :class="['data-table', 'data-table--body', 'text-sm', tableClass, { 'data-table--lined': rowLines }]" :style="bodyStyle">
      <TableColgroup v-if="widths.length" :widths="widths" />
      <tbody>
        <slot name="rows" />
      </tbody>
    </table>
    <!-- 絞り込みポップアップなど、表の外に出す部品 -->
    <slot />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { CSSProperties } from 'vue'
import { TABLE_STYLE } from '@/constants/tableStyle'
import TableColgroup from '@/components/common/TableColgroup.vue'

const props = withDefaults(
  defineProps<{
    // 列幅(px)。見出しにも本体にも同じ値で colgroup を出し、表幅は合計になる。
    // 空なら colgroup を出さず、表は内容に合わせた自動幅になる。
    widths?: readonly number[]
    // 見出しだけは colgroup を使わず自動幅にする(特攻表: 札名の幅で列幅が決まる)
    autoHead?: boolean
    // 見出し行の高さの下限を揃える(3表の見出しの高さを合わせたい表だけ)
    tallHead?: boolean
    // 行ごとの罫線・縞・割当/温存の行色を使う(札管理・艦船情報)
    rowLines?: boolean
    loading?: boolean
    // 表ごとの識別・個別スタイル用のクラス
    tableClass?: string
  }>(),
  { widths: () => [] },
)

// 見出しの table。特攻表が列幅の実測に使う。
const headTable = ref<HTMLTableElement | null>(null)
defineExpose({ headTable })

// セル・行のサイズは TABLE_STYLE を CSS 変数で渡し、CSS 側(下の <style>)で適用する
const sizeVars = computed<CSSProperties>(() => {
  const vars: Record<string, string> = {
    '--dt-pad': TABLE_STYLE.padding,
    '--dt-body-pad': TABLE_STYLE.bodyPadding,
    '--dt-font': TABLE_STYLE.fontSize,
    '--dt-row-h': `${TABLE_STYLE.rowHeight}px`,
  }
  if (props.tallHead) vars['--dt-head-h'] = `${TABLE_STYLE.headerHeight}px`
  return vars
})

const fixedLayout = computed<CSSProperties>(() =>
  props.widths.length
    ? {
        tableLayout: 'fixed',
        width: `${props.widths.reduce((total, w) => total + w, 0)}px`,
      }
    : {},
)

const headStyle = computed<CSSProperties>(() =>
  props.autoHead ? sizeVars.value : { ...sizeVars.value, ...fixedLayout.value },
)
const bodyStyle = computed<CSSProperties>(() => ({ ...sizeVars.value, ...fixedLayout.value }))
</script>

<style>
/* 子コンポーネントのスロットに入るセルにも効かせるため、scoped にしない(.data-table 配下に限定)。
   overflow:hidden は使わない。祖先に overflow が付くと子孫の position:sticky が
   効かなくなり、ヘッダのスクロール固定が死ぬため。
   罫線はすべて inset shadow で描くので、border-collapse は separate + spacing 0 で足りる
   (collapse は sticky なヘッダで罫線が消える不具合があるため避ける)。 */
.data-table {
  border-collapse: separate;
  border-spacing: 0;
  border: 0 !important;
  box-shadow: 0 0 0 1px var(--table-border, #e5e7eb);
}

.data-table th,
.data-table td {
  border: 0 !important;
  white-space: nowrap;
}

.data-table thead th {
  padding: var(--dt-pad);
  font-size: var(--dt-font);
  /* table-cell の height は「下限」として働く。tallHead の表同士は同じ下限なので、
     内容が短い見出し同士でも高さが揃い、高ければその分だけ自然に伸びる。 */
  height: var(--dt-head-h, auto);
}

.data-table tbody tr {
  height: var(--dt-row-h);
  font-size: var(--dt-font);
  box-sizing: border-box;
}

/* 表本体は縦方向の余白を詰める。詰めないとセルの中身(増減ボタン等)の高さが
   行の高さを上回って、行の高さの指定が効かなくなる。 */
.data-table tbody td {
  padding: var(--dt-body-pad);
}

/* --- rowLines: 行ごとの罫線 + 縞 + 割当/温存の行色 --- */

/* ヘッダの罫線は inset shadow で描く(sticky でスクロールしても消えない)。
   3本を別々のカスタムプロパティに分けているのは、「最終行かどうか」が変わっても
   規則ごとの詳細度を気にせず合成できるようにするため。 */
.data-table--lined thead th {
  box-shadow:
    var(--th-accent, 0 0 0 0 transparent),
    var(--th-bottom, 0 0 0 0 transparent),
    var(--th-right, 0 0 0 0 transparent);
}

.data-table--lined thead tr:last-child th {
  --th-bottom: inset 0 -1px 0 var(--table-border, #e5e7eb);
}

.data-table--lined thead th:not(:last-child) {
  --th-right: inset -1px 0 0 var(--table-border, #e5e7eb);
}

/* 絞り込み中の列: セル全体の塗りではなく上端のアクセント線で示す */
.data-table--lined thead th.filter-active {
  --th-accent: inset 0 2px 0 var(--table-accent, #6366f1);
}

.data-table--lined tbody tr {
  box-shadow: inset 0 -1px 0 var(--table-border, #e5e7eb);
}

.data-table--lined tbody tr:last-child {
  box-shadow: none;
}

/* 縦の罫線は最終列を除く(表の外周と二重にならないように) */
.data-table--lined tbody td:not(:last-child) {
  box-shadow: inset -1px 0 0 var(--table-border, #e5e7eb);
}

.data-table--lined tbody tr:nth-child(even):not(.row-assigned):not(.row-preserve) {
  background-color: var(--table-zebra-bg, #fafbfc);
}

.data-table--lined .row-assigned {
  background-color: var(--bg-row-assigned) !important;
  color: var(--text-row-assigned) !important;
  box-shadow:
    inset 3px 0 0 var(--table-accent, #6366f1),
    inset 0 -1px 0 var(--table-border, #e5e7eb) !important;
}

.data-table--lined .row-preserve {
  background-color: var(--bg-row-preserve) !important;
  color: var(--text-row-preserve) !important;
  box-shadow:
    inset 3px 0 0 #3b82f6,
    inset 0 -1px 0 var(--table-border, #e5e7eb) !important;
}
</style>
