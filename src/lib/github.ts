// GitHub Contents API 讀寫。所有讀寫都帶 Token、指定 ?ref=data，
// 並且 cache: 'no-store'，避免剛打卡完重新整理還看到舊資料。
import { DATA_BRANCH, loadConfig } from './config'

const API = 'https://api.github.com'

export class GitHubError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** 網路斷線（fetch 本身失敗）時丟出，用來判斷要不要留在離線佇列 */
export class NetworkError extends Error {}

async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const { token } = loadConfig()
  if (!token) throw new GitHubError(401, '尚未設定 Token')
  let res: Response
  try {
    res = await fetch(API + path, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    })
  } catch {
    throw new NetworkError('網路連線失敗')
  }
  return res
}

async function fail(res: Response): Promise<never> {
  let msg = `${res.status}`
  try {
    const j = await res.json()
    if (j?.message) msg = `${res.status} ${j.message}`
  } catch {
    /* ignore */
  }
  throw new GitHubError(res.status, msg)
}

function repoPath(): string {
  const { owner, repo } = loadConfig()
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
}

function contentsPath(path: string): string {
  return `${repoPath()}/contents/${path.split('/').map(encodeURIComponent).join('/')}`
}

// ---------- base64 <-> UTF-8 ----------

export function bytesToBase64(bytes: Uint8Array): string {
  let s = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(s)
}

export function base64ToText(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

export function textToBase64(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text))
}

// ---------- Contents API ----------

export interface RemoteFile<T> {
  data: T
  sha: string | null // null = 檔案還不存在
}

/** 讀 JSON 檔；檔案不存在時回傳 fallback、sha 為 null */
export async function getJson<T>(path: string, fallback: T): Promise<RemoteFile<T>> {
  const res = await api(`${contentsPath(path)}?ref=${DATA_BRANCH}`)
  if (res.status === 404) return { data: fallback, sha: null }
  if (!res.ok) await fail(res)
  const j = await res.json()
  let text: string
  if (j.content) {
    text = base64ToText(j.content)
  } else {
    // 超過 1MB 的檔案 content 會是空的，改用 raw 格式再讀一次
    const raw = await api(`${contentsPath(path)}?ref=${DATA_BRANCH}`, {
      headers: { Accept: 'application/vnd.github.raw+json' },
    })
    if (!raw.ok) await fail(raw)
    text = await raw.text()
  }
  return { data: text.trim() ? (JSON.parse(text) as T) : fallback, sha: j.sha }
}

/** 取得檔案的 sha（不存在則 null） */
export async function getSha(path: string): Promise<string | null> {
  const res = await api(`${contentsPath(path)}?ref=${DATA_BRANCH}`)
  if (res.status === 404) return null
  if (!res.ok) await fail(res)
  const j = await res.json()
  return j.sha ?? null
}

/**
 * 寫入檔案。sha 不符時 GitHub 回 409（或檔案已存在卻沒給 sha 時回 422），
 * 這兩種都丟出 status 讓呼叫端重新讀取、合併後再送。
 */
export async function putFile(path: string, base64: string, message: string, sha: string | null): Promise<string> {
  const res = await api(contentsPath(path), {
    method: 'PUT',
    body: JSON.stringify({ message, content: base64, branch: DATA_BRANCH, ...(sha ? { sha } : {}) }),
  })
  if (!res.ok) await fail(res)
  const j = await res.json()
  return j.content?.sha as string
}

export function isConflict(e: unknown): boolean {
  return e instanceof GitHubError && (e.status === 409 || e.status === 422)
}

/** 列出資料夾（例如 data/logs）裡的檔名 */
export async function listDir(path: string): Promise<string[]> {
  const res = await api(`${contentsPath(path)}?ref=${DATA_BRANCH}`)
  if (res.status === 404) return []
  if (!res.ok) await fail(res)
  const j = await res.json()
  return Array.isArray(j) ? j.map((x: { name: string }) => x.name) : []
}

// ---------- 設定頁用：檢查連線、建立 data 分支 ----------

export interface ConnectionInfo {
  repoOk: boolean
  canPush: boolean
  dataBranch: boolean
  message: string
}

export async function checkConnection(): Promise<ConnectionInfo> {
  const res = await api(repoPath())
  if (res.status === 401) return { repoOk: false, canPush: false, dataBranch: false, message: 'Token 無效或已過期' }
  if (res.status === 404)
    return { repoOk: false, canPush: false, dataBranch: false, message: '找不到 repo，或 Token 沒有這個 repo 的權限' }
  if (!res.ok) await fail(res)
  const repo = await res.json()
  const canPush = !!repo.permissions?.push
  const br = await api(`${repoPath()}/git/ref/heads/${DATA_BRANCH}`)
  const dataBranch = br.ok
  let message = '連線正常'
  if (!canPush) message = 'Token 只有讀取權限，請確認 Contents 設成 Read and write'
  else if (!dataBranch) message = '還沒有 data 分支，請按「建立 data 分支」'
  return { repoOk: true, canPush, dataBranch, message }
}

/**
 * 建立一個「孤兒」data 分支（不含程式碼歷史），裡面只有初始資料檔。
 * 用 Git Database API：tree → commit（沒有 parent）→ ref。
 */
export async function createDataBranch(): Promise<void> {
  const files: Record<string, string> = {
    'README.md':
      '# beauty-log data\n\n這個分支只放資料（`data/`）與產品圖片（`images/`），由 App 自動寫入。程式碼在 `main` 分支。\n',
    'data/products.json': '[]\n',
    'data/routines.json':
      JSON.stringify(
        [
          { id: 'r_am', name: '早晨流程', slot: 'AM', product_ids: [] },
          { id: 'r_pm', name: '晚間流程', slot: 'PM', product_ids: [] },
        ],
        null,
        2,
      ) + '\n',
    'data/logs/.gitkeep': '',
    'images/products/.gitkeep': '',
  }
  const treeRes = await api(`${repoPath()}/git/trees`, {
    method: 'POST',
    body: JSON.stringify({
      tree: Object.entries(files).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })),
    }),
  })
  if (!treeRes.ok) await fail(treeRes)
  const tree = await treeRes.json()
  const commitRes = await api(`${repoPath()}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({ message: 'init: data branch', tree: tree.sha, parents: [] }),
  })
  if (!commitRes.ok) await fail(commitRes)
  const commit = await commitRes.json()
  const refRes = await api(`${repoPath()}/git/refs`, {
    method: 'POST',
    body: JSON.stringify({ ref: `refs/heads/${DATA_BRANCH}`, sha: commit.sha }),
  })
  if (!refRes.ok) await fail(refRes)
}
