/**
 * Notas de rodapé e de fim: no PDF, um filete curto com texto embaixo e um número levantado no meio da frase.
 * Só viram notas do Word quando cada número de baixo tem o seu no texto; na dúvida, tudo fica como está.
 */
import { repeatedText } from './furniture'
import { overlap } from './geometry'
import { attachScripts, groupByBaseline, spanRect, splitSpan, type Span } from './lines'
import { romanValue } from './markers'
import type { NoteKind, NoteLink, PageContent, Rule, TextRun } from './page-content'

export interface Note {
  id: number
  kind: NoteKind
  /** Como o número aparece: "1", "iv", "*". */
  mark: string
  /** Página de onde veio, só com o texto da nota. */
  content: PageContent
}

/** Área das notas numa página, com o filete: o texto da página acaba antes dela. */
export interface NoteArea {
  y0: number
  y1: number
}

export interface Notes {
  pages: PageContent[]
  notes: Note[]
  /** Por página; `null` nas que não têm nota de rodapé. */
  areas: Array<NoteArea | null>
}

const MARK = /^(?:\d{1,3}|[ivxlc]{1,6}|[a-z]|[*†‡§¶]{1,3})$/i
/** Filete que separa as notas, em partes da largura da página: o do Word tem 5 cm; o do LaTeX, 40% da coluna. */
const RULE_SHARE = { min: 0.08, max: 0.5 }

interface Row {
  runs: Span[]
  y: number
  size: number
  x0: number
}

/** Uma nota lida embaixo do filete, ainda sem saber de que frase é. */
interface Candidate {
  mark: string
  rows: Span[][]
  y1: number
}

interface Block {
  page: number
  rule: Rule
  notes: Candidate[]
  taken: Set<TextRun>
  y1: number
}

const sizeOf = (runs: readonly TextRun[]) => Math.max(...runs.map((run) => run.style.size))

/** Os trechos e o original de cada um: `attachScripts` devolve cópias dos que levanta. */
function rowsOf(runs: readonly TextRun[]): { rows: Row[]; original: Map<Span, TextRun> } {
  const original = new Map<Span, TextRun>()
  const sorted = runs.toSorted((a, b) => a.x0 - b.x0)
  const spans = attachScripts(sorted)
  spans.forEach((span, index) => {
    const run = sorted[index]
    if (run) original.set(span, run)
  })
  const rows = groupByBaseline(spans, (span) => span.style.size).map((row): Row => ({ runs: row, y: row[0]?.y ?? 0, size: sizeOf(row), x0: Math.min(...row.map((span) => span.x0)) }))
  return { rows, original }
}

/** O número que abre a linha, levantado ("¹Texto") ou escrito na frente ("1 Texto"). */
function openingMark(row: Row): { mark: Span; rest: Span[] } | null {
  const [first, ...rest] = row.runs
  if (!first) return null
  if (MARK.test(first.text)) return first.vertical === 'super' || rest.length > 0 ? { mark: first, rest } : null
  const space = first.text.indexOf(' ')
  if (space < 0 || !/^(?:\d{1,3}|[*†‡]{1,3})$/.test(first.text.slice(0, space))) return null
  const [mark, body] = splitSpan(first, space)
  return mark ? { mark, rest: body ? [body, ...rest] : rest } : null
}

/** O filete e as linhas embaixo dele, quando têm cara de notas. */
function readBlock(page: PageContent, number: number, rule: Rule, furniture: ReadonlySet<TextRun>): Block | null {
  const width = rule.x1 - rule.x0
  if (!rule.horizontal || rule.thickness > 1.6 || width < page.width * RULE_SHARE.min || width > page.width * RULE_SHARE.max) return null
  // Encostado numa linha em pé: é borda de tabela.
  if (page.rules.some((other) => !other.horizontal && other.y0 <= rule.y0 + 2 && other.y1 >= rule.y0 - 2 && other.x0 >= rule.x0 - 2 && other.x0 <= rule.x1 + 2)) return null
  const below = page.runs.filter((run) => run.y > rule.y0 && !run.artifact && !furniture.has(run))
  const { rows, original } = rowsOf(below)
  const notes: Candidate[] = []
  const taken = new Set<TextRun>()
  let previous: { y: number; size: number } = { y: rule.y0, size: rows[0]?.size ?? 10 }
  for (const row of rows) {
    if (row.y - previous.y > Math.max(row.size, previous.size) * (notes.length === 0 ? 2.6 : 2.2)) break
    // Começa fora do filete, ou tem um vão no meio: há outra coluna ao lado, e não dá para saber de quem é o texto.
    if (row.x0 < rule.x0 - 3 || row.x0 > rule.x0 + row.size * 4) return null
    if (row.runs.some((run, index) => index > 0 && run.x0 - (row.runs[index - 1]?.x1 ?? run.x0) > row.size * 3)) return null
    const opening = openingMark(row)
    const last = notes.at(-1)
    const y1 = Math.max(...row.runs.map((run) => spanRect(run).y1))
    if (opening && opening.rest.length > 0) notes.push({ mark: opening.mark.text, rows: [[opening.mark, ...opening.rest]], y1 })
    else if (!last) return null
    else {
      last.rows.push(row.runs)
      last.y1 = y1
    }
    for (const run of row.runs) {
      const source = original.get(run)
      if (source) taken.add(source)
    }
    previous = row
  }
  const y1 = notes.at(-1)?.y1
  return y1 === undefined ? null : { page: number, rule, notes, taken, y1 }
}

interface Reference {
  mark: string
  run: TextRun
  /** Depois de uma palavra ou de pontuação: chamada de nota. Depois de uma letra solta ("m²") é, quase sempre, expoente. */
  likely: boolean
}

/** Os números levantados do texto, na ordem de leitura. */
function references(page: PageContent, skip: ReadonlySet<TextRun>): Reference[] {
  const { rows, original } = rowsOf(page.runs.filter((run) => !skip.has(run)))
  return rows.flatMap((row) =>
    row.runs.flatMap((span, index): Reference[] => {
      const run = original.get(span)
      if (!run || span.vertical !== 'super' || !MARK.test(span.text)) return []
      const before = row.runs[index - 1]?.text ?? ''
      return [{ mark: span.text, run, likely: /(?:\p{L}{3,}|[.,;:!?)\]"”’»])$/u.test(before) }]
    }),
  )
}

/** Uma chamada para cada nota, na ordem delas; `null` se faltar alguma. */
function matchReferences(marks: readonly string[], found: readonly Reference[]): TextRun[] | null {
  const pick = (list: readonly Reference[]): TextRun[] | null => {
    const result: TextRun[] = []
    let from = 0
    for (const mark of marks) {
      const at = list.findIndex((reference, index) => index >= from && reference.mark === mark)
      const reference = list[at]
      if (!reference) return null
      result.push(reference.run)
      from = at + 1
    }
    return result
  }
  return pick(found.filter((reference) => reference.likely)) ?? pick(found)
}

/** Depois do bloco, na última página com texto, não há mais nada escrito: é onde ficam as notas de fim. */
const endsDocument = (pages: readonly PageContent[], block: Block, furniture: ReadonlySet<TextRun>) =>
  pages.every((page, index) => index < block.page || page.runs.every((run) => run.artifact || furniture.has(run) || block.taken.has(run) || (index === block.page && run.y < block.rule.y0)))

/** Acha as notas das páginas, separa o texto delas e liga cada uma à frase que a chama. */
export function extractNotes(pages: readonly PageContent[]): Notes {
  const furniture = repeatedText(pages)
  const result: Notes = { pages: [...pages], notes: [], areas: pages.map(() => null) }
  /** O que cada trecho original passa a ser: a chamada da nota, ou nada. */
  const links = new Map<TextRun, NoteLink>()
  const settle = (block: Block, kind: NoteKind, runs: readonly TextRun[]) => {
    const page = pages[block.page]
    if (!page) return
    block.notes.forEach((note, index) => {
      const run = runs[index]
      if (!run) return
      const id = result.notes.filter((other) => other.kind === kind).length + 1
      links.set(run, { id, kind })
      const [[mark, ...first] = [], ...others] = note.rows
      const spans = [...(mark ? [{ ...mark, note: { id, kind, self: true as const } }] : []), ...first, ...others.flat()]
      const content = { ...page, runs: spans, hiddenRuns: [], rotated: [], rules: underlines(page.rules, spans), images: [], dots: [], drawings: [], gradients: [] }
      result.notes.push({ id, kind, mark: note.mark, content })
    })
    result.pages[block.page] = { ...(result.pages[block.page] ?? page), rules: (result.pages[block.page] ?? page).rules.filter((rule) => rule !== block.rule), runs: (result.pages[block.page] ?? page).runs.filter((run) => !block.taken.has(run)) }
    if (kind === 'footnote') result.areas[block.page] = { y0: block.rule.y0, y1: block.y1 }
  }

  pages.forEach((page, number) => {
    // O filete mais baixo primeiro: as notas de rodapé ficam no pé da página, depois das de fim.
    for (const rule of page.rules.toSorted((a, b) => b.y0 - a.y0)) {
      const block = readBlock(page, number, rule, furniture)
      if (!block) continue
      const marks = block.notes.map((note) => note.mark)
      const own = matchReferences(marks, references(page, block.taken))
      const isLow = page.height - block.y1 < page.height * 0.2
      if (own && (isLow || !endsDocument(pages, block, furniture))) {
        settle(block, 'footnote', own)
        break
      }
      if (!endsDocument(pages, block, furniture)) continue
      const all = matchReferences(marks, pages.slice(0, number + 1).flatMap((other) => references(other, block.taken).filter((reference) => !links.has(reference.run))))
      if (!all) continue
      settle(block, 'endnote', all)
    }
  })
  if (links.size === 0) return result
  result.pages = result.pages.map((page) => ({ ...page, runs: page.runs.map((run) => withLink(run, links.get(run))) }))
  return result
}

const withLink = (run: TextRun, note: NoteLink | undefined): TextRun => (note ? { ...run, note } : run)

/** Os sublinhados do texto da nota (os dos links, por exemplo). */
const underlines = (rules: readonly Rule[], spans: readonly Span[]) =>
  rules.filter((rule) => rule.horizontal && spans.some((span) => rule.y0 > span.y - span.style.size && rule.y0 < span.y + span.style.size * 0.4 && overlap(rule.x0, rule.x1, span.x0, span.x1) > 1))

export interface NoteNumbering {
  /** Numeração do Word que dá os mesmos números; `null` quando eles não seguem uma sequência. */
  format: 'decimal' | 'lowerRoman' | 'lowerLetter' | null
  start: number
}

/** Os números seguem um atrás do outro? Então o Word os conta sozinho, e uma nota nova entra na ordem. */
export function noteNumbering(marks: readonly string[]): NoteNumbering {
  const readers = [
    ['decimal', /^\d+$/, Number],
    ['lowerRoman', /^[ivxlc]+$/, romanValue],
    ['lowerLetter', /^[a-z]$/, (text: string) => text.charCodeAt(0) - 96],
  ] as const
  for (const [format, pattern, read] of readers) {
    if (!marks.every((mark) => pattern.test(mark))) continue
    const values = marks.map(read)
    const start = values[0] ?? 1
    if (start > 0 && values.every((value, index) => value === start + index)) return { format, start }
  }
  return { format: null, start: 1 }
}
