import { useMemo, useState } from 'react'
import { Empty, PageHeader, ProductImage } from '../components/ui'
import { go } from '../lib/route'
import { useStore } from '../lib/store'
import { STATUS_LABEL, type ProductStatus } from '../lib/types'

const TABS: ProductStatus[] = ['in_use', 'stock', 'finished']
const TAB_KEY = 'bl:products-tab'

export default function ProductsPage() {
  const s = useStore()
  const [tab, setTab] = useState<ProductStatus>(() => (sessionStorage.getItem(TAB_KEY) as ProductStatus) || 'in_use')
  const [q, setQ] = useState('')

  const pick = (t: ProductStatus) => {
    setTab(t)
    sessionStorage.setItem(TAB_KEY, t)
  }

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return s.products
      .filter((p) => p.status === tab)
      .filter((p) => !needle || `${p.brand} ${p.name} ${p.category}`.toLowerCase().includes(needle))
      .sort((a, b) => a.category.localeCompare(b.category, 'zh-Hant') || a.name.localeCompare(b.name, 'zh-Hant'))
  }, [s.products, tab, q])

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

        {list.length === 0 ? (
          <Empty>{q ? '找不到符合的產品' : `還沒有${STATUS_LABEL[tab]}的產品`}</Empty>
        ) : (
          <ul className="space-y-2">
            {list.map((p) => (
              <li key={p.id}>
                <button onClick={() => go(`/products/${p.id}`)} className="card flex w-full items-center gap-3 p-2 text-left">
                  <ProductImage product={p} className="h-16 w-16 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs text-stone-400">
                      {p.brand}
                      {p.brand && p.category ? ' · ' : ''}
                      {p.category}
                    </div>
                    <div className="truncate font-medium">{p.name}</div>
                    {(p.size || p.image_status === 'pending' || p.image_status === 'failed') && (
                      <div className="text-xs text-stone-400">
                        {p.size}
                        {p.image_status === 'pending' && <span className="ml-1">⏳ 抓圖中</span>}
                        {p.image_status === 'failed' && <span className="ml-1 text-amber-600 dark:text-amber-300">⚠️ 抓圖失敗</span>}
                      </div>
                    )}
                  </div>
                  <span className="pr-1 text-stone-300">›</span>
                </button>
              </li>
            ))}
          </ul>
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
