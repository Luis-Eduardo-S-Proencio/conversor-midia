import type { LucideIcon } from 'lucide-react'
import type { FileKind } from '../../core/file-kind'
import type { MediaKind } from '../../core/media-kind'

/** As categorias do site: os tipos de arquivo que ele abre, mais os utilitários. */
export type Category = MediaKind | 'utility'

/** Uma ferramenta do catálogo: destino, ícone e o tipo de arquivo que ela abre. */
export interface ToolEntry {
  id: string
  title: string
  /** Uma linha: o que a ferramenta faz. */
  description: string
  icon: LucideIcon
  to: string
  media: Category
  /** Grupo dentro da página da categoria. */
  group: string
  /** Outras formas de pedir a mesma coisa, para a pesquisa. */
  keywords?: string
  /** Trabalha com um arquivo por vez (Recortar imagem): fica fora das opções quando há várias imagens abertas. */
  single?: boolean
  /** Só faz sentido a partir de tantos arquivos (Criar colagem: 2): com menos, fica fora das opções do arquivo aberto. */
  minFiles?: number
  /** Não abre um arquivo deste tipo (gerador, ou entrada de outro tipo): fora das opções do arquivo aberto. */
  standalone?: boolean
  /** O que abre, quando não são os formatos comuns da categoria (Word para PDF: só DOCX). */
  opens?: readonly FileKind[]
  /** Abre arquivos de outra categoria (Imagens para PDF mora nos documentos e abre imagens). */
  receives?: MediaKind
  /** Aparece também em outra categoria (ex.: Extrair áudio, nos vídeos e no áudio). */
  alsoIn?: ReadonlyArray<{ category: Category; group: string }>
}

export interface ToolGroup {
  id: string
  title: string
}

export interface CategoryInfo {
  id: Category
  /** Página da categoria. */
  to: string
  title: string
  /** Nome curto, para as abas do celular. */
  short: string
  description: string
  groups: readonly ToolGroup[]
}
