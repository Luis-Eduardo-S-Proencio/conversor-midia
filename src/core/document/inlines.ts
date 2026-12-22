/** Das linhas de um parágrafo ao texto contínuo dele: junta linhas, desfaz hifenização, põe tabulações e campos. */
import { hasRtl, readingDirections } from './bidi'
import { PAGES_FIELD, PAGE_FIELD } from './furniture'
import { lineText, needsSpace, segmentText, type Line, type Segment, type Span } from './lines'
import { LEADER, type ParagraphBlock } from './paragraphs'
import type { Inline, TabStop, TextProps } from './model'

export const propsOf = (span: Span): TextProps => ({
  font: span.style.font,
  size: span.style.size,
  bold: span.style.bold,
  italic: span.style.italic,
  color: span.style.color,
  ...(span.underline && { underline: true }),
  ...(span.strike && { strike: true }),
  ...(span.vertical && { vertical: span.vertical }),
  ...(span.shade !== undefined && { shade: span.shade }),
  ...(hasRtl(span.text) && { rtl: true }),
})

const PROP_KEYS = ['font', 'size', 'bold', 'italic', 'color', 'underline', 'strike', 'vertical', 'shade', 'rtl'] as const

export const sameProps = (a: TextProps, b: TextProps) => PROP_KEYS.every((key) => a[key] === b[key])

/** Pronomes que vêm com hífen depois do verbo: "tornar-se", "fazê-lo". */
const ENCLITIC = /^(?:se|me|te|nos|vos|lhe|lhes|lo|la|los|las|no|na|nas|o|a|os|as|lhos|mos)\b/i

const WORD_START = /^[\p{Ll}]+/u
const WORD_END = /[\p{L}]+$/u

/** Palavras escritas no documento, para saber se "trans-ferência" é uma palavra cortada ou uma composta. */
export function collectWords(lines: Iterable<Line>): Set<string> {
  const words = new Set<string>()
  for (const line of lines) for (const match of lineText(line).matchAll(/[\p{L}]+(?:-[\p{L}]+)*/gu)) words.add(match[0].toLowerCase())
  return words
}

/** No fim da linha: "trans-" + "ferência". Tira o hífen, ou mantém quando faz parte da palavra. */
function joinsHyphen(before: string, after: string, words: ReadonlySet<string>): 'drop' | 'keep' | null {
  if (before.endsWith('­')) return 'drop'
  if (!/[\p{L}]-$/u.test(before)) return null
  const start = WORD_START.exec(after)?.[0]
  if (!start) return 'keep'
  const end = WORD_END.exec(before.slice(0, -1))?.[0] ?? ''
  if (words.has(`${end}-${start}`.toLowerCase())) return 'keep'
  if (words.has(`${end}${start}`.toLowerCase())) return 'drop'
  return ENCLITIC.test(after) ? 'keep' : 'drop'
}

const DECORATIONS = ['underline', 'strike', 'vertical', 'shade'] as const

class InlineWriter {
  readonly children: Inline[] = []

  text(text: string, props: TextProps, link?: string): void {
    if (text === '') return
    const last = this.children.at(-1)
    if (last?.kind === 'text' && last.link === link && sameProps(last.props, props)) {
      last.text += text
      return
    }
    this.children.push({ kind: 'text', text, props, ...(link !== undefined && { link }) })
  }

  /** Espaço entre pedaços: entra no da esquerda, sem sublinhar o vão de quem não é sublinhado. */
  space(next: TextProps, nextLink?: string): void {
    const last = this.children.at(-1)
    if (last?.kind === 'note') this.text(' ', { ...next, underline: undefined, strike: undefined, vertical: undefined, shade: undefined })
    if (last?.kind !== 'text') return
    // Marca que só um dos lados tem (sublinhado, tachado, fundo) não se estende ao espaço.
    const shared = last.link === nextLink && DECORATIONS.every((key) => last.props[key] === undefined || last.props[key] === next[key])
    if (shared) last.text += ' '
    else {
      const plain = { ...next }
      for (const key of DECORATIONS) if (last.props[key] !== next[key]) delete plain[key]
      this.text(' ', plain, last.link === nextLink ? nextLink : undefined)
    }
  }

  tab(props: TextProps): void {
    this.children.push({ kind: 'tab', props: { ...props, underline: undefined, strike: undefined, vertical: undefined } })
  }

  endsInTab(): boolean {
    return this.children.at(-1)?.kind === 'tab'
  }

  /** Tira o hífen do fim do que já foi escrito. */
  dropHyphen(): void {
    const last = this.children.at(-1)
    if (last?.kind === 'text') last.text = last.text.slice(0, -1)
  }

  lastText(): string {
    const last = this.children.at(-1)
    return last?.kind === 'text' ? last.text : ''
  }
}

export interface InlineResult {
  children: Inline[]
  tabs: TabStop[]
}

/** Escreve o pedaço, trocando pontilhado por tabulação e marcas por campos. */
function writeSpan(writer: InlineWriter, span: Span, line: Line, left: number, tabs: TabStop[], leaders: boolean): void {
  const props = propsOf(span)
  if (span.note) {
    writer.children.push({ kind: 'note', note: span.note.kind, id: span.note.id, mark: span.text, ...(span.note.self && { self: true }), props: { ...props, vertical: 'super' } })
    return
  }
  // No meio da linha, o hífen opcional que aparece é um hífen comum.
  const source = span.text.replace(/­(?=.)/g, '-')
  const leader = leaders && LEADER.exec(source)
  if (leader && !tabs.some((tab) => tab.leader)) {
    const after = source.slice(leader.index + leader[0].length)
    if (after !== '' || span !== line.segments.at(-1)?.spans.at(-1)) {
      writer.text(source.slice(0, leader.index), props, span.link)
      tabs.push({ at: line.x1 - left, align: 'right', leader: 'dot' })
      writer.tab(props)
      writer.text(after.trimStart(), props, span.link)
      return
    }
  }
  let plain = ''
  for (const char of source) {
    if (char !== PAGE_FIELD && char !== PAGES_FIELD) {
      plain += char
      continue
    }
    writer.text(plain, props, span.link)
    plain = ''
    writer.children.push({ kind: 'field', field: char === PAGE_FIELD ? 'page' : 'pages', props })
  }
  writer.text(plain, props, span.link)
}

export interface InlineOptions {
  /** O marcador vira lista de verdade: não é escrito. */
  skipMarker: boolean
  words: ReadonlySet<string>
  /** O pontilhado vira tabulação com pontos (padrão); o PowerPoint não tem isso, e lá ele fica escrito. */
  leaders?: boolean
}

/**
 * Conteúdo do parágrafo. `left` e `right` são as bordas da região (as tabulações contam da esquerda). Com
 * marcador que vira lista do Word, ele não é escrito; senão entra como texto, seguido de tabulação.
 */
export function writeInlines(block: ParagraphBlock, left: number, right: number, options: InlineOptions): InlineResult {
  const writer = new InlineWriter()
  const tabs: TabStop[] = []
  const { marker } = block
  block.lines.forEach((line, lineIndex) => {
    let previous: Span | undefined
    line.segments.forEach((segment, segmentIndex) => {
      const spans = lineIndex === 0 && segmentIndex === 0 && marker ? withoutMarker(segment.spans, marker.span) : segment.spans
      const [first] = spans
      if (lineIndex === 0 && segmentIndex === 0 && marker) {
        if (!options.skipMarker) {
          writer.text(marker.span.text, propsOf(marker.span))
          if (block.firstLine < 0) writer.tab(propsOf(marker.span))
          else if (first) writer.text(' ', propsOf(first))
        }
        previous = undefined
      } else if (segmentIndex > 0 && first && !(segmentIndex === 1 && marker && line.segments[0]?.spans.length === 1 && lineIndex === 0)) {
        // O pontilhado logo antes já pulou para esta coluna.
        if (!writer.endsInTab()) {
          writer.tab(propsOf(first))
          tabs.push(tabFor(segment, line, left, right, segmentIndex === line.segments.length - 1))
        }
        previous = undefined
      }
      for (const span of spans) {
        if (previous && needsSpace(previous, span)) writer.space(propsOf(span), span.link)
        else if (!previous && lineIndex > 0 && segmentIndex === 0 && span === spans[0]) joinLine(writer, span, options.words)
        writeSpan(writer, span, line, left, tabs, options.leaders ?? true)
        previous = span
      }
    })
  })
  const last = writer.children.at(-1)
  if (last?.kind === 'text') last.text = last.text.replace(/­$/, '-').trimEnd()
  const children = writer.children.filter((child) => child.kind !== 'text' || child.text !== '')
  return { children: withDirections(children, block.rtl === true), tabs: dedupeTabs(tabs) }
}

/** Reparte os trechos onde o sentido da escrita muda: no Word, o espaço e a vírgula seguem a marca do trecho deles. */
function withDirections(children: Inline[], rtl: boolean): Inline[] {
  if (!rtl && !children.some((child) => child.kind === 'text' && child.props.rtl)) return children
  // Tabulações, figuras e campos contam como um neutro: o sentido em volta deles é o do parágrafo.
  const letters = children.flatMap((child) => (child.kind === 'text' ? Array.from(child.text, (char) => ({ char, rtl: child.props.rtl === true })) : [{ char: '\uFFFC', rtl }]))
  const directions = readingDirections(letters.map((letter) => letter.char), letters.map((letter) => letter.rtl), rtl)
  let at = 0
  return children.flatMap((child): Inline[] => {
    if (child.kind !== 'text') {
      at += 1
      return [child]
    }
    const pieces: Array<{ text: string; rtl: boolean }> = []
    for (const char of child.text) {
      const own = directions[at] ?? rtl
      const last = pieces.at(-1)
      if (last?.rtl === own) last.text += char
      else pieces.push({ text: char, rtl: own })
      at += 1
    }
    return pieces.map((piece) => ({ ...child, text: piece.text, props: { ...child.props, rtl: piece.rtl ? true : undefined } }))
  })
}

/** Emenda com a linha de cima: espaço, nada, ou tira o hífen de divisão. */
function joinLine(writer: InlineWriter, span: Span, words: ReadonlySet<string>): void {
  const before = writer.lastText()
  const hyphen = joinsHyphen(before, span.text, words)
  if (hyphen === 'drop') writer.dropHyphen()
  else if (hyphen === null && !before.endsWith(' ')) writer.space(propsOf(span), span.link)
}

function withoutMarker(spans: readonly Span[], marker: Span): Span[] {
  const [first, ...rest] = spans
  if (!first) return []
  if (first.text.length <= marker.text.length) return rest
  const body = first.text.slice(marker.text.length)
  const start = marker.text.length + (body.length - body.trimStart().length)
  return [{ ...first, text: first.text.slice(start), xs: first.xs.slice(start), x0: first.xs[start] ?? first.x0 }, ...rest]
}

/** Coluna seguinte: tabulação à esquerda, ou à direita quando o trecho termina na borda (sem pontilhado, que chega lá sozinho). */
function tabFor(segment: Segment, line: Line, left: number, right: number, last: boolean): TabStop {
  const { x0, x1 } = segment
  if (last && Math.abs(right - x1) < line.size * 0.6 && !LEADER.test(segmentText(segment))) return { at: Math.min(x1, right) - left, align: 'right' }
  return { at: x0 - left, align: 'left' }
}

function dedupeTabs(tabs: readonly TabStop[]): TabStop[] {
  const result: TabStop[] = []
  for (const tab of tabs.toSorted((a, b) => a.at - b.at)) {
    const last = result.at(-1)
    if (tab.at <= 0 || (last && tab.at - last.at < 2 && last.align === tab.align)) continue
    result.push(tab)
  }
  return result
}

export const inlineText = (children: readonly Inline[]): string => children.map((child) => (child.kind === 'text' ? child.text : child.kind === 'tab' ? '\t' : '')).join('')
