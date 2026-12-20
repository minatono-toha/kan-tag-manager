import type { Ship } from '@/types/interfaces'

// 対地装備(shiplist.ground_atk)の表示文言。値は形態(bannerId)ごとに異なる。
// 4〜6 は「今の形態では不可だが、改装を進めれば装備できる」。
// 艦一覧の表示・絞り込みの選択肢・艦モーダルで共通に使う(文言を二重管理しない)。
export const GROUND_ATK_LABELS = [
  '-',
  '大発系のみ',
  '内火艇のみ',
  '大発系・内火艇OK',
  '(改造後)大発系のみ',
  '(改造後)内火艇のみ',
  '(改造後)大発系・内火艇OK',
]

export const groundAtkLabel = (ship: Ship): string => GROUND_ATK_LABELS[ship.ground_atk ?? 0] ?? '-'
