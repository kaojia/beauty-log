import { useEffect, useRef, useState, type ReactNode } from 'react'
import { rawUrl } from '../lib/config'
import { getPreview } from '../lib/image'
import { go, useRoute } from '../lib/route'
import { useStore } from '../lib/store'
import { CATEGORY_ICON, type Product } from '../lib/types'

/** 產品圖：本機預覽 → raw URL → 類別圖示佔位 */
export function ProductImage({ product, className = '' }: { product: Product | undefined; className?: string }) {
  const preview = product ? getPreview(product.id) : null
  const src = preview ?? (product?.image ? rawUrl(product.image) : null)
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [src])
  const icon = CATEGORY_ICON[product?.category ?? ''] ?? '📦'
  return (
    <div
      className={`relative overflow-hidden [container-type:inline-size] bg-gradient-to-br from-rose-50 to-stone-100 dark:from-white/10 dark:to-white/5 ${className}`}
    >
      {src && !broken ? (
        <img
          src={src}
          alt={product?.name ?? ''}
          crossOrigin={preview ? undefined : 'anonymous'}
          loading="lazy"
          onError={() => setBroken(true)}
          // 自己拍的照片填滿；商店抓來的商品圖完整顯示（長條的管狀產品才不會被切掉）
          className={`h-full w-full ${
            preview || product?.image_status === 'manual' ? 'object-cover' : 'bg-white object-contain'
          }`}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <span aria-hidden className="text-[45cqi] leading-none">{icon}</span>
        </div>
      )}
    </div>
  )
}

export function PageHeader({ title, left, right }: { title: ReactNode; left?: ReactNode; right?: ReactNode }) {
  return (
    <header className="safe-top sticky top-0 z-20 bg-[#fdf8f9]/90 backdrop-blur dark:bg-[#17121a]/90">
      <div className="flex h-14 items-center gap-2 px-4">
        <div className="flex min-w-10 items-center">{left}</div>
        <h1 className="flex-1 truncate text-center text-lg font-bold">{title}</h1>
        <div className="flex min-w-10 items-center justify-end gap-1">{right ?? <SyncBadge />}</div>
      </div>
    </header>
  )
}

/** 右上角同步狀態：待送出筆數、同步中、錯誤 */
export function SyncBadge() {
  const s = useStore()
  const n = s.queue.length
  let text = ''
  let tone = 'text-stone-400'
  if (s.lastError) {
    text = n ? `${n} 筆待送` : '!'
    tone = 'text-amber-600 dark:text-amber-300'
  } else if (s.syncing || n) {
    text = '同步中'
    tone = 'text-rose-ink dark:text-rose-200'
  }
  return (
    <button
      onClick={() => go('/settings')}
      className={`flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium ${tone}`}
      aria-label="設定"
    >
      {text && <span>{text}</span>}
      <span className="text-lg leading-none text-stone-500 dark:text-stone-400">⚙︎</span>
    </button>
  )
}

const ICON_PATHS: Record<string, ReactNode> = {
  today: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="4.5" width="18" height="16" rx="3" />
      <path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
    </>
  ),
  products: (
    <>
      <path d="M9 2.5h6v3.5H9z" />
      <path d="M8 6h8a2 2 0 0 1 2 2v11.5a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" />
      <path d="M6 12h12" />
    </>
  ),
  stats: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
}

const TABS = [
  { key: 'today', label: '今日' },
  { key: 'calendar', label: '月曆' },
  { key: 'products', label: '產品' },
  { key: 'stats', label: '統計' },
]

export function BottomNav() {
  const route = useRoute()
  const active = route.path[0] || 'today'
  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-stone-200/70 bg-white/95 backdrop-blur dark:border-white/10 dark:bg-[#1f1823]/95">
      <div className="mx-auto flex max-w-md">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => go(`/${t.key}`)}
            className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-xs font-medium ${
              active === t.key ? 'text-rose-ink dark:text-rose-300' : 'text-stone-400'
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {ICON_PATHS[t.key]}
            </svg>
            {t.label}
          </button>
        ))}
      </div>
    </nav>
  )
}

/** 從底部滑出的面板 */
export function Sheet({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title?: string }) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/30" onClick={onClose}>
      <div
        className="safe-bottom max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 dark:bg-[#221b26]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-stone-200 dark:bg-white/20" />
        {title && <h2 className="mb-3 text-lg font-bold">{title}</h2>}
        {children}
      </div>
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-6 py-14 text-center text-sm leading-relaxed text-stone-400">{children}</div>
}

/** 星等：可點選（onChange）或唯讀顯示 */
export function Stars({ value, onChange, size = 'text-2xl' }: { value?: number; onChange?: (v: number | undefined) => void; size?: string }) {
  const v = value ?? 0
  return (
    <div className={`flex gap-0.5 ${size} leading-none`} role={onChange ? 'radiogroup' : undefined} aria-label={`${v} 顆星`}>
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <button
            key={n}
            type="button"
            aria-label={`${n} 顆星`}
            // 再點一次目前的星等 → 取消評分
            onClick={() => onChange(n === v ? undefined : n)}
            className={`px-0.5 transition active:scale-90 ${n <= v ? 'text-amber-400' : 'text-stone-300 dark:text-stone-600'}`}
          >
            ★
          </button>
        ) : (
          <span key={n} className={n <= v ? 'text-amber-400' : 'text-stone-300 dark:text-stone-600'}>
            ★
          </span>
        ),
      )}
    </div>
  )
}

const SWIPE_W = 76 // 左滑露出的按鈕寬度

/** 左滑露出刪除按鈕的列；open / onOpenChange 由外層控制，同時只開一列 */
export function SwipeRow({
  children,
  open,
  onOpenChange,
  onDelete,
  onTap,
  label = '刪除',
}: {
  children: ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
  onDelete: () => void
  /** 沒滑動、只是點一下時呼叫（開著刪除鈕時點一下只會關回去） */
  onTap?: () => void
  label?: string
}) {
  const start = useRef<{ x: number; y: number; base: number } | null>(null)
  const axis = useRef<'x' | 'y' | null>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const offset = drag ?? (open ? -SWIPE_W : 0)

  const down = (e: React.PointerEvent) => {
    start.current = { x: e.clientX, y: e.clientY, base: open ? -SWIPE_W : 0 }
    axis.current = null
  }
  const move = (e: React.PointerEvent) => {
    const s = start.current
    if (!s) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    if (!axis.current) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
      axis.current = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y' // 上下滑就交給捲動
      if (axis.current === 'x') (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    }
    if (axis.current === 'x') setDrag(Math.max(-SWIPE_W * 1.3, Math.min(0, s.base + dx)))
  }
  const up = () => {
    if (axis.current === 'x' && drag !== null) onOpenChange(drag < -SWIPE_W / 2)
    else if (!axis.current && open) onOpenChange(false) // 開著時點一下就關回去
    else if (!axis.current && start.current) onTap?.()
    start.current = null
    axis.current = null
    setDrag(null)
  }

  return (
    <div className="relative select-none overflow-hidden rounded-xl">
      {offset < 0 && (
      <button
        type="button"
        onClick={onDelete}
        tabIndex={open ? 0 : -1}
        style={{ width: SWIPE_W }}
        className="absolute inset-y-0 right-0 flex items-center justify-center bg-red-500 text-sm font-semibold text-white"
      >
        {label}
      </button>
      )}
      <div
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        style={{ transform: `translateX(${offset}px)`, touchAction: 'pan-y' }}
        className={`relative bg-white dark:bg-[#221b26] ${drag === null ? 'transition-transform duration-200' : ''}`}
      >
        {children}
      </div>
    </div>
  )
}
