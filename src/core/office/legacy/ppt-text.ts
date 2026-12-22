/**
 * Texto do PowerPoint 97 a 2003 ([MS-PPT]): parágrafos e letras com a aparência em listas de campos, cada um presente
 * só quando o bit dele está ligado. O que falta vem do nível de cima, do mestre e do padrão do arquivo.
 */
import { Bytes } from './bytes'

export interface ParagraphLook {
  bullet?: boolean
  bulletOwnFont?: boolean
  bulletOwnColor?: boolean
  bulletOwnSize?: boolean
  bulletChar?: number
  bulletFont?: number
  bulletSize?: number
  bulletColor?: number
  align?: number
  /** Positivo, em porcentagem; negativo, em unidades do slide. */
  line?: number
  before?: number
  after?: number
  left?: number
  first?: number
  /** Numeração automática: o tipo e por onde começa. */
  number?: { scheme: number; start: number }
}

export interface LetterLook {
  bold?: boolean
  italic?: boolean
  underline?: boolean
  font?: number
  size?: number
  color?: number
  /** Acima (positivo) ou abaixo da linha, em porcentagem. */
  position?: number
  /** Qual dos itens da lista de numeração vale para este trecho. */
  extra?: number
}

/** Leitura em sequência que nunca passa do fim: o que falta vale zero. */
class Reader {
  at = 0
  private readonly data: Bytes
  constructor(data: Bytes) {
    this.data = data
  }
  get done(): boolean {
    return this.at >= this.data.length
  }
  u16(): number {
    const value = this.at + 2 <= this.data.length ? this.data.u16(this.at) : 0
    this.at += 2
    return value
  }
  i16(): number {
    return (this.u16() << 16) >> 16
  }
  /** Lista precedida da quantidade, que não interessa: só a posição anda. */
  skipList(count: number): void {
    this.at += count * 4
  }
  u32(): number {
    const value = this.at + 4 <= this.data.length ? this.data.u32(this.at) : 0
    this.at += 4
    return value
  }
}

function readParagraph(source: Reader): ParagraphLook {
  const mask = source.u32()
  const has = (bit: number) => (mask & (1 << bit)) !== 0
  const look: ParagraphLook = {}
  if ((mask & 0xf) !== 0) {
    const flags = source.u16()
    if (has(0)) look.bullet = (flags & 1) !== 0
    if (has(1)) look.bulletOwnFont = (flags & 2) !== 0
    if (has(2)) look.bulletOwnColor = (flags & 4) !== 0
    if (has(3)) look.bulletOwnSize = (flags & 8) !== 0
  }
  if (has(7)) look.bulletChar = source.u16()
  if (has(4)) look.bulletFont = source.u16()
  if (has(6)) look.bulletSize = source.i16()
  if (has(5)) look.bulletColor = source.u32()
  if (has(11)) look.align = source.u16()
  if (has(12)) look.line = source.i16()
  if (has(13)) look.before = source.i16()
  if (has(14)) look.after = source.i16()
  if (has(8)) look.left = source.i16()
  if (has(10)) look.first = source.i16()
  if (has(15)) source.u16()
  if (has(20)) source.skipList(source.u16())
  if (has(16)) source.u16()
  if ((mask & 0xe0000) !== 0) source.u16()
  if (has(21)) source.u16()
  return look
}

function readLetters(source: Reader): LetterLook {
  const mask = source.u32()
  const has = (bit: number) => (mask & (1 << bit)) !== 0
  const look: LetterLook = {}
  if ((mask & 0xffff) !== 0) {
    const style = source.u16()
    if (has(0)) look.bold = (style & 1) !== 0
    if (has(1)) look.italic = (style & 2) !== 0
    if (has(2)) look.underline = (style & 4) !== 0
    if ((mask & 0x3c00) !== 0) look.extra = (style >> 10) & 0xf
  }
  if (has(16)) look.font = source.u16()
  if (has(21)) source.u16()
  if (has(22)) source.u16()
  if (has(23)) source.u16()
  if (has(17)) look.size = source.u16()
  if (has(18)) look.color = source.u32()
  if (has(19)) look.position = source.i16()
  return look
}

export interface LevelLook {
  paragraph: ParagraphLook
  letters: LetterLook
}

/** A aparência de cada nível de um tipo de texto, no mestre ou no arquivo. */
export function readLevels(data: Bytes, type: number): LevelLook[] {
  const source = new Reader(data)
  const count = Math.min(source.u16(), 9)
  return Array.from({ length: count }, () => {
    if (type >= 5) source.u16()
    return { paragraph: readParagraph(source), letters: readLetters(source) }
  })
}

export interface TextRun<T> {
  /** Quantas letras. */
  count: number
  look: T
  level: number
}

/** A aparência do texto de uma caixa: trechos de parágrafos e, depois, trechos de letras. */
export function readTextLook(data: Bytes, length: number): { paragraphs: Array<TextRun<ParagraphLook>>; letters: Array<TextRun<LetterLook>> } {
  const source = new Reader(data)
  const paragraphs: Array<TextRun<ParagraphLook>> = []
  const letters: Array<TextRun<LetterLook>> = []
  // Os dois contam uma letra a mais que o texto: o fim do último parágrafo.
  for (let total = 0; total < length + 1 && !source.done; ) {
    const count = source.u32()
    const level = Math.min(source.u16(), 4)
    paragraphs.push({ count, level, look: readParagraph(source) })
    total += count
  }
  for (let total = 0; total < length + 1 && !source.done; ) {
    const count = source.u32()
    letters.push({ count, level: 0, look: readLetters(source) })
    total += count
  }
  return { paragraphs, letters }
}

/** Numeração automática do PowerPoint 2000 em diante, guardada à parte do texto. */
export function readNumbering(data: Bytes): Array<ParagraphLook['number']> {
  const source = new Reader(data)
  const list: Array<ParagraphLook['number']> = []
  while (!source.done && list.length < 256) {
    const mask = source.u32()
    if ((mask & 0x0080_0000) !== 0) source.u16()
    const uses = (mask & 0x0200_0000) !== 0 ? source.u16() !== 0 : false
    const scheme = (mask & 0x0100_0000) !== 0 ? { scheme: source.u16(), start: source.u16() } : { scheme: 3, start: 1 }
    source.u32()
    const more = source.u32()
    for (const bit of [0x1, 0x2, 0x4]) if ((more & bit) !== 0) source.u16()
    if ((more & 0x40) !== 0) source.u16()
    if ((more & 0x20) !== 0) source.u32()
    if ((more & 0x200) !== 0) source.skipList(source.u32())
    list.push(uses ? scheme : undefined)
  }
  return list
}

/** Recuos de cada nível ajustados na régua da caixa. */
export function readRuler(data: Bytes): ParagraphLook[] {
  const source = new Reader(data)
  const mask = source.u32()
  const has = (bit: number) => (mask & (1 << bit)) !== 0
  if (has(1)) source.u16()
  if (has(0)) source.u16()
  if (has(2)) source.skipList(source.u16())
  return Array.from({ length: 5 }, (_, level) => {
    const look: ParagraphLook = {}
    if (has(3 + level)) look.left = source.i16()
    if (has(8 + level)) look.first = source.i16()
    return look
  })
}

/** Nomes dos tipos de numeração, na ordem dos números do arquivo. */
export const NUMBER_SCHEMES = ['alphaLcPeriod', 'alphaUcPeriod', 'arabicParenR', 'arabicPeriod', 'romanLcParenBoth', 'romanLcParenR', 'romanLcPeriod', 'romanUcPeriod', 'alphaLcParenBoth', 'alphaLcParenR', 'alphaUcParenBoth', 'alphaUcParenR', 'arabicParenBoth', 'arabicPlain', 'romanUcParenBoth', 'romanUcParenR']
