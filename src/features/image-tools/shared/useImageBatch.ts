import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { detectFileKind, type FileKind } from '../../../core/file-kind'
import type { SourceFormat } from '../../../core/image/formats'
import { checkPixels, inspectImageFile } from '../../../core/image/inspect'
import { batchLimitMessage, processingErrorMessage, reducedNotice, rejectionMessage, type RejectionReason } from '../../../core/image/messages'
import { keepFile } from '../../../core/local-file'
import { UserError } from '../../../core/user-error'
import { uniqueFileNames } from '../../../core/image/output-name'
import { ImageJobError, createImageWorkerClient, isAbortError, type ImageWorkerClient } from '../../../workers/image-client'
import { useHandedOffFiles } from '../../shared/file-handoff'
import { BatchItemError, type BatchProcess } from './batch-process'
import { INITIAL_BATCH_STATE, batchReducer, summarizeBatch } from './batch-state'
import { PREVIEW_SIZE, THUMBNAIL_SIZE, type BatchLabels } from './constants'

let lastId = 0
const nextId = () => `arquivo-${(lastId += 1)}`

const errorCode = (error: unknown) => (error instanceof ImageJobError ? error.code : 'unexpected')

/** Formatos sem leitor de cabeçalho: as medidas e a transparência vêm da imagem decodificada. */
const isHeaderless = (kind: FileKind) => kind === 'heic' || kind === 'avif' || kind === 'gif' || kind === 'bmp' || kind === 'tiff'

/** O formato, quando é um dos sem leitor de cabeçalho; o resto (inclusive o arquivo ilegível) a inspeção explica. */
async function headerlessFormat(file: File): Promise<SourceFormat | undefined> {
  if (file.size === 0) return undefined
  try {
    const kind = await detectFileKind(file)
    return isHeaderless(kind) ? (kind as SourceFormat) : undefined
  } catch {
    return undefined
  }
}

type PrepareResult = 'ready' | 'rejected' | 'cancelled'

/** Resumo para o leitor de tela depois de preparar os arquivos: inclui as recusas, que a lista mostra. */
function preparedAnnouncement(results: readonly PrepareResult[], skipped: number, labels: BatchLabels, limit: number): string {
  const ready = results.filter((result) => result === 'ready').length
  const rejected = results.filter((result) => result === 'rejected').length
  const action = labels.action.toLowerCase()
  const parts: string[] = []
  if (ready > 0) parts.push(ready === 1 ? `1 arquivo pronto para ${action}.` : `${ready} arquivos prontos para ${action}.`)
  if (rejected > 0) {
    parts.push(rejected === 1 ? '1 arquivo recusado; o motivo está na lista.' : `${rejected} arquivos recusados; os motivos estão na lista.`)
  }
  if (skipped > 0) parts.push(batchLimitMessage(skipped, limit))
  return parts.join(' ')
}

function finishedAnnouncement(succeeded: number, total: number, labels: BatchLabels): string {
  if (succeeded === 0) return 'Nenhuma imagem pôde ser processada.'
  if (succeeded < total) return `${succeeded} de ${total} imagens ${labels.done}s. As demais apresentaram erro.`
  return total === 1 ? `Imagem ${labels.done}. Pronta para baixar.` : `${total} imagens ${labels.done}s. Prontas para baixar.`
}

/**
 * Base de toda ferramenta de imagens em lote: valida, gera prévias, processa um arquivo por vez
 * e entrega os resultados. Arquivos, resultados e URLs temporárias ficam em referências (fora do
 * estado do React) e são liberados ao remover, recomeçar ou sair da tela.
 * `labels` deve ser uma constante do módulo da ferramenta. `maxFiles` limita quantas imagens a ferramenta usa
 * (a colagem, até 15); sem ele, não há número máximo (decisão do usuário em 11/12/2026). `smallerPreview` abre o JPG já
 * menor na prévia: só para a ferramenta que reabre a foto no tamanho de que precisa.
 */
export function useImageBatch(labels: BatchLabels, { maxFiles = Number.POSITIVE_INFINITY, smallerPreview = false }: { maxFiles?: number; smallerPreview?: boolean } = {}) {
  const [state, dispatch] = useReducer(batchReducer, INITIAL_BATCH_STATE)
  const [webpSupported, setWebpSupported] = useState<boolean>()
  const [announcement, setAnnouncement] = useState('')
  const [completedRuns, setCompletedRuns] = useState(0)

  const client = useRef<ImageWorkerClient | null>(null)
  const files = useRef(new Map<string, File>())
  const results = useRef(new Map<string, File>())
  /** URLs temporárias dos resultados, para ver como ficou. */
  const resultUrls = useRef(new Map<string, string>())
  const objectUrls = useRef(new Map<string, string[]>())
  const preparing = useRef(new Map<string, AbortController>())
  const activeRun = useRef<AbortController | null>(null)
  const items = useRef(state.items)

  useEffect(() => {
    items.current = state.items
  }, [state.items])

  const summary = useMemo(() => summarizeBatch(state.items), [state.items])

  /** Descarta o resultado de um arquivo e libera a URL temporária dele. */
  const dropResult = useCallback((id: string) => {
    results.current.delete(id)
    const url = resultUrls.current.get(id)
    if (url) URL.revokeObjectURL(url)
    resultUrls.current.delete(id)
  }, [])

  const releaseItem = useCallback(
    (id: string) => {
      preparing.current.get(id)?.abort()
      preparing.current.delete(id)
      for (const url of objectUrls.current.get(id) ?? []) URL.revokeObjectURL(url)
      objectUrls.current.delete(id)
      files.current.delete(id)
      dropResult(id)
    },
    [dropResult],
  )

  const releaseAll = useCallback(() => {
    const ids = new Set([...files.current.keys(), ...objectUrls.current.keys(), ...results.current.keys(), ...resultUrls.current.keys()])
    for (const id of ids) releaseItem(id)
  }, [releaseItem])

  useEffect(() => {
    const instance = createImageWorkerClient()
    client.current = instance
    instance.run({ kind: 'probe' }).then(
      (output) => setWebpSupported(output.webpEncoding),
      (error: unknown) => {
        if (!isAbortError(error)) setWebpSupported(false)
      },
    )
    return () => {
      activeRun.current?.abort()
      releaseAll()
      instance.dispose()
      client.current = null
    }
  }, [releaseAll])

  const prepare = useCallback(async (id: string, chosen: File): Promise<PrepareResult> => {
    const controller = new AbortController()
    preparing.current.set(id, controller)
    try {
      const reject = (reason: RejectionReason): PrepareResult => {
        files.current.delete(id)
        dispatch({ type: 'rejected', id, message: rejectionMessage(reason) })
        return 'rejected'
      }
      const file = await keepFile(chosen, { signal: controller.signal })
      if (controller.signal.aborted) return 'cancelled'
      files.current.set(id, file)
      // O cabeçalho sem canal de transparência basta; com o canal, quem sabe se ele é usado são os pixels.
      let inspectPixels = true
      let headerless = await headerlessFormat(file)
      if (controller.signal.aborted) return 'cancelled'
      if (!headerless) {
        const inspection = await inspectImageFile(file)
        if (controller.signal.aborted) return 'cancelled'
        if (inspection.ok) {
          inspectPixels = inspection.image.hasAlpha
          dispatch({ type: 'inspected', id, image: inspection.image })
        } else if (inspection.reason.code !== 'corrupt') return reject(inspection.reason)
        // Cabeçalho fora do comum (câmeras e apps de edição): quem diz se a imagem abre é o navegador, logo abaixo.
        else headerless = (await detectFileKind(file)) as SourceFormat
      }

      const worker = client.current
      if (!worker) return 'cancelled'
      // A prévia também prova que o arquivo decodifica: se falhar, ele é recusado já aqui.
      const output = await worker.run(
        { kind: 'preview', file, previewSize: PREVIEW_SIZE, thumbnailSize: THUMBNAIL_SIZE, inspect: inspectPixels, ...(smallerPreview && { smaller: true }) },
        controller.signal,
      )
      if (headerless) {
        const { width, height, hasAlpha = false, animated = false, pages } = output
        const tooMany = checkPixels(width, height)
        if (tooMany) return reject(tooMany)
        dispatch({ type: 'inspected', id, image: { format: headerless, width, height, hasAlpha, animated, ...(pages !== undefined && { pages }) } })
      }
      const thumbnailUrl = URL.createObjectURL(output.thumbnail)
      const previewUrl = URL.createObjectURL(output.preview)
      objectUrls.current.set(id, [thumbnailUrl, previewUrl])
      const { width, height, hasAlpha, replacement } = output
      if (replacement) files.current.set(id, new File([replacement], file.name, { type: replacement.type }))
      dispatch({ type: 'previewed', id, thumbnailUrl, previewUrl, width, height, ...(hasAlpha !== undefined && { hasAlpha }), ...(replacement && { notice: reducedNotice(file.name, width, height) }) })
      return 'ready'
    } catch (error) {
      if (isAbortError(error)) return 'cancelled'
      files.current.delete(id)
      dispatch({ type: 'rejected', id, message: error instanceof UserError ? error.message : processingErrorMessage(errorCode(error)) })
      return 'rejected'
    } finally {
      preparing.current.delete(id)
    }
  }, [smallerPreview])

  const addFiles = useCallback(
    (incoming: File[]) => {
      if (incoming.length === 0 || activeRun.current) return
      const accepted = incoming.slice(0, Math.max(0, maxFiles - items.current.length)).map((file) => ({ id: nextId(), file }))
      const skipped = incoming.length - accepted.length
      for (const { id, file } of accepted) files.current.set(id, file)
      dispatch({ type: 'added', files: accepted.map(({ id, file }) => ({ id, name: file.name, size: file.size })), overflow: skipped, limit: maxFiles })
      setAnnouncement(accepted.length === 1 ? 'Preparando 1 arquivo…' : `Preparando ${accepted.length} arquivos…`)
      void Promise.all(accepted.map(({ id, file }) => prepare(id, file))).then((outcomes) => {
        const text = preparedAnnouncement(outcomes, skipped, labels, maxFiles)
        if (text) setAnnouncement(text)
      })
    },
    [prepare, labels, maxFiles],
  )

  /** Resultados sempre refletem as opções atuais: mudou alguma, os prontos voltam para a fila. */
  const invalidateResults = useCallback(() => {
    if (!items.current.some((item) => item.status === 'done')) return
    for (const item of items.current) if (item.status === 'done') dropResult(item.id)
    dispatch({ type: 'invalidated' })
  }, [dropResult])

  const run = useCallback(
    async (process: BatchProcess) => {
      const worker = client.current
      // O que falhou entra de novo: com outras opções (ou na segunda vez) pode dar certo.
      const ready = items.current.filter((item) => item.status === 'ready' || item.status === 'failed')
      if (!worker || ready.length === 0 || activeRun.current) return

      const controller = new AbortController()
      activeRun.current = controller
      const taken = items.current.flatMap((item) => (item.status === 'done' && item.output ? [item.output.name] : []))
      dispatch({ type: 'queued', ids: ready.map((item) => item.id) })
      setAnnouncement(ready.length === 1 ? `${labels.progress} a imagem…` : `${labels.progress} ${ready.length} imagens…`)

      let succeeded = 0
      for (const item of ready) {
        if (controller.signal.aborted) break
        const file = files.current.get(item.id)
        if (!file) {
          dispatch({ type: 'failed', id: item.id, message: processingErrorMessage('unexpected') })
          continue
        }
        dispatch({ type: 'processing', id: item.id })
        try {
          const onProgress = (share: number, stage?: string) => dispatch({ type: 'progressed', share, ...(stage && { stage }) })
          const output = await process(file, item, { client: worker, signal: controller.signal, onProgress })
          const [name = output.name] = uniqueFileNames([output.name], taken)
          taken.push(name)
          const resultFile = new File([output.blob], name, { type: output.blob.type })
          results.current.set(item.id, resultFile)
          const url = URL.createObjectURL(resultFile)
          resultUrls.current.set(item.id, url)
          dispatch({ type: 'processed', id: item.id, output: { name, size: output.blob.size, note: output.note, url } })
          succeeded += 1
        } catch (error) {
          if (isAbortError(error)) break
          const message = error instanceof BatchItemError ? error.message : processingErrorMessage(errorCode(error))
          dispatch({ type: 'failed', id: item.id, message })
        }
      }

      activeRun.current = null
      if (controller.signal.aborted) {
        dispatch({ type: 'cancelled' })
        setAnnouncement(`${labels.noun} cancelada.`)
        return
      }
      dispatch({ type: 'finished' })
      setAnnouncement(finishedAnnouncement(succeeded, ready.length, labels))
      setCompletedRuns((count) => count + 1)
    },
    [labels],
  )

  const cancel = useCallback(() => activeRun.current?.abort(), [])

  const remove = useCallback(
    (id: string) => {
      if (activeRun.current) return
      releaseItem(id)
      dispatch({ type: 'removed', id })
    },
    [releaseItem],
  )

  const reset = useCallback(() => {
    activeRun.current?.abort()
    releaseAll()
    dispatch({ type: 'reset' })
    setAnnouncement('')
  }, [releaseAll])

  // Imagens abertas em outra tela (ex.: no Início) chegam já escolhidas. Depois do efeito que cria o Worker.
  useHandedOffFiles('image', addFiles, reset)

  const getResultFile = useCallback((id: string) => results.current.get(id), [])

  /** O arquivo original de um item (ex.: para a colagem montar o arquivo na ordem escolhida, ou para o detalhe). */
  const getFile = useCallback((id: string) => files.current.get(id), [])

  /** Os arquivos originais abertos, na ordem da lista (os recusados já saíram): para levar a outra ferramenta. */
  const getOriginalFiles = useCallback(
    () => items.current.flatMap((item) => {
      const file = files.current.get(item.id)
      return file ? [file] : []
    }),
    [],
  )

  const getResultFiles = useCallback(
    () => items.current.flatMap((item) => results.current.get(item.id) ?? []),
    [],
  )

  const createZip = useCallback(
    async (zipName: string) => {
      const worker = client.current
      if (!worker) throw new Error('Worker de imagens indisponível')
      const entries = getResultFiles().map((file) => ({ name: file.name, blob: file }))
      const output = await worker.run({ kind: 'zip', entries })
      return { blob: output.blob, name: zipName }
    },
    [getResultFiles],
  )

  return {
    items: state.items,
    notice: state.notice,
    progress: state.run,
    runs: state.runs,
    summary,
    webpSupported,
    announcement,
    completedRuns,
    addFiles,
    remove,
    reset,
    run,
    cancel,
    invalidateResults,
    getResultFile,
    getFile,
    getResultFiles,
    getOriginalFiles,
    createZip,
  }
}

export type ImageBatch = ReturnType<typeof useImageBatch>
