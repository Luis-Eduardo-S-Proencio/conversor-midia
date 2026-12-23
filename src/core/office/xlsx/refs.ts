/** Endereços de célula: "B5", "$A$1:$C$9", "A:A", "3:7". Linhas e colunas contam a partir de 1, como na planilha. */

export const MAX_ROW = 1_048_576
export const MAX_COLUMN = 16_384

/** 1 → "A", 27 → "AA". */
export function columnLetters(column: number): string {
  let name = ''
  for (let rest = column; rest > 0; rest = Math.floor((rest - 1) / 26)) name = String.fromCharCode(65 + ((rest - 1) % 26)) + name
  return name
}

export function columnNumber(letters: string): number {
  let column = 0
  for (let index = 0; index < letters.length; index += 1) column = column * 26 + (letters.charCodeAt(index) & 31)
  return column
}

export const cellAddress = (row: number, column: number): string => `${columnLetters(column)}${row}`

/** Retângulo de células. Uma coluna inteira vai da linha 1 à última; uma linha inteira, da coluna A à última. */
export interface Area {
  top: number
  left: number
  bottom: number
  right: number
}

const CELL = /^\$?([A-Z]{1,3})\$?(\d+)$/i

export function parseCell(text: string): { row: number; column: number } | null {
  const match = CELL.exec(text)
  return match ? { row: Number(match[2]), column: columnNumber(match[1] ?? '') } : null
}

export function parseArea(text: string): Area | null {
  const [from = '', to = from] = text.split(':')
  const start = parseCell(from)
  const end = parseCell(to)
  if (start && end) return { top: Math.min(start.row, end.row), left: Math.min(start.column, end.column), bottom: Math.max(start.row, end.row), right: Math.max(start.column, end.column) }
  const columns = /^\$?([A-Z]{1,3}):\$?([A-Z]{1,3})$/i.exec(text)
  if (columns) return { top: 1, left: columnNumber(columns[1] ?? ''), bottom: MAX_ROW, right: columnNumber(columns[2] ?? '') }
  const rows = /^\$?(\d+):\$?(\d+)$/.exec(text)
  return rows ? { top: Number(rows[1]), left: 1, bottom: Number(rows[2]), right: MAX_COLUMN } : null
}

export function areaText({ top, left, bottom, right }: Area): string {
  if (top === 1 && bottom === MAX_ROW) return `${columnLetters(left)}:${columnLetters(right)}`
  if (left === 1 && right === MAX_COLUMN) return `${top}:${bottom}`
  const start = cellAddress(top, left)
  return top === bottom && left === right ? start : `${start}:${cellAddress(bottom, right)}`
}

/** Várias áreas separadas por espaço, como em `sqref`. */
export const parseAreas = (text: string): Area[] => text.split(/\s+/).flatMap((item) => parseArea(item) ?? [])

export const areasText = (areas: readonly Area[]): string => areas.map(areaText).join(' ')

export const inside = ({ top, left, bottom, right }: Area, row: number, column: number): boolean => row >= top && row <= bottom && column >= left && column <= right
