import { useEffect, useMemo, useState } from 'react'
import { Empty, PageHeader, ProductImage, Stars } from '../components/ui'
import { go } from '../lib/route'
import { upsertProduct, useStore } from '../lib/store'
import { ymd } from '../lib/date'
import { CATEGORY_ICON, STATUS_LABEL, categoryRank, type Product, type ProductStatus } from '../lib/types'

const TABS: ProductStatus[] = ['in_use', 'stock', 'finished']
const TAB_KEY = 'bl:products-tab'
const CAT_KEY = 'bl:products-cat'
const LAST_KEY = 'bl:products-last' // 最後點開的產品，回來時捲到它附近
// 待補資料篩選：缺哪個欄位
const MISSING_KEY = 'bl:products-missing'
type MissingKey = 'opened_at' | 'price' | 'purchased_at' | 'size' | 'image'
const MISSING: { key: MissingKey; label: string; tabs: ProductStatus[]; test: (p: Product) => boolean }[] = [
  { key: 'opened_at', label: '開封日', tabs: ['in_use', 'finished'], test: (p) => !p.opened_at },
  { key: 'price', label: '價格', tabs: ['in_use', 'stock', 'finished'], test: (p) => p.price == null },
  { key: 'purchased_at', label: '購買日', tabs: ['in_use', 'stock', 'finished'], test: (p) => !p.purchased_at },
  { key: 'size', label: '容量', tabs: ['in_use', 'stock', 'finished'], test: (p) => !p.size?.trim() },
  { key: 'image', label: '圖片', tabs: ['in_use', 'stock', 'finished'], test: (p) => !p.image && p.image_status !== 'pending' },
]

// 收合的類別（記在這台裝置，三個狀態分頁共用）
const COLLAPSE_KEY = 'bl:products-collapsed'
function loadCollapsed(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(COLLAPSE_KEY) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

export default function ProductsPage() {
  const s = useStore()
  const [tab, setTab] = useState<ProductStatus>(() => (sessionStorage.getItem(TAB_KEY) as ProductStatus) || 'in_use')
  const [q, setQ] = useState('')
  const [missing, setMissingState] = useState<MissingKey | ''>(() => (sessionStorage.getItem(MISSING_KEY) as MissingKey) || '')
  // 這次補好的先留在清單上，不然一填完就從眼前消失
  const [keep, setKeep] = useState<Set<string>>(new Set())
  const setMissing = (k: MissingKey | '') => {
    setMissingState(k)
    setKeep(new Set())
    sessionStorage.setItem(MISSING_KEY, k)
  }
  const fill = (p: Product, patch: Partial<Product>) => {
    setKeep((x) => new Set(x).add(p.id))
    upsertProduct({ ...p, ...patch }, false)
  }
  const [cat, setCat] = useState(() => sessionStorage.getItem(CAT_KEY) ?? '')
  const [collapsed, setCollapsedState] = useState<string[]>(loadCollapsed)
  // 從產品頁／編輯頁回來時，捲回剛剛點的那個產品並閃一下
  const [flash, setFlash] = useState<string | null>(null)
  useEffect(() => {
    const id = sessionStorage.getItem(LAST_KEY)
    if (!id) return
    // 換頁時路由會先捲到頂端，所以等這一輪結束再捲
    const t = setTimeout(() => {
      const el =
        document.querySelector(`[data-pid="${id}"]`) ??
        document.querySelector(`[data-cat="${s.products.find((p) => p.id === id)?.category ?? ''}"]`)
      if (el) {
        el.scrollIntoView({ block: 'center' })
        setFlash(id)
        setTimeout(() => setFlash(null), 1200)
      }
    }, 50)
    return () => clearTimeout(t)
    // 只在進到產品庫時跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const setCollapsed = (next: string[]) => {
    setCollapsedState(next)
    try {
      localStorage.setItem(COLLAPSE_KEY, JSON.stringify(next))
    } catch {
      /* 存不了就只在這次有效 */
    }
  }
  const toggleCollapse = (c: string) =>
    setCollapsed(collapsed.includes(c) ? collapsed.filter((x) => x !== c) : [...collapsed, c])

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
  const missingDefs = MISSING.filter((m) => m.tabs.includes(tab))
  const activeMissing = missingDefs.find((m) => m.key === missing) ?? null

  // 依類別分組
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = inTab
      .filter((p) => !activeCat || p.category === activeCat)
      .filter((p) => !needle || `${p.brand} ${p.name} ${p.category}`.toLowerCase().includes(needle))
      .filter((p) => !activeMissing || activeMissing.test(p) || keep.has(p.id))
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
  }, [inTab, activeCat, q, activeMissing, keep])

  // 搜尋中或只看單一類別時一律展開，避免找不到東西
  const canCollapse = !q.trim() && !activeCat && !activeMissing && groups.length > 1
  const allCollapsed = canCollapse && groups.every(([c]) => collapsed.includes(c))
  const toggleAll = () => {
    const names = groups.map(([c]) => c)
    setCollapsed(allCollapsed ? collapsed.filter((c) => !names.includes(c)) : [...new Set([...collapsed, ...names])])
  }

  const count = (t: ProductStatus) => s.products.filter((p) => p.status === t).length

  return (
    <>
      <PageHeader
        title="產品庫"
        left={
          <button className="text-lg" onClick={() => go('/search')} aria-label="購物前查詢">
            🔍
          </button>
        }
      />
      <div className="space-y-3 px-4">
        <div className="seg">
          {TABS.map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => pick(t)}>
              {STATUS_LABEL[t]} <span className="text-xs opacity-60">{count(t)}</span>
            </button>
          ))}
        </div>
        <input className="field" placeholder="搜尋品牌、品名、類別" value={q} onChange={(e) => setQ(e.target.value)} />

        {/* 待補資料：只列有缺的欄位 */}
        {missingDefs.some((m) => inTab.some(m.test)) && (
          <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
            <span className="shrink-0 text-xs text-stone-400">待補</span>
            {missingDefs.map((m) => {
              const n = inTab.filter(m.test).length
              if (!n && missing !== m.key) return null
              const on = missing === m.key
              return (
                <button
                  key={m.key}
                  onClick={() => setMissing(on ? '' : m.key)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
                    on
                      ? 'bg-amber-500 text-white'
                      : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:ring-amber-700/40'
                  }`}
                >
                  缺{m.label} {n}
                  {on && ' ✕'}
                </button>
              )
            })}
          </div>
        )}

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

        {canCollapse && (
          <div className="flex justify-end">
            <button className="text-xs text-stone-400" onClick={toggleAll}>
              {allCollapsed ? '全部展開 ▾' : '全部收合 ▴'}
            </button>
          </div>
        )}

        {groups.length === 0 ? (
          <Empty>{q ? '找不到符合的產品' : `還沒有${STATUS_LABEL[tab]}的產品`}</Empty>
        ) : (
          groups.map(([c, items]) => (
            <section key={c} data-cat={c} className="scroll-mt-28 space-y-2">
              <button
                type="button"
                disabled={!canCollapse}
                onClick={() => toggleCollapse(c)}
                className="flex w-full items-center gap-1.5 pt-1 text-left text-sm font-bold text-stone-500 dark:text-stone-400"
              >
                <span>{CATEGORY_ICON[c] ?? '📦'}</span>
                {c}
                <span className="font-normal opacity-60">{items.length}</span>
                {canCollapse && (
                  <span className="ml-auto text-xs font-normal text-stone-400">{collapsed.includes(c) ? '展開 ▾' : '收合 ▴'}</span>
                )}
              </button>
              {canCollapse && collapsed.includes(c) ? (
                // 收合時顯示一排小縮圖，點了就展開
                <button type="button" onClick={() => toggleCollapse(c)} className="flex w-full gap-1.5 overflow-hidden">
                  {items.slice(0, 7).map((p) => (
                    <ProductImage key={p.id} product={p} className="h-10 w-10 shrink-0 rounded-lg" />
                  ))}
                  {items.length > 7 && (
                    <span className="flex h-10 shrink-0 items-center px-1 text-xs text-stone-400">+{items.length - 7}</span>
                  )}
                </button>
              ) : (
              <ul className="space-y-2">
                {items.map((p) => (
                  <li key={p.id}>
                    <button
                      data-pid={p.id}
                      onClick={() => {
                        sessionStorage.setItem(LAST_KEY, p.id)
                        go(`/products/${p.id}`)
                      }}
                      className={`card flex w-full items-center gap-3 p-2 text-left transition-shadow duration-500 ${
                        flash === p.id ? 'ring-2 ring-rose-400' : ''
                      }`}
                    >
                      <ProductImage product={p} className="h-16 w-16 shrink-0 rounded-xl" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs text-stone-400">{p.brand}</div>
                        <div className="truncate font-medium">{p.name}</div>
                        <div className="flex items-center gap-2 text-xs text-stone-400">
                          {p.stars ? <Stars value={p.stars} size="text-xs" /> : null}
                          {p.size && <span>{p.size}</span>}
                          {p.status === 'finished' && p.discarded && <span>🗑️ 過期丟掉</span>}
                          {p.image_status === 'pending' && <span>⏳ 抓圖中</span>}
                          {p.image_status === 'failed' && <span className="text-amber-600 dark:text-amber-300">⚠️ 抓圖失敗</span>}
                        </div>
                      </div>
                      <span className="pr-1 text-stone-300">›</span>
                    </button>
                    {activeMissing && activeMissing.key !== 'image' && <QuickFill p={p} field={activeMissing.key} onFill={fill} />}
                  </li>
                ))}
              </ul>
              )}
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

/** 待補資料：在列表上直接填，不用進編輯頁 */
function QuickFill({
  p,
  field,
  onFill,
}: {
  p: Product
  field: Exclude<MissingKey, 'image'>
  onFill: (p: Product, patch: Partial<Product>) => void
}) {
  const [text, setText] = useState(field === 'price' ? (p.price?.toString() ?? '') : field === 'size' ? p.size : '')
  const filled = field === 'price' ? p.price != null : field === 'size' ? !!p.size?.trim() : !!p[field]
  const box = 'mx-2 -mt-1 flex items-center gap-2 rounded-b-xl px-3 pb-2 pt-3 text-xs'
  const commit = () => {
    if (field === 'price') {
      const n = text.replace(/[^\d]/g, '')
      if (n && Number(n) !== p.price) onFill(p, { price: Number(n) })
    } else if (field === 'size') {
      if (text.trim() && text.trim() !== p.size) onFill(p, { size: text.trim() })
    }
  }

  if (field === 'opened_at' || field === 'purchased_at') {
    const label = field === 'opened_at' ? '開封日' : '購買日'
    return (
      <div className={`${box} ${filled ? 'bg-emerald-50 dark:bg-emerald-900/20' : 'bg-amber-50 dark:bg-amber-900/20'}`}>
        <span className="shrink-0 text-stone-500">{filled ? `✓ ${label}` : label}</span>
        <input
          type="date"
          className="field min-w-0 flex-1 py-1 text-sm"
          value={p[field] ?? ''}
          max={ymd()}
          onChange={(e) => {
            const v = e.target.value
            if (v) onFill(p, field === 'opened_at' ? { opened_at: v } : { purchased_at: v })
          }}
        />
        {field === 'opened_at' && p.purchased_at && !p.opened_at && (
          <button className="shrink-0 font-semibold text-rose-ink dark:text-rose-300" onClick={() => onFill(p, { opened_at: p.purchased_at })}>
            同購買日
          </button>
        )}
      </div>
    )
  }
  return (
    <div className={`${box} ${filled ? 'bg-emerald-50 dark:bg-emerald-900/20' : 'bg-amber-50 dark:bg-amber-900/20'}`}>
      <span className="shrink-0 text-stone-500">{filled ? `✓ ${field === 'price' ? '價格' : '容量'}` : field === 'price' ? '價格' : '容量'}</span>
      <input
        className="field min-w-0 flex-1 py-1 text-sm"
        inputMode={field === 'price' ? 'numeric' : 'text'}
        placeholder={field === 'price' ? '例如 450' : '例如 50ml、4.5g'}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
      />
    </div>
  )
}
