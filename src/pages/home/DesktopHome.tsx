import { Plus } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { CATEGORIES, FEATURED_TOOLS, toneOf, type ToolEntry } from '../../app/tool-catalog'
import { homeOf, toolsOnPage } from '../../app/tool-sections'
import { Container } from '../../components/layout/Container'
import { CATEGORY_ICONS } from '../../components/layout/nav-items'
import { TransitionLink } from '../../components/layout/TransitionLink'
import { FilePickerButton } from '../../components/tool/FilePickerButton'
import { ToolSearch } from '../../components/tool/ToolSearch'
import { pasteShortcut } from '../../components/tool/usePasteFiles'
import { cx } from '../../components/ui/cx'
import { riseIndex } from '../../components/ui/rise-index'
import { ToolIcon } from '../../components/ui/ToolIcon'
import { OPEN_ACCEPT } from '../../features/open/accept'
import { FileFan } from './FileFan'

/** Quantas entram em "Suas ferramentas": uma linha no computador. */
const PERSONAL = 6

/** Um item dentro de um painel de vidro: sem moldura, só o fundo sob o ponteiro. */
const ROW = 'group flex h-full items-center gap-3 rounded-[20px] transition-colors duration-(--dur-2) hover:bg-(--ambient-tile)'

function Section({ title, index, hiddenTitle = false, children }: { title: string; index: number; hiddenTitle?: boolean; children: (titleId: string) => ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={cx('rise-in grid content-start', !hiddenTitle && 'gap-3.5')} style={riseIndex(index)}>
      <h2 id={id} className={hiddenTitle ? 'sr-only' : 'text-section text-fg'}>
        {title}
      </h2>
      {children(id)}
    </section>
  )
}

/** Categorias, logo abaixo do painel: o ícone na cor dela, o nome e quantas ferramentas a página mostra. */
function CategoryCards({ labelledBy }: { labelledBy: string }) {
  return (
    <ul aria-labelledby={labelledBy} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {CATEGORIES.map((category) => (
        <li key={category.id} className="min-w-0 sm:max-lg:last:odd:col-span-2">
          <TransitionLink to={category.to} direction="tab" data-tone={category.id} className="tone-panel panel-link group flex h-full items-center gap-3 p-3.5 [--panel-r:24px]">
            <ToolIcon icon={CATEGORY_ICONS[category.id]} tone={category.id} size="lg" />
            <span className="grid min-w-0 gap-0.5">
              <span className="text-[0.9375rem] leading-tight font-semibold text-fg">{category.title}</span>
              <span className="text-caption font-normal text-fg-muted tabular-nums">{`${toolsOnPage(category.id).length} ferramentas`}</span>
            </span>
          </TransitionLink>
        </li>
      ))}
    </ul>
  )
}

/** As ferramentas da pessoa, em uma linha só a partir de 1024 px. */
function PersonalTools({ tools, labelledBy }: { tools: readonly ToolEntry[]; labelledBy: string }) {
  return (
    <ul aria-labelledby={labelledBy} className="tone-panel grid grid-cols-2 p-2 sm:grid-cols-3 lg:grid-cols-6">
      {tools.map((tool) => (
        <li key={tool.id} className="min-w-0">
          <TransitionLink to={tool.to} data-tone={toneOf(tool)} className={cx(ROW, 'min-h-15 px-2 py-2 text-caption leading-tight font-semibold text-fg lg:max-xl:gap-2 lg:max-xl:px-1.5 xl:text-sm xl:leading-tight xl:font-medium')}>
            <ToolIcon icon={tool.icon} tone={toneOf(tool)} size="sm" />
            <span className="min-w-0">{tool.title}</span>
          </TransitionLink>
        </li>
      ))}
    </ul>
  )
}

/** Um editor em destaque: painel grande com os grupos dele (os mesmos das abas do editor). */
function EditorSpotlight({ tool }: { tool: ToolEntry }) {
  const panels = homeOf(tool).panels ?? []
  return (
    <li className="min-w-0">
      <TransitionLink to={tool.to} data-tone={toneOf(tool)} className="tone-panel panel-link group grid h-full content-between gap-6 p-5 md:min-h-48 md:p-6">
        <span className="flex items-center gap-4">
          <ToolIcon icon={tool.icon} tone={toneOf(tool)} size="xl" />
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="text-section text-fg md:text-xl md:leading-tight">{tool.title}</span>
            <span className="text-secondary text-fg-muted">{tool.description}</span>
          </span>
        </span>
        {/* Os grupos repetem o que o editor faz: decorativos para o leitor de tela, que já ouviu a descrição. */}
        <span aria-hidden="true" className="flex flex-wrap gap-1.5">
          {panels.map((panel) => (
            <span key={panel.id} className="rounded-full bg-(--ambient-tile) px-3 py-1.5 text-caption text-fg-muted">
              {panel.title}
            </span>
          ))}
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
 * Início do computador e do tablet, também com a janela estreita ("Palco central", escolhido pelo usuário entre cinco
 * em 23/12/2026, com a luz e o vidro do celular): um painel no meio com o leque de arquivos, o título e a pesquisa com
 * "Abrir arquivo" na mesma linha; embaixo, as categorias, as ferramentas da pessoa e os destaques.
 */
export function DesktopHome({ personal, alert, onFiles, dragging }: DesktopHomeProps) {
  const mine = personal.slice(0, PERSONAL)
  const [editorA, editorB, ...featured] = FEATURED_TOOLS
  const spotlight = [editorA, editorB].filter((tool) => tool !== undefined)

  return (
    <Container className="grid gap-8 pt-3 pb-18 md:pt-5">
      <section
        aria-labelledby="home-title"
        data-dragover={dragging || undefined}
        className="tone-panel rise-in group grid grid-cols-1 justify-items-center gap-6 px-4 pt-7 pb-8 text-center [--panel-r:36px] sm:px-10 lg:px-24"
      >
        <FileFan />
        <h1 id="home-title" className="text-hero text-balance text-fg">
          Todas as ferramentas para seus arquivos
        </h1>
        {alert && <div className="w-full max-w-180 text-left">{alert}</div>}
        <ToolSearch
          shortcut
          className="w-full max-w-180 text-left"
          action={
            <FilePickerButton variant="primary" size="lg" icon={Plus} accept={OPEN_ACCEPT} onFiles={onFiles} className="w-full rounded-full! sm:h-12.5!">
              Abrir arquivo
            </FilePickerButton>
          }
        />
        {/* Arrastar e colar são do computador: na tela de toque, a frase não ajudaria. */}
        <p className="text-secondary text-balance text-fg-muted pointer-coarse:hidden">{`Solte um arquivo em qualquer lugar da tela ou cole com ${pasteShortcut()}.`}</p>
      </section>

      <Section title="Categorias" index={1} hiddenTitle>
        {(id) => <CategoryCards labelledBy={id} />}
      </Section>
      {mine.length > 0 && (
        <Section title="Suas ferramentas" index={2}>
          {(id) => <PersonalTools tools={mine} labelledBy={id} />}
        </Section>
      )}
      <Section title="Em destaque" index={3}>
        {(id) => (
          <div className="grid gap-3">
            <ul aria-labelledby={id} className="grid gap-3 md:grid-cols-2">
              {spotlight.map((tool) => (
                <EditorSpotlight key={tool.id} tool={tool} />
              ))}
            </ul>
            <ul aria-label="Mais ferramentas em destaque" className="tone-panel grid p-2 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((tool) => (
                <li key={tool.id} className="min-w-0">
                  <TransitionLink to={tool.to} data-tone={toneOf(tool)} className={cx(ROW, 'p-3')}>
                    <ToolIcon icon={tool.icon} tone={toneOf(tool)} size="lg" />
                    <span className="grid min-w-0 gap-0.5">
                      <span className="text-[0.9375rem] leading-tight font-medium text-fg">{tool.title}</span>
                      <span className="text-caption font-normal text-fg-muted">{tool.description}</span>
                    </span>
                  </TransitionLink>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>
    </Container>
  )
}
