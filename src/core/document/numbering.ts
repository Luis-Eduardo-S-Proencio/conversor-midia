/** O que vira lista do Word e o que volta a ser número escrito no texto. */
import { sameProps } from './inlines'
import type { Doc, DocBlock, Inline, ListDef, Paragraph } from './model'

/**
 * Numeração que aparece uma vez só (um "1." isolado que não começa em 1, um "c)" solto) volta a ser texto;
 * o resto fica como lista do Word.
 */
export function settleLists(doc: Doc, lists: readonly ListDef[]): ListDef[] {
  const uses = new Map<number, Paragraph[]>()
  const visit = (blocks: readonly DocBlock[]) => {
    for (const block of blocks) {
      if (block.kind === 'table') for (const row of block.rows) for (const cell of row.cells) visit(cell.content)
      else if (block.list) uses.set(block.list.id, [...(uses.get(block.list.id) ?? []), block])
    }
  }
  for (const section of doc.sections) visit(section.blocks)
  visit(doc.header)
  visit(doc.footer)
  for (const { content } of [...doc.footnotes.notes, ...doc.endnotes.notes]) visit(content)
  return lists.filter((list) => {
    const paragraphs = uses.get(list.id) ?? []
    if (list.kind === 'bullet' || paragraphs.length > 1) return paragraphs.length > 0
    for (const paragraph of paragraphs) restoreMarker(paragraph, list)
    return false
  })
}

/** Escreve o número de volta no texto do parágrafo. */
function restoreMarker(paragraph: Paragraph, list: ListDef): void {
  const props = paragraph.list?.props
  if (!props) return
  delete paragraph.list
  const marker: Inline = { kind: 'text', text: list.text.replace('%1', formatMarker(list.kind, list.start)) + (list.suffix === 'space' ? ' ' : ''), props }
  const [first] = paragraph.children
  const lead: Inline[] = list.suffix === 'tab' ? [marker, { kind: 'tab', props }] : [marker]
  if (list.suffix === 'space' && first?.kind === 'text' && sameProps(first.props, props)) first.text = marker.text + first.text
  else paragraph.children.unshift(...lead)
}

/** O número do item como a lista o escreve: 3, c, C, iii ou III. */
export function formatMarker(kind: ListDef['kind'], value: number): string {
  if (kind === 'lowerLetter') return String.fromCharCode(96 + value)
  if (kind === 'upperLetter') return String.fromCharCode(64 + value)
  if (kind === 'lowerRoman' || kind === 'upperRoman') {
    const text = toRoman(value)
    return kind === 'upperRoman' ? text.toUpperCase() : text
  }
  return String(value)
}

export function toRoman(value: number): string {
  const steps: ReadonlyArray<readonly [number, string]> = [
    [100, 'c'],
    [90, 'xc'],
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ]
  let rest = value
  let text = ''
  for (const [amount, letters] of steps) {
    while (rest >= amount) {
      text += letters
      rest -= amount
    }
  }
  return text
}
