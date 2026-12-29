import type { Category } from './types'

/* A nova estrutura (docs/plano-reestruturacao.md): as 32 ferramentas em que as 89 de antes se reúnem. */

export interface EditorPanel {
  id: string
  title: string
}

/** Onde uma ferramenta de antes passa a morar. */
export interface ToolHome {
  /** Identificador no catálogo: o da ferramenta que já existe ou o da que vai existir. */
  id: string
  title: string
  category: Category
  /** Grupos do editor, na ordem das abas. Só os editores têm. */
  panels?: readonly EditorPanel[]
  /** Página com muitas ferramentas (Utilitários): o grupo em que esta aparece, no lugar de um "Principais" com tudo. */
  group?: string
}

/** Valor de `?painel=` que abre a exportação, em vez de um grupo. */
export const EXPORT_PANEL = 'exportar'

const IMAGE_PANELS: readonly EditorPanel[] = [
  { id: 'ajustes', title: 'Ajustes' },
  { id: 'recorte', title: 'Recorte e tamanho' },
  { id: 'texto', title: 'Texto e elementos' },
  { id: 'efeitos', title: 'Efeitos' },
  { id: 'bordas', title: 'Bordas' },
  { id: 'privacidade', title: 'Privacidade' },
]

const VIDEO_PANELS: readonly EditorPanel[] = [
  { id: 'edicao', title: 'Edição' },
  { id: 'velocidade', title: 'Velocidade' },
  { id: 'audio', title: 'Áudio' },
  { id: 'texto', title: 'Texto e legendas' },
  { id: 'efeitos', title: 'Efeitos' },
  { id: 'enquadramento', title: 'Enquadramento' },
]

const PDF_PANELS: readonly EditorPanel[] = [
  { id: 'inserir', title: 'Inserir' },
  { id: 'marcar', title: 'Marcar' },
  { id: 'assinar', title: 'Assinar' },
  { id: 'formulario', title: 'Formulário' },
  { id: 'paginas', title: 'Páginas' },
  { id: 'todas-as-paginas', title: 'Em todas as páginas' },
]

const AUDIO_PANELS: readonly EditorPanel[] = [
  { id: 'cortes', title: 'Cortes' },
  { id: 'volume', title: 'Volume' },
  { id: 'velocidade', title: 'Velocidade' },
  { id: 'limpeza', title: 'Limpeza' },
]

/** Na ordem em que aparecem nas páginas. */
export const HOMES: readonly ToolHome[] = [
  { id: 'image-edit', title: 'Editar imagem', category: 'image', panels: IMAGE_PANELS },
  { id: 'image-convert', title: 'Converter imagem', category: 'image' },
  { id: 'image-compress', title: 'Comprimir imagem', category: 'image' },
  { id: 'image-improve', title: 'Melhorar imagem', category: 'image' },
  { id: 'image-background', title: 'Remover fundo', category: 'image' },
  { id: 'image-collage', title: 'Criar colagem', category: 'image' },
  { id: 'image-colors', title: 'Extrair cores', category: 'image' },
  { id: 'image-favicon', title: 'Criar favicon', category: 'image' },
  { id: 'image-compare', title: 'Comparar imagens', category: 'image' },

  { id: 'video-edit', title: 'Editar vídeo', category: 'video', panels: VIDEO_PANELS },
  { id: 'video-convert', title: 'Converter vídeo', category: 'video' },
  { id: 'video-compress', title: 'Comprimir vídeo', category: 'video' },
  { id: 'video-gif', title: 'Criar GIF', category: 'video' },

  { id: 'pdf-edit', title: 'Editar PDF', category: 'document', panels: PDF_PANELS },
  { id: 'pdf-convert', title: 'Converter PDF', category: 'document' },
  { id: 'pdf-organize', title: 'Organizar páginas', category: 'document' },
  { id: 'pdf-compress', title: 'Comprimir PDF', category: 'document' },
  { id: 'pdf-sign', title: 'Inserir imagem de assinatura', category: 'document' },
  { id: 'pdf-protect', title: 'Proteger PDF', category: 'document' },
  { id: 'pdf-ocr', title: 'OCR e extrair conteúdo', category: 'document' },
  { id: 'pdf-repair', title: 'Reparar PDF', category: 'document' },
  { id: 'sheet-merge', title: 'Juntar planilhas', category: 'document' },
  { id: 'sheet-dedupe', title: 'Remover linhas duplicadas', category: 'document' },

  { id: 'audio-edit', title: 'Editar áudio', category: 'audio', panels: AUDIO_PANELS },
  { id: 'audio-convert', title: 'Converter áudio', category: 'audio' },
  { id: 'audio-compress', title: 'Comprimir áudio', category: 'audio' },
  { id: 'audio-record', title: 'Gravar áudio', category: 'audio' },
  { id: 'audio-transcribe', title: 'Transcrever áudio', category: 'audio' },

  { id: 'util-qr', title: 'QR Code', category: 'utility', group: 'Gerar e calcular' },
  { id: 'util-barcode', title: 'Código de barras', category: 'utility', group: 'Gerar e calcular' },
  { id: 'util-password', title: 'Senhas', category: 'utility', group: 'Gerar e calcular' },
  { id: 'util-units', title: 'Unidades', category: 'utility', group: 'Gerar e calcular' },
  { id: 'util-file-info', title: 'Informações do arquivo', category: 'utility', group: 'Arquivos' },
  { id: 'util-zip', title: 'ZIP', category: 'utility', group: 'Arquivos' },
]

export interface PageSection {
  id: string
  title: string
  /** Ferramentas e funções, pelo identificador, na ordem em que aparecem. */
  tools: readonly string[]
}

/** Grupos com nome próprio na página de uma categoria, com a ordem escolhida pelo usuário (22/12/2026), logo depois das principais. */
export const PAGE_SECTIONS: Partial<Record<Category, readonly PageSection[]>> = {
  document: [
    { id: 'planilhas', title: 'Planilhas', tools: ['sheet-merge', 'sheet-dedupe'] },
    { id: 'pdf', title: 'PDF', tools: ['pdf-merge', 'pdf-split', 'pdf-rotate', 'pdf-organize', 'pdf-extract-pages', 'pdf-watermark', 'pdf-numbers'] },
  ],
}
