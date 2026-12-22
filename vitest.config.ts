import { mergeConfig, defineConfig, configDefaults } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      setupFiles: ['./vitest.setup.ts'],
      exclude: [...configDefaults.exclude, 'e2e/**'],
      // Windows で小文字ドライブレター(d:\)のパスから実行すると、変換結果のファイルキャッシュが
      // 原因で vitest が失敗する(Cannot read properties of undefined (reading 'config'))ため無効化する。
      fsModuleCache: false,
    },
  }),
)
