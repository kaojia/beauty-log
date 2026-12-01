import { categoryRank, type AppSettings, type Product } from './types'

/** 類別比較：自己排過的順序優先，其次預設使用順序 */
export function categoryCompare(settings: AppSettings) {
  const order = settings.category_order ?? []
  const rank = (c: string) => {
    const i = order.indexOf(c)
    return i < 0 ? Infinity : i
  }
  return (a: string, b: string) => {
    const d = rank(a) - rank(b)
    return (Number.isNaN(d) || d === 0 ? 0 : d) || categoryRank(a) - categoryRank(b) || a.localeCompare(b, 'zh-Hant')
  }
}

/** 產品比較：自己拖曳排過的順序優先；沒排過的依類別、品牌品名 */
export function productCompare(settings: AppSettings) {
  const order = settings.product_order ?? []
  const pos = new Map(order.map((id, i) => [id, i]))
  const cat = categoryCompare(settings)
  return (a: Product, b: Product) => {
    const ra = pos.get(a.id)
    const rb = pos.get(b.id)
    if (ra !== undefined && rb !== undefined) return ra - rb
    if (ra !== undefined) return -1 // 排過的在前，之後新加的排在後面
    if (rb !== undefined) return 1
    return cat(a.category, b.category) || `${a.brand}${a.name}`.localeCompare(`${b.brand}${b.name}`, 'zh-Hant')
  }
}

/**
 * 在某個子清單（例如某天用過的產品）拖曳後，更新全部產品的順序：
 * 子清單的產品照新順序放回它們在全部清單裡原本佔的位置，其他產品不動。
 */
export function applySubOrder(all: Product[], settings: AppSettings, subIds: string[]): string[] {
  const full = [...all].sort(productCompare(settings)).map((p) => p.id)
  const set = new Set(subIds)
  const slots = full.map((id, i) => (set.has(id) ? i : -1)).filter((i) => i >= 0)
  const next = [...full]
  slots.forEach((slot, k) => (next[slot] = subIds[k]))
  return next
}
