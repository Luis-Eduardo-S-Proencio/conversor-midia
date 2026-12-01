import { useCallback, useEffect, useRef, useState } from 'react'
import { checkPdfFile, type PdfCheck } from '../../../core/document/inspect'
import { conversionNotes, documentErrorMessage, pdfRejectionMessage } from '../../../core/document/messages'
import { docxOutputName } from '../../../core/document/output-name'
import { DocumentJobError, isAbortError, runDocumentJob } from '../../../workers/document-client'
import type { DocumentPreview } from '../../../workers/document-protocol'
import { useHandedOffFiles, useOpenFilesSource } from '../../shared/file-handoff'

export type PdfPhase = 'empty' | 'opening' | 'rejected' | 'ready' | 'processing' | 'done' | 'failed'

export interface PdfResult {
  name: string
  size: number
  notes: string[]
  preview: DocumentPreview
  /** Figuras da prévia, pelo índice: URLs temporárias, liberadas com o resultado. */
  imageUrls: ReadonlyMap<number, string>
}

export interface PdfToolState {
  phase: PdfPhase
  file?: { name: string; size: number }
  pages?: number
  /** Primeira página do PDF, para mostrar o que foi aberto; falta onde o navegador não a desenha no Worker. */
  firstPageUrl?: string
  /** Motivo da recusa ou da falha, em linguagem simples. */
  message?: string
  /** De 0 a 1, enquanto converte. */
  progress: number
  result?: PdfResult
  /** Aviso quando chegam vários arquivos: só o primeiro abre. */
  notice?: string
}

const EMPTY: PdfToolState = { phase: 'empty', progress: 0 }

const ONE_AT_A_TIME = 'Só o primeiro arquivo foi aberto: esta ferramenta trabalha com um PDF por vez.'

const errorMessage = (error: unknown) => documentErrorMessage(error instanceof DocumentJobError ? error.code : 'unexpected')

/**
 * PDF para Word: um PDF por vez. Confere pelo conteúdo, abre no Worker (páginas, primeira página, senha, texto),
 * converte com progresso e cancelamento e entrega o .docx. O arquivo, o resultado e as URLs temporárias ficam
 * fora do estado do React e são liberados ao trocar de PDF, recomeçar ou sair da tela.
 */
export function usePdfToWord() {
  const [state, setState] = useState<PdfToolState>(EMPTY)
  const [announcement, setAnnouncement] = useState('')
  const [completedRuns, setCompletedRuns] = useState(0)

  const file = useRef<File | null>(null)
  const result = useRef<File | null>(null)
  /** A tarefa do Worker em andamento (abrir ou converter). */
  const running = useRef<AbortController | null>(null)
  const urls = useRef<{ firstPage?: string; result: string[] }>({ result: [] })

  const dropResult = useCallback(() => {
    result.current = null
    for (const url of urls.current.result) URL.revokeObjectURL(url)
    urls.current.result = []
  }, [])

  const release = useCallback(() => {
    running.current?.abort()
    running.current = null
    if (urls.current.firstPage) URL.revokeObjectURL(urls.current.firstPage)
    delete urls.current.firstPage
    file.current = null
    dropResult()
  }, [dropResult])

  useEffect(() => release, [release])

  const open = useCallback(async (chosen: File) => {
    const controller = new AbortController()
    running.current = controller
    const reject = (message: string) => {
      file.current = null
      setState((current) => ({ ...current, phase: 'rejected', message }))
      setAnnouncement(`PDF recusado. ${message}`)
    }
    try {
      let check: PdfCheck | null
      try {
        check = await checkPdfFile(chosen)
      } catch {
        check = null // arquivo ilegível (ex.: removido do disco depois de escolhido)
      }
      if (controller.signal.aborted) return
      if (!check) return reject(documentErrorMessage('read-failed'))
      if (!check.ok) return reject(pdfRejectionMessage(check.reason))
      const { info } = await runDocumentJob({ kind: 'inspect', file: chosen }, { signal: controller.signal })
      if (controller.signal.aborted) return
      const firstPageUrl = info.firstPage && URL.createObjectURL(info.firstPage)
      if (firstPageUrl) urls.current.firstPage = firstPageUrl
      setState((current) => ({ ...current, phase: 'ready', pages: info.pages, ...(firstPageUrl && { firstPageUrl }) }))
      setAnnouncement('PDF pronto para converter.')
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) return
      reject(errorMessage(error))
    } finally {
      if (running.current === controller) running.current = null
    }
  }, [])

  /** Um PDF por vez: o novo substitui o atual, que é liberado. */
  const selectFiles = useCallback(
    (incoming: File[]) => {
      const [chosen] = incoming
      if (!chosen) return
      release()
      file.current = chosen
      setState({ phase: 'opening', file: { name: chosen.name, size: chosen.size }, progress: 0, ...(incoming.length > 1 && { notice: ONE_AT_A_TIME }) })
      setAnnouncement('Abrindo o PDF…')
      void open(chosen)
    },
    [open, release],
  )

  const convert = useCallback(async () => {
    const chosen = file.current
    if (!chosen || running.current) return
    const controller = new AbortController()
    running.current = controller
    dropResult()
    setState(({ message: _message, result: _result, ...current }) => ({ ...current, phase: 'processing', progress: 0 }))
    setAnnouncement('Convertendo o PDF…')
    try {
      const output = await runDocumentJob(
        { kind: 'pdf-to-word', file: chosen },
        { signal: controller.signal, onProgress: (progress) => setState((current) => (current.phase === 'processing' ? { ...current, progress } : current)) },
      )
      const done = new File([output.blob], docxOutputName(chosen.name), { type: output.blob.type })
      result.current = done
      const imageUrls = new Map(output.preview.images.map(({ index, blob }) => [index, URL.createObjectURL(blob)]))
      urls.current.result = [...imageUrls.values()]
      const notes = conversionNotes(output.notes)
      setState((current) => ({ ...current, phase: 'done', progress: 1, result: { name: done.name, size: done.size, notes, preview: output.preview, imageUrls } }))
      setAnnouncement(['Documento convertido. Pronto para baixar.', ...notes].join(' '))
      setCompletedRuns((count) => count + 1)
    } catch (error) {
      // Cancelado pela pessoa (volta a poder converter) ou porque ela trocou de PDF ou saiu (nada a fazer).
      if (isAbortError(error)) {
        if (running.current !== controller) return
        setState((current) => ({ ...current, phase: 'ready', progress: 0 }))
        setAnnouncement('Conversão cancelada.')
        return
      }
      const message = errorMessage(error)
      setState((current) => ({ ...current, phase: 'failed', message }))
      setAnnouncement(message)
    } finally {
      if (running.current === controller) running.current = null
    }
  }, [dropResult])

  const cancel = useCallback(() => running.current?.abort(), [])

  const reset = useCallback(() => {
    release()
    setState(EMPTY)
    setAnnouncement('')
  }, [release])

  // PDF aberto em outra tela (ex.: no Início) chega já escolhido.
  useHandedOffFiles('document', selectFiles, reset)
  useOpenFilesSource('document', () => (file.current ? [file.current] : []))

  const getResultFile = useCallback(() => result.current, [])

  return { state, announcement, completedRuns, selectFiles, convert, cancel, reset, getResultFile }
}
