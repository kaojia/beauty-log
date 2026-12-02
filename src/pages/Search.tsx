// 購物前查詢：在店裡打幾個字，馬上看到手上有沒有、還剩幾瓶、上次用完覺得怎樣
import { useMemo, useState } from 'react'
import { PageHeader, ProductImage, Stars } from '../components/ui'
import { daysBetween, useBy, ymd } from '../lib/date'
import { back, go } from '../lib/route'
import { matchQuery } from '../lib/similar'
import { useStore } from '../lib/store'
import { CATEGORY_ICON, RATING_LABEL, categoryRank, type Product, type ProductStatus } from '../lib/types'

const Q_KEY = 'bl:search-q'
const ORDER: ProductStatus[] = ['in_use', 'stock', 'finished']
const TITLE: Record<ProductStatus, string> = { in_use: '使用中', stock: '囤貨', finished: '用過' }

export default function SearchPage() {
  const s = useStore()
  const today = ymd()
  const [q, setQ] = useState(() => sessionStorage.getItem(Q_KEY) ?? '')
  const update = (v: string) => {
    setQ(v)
    sessionStorage.setItem(Q_KEY, v)
  }

  const hits = useMemo(() => (q.trim() ? s.products.filter((p) => matchQuery(p, q)) : []), [s.products, q])

  // 各類別的庫存（沒輸入時顯示；有輸入時只列命中產品的類別）
  const stockByCat = useMemo(() => {
    const m = new Map<string, { in_use: number; stock: number }>()
    for (const p of s.products) {
      if (p.status === 'finished') continue
      const x = m.get(p.category) ?? { in_use: 0, stock: 0 }
      x[p.status]++
      m.set(p.category, x)
    }
    return [...m.entries()].sort((a, b) => categoryRank(a[0]) - categoryRank(b[0]))
  }, [s.products])
  const hitCats = new Set(hits.map((p) => p.category))

  const detail = (p: Product) => {
    if (p.status === 'in_use') {
      const by = useBy(p)
      const left = by ? daysBetween(today, by) : null
      if (!p.opened_at) return left === null ? '使用中' : `使用中・${left < 0 ? `已過期 ${-left} 天` : `剩 ${left} 天到期`}`
      return `開封第 ${daysBetween(p.opened_at, today) + 1} 天${left !== null ? (left < 0 ? `・已過期 ${-left} 天` : `・剩 ${left} 天到期`) : ''}`
    }
    if (p.status === 'stock') return p.purchased_at ? `${p.purchased_at.replace(/-/g, '/')} 買的` : '囤貨中'
    const parts = [p.finished_at ? `${p.finished_at.replace(/-/g, '/')} ${p.discarded ? '丟掉' : '用完'}` : p.discarded ? '過期丟掉' : '用完了']
    if (p.opened_at && p.finished_at && !p.discarded) parts.push(`用了 ${daysBetween(p.opened_at, p.finished_at)} 天`)
    return parts.join('・')
  }

  return (
    <>
      <PageHeader title="購物前查詢" left={<button onClick={() => back('/products')}>‹</button>} />
      <div className="space-y-4 px-4 pb-8">
        <div className="relative">
          <input
            className="field pr-10 text-base"
            autoFocus
            type="text"
            enterKeyHint="search"
            value={q}
            placeholder="打品牌、品名或色號，例如 fwee、B16、防曬"
            onChange={(e) => update(e.target.value)}
          />
          {q && (
            <button className="absolute inset-y-0 right-3 text-stone-400" onClick={() => update('')} aria-label="清除">
              ✕
            </button>
          )}
        </div>

        {q.trim() && (
          <div className="card px-4 py-3 text-center">
            {hits.length === 0 ? (
              <p className="text-sm">
                <b className="text-emerald-600 dark:text-emerald-400">手上沒有這個</b>
                <span className="text-stone-400">，可以安心買</span>
              </p>
            ) : (
              <p className="text-sm">
                {ORDER.map((st) => {
                  const n = hits.filter((p) => p.status === st).length
                  return n ? (
                    <span key={st} className="mx-1.5">
                      {TITLE[st]} <b className={st === 'finished' ? '' : 'text-rose-ink dark:text-rose-300'}>{n}</b>
                    </span>
                  ) : null
                })}
              </p>
            )}
          </div>
        )}

        {ORDER.map((st) => {
          const list = hits.filter((p) => p.status === st)
          if (!list.length) return null
          return (
            <section key={st} className="space-y-2">
              <h2 className="text-sm font-bold text-stone-500 dark:text-stone-400">
                {TITLE[st]}（{list.length}）
              </h2>
              <ul className="space-y-2">
                {list.map((p) => (
                  <li key={p.id}>
                    <button onClick={() => go(`/products/${p.id}`)} className="card flex w-full items-center gap-3 p-2 text-left">
                      <ProductImage product={p} className={`h-14 w-14 shrink-0 rounded-xl ${st === 'finished' ? 'opacity-60' : ''}`} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs text-stone-400">
                          {CATEGORY_ICON[p.category] ?? '📦'} {p.brand}
                        </div>
                        <div className="line-clamp-2 text-sm font-medium leading-snug">{p.name}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-stone-400">
                          <span>{detail(p)}</span>
                          {p.stars ? <Stars value={p.stars} size="text-xs" /> : null}
                          {p.rating && (
                            <span className={p.rating === 'never_again' ? 'font-semibold text-red-500' : p.rating === 'repurchase' ? 'text-emerald-600' : ''}>
                              {RATING_LABEL[p.rating]}
                            </span>
                          )}
                          {p.reaction && <span className="font-semibold text-red-500">⚠️ 用了不舒服</span>}
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}

        <section className="space-y-2">
          <h2 className="text-sm font-bold text-stone-500 dark:text-stone-400">
            {q.trim() && hits.length ? '同類別的庫存' : '目前庫存'}
          </h2>
          <ul className="card divide-y divide-stone-100 px-4 dark:divide-white/10">
            {stockByCat
              .filter(([c]) => !q.trim() || !hits.length || hitCats.has(c))
              .map(([c, n]) => (
                <li key={c}>
                  <button className="flex w-full items-center justify-between py-2.5 text-sm" onClick={() => update(c)}>
                    <span>
                      {CATEGORY_ICON[c] ?? '📦'} {c}
                    </span>
                    <span className="text-stone-500">
                      使用中 <b>{n.in_use}</b>
                      <span className="mx-1.5 text-stone-300">·</span>
                      囤貨 <b className={n.stock ? 'text-rose-ink dark:text-rose-300' : ''}>{n.stock}</b>
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </section>
      </div>
    </>
  )
}
