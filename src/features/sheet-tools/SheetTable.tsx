import type { ReactNode } from 'react'
import { cx } from '../../components/ui/cx'

export interface SheetTableRow {
  id: string
  /** O que vem antes das colunas (escolher a linha, o número dela). */
  lead?: ReactNode
  cells: readonly string[]
  muted?: boolean
}

interface SheetTableProps {
  /** O que a tabela mostra, para quem usa leitor de tela. */
  label: string
  leadTitle?: string
  columns: ReadonlyArray<{ id: string; title: string; strong?: boolean }>
  rows: readonly SheetTableRow[]
}

const CELL = 'max-w-52 truncate border-b border-border px-3 py-2 text-left whitespace-nowrap'

/** Uma parte de uma planilha: rola para o lado sem empurrar a página, também pelo teclado. */
export function SheetTable({ label, leadTitle, columns, rows }: SheetTableProps) {
  return (
    // Área que rola precisa receber o foco: sem isso, quem usa o teclado não chega às últimas colunas.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div role="region" aria-label={label} tabIndex={0} className="max-w-full overflow-x-auto rounded-lg border border-border bg-bg">
      <table className="w-full border-collapse text-sm tabular-nums">
        <thead className="bg-surface-2 text-fg-muted">
          <tr>
            {leadTitle !== undefined && (
              <th scope="col" className={cx(CELL, 'font-medium')}>
                {leadTitle}
              </th>
            )}
            {columns.map((column) => (
              <th key={column.id} scope="col" title={column.title} className={cx(CELL, column.strong === false ? 'font-normal text-fg-subtle' : 'font-semibold text-fg')}>
                {column.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr:last-child>*]:border-b-0">
          {rows.map((row) => (
            <tr key={row.id} className={row.muted ? 'text-fg-subtle' : 'text-fg'}>
              {row.lead !== undefined && <td className={cx(CELL, 'max-w-none')}>{row.lead}</td>}
              {columns.map((column, index) => (
                <td key={column.id} title={row.cells[index]} className={cx(CELL, row.muted && 'line-through decoration-fg-subtle/60')}>
                  {row.cells[index]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
