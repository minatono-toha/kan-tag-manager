// Ver.1.0 が Firestore の読み取りを減らすために作っていた、マスタデータのキャッシュ用 DB を消す。
// Ver.2.0 はマスタをサイトに同梱しているので使わない。中身は Firestore から作り直せるキャッシュだけで、
// 利用者のデータは入っていない(利用者のデータの DB は legacyMigration.ts のとおり読むだけで、消さない)。
// Ver.1.0 に戻した場合も、Ver.1.0 が起動時に作り直す。
export const V1_MASTER_CACHE_DB = 'KanTagManagerMasterCache'

export async function removeV1MasterCache(): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  try {
    // 無い DB を消しても害はないが、databases() があれば有るときだけ消す
    if (typeof indexedDB.databases === 'function') {
      const list = await indexedDB.databases()
      if (!list.some((d) => d.name === V1_MASTER_CACHE_DB)) return
    }
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(V1_MASTER_CACHE_DB)
      req.onsuccess = req.onerror = req.onblocked = () => resolve()
    })
  } catch (e) {
    console.warn('[legacyCleanup] Ver.1.0 のキャッシュを消せませんでした:', e)
  }
}
