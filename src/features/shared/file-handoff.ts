import { useEffect, useLayoutEffect, useRef } from 'react'
import type { FileKind } from '../../core/file-kind'
import type { MediaKind } from '../../core/media-kind'

/**
 * Arquivos entregues de uma tela para a próxima ferramenta (ex.: escolhidos no Início).
 * Ficam só na memória desta aba, como os arquivos abertos em qualquer ferramenta:
 * nada é salvo no aparelho nem enviado a lugar algum.
 */
interface HandOff {
  kind: MediaKind
  files: readonly File[]
}

let pending: HandOff | null = null

/** Guarda os arquivos para a próxima ferramenta deste tipo que abrir. */
export function handOffFiles(kind: MediaKind, files: readonly File[]): void {
  pending = files.length > 0 ? { kind, files: [...files] } : null
}

/** Arquivos deixados para uma ferramenta deste tipo, sem retirá-los. */
export function peekHandOff(kind: MediaKind): readonly File[] | null {
  return pending?.kind === kind ? pending.files : null
}

/** Há arquivos a caminho da próxima ferramenta ("Usar em outra ferramenta", troca de ferramenta)? */
export function isHandingOff(): boolean {
  return pending !== null
}

/** Retira os arquivos entregues (só se ainda forem os mesmos). */
export function clearHandOff(files: readonly File[]): void {
  if (pending?.files === files) pending = null
}

interface OpenFilesSource {
  kind: MediaKind
  getFiles: () => readonly File[]
  /** O formato de cada um, para as funções que só abrem alguns (Word para PDF). */
  getKinds?: () => readonly FileKind[]
}

/** A ferramenta aberta agora e como obter os arquivos (originais) que estão nela. */
let openSource: OpenFilesSource | null = null

/**
 * A ferramenta informa enquanto está aberta como obter os arquivos que estão nela, para que
 * qualquer caminho até outra ferramenta (troca de ferramenta, barra lateral) os leve junto.
 */
export function useOpenFilesSource(kind: MediaKind, getFiles: () => readonly File[], getKinds?: () => readonly FileKind[]): void {
  const getFilesRef = useRef(getFiles)
  const getKindsRef = useRef(getKinds)
  useLayoutEffect(() => {
    getFilesRef.current = getFiles
    getKindsRef.current = getKinds
  })

  useEffect(() => {
    const source: OpenFilesSource = { kind, getFiles: () => getFilesRef.current(), getKinds: () => getKindsRef.current?.() ?? [] }
    openSource = source
    return () => {
      if (openSource === source) openSource = null
    }
  }, [kind])
}

/** Indo para outra ferramenta: leva os arquivos abertos, se ela abre o mesmo tipo de arquivo (e, com `opens`, o formato deles). */
export function handOffOpenFiles(targetKind: MediaKind, opens?: readonly FileKind[]): void {
  if (openSource?.kind !== targetKind) return
  if (opens && openSource.getKinds?.().some((kind) => !opens.includes(kind))) return
  const files = openSource.getFiles()
  if (files.length > 0) handOffFiles(targetKind, files)
}

/**
 * Recebe na ferramenta os arquivos entregues por outra tela.
 * No modo estrito do React a montagem se repete (monta, desmonta, monta): por isso os arquivos só
 * saem da entrega depois que a montagem assentou, e desmontar desfaz o recebimento.
 * Chame depois do efeito que cria o Worker: os efeitos rodam na ordem em que são declarados.
 * Com vários tipos (Converter PDF: documentos e imagens), recebe o que tiver sido entregue para qualquer um deles.
 */
export function useHandedOffFiles(kind: MediaKind | readonly MediaKind[], receive: (files: File[]) => void, undo: () => void): void {
  const receiveRef = useRef(receive)
  const undoRef = useRef(undo)
  useLayoutEffect(() => {
    receiveRef.current = receive
    undoRef.current = undo
  })
  // Em texto: uma lista nova a cada desenho da tela, com os mesmos tipos, não é uma entrega nova.
  const kinds = [kind].flat().join(' ')

  useEffect(() => {
    const files = (kinds.split(' ') as MediaKind[]).map(peekHandOff).find((found) => found !== null)
    if (!files) return
    receiveRef.current([...files])
    const settle = window.setTimeout(() => clearHandOff(files))
    return () => {
      window.clearTimeout(settle)
      undoRef.current()
    }
  }, [kinds])
}
