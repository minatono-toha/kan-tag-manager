import { reportMasterFailure } from '@/composables/useMasterDataStatus'

// サイトに同梱したマスタデータ(スプレッドシート由来)の読み込み。
// データは scripts/build-data.mjs が src/generated/data/ に書き出す(npm run dev / build の前に自動実行)。
// import.meta.glob で遅延読み込みにしているので、Vite がファイルごとに分割し、ファイル名にハッシュを付ける。
// 画面は必要になったデータだけを読み、同じファイルの2回目以降はブラウザのモジュールキャッシュから返る。

// シートの値をそのまま持つ。項目は各画面が自分の型(Ship, Event など)として扱う。
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type MasterDoc = { _id?: string } & Record<string, any>

export type GlobalCollection = 'shiplist' | 'filter' | 'eventinfo' | 'changelogs' | 'fairy_comment' | 'qasheet'
export type EventCollection = 'eventmap' | 'tags' | 'maintable' | 'eqattack' | 'eqrate'

const loaders = import.meta.glob<MasterDoc[]>('/src/generated/data/**/*.json', { import: 'default' })

const load = async (key: string, path: string, optional: boolean): Promise<MasterDoc[]> => {
  const loader = loaders[path]
  if (!loader) {
    // イベントによっては存在しないデータがある(装備特攻が無いイベントなど)
    if (optional) return []
    const error = new Error(`同梱データがありません: ${path}(npm run data:pull を実行してください)`)
    reportMasterFailure(key)
    throw error
  }
  try {
    return await loader()
  } catch (error) {
    // 公開の更新で古いファイルが消えた直後などに起きる。再読み込みで直る。
    console.error(`[masterData] ${key} を読み込めませんでした:`, error)
    reportMasterFailure(key)
    throw error
  }
}

/** 全体で1つのデータ(艦船一覧・更新履歴など) */
export const loadMaster = (name: GlobalCollection) => load(name, `/src/generated/data/${name}.json`, false)

/** イベントごとのデータ(特攻表・海域など)。そのイベントに無ければ空配列 */
export const loadEventMaster = (name: EventCollection, eventId: number) =>
  load(`${name}:${eventId}`, `/src/generated/data/events/${eventId}/${name}.json`, true)
