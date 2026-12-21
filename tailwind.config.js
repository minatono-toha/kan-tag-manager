// デザイントークン(src/assets/theme.css の CSS 変数)を Tailwind の色として登録する。
// `bg-surface` / `text-fg-muted` / `bg-surface/50` のように使える。
// 半透明のテーマ用に `--名前-a`(不透明度。未指定は 1)を掛けてある。
const token = (name) => `rgb(var(--${name}) / calc(var(--${name}-a, 1) * <alpha-value>))`

const TOKENS = [
  // 面
  'surface',
  'surface-muted',
  'surface-raised',
  'surface-raised-hover',
  'surface-alt',
  'field',
  // 文字
  'fg',
  'fg-muted',
  'fg-subtle',
  'fg-subtle-hover',
  'fg-soft',
  'fg-label',
  'fg-strong',
  'hint',
  'link',
  'link-hover',
  // 罫線
  'border',
  'table-line',
  // 表
  'table-head-bg',
  'table-head-fg',
  'table-zebra',
  'row-hover',
  'row-assigned-bg',
  'row-preserve-bg',
  'row-preserve-fg',
  'accent',
  'tabs-bg',
  // ポップアップ
  'popup-bg',
  'popup-border',
  'popup-hover',
  // モーダル・ダイアログ
  'panel',
  'panel-fg',
  'panel-head',
  'panel-line',
  'panel-title',
  'panel-hover',
  'panel-well',
  'panel-answer',
  'panel-answer-line',
  'ghost-hover',
  'card-hover',
  // 艦種ボタン
  'chip-bg',
  'chip-fg',
  'chip-hover',
  'chip-line',
  // データセットのタブ
  'tab-bar-bg',
  'tab-line',
  'tab-idle-bg',
  'tab-idle-fg',
  'tab-idle-hover',
]

module.exports = {
  content: [
    './index.html', // 必要に応じてファイルパスを追加
    './src/**/*.{vue,js,ts,jsx,tsx}', // src内のすべてのVueファイルを対象に
  ],
  theme: {
    extend: {
      fontSize: {
        'xxs': '10px',
      },
      colors: Object.fromEntries(TOKENS.map((name) => [name, token(name)])),
    },
  },
  plugins: [],
}
