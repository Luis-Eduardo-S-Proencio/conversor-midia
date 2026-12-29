import { useCallback, useEffect, useRef, type RefObject } from 'react'
import type { TrimRange } from '../../../core/video/trim'

interface LoopOptions {
  range: TrimRange
  /** Ponto mostrado parado enquanto a pessoa arrasta; `null`, o trecho se repete. */
  hold: number | null
  playing: boolean
  /** A linha do filme (`Playhead`): recebe o tempo a cada quadro da tela, sem renderizar nada. */
  playhead: RefObject<HTMLSpanElement | null>
  /** O navegador recusou tocar sozinho (economia de energia do iPhone): a pessoa toca pelo botão. */
  onRefused: () => void
}

/** Toca só o trecho, sem som e sem parar, como o GIF vai ficar. */
export function useLoopVideo({ range, hold, playing, playhead, onRefused }: LoopOptions) {
  const video = useRef<HTMLVideoElement>(null)
  /** Só um pedido de posição por vez: arrastando, chegariam dezenas, e o player ficaria preso nos antigos. */
  const wanted = useRef<number | null>(null)

  const seek = useCallback((time: number) => {
    const element = video.current
    if (!element) return
    if (element.seeking) wanted.current = time
    else element.currentTime = time
  }, [])

  const markTime = useCallback(() => {
    if (video.current) playhead.current?.style.setProperty('--at', String(video.current.currentTime))
  }, [playhead])

  const handleSeeked = useCallback(() => {
    const next = wanted.current
    wanted.current = null
    if (next !== null && video.current) video.current.currentTime = next
    markTime()
  }, [markTime])

  useEffect(() => {
    if (hold === null) return
    video.current?.pause()
    seek(hold)
  }, [hold, seek])

  const holding = hold !== null
  const { start, end } = range
  useEffect(() => {
    const element = video.current
    if (!element || holding) return
    wanted.current = null
    if (element.currentTime < start || element.currentTime >= end) element.currentTime = start
    if (!playing) {
      element.pause()
      return
    }
    let frame = 0
    const play = () => {
      element.play().catch((error: unknown) => {
        // Interrompido por uma pausa logo em seguida não é recusa.
        if (error instanceof DOMException && error.name === 'NotAllowedError') onRefused()
      })
    }
    const follow = () => {
      // Conferido a cada quadro da tela: os eventos de tempo vêm só 4 vezes por segundo.
      if (!element.seeking && (element.ended || element.currentTime >= end || element.currentTime < start - 0.25)) {
        element.currentTime = start
        if (element.paused) play()
      }
      markTime()
      frame = requestAnimationFrame(follow)
    }
    play()
    frame = requestAnimationFrame(follow)
    return () => cancelAnimationFrame(frame)
  }, [start, end, holding, playing, markTime, onRefused])

  return { video, handleSeeked }
}
