import { BACKGROUND_MODEL } from '../../../core/image/background-model'
import type { SubjectMask } from '../../../core/image/cutout'
import { formatBytes, formatDimensions } from '../../../core/format'
import { backgroundSession } from '../../../workers/background-client'
import { runImageTool } from '../../../workers/image-tools-client'
import { bytesToDownload, downloadsFor } from '../../../workers/models/model-store'
import type { ConfirmRequest, RunContext, RunResult, ToolDefinition, WorkspaceProps } from '../../kit/types'
import type { ImageEdit } from '../../../workers/image-tools.worker'
import { CutoutResult } from './CutoutResult'
import { PICTURE_SIDE, type Retouch } from './RetouchSheet'
import { EditPreview, FORMAT_DEFAULTS, editTool, imageBase, type FormatOptions, type ImageInfo } from './common'

/* Remover fundo */

/**
 * Dois jeitos de separar: com inteligência artificial (o ISNet, no aparelho, baixado uma vez depois de a pessoa
 * confirmar; `core/image/background-model.ts`), que acha o objeto principal com qualquer fundo, ou pela cor de um fundo
 * liso (`removeBackground`), na hora e sem baixar nada.
 */
type BackgroundMethod = 'ai' | 'color'

interface BackgroundOptions extends FormatOptions {
  method: BackgroundMethod
  auto: boolean
  color: string
  tolerance: number
  connected: boolean
  feather: number
  result: 'transparent' | 'color'
  fill: string
}

const SUFFIX = 'sem-fundo'
/** O modelo e o motor, como a pergunta antes de baixar os mostra (o motor é o mesmo do Transcrever áudio). */
const AI_BYTES = downloadsFor([BACKGROUND_MODEL]).reduce((sum, item) => sum + item.bytes, 0)
const DOWNLOAD_STAGE = 'Baixando o modelo'
const CUT_STAGE = 'Separando o objeto'

const byColor = (options: BackgroundOptions) => options.method === 'color'
const fillOf = (options: BackgroundOptions) => (options.result === 'color' ? options.fill : null)

const colorEdit = (o: BackgroundOptions): ImageEdit & { kind: 'background' } => ({ kind: 'background', tolerance: o.tolerance, connected: o.connected, feather: o.feather, fill: fillOf(o), ...(!o.auto && { color: o.color }) })

const colorTool = editTool<BackgroundOptions>({
  id: 'image-background',
  defaults: { ...FORMAT_DEFAULTS, method: 'ai', auto: true, color: '#ffffff', tolerance: 18, connected: true, feather: 1, result: 'transparent', fill: '#ffffff' },
  fields: [
    {
      type: 'segmented',
      key: 'method',
      label: 'Como separar',
      options: [
        { value: 'ai', label: 'Inteligência artificial' },
        { value: 'color', label: 'Fundo liso' },
      ],
      hint: (o) => (byColor(o) ? 'Remove uma cor: ideal para produto, logotipo ou documento sobre fundo de cor única. Instantâneo, sem download.' : 'Identifica o objeto principal da foto, com qualquer fundo.'),
    },
    { type: 'slider', key: 'tolerance', label: 'Tolerância', min: 1, max: 100, format: (v) => `${v}%`, hint: 'Aumente se restar fundo; diminua se parte do objeto for removida.', when: byColor },
    { type: 'toggle', key: 'connected', label: 'Apenas o fundo ao redor', hint: 'Quando desativado, a cor também é removida dentro do objeto.', when: byColor },
    { type: 'slider', key: 'feather', label: 'Suavizar contorno', min: 0, max: 6, format: (v) => (v === 0 ? 'Não' : `${v} px`), when: byColor },
    { type: 'toggle', key: 'auto', label: 'Detectar a cor do fundo automaticamente', when: byColor },
    { type: 'color', key: 'color', label: 'Cor do fundo', when: (o) => byColor(o) && !o.auto },
    {
      type: 'segmented',
      key: 'result',
      label: 'Substituir o fundo por',
      options: [
        { value: 'transparent', label: 'Transparente' },
        { value: 'color', label: 'Cor' },
      ],
    },
    { type: 'color', key: 'fill', label: 'Cor nova', when: (o) => o.result === 'color' },
  ],
  toEdit: colorEdit,
  note: (removed) => (removed !== null && removed < 0.03 ? 'Quase nada foi removido: o fundo pode não ser uniforme. Aumente a tolerância ou escolha a cor.' : removed !== null && removed > 0.97 ? 'Quase tudo foi removido: diminua a tolerância.' : null),
  validate: (o) => (o.result === 'transparent' && o.format === 'jpeg' ? 'JPG não tem transparência: escolha PNG, WEBP ou AVIF.' : null),
  suffix: SUFFIX,
  action: 'Remover fundo',
  busyLabel: 'Removendo o fundo',
  doneLabel: 'Fundo removido',
  hideSizes: true,
})

function caveat(options: BackgroundOptions): string {
  if (byColor(options)) return 'Funciona com fundo liso (produto, logotipo, documento, parede uniforme): fundos com paisagem, móveis ou pessoas não são separados. Nesses casos, use Inteligência artificial.'
  return `Na primeira vez, o modelo de inteligência artificial (até ${formatBytes(AI_BYTES)}) é baixado e fica guardado no aparelho; a foto não sai dele. O modelo separa o objeto principal: cabelo, pelos e partes finas podem ficar menos precisos. Cada foto leva alguns segundos (no celular, mais).`
}

/** Antes do primeiro uso, diz o tamanho do que vai ser baixado e pede confirmação. */
async function confirmDownload(options: BackgroundOptions): Promise<ConfirmRequest | null> {
  if (byColor(options)) return null
  let missing = { bytes: AI_BYTES, stored: false }
  try {
    missing = await bytesToDownload([BACKGROUND_MODEL])
  } catch (error) {
    // Sem saber o que está guardado, pergunta como se faltasse tudo.
    if (import.meta.env.DEV) console.warn(error)
  }
  if (missing.bytes === 0) return null
  const need = `Para separar o objeto do fundo, este navegador precisa baixar uma vez o modelo de inteligência artificial: ${formatBytes(missing.bytes)}.${missing.bytes > 20_000_000 ? ' Prefira uma rede Wi-Fi.' : ''}`
  const kept = missing.stored ? 'Ele fica guardado no aparelho e não precisará ser baixado novamente.' : 'Este navegador não permite guardar o modelo (talvez seja uma janela anônima): ele será baixado novamente a cada uso.'
  return { title: 'Baixar o modelo de remoção de fundo?', description: `${need} ${kept} Sua foto não é enviada: todo o processamento ocorre no aparelho.`, confirmLabel: 'Baixar e remover', cancelLabel: 'Agora não' }
}

/** O mesmo arquivo, com outra máscara: é o que a borracha pede. */
async function resave(file: File, options: BackgroundOptions, edit: ImageEdit): Promise<Blob> {
  return (await runImageTool('edit', { file, edit, format: options.format, quality: options.quality / 100 })).blob
}

/** A foto reduzida para a tela da borracha, em formato que todo navegador abre (a original pode ser HEIC). */
const smallCopy = async (file: Blob, format: 'jpeg' | 'png') => (await runImageTool('edit', { file, edit: { kind: 'limit', side: PICTURE_SIDE }, format, quality: 0.92 })).blob

/** Lado da máscara da borracha no fundo liso (o mesmo da que o modelo dá). */
const KEEP_SIDE = 1024

/** Pela cor: sai o fundo; a borracha guarda à parte o que apagou, por cima do recorte. */
async function cutByColor(context: RunContext<BackgroundOptions, ImageInfo>): Promise<RunResult> {
  const result = await colorTool.run(context)
  const { files, options } = context
  const extra = files.map(({ file }, index): Retouch => ({
    mask: { data: new Uint8Array(KEEP_SIDE * KEEP_SIDE).fill(255), side: KEEP_SIDE },
    picture: () => smallCopy(result.files[index]?.blob ?? file, 'png'),
    save: (keep) => resave(file, options, { ...colorEdit(options), keep }),
  }))
  return { ...result, extra }
}

/** O quanto achar o objeto pesa no progresso da etapa (recortar e gravar as fotos levam o resto). */
const FIND_SHARE = 0.7

/** Com IA: o modelo acha o objeto em todas as fotos (um Worker para o lote) e o Worker de imagens recorta e grava cada uma. */
async function cutAll({ files, options, signal, onProgress }: RunContext<BackgroundOptions, ImageInfo>): Promise<RunResult> {
  const found = (index: number, value: number) => onProgress((FIND_SHARE * (index + value)) / files.length, CUT_STAGE)
  const cut = (done: number) => onProgress(FIND_SHARE + ((1 - FIND_SHARE) * done) / files.length, CUT_STAGE)
  // As máscaras (1 MB cada) primeiro; o Worker do modelo sai da memória antes de as fotos inteiras serem abertas para
  // recortar: os dois juntos passariam de 800 MB numa foto de 12 MP.
  const masks: SubjectMask[] = []
  const session = backgroundSession()
  try {
    if ((await bytesToDownload([BACKGROUND_MODEL])).bytes > 0) {
      onProgress(0, DOWNLOAD_STAGE)
      await session.call('prepareModel', {}, { signal, onProgress: (value) => onProgress(value, DOWNLOAD_STAGE) })
    }
    onProgress(0, CUT_STAGE)
    for (const [index, item] of files.entries()) masks.push(await session.call('findSubject', { file: item.file }, { signal, onProgress: (value) => found(index, value) }))
  } finally {
    session.dispose()
  }

  const results: RunResult['files'] = []
  const notes: string[] = []
  let only: { width: number; height: number } | undefined
  for (const [index, item] of files.entries()) {
    const mask = masks[index]
    if (!mask) continue
    const output = await runImageTool('edit', { file: item.file, edit: { kind: 'cutout', mask, fill: fillOf(options) }, format: options.format, quality: options.quality / 100 }, { signal })
    results.push({ name: `${imageBase(item.file)}-${SUFFIX}.${output.extension}`, blob: output.blob })
    only = output
    const where = files.length > 1 ? `Em ${item.file.name}, q` : 'Q'
    if (output.removed !== undefined && output.removed > 0.97) notes.push(`${where}uase tudo foi considerado fundo: o modelo não encontrou um objeto em destaque.`)
    if (output.removed !== undefined && output.removed < 0.03) notes.push(`${where}uase nada foi considerado fundo: o objeto pode ocupar a foto inteira.`)
    cut(index + 1)
  }
  return {
    files: results,
    zipName: `imagens-${SUFFIX}.zip`,
    extra: files.flatMap(({ file }, index): Retouch[] => {
      const mask = masks[index]
      return mask ? [{ mask, picture: () => smallCopy(file, 'jpeg'), save: (next) => resave(file, options, { kind: 'cutout', mask: next, fill: fillOf(options) }) }] : []
    }),
    ...(notes.length > 0 && { notes }),
    ...(files.length === 1 && only && { details: [{ label: 'Medidas', value: formatDimensions(only.width, only.height) }] }),
  }
}

/** Com IA, a separação leva segundos: a prévia mostra a foto, e o recorte aparece no resultado. */
function Workspace(props: WorkspaceProps<BackgroundOptions, ImageInfo>) {
  const ColorWorkspace = colorTool.Workspace
  if (byColor(props.options) && ColorWorkspace) return <ColorWorkspace {...props} />
  return <EditPreview files={props.files} edit={null} info="O recorte será exibido no resultado: a separação do objeto leva alguns segundos por foto." />
}

export const background: ToolDefinition<BackgroundOptions, ImageInfo> = {
  ...colorTool,
  Workspace,
  caveat,
  confirm: confirmDownload,
  ResultPreview: CutoutResult,
  run: (context) => (byColor(context.options) ? cutByColor(context) : cutAll(context)),
}
