// 手機上傳的照片：在前端縮成最長邊 600px，品質 0.8，優先輸出 webp。
// iOS Safari 的 canvas 不一定能輸出 webp，這時改用 jpeg（副檔名跟著改，products.json 的 image 欄位會記正確路徑）。
import { bytesToBase64 } from './github'

export interface CompressedImage {
  base64: string
  ext: 'webp' | 'jpg'
  dataUrl: string
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('無法讀取這張圖片'))
    }
    img.src = url
  })
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

export async function compressImage(file: Blob, maxSide = 600, quality = 0.8): Promise<CompressedImage> {
  const img = await loadImage(file)
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * scale))
  const h = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('瀏覽器不支援圖片處理')
  ctx.fillStyle = '#ffffff' // 透明背景轉 jpeg 時不要變黑
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, 0, 0, w, h)

  let blob = await toBlob(canvas, 'image/webp', quality)
  let ext: 'webp' | 'jpg' = 'webp'
  if (!blob || blob.type !== 'image/webp') {
    blob = await toBlob(canvas, 'image/jpeg', quality)
    ext = 'jpg'
  }
  if (!blob) throw new Error('圖片壓縮失敗')
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return { base64: bytesToBase64(bytes), ext, dataUrl: await blobToDataUrl(blob) }
}

// ---------- 本機預覽快取 ----------
// 剛上傳的圖要等 commit 完成 + raw CDN 更新才看得到，先用本機的 dataURL 顯示。

const PREFIX = 'bl:img:'
const INDEX = 'bl:img-index'
const MAX = 40

export function savePreview(productId: string, dataUrl: string) {
  try {
    const index: string[] = JSON.parse(localStorage.getItem(INDEX) ?? '[]').filter((x: string) => x !== productId)
    index.push(productId)
    while (index.length > MAX) localStorage.removeItem(PREFIX + index.shift())
    localStorage.setItem(PREFIX + productId, dataUrl)
    localStorage.setItem(INDEX, JSON.stringify(index))
  } catch {
    /* 容量不足就不存預覽 */
  }
}

export function getPreview(productId: string): string | null {
  try {
    return localStorage.getItem(PREFIX + productId)
  } catch {
    return null
  }
}
