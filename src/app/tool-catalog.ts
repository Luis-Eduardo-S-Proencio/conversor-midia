import type { FileKind } from '../core/file-kind'
import type { MediaKind } from '../core/media-kind'
import { AUDIO_TOOLS } from './catalog/audio-tools'
import { DOCUMENT_TOOLS } from './catalog/document-tools'
import { IMAGE_TOOLS } from './catalog/image-tools'
import type { Category, CategoryInfo, ToolEntry, ToolGroup } from './catalog/types'
import { UTILITY_TOOLS } from './catalog/utility-tools'
import { VIDEO_TOOLS } from './catalog/video-tools'

export { AUDIO_TOOLS, DOCUMENT_TOOLS, IMAGE_TOOLS, UTILITY_TOOLS, VIDEO_TOOLS }
export type { Category, CategoryInfo, ToolEntry, ToolGroup }

export const CATEGORIES: readonly CategoryInfo[] = [
  {
    id: 'image',
    to: '/imagens',
    title: 'Imagens',
    short: 'Imagens',
    description: 'Converta, edite, comprima e melhore fotos.',
    groups: [
      { id: 'convert', title: 'Converter' },
      { id: 'edit', title: 'Editar' },
      { id: 'compress', title: 'Comprimir' },
      { id: 'improve', title: 'Melhorar' },
      { id: 'extra', title: 'Ferramentas adicionais' },
    ],
  },
  {
    id: 'video',
    to: '/videos',
    title: 'Vídeos',
    short: 'Vídeos',
    description: 'Edite, converta e deixe vídeos mais leves.',
    groups: [
      { id: 'edit', title: 'Editar' },
      { id: 'convert', title: 'Converter' },
      { id: 'compress', title: 'Comprimir' },
      { id: 'sound', title: 'Áudio e legendas' },
    ],
  },
  {
    id: 'document',
    to: '/documentos',
    title: 'PDF e documentos',
    short: 'PDF',
    description: 'Converta, organize, edite e proteja documentos.',
    groups: [
      { id: 'convert', title: 'Converter' },
      { id: 'organize', title: 'Organizar' },
      { id: 'edit', title: 'Editar' },
      { id: 'optimize', title: 'Otimizar' },
      { id: 'protect', title: 'Proteger' },
      { id: 'ocr', title: 'OCR e extração' },
    ],
  },
  {
    id: 'audio',
    to: '/audio',
    title: 'Áudio',
    short: 'Áudio',
    description: 'Converta, corte, junte e limpe sons.',
    groups: [
      { id: 'convert', title: 'Converter' },
      { id: 'edit', title: 'Editar' },
      { id: 'compress', title: 'Comprimir' },
      { id: 'record', title: 'Gravar' },
    ],
  },
  {
    id: 'utility',
    to: '/utilitarios',
    title: 'Utilitários',
    short: 'Utilitários',
    description: 'Ferramentas rápidas para o dia a dia.',
    groups: [
      { id: 'generate', title: 'Gerar' },
      { id: 'view', title: 'Consultar e comparar' },
      { id: 'files', title: 'Arquivos ZIP' },
    ],
  },
]

const TOOLS_BY_CATEGORY: Record<Category, readonly ToolEntry[]> = { image: IMAGE_TOOLS, video: VIDEO_TOOLS, document: DOCUMENT_TOOLS, audio: AUDIO_TOOLS, utility: UTILITY_TOOLS }

export const ALL_TOOLS: readonly ToolEntry[] = CATEGORIES.flatMap((category) => TOOLS_BY_CATEGORY[category.id])

const BY_ID = new Map(ALL_TOOLS.map((tool) => [tool.id, tool]))
const BY_PATH = new Map(ALL_TOOLS.map((tool) => [tool.to, tool]))

export function categoryInfo(id: Category): CategoryInfo {
  const info = CATEGORIES.find((category) => category.id === id)
  if (!info) throw new Error(`Categoria inexistente: ${id}`)
  return info
}

/** A ferramenta deste endereço (ex.: "/videos/comprimir"), se houver. */
export function toolByPath(pathname: string): ToolEntry | undefined {
  return BY_PATH.get(pathname)
}

export function toolById(id: string): ToolEntry {
  const tool = BY_ID.get(id)
  if (!tool) throw new Error(`Ferramenta inexistente no catálogo: ${id}`)
  return tool
}

/** Ferramentas da categoria (só as próprias dela). */
export function toolsFor(media: Category): readonly ToolEntry[] {
  return TOOLS_BY_CATEGORY[media]
}

/** Ferramentas de um grupo da página da categoria, com as que aparecem em mais de uma. */
export function toolsInGroup(category: Category, group: string): readonly ToolEntry[] {
  return ALL_TOOLS.filter((tool) => (tool.media === category && tool.group === group) || tool.alsoIn?.some((place) => place.category === category && place.group === group))
}

/** Ferramenta indicada primeiro ao abrir um arquivo deste tipo ("O que fazer com este arquivo?"). */
export const RECOMMENDED_TOOL: Partial<Record<MediaKind, string>> = { video: 'video-edit' }

/** As mais pedidas, em destaque no Início. */
export const FEATURED_TOOLS: readonly ToolEntry[] = ['document-pdf-to-word', 'pdf-merge', 'pdf-compress', 'image-compress', 'image-convert', 'video-compress', 'images-to-pdf', 'video-edit', 'audio-convert'].map(toolById)

/** Tipo de arquivo que a ferramenta abre. Os utilitários recebem qualquer um, como documento. */
export function openedKind({ media, receives }: ToolEntry): MediaKind {
  return receives ?? (media === 'utility' ? 'document' : media)
}

/** Vídeos e sons são abertos um de cada vez, menos nas ferramentas de juntar. */
const isSingle = (tool: ToolEntry) => tool.single === true || ((tool.media === 'video' || tool.media === 'audio') && tool.minFiles === undefined)

/**
 * Ferramentas oferecidas para um arquivo aberto ("O que fazer com este arquivo?"): com vários, só as que
 * trabalham com vários; com um, fica de fora o que precisa de mais (ex.: unir).
 */
export function toolsForOpened(kind: MediaKind, count: number, fileKind?: FileKind): readonly ToolEntry[] {
  const office = fileKind === 'docx' || fileKind === 'xlsx' || fileKind === 'pptx'
  const tools = [...TOOLS_BY_CATEGORY[kind].filter((tool) => openedKind(tool) === kind), ...ALL_TOOLS.filter((tool) => tool.receives === kind)]
  return tools.filter((tool) => !tool.standalone && (tool.opens ? fileKind !== undefined && tool.opens.includes(fileKind) : !office) && count >= (tool.minFiles ?? 1) && (count === 1 || !isSingle(tool)))
}
