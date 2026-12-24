import { useId, type CSSProperties, type ReactNode } from 'react'
import { categoryInfo, type Category } from '../../app/tool-catalog'
import { pageSections, type ToolSection } from '../../app/tool-sections'
import { Container } from '../../components/layout/Container'
import { ToolGrid } from '../../components/tool/ToolGrid'
import { ToolPairs } from '../../components/tool/ToolPairs'
import { ToolTiles } from '../../components/tool/ToolTiles'
import { cx } from '../../components/ui/cx'
import { riseIndex } from '../../components/ui/rise-index'
import { CategoryScene } from './CategoryScene'

/** Um grupo de ferramentas num painel de vidro, só com o ícone e o nome de cada uma. */
function PanelSection({ section, index, columns, className }: { section: ToolSection; index: number; columns?: string; className?: string }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={cx('tone-panel rise-in grid content-start gap-2 px-2 pt-4.5 pb-2.5 [--panel-r:28px] xl:px-3.5 xl:pt-5 xl:pb-3.5', className)} style={riseIndex(index)}>
      <h2 id={id} className="px-2 text-section text-fg xl:px-2.5">
        {section.title}
      </h2>
      {section.groups ? <ToolPairs groups={section.groups} /> : <ToolTiles tools={section.tools} labelledBy={id} className={columns} />}
    </section>
  )
}

/** PDF e documentos ("Três colunas"): Principais, PDF e, à direita, Converter PDF com Planilhas embaixo. */
function DocumentSections({ sections }: { sections: readonly ToolSection[] }) {
  const onSide = (section: ToolSection) => section.groups !== undefined || section.id === 'planilhas'
  const columns = sections.filter((section) => !onSide(section))
  const [side, below] = [sections.filter((section) => section.groups), sections.filter((section) => onSide(section) && !section.groups)]
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.72fr)] xl:gap-3.5">
      {columns.map((section, index) => (
        <PanelSection key={section.id} section={section} index={index + 1} />
      ))}
      <div className="grid gap-3 sm:max-lg:col-span-2 lg:grid-rows-[1fr_auto] xl:gap-3.5">
        {[...side, ...below].map((section, index) => (
          <PanelSection key={section.id} section={section} index={columns.length + index + 1} columns="grid-cols-2" />
        ))}
      </div>
    </div>
  )
}

/** Utilitários ("Seis iguais"): os dois grupos lado a lado, com os cartões todos do mesmo tamanho. */
function UtilitySections({ sections }: { sections: readonly ToolSection[] }) {
  const baseId = useId()
  return (
    <div className="grid gap-x-3 gap-y-7 lg:grid-cols-3">
      {sections.map((section, index) => {
        const id = `${baseId}-${section.id}`
        const wide = section.tools.length > 2
        return (
          <section key={section.id} aria-labelledby={id} className={cx('rise-in grid grid-rows-[auto_1fr] gap-3.5', wide && 'lg:col-span-2')} style={riseIndex(index + 1)}>
            <h2 id={id} className="text-section text-fg">
              {section.title}
            </h2>
            <ToolGrid tools={section.tools} labelledBy={id} tall columns={wide ? 'auto-rows-fr sm:grid-cols-2' : 'auto-rows-fr sm:max-lg:grid-cols-2'} />
          </section>
        )
      })}
    </div>
  )
}

/** Imagens, Vídeos e Áudio: todas em cartões iguais. O título do grupo é só para o leitor de tela. */
function CardSections({ sections }: { sections: readonly ToolSection[] }) {
  const id = useId()
  const tools = sections.flatMap((section) => section.tools)
  return (
    <section aria-labelledby={id} className="rise-in" style={riseIndex(1)}>
      <h2 id={id} className="sr-only">
        {sections[0]?.title}
      </h2>
      <ToolGrid tools={tools} labelledBy={id} columns={tools.length === 4 ? 'sm:grid-cols-2 xl:grid-cols-4' : undefined} />
    </section>
  )
}

interface DesktopCategoryProps {
  category: Category
  /** Os formatos que a página abre. */
  formats: string | undefined
  alert: ReactNode
  openButton: ReactNode
}

/**
 * Página de uma categoria no computador e no tablet ("Cena própria", escolhida pelo usuário entre cinco em 24/12/2026):
 * sobre a luz da categoria, um painel com o nome, o botão de abrir e o desenho dela; embaixo, as ferramentas, com a
 * estrutura que cabe a cada uma.
 */
export function DesktopCategory({ category, formats, alert, openButton }: DesktopCategoryProps) {
  const info = categoryInfo(category)
  const sections = pageSections(category)
  const Sections = category === 'document' ? DocumentSections : category === 'utility' ? UtilitySections : CardSections

  return (
    <div
      data-tone={category}
      className="ambient-stage desk-stage"
      style={{ '--stage-start': `var(--bar-${category}-start)`, '--stage-end': `var(--bar-${category}-end)` } as CSSProperties}
    >
      <div aria-hidden="true" className="ambient" />
      <Container className="grid gap-7 pt-3 pb-18 md:pt-5">
        <header className="tone-panel rise-in group grid items-center gap-x-6 gap-y-5 px-5 py-6 [--panel-r:36px] md:grid-cols-[minmax(0,1fr)_minmax(0,17rem)] md:px-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,21.25rem)] lg:py-5.5 xl:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] xl:gap-x-10 xl:px-10 xl:py-6">
          <div className="grid gap-2.5">
            <h1 className="text-hero text-fg">{info.title}</h1>
            <p className="max-w-text text-body text-fg-muted">
              {info.description} {formats}
            </p>
            {openButton && (
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4.5 gap-y-2.5">
                {openButton}
                {/* Arrastar é do computador: na tela de toque, a frase não ajudaria. */}
                <p className="text-secondary text-fg-muted pointer-coarse:hidden">ou solte um arquivo na tela</p>
              </div>
            )}
          </div>
          <CategoryScene category={category} className="scene max-md:hidden" />
          {alert}
        </header>
        <Sections sections={sections} />
      </Container>
    </div>
  )
}
