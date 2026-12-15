import { Check, FileCheck2 } from 'lucide-react'
import type { Ref } from 'react'
import { Icon } from '../ui/Icon'

interface ResultHeadingProps {
  /** "PDF comprimido", "Imagem convertida". */
  title: string
  /** O nome do arquivo pronto, quando é um só. */
  fileName?: string
  /** O foco vai para cá ao terminar (onde estão os botões de baixar). */
  headingRef?: Ref<HTMLHeadingElement>
  /** Nível do título: h3 dentro de um painel que já tem o seu (o Exportar dos editores). */
  level?: 2 | 3
}

/**
 * O começo do cartão do resultado, igual em todas as ferramentas: o sinal de pronto num círculo verde suave, o título
 * e, embaixo, o nome do arquivo que vai ser baixado. Estado nunca só por cor: o ✓ e o texto dizem o mesmo.
 */
export function ResultHeading({ title, fileName, headingRef, level = 2 }: ResultHeadingProps) {
  const Heading = level === 3 ? 'h3' : 'h2'
  return (
    <div className="grid gap-2">
      <Heading ref={headingRef} tabIndex={-1} className="flex items-center gap-3 text-lg font-bold tracking-tight">
        <span aria-hidden="true" className="grid size-8 shrink-0 animate-pop place-items-center rounded-full bg-success-subtle text-success ring-1 ring-success/30 ring-inset">
          <Icon icon={Check} size="sm" />
        </span>
        {title}
      </Heading>
      {fileName && (
        <p className="flex min-w-0 items-center gap-1.5 text-caption font-normal text-fg-muted" title={fileName}>
          <Icon icon={FileCheck2} size="sm" className="shrink-0 text-fg-subtle" />
          <span className="truncate">{fileName}</span>
        </p>
      )}
    </div>
  )
}
