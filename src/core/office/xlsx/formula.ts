/**
 * Fórmulas do Excel, só o bastante para mudar os endereços delas sem tocar no resto: textos entre aspas, nomes de aba,
 * nomes definidos, tabelas (`Vendas[Valor]`) e números continuam como estão.
 */
import { MAX_COLUMN, MAX_ROW, columnLetters, columnNumber } from './refs'

export interface Point {
  /** Sem linha numa coluna inteira ("A:A"); sem coluna numa linha inteira ("3:3"). */
  row: number | null
  column: number | null
  rowFixed: boolean
  columnFixed: boolean
}

export interface Reference {
  /** O que vem antes do "!", como está escrito; vazio quando é da própria aba. */
  prefix: string
  /** Nome da aba, sem aspas; `null` quando é da própria aba. */
  sheet: string | null
  /** A última aba de um conjunto ("Jan:Mar!B2"). */
  lastSheet: string | null
  /** De outro arquivo ("[1]Dados!A1"). */
  external: boolean
  start: Point
  /** `null` numa célula só. */
  end: Point | null
}

export type Token =
  | { type: 'reference'; text: string; reference: Reference }
  /** Nome definido, ou de outra aba ou arquivo. */
  | { type: 'name'; text: string }
  | { type: 'function'; text: string }
  /** Citação de tabela: "Vendas[Valor]", "[@Preço]". */
  | { type: 'table'; text: string }
  /** Endereço que já não existe ("#REF!"). */
  | { type: 'broken'; text: string }
  | { type: 'other'; text: string }

const TEXT = /"(?:[^"]|"")*"/y
const BROKEN = /#REF!(?:\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)?/iy
const ERROR = /#(?:N\/A|DIV\/0!|VALUE!|NAME\?|NUM!|NULL!|GETTING_DATA|SPILL!|CALC!|FIELD!|BLOCKED!|CONNECT!|UNKNOWN!|BUSY!|PYTHON!|EXTERNAL!)/iy
const QUOTED_PREFIX = /'((?:[^']|'')+)'!/y
const PLAIN_PREFIX = /((?:\[\d+\])?[\p{L}_\\][\p{L}\p{N}_.\\?]*(?::[\p{L}_\\][\p{L}\p{N}_.\\?]*)?|\[\d+\])!/uy
const AFTER = String.raw`(?![\p{L}\p{N}_.(\\[!])`
const CELLS = new RegExp(String.raw`(\$?)([A-Z]{1,3})(\$?)([1-9]\d{0,6})(?::(\$?)([A-Z]{1,3})(\$?)([1-9]\d{0,6}))?${AFTER}`, 'iuy')
const COLUMNS = new RegExp(String.raw`(\$?)([A-Z]{1,3}):(\$?)([A-Z]{1,3})${AFTER}`, 'iuy')
const ROWS = new RegExp(String.raw`(\$?)([1-9]\d{0,6}):(\$?)([1-9]\d{0,6})${AFTER}`, 'uy')
const NUMBER = /(?:\d+(?:\.\d*)?|\.\d+)(?:E[+-]?\d+)?/iy
const WORD = /[\p{L}_\\$][\p{L}\p{N}_.\\?$]*/uy

function matchAt(pattern: RegExp, source: string, at: number): RegExpExecArray | null {
  pattern.lastIndex = at
  return pattern.exec(source)
}

const valid = (column: number, row: number) => column <= MAX_COLUMN && row <= MAX_ROW

function pointsAt(source: string, at: number): { length: number; start: Point; end: Point | null } | null {
  const cells = matchAt(CELLS, source, at)
  if (cells) {
    const point = (from: number): Point => ({ columnFixed: cells[from] === '$', column: columnNumber(cells[from + 1] ?? ''), rowFixed: cells[from + 2] === '$', row: Number(cells[from + 3]) })
    const start = point(1)
    const end = cells[6] === undefined ? null : point(5)
    if (valid(start.column ?? 0, start.row ?? 0) && (!end || valid(end.column ?? 0, end.row ?? 0))) return { length: cells[0].length, start, end }
  }
  const columns = matchAt(COLUMNS, source, at)
  if (columns) {
    const point = (from: number): Point => ({ columnFixed: columns[from] === '$', column: columnNumber(columns[from + 1] ?? ''), rowFixed: false, row: null })
    const [start, end] = [point(1), point(3)]
    if (valid(start.column ?? 0, 1) && valid(end.column ?? 0, 1)) return { length: columns[0].length, start, end }
  }
  const rows = matchAt(ROWS, source, at)
  if (rows) {
    const point = (from: number): Point => ({ columnFixed: false, column: null, rowFixed: rows[from] === '$', row: Number(rows[from + 1]) })
    const [start, end] = [point(1), point(3)]
    if (valid(1, start.row ?? 0) && valid(1, end.row ?? 0)) return { length: rows[0].length, start, end }
  }
  return null
}

/** Até onde vão os colchetes de uma tabela; dentro deles, o apóstrofo tira o sentido do próximo caractere. */
function bracketsEnd(source: string, at: number): number {
  let depth = 0
  for (let index = at; index < source.length; index += 1) {
    const char = source[index]
    if (char === "'") index += 1
    else if (char === '[') depth += 1
    else if (char === ']') {
      depth -= 1
      if (depth === 0) return index + 1
    }
  }
  return source.length
}

function sheetOf(name: string): Pick<Reference, 'sheet' | 'lastSheet' | 'external'> {
  // 'C:\pasta\[arquivo.xlsx]Aba' ou [1]Aba: de outro arquivo.
  const book = /^(.*\[[^\]]*\])(.*)$/.exec(name)
  const own = book ? (book[2] ?? '') : name
  const [first = '', last] = own.split(':')
  return { sheet: first, lastSheet: last ?? null, external: book !== null }
}

export function tokens(source: string): Token[] {
  const list: Token[] = []
  let at = 0
  const take = (token: Token) => {
    list.push(token)
    at += token.text.length
  }
  while (at < source.length) {
    const char = source[at] ?? ''
    if (char === '"') {
      take({ type: 'other', text: matchAt(TEXT, source, at)?.[0] ?? source.slice(at) })
      continue
    }
    if (char === '#') {
      const broken = matchAt(BROKEN, source, at)
      if (broken) take({ type: 'broken', text: broken[0] })
      else take({ type: 'other', text: matchAt(ERROR, source, at)?.[0] ?? char })
      continue
    }
    const quoted = char === "'" ? matchAt(QUOTED_PREFIX, source, at) : null
    const prefix = quoted ?? matchAt(PLAIN_PREFIX, source, at)
    if (prefix) {
      const from = at + prefix[0].length
      const sheet = sheetOf(quoted ? (prefix[1] ?? '').replaceAll("''", "'") : (prefix[1] ?? ''))
      const points = pointsAt(source, from)
      if (points) {
        take({ type: 'reference', text: prefix[0] + source.slice(from, from + points.length), reference: { prefix: prefix[0].slice(0, -1), ...sheet, start: points.start, end: points.end } })
        continue
      }
      const broken = matchAt(BROKEN, source, from)
      if (broken) take({ type: 'broken', text: prefix[0] + broken[0] })
      else take({ type: 'name', text: prefix[0] + (matchAt(WORD, source, from)?.[0] ?? '') })
      continue
    }
    const points = pointsAt(source, at)
    if (points) {
      take({ type: 'reference', text: source.slice(at, at + points.length), reference: { prefix: '', sheet: null, lastSheet: null, external: false, start: points.start, end: points.end } })
      continue
    }
    if (char === '[') {
      take({ type: 'table', text: source.slice(at, bracketsEnd(source, at)) })
      continue
    }
    const number = matchAt(NUMBER, source, at)
    if (number) {
      take({ type: 'other', text: number[0] })
      continue
    }
    const word = matchAt(WORD, source, at)
    if (word) {
      const end = at + word[0].length
      const next = source[end]
      if (next === '(') take({ type: 'function', text: word[0] })
      else if (next === '[') take({ type: 'table', text: source.slice(at, bracketsEnd(source, end)) })
      else take({ type: /^(?:TRUE|FALSE)$/i.test(word[0]) ? 'other' : 'name', text: word[0] })
      continue
    }
    take({ type: 'other', text: char })
  }
  return list
}

function pointText({ row, column, rowFixed, columnFixed }: Point): string {
  return `${column === null ? '' : `${columnFixed ? '$' : ''}${columnLetters(column)}`}${row === null ? '' : `${rowFixed ? '$' : ''}${row}`}`
}

export function referenceText({ prefix, start, end }: Pick<Reference, 'prefix' | 'start' | 'end'>): string {
  return `${prefix && `${prefix}!`}${pointText(start)}${end ? `:${pointText(end)}` : ''}`
}

/** Troca os endereços de uma fórmula; `null` deixa o endereço como está. */
export const mapReferences = (source: string, change: (reference: Reference) => string | null): string =>
  tokens(source)
    .map((token) => (token.type === 'reference' ? (change(token.reference) ?? token.text) : token.text))
    .join('')

const wrapped = (value: number, max: number) => ((((value - 1) % max) + max) % max) + 1

export function movePoint(point: Point, rows: number, columns: number): Point {
  return {
    ...point,
    row: point.row === null || point.rowFixed ? point.row : wrapped(point.row + rows, MAX_ROW),
    column: point.column === null || point.columnFixed ? point.column : wrapped(point.column + columns, MAX_COLUMN),
  }
}

/** A fórmula como ficaria copiada para outra célula: só o que não tem "$" anda. É assim que as fórmulas compartilhadas se abrem. */
export const moveFormula = (source: string, rows: number, columns: number): string =>
  rows === 0 && columns === 0 ? source : mapReferences(source, ({ prefix, start, end }) => referenceText({ prefix, start: movePoint(start, rows, columns), end: end && movePoint(end, rows, columns) }))

/** Nome de aba como a fórmula o escreve: entre aspas quando tem espaço, sinal ou parece um endereço. */
export function sheetPrefix(name: string): string {
  return /^[\p{L}_][\p{L}\p{N}_.]*$/u.test(name) && !/^[A-Z]{1,3}\d+$/i.test(name) && !/^R\d*C?\d*$/i.test(name) && !/^(?:TRUE|FALSE)$/i.test(name) ? name : `'${name.replaceAll("'", "''")}'`
}
