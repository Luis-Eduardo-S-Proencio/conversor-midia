/** O que acontece com os endereços quando linhas inteiras saem e as de baixo sobem, como no Excel. */
import { MAX_ROW, type Area } from './refs'

export class RemovedRows {
  private readonly rows: readonly number[]
  private readonly gone: ReadonlySet<number>

  constructor(rows: Iterable<number>) {
    this.gone = new Set(rows)
    this.rows = [...this.gone].toSorted((a, b) => a - b)
  }

  get size(): number {
    return this.rows.length
  }

  has(row: number): boolean {
    return this.gone.has(row)
  }

  /** Quantas saíram acima desta linha. */
  private before(row: number): number {
    let low = 0
    let high = this.rows.length
    while (low < high) {
      const middle = (low + high) >> 1
      if ((this.rows[middle] ?? 0) < row) low = middle + 1
      else high = middle
    }
    return low
  }

  /** O número novo de uma linha; para uma que saiu, o da primeira que ficou depois dela. */
  after(row: number): number {
    return row - this.before(row)
  }

  /** Alguma linha deste intervalo saiu. */
  touches(top: number, bottom: number): boolean {
    return this.before(bottom + 1) > this.before(top)
  }

  /** O intervalo encolhe com as linhas que saem dele; `null` quando saem todas. A última linha da planilha continua sendo a última. */
  span(top: number, bottom: number): [top: number, bottom: number] | null {
    const start = this.after(top)
    const end = bottom >= MAX_ROW ? MAX_ROW : bottom - this.before(bottom + 1)
    return end < start ? null : [start, end]
  }

  area({ top, left, bottom, right }: Area): Area | null {
    const rows = this.span(top, bottom)
    return rows && { top: rows[0], left, bottom: rows[1], right }
  }
}
