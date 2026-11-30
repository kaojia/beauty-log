// 比對產品是不是「差不多同一款」：給防重複提醒和購物前查詢用
import type { Product } from './types'

/** 轉小寫、去掉空白與標點，中英文都保留 */
export function norm(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s\-_/·・.,，、()（）[\]【】'’"“”&+＋!！?？:：;；#%]/g, '')
}

/** 拆成比對用的詞：英文、數字一段一段，中文每兩個字一組 */
function tokens(s: string): Set<string> {
  const out = new Set<string>()
  const t = (s || '').toLowerCase().normalize('NFKC')
  for (const m of t.matchAll(/[a-z]+|\d+(?:\.\d+)?/g)) if (m[0].length >= 2 || /\d/.test(m[0])) out.add(m[0])
  const han = t.replace(/[^一-鿿]/g, '')
  for (let i = 0; i < han.length - 1; i++) out.add(han.slice(i, i + 2))
  return out
}

/** 品牌是否相同（「Kiss Me 奇士美」和「kiss me」也算） */
export function sameBrand(a: string, b: string): boolean {
  const x = norm(a)
  const y = norm(b)
  if (!x || !y) return false
  return x === y || x.includes(y) || y.includes(x)
}

/** 0～1，越高越像 */
export function similarity(a: Pick<Product, 'brand' | 'name'>, b: Pick<Product, 'brand' | 'name'>): number {
  if (!sameBrand(a.brand, b.brand)) return 0
  const na = norm(a.name)
  const nb = norm(b.name)
  if (!na || !nb) return 0.3
  if (na === nb) return 1
  if (na.includes(nb) || nb.includes(na)) return 0.9
  const ta = tokens(a.name)
  const tb = tokens(b.name)
  if (!ta.size || !tb.size) return 0.3
  let hit = 0
  ta.forEach((x) => tb.has(x) && hit++)
  return hit / Math.min(ta.size, tb.size)
}

/** 找出跟草稿很像的現有產品（排除自己），最像的在前 */
export function findSimilar(draft: Pick<Product, 'id' | 'brand' | 'name'>, all: Product[], threshold = 0.5): Product[] {
  if (!norm(draft.brand) || norm(draft.name).length < 2) return []
  return all
    .filter((p) => p.id !== draft.id)
    .map((p) => ({ p, score: similarity(draft, p) }))
    .filter((x) => x.score >= threshold)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.p)
}

/** 搜尋框：每個字詞都要出現在品牌／品名／類別／備註其中之一 */
export function matchQuery(p: Product, q: string): boolean {
  const hay = norm(`${p.brand} ${p.name} ${p.category} ${p.notes ?? ''} ${p.size ?? ''}`)
  return q
    .split(/\s+/)
    .map(norm)
    .filter(Boolean)
    .every((w) => hay.includes(w))
}
