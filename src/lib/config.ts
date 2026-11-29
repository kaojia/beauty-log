export interface Config {
  owner: string
  repo: string
  token: string
}

const KEY = 'bl:config'
export const DATA_BRANCH = 'data'

export function loadConfig(): Config {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { owner: 'kaojia', repo: 'beauty-log', token: '', ...JSON.parse(raw) }
  } catch {
    /* ignore */
  }
  return { owner: 'kaojia', repo: 'beauty-log', token: '' }
}

export function saveConfig(c: Config) {
  localStorage.setItem(KEY, JSON.stringify(c))
}

export function clearToken() {
  const c = loadConfig()
  saveConfig({ ...c, token: '' })
}

/** 產品圖片用 raw URL 顯示（公開 repo，可能有幾分鐘 CDN 延遲） */
export function rawUrl(path: string): string {
  const c = loadConfig()
  return `https://raw.githubusercontent.com/${c.owner}/${c.repo}/${DATA_BRANCH}/${path}`
}
