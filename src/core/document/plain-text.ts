/** Texto corrido da página, na ordem de leitura: parágrafos em linhas, tabelas com tabulações. */
import type { Block, TableBlock } from './blocks'
import type { PageLayout } from './layout'
import { lineText } from './lines'
import type { ParagraphBlock } from './paragraphs'

/** Marcadores em fonte de símbolos (Wingdings, Symbol) viram a bolinha comum. */
export const readableSymbols = (text: string): string => text.replace(/\p{Co}/gu, '•')

/** Linhas do parágrafo emendadas, sem o hífen da quebra ("exem-" + "plo"). */
export function paragraphPlainText(block: ParagraphBlock): string {
  let text = ''
  for (const line of block.lines) {
    const next = lineText(line)
    if (text === '') text = next
    else if (/\p{Ll}-$/u.test(text) && /^\p{Ll}/u.test(next)) text = text.slice(0, -1) + next
    else text += ` ${next}`
  }
  return readableSymbols(text)
}

export function blocksText(blocks: readonly Block[]): string {
  const parts: string[] = []
  for (const block of blocks) {
    if (block.kind === 'paragraph') parts.push(paragraphPlainText(block))
    else if (block.kind === 'table') parts.push(tableText(block))
    else if (block.kind === 'columns') for (const column of block.columns) parts.push(blocksText(column.blocks))
  }
  return parts.filter((part) => part !== '').join('\n')
}

function tableText(table: TableBlock): string {
  const rows = Math.max(0, table.ys.length - 1)
  return Array.from({ length: rows }, (_, row) =>
    table.cells
      .filter((cell) => cell.row === row)
      .toSorted((a, b) => a.column - b.column)
      .map((cell) => blocksText(cell.blocks).replaceAll('\n', ' '))
      .join('\t'),
  ).join('\n')
}

export const pageText = (layout: PageLayout): string => blocksText(layout.blocks)
