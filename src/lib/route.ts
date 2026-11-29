// 用 hash 做簡單路由（GitHub Pages 沒有 SPA fallback，hash 最省事）
// #/today?date=2026-11-29  #/calendar  #/products  #/products/p_xxx  #/products/p_xxx/edit  #/stats  #/settings
import { useSyncExternalStore } from 'react'

export interface Route {
  path: string[]
  query: URLSearchParams
}

function parse(): Route {
  const raw = location.hash.replace(/^#\/?/, '')
  const [p, q] = raw.split('?')
  return { path: p ? p.split('/').map(decodeURIComponent) : [], query: new URLSearchParams(q ?? '') }
}

let current = parse()
const listeners = new Set<() => void>()
window.addEventListener('hashchange', () => {
  current = parse()
  listeners.forEach((l) => l())
  window.scrollTo(0, 0)
})

export function useRoute(): Route {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}

export function go(to: string, replace = false) {
  const hash = to.startsWith('#') ? to : `#${to}`
  if (replace) location.replace(hash)
  else location.hash = hash
}

export function back(fallback: string) {
  if (history.length > 1) history.back()
  else go(fallback)
}
