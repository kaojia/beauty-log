import { useRef, useState, type ReactNode } from 'react'

/**
 * 直向拖曳排序：按住右邊的 ≡ 把手上下拖，放開後回傳新順序。
 * 用 pointer events，手機和電腦都能用；把手以外的地方照常捲動。
 */
export function SortableList<T>({
  items,
  keyOf,
  onReorder,
  render,
  gap = 8,
}: {
  items: T[]
  keyOf: (x: T) => string
  onReorder: (next: T[]) => void
  render: (x: T, handle: ReactNode, dragging: boolean) => ReactNode
  gap?: number
}) {
  const refs = useRef(new Map<string, HTMLDivElement>())
  const drag = useRef<{ key: string; from: number; startY: number; tops: number[]; heights: number[] } | null>(null)
  const [state, setState] = useState<{ key: string; dy: number; to: number } | null>(null)

  const keys = items.map(keyOf)

  const targetIndex = (from: number, dy: number, tops: number[], heights: number[]) => {
    const center = tops[from] + heights[from] / 2 + dy
    let to = from
    for (let i = 0; i < tops.length; i++) {
      const mid = tops[i] + heights[i] / 2
      if (i < from && center < mid) return i
      if (i > from && center > mid) to = i
    }
    return to
  }

  const onDown = (key: string) => (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    const rects = keys.map((k) => refs.current.get(k)!.getBoundingClientRect())
    drag.current = { key, from: keys.indexOf(key), startY: e.clientY, tops: rects.map((r) => r.top), heights: rects.map((r) => r.height) }
    setState({ key, dy: 0, to: keys.indexOf(key) })
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dy = e.clientY - d.startY
    setState({ key: d.key, dy, to: targetIndex(d.from, dy, d.tops, d.heights) })
  }
  const onUp = () => {
    const d = drag.current
    drag.current = null
    if (d && state && state.to !== d.from) {
      const next = [...items]
      const [moved] = next.splice(d.from, 1)
      next.splice(state.to, 0, moved)
      onReorder(next)
    }
    setState(null)
  }

  // 拖曳中，其他項目讓出位置
  const shiftOf = (i: number): number => {
    const d = drag.current
    if (!d || !state) return 0
    const h = d.heights[d.from] + gap
    if (d.from < state.to && i > d.from && i <= state.to) return -h
    if (d.from > state.to && i < d.from && i >= state.to) return h
    return 0
  }

  return (
    <div className="flex flex-col" style={{ gap }}>
      {items.map((x, i) => {
        const k = keyOf(x)
        const dragging = state?.key === k
        const handle = (
          <button
            type="button"
            aria-label="拖曳排序"
            onPointerDown={onDown(k)}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            style={{ touchAction: 'none' }}
            className="flex h-10 w-10 shrink-0 cursor-grab items-center justify-center text-xl text-stone-400 active:cursor-grabbing"
          >
            ≡
          </button>
        )
        return (
          <div
            key={k}
            ref={(el) => {
              if (el) refs.current.set(k, el)
              else refs.current.delete(k)
            }}
            style={{
              transform: `translateY(${dragging ? state!.dy : shiftOf(i)}px)`,
              transition: dragging ? 'none' : 'transform 150ms',
              zIndex: dragging ? 10 : undefined,
              position: 'relative',
            }}
          >
            {render(x, handle, dragging)}
          </div>
        )
      })}
    </div>
  )
}
