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
  /** Outras formas de pedir a mesma coisa, para a pesquisa. */
  keywords?: string
  /**
   * Trabalha com um arquivo por vez (Recortar imagem): fica fora das opções quando há várias imagens abertas. Os
   * vídeos são assim sem dizer; `false` diz que aceita vários (Editar vídeo, que os une).
   */
  single?: boolean
  /** Só faz sentido a partir de tantos arquivos (Criar colagem: 2): com menos, fica fora das opções do arquivo aberto. */
  minFiles?: number
  /** Não abre um arquivo deste tipo (gerador, ou entrada de outro tipo): fora das opções do arquivo aberto. */
  standalone?: boolean
  /** O que abre, quando não são os formatos comuns da categoria (Converter PDF: PDF e os do Office). */
  opens?: readonly FileKind[]
  /** Abre arquivos de outra categoria: dado às funções que os abrem (Imagens para PDF mora nos documentos e abre imagens). */
  receives?: MediaKind
  /** Aparece também no pé de outra página (ex.: Extrair áudio, na de áudio). */
  alsoIn?: readonly Category[]
  /** O que ela faz por dentro: cada função tem a própria busca e o próprio link. */
  features?: readonly ToolFeature[]
}

/** Uma função dentro de uma ferramenta: abre a ferramenta já no lugar certo. */
export interface ToolFeature {
  /** Quando era uma ferramenta, o identificador dela: o endereço antigo leva para cá. */
  id: string
  title: string
  /** Uma linha: o que a função faz. */
  description: string
  /** O que vai no endereço da ferramenta ("painel=texto"). */
  query: string
  keywords?: string
  /** Sem ícone próprio, o da ferramenta. */
  icon?: LucideIcon
  /** Aparece também na página de outra categoria, com o próprio nome (PDF para imagem, na de imagens). */
  alsoIn?: readonly Category[]
  /** Abre arquivos de outra categoria: é oferecida para eles com o próprio nome (Imagens para PDF, para fotos). */
  receives?: MediaKind
  /** Trabalha com um arquivo por vez, como `single` da ferramenta (Metadados do PDF, oferecido para um PDF só). */
  single?: boolean
}

export interface CategoryInfo {
  id: Category
  /** Página da categoria. */
  to: string
  title: string
  /** Nome curto, para as abas do celular. */
  short: string
  description: string
  /** O que dá para fazer, em poucas palavras, para o Início. */
  summary: string
}
