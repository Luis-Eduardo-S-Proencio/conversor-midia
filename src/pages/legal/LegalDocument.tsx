import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { Container } from '../../components/layout/Container'
import { TopAppBar } from '../../components/layout/TopAppBar'
import { cx } from '../../components/ui/cx'

export interface LegalSection {
  /** Âncora da seção (vai no endereço: /termos#contato). */
  id: string
  title: string
  content: ReactNode
}

interface LegalDocumentProps {
  title: string
  /** Data da última atualização, por extenso ("26 de novembro de 2026"); as Licenças não têm. */
  updated?: string
  summary: ReactNode
  sections: readonly LegalSection[]
  /**
   * Parágrafos numerados como cláusulas (1.1, 1.2) e listas como alíneas (a, b, c): o formato dos Termos e da
   * Privacidade. As Licenças, que só listam bibliotecas, ficam sem.
   */
  clauses?: boolean
}

/**
 * A seção que está sendo lida: a última cujo título já passou de um quarto da tela. No fim da página, a última
 * seção, que pode ser curta demais para chegar lá.
 */
function useCurrentSection(ids: readonly string[]): string | undefined {
  const [current, setCurrent] = useState<string>()
  useEffect(() => {
    let frame = 0
    function update() {
      frame = 0
      const line = window.innerHeight / 4
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
      let reading = ids[0]
      for (const id of ids) {
        const top = document.getElementById(id)?.getBoundingClientRect().top
        if (top !== undefined && top <= line) reading = id
      }
      setCurrent(atEnd ? ids.at(-1) : reading)
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [ids])
  return current
}

/**
 * Documento legal (Termos de uso, Política de privacidade, Licenças de código aberto), só texto: título, data,
 * resumo, sumário e as seções numeradas, com as cláusulas numeradas por dentro. No computador, o sumário fica
 * numa coluna à esquerda, preso enquanto o texto rola, com a seção em leitura marcada; no celular, logo depois do
 * resumo. O h1 é o título da barra superior; o título grande repete o nome só para quem vê a tela.
 */
export function LegalDocument({ title, updated, summary, sections, clauses = true }: LegalDocumentProps) {
  const tocId = useId()
  const ids = useMemo(() => sections.map((section) => section.id), [sections])
  const current = useCurrentSection(ids)

  return (
    <>
      <title>{`${title} · Media Tools`}</title>
      <TopAppBar title={title} backTo="/" />
      <Container className="pt-6 pb-24 md:pt-12">
        <div className="grid gap-y-10 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-x-16 lg:[grid-template-areas:'toc_head'_'toc_body'] xl:grid-cols-[16rem_minmax(0,1fr)] xl:gap-x-20">
          <header className="grid max-w-text gap-4 border-b border-border pb-8 lg:[grid-area:head]">
            <p aria-hidden="true" className="text-title text-fg">
              {title}
            </p>
            {updated && <p className="text-secondary text-fg-subtle">{`Última atualização: ${updated}`}</p>}
            <div className="text-body leading-7 text-fg-muted">{summary}</div>
          </header>

          <nav aria-labelledby={tocId} className="lg:[grid-area:toc]">
            <div className="lg:sticky lg:top-[calc(var(--header-h)+2.5rem)]">
              <h2 id={tocId} className="text-label font-semibold text-fg">
                Sumário
              </h2>
              <ol className="mt-3 grid border-l border-border md:grid-cols-2 md:gap-x-8 lg:grid-cols-1">
                {sections.map((section, index) => (
                  <li key={section.id} className="flex">
                    <a
                      href={`#${section.id}`}
                      aria-current={current === section.id ? 'true' : undefined}
                      className={cx(
                        '-ml-px flex min-h-11 flex-1 items-baseline gap-3 border-l border-transparent py-2.5 pl-4 text-secondary text-fg-muted transition-colors duration-(--dur-2) hover:text-fg',
                        'aria-[current=true]:border-fg aria-[current=true]:font-medium aria-[current=true]:text-fg',
                      )}
                    >
                      <span className="w-5 shrink-0 text-fg-subtle tabular-nums">{`${index + 1}.`}</span>
                      {section.title}
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          </nav>

          <article className={cx('grid max-w-text gap-12 lg:[grid-area:body]', clauses && 'legal-clauses')}>
            {sections.map((section, index) => (
              <section key={section.id} id={section.id} tabIndex={-1} aria-labelledby={`${section.id}-titulo`} className="grid scroll-mt-24 gap-4 focus:outline-none">
                <h2 id={`${section.id}-titulo`} className="flex items-baseline gap-2 text-section text-fg sm:gap-3">
                  <span className="shrink-0 text-fg-subtle tabular-nums sm:w-8">{`${index + 1}.`}</span>
                  {section.title}
                </h2>
                <div className="legal-body grid gap-4 text-body leading-7 text-fg-muted">{section.content}</div>
              </section>
            ))}
            {updated && <p className="border-t border-border pt-6 text-secondary text-fg-subtle">{`${title} do Media Tools, versão de ${updated}.`}</p>}
          </article>
        </div>
      </Container>
    </>
  )
}

/** Lista dentro de uma seção (alíneas nos Termos e na Privacidade). */
export function LegalList({ children }: { children: ReactNode }) {
  return <ul className="legal-list grid list-disc gap-2.5 pl-5 marker:text-fg-subtle">{children}</ul>
}

/** Destaque dentro do texto (o que mais importa numa frase). */
export function Strong({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-fg">{children}</strong>
}

export const LEGAL_LINK = 'text-accent underline underline-offset-4 transition-colors hover:text-fg'

/** Canal de contato do responsável pelo site, o mesmo nos dois documentos. */
export const LEGAL_CONTACT = 'luis.eduardo.proencio@gmail.com'

/** Data da versão atual de cada documento. */
export const TERMS_UPDATED = '11 de dezembro de 2026'
export const PRIVACY_UPDATED = '15 de dezembro de 2026'

export function ContactLink() {
  return (
    <a href={`mailto:${LEGAL_CONTACT}`} className={LEGAL_LINK}>
      {LEGAL_CONTACT}
    </a>
  )
}
