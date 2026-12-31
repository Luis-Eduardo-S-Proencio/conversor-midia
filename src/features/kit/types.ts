import type { LucideIcon } from 'lucide-react'
import type { ComponentType, ReactNode } from 'react'
import type { MetaItem } from '../../components/ui/MetaChips'
import type { FileKind } from '../../core/file-kind'
import type { DoneResult } from './useRun'

/* Uma ferramenta do kit: o que ela abre, as opções e como processa. A tela (KitToolPage) cuida do resto. */

export interface InputSpec {
  kinds: readonly FileKind[]
  /**
   * Quantos arquivos por vez: 1 (padrão) ou vários (`MANY`). Sem limite de tamanho, de quantidade nem de soma
   * (decisão do usuário em 11/12/2026: o aparelho é quem decide até onde vai). Um número só onde a ferramenta precisa
   * dele (Comparar imagens: 2).
   */
  max?: number
  /** Quantos são precisos para começar (padrão: 1). */
  min?: number
  /** Nome do que se escolhe: "PDF", "imagem". */
  noun: { one: string; many: string; female?: boolean }
  /** A ordem dos arquivos importa (unir): mostra os botões de mudar a ordem. */
  ordered?: boolean
  /** Por que um formato parecido não serve, no lugar da recusa comum (o XLS antigo em Remover linhas duplicadas). */
  refusals?: Partial<Record<FileKind, string>>
  /** Outras extensões do mesmo formato no filtro do seletor (".xlsm"). */
  alsoAccept?: string
  /** Aceita qualquer arquivo: sem filtro no seletor nem lista de formatos. */
  anyFile?: boolean
  /** Complemento da dica de formatos. */
  hint?: string
  /** Dica inteira no lugar da gerada, quando os limites mudam com o tipo de arquivo. */
  summary?: string
  /** Quantos, conforme o que já está aberto (um PDF, ou várias imagens). Sem isso, vale `max`. */
  maxFor?: (open: readonly FileKind[]) => number
}

/** Vários arquivos de uma vez, sem número máximo. */
export const MANY = Number.POSITIVE_INFINITY

/** Um arquivo aberto. `info` é o que a inspeção da ferramenta devolveu. */
export interface KitFile<I = unknown> {
  id: string
  file: File
  kind: FileKind
  status: 'opening' | 'ready' | 'rejected'
  /** Abrindo: o formato já foi conferido e o conteúdo está sendo lido (`inspect`). */
  reading?: boolean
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
  /** O que usar no lugar do arquivo daqui em diante (a foto que só abriu reduzida), e o aviso para a pessoa. */
  replacement?: { blob: Blob; notice: string }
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
  /** O que a prévia própria da ferramenta precisa (`ResultPreview`), além dos arquivos. */
  extra?: unknown
  /** Libera o que a prévia própria usa (URLs temporárias), quando o resultado é descartado. */
  release?: () => void
}

export interface RunContext<O, I> {
  files: ReadonlyArray<KitFile<I>>
  options: O
  signal: AbortSignal
  /** De 0 a 1. Com `stage`, o progresso é o da etapa nomeada ("Baixando o modelo"), e a estimativa de tempo recomeça nela. */
  onProgress: (value: number, stage?: string) => void
  /** O que começa agora, dentro do mesmo progresso ("Gravando o PDF", "Página 2 de 5"). */
  onStep: (text: string) => void
}

/** Pergunta feita antes de processar (ex.: baixar o modelo, com o tamanho). */
export interface ConfirmRequest {
  title: string
  description: string
  confirmLabel: string
  cancelLabel: string
}

/** O que a pessoa precisa saber dos arquivos abertos antes de processar. */
export interface Warning {
  title: string
  text: string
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
    | { type: 'segmented'; key: Key<O>; label: string; options: readonly Choice[]; columns?: 2 | 3 | 4 }
    /** `shown`: a escolha que vale agora, quando a guardada não está entre as opções (a qualidade de outro formato). */
    | { type: 'select'; key: Key<O>; label: string; options: readonly Choice[]; shown?: string }
    | { type: 'slider'; key: Key<O>; label: string; min: number; max: number; step?: number; format?: (value: number) => string }
    | { type: 'number'; key: Key<O>; label: string; min?: number; max?: number; step?: number; unit?: string }
    | {
        type: 'text'
        key: Key<O>
        label: string
        placeholder?: string
        maxLength?: number
        multiline?: boolean
        password?: boolean
        /** O que está errado no que foi escrito: aparece embaixo do campo, em vermelho, e o campo fica marcado. */
        error?: (options: O) => string | null
      }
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
  /** O trabalho feito nesta área (`ToolDefinition.unsavedWork`) ainda não foi baixado: pergunte antes de trocá-lo. */
  unsaved?: boolean
}

/** Trabalho da pessoa que não está em nenhum arquivo dela (uma gravação): sair da tela o perderia. */
export interface UnsavedWork {
  /** Muda quando o trabalho muda: depois de baixado, o mesmo não pergunta mais. */
  key: unknown
  /** A pergunta ao sair. */
  leave: { title: string; description: string; confirmLabel: string; cancelLabel: string }
  /** A pergunta ao recomeçar ou limpar. */
  discard: ConfirmRequest
}

/** Texto fixo ou que muda com as opções e os arquivos abertos (ex.: o nome da ação em cada modo). */
export type Label<O, I = unknown> = string | ((options: O, files: ReadonlyArray<KitFile<I>>) => string)

export const labelOf = <O, I>(label: Label<O, I>, options: O, files: ReadonlyArray<KitFile<I>> = []): string => (typeof label === 'function' ? label(options, files) : label)

export interface ResultPreviewProps<O, I> {
  /** Troca um arquivo do resultado por outro, feito na própria prévia. */
  onReplace: (index: number, blob: Blob) => void
  result: DoneResult
  files: ReadonlyArray<KitFile<I>>
  options: O
}

export interface ToolDefinition<O extends object, I = unknown> {
  /** Identificador no catálogo: dá o título, o endereço e a categoria. */
  id: string
  /** Título da tela, quando o endereço pede uma função com nome próprio ("Word para PDF"). Sem ele, o nome no catálogo. */
  title?: Label<O, I>
  /** O ícone da função aberta; sem ele, o da ferramenta. */
  icon?: (options: O) => LucideIcon
  input?: InputSpec
  /**
   * Antes de abrir um arquivo, o que a função pedida no endereço espera (Word para PDF: DOC ou DOCX): filtro do
   * seletor, nomes e dica. O que mais a ferramenta abre continua aceito.
   */
  asks?: (options: O) => Pick<InputSpec, 'kinds' | 'noun' | 'max'> | null
  defaults: O
  /** Opções pedidas no endereço ("?modo=unir", de uma ferramenta que entrou nesta), lidas uma vez ao abrir. */
  fromAddress?: (params: URLSearchParams) => Partial<O>
  /**
   * O endereço que passa a valer quando estas opções mudam ("para=word"), para recarregar e compartilhar abrirem na mesma
   * escolha; `null`, nada muda.
   */
  toAddress?: (changes: Partial<O>) => string | null
  /** O arquivo que abriu mudou a função da tela (um DOCX em "PDF para Word"): o endereço dela, para recarregar no mesmo lugar. */
  fileAddress?: (options: O, files: ReadonlyArray<KitFile<I>>) => string | null
  fields?: readonly FieldSpec<O>[] | ((context: { options: O; files: ReadonlyArray<KitFile<I>> }) => readonly FieldSpec<O>[])
  /** Abre e valida cada arquivo (além da assinatura). Lance `UserError` para recusar com explicação. */
  inspect?: (file: File, kind: FileKind, signal: AbortSignal) => Promise<Inspected<I>>
  /** Aviso sobre os arquivos abertos, no alto da tela, antes de processar (PDF que já tem assinatura digital). */
  warning?: (options: O, files: ReadonlyArray<KitFile<I>>) => Warning | null
  /** Título da área de trabalho nas ferramentas que não abrem arquivo ("Senha", "Conversão"); sem ele, "Prévia". */
  stageTitle?: string
  /** Área de trabalho no lugar da prévia simples (ex.: organizar páginas). */
  Workspace?: ComponentType<WorkspaceProps<O, I>>
  /**
   * A área de trabalho é uma prévia que as opções mudam (Remover fundo): no celular e no tablet, fica presa no alto
   * enquanto as opções rolam embaixo dela (`StickyStage`). Não serve para áreas que rolam ou que são grandes por
   * natureza (o quadro de páginas do Organizar). Pode depender do que está aberto (Converter PDF: só a prévia das
   * páginas das imagens).
   */
  stickyWorkspace?: boolean | ((options: O, files: ReadonlyArray<KitFile<I>>) => boolean)
  /**
   * O resultado se refaz na hora, sem arquivo da pessoa (QR Code, senhas, unidades): sair sem baixar não pergunta.
   * Nas outras, sair com um resultado que não foi baixado nem compartilhado pede confirmação (`useUnsavedResult`).
   */
  disposableResult?: boolean
  /** O que se perde ao sair, mesmo antes de haver um resultado; `null` quando não há nada. */
  unsavedWork?: (options: O) => UnsavedWork | null
  /** A lista de arquivos vem antes da área de trabalho: a ordem deles muda o que ela mostra (Juntar PDF). */
  fileListFirst?: boolean
  /** A lista de arquivos some quando a área de trabalho já mostra tudo. */
  hideFileList?: boolean | ((files: ReadonlyArray<KitFile<I>>) => boolean)
  /**
   * O que impede usar um arquivo aberto com estas opções (o ZIP estragado no Extrair, que no Compactar entra como está):
   * o item fica marcado em vermelho, com o motivo, como um arquivo recusado.
   */
  fileProblem?: (item: KitFile<I>, options: O) => string | null
  /** O que falta para começar; `null` quando está tudo certo. */
  validate?: (options: O, files: ReadonlyArray<KitFile<I>>) => string | null
  run: (context: RunContext<O, I>) => Promise<RunResult>
  /** O que perguntar antes de processar; `null` quando não há o que perguntar. Não deve falhar: na dúvida, pergunte. */
  confirm?: (options: O, files: ReadonlyArray<KitFile<I>>) => Promise<ConfirmRequest | null>
  /** Prévia própria do resultado, no lugar da padrão (ex.: o começo do documento do Word). */
  ResultPreview?: ComponentType<ResultPreviewProps<O, I>>
  action: Label<O, I>
  actionIcon?: LucideIcon
  /**
   * Botão secundário quando a ferramenta já funciona sem ele (o Conversor de unidades converte na hora) ou enquanto a
   * ação principal está na área de trabalho (Gravar, antes de haver gravação): um rosa só na tela.
   */
  secondaryAction?: boolean | ((options: O) => boolean)
  busyLabel: Label<O, I>
  doneLabel: Label<O, I>
  downloadLabel?: Label<O, I>
  /** "Processar outro arquivo". */
  againLabel?: Label<O, I>
  /** Aviso sobre limites da ferramenta, junto das opções; vazio, nenhum. */
  caveat?: Label<O, I>
  /** O navegador tem o que a ferramenta precisa. Padrão: Worker com canvas (`OffscreenCanvas`). */
  supported?: () => boolean
  /** Ajusta as opções quando um arquivo novo abre (ex.: duração do vídeo). */
  onFiles?: (files: ReadonlyArray<KitFile<I>>, options: O) => Partial<O> | null
}

// A lista de ferramentas não conhece os tipos das opções de cada uma.
// oxlint-disable-next-line typescript/no-explicit-any
export type AnyTool = ToolDefinition<any, any>
