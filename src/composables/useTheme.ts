import { ref } from 'vue'

export type Theme = 'light' | 'dark' | 'gradient'

const STORAGE_KEY = 'app-theme'
const THEMES: readonly Theme[] = ['light', 'dark', 'gradient']

// アプリ全体で共有する唯一のテーマ状態。どのコンポーネントから呼んでも同じ ref を返す。
const theme = ref<Theme>('light')
let initialized = false

const isTheme = (value: unknown): value is Theme =>
  typeof value === 'string' && (THEMES as readonly string[]).includes(value)

const readSavedTheme = (): Theme | null => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return isTheme(saved) ? saved : null
  } catch {
    return null
  }
}

const detectSystemTheme = (): Theme => {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

// 色は src/assets/theme.css が <html data-theme> ごとに CSS 変数で切り替える。
const applyTheme = (newTheme: Theme) => {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = newTheme
}

const initialize = () => {
  if (initialized) return
  initialized = true
  theme.value = readSavedTheme() ?? detectSystemTheme()
  applyTheme(theme.value)
}

const handleThemeChange = (newTheme: Theme) => {
  initialize()
  theme.value = newTheme
  try {
    localStorage.setItem(STORAGE_KEY, newTheme)
  } catch {
    // 保存できない環境(プライベートモード等)でも表示の切替は続ける
  }
  applyTheme(newTheme)
}

export function useTheme() {
  initialize()
  return {
    theme,
    handleThemeChange,
  }
}

/** テスト用: 状態を未初期化に戻す(次の useTheme() で読み直す)。 */
export function __resetThemeForTest() {
  initialized = false
  theme.value = 'light'
  if (typeof document !== 'undefined') {
    delete document.documentElement.dataset.theme
  }
}
