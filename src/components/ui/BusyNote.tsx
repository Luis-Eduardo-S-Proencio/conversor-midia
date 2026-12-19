import type { ReactNode } from 'react'
import { cx } from './cx'
import { Shutter } from './Shutter'

interface BusyNoteProps {
  /** "Abrindo a prévia…". */
  children: ReactNode
  className?: string
}

/**
 * Espera curta, no lugar onde o conteúdo vai aparecer: o obturador pequeno e uma frase. Só surge depois de um instante
 * (atraso em CSS, `delayed-in`): o que abre na hora não pisca.
 */
export function BusyNote({ children, className }: BusyNoteProps) {
  return (
    <p className={cx('delayed-in inline-flex items-center gap-2 text-secondary text-fg-muted', className)}>
      <Shutter className="size-4 text-accent" />
      <span className="min-w-0">{children}</span>
    </p>
  )
}
