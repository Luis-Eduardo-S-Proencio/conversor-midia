import { OFFICE_KINDS, type FileKind } from '../core/file-kind'
import type { MediaKind } from '../core/media-kind'
import { AUDIO_TOOLS } from './catalog/audio-tools'
import { DOCUMENT_TOOLS } from './catalog/document-tools'
import { IMAGE_TOOLS } from './catalog/image-tools'
import { PAGE_SECTIONS } from './catalog/homes'
import type { Category, CategoryInfo, ToolEntry, ToolFeature } from './catalog/types'
import { UTILITY_TOOLS } from './catalog/utility-tools'
import { VIDEO_TOOLS } from './catalog/video-tools'

export { AUDIO_TOOLS, DOCUMENT_TOOLS, IMAGE_TOOLS, UTILITY_TOOLS, VIDEO_TOOLS }
export type { Category, CategoryInfo, ToolEntry, ToolFeature }

export const CATEGORIES: readonly CategoryInfo[] = [
  {
    id: 'image',
    to: '/imagens',
    title: 'Imagens',
    short: 'Imagens',
    description: 'Edite, converta, comprima e melhore fotos.',
    summary: 'Editar, converter, melhorar',
  },
  {
    id: 'video',
    to: '/videos',
    title: 'Vídeos',
    short: 'Vídeos',
    description: 'Edite, converta e deixe vídeos mais leves.',
    summary: 'Editar, comprimir, criar GIF',
  },
  {
    id: 'document',
    to: '/documentos',
    title: 'PDF e documentos',
    short: 'PDF',
    description: 'Edite, converta, organize e proteja documentos.',
    summary: 'Editar, converter, organizar',
  },
  {
    id: 'audio',
    to: '/audio',
    title: 'Áudio',
    short: 'Áudio',
    description: 'Edite, converta, comprima e grave sons.',
    summary: 'Editar, converter, gravar',
  },
  {
    id: 'utility',
    to: '/utilitarios',
    title: 'Utilitários',
    short: 'Utilitários',
    description: 'Ferramentas rápidas para o dia a dia.',
    summary: 'QR Code, senhas, ZIP',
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

/** A função da ferramenta com este nome na tela (PDF para Word, em Converter PDF); com o nome da própria ferramenta, ela. */
export const openedAs = (tool: ToolEntry, title: string): ToolEntry | ToolFeature => tool.features?.find((feature) => feature.title === title) ?? tool

/** Ferramentas da categoria (só as próprias dela). */
export function toolsFor(media: Category): readonly ToolEntry[] {
  return TOOLS_BY_CATEGORY[media]
}

/** Ferramenta indicada primeiro ao abrir um arquivo deste tipo ("O que fazer com este arquivo?"). */
export const RECOMMENDED_TOOL: Partial<Record<MediaKind, string>> = { image: 'image-edit', video: 'video-edit', audio: 'audio-edit' }

/** Uma função como item de lista: o nome dela e o link que abre a ferramenta já nela. */
export function featureEntry(tool: ToolEntry, feature: ToolFeature): ToolEntry {
  const { id, title, description, query, keywords, icon = tool.icon, receives, single, minFiles, tone, opens, group } = feature
  return { id, title, description, icon, to: `${tool.to}?${query}`, media: tool.media, ...(tone && { tone }), ...(keywords && { keywords }), ...(receives && { receives }), ...(single !== undefined && { single }), ...(minFiles !== undefined && { minFiles }), ...(opens && { opens }), ...(group && { group }) }
}

/** A cor do ícone: a da categoria, ou a própria quando a ferramenta tem outra. */
export const toneOf = (tool: Pick<ToolEntry, 'media' | 'tone'>): Category => tool.tone ?? tool.media

const FEATURES = new Map(ALL_TOOLS.flatMap((tool) => (tool.features ?? []).map((feature) => [feature.id, featureEntry(tool, feature)] as const)))

/** As funções que se mostram em outra categoria ou abrem os arquivos dela, como itens próprios. */
export const featureEntries = (want: (feature: ToolFeature) => boolean): ToolEntry[] =>
  ALL_TOOLS.flatMap((tool) => (tool.features ?? []).filter(want).map((feature) => featureEntry(tool, feature)))

/**
 * Em destaque no Início, por escolha (não por contagem de uso): os dois editores mais completos, que abrem a seção
 * em cartões grandes, e seis ferramentas, uma ou duas de cada tipo (algumas são funções, com o próprio nome).
 */
export const FEATURED_TOOLS: readonly ToolEntry[] = ['image-edit', 'video-edit', 'document-pdf-to-word', 'image-compress', 'image-convert', 'video-compress', 'pdf-organize', 'audio-transcribe'].map(
  (id) => FEATURES.get(id) ?? toolById(id),
)

/** Tipo de arquivo que a ferramenta abre. Os utilitários recebem qualquer um, como documento. */
export function openedKind({ media, receives }: ToolEntry): MediaKind {
  return receives ?? (media === 'utility' ? 'document' : media)
}

/** Todos os tipos que ela abre: o dela e o das funções que abrem outro (Converter PDF: documentos e imagens). */
export const openedKinds = (tool: ToolEntry): MediaKind[] => [...new Set([openedKind(tool), ...(tool.features ?? []).flatMap((feature) => feature.receives ?? [])])]

/** Vídeos são abertos um de cada vez, menos no Editar vídeo (que os une). As de som aceitam vários (o editor os junta). */
const isSingle = (tool: ToolEntry) => tool.single ?? (tool.media === 'video' && tool.minFiles === undefined)

/**
 * Ferramentas oferecidas para um arquivo aberto ("O que fazer com este arquivo?"): com vários, só as que
 * trabalham com vários; com um, fica de fora o que precisa de mais (ex.: unir). Os documentos do Office e o
 * MKV só vão para as ferramentas que dizem abri-los (`opens`).
 */
export function toolsForOpened(kind: MediaKind, count: number, fileKind?: FileKind): readonly ToolEntry[] {
  const uncommon = fileKind !== undefined && (fileKind === 'mkv' || OFFICE_KINDS.includes(fileKind))
  // As funções com lugar próprio na página (Juntar PDF, Numerar páginas) também são oferecidas pelo nome.
  const named = new Set(PAGE_SECTIONS[kind]?.flatMap((section) => section.tools))
  const tools = [...TOOLS_BY_CATEGORY[kind].filter((tool) => openedKind(tool) === kind), ...ALL_TOOLS.filter((tool) => tool.receives === kind), ...featureEntries((feature) => feature.receives === kind || named.has(feature.id))]
  return tools.filter((tool) => !tool.standalone && (tool.opens ? fileKind !== undefined && tool.opens.includes(fileKind) : !uncommon) && count >= (tool.minFiles ?? 1) && (count === 1 || !isSingle(tool)))
}
