import { useEffect, useRef, useState } from 'react'
import { isFreeze, type Piece } from '../../../core/video/timeline'
import { createVideoWorkerClient, isAbortError, type VideoWorkerClient } from '../../../workers/video-client'
import type { VideoInfo } from '../../../workers/video-protocol'
import { proxyFor, type ReverseProxy } from './project-player'
import { THUMBNAIL_HEIGHT, thumbnailCount, type Thumbnails } from './settings'

/** Cópias invertidas guardadas além das que os pedaços usam agora: desfazer não espera de novo. */
const SPARE_PROXIES = 4

interface Range {
  start: number
  end: number
}

const covers = (outer: Range, inner: Range) => outer.start <= inner.start + 1e-3 && outer.end >= inner.end - 1e-3

const logged = (error: unknown) => {
  // Falhar aqui só deixa a prévia sem o recurso; o detalhe técnico fica no console de desenvolvimento.
  if (!isAbortError(error) && import.meta.env.DEV) console.error(error)
}

/**
 * O que a prévia do Editar vídeo pede ao Worker, num Worker só dela (a exportação tem o próprio): as miniaturas da
 * barra, logo ao abrir, e uma cópia leve invertida para cada pedaço ao contrário, uma por vez, guardadas enquanto
 * servem. Sem elas (vídeo que o navegador não lê, cópia que não deu para fazer), a barra e a prévia funcionam igual.
 */
export function useVideoPreview(file: File, info: VideoInfo, pieces: readonly Piece[]) {
  const client = useRef<VideoWorkerClient | null>(null)
  const [thumbnails, setThumbnails] = useState<Thumbnails>()
  const [proxies, setProxies] = useState<readonly ReverseProxy[]>([])
  const proxiesRef = useRef<readonly ReverseProxy[]>([])
  const [failed, setFailed] = useState<readonly Range[]>([])
  const [progress, setProgress] = useState<number | null>(null)
  /** Conta as cópias terminadas: cada uma pode liberar a vez de outra. */
  const [finished, setFinished] = useState(0)
  const running = useRef<AbortController | null>(null)
  const piecesRef = useRef(pieces)

  useEffect(() => {
    piecesRef.current = pieces
  })

  useEffect(() => {
    const instance = createVideoWorkerClient()
    client.current = instance
    return () => {
      running.current?.abort()
      running.current = null
      instance.dispose()
      client.current = null
      for (const proxy of proxiesRef.current) URL.revokeObjectURL(proxy.url)
      proxiesRef.current = []
    }
  }, [])

  useEffect(() => {
    const worker = client.current
    if (!worker || !info.canDecodeVideo) return
    const controller = new AbortController()
    let url: string | null = null
    worker.run({ kind: 'thumbnails', file, count: thumbnailCount(info.duration), height: THUMBNAIL_HEIGHT }, { signal: controller.signal }).then((output) => {
      if (controller.signal.aborted) return
      url = URL.createObjectURL(output.blob)
      setThumbnails({ url, count: output.count, width: output.width, height: output.height })
    }, logged)
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [file, info])

  // O primeiro pedaço ao contrário sem cópia pronta (nem uma que não deu certo antes).
  const waiting = pieces.find((piece) => piece.reverse && !isFreeze(piece) && !proxyFor(proxies, piece) && !failed.some((range) => covers(range, piece)))
  const wantedStart = waiting?.start
  const wantedEnd = waiting?.end

  // Uma cópia por vez: a próxima começa quando esta termina (a lista muda e o efeito roda de novo).
  useEffect(() => {
    const worker = client.current
    if (wantedStart === undefined || wantedEnd === undefined || !worker || running.current || !info.canDecodeVideo) return
    const range = { start: wantedStart, end: wantedEnd }
    const controller = new AbortController()
    running.current = controller
    const finish = () => {
      if (running.current === controller) running.current = null
      setProgress(null)
      setFinished((count) => count + 1)
    }
    worker.run({ kind: 'reverse-preview', file, ...range }, { signal: controller.signal, onProgress: setProgress }).then(
      (output) => {
        finish()
        const fresh = { ...range, url: URL.createObjectURL(output.blob) }
        const all = [...proxiesRef.current, fresh]
        const used = (proxy: ReverseProxy) => piecesRef.current.some((piece) => piece.reverse && covers(proxy, piece))
        const spare = all.filter((proxy) => !used(proxy))
        const dropped = new Set(spare.slice(0, Math.max(0, spare.length - SPARE_PROXIES)))
        for (const proxy of dropped) URL.revokeObjectURL(proxy.url)
        const kept = all.filter((proxy) => !dropped.has(proxy))
        proxiesRef.current = kept
        setProxies(kept)
      },
      (error: unknown) => {
        finish()
        if (isAbortError(error)) return
        logged(error)
        setFailed((list) => [...list, range])
      },
    )
  }, [wantedStart, wantedEnd, finished, file, info.canDecodeVideo])

  return {
    thumbnails,
    proxies,
    /** De 0 a 1, enquanto uma cópia invertida está sendo feita. */
    reverseProgress: waiting && info.canDecodeVideo ? (progress ?? 0) : null,
    /** Algum pedaço ao contrário ficou sem a cópia: a prévia mostra os quadros dele sem som. */
    reverseFailed: pieces.some((piece) => piece.reverse && failed.some((range) => covers(range, piece))),
  }
}
