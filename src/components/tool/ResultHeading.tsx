import { FileCheck2 } from 'lucide-react'
import type { Ref } from 'react'
import { Icon } from '../ui/Icon'
import { Shutter } from '../ui/Shutter'

interface ResultHeadingProps {
  /** "PDF comprimido", "Imagem convertida". */
  title: string
  /** O nome do arquivo pronto, quando é um só. */
  fileName?: string
  /** No lugar do nome, os dados do resultado: "1,8 MB, 480 × 270, 5,0 s". */
  detail?: string
  /** O foco vai para cá ao terminar (onde estão os botões de baixar). */
  headingRef?: Ref<HTMLHeadingElement>
  /** Nível do título: h3 dentro de um painel que já tem o seu (o Exportar dos editores). */
  level?: 2 | 3
}

/**
 * O começo do cartão do resultado, igual em todas as ferramentas: o obturador do progresso termina de abrir e o sinal de
 * pronto é traçado no lugar dele (`done-mark`; com "reduzir movimento", só o sinal), num círculo verde suave; o título
 * e, embaixo, o nome do arquivo que vai ser baixado. Estado nunca só por cor: o ✓ e o texto dizem o mesmo.
 */
export function ResultHeading({ title, fileName, detail, headingRef, level = 2 }: ResultHeadingProps) {
  const Heading = level === 3 ? 'h3' : 'h2'
  return (
    <div className="grid gap-2">
      <Heading ref={headingRef} tabIndex={-1} className="flex items-center gap-3 text-lg font-bold tracking-tight">
        <span aria-hidden="true" className="done-mark relative grid size-9 shrink-0 place-items-center rounded-full bg-success-subtle text-success ring-1 ring-success/30 ring-inset">
          <Shutter className="absolute inset-0 size-full" />
          <svg data-check="" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" focusable="false">
            <path pathLength="1" d="M5 12.5 10 17.5 19 7.5" />
          </svg>
        </span>
        {title}
      </Heading>
      {detail && <p className="-mt-3.5 pl-12 text-sm text-fg-muted tabular-nums">{detail}</p>}
      {fileName && (
        <p className="flex min-w-0 items-center gap-1.5 text-caption font-normal text-fg-muted" title={fileName}>
          <Icon icon={FileCheck2} size="sm" className="shrink-0 text-fg-subtle" />
          <span className="truncate">{fileName}</span>
        </p>
      )}
    </div>
  )
}
