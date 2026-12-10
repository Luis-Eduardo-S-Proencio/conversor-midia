import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { FILE_KINDS, acceptOf, detectFileKind, kindList, type FileKind } from '../../core/file-kind'
import { formatBytes } from '../../core/format'
import { UserError, isAbort } from '../../core/user-error'
import type { InputSpec, Inspected, KitFile } from './types'

let lastId = 0

/** Filtro do seletor do sistema (o conteúdo é conferido depois). */
export const acceptFor = (input: InputSpec): string => (input.anyFile ? '' : acceptOf(input.kinds))

/** Frase com ponto final; a dica, quando há, vira outra frase. */
const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`)

/**
 * "JPG, PNG ou WEBP, até 50 MB cada, até 20 imagens de uma vez.": a mesma pontuação em todas as áreas de abrir
 * (antes saía "…cada. até 20 imagens", com minúscula depois do ponto).
 */
export function inputHint({ kinds, max = 1, maxBytes, maxTotalBytes, noun, hint, anyFile, summary }: InputSpec): string {
  if (summary) return sentence(summary)
  const together = maxTotalBytes !== undefined && max > 1 ? [`${formatBytes(maxTotalBytes)} ${noun.female ? 'juntas' : 'juntos'}`] : []
  const limits = [`até ${formatBytes(maxBytes)}${max > 1 ? ' cada' : ''}`, ...(max > 1 ? [`até ${max} ${noun.many} de uma vez`] : []), ...together]
  return [sentence(`${anyFile ? 'Qualquer arquivo' : kindList(kinds)}, ${limits.join(', ')}`), ...(hint ? [sentence(hint)] : [])].join(' ')
}

/** Quantos arquivos cabem, conforme o que já está aberto. */
export const maxFiles = (input: InputSpec, files: ReadonlyArray<Pick<KitFile, 'kind'>>): number => input.maxFor?.(files.map((item) => item.kind)) ?? input.max ?? 1

/** Os que chegam e cabem, na ordem, sem a soma com os abertos passar de `limit`. */
export function fitTotal(incoming: readonly File[], open: ReadonlyArray<Pick<KitFile, 'file'>>, limit: number | undefined): File[] {
  if (limit === undefined) return [...incoming]
  let total = open.reduce((sum, item) => sum + item.file.size, 0)
  const fitting: File[] = []
  for (const file of incoming) {
    if (total + file.size > limit) break
    total += file.size
    fitting.push(file)
  }
  return fitting
}

/** "uma imagem", "um PDF"; quem abre arquivos de vários tipos diz só que o tipo não é aceito. */
const whatItShouldBe = (noun: InputSpec['noun']): string => (noun.one === 'arquivo' ? 'de um tipo aceito' : `${noun.female ? 'uma' : 'um'} ${noun.one}`)

function rejection(file: File, kind: FileKind, input: InputSpec): string | null {
  if (file.size === 0) return 'O arquivo está vazio.'
  if (file.size > input.maxBytes) return `O arquivo tem mais de ${formatBytes(input.maxBytes)}, o limite por arquivo.`
  if (input.kinds.includes(kind)) return null
  const expected = `Escolha ${kindList(input.kinds)}.`
  if (kind === 'legacy-office') return 'É um documento do Office no formato antigo (.doc, .xls, .ppt) ou com senha. Salve uma cópia no formato atual, sem senha, e escolha a cópia.'
  // A mesma frase das ferramentas de imagem e de vídeo: a extensão pode estar certa e o arquivo, estragado.
  if (kind === 'unknown') return `Não deu para abrir: o arquivo pode estar danificado ou não ser ${whatItShouldBe(input.noun)}. ${expected}`
  return `Este arquivo é ${FILE_KINDS[kind].label}, que esta ferramenta não abre. ${expected}`
}

/** Só a primeira página do TIFF é usada: quem abre um arquivo de várias precisa saber. Estragado, a abertura explica. */
async function tiffNotice(file: File): Promise<string> {
  const { countTiffPages } = await import('../../core/image/decode/tiff')
  try {
    const pages = countTiffPages(new Uint8Array(await file.arrayBuffer()))
    return pages > 1 ? `${file.name} tem ${pages} páginas: só a primeira é usada.` : ''
  } catch (failure) {
    if (import.meta.env.DEV) console.error(failure)
    return ''
  }
}

interface KitFilesOptions<I> {
  input: InputSpec | undefined
  /** Abre e valida cada arquivo (além da assinatura). Lance `UserError` para recusar com explicação. */
  inspect?: (file: File, kind: FileKind, signal: AbortSignal) => Promise<Inspected<I>>
  /** Avisos para o leitor de tela. */
  announce: (message: string) => void
  /** Processando: nada entra nem sai. */
  isLocked: () => boolean
  /** A lista mudou: o resultado de antes deixa de valer. */
  onListChange: () => void
  /** Um arquivo ficou pronto. */
  onReady?: (files: ReadonlyArray<KitFile<I>>) => void
  /** Um arquivo terminou de abrir, pronto ou recusado. */
  onSettled?: (files: ReadonlyArray<KitFile<I>>) => void
}

/**
 * Arquivos abertos numa ferramenta ou num editor: validados pelo conteúdo, com miniatura e dados. As URLs das
 * miniaturas são liberadas ao remover o arquivo ou sair da tela.
 */
export function useKitFiles<I>({ input, inspect, announce, isLocked, onListChange, onReady, onSettled }: KitFilesOptions<I>) {
  const [files, setFiles] = useState<ReadonlyArray<KitFile<I>>>([])
  const [notice, setNotice] = useState('')
  const filesRef = useRef(files)
  const urls = useRef(new Map<string, string>())
  const opening = useRef(new Map<string, AbortController>())
  const callbacks = useRef({ announce, isLocked, onListChange, onReady, onSettled })
  useLayoutEffect(() => {
    callbacks.current = { announce, isLocked, onListChange, onReady, onSettled }
  })

  const commit = useCallback((next: ReadonlyArray<KitFile<I>>) => {
    filesRef.current = next
    setFiles(next)
  }, [])

  const release = useCallback((id: string) => {
    opening.current.get(id)?.abort()
    opening.current.delete(id)
    const url = urls.current.get(id)
    if (url) URL.revokeObjectURL(url)
    urls.current.delete(id)
  }, [])

  useEffect(() => {
    const openingFiles = opening.current
    const thumbnails = urls.current
    return () => {
      for (const controller of openingFiles.values()) controller.abort()
      openingFiles.clear()
      for (const url of thumbnails.values()) URL.revokeObjectURL(url)
      thumbnails.clear()
    }
  }, [])

  const patch = useCallback(
    (id: string, changes: Partial<KitFile<I>>) => {
      commit(filesRef.current.map((item) => (item.id === id ? { ...item, ...changes } : item)))
      if (changes.status === 'ready') callbacks.current.onReady?.(filesRef.current)
      if (changes.status === 'ready' || changes.status === 'rejected') callbacks.current.onSettled?.(filesRef.current)
    },
    [commit],
  )

  const open = useCallback(
    async (id: string, file: File) => {
      if (!input) return
      const controller = new AbortController()
      opening.current.set(id, controller)
      const reject = (message: string) => {
        patch(id, { status: 'rejected', message })
        callbacks.current.announce(`${file.name} recusado. ${message}`)
      }
      try {
        const kind = await detectFileKind(file)
        if (controller.signal.aborted) return
        const reason = rejection(file, kind, input)
        if (reason) return reject(reason)
        const inspected = inspect ? await inspect(file, kind, controller.signal) : undefined
        if (controller.signal.aborted) return
        let thumbnailUrl: string | undefined
        if (inspected?.thumbnail) {
          thumbnailUrl = URL.createObjectURL(inspected.thumbnail)
          urls.current.set(id, thumbnailUrl)
        }
        // Quem só guarda ou descreve o arquivo (ZIP, Informações) usa ele inteiro.
        const pagesNotice = kind === 'tiff' && !input.anyFile ? await tiffNotice(file) : ''
        if (controller.signal.aborted) return
        if (pagesNotice) setNotice((current) => [current, pagesNotice].filter(Boolean).join(' '))
        patch(id, { kind, status: 'ready', meta: inspected?.meta, info: inspected?.info, thumbnailUrl })
        callbacks.current.announce(`${file.name} pronto.`)
      } catch (failure) {
        if (isAbort(failure) || controller.signal.aborted) return
        if (import.meta.env.DEV) console.error(failure)
        reject(failure instanceof UserError ? failure.message : 'Não foi possível abrir este arquivo. Ele pode estar corrompido.')
      } finally {
        opening.current.delete(id)
      }
    },
    [input, inspect, patch],
  )

  const addFiles = useCallback(
    (incoming: File[]) => {
      if (!input || incoming.length === 0 || callbacks.current.isLocked()) return
      callbacks.current.onListChange()
      let current = filesRef.current
      // Um por vez (agora): o que chega toma o lugar, e o limite volta a ser o de quem chega.
      if (maxFiles(input, current) === 1) {
        for (const item of current) release(item.id)
        current = []
      }
      const max = maxFiles(input, current)
      const counted = incoming.slice(0, Math.max(0, max - current.length))
      const fitting = fitTotal(counted, current, input.maxTotalBytes)
      const accepted = fitting.map((file) => ({ id: `item-${++lastId}`, file, kind: 'unknown' as FileKind, status: 'opening' as const }))
      const left = incoming.length - accepted.length
      const byTotal = fitting.length < counted.length && input.maxTotalBytes !== undefined
      const many = `${left === 1 ? '1 arquivo ficou' : `${left} arquivos ficaram`} de fora`
      setNotice(left === 0 ? '' : max === 1 ? 'Só o primeiro arquivo foi aberto: esta ferramenta trabalha com um por vez.' : byTotal ? `${many}: juntos, os arquivos passariam de ${formatBytes(input.maxTotalBytes ?? 0)}, o que cabe na memória para montar um arquivo só.` : `${many}: o limite é de ${max} por vez.`)
      commit([...current, ...accepted])
      callbacks.current.announce('Abrindo…')
      for (const item of accepted) void open(item.id, item.file)
    },
    [input, commit, open, release],
  )

  const removeFile = useCallback(
    (id: string) => {
      if (callbacks.current.isLocked()) return
      release(id)
      callbacks.current.onListChange()
      commit(filesRef.current.filter((item) => item.id !== id))
    },
    [commit, release],
  )

  const moveFile = useCallback(
    (id: string, step: -1 | 1) => {
      const from = filesRef.current.findIndex((item) => item.id === id)
      const to = from + step
      const item = filesRef.current[from]
      if (callbacks.current.isLocked() || !item || to < 0 || to >= filesRef.current.length) return
      const next = filesRef.current.toSpliced(from, 1).toSpliced(to, 0, item)
      callbacks.current.onListChange()
      commit(next)
      callbacks.current.announce(`${item.file.name}: posição ${to + 1} de ${next.length}.`)
    },
    [commit],
  )

  const clearFiles = useCallback(() => {
    for (const item of filesRef.current) release(item.id)
    commit([])
    setNotice('')
  }, [commit, release])

  /** Os prontos agora: lidos nos eventos, onde o estado da última renderização pode estar atrasado. */
  const readyFiles = useCallback(() => filesRef.current.filter((item) => item.status === 'ready'), [])

  /** Some com o que foi recusado e com o aviso. */
  const clearRejected = useCallback(() => {
    if (callbacks.current.isLocked()) return
    commit(filesRef.current.filter((item) => item.status !== 'rejected'))
    setNotice('')
  }, [commit])

  return { files, notice, addFiles, removeFile, moveFile, clearFiles, clearRejected, readyFiles }
}
