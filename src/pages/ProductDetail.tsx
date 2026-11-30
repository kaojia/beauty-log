import { useEffect, useMemo, useState } from 'react'
import { PageHeader, ProductImage, Sheet, Stars } from '../components/ui'
import { daysBetween, paoExpiry, ymd } from '../lib/date'
import { go } from '../lib/route'
import { deleteProduct, loadAllMonths, upsertProduct, useStore } from '../lib/store'
import { composeReview, reviewQuestions, summarizeReviews } from '../lib/reviewQuestions'
import { RATING_LABEL, STATUS_LABEL, type Product, type Rating } from '../lib/types'

export default function ProductDetail({ productId }: { productId: string }) {
  const s = useStore()
  const p = s.products.find((x) => x.id === productId)
  const [loadingLogs, setLoadingLogs] = useState(true)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [finishing, setFinishing] = useState<null | 'finish' | 'discard'>(null)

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
      label: p.status === 'finished' && !p.discarded ? '用了幾天' : '開封天數',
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
    [p.discarded ? '丟掉日' : '用完日', p.finished_at],
    ['評價', p.rating ? RATING_LABEL[p.rating] + (p.reaction ? '・用了不舒服' : '') : p.reaction ? '用了不舒服' : null],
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
              {p.status === 'finished' && p.discarded ? '過期丟掉' : STATUS_LABEL[p.status]}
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

        {p.status === 'in_use' && (
          <div className="flex gap-2">
            <button className="btn btn-primary flex-1 py-3" onClick={() => setFinishing('finish')}>
              🫙 我用完了
            </button>
            <button className="btn btn-ghost py-3" onClick={() => setFinishing('discard')}>
              🗑️ 過期丟掉
            </button>
          </div>
        )}
        {p.status === 'stock' && (
          <button
            className="btn btn-primary w-full py-3"
            onClick={() => upsertProduct({ ...p, status: 'in_use', opened_at: p.opened_at ?? today }, false)}
          >
            ✂️ 開封使用（開封日記為今天）
          </button>
        )}
        {p.status === 'stock' && (
          <button className="btn btn-ghost w-full" onClick={() => setFinishing('discard')}>
            🗑️ 過期丟掉
          </button>
        )}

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
      <FinishSheet product={p} mode={finishing ?? 'finish'} open={!!finishing} onClose={() => setFinishing(null)} />
    </>
  )
}

/** 空瓶流程：記用完日與評價 → 同類別有囤貨就問要不要開封下一瓶 */
function FinishSheet({
  product,
  mode,
  open,
  onClose,
}: {
  product: Product
  mode: 'finish' | 'discard'
  open: boolean
  onClose: () => void
}) {
  const discard = mode === 'discard'
  const s = useStore()
  const [date, setDate] = useState(ymd())
  const [rating, setRating] = useState<Rating | null>(product.rating)
  const [reaction, setReaction] = useState(product.reaction)
  const [step, setStep] = useState<'form' | 'next'>('form')

  useEffect(() => {
    if (open) {
      setDate(ymd())
      setRating(product.rating)
      setReaction(product.reaction)
      setStep('form')
    }
    // 只在打開時重設
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const stock = s.products
    .filter((x) => x.status === 'stock' && x.category === product.category)
    // 同品牌同品名的排前面（通常就是同一款的下一瓶）
    .sort((a, b) => Number(b.brand === product.brand) - Number(a.brand === product.brand))

  const confirm = () => {
    upsertProduct({ ...product, status: 'finished', finished_at: date, rating, reaction, discarded: discard || undefined }, false)
    // 丟掉的是囤貨就不用問要不要開下一瓶
    if (stock.length && product.status === 'in_use') setStep('next')
    else onClose()
  }

  const openNext = (x: Product) => {
    upsertProduct({ ...x, status: 'in_use', opened_at: ymd() }, false)
    onClose()
    go(`/products/${x.id}`)
  }

  const days = product.opened_at ? daysBetween(product.opened_at, date) : null

  return (
    <Sheet open={open} onClose={onClose} title={step === 'next' ? `要開封下一個${product.category}嗎？` : discard ? '過期丟掉 🗑️' : '恭喜空瓶 🎉'}>
      {step === 'form' ? (
        <div className="space-y-4">
          <p className="text-sm text-stone-500">
            {product.brand} {product.name}
            {days !== null && days >= 0 && <>，{discard ? '開封' : '用了'} {days} 天</>}
          </p>
          {discard && (
            <p className="text-xs leading-relaxed text-stone-400">
              會移到「空瓶」分頁並標示「過期丟掉」，打卡紀錄都會保留，但不算進平均一瓶用多久。
            </p>
          )}
          <label className="block text-sm">
            <span className="mb-1 block text-stone-400">{discard ? '丟掉日' : '用完日'}</span>
            <input type="date" className="field" value={date} max={ymd()} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
          <div className="text-sm">
            <span className="mb-1 block text-stone-400">會再買嗎？（可略過）</span>
            <div className="seg">
              {(['repurchase', 'ok', 'never_again'] as Rating[]).map((r) => (
                <button key={r} type="button" aria-pressed={rating === r} onClick={() => setRating(rating === r ? null : r)}>
                  {RATING_LABEL[r]}
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-rose-500" checked={reaction} onChange={(e) => setReaction(e.target.checked)} />
            用了不舒服（之後新增或查詢時會提醒）
          </label>
          <button className="btn btn-primary w-full py-3" onClick={confirm}>
            {discard ? '確定丟掉' : '確定空瓶'}
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {stock.map((x) => (
            <button key={x.id} onClick={() => openNext(x)} className="card flex w-full items-center gap-3 p-2 text-left">
              <ProductImage product={x} className="h-14 w-14 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs text-stone-400">{x.brand}</div>
                <div className="line-clamp-2 text-sm font-medium">{x.name}</div>
              </div>
              <span className="shrink-0 text-sm font-bold text-rose-ink dark:text-rose-300">開封</span>
            </button>
          ))}
          <button className="btn btn-ghost w-full" onClick={onClose}>
            先不用
          </button>
        </div>
      )}
    </Sheet>
  )
}

/** 使用心得：可以隨時新增一則，依日期由新到舊排列 */
function Reviews({ product }: { product: Product }) {
  const [text, setText] = useState('')
  const [picks, setPicks] = useState<Record<string, string>>({})
  const [extras, setExtras] = useState<Record<string, string>>({})
  const [deleting, setDeleting] = useState<string | null>(null)
  const qs = useMemo(() => reviewQuestions(product.category), [product.category])
  const reviews = [...(product.reviews ?? [])].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
  const composed = composeReview(qs, picks, extras, text)
  const summary = useMemo(() => summarizeReviews(qs, product.reviews ?? []), [qs, product.reviews])
  const md = (d: string) => d.slice(5).replace('-', '/')

  const add = () => {
    if (!composed) return
    const r = { id: Date.now().toString(36), date: ymd(), text: composed }
    const rating: Rating | null =
      picks['會回購嗎'] === '會' ? 'repurchase' : picks['會回購嗎'] === '還好' ? 'ok' : picks['會回購嗎'] === '不會' ? 'never_again' : product.rating
    const reaction = product.reaction || picks['刺激'] === '有'
    upsertProduct({ ...product, rating, reaction, reviews: [...(product.reviews ?? []), r] }, false)
    setText('')
    setPicks({})
    setExtras({})
  }

  const remove = (id: string) => {
    upsertProduct({ ...product, reviews: (product.reviews ?? []).filter((r) => r.id !== id) }, false)
    setDeleting(null)
  }

  return (
    <section className="card space-y-3 p-4">
      <h3 className="font-bold">使用心得</h3>
      {reviews.length > 0 && (summary.rows.length > 0 || summary.others.length > 0) && (
        <div className="rounded-xl bg-rose-ink/5 p-3 text-sm dark:bg-white/5">
          <div className="mb-2 text-xs font-semibold text-rose-ink dark:text-rose-300">
            心得總結（{reviews.length} 則）
          </div>
          <dl className="space-y-1.5">
            {summary.rows.map(({ q, history }) => {
              const now = history[history.length - 1]
              const before = history.slice(0, -1)
              return (
                <div key={q} className="flex gap-3">
                  <dt className="w-20 shrink-0 text-stone-400">{q}</dt>
                  <dd className="min-w-0 flex-1 break-words">
                    {now.answer}
                    {before.length > 0 && (
                      <span className="block text-xs text-stone-400">
                        之前：{before.map((h) => `${h.answer}（${md(h.date)}）`).join(' → ')}
                      </span>
                    )}
                  </dd>
                </div>
              )
            })}
          </dl>
          {summary.others.length > 0 && (
            <ul className="mt-2 space-y-1 border-t border-stone-200/70 pt-2 dark:border-white/10">
              {summary.others.map((o, i) => (
                <li key={i} className="whitespace-pre-wrap break-words">
                  <span className="mr-2 text-xs text-stone-400">{md(o.date)}</span>
                  {o.text}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-xs text-stone-400">照著問題點選，想補充的再打字，空著的題目不會記進去。</p>
      <div className="space-y-3">
        {qs.map(({ q, options, placeholder }) => (
          <div key={q} className="text-sm">
            <div className="mb-1 text-stone-500">{q}</div>
            {options && (
              <div className="mb-1.5 flex flex-wrap gap-1.5">
                {options.map((o) => {
                  const on = picks[q] === o
                  return (
                    <button
                      key={o}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setPicks((m) => ({ ...m, [q]: on ? '' : o }))}
                      className={`rounded-full border px-3 py-1 text-sm ${
                        on
                          ? 'border-rose-ink bg-rose-ink text-white dark:border-rose-300 dark:bg-rose-300 dark:text-stone-900'
                          : 'border-stone-200 dark:border-white/15'
                      }`}
                    >
                      {o}
                    </button>
                  )
                })}
              </div>
            )}
            <input
              className="field py-1.5 text-sm"
              placeholder={placeholder ?? '補充（可略過）'}
              value={extras[q] ?? ''}
              onChange={(e) => setExtras((m) => ({ ...m, [q]: e.target.value }))}
            />
          </div>
        ))}
        <label className="block text-sm">
          <span className="mb-1 block text-stone-500">其他想法</span>
          <textarea className="field min-h-16 text-sm" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      </div>
      <button className="btn btn-primary w-full" onClick={add} disabled={!composed}>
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
