import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { FILE_KINDS, acceptOf, detectFileKind, kindList, type FileKind } from '../../core/file-kind'
import { LOCKED } from '../../core/office/legacy/messages'
import { keepFile } from '../../core/local-file'
import { createTurns } from '../../core/turns'
import { UserError, isAbort } from '../../core/user-error'
import { WorkerLost } from '../../workers/rpc-client'
import type { InputSpec, Inspected, KitFile } from './types'

let lastId = 0

/** Filtro do seletor do sistema (o conteúdo é conferido depois). */
export const acceptFor = (input: InputSpec): string => (input.anyFile ? '' : [acceptOf(input.kinds), ...(input.alsoAccept ? [input.alsoAccept] : [])].join(','))

/** Frase com ponto final; a dica, quando há, vira outra frase. */
const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`)

/** "várias imagens de uma vez", "até 2 imagens de uma vez"; nada quando é um por vez. */
function howMany(max: number, noun: InputSpec['noun']): string[] {
  if (max <= 1) return []
  return [Number.isFinite(max) ? `até ${max} ${noun.many} de uma vez` : `${noun.female ? 'várias' : 'vários'} de uma vez`]
}

/**
 * "JPG, PNG ou WEBP, várias de uma vez.": a mesma pontuação em todas as áreas de abrir. Sem tamanho máximo: não há
 * (decisão do usuário em 11/12/2026).
 */
export function inputHint({ kinds, max = 1, noun, hint, anyFile, summary }: InputSpec): string {
  if (summary) return sentence(summary)
  return [sentence([anyFile ? 'Qualquer arquivo' : kindList(kinds), ...howMany(max, noun)].join(', ')), ...(hint ? [sentence(hint)] : [])].join(' ')
}

/** Quantos arquivos cabem, conforme o que já está aberto. */
export const maxFiles = (input: InputSpec, files: ReadonlyArray<Pick<KitFile, 'kind'>>): number => input.maxFor?.(files.map((item) => item.kind)) ?? input.max ?? 1

/** "uma imagem", "um PDF"; quem abre arquivos de vários tipos diz só que o tipo não é aceito. */
const whatItShouldBe = (noun: InputSpec['noun']): string => (noun.one === 'arquivo' ? 'de um tipo aceito' : `${noun.female ? 'uma' : 'um'} ${noun.one}`)

function rejection(file: File, kind: FileKind, input: InputSpec): string | null {
  if (file.size === 0) return 'O arquivo está vazio.'
  if (input.kinds.includes(kind)) return null
  const refusal = input.refusals?.[kind]
  if (refusal) return refusal
  const expected = `Escolha ${kindList(input.kinds)}.`
  if (kind === 'locked-office') return LOCKED
  if (kind === 'legacy-office') return `Este arquivo é de um formato antigo que esta ferramenta não abre. ${expected}`
  // A mesma frase das ferramentas de imagem e de vídeo: a extensão pode estar certa e o arquivo, estragado.
  if (kind === 'unknown') return `Não foi possível abrir o arquivo: ele pode estar danificado ou não ser ${whatItShouldBe(input.noun)}. ${expected}`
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

/**
 * Arquivos abertos (decodificados) ao mesmo tempo. Cada um ocupa um Worker e a imagem inteira na memória: com dezenas de
 * fotos escolhidas, todas juntas estouravam a memória do celular, e algumas eram recusadas como corrompidas.
 */
const maxOpenings = (): number => (matchMedia('(pointer: coarse)').matches ? 1 : 4)

/** Caindo o Worker ao abrir, tenta mais uma vez antes de recusar o arquivo. */
async function withSecondChance<T>(work: () => Promise<T>, signal: AbortSignal): Promise<T> {
  try {
    return await work()
  } catch (error) {
    if (!(error instanceof WorkerLost) || signal.aborted) throw error
    return work()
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
  // Uma fila por tela: sair dela não deixa nada esperando na próxima.
  const [inTurn] = useState(() => createTurns(maxOpenings()))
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
        patch(id, { status: 'rejected', reading: false, message })
        callbacks.current.announce(`${file.name} recusado. ${message}`)
      }
      try {
        const kept = await keepFile(file, { signal: controller.signal })
        if (controller.signal.aborted) return
        patch(id, { file: kept })
        const kind = await detectFileKind(kept)
        if (controller.signal.aborted) return
        const reason = rejection(kept, kind, input)
        if (reason) return reject(reason)
        if (inspect) patch(id, { reading: true })
        const { signal } = controller
        const inspected = inspect ? await inTurn(async () => (signal.aborted ? undefined : withSecondChance(() => inspect(kept, kind, signal), signal))) : undefined
        if (controller.signal.aborted) return
        let thumbnailUrl: string | undefined
        if (inspected?.thumbnail) {
          thumbnailUrl = URL.createObjectURL(inspected.thumbnail)
          urls.current.set(id, thumbnailUrl)
        }
        // Quem só guarda ou descreve o arquivo (ZIP, Informações) usa ele inteiro.
        const pagesNotice = kind === 'tiff' && !input.anyFile ? await tiffNotice(kept) : ''
        if (controller.signal.aborted) return
        const { replacement } = inspected ?? {}
        if (pagesNotice || replacement) setNotice((current) => [current, pagesNotice, replacement?.notice].filter(Boolean).join(' '))
        patch(id, { ...(replacement && { file: new File([replacement.blob], file.name, { type: replacement.blob.type }) }), kind, status: 'ready', reading: false, meta: inspected?.meta, info: inspected?.info, thumbnailUrl })
        callbacks.current.announce(`${file.name} pronto.`)
      } catch (failure) {
        if (isAbort(failure) || controller.signal.aborted) return
        if (import.meta.env.DEV) console.error(failure)
        reject(failure instanceof UserError ? failure.message : 'Não foi possível abrir este arquivo. Tente novamente; se o erro continuar, ele pode estar danificado.')
      } finally {
        opening.current.delete(id)
      }
    },
    [input, inspect, patch, inTurn],
  )

  const addFiles = useCallback(
    (incoming: File[]): readonly string[] => {
      if (!input || incoming.length === 0 || callbacks.current.isLocked()) return []
      callbacks.current.onListChange()
      let current = filesRef.current
      // Um por vez (agora): o que chega toma o lugar, e o limite volta a ser o de quem chega.
      if (maxFiles(input, current) === 1) {
        for (const item of current) release(item.id)
        current = []
      }
      const max = maxFiles(input, current)
      const counted = incoming.slice(0, Math.max(0, max - current.length))
      const accepted = counted.map((file) => ({ id: `item-${++lastId}`, file, kind: 'unknown' as FileKind, status: 'opening' as const }))
      const left = incoming.length - accepted.length
      const many = `${left === 1 ? '1 arquivo ficou' : `${left} arquivos ficaram`} de fora`
      setNotice(left === 0 ? '' : max === 1 ? 'Só o primeiro arquivo foi aberto: esta ferramenta trabalha com um por vez.' : `${many}: esta ferramenta trabalha com ${max} por vez.`)
      commit([...current, ...accepted])
      callbacks.current.announce('Abrindo…')
      for (const item of accepted) void open(item.id, item.file)
      return accepted.map(({ id }) => id)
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
