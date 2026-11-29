import { useEffect, useMemo, useState } from 'react'
import { PageHeader, ProductImage, Stars } from '../components/ui'
import { daysBetween, paoExpiry, ymd } from '../lib/date'
import { go } from '../lib/route'
import { deleteProduct, loadAllMonths, upsertProduct, useStore } from '../lib/store'
import { STATUS_LABEL, type Product } from '../lib/types'

export default function ProductDetail({ productId }: { productId: string }) {
  const s = useStore()
  const p = s.products.find((x) => x.id === productId)
  const [loadingLogs, setLoadingLogs] = useState(true)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    let alive = true
    loadAllMonths().finally(() => alive && setLoadingLogs(false))
    return () => {
      alive = false
    }
  }, [])

  const usage = useMemo(() => {
    let count = 0
    let last: string | null = null
    for (const month of Object.values(s.logs)) {
      for (const [date, day] of Object.entries(month)) {
        const n = (day.AM?.includes(productId) ? 1 : 0) + (day.PM?.includes(productId) ? 1 : 0)
        if (n) {
          count += n
          if (!last || date > last) last = date
        }
      }
    }
    return { count, last }
  }, [s.logs, productId])

  if (!p) {
    return (
      <>
        <PageHeader title="產品" left={<button onClick={() => go('/products')}>‹</button>} />
        <p className="p-6 text-center text-stone-400">{s.loaded ? '找不到這個產品' : '載入中…'}</p>
      </>
    )
  }

  const today = ymd()
  const end = p.finished_at ?? today
  const openedDays = p.opened_at ? daysBetween(p.opened_at, end) : null
  const expiry = p.opened_at && p.pao_months ? paoExpiry(p.opened_at, p.pao_months) : null
  const paoLeft = expiry ? daysBetween(today, expiry) : null

  const stats: { label: string; value: string; tone?: string }[] = [
    { label: '累計使用', value: loadingLogs && !usage.count ? '…' : `${usage.count} 次` },
    {
      label: p.status === 'finished' ? '用了幾天' : '開封天數',
      value: openedDays === null ? '—' : `${openedDays} 天`,
    },
    {
      label: 'PAO 剩餘',
      value: p.status === 'finished' || paoLeft === null ? '—' : paoLeft < 0 ? `過期 ${-paoLeft} 天` : `${paoLeft} 天`,
      tone: p.status !== 'finished' && paoLeft !== null && paoLeft < 30 ? 'text-red-500' : undefined,
    },
  ]

  const rows: [string, string | null | undefined][] = [
    ['類別', p.category],
    ['容量', p.size],
    ['價格', p.price != null ? `NT$ ${p.price.toLocaleString()}` : null],
    ['購買日', p.purchased_at],
    ['開封日', p.opened_at],
    ['用完日', p.finished_at],
    ['PAO', p.pao_months ? `${p.pao_months} 個月${expiry ? `（到 ${expiry}）` : ''}` : null],
    ['最後使用', usage.last],
    ['備註', p.notes],
  ]

  return (
    <>
      <PageHeader
        title=""
        left={
          <button className="text-sm text-stone-500" onClick={() => go('/products')}>
            ‹ 產品庫
          </button>
        }
        right={
          <button className="text-sm font-bold text-rose-ink dark:text-rose-300" onClick={() => go(`/products/${p.id}/edit`)}>
            編輯
          </button>
        }
      />
      <div className="space-y-4 px-4">
        <div className="flex items-center gap-4">
          <ProductImage product={p} className="card h-28 w-28 shrink-0 rounded-2xl" />
          <div className="min-w-0">
            <div className="text-sm text-stone-400">{p.brand}</div>
            <h2 className="text-xl font-bold leading-snug">{p.name}</h2>
            <span className="mt-1 inline-block rounded-full bg-rose-ink/10 px-2.5 py-0.5 text-xs font-semibold text-rose-ink dark:bg-rose-300/15 dark:text-rose-200">
              {STATUS_LABEL[p.status]}
            </span>
            <div className="mt-2">
              <Stars value={p.stars} onChange={(v) => upsertProduct({ ...p, stars: v }, false)} />
            </div>
          </div>
        </div>

        {p.image_status === 'pending' && (
          <p className="card px-4 py-3 text-sm text-stone-500">⏳ 正在用商品網址抓圖，通常 1–2 分鐘後重新開啟 App 就會出現。</p>
        )}
        {p.image_status === 'failed' && (
          <button
            onClick={() => go(`/products/${p.id}/edit`)}
            className="card w-full px-4 py-3 text-left text-sm text-amber-700 dark:text-amber-300"
          >
            ⚠️ 圖片抓取失敗，點此上傳照片或換一個網址
            {p.image_error && <span className="block text-xs text-stone-400">原因：{p.image_error}</span>}
          </button>
        )}

        <div className="grid grid-cols-3 gap-2">
          {stats.map((x) => (
            <div key={x.label} className="card px-2 py-3 text-center">
              <div className={`text-lg font-bold ${x.tone ?? ''}`}>{x.value}</div>
              <div className="text-xs text-stone-400">{x.label}</div>
            </div>
          ))}
        </div>

        <dl className="card divide-y divide-stone-100 px-4 dark:divide-white/10">
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="flex gap-4 py-2.5 text-sm">
                <dt className="w-16 shrink-0 text-stone-400">{k}</dt>
                <dd className="min-w-0 flex-1 whitespace-pre-wrap break-words">{v}</dd>
              </div>
            ))}
          {p.source_url && (
            <div className="flex gap-4 py-2.5 text-sm">
              <dt className="w-16 shrink-0 text-stone-400">網址</dt>
              <dd className="min-w-0 flex-1 truncate">
                <a href={p.source_url} target="_blank" rel="noreferrer" className="text-rose-ink underline dark:text-rose-300">
                  {p.source_url}
                </a>
              </dd>
            </div>
          )}
        </dl>

        <Reviews product={p} />

        {confirmDelete ? (
          <div className="card space-y-3 p-4 text-center">
            <p className="text-sm">確定要刪除「{p.name}」？打卡紀錄會保留，但月曆上會顯示為已刪除的產品。</p>
            <div className="flex gap-2">
              <button className="btn btn-ghost flex-1" onClick={() => setConfirmDelete(false)}>
                取消
              </button>
              <button
                className="btn btn-danger flex-1"
                onClick={() => {
                  deleteProduct(p)
                  go('/products', true)
                }}
              >
                刪除
              </button>
            </div>
          </div>
        ) : (
          <button className="btn btn-danger w-full" onClick={() => setConfirmDelete(true)}>
            刪除產品
          </button>
        )}
      </div>
    </>
  )
}

/** 使用心得：可以隨時新增一則，依日期由新到舊排列 */
function Reviews({ product }: { product: Product }) {
  const [text, setText] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)
  const reviews = [...(product.reviews ?? [])].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))

  const add = () => {
    const t = text.trim()
    if (!t) return
    const r = { id: Date.now().toString(36), date: ymd(), text: t }
    upsertProduct({ ...product, reviews: [...(product.reviews ?? []), r] }, false)
    setText('')
  }

  const remove = (id: string) => {
    upsertProduct({ ...product, reviews: (product.reviews ?? []).filter((r) => r.id !== id) }, false)
    setDeleting(null)
  }

  return (
    <section className="card space-y-3 p-4">
      <h3 className="font-bold">使用心得</h3>
      <textarea
        className="field min-h-24 text-sm"
        placeholder="質地、妝效、膚況變化、會不會回購…"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button className="btn btn-primary w-full" onClick={add} disabled={!text.trim()}>
        新增心得
      </button>
      {reviews.length > 0 && (
        <ul className="divide-y divide-stone-100 dark:divide-white/10">
          {reviews.map((r) => (
            <li key={r.id} className="py-3">
              <div className="mb-1 flex items-center justify-between text-xs text-stone-400">
                <span>
                  {r.date}
                  {product.opened_at && r.date >= product.opened_at && `・開封第 ${daysBetween(product.opened_at, r.date) + 1} 天`}
                </span>
                {deleting === r.id ? (
                  <span className="flex gap-3">
                    <button onClick={() => setDeleting(null)}>取消</button>
                    <button className="font-semibold text-red-500" onClick={() => remove(r.id)}>
                      確定刪除
                    </button>
                  </span>
                ) : (
                  <button onClick={() => setDeleting(r.id)}>刪除</button>
                )}
              </div>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{r.text}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
