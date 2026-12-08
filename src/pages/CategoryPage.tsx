import { Plus } from 'lucide-react'
import { useId } from 'react'
import { categoryInfo, type Category } from '../app/tool-catalog'
import { pageSections, toolsOnPage } from '../app/tool-sections'
import { Container } from '../components/layout/Container'
import { CATEGORY_ICONS } from '../components/layout/nav-items'
import { FilePickerButton } from '../components/tool/FilePickerButton'
import { PageDropOverlay } from '../components/tool/PageDropOverlay'
import { ToolGrid } from '../components/tool/ToolGrid'
import { ToolTiles } from '../components/tool/ToolTiles'
import { usePageFileDrop } from '../components/tool/usePageFileDrop'
import { usePasteFiles } from '../components/tool/usePasteFiles'
import { Alert } from '../components/ui/Alert'
import { riseIndex } from '../components/ui/rise-index'
import { ToolIcon } from '../components/ui/ToolIcon'
import { AUDIO_ACCEPT, IMAGE_ACCEPT, OPEN_ACCEPT, PDF_ACCEPT, VIDEO_ACCEPT } from '../features/open/accept'
import { FileActionSheet } from '../features/open/FileActionSheet'
import { useOpenMedia } from '../features/open/useOpenMedia'

interface OpenText {
  button: string
  accept: string
  formats: string
}

const OPEN: Partial<Record<Category, OpenText>> = {
  image: { button: 'Abrir imagens', accept: IMAGE_ACCEPT, formats: 'JPG, PNG, WEBP, HEIC, AVIF, GIF, BMP e TIFF, até 50 MB cada.' },
  video: { button: 'Abrir vídeo', accept: VIDEO_ACCEPT, formats: 'MP4, MOV, WEBM e MKV, até 1 GB.' },
  document: { button: 'Abrir PDF', accept: PDF_ACCEPT, formats: 'PDF até 100 MB e 500 páginas. Word, Excel e PowerPoint em DOCX, XLSX e PPTX.' },
  audio: { button: 'Abrir áudio', accept: AUDIO_ACCEPT, formats: 'MP3, WAV, M4A, AAC, OGG e FLAC, até 300 MB.' },
}

/**
 * Página de uma categoria: a apresentação na cor dela (o que dá para abrir e quantas ferramentas há), as
 * principais e, compactas, as outras, juntas pelo editor em que vão entrar. Soltar e colar valem em qualquer
 * ponto da página.
 */
export function CategoryPage({ category }: { category: Category }) {
  const info = categoryInfo(category)
  const open = OPEN[category]
  const count = toolsOnPage(category).length
  const baseId = useId()
  const media = useOpenMedia()
  const dragging = usePageFileDrop(media.open, true)
  usePasteFiles(media.open, true)

  return (
    <>
      <title>{`${info.title} · Media Tools`}</title>
      <Container className="grid gap-8 pt-3 pb-12 md:pt-8 lg:gap-10 lg:pt-10">
        <header
          data-tone={category}
          className="rise-in relative isolate grid gap-5 overflow-hidden rounded-2xl border border-border bg-surface-1 p-5 md:p-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-10 lg:p-8"
        >
          <span aria-hidden="true" className="spotlight-glow" />
          <div className="flex items-start gap-4 md:gap-5">
            <ToolIcon icon={CATEGORY_ICONS[category]} tone={category} size="xl" className="max-sm:hidden" />
            <div className="grid min-w-0 gap-2">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h1 className="text-title text-fg">{info.title}</h1>
                <p className="text-caption text-fg-subtle tabular-nums">{`${count} ferramentas`}</p>
              </div>
              <p className="max-w-text text-body text-fg-muted">
                {info.description} {open?.formats}
              </p>
            </div>
          </div>
          {open && (
            <FilePickerButton variant="primary" size="lg" icon={Plus} accept={category === 'document' ? `${open.accept},${OPEN_ACCEPT}` : open.accept} onFiles={media.open} className="max-sm:w-full sm:justify-self-start">
              {open.button}
            </FilePickerButton>
          )}
          {media.error && (
            <Alert variant="error" title="Não deu para abrir" className="lg:col-span-2">
              {media.error}
            </Alert>
          )}
        </header>

        {pageSections(category).map((section, index) => {
          const titleId = `${baseId}-${section.id}`
          const List = section.main ? ToolGrid : ToolTiles
          return (
            <section key={section.id} aria-labelledby={titleId} className="rise-in grid gap-3" style={riseIndex(index + 1)}>
              <h2 id={titleId} className="text-section text-fg">
                {section.title}
              </h2>
              <List tools={section.tools} labelledBy={titleId} />
            </section>
          )
        })}
      </Container>

      <FileActionSheet opened={media.opened} onClose={media.close} onChooseAnother={media.open} />
      <PageDropOverlay active={dragging} />
    </>
  )
}
