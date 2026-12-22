// サイトが使うコレクション(＝スプレッドシートのタブ)と、各ドキュメントを一意に識別するキー(自然キー)。
// ビルド時に「キーが空欄でない・重複しない」ことを検証する(scripts/lib/validate.mjs)。
// byEvent: true のものは、イベントごとに分けて出力し、画面が必要なときだけ読む。
export const COLLECTIONS = {
  shiplist: { key: ['bannerId'] },
  filter: { key: ['filterId'] },
  eventinfo: { key: ['eventId'] },
  eventmap: { key: ['eventId', 'mapId'], byEvent: true },
  tags: { key: ['eventId', 'tagId'], byEvent: true },
  maintable: { key: ['eventId', 'spGroupId|orig'], byEvent: true },
  eqattack: { key: ['eventId', 'eqId'], byEvent: true },
  eqrate: { key: ['eventId', 'grp', 'slot', 'count'], byEvent: true }, // 同じ組でも積んだ数で倍率が変わる
  changelogs: { key: ['c_logId'] },
  fairy_comment: { key: ['fc_id'] },
  // qa_id 列を追加するまでは id 列(移行元の Firestore ドキュメントID)で代用する
  qasheet: { key: ['qa_id|_id'] },
}
