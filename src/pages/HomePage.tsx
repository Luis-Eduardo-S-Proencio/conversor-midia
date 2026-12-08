import { ArrowRight, Lock, Plus, UserRoundX, Zap, type LucideIcon } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useUsedTools } from '../app/recent-tools'
import { CATEGORIES, FEATURED_TOOLS, type ToolEntry } from '../app/tool-catalog'
import { homeOf, toolsOnPage } from '../app/tool-sections'
import { Container } from '../components/layout/Container'
import { CATEGORY_ICONS } from '../components/layout/nav-items'
import { TransitionLink } from '../components/layout/TransitionLink'
import { FilePickerButton } from '../components/tool/FilePickerButton'
import { PageDropOverlay } from '../components/tool/PageDropOverlay'
import { ToolGrid } from '../components/tool/ToolGrid'
import { ToolSearch } from '../components/tool/ToolSearch'
import { ToolTiles } from '../components/tool/ToolTiles'
import { usePageFileDrop } from '../components/tool/usePageFileDrop'
import { pasteShortcut, usePasteFiles } from '../components/tool/usePasteFiles'
import { Alert } from '../components/ui/Alert'
import { Icon } from '../components/ui/Icon'
import { riseIndex } from '../components/ui/rise-index'
import { ToolIcon } from '../components/ui/ToolIcon'
import { OPEN_ACCEPT } from '../features/open/accept'
import { FileActionSheet } from '../features/open/FileActionSheet'
import { useOpenMedia } from '../features/open/useOpenMedia'
import { DropPanel } from './home/DropPanel'

/** Quantas entram em "Suas ferramentas": uma linha no computador. */
const PERSONAL = 6

/** O que o site promete e cumpre em todas as ferramentas: nada é enviado, sem conta, sem fila. */
const PROMISES: readonly { icon: LucideIcon; text: string }[] = [
  { icon: Lock, text: 'Seus arquivos não saem do aparelho' },
  { icon: UserRoundX, text: 'Grátis e sem cadastro' },
  { icon: Zap, text: 'Sem envio e sem fila' },
]

function Section({ title, description, index, children }: { title: string; description?: string; index: number; children: (titleId: string) => ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="rise-in grid content-start gap-4" style={riseIndex(index)}>
      <div className="grid gap-1">
        <h2 id={id} className="text-section text-fg">
          {title}
        </h2>
        {description && <p className="text-secondary text-fg-muted">{description}</p>}
      </div>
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
      <TransitionLink to={tool.to} data-tone={tool.media} className="card-tone group grid h-full content-between gap-6 overflow-hidden rounded-xl p-5 md:p-6">
        <span aria-hidden="true" className="spotlight-glow" />
        <span className="flex items-start gap-4">
          <ToolIcon icon={tool.icon} tone={tool.media} size="xl" />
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
        <span className="flex items-center gap-1.5 text-secondary font-semibold text-accent">
          Abrir o editor
          <Icon icon={ArrowRight} size="sm" className="nudge-arrow" />
        </span>
      </TransitionLink>
    </li>
  )
}

/**
 * Início: apresentação curta, pesquisa e abrir um arquivo (que leva a "O que fazer com este arquivo?"), as
 * ferramentas da própria pessoa neste aparelho, as categorias e os destaques. Soltar e colar valem em qualquer
 * ponto da página.
 */
export function HomePage() {
  const { opened, error, open, close } = useOpenMedia()
  const dragging = usePageFileDrop(open, true)
  usePasteFiles(open, true)
  const { recent, frequent } = useUsedTools()
  // As que a pessoa mais abre, depois as últimas: tudo deste aparelho, nada inventado.
  const personal = [...new Set([...frequent, ...recent])].slice(0, PERSONAL)
  const [editorA, editorB, ...featured] = FEATURED_TOOLS
  const spotlight = [editorA, editorB].filter((tool) => tool !== undefined)

  return (
    <>
      <title>Media Tools · Ferramentas para imagens, vídeos, PDF e áudio</title>
      <div className="relative isolate">
        <div aria-hidden="true" className="stage-light" />
        <Container className="grid gap-12 pt-6 pb-16 md:pt-12 lg:gap-16 lg:pt-16">
          <section aria-labelledby="home-title" className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-center lg:gap-14">
            <div className="grid content-center gap-7">
              <div className="rise-in grid gap-4">
                <h1 id="home-title" className="text-hero text-fg">
                  {/* Uma frase por linha; os espaços entre elas ficam para o nome lido pelo leitor de tela. */}
                  <span className="block">Seus arquivos.</span> <span className="block">Suas ferramentas.</span> <span className="block text-fg-muted">Tudo em um só lugar.</span>
                </h1>
                <p className="max-w-[46ch] text-body text-fg-muted md:text-lg md:leading-relaxed">Edite, converta e transforme seus arquivos com ferramentas rápidas, gratuitas e seguras.</p>
              </div>
              {error && (
                <Alert variant="error" title="Não deu para abrir">
                  {error}
                </Alert>
              )}
              <div className="rise-in grid gap-4" style={riseIndex(1)}>
                <ToolSearch shortcut />
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <FilePickerButton variant="primary" size="lg" icon={Plus} accept={OPEN_ACCEPT} onFiles={open} className="max-sm:w-full">
                    Abrir arquivo
                  </FilePickerButton>
                  <p className="text-secondary text-fg-subtle max-lg:hidden">{`ou cole com ${pasteShortcut()}`}</p>
                </div>
              </div>
              <ul aria-label="Como funciona" className="rise-in flex flex-wrap gap-x-5 gap-y-2" style={riseIndex(2)}>
                {PROMISES.map(({ icon, text }) => (
                  <li key={text} className="flex items-center gap-2 text-secondary text-fg-muted">
                    <Icon icon={icon} size="sm" className="text-fg-subtle" />
                    {text}
                  </li>
                ))}
              </ul>
            </div>
            <DropPanel onFiles={open} dragging={dragging} className="rise-in max-lg:hidden" />
          </section>

          {personal.length > 0 && (
            <Section title="Suas ferramentas" description="As que você mais usa e as últimas abertas neste aparelho." index={2}>
              {(id) => <ToolTiles tools={personal} labelledBy={id} />}
            </Section>
          )}
          <Section title="Categorias" description="Escolha pelo tipo de arquivo." index={3}>
            {(id) => <CategoryCards labelledBy={id} />}
          </Section>
          <Section title="Em destaque" description="Os editores completos e as ferramentas mais práticas para começar." index={4}>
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
      </div>

      <FileActionSheet opened={opened} onClose={close} onChooseAnother={open} />
      <PageDropOverlay active={dragging} />
    </>
  )
}
