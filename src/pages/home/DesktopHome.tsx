import { ArrowRight, Plus } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { CATEGORIES, FEATURED_TOOLS, toneOf, type ToolEntry } from '../../app/tool-catalog'
import { homeOf, toolsOnPage } from '../../app/tool-sections'
import { Container } from '../../components/layout/Container'
import { CATEGORY_ICONS } from '../../components/layout/nav-items'
import { TransitionLink } from '../../components/layout/TransitionLink'
import { FilePickerButton } from '../../components/tool/FilePickerButton'
import { ToolGrid } from '../../components/tool/ToolGrid'
import { ToolSearch } from '../../components/tool/ToolSearch'
import { ToolTiles } from '../../components/tool/ToolTiles'
import { pasteShortcut } from '../../components/tool/usePasteFiles'
import { Icon } from '../../components/ui/Icon'
import { riseIndex } from '../../components/ui/rise-index'
import { ToolIcon } from '../../components/ui/ToolIcon'
import { OPEN_ACCEPT } from '../../features/open/accept'
import { DropPanel } from './DropPanel'

/** Quantas entram em "Suas ferramentas": uma linha no computador. */
const PERSONAL = 6

function Section({ title, index, children }: { title: string; index: number; children: (titleId: string) => ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="rise-in grid content-start gap-3" style={riseIndex(index)}>
      <h2 id={id} className="text-section text-fg">
        {title}
      </h2>
      {children(id)}
    </section>
  )
}

/** Categorias: o ícone na cor dela, o nome, o que há nela, quantas ferramentas a página mostra e a seta. */
function CategoryCards({ labelledBy }: { labelledBy: string }) {
  return (
    <ul aria-labelledby={labelledBy} className="grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-5">
      {CATEGORIES.map((category, index) => {
        const count = toolsOnPage(category.id).length
        return (
          <li key={category.id} className="rise-in min-w-0 sm:max-lg:last:odd:col-span-2" style={riseIndex(index)}>
            <TransitionLink
              to={category.to}
              direction="tab"
              data-tone={category.id}
              className="card-tone group flex h-full items-center gap-4 rounded-xl px-4 py-3.5 lg:flex-col lg:items-start lg:gap-6 lg:p-5"
            >
              <ToolIcon icon={CATEGORY_ICONS[category.id]} tone={category.id} size="xl" />
              <span className="grid min-w-0 flex-1 content-start gap-0.5 lg:gap-1">
                <span className="text-label font-semibold text-fg">{category.title}</span>
                <span className="text-secondary text-fg-muted">{category.summary}</span>
                {/* Estreito, a conta fica sob o resumo, que assim tem a linha toda; largo, no pé do cartão. */}
                <span className="text-caption text-fg-subtle tabular-nums lg:hidden">{`${count} ferramentas`}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-caption text-fg-subtle lg:w-full lg:justify-between lg:border-t lg:border-border lg:pt-3">
                <span className="tabular-nums max-lg:hidden">{`${count} ferramentas`}</span>
                <Icon icon={ArrowRight} size="sm" className="nudge-arrow" />
              </span>
            </TransitionLink>
          </li>
        )
      })}
    </ul>
  )
}

/** Um editor em destaque: cartão grande com os grupos dele (os mesmos das abas do editor). */
function EditorSpotlight({ tool, index }: { tool: ToolEntry; index: number }) {
  const panels = homeOf(tool).panels ?? []
  return (
    <li className="rise-in min-w-0" style={riseIndex(index)}>
      <TransitionLink to={tool.to} data-tone={toneOf(tool)} className="card-tone group grid h-full content-between gap-6 overflow-hidden rounded-xl p-5 md:p-6">
        <span aria-hidden="true" className="spotlight-glow" />
        <span className="flex items-start gap-4">
          <ToolIcon icon={tool.icon} tone={toneOf(tool)} size="xl" />
          <span className="grid min-w-0 flex-1 gap-1">
            <span className="text-section text-fg md:text-xl md:leading-tight">{tool.title}</span>
            <span className="text-secondary text-fg-muted">{tool.description}</span>
          </span>
        </span>
        {/* Os grupos repetem o que o editor faz: decorativos para o leitor de tela, que já ouviu a descrição. */}
        <span aria-hidden="true" className="flex flex-wrap gap-1.5">
          {panels.map((panel) => (
            <span key={panel.id} className="rounded-full border border-border bg-surface-2 px-2.5 py-1 text-caption text-fg-muted transition-colors duration-(--dur-2) group-hover:border-border-strong">
              {panel.title}
            </span>
          ))}
        </span>
        <span className="flex items-center gap-1.5 text-secondary font-semibold text-tone">
          Abrir o editor
          <Icon icon={ArrowRight} size="sm" className="nudge-arrow" />
        </span>
      </TransitionLink>
    </li>
  )
}

interface DesktopHomeProps {
  /** As ferramentas da pessoa neste aparelho, as mais abertas primeiro. */
  personal: readonly ToolEntry[]
  alert: ReactNode
  onFiles: (files: File[]) => void
  dragging: boolean
}

/**
 * Início do computador e do tablet (o do redesenho v3, que o usuário pediu de volta em 14/12/2026), também com a
 * janela estreita: título, pesquisa e abrir um arquivo, com a área de soltar ao lado a partir de 1024 px; as
 * ferramentas da pessoa, as categorias e os destaques.
 */
export function DesktopHome({ personal, alert, onFiles, dragging }: DesktopHomeProps) {
  const mine = personal.slice(0, PERSONAL)
  const [editorA, editorB, ...featured] = FEATURED_TOOLS
  const spotlight = [editorA, editorB].filter((tool) => tool !== undefined)

  return (
    <Container className="grid gap-10 pt-4 pb-16 md:pt-10 lg:gap-14 lg:pt-14">
      <section aria-labelledby="home-title" className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-center lg:gap-14">
        <div className="grid content-center gap-6">
          <div className="rise-in grid gap-2">
            <h1 id="home-title" className="text-display text-fg">
              Todas as ferramentas para seus arquivos
            </h1>
            <p className="text-body text-fg-muted">Imagens, vídeos, PDF e áudio. Tudo é feito no seu aparelho: nada é enviado.</p>
          </div>
          {alert}
          <div className="rise-in grid gap-4" style={riseIndex(1)}>
            <ToolSearch shortcut />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <FilePickerButton variant="primary" size="lg" icon={Plus} accept={OPEN_ACCEPT} onFiles={onFiles} className="max-sm:w-full">
                Abrir arquivo
              </FilePickerButton>
              <p className="text-secondary text-fg-subtle max-lg:hidden">{`ou cole com ${pasteShortcut()}`}</p>
            </div>
          </div>
        </div>
        <DropPanel onFiles={onFiles} dragging={dragging} className="rise-in max-lg:hidden" />
      </section>

      {mine.length > 0 && (
        <Section title="Suas ferramentas" index={2}>
          {(id) => <ToolTiles tools={mine} labelledBy={id} />}
        </Section>
      )}
      <Section title="Categorias" index={3}>
        {(id) => <CategoryCards labelledBy={id} />}
      </Section>
      <Section title="Em destaque" index={4}>
        {(id) => (
          <div className="grid gap-3">
            <ul aria-labelledby={id} className="grid gap-3 md:grid-cols-2">
              {spotlight.map((tool, index) => (
                <EditorSpotlight key={tool.id} tool={tool} index={index} />
              ))}
            </ul>
            <ToolGrid tools={featured} label="Mais ferramentas em destaque" />
          </div>
        )}
      </Section>
    </Container>
  )
}
