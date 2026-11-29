export type ProductStatus = 'stock' | 'in_use' | 'finished'
export type ImageStatus = 'pending' | 'done' | 'failed' | 'manual'
export type Rating = 'repurchase' | 'ok' | 'never_again'
export type Slot = 'AM' | 'PM'

export interface Product {
  id: string
  name: string
  brand: string
  category: string
  size: string
  price: number | null
  source_url: string
  image: string | null
  image_status: ImageStatus | null
  status: ProductStatus
  purchased_at: string | null
  opened_at: string | null
  finished_at: string | null
  pao_months: number | null
  barcode: string
  rating: Rating | null
  reaction: boolean
  notes: string
  image_error?: string
  /** 評分 1–5 顆星，未評分為 undefined */
  stars?: number
  /** status 為 finished 時：true 表示過期丟掉（沒用完），不算進平均使用天數 */
  discarded?: boolean
  /** 使用心得，新的在前 */
  reviews?: Review[]
}

export interface Review {
  id: string
  date: string
  text: string
}

export interface Routine {
  id: string
  name: string
  slot: Slot
  product_ids: string[]
}

/** logs/2026-11.json：{ "2026-11-29": { "AM": [...], "PM": [...] } } */
export type DayLog = Partial<Record<Slot, string[]>>
export type MonthLog = Record<string, DayLog>

// 依使用順序排列；一個類別一天通常只用一樣，月曆可以依類別篩選
export const CATEGORIES = [
  '卸妝', '洗面乳', '化妝水', '棉片', '精華', '功效精華', '乳液', '乳霜', '眼霜',
  '防曬', '底妝', '腮紅', '眉彩', '眼妝', '唇彩', '面膜', '身體保養', '洗髮護髮', '美妝工具', '其他',
] as const

export const CATEGORY_ICON: Record<string, string> = {
  卸妝: '🫧', 洗面乳: '🧼', 化妝水: '💧', 棉片: '🧻', 精華: '🧪', 功效精華: '⚗️', 乳液: '🥛', 乳霜: '🫙',
  眼霜: '👁️', 防曬: '☀️', 底妝: '🪞', 腮紅: '🌷', 眉彩: '✏️', 眼妝: '✨',
  唇彩: '💄', 面膜: '🎭', 身體保養: '🧴', 洗髮護髮: '🫧', 美妝工具: '🪮', 其他: '📦',
}

/** 類別排序用：照 CATEGORIES 的順序，自訂類別排在後面 */
export function categoryRank(c: string): number {
  const i = (CATEGORIES as readonly string[]).indexOf(c)
  return i < 0 ? CATEGORIES.length : i
}

export const STATUS_LABEL: Record<ProductStatus, string> = {
  in_use: '使用中',
  stock: '囤貨',
  finished: '空瓶',
}

export const SLOT_LABEL: Record<Slot, string> = { AM: '早上', PM: '晚上' }

export const RATING_LABEL: Record<Rating, string> = { repurchase: '會回購', ok: '普通', never_again: '不再買' }
