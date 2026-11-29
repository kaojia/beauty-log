import { useMemo, useState } from 'react'
import { Empty, PageHeader, ProductImage, Stars } from '../components/ui'
import { go } from '../lib/route'
import { useStore } from '../lib/store'
import { CATEGORY_ICON, STATUS_LABEL, categoryRank, type Product, type ProductStatus } from '../lib/types'

const TABS: ProductStatus[] = ['in_use', 'stock', 'finished']
const TAB_KEY = 'bl:products-tab'
const CAT_KEY = 'bl:products-cat'

export default function ProductsPage() {
  const s = useStore()
  const [tab, setTab] = useState<ProductStatus>(() => (sessionStorage.getItem(TAB_KEY) as ProductStatus) || 'in_use')
  const [q, setQ] = useState('')
  const [cat, setCat] = useState(() => sessionStorage.getItem(CAT_KEY) ?? '')

  const pick = (t: ProductStatus) => {
    setTab(t)
    sessionStorage.setItem(TAB_KEY, t)
  }

  const pickCat = (c: string) => {
    setCat(c)
    sessionStorage.setItem(CAT_KEY, c)
  }

  const inTab = useMemo(() => s.products.filter((p) => p.status === tab), [s.products, tab])

  // 目前分頁裡有的類別（含數量），依使用順序排列
  const cats = useMemo(() => {
    const m = new Map<string, number>()
    inTab.forEach((p) => m.set(p.category, (m.get(p.category) ?? 0) + 1))
    return [...m.entries()].sort((a, b) => categoryRank(a[0]) - categoryRank(b[0]))
  }, [inTab])
  const activeCat = cats.some(([c]) => c === cat) ? cat : ''

  // 依類別分組
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = inTab
      .filter((p) => !activeCat || p.category === activeCat)
      .filter((p) => !needle || `${p.brand} ${p.name} ${p.category}`.toLowerCase().includes(needle))
      .sort(
        (a, b) =>
          categoryRank(a.category) - categoryRank(b.category) ||
          a.category.localeCompare(b.category, 'zh-Hant') ||
          `${a.brand}${a.name}`.localeCompare(`${b.brand}${b.name}`, 'zh-Hant'),
      )
    const out: [string, Product[]][] = []
    for (const p of list) {
      const last = out[out.length - 1]
      if (last && last[0] === p.category) last[1].push(p)
      else out.push([p.category, [p]])
    }
    return out
  }, [inTab, activeCat, q])

  const count = (t: ProductStatus) => s.products.filter((p) => p.status === t).length

  return (
    <>
      <PageHeader title="產品庫" />
      <div className="space-y-3 px-4">
        <div className="seg">
          {TABS.map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => pick(t)}>
              {STATUS_LABEL[t]} <span className="text-xs opacity-60">{count(t)}</span>
            </button>
          ))}
        </div>
        <input className="field" placeholder="搜尋品牌、品名、類別" value={q} onChange={(e) => setQ(e.target.value)} />

        {cats.length > 1 && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {[['', inTab.length] as [string, number], ...cats].map(([c, n]) => (
              <button
                key={c || 'all'}
                onClick={() => pickCat(c)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium transition ${
                  activeCat === c
                    ? 'bg-rose-ink text-white'
                    : 'bg-white text-stone-600 ring-1 ring-stone-200 dark:bg-white/5 dark:text-stone-300 dark:ring-white/10'
                }`}
              >
                {c ? `${CATEGORY_ICON[c] ?? '📦'} ${c}` : '全部'} <span className="text-xs opacity-60">{n}</span>
              </button>
            ))}
          </div>
        )}

        {groups.length === 0 ? (
          <Empty>{q ? '找不到符合的產品' : `還沒有${STATUS_LABEL[tab]}的產品`}</Empty>
        ) : (
          groups.map(([c, items]) => (
            <section key={c} className="space-y-2">
              <h2 className="flex items-center gap-1.5 pt-1 text-sm font-bold text-stone-500 dark:text-stone-400">
                <span>{CATEGORY_ICON[c] ?? '📦'}</span>
                {c}
                <span className="font-normal opacity-60">{items.length}</span>
              </h2>
              <ul className="space-y-2">
                {items.map((p) => (
                  <li key={p.id}>
                    <button onClick={() => go(`/products/${p.id}`)} className="card flex w-full items-center gap-3 p-2 text-left">
                      <ProductImage product={p} className="h-16 w-16 shrink-0 rounded-xl" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs text-stone-400">{p.brand}</div>
                        <div className="truncate font-medium">{p.name}</div>
                        <div className="flex items-center gap-2 text-xs text-stone-400">
                          {p.stars ? <Stars value={p.stars} size="text-xs" /> : null}
                          {p.size && <span>{p.size}</span>}
                          {p.image_status === 'pending' && <span>⏳ 抓圖中</span>}
                          {p.image_status === 'failed' && <span className="text-amber-600 dark:text-amber-300">⚠️ 抓圖失敗</span>}
                        </div>
                      </div>
                      <span className="pr-1 text-stone-300">›</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20">
        <div className="mx-auto flex max-w-md justify-end px-4">
          <button
            onClick={() => go('/products/new')}
            className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-ink text-3xl text-white shadow-lg active:scale-95"
            aria-label="新增產品"
          >
            ＋
          </button>
        </div>
      </div>
    </>
  )
}
