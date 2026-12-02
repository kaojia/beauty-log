import { useRef, useState, type ReactNode, useEffect } from 'react'
import { PageHeader, ProductImage } from '../components/ui'
import { guessSize, newProductId, ymd } from '../lib/date'
import { compressImage, savePreview } from '../lib/image'
import { back, go } from '../lib/route'
import { findSimilar } from '../lib/similar'
import { putImage, upsertProduct, useStore } from '../lib/store'
import { CATEGORIES, CATEGORY_ICON, STATUS_LABEL, defaultPao, type Product, type ProductStatus } from '../lib/types'

function blank(): Product {
  return {
    id: newProductId(),
    name: '',
    brand: '',
    category: '乳霜',
    size: '',
    price: null,
    source_url: '',
    image: null,
    image_status: null,
    status: 'in_use',
    purchased_at: null,
    opened_at: ymd(),
    finished_at: null,
    pao_months: 12,
    barcode: '',
    rating: null,
    reaction: false,
    notes: '',
  }
}

function Field({ label, children, onClear }: { label: string; children: ReactNode; onClear?: () => void }) {
  return (
    <div className="block min-w-0">
      <div className="flex items-baseline justify-between">
        <span className="label">{label}</span>
        {/* iPhone 的日期選擇器不好清空，另外給一個清除鈕 */}
        {onClear && (
          <button type="button" className="mb-1 text-xs text-rose-ink dark:text-rose-300" onClick={onClear}>
            清除
          </button>
        )}
      </div>
      <label className="block">{children}</label>
    </div>
  )
}

/** 複製產品：保留品牌、品名、類別、容量、價格、圖片等資料，清掉使用紀錄與日期 */
function copyOf(src: Product): Product {
  const status = src.status === 'finished' ? 'in_use' : src.status
  const { reviews: _r, discarded: _d, stars: _s, ...rest } = src
  return {
    ...blank(),
    ...rest,
    id: newProductId(),
    status,
    purchased_at: null,
    opened_at: status === 'in_use' ? ymd() : null,
    finished_at: null,
    rating: null,
    reaction: false,
    barcode: '',
    expires_at: null,
  }
}

export default function ProductForm({ productId, copyFromId }: { productId?: string; copyFromId?: string }) {
  const s = useStore()
  const existing = productId ? s.products.find((p) => p.id === productId) : undefined
  const source = copyFromId ? s.products.find((p) => p.id === copyFromId) : undefined
  const [p, setP] = useState<Product>(() => (source ? copyOf(source) : { ...blank(), ...existing }))
  const copied = useRef(!!source)
  const [img, setImg] = useState<{ base64: string; ext: string; dataUrl: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const isNew = !productId

  // 直接開編輯頁時產品清單可能還沒載入：等載入後再把表單換成這個產品
  useEffect(() => {
    if (existing && p.id !== existing.id) setP({ ...blank(), ...existing })
  }, [existing, p.id])
  useEffect(() => {
    if (source && !copied.current) {
      copied.current = true
      setP(copyOf(source))
    }
  }, [source])

  // 新增時開封期限跟著類別／品名帶預設值（自己改過就不再覆蓋）
  const paoTouched = useRef(!!copyFromId)
  const paoDefault = defaultPao(p.category, p.name, s.settings)
  useEffect(() => {
    if (!productId && !paoTouched.current) setP((x) => (x.pao_months === paoDefault ? x : { ...x, pao_months: paoDefault }))
  }, [productId, paoDefault])

  const similar = isNew && !copyFromId ? findSimilar(p, s.products) : []
  const sameCat = s.products.filter((x) => x.category === p.category && x.status !== 'finished')

  if (productId && !existing) {
    return (
      <>
        <PageHeader title="編輯產品" left={<button onClick={() => go('/products')}>‹ 返回</button>} />
        <p className="p-6 text-center text-stone-400">{s.loaded ? '找不到這個產品' : '載入中…'}</p>
      </>
    )
  }

  const set = <K extends keyof Product>(k: K, v: Product[K]) => setP((x) => ({ ...x, [k]: v }))

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      setImg(await compressImage(file))
    } catch (e) {
      setError(e instanceof Error ? e.message : '圖片處理失敗')
    } finally {
      setBusy(false)
    }
  }

  const setStatus = (st: ProductStatus) => {
    setP((x) => ({
      ...x,
      status: st,
      // 改成囤貨 → 還沒開封，清掉開封日；改成使用中而沒有開封日 → 記今天
      opened_at: st === 'stock' ? null : st === 'in_use' && !x.opened_at ? ymd() : x.opened_at,
      finished_at: st === 'finished' ? (x.finished_at ?? ymd()) : null,
      discarded: st === 'finished' ? x.discarded : undefined,
    }))
  }

  const save = () => {
    if (!p.name.trim()) {
      setError('請輸入品名')
      return
    }
    let next: Product = {
      ...p,
      name: p.name.trim(),
      brand: p.brand.trim(),
      // 沒填容量就從品名找（例如「防曬乳 50ml」）
      size: p.size.trim() || guessSize(p.name),
      source_url: p.source_url.trim(),
    }
    // 自己改過開封期限、又跟類別預設不同 → 當作照標示填的，之後「套用類別預設」不會蓋掉
    if (paoTouched.current) next.pao_from_spec = next.pao_months !== paoDefault || undefined
    // 有商品網址、沒有自己上傳照片 → 交給 GitHub Action 抓圖
    const urlChanged = next.source_url !== (existing?.source_url ?? '')
    if (!img && next.source_url) {
      const st = next.image_status
      if (!next.image || st === 'failed' || (urlChanged && (st === 'done' || st === 'pending'))) {
        next = { ...next, image_status: 'pending' }
        delete next.image_error
      }
    }
    if (img) {
      // 檔名加上時間戳記，換照片時網址會變，不會被快取擋住
      const path = `images/products/${p.id}-${Date.now().toString(36)}.${img.ext}`
      savePreview(p.id, img.dataUrl)
      putImage(path, img.base64)
      next = { ...next, image: path, image_status: 'manual' }
      delete next.image_error
    }
    upsertProduct(next, isNew)
    if (isNew) go(`/products/${p.id}`, true)
    else back(`/products/${p.id}`)
  }

  const preview = img?.dataUrl

  return (
    <>
      <PageHeader
        title={copyFromId ? '複製產品' : isNew ? '新增產品' : '編輯產品'}
        left={
          <button className="text-sm text-stone-500" onClick={() => back('/products')}>
            取消
          </button>
        }
        right={
          <button className="text-sm font-bold text-rose-ink dark:text-rose-300" onClick={save} disabled={busy}>
            儲存
          </button>
        }
      />
      <div className="space-y-4 px-4 pb-6">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="card relative mx-auto block aspect-square w-44 overflow-hidden"
        >
          {preview ? (
            <img src={preview} alt="" className="h-full w-full object-cover" />
          ) : (
            <ProductImage product={p} className="h-full w-full" />
          )}
          <span className="absolute inset-x-0 bottom-0 bg-black/45 py-1.5 text-xs font-medium text-white">
            {busy ? '處理中…' : p.image || preview ? '更換照片' : '拍照／上傳照片'}
          </span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />

        <div className="seg">
          {(['in_use', 'stock', 'finished'] as ProductStatus[]).map((st) => (
            <button key={st} type="button" aria-pressed={p.status === st} onClick={() => setStatus(st)}>
              {STATUS_LABEL[st]}
            </button>
          ))}
        </div>

        <Field label="品名 *">
          <input className="field" value={p.name} onChange={(e) => set('name', e.target.value)} placeholder="B5 全面修復霜" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="品牌">
            <input className="field" value={p.brand} onChange={(e) => set('brand', e.target.value)} placeholder="理膚寶水" />
          </Field>
          <Field label="類別">
            <select className="field" value={p.category} onChange={(e) => set('category', e.target.value)}>
              {[...CATEGORIES, ...(CATEGORIES.includes(p.category as never) ? [] : [p.category])].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          {isNew && similar.length > 0 && (
            // 防重複：新增時發現手上已經有很像的產品
            <div className="col-span-2 space-y-1.5 rounded-2xl bg-amber-50 p-3 text-sm ring-1 ring-amber-200 dark:bg-amber-900/20 dark:ring-amber-700/40">
              <p className="font-semibold text-amber-800 dark:text-amber-300">⚠️ 手上已經有類似的產品</p>
              {similar.slice(0, 3).map((x) => (
                <a key={x.id} href={`#/products/${x.id}`} className="flex items-center gap-2">
                  <ProductImage product={x} className="h-9 w-9 shrink-0 rounded-lg" />
                  <span className="min-w-0 flex-1 truncate text-xs">
                    {x.brand} {x.name}
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-amber-700 dark:text-amber-300">
                    {x.status === 'finished' ? (x.discarded ? '丟掉了' : '用完了') : STATUS_LABEL[x.status]}
                    {x.reaction ? '・⚠️不舒服' : ''}
                  </span>
                </a>
              ))}
              {sameCat.length > 0 && (
                <p className="text-xs text-amber-700/80 dark:text-amber-300/80">
                  {CATEGORY_ICON[p.category] ?? '📦'} {p.category}目前使用中 {sameCat.filter((x) => x.status === 'in_use').length}、囤貨{' '}
                  {sameCat.filter((x) => x.status === 'stock').length}
                </p>
              )}
            </div>
          )}
          <Field label="容量">
            <input className="field" value={p.size} onChange={(e) => set('size', e.target.value)} placeholder="40ml" />
          </Field>
          <Field label="價格">
            <input
              className="field"
              inputMode="numeric"
              value={p.price ?? ''}
              onChange={(e) => {
                const n = e.target.value.replace(/[^\d]/g, '')
                set('price', n ? Number(n) : null)
              }}
              placeholder="450"
            />
          </Field>
          <Field label="購買日" onClear={p.purchased_at ? () => set('purchased_at', null) : undefined}>
            <input
              className="field"
              type="date"
              value={p.purchased_at ?? ''}
              onChange={(e) => set('purchased_at', e.target.value || null)}
            />
          </Field>
          <Field label="開封日" onClear={p.opened_at ? () => set('opened_at', null) : undefined}>
            <input
              className="field"
              type="date"
              value={p.opened_at ?? ''}
              onChange={(e) => set('opened_at', e.target.value || null)}
            />
          </Field>
          <Field label="保存期限" onClear={p.expires_at ? () => set('expires_at', null) : undefined}>
            <input
              className="field"
              type="date"
              value={p.expires_at ?? ''}
              onChange={(e) => set('expires_at', e.target.value || null)}
            />
          </Field>
          {p.status === 'finished' && (
            <Field label="用完日" onClear={p.finished_at ? () => set('finished_at', null) : undefined}>
              <input
                className="field"
                type="date"
                value={p.finished_at ?? ''}
                onChange={(e) => set('finished_at', e.target.value || null)}
              />
            </Field>
          )}
          <Field label="開封後保存（月）">
            <input
              className="field"
              inputMode="numeric"
              value={p.pao_months ?? ''}
              onChange={(e) => {
                const n = e.target.value.replace(/[^\d]/g, '')
                paoTouched.current = true
                set('pao_months', n ? Number(n) : null)
              }}
              placeholder={String(paoDefault)}
            />
            {p.pao_months !== paoDefault && (
              <button type="button" className="mt-1 text-xs text-rose-ink dark:text-rose-300" onClick={() => set('pao_months', paoDefault)}>
                改回{p.category}預設 {paoDefault} 個月
              </button>
            )}
          </Field>
        </div>
        <Field label="商品網址或圖片網址（沒上傳照片時會自動抓圖）">
          <input
            className="field"
            type="url"
            value={p.source_url}
            onChange={(e) => set('source_url', e.target.value)}
            placeholder="https://"
          />
        </Field>
        <Field label="備註">
          <textarea className="field min-h-20" value={p.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>

        {error && <p className="text-sm text-red-500">{error}</p>}
        <button className="btn btn-primary w-full py-3" onClick={save} disabled={busy}>
          儲存
        </button>
      </div>
    </>
  )
}
