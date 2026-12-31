import { useCallback, useEffect, useRef, useState } from 'react'
import { COMMON_VIDEO_INPUT, type VideoInput } from '../../../core/video/formats'
import { keepFile } from '../../../core/local-file'
import { samePercent } from '../../../core/operation'
import { userMessage } from '../../../core/user-error'
import { checkVideoFile, type VideoCheck } from '../../../core/video/inspect'
import { incompleteNotice, videoErrorMessage, videoRejectionMessage } from '../../../core/video/messages'
import { VideoJobError, createVideoWorkerClient, isAbortError, type VideoWorkerClient } from '../../../workers/video-client'
import type { ProcessingJob, ThumbnailsJob, VideoInfo, VideoOutputFor } from '../../../workers/video-protocol'
import { useHandedOffFiles } from '../../shared/file-handoff'

/** Tarefas auxiliares, que não geram o arquivo final. */
type AsideJob = ThumbnailsJob

/** Textos que mudam de uma ferramenta de vídeo para outra ("Cortar" / "Recortar"). */
export interface VideoToolLabels {
  /** Verbo da ação principal: "Cortar". */
  action: string
  /** Gerúndio para o progresso: "Cortando". */
  progress: string
  /** Particípio no masculino: "cortado" ("Vídeo cortado."). */
  done: string
  /** Anúncio ao cancelar: "Corte cancelado.", "Compressão cancelada.". */
  cancelled: string
  /**
   * O que a ferramenta entrega; o padrão é um vídeo. Com `audio`: "Áudio extraído", "Baixar áudio" e player
   * de som; com `gif`: "GIF criado", "Baixar GIF" e o GIF animado, com botão de pausar.
   */
  output?: 'video' | 'audio' | 'gif'
  /** Botão para recomeçar com outro vídeo; o padrão é "{action} outro vídeo". */
  /** O que a ferramenta faz, no infinitivo, para "Vídeo pronto para editar."; o padrão é a ação em minúsculas. */
  purpose?: string
}

/** "Vídeo pronto para {purpose}." e "Escolha outro vídeo para {purpose}." */
/** "criar GIF": só a primeira letra muda (siglas continuam maiúsculas). */
export const purposeOf = (labels: VideoToolLabels) => labels.purpose ?? `${labels.action.charAt(0).toLowerCase()}${labels.action.slice(1)}`

const OUTPUT_TEXTS = {
  video: { noun: 'Vídeo', object: 'o vídeo', download: 'Baixar vídeo', view: 'Ver resultado' },
  audio: { noun: 'Áudio', object: 'o áudio', download: 'Baixar áudio', view: 'Ouvir resultado' },
  gif: { noun: 'GIF', object: 'o GIF', download: 'Baixar GIF', view: 'Ver resultado' },
} as const

/** Textos que dependem do que a ferramenta entrega (vídeo, som ou GIF). */
export const outputTexts = ({ output = 'video' }: VideoToolLabels) => OUTPUT_TEXTS[output]

export type VideoPhase = 'empty' | 'opening' | 'rejected' | 'ready' | 'processing' | 'done' | 'failed'

export interface VideoToolState {
  phase: VideoPhase
  /** Muda a cada vídeo escolhido: as opções da ferramenta recomeçam com o vídeo novo. */
  fileId: number
  file?: { name: string; size: number }
  info?: VideoInfo
  /** URL temporária do vídeo escolhido, para o player. Liberada ao trocar de vídeo ou sair. */
  sourceUrl?: string
  /** Motivo da recusa ou da falha, em linguagem simples. */
  message?: string
  /** De 0 a 1, enquanto processa. Zero: ainda sem número. */
  progress: number
  /** Muda a cada processamento. */
  runId: number
  /** Arquivo pronto; `note` explica algo sobre ele (ex.: o original foi mantido). */
  result?: { name: string; size: number; note?: string; url: string }
  /** Aviso quando chegam vários arquivos: só o primeiro abre. */
  notice?: string
}

type ProcessJob = (file: File) => ProcessingJob

/** O que entregar: o arquivo do Worker com outro nome, ou outra decisão (ex.: manter o original). */
export interface Delivery {
  blob: Blob
  name: string
  note?: string
}

/** Nome do arquivo de saída, ou a decisão do que entregar a partir do resultado do Worker e do original. */
export type DeliveryRule = string | ((output: { blob: Blob }, original: File) => Delivery)

const EMPTY: VideoToolState = { phase: 'empty', fileId: 0, progress: 0, runId: 0 }

const ONE_AT_A_TIME = 'Apenas o primeiro arquivo foi aberto: esta ferramenta processa um vídeo por vez.'

const errorMessage = (error: unknown, accepted: string) => videoErrorMessage(error instanceof VideoJobError ? error.code : 'unexpected', accepted)

interface VideoToolOptions {
  /** Confere também se o codificador do navegador respeita a taxa pedida (o comprimir depende disso). */
  checkSizeControl?: boolean
  /** O que a ferramenta abre; o padrão é MP4, MOV e WEBM (Converter, Comprimir e Criar GIF abrem também MKV). */
  input?: VideoInput
}

/**
 * Base das ferramentas de vídeo: um vídeo por vez. Valida pelo conteúdo, abre no Worker (formato,
 * duração, medidas e o que o navegador consegue fazer), processa com progresso e cancelamento e
 * entrega o resultado. O arquivo, o resultado e as URLs temporárias ficam em referências (fora do
 * estado do React) e são liberados ao trocar de vídeo, recomeçar ou sair da tela.
 * `labels` pode mudar com o modo da ferramenta (Converter: vídeo ou só o som): os anúncios usam os de agora.
 * `input` deve ser uma constante do módulo.
 */
export function useVideoTool(labels: VideoToolLabels, { checkSizeControl = false, input = COMMON_VIDEO_INPUT }: VideoToolOptions = {}) {
  const [state, setState] = useState<VideoToolState>(EMPTY)
  const currentLabels = useRef(labels)
  useEffect(() => {
    currentLabels.current = labels
  }, [labels])
  const [announcement, setAnnouncement] = useState('')
  const [completedRuns, setCompletedRuns] = useState(0)

  const client = useRef<VideoWorkerClient | null>(null)
  const file = useRef<File | null>(null)
  const result = useRef<File | null>(null)
  /** URL temporária do resultado, para ver como ficou. */
  const resultUrl = useRef<string | null>(null)
  const sourceUrl = useRef<string | null>(null)
  const opening = useRef<AbortController | null>(null)
  const running = useRef<AbortController | null>(null)
  const lastFileId = useRef(0)

  /** Descarta o resultado e libera a URL temporária dele. */
  const dropResult = useCallback(() => {
    result.current = null
    if (resultUrl.current) URL.revokeObjectURL(resultUrl.current)
    resultUrl.current = null
  }, [])

  const release = useCallback(() => {
    opening.current?.abort()
    opening.current = null
    running.current?.abort()
    running.current = null
    if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current)
    sourceUrl.current = null
    file.current = null
    dropResult()
  }, [dropResult])

  useEffect(() => {
    const instance = createVideoWorkerClient()
    client.current = instance
    return () => {
      release()
      instance.dispose()
      client.current = null
    }
  }, [release])

  const open = useCallback(
    async (picked: File, fileId: number) => {
      const controller = new AbortController()
      opening.current = controller
      const stale = () => controller.signal.aborted
      const reject = (message: string) => {
        file.current = null
        setState((current) => ({ ...current, phase: 'rejected', message }))
        setAnnouncement(`Vídeo recusado. ${message}`)
      }

      let chosen: File
      try {
        chosen = await keepFile(picked, { signal: controller.signal })
      } catch (error) {
        if (!stale()) reject(userMessage(error))
        return
      }
      if (stale()) return
      file.current = chosen

      let check: VideoCheck | null
      try {
        check = await checkVideoFile(chosen, input.formats)
      } catch {
        check = null // arquivo ilegível (ex.: removido do disco depois de escolhido)
      }
      if (stale()) return
      if (!check) return reject(videoErrorMessage('read-failed'))
      if (!check.ok) return reject(videoRejectionMessage(check.reason, input.labels))

      const worker = client.current
      if (!worker) return
      try {
        const { info } = await worker.run({ kind: 'inspect', file: chosen, checkSizeControl }, { signal: controller.signal })
        if (stale()) return
        const url = URL.createObjectURL(chosen)
        sourceUrl.current = url
        setState((current) => (current.fileId === fileId ? { ...current, phase: 'ready', info, sourceUrl: url } : current))
        const now = currentLabels.current
        setAnnouncement(now.output === 'audio' && !info.hasAudio ? 'Vídeo aberto. Ele não tem áudio para extrair.' : [`Vídeo pronto para ${purposeOf(now)}.`, incompleteNotice(info)].filter(Boolean).join(' '))
      } catch (error) {
        if (isAbortError(error) || stale()) return
        reject(errorMessage(error, input.labels))
      } finally {
        if (opening.current === controller) opening.current = null
      }
    },
    [checkSizeControl, input],
  )

  /** Um vídeo por vez: o novo substitui o atual, que é liberado. */
  const selectFiles = useCallback(
    (incoming: File[]) => {
      const [chosen] = incoming
      if (!chosen || running.current) return
      release()
      file.current = chosen
      lastFileId.current += 1
      const fileId = lastFileId.current
      setState((current) => ({
        phase: 'opening',
        runId: current.runId,
        fileId,
        file: { name: chosen.name, size: chosen.size },
        progress: 0,
        ...(incoming.length > 1 && { notice: ONE_AT_A_TIME }),
      }))
      setAnnouncement('Abrindo o vídeo…')
      void open(chosen, fileId)
    },
    [open, release],
  )

  /** O resultado sempre reflete as opções atuais: mudou alguma, ele é descartado. */
  const invalidateResult = useCallback(() => {
    if (!result.current) return
    dropResult()
    setState((current) => (current.phase === 'done' ? { ...current, phase: 'ready', result: undefined } : current))
  }, [dropResult])

  const run = useCallback(
    async (makeJob: ProcessJob, deliver: DeliveryRule) => {
      const worker = client.current
      const chosen = file.current
      if (!worker || !chosen || running.current) return
      const controller = new AbortController()
      running.current = controller
      dropResult()
      setState((current) => ({ ...current, phase: 'processing', runId: current.runId + 1, progress: 0, message: undefined, result: undefined }))
      const now = currentLabels.current
      const texts = outputTexts(now)
      setAnnouncement(`${now.progress} ${texts.object}…`)
      try {
        const output = await worker.run(makeJob(chosen), {
          signal: controller.signal,
          // Só enquanto esta execução é a da tela, e só quando a porcentagem muda.
          onProgress: (progress) => {
            if (running.current !== controller) return
            setState((current) => (current.phase === 'processing' && !samePercent(current.progress, progress) ? { ...current, progress } : current))
          },
        })
        const delivery = typeof deliver === 'string' ? { blob: output.blob, name: deliver } : deliver(output, chosen)
        const done = new File([delivery.blob], delivery.name, { type: delivery.blob.type })
        result.current = done
        const url = URL.createObjectURL(done)
        resultUrl.current = url
        setState((current) => ({ ...current, phase: 'done', progress: 1, result: { name: done.name, size: done.size, note: delivery.note, url } }))
        // Com observação (ex.: original mantido), ela é o que importa ouvir.
        setAnnouncement(delivery.note ? `${delivery.note} Pronto para baixar.` : `${texts.noun} ${now.done}. Pronto para baixar.`)
        setCompletedRuns((count) => count + 1)
      } catch (error) {
        // Cancelado pela pessoa (volta às opções) ou porque ela trocou de vídeo ou saiu (nada a fazer).
        if (isAbortError(error)) {
          if (running.current !== controller) return
          setState((current) => ({ ...current, phase: 'ready', progress: 0 }))
          setAnnouncement(now.cancelled)
          return
        }
        const message = errorMessage(error, input.labels)
        setState((current) => ({ ...current, phase: 'failed', message }))
        setAnnouncement(message)
      } finally {
        if (running.current === controller) running.current = null
      }
    },
    [dropResult, input],
  )

  const cancel = useCallback(() => running.current?.abort(), [])

  const reset = useCallback(() => {
    release()
    setState((current) => ({ ...EMPTY, fileId: current.fileId, runId: current.runId }))
    setAnnouncement('')
  }, [release])

  // Vídeo aberto em outra tela (ex.: no Início) chega já escolhido. Depois do efeito que cria o Worker.
  useHandedOffFiles('video', selectFiles, reset)

  const getResultFile = useCallback(() => result.current, [])

  /** O vídeo aberto (o original), para levar a outra ferramenta. */
  const getSourceFile = useCallback(() => file.current, [])

  /**
   * Tarefa auxiliar com o vídeo escolhido (ex.: miniaturas para a barra do editor), sem mudar a fase da
   * ferramenta. Usa a mesma fila do Worker: quem chama a cancela pelo `signal` ao trocar de vídeo ou sair.
   */
  const runAside = useCallback(async <J extends AsideJob>(makeJob: (file: File) => J, signal: AbortSignal): Promise<VideoOutputFor<J> | null> => {
    const worker = client.current
    const chosen = file.current
    if (!worker || !chosen) return null
    return worker.run(makeJob(chosen), { signal })
  }, [])

  return {
    input,
    state,
    announcement,
    setAnnouncement,
    completedRuns,
    selectFiles,
    run,
    runAside,
    cancel,
    reset,
    invalidateResult,
    getResultFile,
    getSourceFile,
  }
}

export type VideoTool = ReturnType<typeof useVideoTool>
