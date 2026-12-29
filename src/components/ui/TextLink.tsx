import type { ReactNode } from 'react'

/** Link, no meio de um texto, para um site de fora: abre em outra aba, para a pessoa não perder a tela em que está. */
export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-4 transition-colors hover:text-fg">
      {children}
      <span className="sr-only"> (abre em outra aba)</span>
    </a>
  )
}
