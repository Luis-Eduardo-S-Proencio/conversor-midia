import { ChevronRight, Plus } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useUsedTools } from '../app/recent-tools'
import { CATEGORIES, FEATURED_TOOLS } from '../app/tool-catalog'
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
import { OPEN_ACCEPT } from '../features/open/accept'
import { FileActionSheet } from '../features/open/FileActionSheet'
import { useOpenMedia } from '../features/open/useOpenMedia'
import { DropPanel } from './home/DropPanel'

/** Quantas aparecem em "Mais usadas": duas linhas no computador. */
const POPULAR = 6

function Section({ title, children }: { title: string; children: (titleId: string) => ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="grid content-start gap-3">
      <h2 id={id} className="text-section text-fg">
        {title}
      </h2>
      {children(id)}
    </section>
  )
}

/** Categorias: o ícone, o nome e uma linha do que há nela. */
function CategoryList({ labelledBy }: { labelledBy: string }) {
  return (
    <ul aria-labelledby={labelledBy} className="grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-5">
      {CATEGORIES.map((category) => (
        <li key={category.id} className="min-w-0 sm:last:odd:col-span-2 lg:last:odd:col-span-1">
          <TransitionLink
            to={category.to}
            direction="tab"
            className="pressable group flex h-full items-center gap-3.5 rounded-lg border border-border bg-surface-1 px-4 py-3 hover:pointer-fine:border-border-strong hover:pointer-fine:bg-surface-2 active:bg-surface-3 lg:flex-col lg:items-start lg:gap-4 lg:p-5"
          >
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-md bg-surface-3 text-fg transition-colors duration-(--dur-1) group-hover:pointer-fine:bg-surface-hover">
              <Icon icon={CATEGORY_ICONS[category.id]} />
            </span>
            <span className="grid min-w-0 flex-1 content-start gap-0.5">
              <span className="text-label font-semibold text-fg">{category.title}</span>
              <span className="text-secondary text-fg-muted">{category.summary}</span>
            </span>
            <Icon icon={ChevronRight} size="sm" className="text-fg-subtle lg:hidden" />
          </TransitionLink>
        </li>
      ))}
    </ul>
  )
}

/**
 * Início: painel de acesso rápido. Pesquisa, abrir um arquivo (que leva a "O que fazer com este arquivo?"), as
 * recentes neste aparelho, as categorias e as mais usadas. Soltar e colar valem em qualquer ponto da página.
 */
export function HomePage() {
  const { opened, error, open, close } = useOpenMedia()
  const dragging = usePageFileDrop(open, true)
  usePasteFiles(open, true)
  const { recent, frequent } = useUsedTools()
  // As da própria pessoa, completadas com as mais procuradas.
  const popular = [...frequent, ...FEATURED_TOOLS.filter((tool) => !frequent.includes(tool))].slice(0, POPULAR)

  return (
    <>
      <title>Media Tools · Ferramentas para imagens, vídeos, PDF e áudio</title>
      <Container className="grid gap-10 pt-3 pb-12 md:pt-8 lg:gap-12 lg:pt-10">
        <section aria-labelledby="home-title" className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-stretch lg:gap-10">
          <div className="grid content-center gap-6">
            <div className="grid gap-2">
              <h1 id="home-title" className="text-display text-fg">
                Todas as ferramentas para seus arquivos
              </h1>
              <p className="text-body text-fg-muted">Imagens, vídeos, PDF e áudio. Tudo é feito no seu aparelho: nada é enviado.</p>
            </div>
            {error && (
              <Alert variant="error" title="Não deu para abrir">
                {error}
              </Alert>
            )}
            <ToolSearch shortcut />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <FilePickerButton variant="primary" size="lg" icon={Plus} accept={OPEN_ACCEPT} onFiles={open} className="max-sm:w-full">
                Abrir arquivo
              </FilePickerButton>
              <p className="text-secondary text-fg-subtle max-lg:hidden">{`ou cole com ${pasteShortcut()}`}</p>
            </div>
          </div>
          <DropPanel onFiles={open} dragging={dragging} className="max-lg:hidden" />
        </section>

        {recent.length > 0 && <Section title="Usadas recentemente">{(id) => <ToolTiles tools={recent} labelledBy={id} />}</Section>}
        <Section title="Categorias">{(id) => <CategoryList labelledBy={id} />}</Section>
        <Section title="Mais usadas">{(id) => <ToolGrid tools={popular} labelledBy={id} />}</Section>
      </Container>

      <FileActionSheet opened={opened} onClose={close} onChooseAnother={open} />
      <PageDropOverlay active={dragging} />
    </>
  )
}
