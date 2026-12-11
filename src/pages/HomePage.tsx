import { Plus } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useUsedTools } from '../app/recent-tools'
import { CATEGORIES, FEATURED_TOOLS } from '../app/tool-catalog'
import { toolsOnPage } from '../app/tool-sections'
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
import { riseIndex } from '../components/ui/rise-index'
import { ToolIcon } from '../components/ui/ToolIcon'
import { OPEN_ACCEPT } from '../features/open/accept'
import { FileActionSheet } from '../features/open/FileActionSheet'
import { useOpenMedia } from '../features/open/useOpenMedia'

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

/**
 * Categorias numa faixa compacta: o ícone na cor dela, o nome e quantas ferramentas a página mostra. Sem seta,
 * como os cartões de "Suas ferramentas": com ela, "PDF e documentos" não cabe numa linha nas cinco colunas.
 */
function CategoryStrip({ labelledBy }: { labelledBy: string }) {
  return (
    <ul aria-labelledby={labelledBy} className="grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-5">
      {CATEGORIES.map((category, index) => (
        <li key={category.id} className="rise-in min-w-0 sm:max-lg:last:col-span-2" style={riseIndex(index)}>
          <TransitionLink
            to={category.to}
            direction="tab"
            data-tone={category.id}
            className="card-tone group flex h-full min-h-14 items-center gap-3 rounded-lg px-3 py-2"
          >
            <ToolIcon icon={CATEGORY_ICONS[category.id]} tone={category.id} />
            <span className="grid min-w-0 flex-1">
              <span className="text-label font-semibold text-fg">{category.title}</span>
              <span className="text-caption text-fg-subtle tabular-nums">{`${toolsOnPage(category.id).length} ferramentas`}</span>
            </span>
          </TransitionLink>
        </li>
      ))}
    </ul>
  )
}

/**
 * Início: o nome do site, a pesquisa e "Abrir arquivo" (que leva a "O que fazer com este arquivo?") na mesma
 * linha, as ferramentas da própria pessoa neste aparelho, as categorias e os destaques. Sem frase de abertura
 * (pedido do usuário em 11/12/2026). Soltar e colar valem em qualquer ponto da página.
 */
export function HomePage() {
  const { opened, error, open, close } = useOpenMedia()
  const dragging = usePageFileDrop(open, true)
  usePasteFiles(open, true)
  const { recent, frequent } = useUsedTools()
  // As que a pessoa mais abre, depois as últimas: tudo deste aparelho, nada inventado.
  const personal = [...new Set([...frequent, ...recent])].slice(0, PERSONAL)

  return (
    <>
      <title>Media Tools · Ferramentas para imagens, vídeos, PDF e áudio</title>
      <div className="relative isolate">
        <div aria-hidden="true" className="stage-light" />
        <Container className="grid gap-10 pt-4 pb-16 md:pt-10 lg:pt-12">
          <div className="rise-in grid gap-5">
            <h1 className="text-title text-fg">Media Tools</h1>
            {error && (
              <Alert variant="error" title="Não deu para abrir">
                {error}
              </Alert>
            )}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
              <ToolSearch shortcut className="min-w-0 flex-1" />
              <FilePickerButton variant="primary" size="lg" icon={Plus} accept={OPEN_ACCEPT} onFiles={open} className="shrink-0 max-sm:w-full">
                Abrir arquivo
              </FilePickerButton>
            </div>
            <p className="text-secondary text-fg-subtle max-lg:hidden">{`Também dá para soltar um arquivo em qualquer ponto da página ou colar com ${pasteShortcut()}.`}</p>
          </div>

          {personal.length > 0 && (
            <Section title="Suas ferramentas" index={1}>
              {(id) => <ToolTiles tools={personal} labelledBy={id} />}
            </Section>
          )}
          <Section title="Categorias" index={2}>
            {(id) => <CategoryStrip labelledBy={id} />}
          </Section>
          <Section title="Em destaque" index={3}>
            {(id) => <ToolGrid tools={FEATURED_TOOLS} labelledBy={id} />}
          </Section>
        </Container>
      </div>

      <FileActionSheet opened={opened} onClose={close} onChooseAnother={open} />
      <PageDropOverlay active={dragging} />
    </>
  )
}
