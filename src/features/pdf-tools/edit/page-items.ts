import { lineBetween, newEditId, type PageElement } from '../../../core/pdf/edit'
import { textHeight, textLines, type FontFamily } from '../../../core/pdf/elements'
import type { Size } from '../../../core/pdf/stamps'

/* O que se põe sobre a página, do lado da tela: nomes, medidas da letra, itens novos e mudar o tamanho. */

export type ElementKind = PageElement['kind']
export type TextItem = Extract<PageElement, { kind: 'text' }>

/** O grupo do editor de cada item: tocar nele abre os ajustes lá. */
export type ItemPanel = 'inserir' | 'marcar' | 'assinar'

export const KIND_NAMES: Record<ElementKind, string> = {
  text: 'Texto',
  image: 'Imagem',
  rect: 'Retângulo',
  ellipse: 'Elipse',
  line: 'Linha',
  arrow: 'Seta',
  note: 'Comentário',
  highlight: 'Destaque',
  cover: 'Cobertura',
  ink: 'Desenho',
}

export const panelOf = (element: PageElement): ItemPanel => (element.signature ? 'assinar' : element.kind === 'highlight' || element.kind === 'cover' || element.kind === 'ink' ? 'marcar' : 'inserir')

/** "Texto: Olá", "Retângulo 2", "Assinatura": o nome na lista e para o leitor de tela. */
export function itemName(element: PageElement, all: readonly PageElement[]): string {
  if (element.kind === 'text' && !element.signature) return `Texto: ${element.text.slice(0, 40)}`
  const base = element.signature ? 'Assinatura' : KIND_NAMES[element.kind]
  const same = all.filter((item) => (item.signature ? 'Assinatura' : KIND_NAMES[item.kind]) === base)
  return same.length > 1 ? `${base} ${same.indexOf(element) + 1}` : base
}

/* Letras: as do arquivo têm as medidas destas (Helvetica e Arial, Times, Courier) */

export const CSS_FONTS: Record<FontFamily, string> = { sans: 'Helvetica, Arial, sans-serif', serif: '"Times New Roman", Times, serif', mono: '"Courier New", Courier, monospace' }

let measuring: CanvasRenderingContext2D | null | undefined

/** Largura de um texto na letra do PDF, em pontos. */
export function measureText(text: string, size: number, family: FontFamily, bold = false, italic = false): number {
  measuring ??= document.createElement('canvas').getContext('2d')
  if (!measuring) return text.length * size * 0.5
  measuring.font = `${italic ? 'italic ' : ''}${bold ? '700 ' : ''}${size}px ${CSS_FONTS[family]}`
  return measuring.measureText(text).width
}

/** A caixa do texto acompanha o que está escrito. */
export const fitText = (item: TextItem): TextItem => ({
  ...item,
  width: Math.max(10, ...textLines(item.text).map((line) => measureText(line, item.size, item.family, item.bold, item.italic))) + 2,
  height: textHeight(item.text, item.size),
})

/* Itens novos, no meio da página */

export const MARK_COLOR = '#d62466'
export const HIGHLIGHT_COLOR = '#ffe14d'

export type NewKind = 'text' | 'rect' | 'ellipse' | 'line' | 'arrow' | 'note' | 'highlight' | 'cover'

const centered = (page: Size, width: number, height: number) => ({ x: (page.width - width) / 2, y: (page.height - height) / 2, width, height })

export function newItem(kind: NewKind, page: Size, color = MARK_COLOR): PageElement {
  const id = newEditId('elemento')
  const wide = Math.min(180, page.width * 0.4)
  switch (kind) {
    case 'text':
      return fitText({ id, kind, ...centered(page, 0, 0), text: 'Texto', size: 14, color: '#000000', family: 'sans', bold: false, italic: false })
    case 'rect':
    case 'ellipse':
      return { id, kind, ...centered(page, wide, wide * 0.6), stroke: color, fill: null, line: 2 }
    case 'line':
    case 'arrow': {
      const box = centered(page, wide, wide * 0.4)
      return { id, kind, ...lineBetween([box.x, box.y + box.height], [box.x + box.width, box.y]), stroke: color, line: 2 }
    }
    case 'note':
      return { id, kind, ...centered(page, 20, 20), text: '' }
    case 'highlight':
      return { id, kind, ...centered(page, wide, 18), color: HIGHLIGHT_COLOR, opacity: 0.6 }
    case 'cover':
      return { id, kind, ...centered(page, wide, 40), color: '#ffffff' }
  }
}

/** Imagem ou assinatura no meio da página, sem passar de `share` dela nem ser ampliada. */
export function fittedBox(page: Size, width: number, height: number, share: number) {
  const factor = Math.min((page.width * share) / width, (page.height * share) / height, 1)
  return centered(page, width * factor, height * factor)
}

/* Mudar o tamanho pela alça */

const MIN_SIZE = 6

/** Os cantos e, na assinatura, também os lados, que esticam. */
export type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 'e' | 's' | 'w'

export const keepsRatio = (element: PageElement) => element.kind === 'image' || element.kind === 'ink'

/**
 * Muda o tamanho pela alça; pelo canto, imagens, desenhos e assinaturas mantêm a proporção (`free` solta), e o texto
 * muda a letra. A alça de um lado estica só para aquele lado.
 */
export function resizeItem(element: PageElement, handle: Handle, dx: number, dy: number, free = false): PageElement {
  const left = handle.includes('w')
  const top = handle.includes('n')
  const side = handle.length === 1
  let width = handle === 'n' || handle === 's' ? element.width : Math.max(MIN_SIZE, element.width + (left ? -dx : dx))
  let height = handle === 'e' || handle === 'w' ? element.height : Math.max(MIN_SIZE, element.height + (top ? -dy : dy))
  if (!side && !free && (keepsRatio(element) || element.kind === 'text')) {
    const ratio = element.width / Math.max(1, element.height)
    if (width / height > ratio) width = height * ratio
    else height = width / ratio
  }
  const placed = { width, height, x: left ? element.x + element.width - width : element.x, y: top ? element.y + element.height - height : element.y }
  if (element.kind !== 'text') return { ...element, ...placed }
  const fitted = fitText({ ...element, size: Math.min(120, Math.max(4, Math.round((element.size * height) / element.height))) })
  return { ...fitted, x: left ? element.x + element.width - fitted.width : element.x, y: top ? element.y + element.height - fitted.height : element.y }
}
