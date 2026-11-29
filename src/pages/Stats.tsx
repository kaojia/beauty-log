import { useMemo } from 'react'
import { PageHeader, ProductImage } from '../components/ui'
import { daysBetween, paoExpiry, ymd } from '../lib/date'
import { go } from '../lib/route'
import { useStore } from '../lib/store'
import { CATEGORY_ICON, categoryRank, type Product } from '../lib/types'

export default function StatsPage() {
  const s = useStore()
  const today = ymd()
  const thisMonth = today.slice(0, 7)
  const year = today.slice(0, 4)
  const finished = s.products.filter((p) => p.status === 'finished')

  const cards = [
    { label: '使用中', value: s.products.filter((p) => p.status === 'in_use').length },
    { label: '囤貨', value: s.products.filter((p) => p.status === 'stock').length },
    { label: `${year} 空瓶`, value: finished.filter((p) => !p.discarded && p.finished_at?.startsWith(year)).length },
    { label: '本月空瓶', value: finished.filter((p) => !p.discarded && p.finished_at?.startsWith(thisMonth)).length },
  ]

  const discardedThisYear = finished.filter((p) => p.discarded && p.finished_at?.startsWith(year)).length

  // 開封後快到期（30 天內）或已過期的使用中產品
  const expiring = useMemo(
    () =>
      s.products
        .filter((p) => p.status === 'in_use' && p.opened_at && p.pao_months)
        .map((p) => ({ p, left: daysBetween(today, paoExpiry(p.opened_at!, p.pao_months!)) }))
        .filter((x) => x.left <= 30)
        .sort((a, b) => a.left - b.left),
    [s.products, today],
  )

  // 各類別平均一瓶用幾天
  const avgDays = useMemo(() => {
    const m = new Map<string, number[]>()
    for (const p of finished) {
      if (p.discarded || !p.opened_at || !p.finished_at) continue
      const d = daysBetween(p.opened_at, p.finished_at)
      if (d < 0) continue
      m.set(p.category, [...(m.get(p.category) ?? []), d])
    }
    return [...m.entries()]
      .map(([c, ds]) => ({ c, n: ds.length, avg: Math.round(ds.reduce((a, b) => a + b, 0) / ds.length) }))
      .sort((a, b) => categoryRank(a.c) - categoryRank(b.c))
  }, [finished])

  // 空瓶牆：依用完的月份分組，新的在上
  const wall = useMemo(() => {
    const m = new Map<string, Product[]>()
    for (const p of finished) {
      const k = p.finished_at?.slice(0, 7) ?? '未記日期'
      m.set(k, [...(m.get(k) ?? []), p])
    }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  }, [finished])

  return (
    <>
      <PageHeader title="統計" />
      <div className="space-y-5 px-4 pb-6">
        <div className="grid grid-cols-2 gap-3">
          {cards.map((c) => (
            <div key={c.label} className="card p-4">
              <div className="text-3xl font-bold">{c.value}</div>
              <div className="text-sm text-stone-400">{c.label}</div>
            </div>
          ))}
        </div>

        {discardedThisYear > 0 && (
          <p className="-mt-2 text-center text-xs text-stone-400">{year} 另有 {discardedThisYear} 個過期丟掉</p>
        )}

        <section className="space-y-2">
          <h2 className="text-sm font-bold text-stone-500 dark:text-stone-400">⏰ 開封期限提醒</h2>
          {expiring.length === 0 ? (
            <p className="card px-4 py-3 text-sm text-stone-400">沒有 30 天內到期的產品 👍</p>
          ) : (
            <ul className="card divide-y divide-stone-100 dark:divide-white/10">
              {expiring.map(({ p, left }) => (
                <li key={p.id}>
                  <button onClick={() => go(`/products/${p.id}`)} className="flex w-full items-center gap-3 px-3 py-2 text-left">
                    <ProductImage product={p} className="h-11 w-11 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs text-stone-400">{p.brand}</div>
                      <div className="truncate text-sm">{p.name}</div>
                    </div>
                    <span className={`shrink-0 text-sm font-bold ${left < 0 ? 'text-red-500' : 'text-amber-600 dark:text-amber-400'}`}>
                      {left < 0 ? `過期 ${-left} 天` : `剩 ${left} 天`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="text-sm font-bold text-stone-500 dark:text-stone-400">📏 平均一瓶用多久</h2>
          {avgDays.length === 0 ? (
            <p className="card px-4 py-3 text-sm text-stone-400">有開封日的產品空瓶後，這裡會算出各類別平均用幾天。</p>
          ) : (
            <ul className="card divide-y divide-stone-100 px-4 dark:divide-white/10">
              {avgDays.map((x) => (
                <li key={x.c} className="flex items-center justify-between py-2.5 text-sm">
                  <span>
                    {CATEGORY_ICON[x.c] ?? '📦'} {x.c}
                    <span className="ml-1 text-xs text-stone-400">（{x.n} 瓶）</span>
                  </span>
                  <span className="font-bold">{x.avg} 天</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-bold text-stone-500 dark:text-stone-400">🫙 空瓶牆</h2>
          {wall.length === 0 ? (
            <p className="card px-4 py-3 text-sm text-stone-400">還沒有空瓶。在產品頁按「我用完了」，就會出現在這裡。</p>
          ) : (
            wall.map(([month, list]) => (
              <div key={month} className="space-y-2">
                <div className="text-xs font-semibold text-stone-400">
                  {month === '未記日期' ? month : `${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月`}・{list.length} 個
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {list.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => go(`/products/${p.id}`)}
                      className="card relative overflow-hidden"
                      title={`${p.brand} ${p.name}${p.discarded ? '（過期丟掉）' : ''}`}
                    >
                      <ProductImage product={p} className={`aspect-square w-full ${p.discarded ? 'opacity-50 grayscale' : ''}`} />
                      {p.discarded && <span className="absolute bottom-0.5 right-1 text-sm">🗑️</span>}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </section>
      </div>
    </>
  )
}
