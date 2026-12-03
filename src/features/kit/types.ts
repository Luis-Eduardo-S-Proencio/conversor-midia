import type { LucideIcon } from 'lucide-react'
import type { ComponentType, ReactNode } from 'react'
import type { MetaItem } from '../../components/ui/MetaChips'
import type { Category } from '../../app/tool-catalog'
import type { FileKind } from '../../core/file-kind'

/* Uma ferramenta do kit: o que ela abre, as opções e como processa. A tela (KitToolPage) cuida do resto. */

export interface InputSpec {
  kinds: readonly FileKind[]
  /** Quantos arquivos por vez (padrão: 1). */
  max?: number
  /** Quantos são precisos para começar (padrão: 1). */
  min?: number
  maxBytes: number
  /** Nome do que se escolhe: "PDF", "imagem". */
  noun: { one: string; many: string; female?: boolean }
  /** A ordem dos arquivos importa (unir): mostra os botões de mudar a ordem. */
  ordered?: boolean
  /** Aceita qualquer arquivo: sem filtro no seletor nem lista de formatos. */
  anyFile?: boolean
  /** Complemento da dica de formatos. */
  hint?: string
}

/** Um arquivo aberto. `info` é o que a inspeção da ferramenta devolveu. */
export interface KitFile<I = unknown> {
  id: string
  file: File
  kind: FileKind
  status: 'opening' | 'ready' | 'rejected'
  message?: string
  meta?: readonly MetaItem[]
  thumbnailUrl?: string
  info?: I
}

export interface Inspected<I> {
  info: I
  meta?: readonly MetaItem[]
  /** Miniatura na lista. */
  thumbnail?: Blob
}

export interface OutputFile {
  name: string
  blob: Blob
}

export interface RunResult {
  files: OutputFile[]
  /** O que a pessoa precisa saber sobre o resultado. */
  notes?: string[]
  /** Dados do resultado ("Páginas": "12"). */
  details?: readonly MetaItem[]
  /** Tamanho de antes, para mostrar a economia (só com um arquivo de saída ou somando todos). */
  beforeBytes?: number
  /** Nome do ZIP quando há vários arquivos. */
  zipName?: string
  /** Texto para ler e copiar na própria tela (ex.: texto extraído). */
  text?: string
  /** Explicação no lugar da prévia, quando ela não é possível. */
  message?: string
}

export interface RunContext<O, I> {
  files: ReadonlyArray<KitFile<I>>
  options: O
  signal: AbortSignal
  onProgress: (value: number) => void
}

type Key<O> = Extract<keyof O, string>

interface FieldBase<O> {
  when?: (options: O) => boolean
  hint?: ReactNode | ((options: O) => ReactNode)
}

export interface Choice {
  value: string
  label: string
  disabled?: boolean
}

export type FieldSpec<O> = FieldBase<O> &
  (
    | { type: 'segmented'; key: Key<O>; label: string; options: readonly Choice[]; columns?: 3 | 4 }
    | { type: 'select'; key: Key<O>; label: string; options: readonly Choice[] }
    | { type: 'slider'; key: Key<O>; label: string; min: number; max: number; step?: number; format?: (value: number) => string }
    | { type: 'number'; key: Key<O>; label: string; min?: number; max?: number; step?: number; unit?: string }
    | { type: 'text'; key: Key<O>; label: string; placeholder?: string; maxLength?: number; multiline?: boolean; password?: boolean }
    | { type: 'toggle'; key: Key<O>; label: string }
    | { type: 'color'; key: Key<O>; label: string }
    | { type: 'file'; key: Key<O>; label: string; kinds: readonly FileKind[]; button: string }
    | { type: 'note'; text: string }
  )

export interface WorkspaceProps<O, I> {
  files: ReadonlyArray<KitFile<I>>
  options: O
  onChange: (changes: Partial<O>) => void
  busy: boolean
}

/** Texto fixo ou que muda com as opções (ex.: o nome da ação em cada modo). */
export type Label<O> = string | ((options: O) => string)

export const labelOf = <O>(label: Label<O>, options: O): string => (typeof label === 'function' ? label(options) : label)

export interface ToolDefinition<O extends object, I = unknown> {
  /** Identificador no catálogo: dá o título, o endereço e a categoria. */
  id: string
  lead: string
  input?: InputSpec
  defaults: O
  /** Opções pedidas no endereço ("?modo=unir", de uma ferramenta que entrou nesta), lidas uma vez ao abrir. */
  fromAddress?: (params: URLSearchParams) => Partial<O>
  fields?: readonly FieldSpec<O>[] | ((context: { options: O; files: ReadonlyArray<KitFile<I>> }) => readonly FieldSpec<O>[])
  /** Abre e valida cada arquivo (além da assinatura). Lance `UserError` para recusar com explicação. */
  inspect?: (file: File, kind: FileKind, signal: AbortSignal) => Promise<Inspected<I>>
  /** Área de trabalho no lugar da prévia simples (ex.: organizar páginas). */
  Workspace?: ComponentType<WorkspaceProps<O, I>>
  /** A lista de arquivos some quando a área de trabalho já mostra tudo. */
  hideFileList?: boolean | ((files: ReadonlyArray<KitFile<I>>) => boolean)
  /** O que falta para começar; `null` quando está tudo certo. */
  validate?: (options: O, files: ReadonlyArray<KitFile<I>>) => string | null
  run: (context: RunContext<O, I>) => Promise<RunResult>
  action: Label<O>
  actionIcon?: LucideIcon
  busyLabel: Label<O>
  doneLabel: Label<O>
  downloadLabel?: Label<O>
  /** "Processar outro arquivo". */
  againLabel?: string
  /** Aviso sobre limites da ferramenta, junto das opções. */
  caveat?: string
  /** Ajusta as opções quando um arquivo novo abre (ex.: duração do vídeo). */
  onFiles?: (files: ReadonlyArray<KitFile<I>>, options: O) => Partial<O> | null
}

// A lista de ferramentas não conhece os tipos das opções de cada uma.
// oxlint-disable-next-line typescript/no-explicit-any
export type AnyTool = ToolDefinition<any, any>

export interface ToolPageMeta {
  title: string
  category: Category
  backTo: string
}
