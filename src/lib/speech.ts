import { useEffect, useRef, useState } from 'react'

/* 瀏覽器內建語音辨識（Chrome、Safari 用 webkit 前綴）。不支援的話按鈕會隱藏。 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Recognition = any

function getCtor(): (new () => Recognition) | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export const speechSupported = typeof window !== 'undefined' && !!getCtor()

/**
 * 語音輸入：開始後把辨識出的文字（定稿的段落）交給 onText；
 * interim 是還在辨識中的暫時文字，可以顯示給使用者看。
 */
export function useSpeech(onText: (text: string) => void) {
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const rec = useRef<Recognition>(null)
  const cb = useRef(onText)
  cb.current = onText

  useEffect(() => () => rec.current?.abort?.(), [])

  const start = () => {
    const Ctor = getCtor()
    if (!Ctor) return
    setError('')
    const r = new Ctor()
    r.lang = 'zh-TW'
    r.continuous = true
    r.interimResults = true
    r.onresult = (e: Recognition) => {
      let temp = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]
        if (res.isFinal) cb.current(res[0].transcript)
        else temp += res[0].transcript
      }
      setInterim(temp)
    }
    r.onerror = (e: Recognition) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setError('沒有麥克風權限，請到設定允許，或改用鍵盤上的麥克風')
      else if (e.error !== 'no-speech' && e.error !== 'aborted') setError('語音辨識失敗，再試一次')
    }
    r.onend = () => {
      setListening(false)
      setInterim('')
    }
    rec.current = r
    r.start()
    setListening(true)
  }

  const stop = () => rec.current?.stop?.()

  return { listening, interim, error, start, stop, toggle: () => (listening ? stop() : start()) }
}
