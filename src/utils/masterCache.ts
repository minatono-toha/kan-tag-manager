// マスタデータ(Firestore)の読み取りを端末にキャッシュする仕組みの中核。
//
// Spark(無料枠)の読み取り上限(5万件/日)に対し、1訪問で約1,300件を読んでいたため、
// 「更新確認用の1ドキュメント(meta/version)だけを読み、値が前回と同じなら端末の保存分を使う」
// 方式にする。データを更新したら meta/version の version を書き換えると、全利用者が次回訪問時に取り直す。
//
// Firestore や IndexedDB には依存させず、テストできるよう読み取り手段を外から渡す。
// 実際の配線は src/utils/firestoreCache.ts。

/** 更新確認用ドキュメントの読み取り結果。none = ドキュメントが無い(キャッシュを使わない) */
export type VersionResult = { kind: 'version'; value: string } | { kind: 'none' }

export interface CacheEntry<T> {
  version: string
  savedAt: number
  docs: T
}

export interface CacheStorage<T> {
  get(key: string): Promise<CacheEntry<T> | undefined>
  set(key: string, entry: CacheEntry<T>): Promise<void>
}

export interface MasterCacheDeps<T> {
  /** 更新確認用ドキュメントを読む。一時的な失敗(上限超過・通信断)は例外を投げる */
  readVersion: () => Promise<VersionResult>
  storage: CacheStorage<T>
  /** 最新を取れず、端末に残っていた古いデータで代用したとき */
  onStale?: (key: string, error: unknown) => void
  /** 最新を取れず、代用できるデータも無かったとき */
  onFailure?: (key: string, error: unknown) => void
  now?: () => number
}

export function createMasterCache<T>(deps: MasterCacheDeps<T>) {
  const now = deps.now ?? Date.now

  // 更新確認は1回の画面表示につき1回だけ(全コレクションで共有する)。
  // 失敗も含めて覚えておき、同じ表示の中で何度も読みに行かない。
  let versionPromise: Promise<VersionResult | null> | null = null
  const getVersion = () => {
    versionPromise ??= deps.readVersion().catch((error) => {
      console.warn('[masterCache] 更新確認用ドキュメントを読めませんでした:', error)
      return null // null = 不明。端末の保存分は使わず、まず取得を試みる
    })
    return versionPromise
  }

  // 保存領域が使えない環境(プライベートモード等)でも本体の動作は止めない
  const safeGet = async (key: string) => {
    try {
      return await deps.storage.get(key)
    } catch (error) {
      console.warn('[masterCache] キャッシュを読めませんでした:', key, error)
      return undefined
    }
  }
  const safeSet = async (key: string, entry: CacheEntry<T>) => {
    try {
      await deps.storage.set(key, entry)
    } catch (error) {
      console.warn('[masterCache] キャッシュを保存できませんでした:', key, error)
    }
  }

  const run = async (key: string, fetcher: () => Promise<T>): Promise<T> => {
    const version = await getVersion()
    const cached = await safeGet(key)

    if (version?.kind === 'version' && cached && cached.version === version.value) {
      return cached.docs
    }

    let docs: T
    try {
      docs = await fetcher()
    } catch (error) {
      if (cached) {
        deps.onStale?.(key, error)
        return cached.docs
      }
      deps.onFailure?.(key, error)
      throw error
    }

    // 版が分かるときだけ保存する(版が不明なまま保存すると、次回に古いものを正しいと誤認しうる)
    if (version?.kind === 'version') {
      await safeSet(key, { version: version.value, savedAt: now(), docs })
    }
    return docs
  }

  // 同じキーの読み込みが同時に走ったら1回にまとめる(eventmap は3か所から読まれる)
  const inflight = new Map<string, Promise<T>>()
  const read = (key: string, fetcher: () => Promise<T>): Promise<T> => {
    const existing = inflight.get(key)
    if (existing) return existing
    const p = run(key, fetcher).finally(() => inflight.delete(key))
    inflight.set(key, p)
    return p
  }

  return { read }
}
