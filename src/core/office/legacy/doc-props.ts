/**
 * Aparência no Word 97 a 2003 ([MS-DOC]): listas de pequenas mudanças ("sprm"), cada uma com um número e um valor,
 * aplicadas em ordem. Aqui elas viram as propriedades equivalentes do XML do DOCX.
 */
import { attribute, Bytes, hexOf } from './bytes'

export interface Change {
  code: number
  value: Bytes
}

/** Tamanho do valor, dito nos três bits altos do número; o 6 é variável. */
const SIZES = [1, 1, 2, 4, 2, 2, 0, 3]
const TABLE_DEFINITION = 0xd608
const TABS_CHANGE = 0xc615

export function* changesOf(list: Uint8Array): Generator<Change> {
  const data = new Bytes(list)
  let at = 0
  while (at + 2 <= data.length) {
    const code = data.u16(at)
    at += 2
    let size = SIZES[code >> 13] ?? 0
    if (code >> 13 === 6) {
      if (at >= data.length) return
      if (code === TABLE_DEFINITION) {
        if (at + 2 > data.length) return
        size = data.u16(at) - 1
        at += 2
      } else {
        size = data.u8(at)
        at += 1
        if (code === TABS_CHANGE && size === 255) {
          // Grande demais para um byte: o tamanho sai da conta das tabulações.
          const removed = data.u8(at)
          size = 2 + removed * 4 + data.u8(at + 1 + removed * 4) * 3
        }
      }
    }
    if (size < 0 || at + size > data.length) return
    yield { code, value: new Bytes(data.slice(at, size)) }
    at += size
  }
}

/** As 16 cores do Word 97, pelo número; 0 é automática. */
const COLORS = ['', '000000', '0000ff', '00ffff', '00ff00', 'ff00ff', 'ff0000', 'ffff00', 'ffffff', '000080', '008080', '008000', '800080', '800000', '808000', '808080', 'c0c0c0']
const HIGHLIGHTS = ['none', 'black', 'blue', 'cyan', 'green', 'magenta', 'red', 'yellow', 'white', 'darkBlue', 'darkCyan', 'darkGreen', 'darkMagenta', 'darkRed', 'darkYellow', 'darkGray', 'lightGray']

/** Cor em 4 bytes; o último diz se é automática. */
const colorOf = (value: number): string | undefined => (value >>> 24 !== 0 ? undefined : hexOf(value))

/** Quanto da cor da frente aparece em cada trama de sombreado. */
const PATTERN_SHARE: Record<number, number> = { 1: 1, 2: 0.05, 3: 0.1, 4: 0.2, 5: 0.25, 6: 0.3, 7: 0.4, 8: 0.5, 9: 0.6, 10: 0.7, 11: 0.75, 12: 0.8, 13: 0.9 }

function mixed(fore: string | undefined, back: string | undefined, pattern: number): string | undefined {
  const share = PATTERN_SHARE[pattern] ?? (pattern === 0 ? 0 : 0.35)
  if (share === 0) return back
  const [front, behind] = [fore ?? '000000', back ?? 'ffffff']
  return [0, 2, 4]
    .map((at) => Math.round(Number.parseInt(front.slice(at, at + 2), 16) * share + Number.parseInt(behind.slice(at, at + 2), 16) * (1 - share)))
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')
}

/** Sombreado: `null` é "sem cor" dito pelo arquivo. */
export function shadeOf(data: Bytes, at = 0): string | null {
  if (at + 10 > data.length || data.u16(at + 8) === 0xffff) return null
  return mixed(colorOf(data.u32(at)), colorOf(data.u32(at + 4)), data.u16(at + 8)) ?? null
}

export function oldShadeOf(value: number): string | null {
  if (value === 0xffff) return null
  return mixed(COLORS[value & 0x1f] || undefined, COLORS[(value >> 5) & 0x1f] || undefined, value >> 10) ?? null
}

export interface Line {
  /** Largura em oitavos de ponto. */
  width: number
  type: number
  color?: string
}

const LINE_TYPES: Record<number, string> = { 1: 'single', 2: 'thick', 3: 'double', 5: 'single', 6: 'dotted', 7: 'dashed', 8: 'dotDash', 9: 'dotDotDash', 10: 'triple', 22: 'dashSmallGap' }

/** Linha de 4 bytes: `null` é "sem linha" dito pelo arquivo; sem nada escrito, `undefined`. */
export function oldLineOf(data: Bytes, at: number): Line | null | undefined {
  if (at + 4 > data.length) return undefined
  const value = data.u32(at)
  if (value === 0xffffffff) return null
  if (value === 0) return undefined
  const color = COLORS[(value >> 16) & 0xff]
  return (value >> 8) & 0xff ? { width: value & 0xff, type: (value >> 8) & 0xff, ...(color && { color }) } : null
}

export function lineOf(data: Bytes, at: number): Line | null | undefined {
  if (at + 8 > data.length) return undefined
  const color = colorOf(data.u32(at))
  const type = data.u8(at + 5)
  if (type === 0xff) return null
  if (type === 0) return data.u32(at) === 0 && data.u32(at + 4) === 0 ? undefined : null
  return { width: data.u8(at + 4), type, ...(color && { color }) }
}

export const lineXml = (name: string, line: Line | null | undefined): string =>
  line === undefined ? '' : line === null ? `<w:${name} w:val="nil"/>` : `<w:${name} w:val="${LINE_TYPES[line.type] ?? 'single'}" w:sz="${line.width}" w:color="${line.color ?? 'auto'}"/>`

/* Letras */

/** Liga e desliga que seguem o estilo: 0x80 é "como o estilo", 0x81 é "o contrário do estilo". */
const TOGGLES: Record<number, string> = { 0x0835: 'b', 0x0836: 'i', 0x0837: 'strike', 0x083a: 'smallCaps', 0x083b: 'caps', 0x083c: 'vanish' }

export interface RunFacts {
  xml: string
  deleted: boolean
  /** Letra especial: figura, número de nota. */
  special: boolean
  /** Dados de formulário, e não uma figura. */
  data: boolean
  picture?: number
  symbol?: { font: string; code: number }
}

export type ToggleOf = (code: number) => boolean

export function runProps(changes: Iterable<Change>, fonts: readonly string[], styleToggle: ToggleOf): RunFacts {
  const out = new Map<string, string>()
  const facts: RunFacts = { xml: '', deleted: false, special: false, data: false }
  let ascii: string | undefined
  let other: string | undefined
  for (const { code, value } of changes) {
    const toggle = TOGGLES[code]
    if (toggle) {
      const raw = value.u8(0)
      if (raw === 0x80) out.delete(toggle)
      else out.set(toggle, `<w:${toggle} w:val="${(raw === 0x81 ? !styleToggle(code) : raw !== 0) ? 1 : 0}"/>`)
      continue
    }
    switch (code) {
      case 0x4a30:
        out.set('rStyle', `<w:rStyle w:val="S${value.u16(0)}"/>`)
        break
      case 0x4a43:
        out.set('sz', `<w:sz w:val="${value.u16(0)}"/>`)
        break
      case 0x4a4f:
        ascii = fonts[value.u16(0)] ?? ascii
        break
      case 0x4a51:
        other = fonts[value.u16(0)] ?? other
        break
      case 0x2a3e:
        out.set('u', `<w:u w:val="${value.u8(0) === 0 ? 'none' : 'single'}"/>`)
        break
      case 0x2a53:
        out.set('dstrike', `<w:dstrike w:val="${value.u8(0)}"/>`)
        break
      case 0x2a42:
        out.set('color', `<w:color w:val="${COLORS[value.u8(0)] || 'auto'}"/>`)
        break
      case 0x6870:
        out.set('color', `<w:color w:val="${colorOf(value.u32(0)) ?? 'auto'}"/>`)
        break
      case 0x2a0c:
        out.set('highlight', `<w:highlight w:val="${HIGHLIGHTS[value.u8(0)] ?? 'none'}"/>`)
        break
      case 0x4866:
        out.set('shd', shadeXml(oldShadeOf(value.u16(0))))
        break
      case 0xca71:
        out.set('shd', shadeXml(shadeOf(value)))
        break
      case 0x2a48:
        out.set('vertAlign', `<w:vertAlign w:val="${value.u8(0) === 1 ? 'superscript' : value.u8(0) === 2 ? 'subscript' : 'baseline'}"/>`)
        break
      case 0x085a:
        out.set('rtl', `<w:rtl w:val="${value.u8(0)}"/>`)
        break
      case 0x0800:
        facts.deleted = (value.u8(0) & 1) !== 0
        break
      case 0x0855:
        facts.special = value.u8(0) !== 0
        break
      case 0x0806:
        facts.data = value.u8(0) !== 0
        break
      case 0x6a03:
        facts.picture = value.u32(0)
        break
      case 0x6a09:
        facts.symbol = { font: fonts[value.u16(0)] ?? 'Symbol', code: value.u16(2) }
        break
      default:
        break
    }
  }
  const names = `${ascii === undefined ? '' : ` w:ascii="${attribute(ascii)}"`}${other === undefined ? '' : ` w:hAnsi="${attribute(other)}"`}`
  facts.xml = `${names && `<w:rFonts${names}/>`}${[...out.values()].join('')}`
  return facts
}

const shadeXml = (color: string | null) => `<w:shd w:val="clear" w:fill="${color ?? 'auto'}"/>`

/* Parágrafos */

export interface ParagraphFacts {
  xml: string
  /** Em quantas tabelas está: 0 é fora de tabela. */
  depth: number
  /** Fim de linha de tabela (da de fora; as de dentro têm a própria marca). */
  rowEnd: boolean
  innerRowEnd: boolean
  innerCellEnd: boolean
}

const ALIGNS = ['left', 'center', 'right', 'both', 'distribute', 'both']
const TAB_ALIGNS = ['left', 'center', 'right', 'decimal', 'bar']
const TAB_LEADERS = ['none', 'dot', 'hyphen', 'underscore', 'heavy']

export function paragraphProps(changes: Iterable<Change>): ParagraphFacts {
  const out = new Map<string, string>()
  const indent = new Map<string, number>()
  const spacing = new Map<string, string>()
  const borders = new Map<string, Line | null | undefined>()
  const tabs = new Map<number, string>()
  const facts: ParagraphFacts = { xml: '', depth: 0, rowEnd: false, innerRowEnd: false, innerCellEnd: false }
  let level: number | undefined
  let list: number | undefined
  const yes = (name: string, value: Bytes) => out.set(name, `<w:${name} w:val="${value.u8(0) === 0 ? 0 : 1}"/>`)
  for (const { code, value } of changes) {
    switch (code) {
      case 0x2403:
      case 0x2461:
        out.set('jc', `<w:jc w:val="${ALIGNS[value.u8(0)] ?? 'left'}"/>`)
        break
      case 0x840f:
      case 0x845e:
        indent.set('left', value.i16(0))
        break
      case 0x840e:
      case 0x845d:
        indent.set('right', value.i16(0))
        break
      case 0x8411:
      case 0x8460:
        indent.set('firstLine', value.i16(0))
        break
      case 0xa413:
        spacing.set('before', String(value.u16(0)))
        break
      case 0xa414:
        spacing.set('after', String(value.u16(0)))
        break
      case 0x245b:
        spacing.set('beforeAutospacing', String(value.u8(0)))
        break
      case 0x245c:
        spacing.set('afterAutospacing', String(value.u8(0)))
        break
      case 0x6412: {
        const line = value.i16(0)
        const multiple = value.i16(2) === 1
        spacing.set('line', String(line === 0 ? 240 : Math.abs(line)))
        spacing.set('lineRule', multiple || line === 0 ? 'auto' : line < 0 ? 'exact' : 'atLeast')
        break
      }
      case 0x246d:
        yes('contextualSpacing', value)
        break
      case 0x2406:
        yes('keepNext', value)
        break
      case 0x2407:
        yes('pageBreakBefore', value)
        break
      case 0x2441:
        yes('bidi', value)
        break
      case 0x260a:
        level = value.u8(0)
        break
      case 0x460b:
        list = value.u16(0)
        break
      case 0x6424:
        borders.set('top', oldLineOf(value, 0))
        break
      case 0x6426:
        borders.set('bottom', oldLineOf(value, 0))
        break
      case 0xc64e:
        borders.set('top', lineOf(value, 0))
        break
      case 0xc650:
        borders.set('bottom', lineOf(value, 0))
        break
      case 0x442d:
        out.set('shd', shadeXml(oldShadeOf(value.u16(0))))
        break
      case 0xc64d:
        out.set('shd', shadeXml(shadeOf(value)))
        break
      case 0xc60d:
      case 0xc615:
        changeTabs(tabs, value, code === 0xc615)
        break
      case 0x8418:
        // Quadro posicionado (o número da página no rodapé): só o lado em que ele fica.
        if (value.i16(0) === -4 || value.i16(0) === -8) out.set('framePr', `<w:framePr w:xAlign="${value.i16(0) === -4 ? 'center' : 'right'}"/>`)
        break
      case 0x2416:
        if (value.u8(0) !== 0) facts.depth = Math.max(1, facts.depth)
        break
      case 0x6649:
        facts.depth = Math.max(0, value.i32(0))
        break
      case 0x2417:
        facts.rowEnd = value.u8(0) !== 0
        break
      case 0x244c:
        facts.innerRowEnd = value.u8(0) !== 0
        break
      case 0x244b:
        facts.innerCellEnd = value.u8(0) !== 0
        break
      default:
        break
    }
  }
  if (list !== undefined || level !== undefined) {
    // 2047 e acima: recuo herdado, sem lista própria.
    const id = list === undefined ? '' : `<w:numId w:val="${list >= 2047 ? 0 : list}"/>`
    out.set('numPr', `<w:numPr>${level === undefined ? '' : `<w:ilvl w:val="${level}"/>`}${id}</w:numPr>`)
  }
  const first = indent.get('firstLine')
  const left = indent.get('left')
  const right = indent.get('right')
  if (indent.size > 0) {
    const own = first === undefined ? '' : first < 0 ? ` w:hanging="${-first}"` : ` w:firstLine="${first}"`
    out.set('ind', `<w:ind${left === undefined ? '' : ` w:left="${left}"`}${right === undefined ? '' : ` w:right="${right}"`}${own}/>`)
  }
  if (spacing.size > 0) out.set('spacing', `<w:spacing${[...spacing].map(([name, value]) => ` w:${name}="${value}"`).join('')}/>`)
  if (borders.size > 0) out.set('pBdr', `<w:pBdr>${[...borders].map(([name, line]) => lineXml(name, line)).join('')}</w:pBdr>`)
  if (tabs.size > 0) out.set('tabs', `<w:tabs>${[...tabs.values()].join('')}</w:tabs>`)
  facts.xml = [...out.values()].join('')
  return facts
}

function changeTabs(tabs: Map<number, string>, value: Bytes, withRoom: boolean): void {
  const removed = value.u8(0)
  for (let index = 0; index < removed; index += 1) {
    const position = value.i16(1 + index * 2)
    tabs.set(position, `<w:tab w:val="clear" w:pos="${position}"/>`)
  }
  const start = 1 + removed * (withRoom ? 4 : 2)
  const added = value.u8(start)
  for (let index = 0; index < added; index += 1) {
    const position = value.i16(start + 1 + index * 2)
    const kind = value.u8(start + 1 + added * 2 + index)
    tabs.set(position, `<w:tab w:val="${TAB_ALIGNS[kind & 7] ?? 'left'}" w:leader="${TAB_LEADERS[(kind >> 3) & 7] ?? 'none'}" w:pos="${position}"/>`)
  }
}

/* Linhas de tabela */

type Side = 'top' | 'left' | 'bottom' | 'right'
const SIDES: readonly Side[] = ['top', 'left', 'bottom', 'right']

interface RowCell {
  /** Continua a célula da esquerda. */
  joined: boolean
  /** 1: continua a de cima; 3: começa uma mesclagem na vertical. */
  vertical: number
  align: number
  lines: Partial<Record<Side, Line | null>>
  shade?: string | null
  padding: Partial<Record<Side, number>>
}

export interface RowFacts {
  /** Onde cada célula começa, e onde a última acaba, em vigésimos de ponto. */
  edges: number[]
  cells: RowCell[]
  height: number
  header: boolean
  align: number
  padding: Record<Side, number>
  /** Linhas da tabela: em volta e entre as células. */
  borders: Partial<Record<Side | 'insideH' | 'insideV', Line | null>>
}

const VERTICAL = ['top', 'center', 'bottom']
export const cellAlign = (value: number): string => VERTICAL[value] ?? 'top'
const TABLE_SIDES = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'] as const
/** O Word não faz linha com mais células que isto. */
const MAX_CELLS = 63

export function rowProps(changes: Iterable<Change>): RowFacts {
  const row: RowFacts = { edges: [], cells: [], height: 0, header: false, align: 0, padding: { top: 0, left: 108, bottom: 0, right: 108 }, borders: {} }
  let indent: number | undefined
  const eachCell = (from: number, to: number, change: (cell: RowCell) => void) => {
    for (const cell of row.cells.slice(from, to)) change(cell)
  }
  const shades = (value: Bytes, first: number) => {
    for (let index = 0; index * 10 + 10 <= value.length; index += 1) {
      const cell = row.cells[first + index]
      if (cell) cell.shade = shadeOf(value, index * 10)
    }
  }
  const colors = (value: Bytes, side: Side) => {
    for (let index = 0; index * 4 + 4 <= value.length; index += 1) {
      const line = row.cells[index]?.lines[side]
      const color = colorOf(value.u32(index * 4))
      if (line && color) line.color = color
    }
  }
  for (const { code, value } of changes) {
    switch (code) {
      case TABLE_DEFINITION: {
        const count = Math.min(MAX_CELLS, value.u8(0))
        row.edges = Array.from({ length: count + 1 }, (_, index) => value.i16(1 + index * 2))
        const start = 1 + (value.u8(0) + 1) * 2
        row.cells = Array.from({ length: count }, (_, index): RowCell => {
          const at = start + index * 20
          if (at + 20 > value.length) return { joined: false, vertical: 0, align: 0, lines: {}, padding: {} }
          const flags = value.u16(at)
          const lines: RowCell['lines'] = {}
          for (const [order, side] of SIDES.entries()) {
            const line = oldLineOf(value, at + 4 + order * 4)
            if (line !== undefined) lines[side] = line
          }
          return { joined: (flags & 2) !== 0 && (flags & 1) === 0, vertical: (flags >> 5) & 3, align: (flags >> 7) & 3, lines, padding: {} }
        })
        break
      }
      case 0x5400:
      case 0x548a:
        row.align = value.u16(0)
        break
      case 0x9601: {
        // Muda o começo da tabela: todas as divisões andam junto.
        const shift = value.i16(0) - ((row.edges[0] ?? 0) + row.padding.left)
        row.edges = row.edges.map((edge) => edge + shift)
        break
      }
      case 0xf661:
        // Recuo do Word 2002 em diante: o do texto da primeira célula, e a borda fica para fora dele.
        if (value.u8(0) === 3) indent = value.i16(1)
        break
      case 0x9602:
        row.padding.left = value.i16(0)
        row.padding.right = value.i16(0)
        break
      case 0x9407:
        row.height = value.i16(0)
        break
      case 0x3404:
        row.header = value.u8(0) !== 0
        break
      case 0xd605:
        for (const [index, side] of TABLE_SIDES.entries()) row.borders[side] = oldLineOf(value, index * 4) ?? null
        break
      case 0xd613:
        for (const [index, side] of TABLE_SIDES.entries()) row.borders[side] = lineOf(value, index * 8) ?? null
        break
      case 0xd620:
      case 0xd62f: {
        const line = code === 0xd620 ? oldLineOf(value, 3) : lineOf(value, 3)
        for (const [bit, side] of SIDES.entries()) if ((value.u8(2) & (1 << bit)) !== 0) eachCell(value.u8(0), value.u8(1), (cell) => (cell.lines[side] = line ? { ...line } : null))
        break
      }
      case 0xd609:
        for (let index = 0; index * 2 + 2 <= value.length; index += 1) {
          const cell = row.cells[index]
          if (cell) cell.shade = oldShadeOf(value.u16(index * 2))
        }
        break
      case 0xd612:
        shades(value, 0)
        break
      case 0xd616:
        shades(value, 22)
        break
      case 0xd60c:
        shades(value, 44)
        break
      case 0xd62d:
        eachCell(value.u8(0), value.u8(1), (cell) => (cell.shade = shadeOf(value, 2)))
        break
      case 0xd61a:
        colors(value, 'top')
        break
      case 0xd61b:
        colors(value, 'left')
        break
      case 0xd61c:
        colors(value, 'bottom')
        break
      case 0xd61d:
        colors(value, 'right')
        break
      case 0x5624:
        eachCell(value.u8(0) + 1, value.u8(1), (cell) => (cell.joined = true))
        break
      case 0xd62b: {
        const cell = row.cells[value.u8(0)]
        if (cell) cell.vertical = value.u8(1)
        break
      }
      case 0xd62c:
        eachCell(value.u8(0), value.u8(1), (cell) => (cell.align = value.u8(2)))
        break
      case 0xd632:
      case 0xd634:
        for (const [bit, side] of SIDES.entries()) {
          if ((value.u8(2) & (1 << bit)) === 0 || value.u8(3) !== 3) continue
          if (code === 0xd634) row.padding[side] = value.u16(4)
          else eachCell(value.u8(0), value.u8(1), (cell) => (cell.padding[side] = value.u16(4)))
        }
        break
      default:
        break
    }
  }
  if (indent !== undefined) {
    const shift = indent - row.padding.left - (row.edges[0] ?? 0)
    row.edges = row.edges.map((edge) => edge + shift)
  }
  return row
}
