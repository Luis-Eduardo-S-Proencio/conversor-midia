import { Plus } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { categoryInfo, type Category } from '../app/tool-catalog'
import { pageSections, toolsOnPage } from '../app/tool-sections'
import { Container } from '../components/layout/Container'
import { CategoryEmblem } from '../components/tool/CategoryEmblem'
import { CATEGORY_ICONS } from '../components/layout/nav-items'
import { PhoneStage } from '../components/layout/PhoneStage'
import { FilePickerButton } from '../components/tool/FilePickerButton'
import { PageDropOverlay } from '../components/tool/PageDropOverlay'
import { ToolApps } from '../components/tool/ToolApps'
import { ToolGrid } from '../components/tool/ToolGrid'
import { ToolPairs } from '../components/tool/ToolPairs'
import { ToolTiles } from '../components/tool/ToolTiles'
import { usePageFileDrop } from '../components/tool/usePageFileDrop'
import { usePasteFiles } from '../components/tool/usePasteFiles'
import { Alert } from '../components/ui/Alert'
import { riseIndex } from '../components/ui/rise-index'
import { ToolIcon } from '../components/ui/ToolIcon'
import { useMediaQuery } from '../components/ui/useMediaQuery'
import { AUDIO_ACCEPT, IMAGE_ACCEPT, OPEN_ACCEPT, PDF_ACCEPT, VIDEO_ACCEPT } from '../features/open/accept'
import { FileActionSheet } from '../features/open/FileActionSheet'
import { useOpenMedia } from '../features/open/useOpenMedia'
import { PHONE_HOME } from './home/home-layout'

interface OpenText {
  button: string
  accept: string
  formats: string
}

const OPEN: Partial<Record<Category, OpenText>> = {
  image: { button: 'Abrir imagens', accept: IMAGE_ACCEPT, formats: 'JPG, PNG, WEBP, HEIC, AVIF, GIF, BMP e TIFF.' },
  video: { button: 'Abrir vídeo', accept: VIDEO_ACCEPT, formats: 'MP4, MOV, WEBM e MKV.' },
  document: { button: 'Abrir PDF', accept: PDF_ACCEPT, formats: 'PDF, Word (DOC e DOCX), Excel (XLS e XLSX) e PowerPoint (PPT e PPTX).' },
  audio: { button: 'Abrir áudio', accept: AUDIO_ACCEPT, formats: 'MP3, WAV, M4A, AAC, OGG e FLAC.' },
}

/**
 * No celular, como o Início: o emblema e o nome, o botão de abrir na largura toda e as ferramentas como aplicativos
 * em um painel (com título, um para cada grupo dos Utilitários e um para as seções em pares), com os formatos aceitos
 * no fim.
 */
function PhoneCategory({ category, alert, openButton }: { category: Category; alert: ReactNode; openButton: ReactNode }) {
  const info = categoryInfo(category)
  const open = OPEN[category]
  const sections = pageSections(category)
  // Com título próprio: os grupos dos Utilitários, os com nome (Planilhas, PDF) e as seções em pares (Converter PDF). O resto, em um painel só.
  const titled = category === 'utility' ? sections : sections.filter((section) => section.groups || section.named)
  const together = sections.filter((section) => !titled.includes(section)).flatMap((section) => section.tools)
  const baseId = useId()
  const titleId = `${baseId}-titulo`
  const panel = 'tone-panel rise-in grid gap-1 px-2.5 pb-4 max-[22rem]:px-1 sm:px-5 sm:pb-5'

  return (
    <Container className="grid gap-5 pt-4 pb-12">
      <div className="rise-in grid gap-5">
        <div className="flex items-center gap-3">
          <CategoryEmblem category={category} />
          <h1 id={titleId} className="text-title text-fg">
            {info.title}
          </h1>
        </div>
        {alert}
        {openButton}
      </div>

      <div data-tone={category} className="grid gap-3">
        {together.length > 0 && (
          <div className={`${panel} pt-3 sm:pt-5`} style={riseIndex(1)}>
            <ToolApps tools={together} labelledBy={titleId} />
          </div>
        )}
        {titled.map((section, index) => (
          <section key={section.id} aria-labelledby={`${baseId}-${section.id}`} className={`${panel} pt-2`} style={riseIndex(index + (together.length > 0 ? 2 : 1))}>
            <h2 id={`${baseId}-${section.id}`} className="flex min-h-12 items-center px-1 text-section text-fg">
              {section.title}
            </h2>
            {section.groups ? <ToolPairs groups={section.groups} apps /> : <ToolApps tools={section.tools} labelledBy={`${baseId}-${section.id}`} />}
          </section>
        ))}
      </div>

      {open && <p className="text-caption text-fg-subtle">{`Formatos aceitos: ${open.formats}`}</p>}
    </Container>
  )
}

/**
 * Página de uma categoria no computador e no tablet: a apresentação na cor dela (o que dá para abrir e quantas ferramentas há), as
 * principais e, compactas, as outras, juntas pelo editor em que vão entrar. Soltar e colar valem em qualquer
 * ponto da página. No celular, vale `PhoneCategory` (mesma regra do Início).
 */
export function CategoryPage({ category }: { category: Category }) {
  const info = categoryInfo(category)
  const open = OPEN[category]
  const count = toolsOnPage(category).length
  const baseId = useId()
  const media = useOpenMedia()
  const dragging = usePageFileDrop(media.open, true)
  usePasteFiles(media.open, true)
  const phone = useMediaQuery(PHONE_HOME)

  const openButton = (className: string) => open && (
    <FilePickerButton variant="primary" size="lg" icon={Plus} accept={category === 'document' ? `${open.accept},${OPEN_ACCEPT}` : open.accept} onFiles={media.open} className={className}>
      {open.button}
    </FilePickerButton>
  )
  const alert = media.error && (
    <Alert variant="error" title="Não foi possível abrir" className="lg:col-span-2">
      {media.error}
    </Alert>
  )

  const desktop = (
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
        {openButton('max-sm:w-full sm:justify-self-start')}
        {alert}
      </header>

      {pageSections(category).map((section, index) => {
        const titleId = `${baseId}-${section.id}`
        const List = section.main ? ToolGrid : ToolTiles
        return (
          <section key={section.id} aria-labelledby={titleId} className="rise-in grid gap-3" style={riseIndex(index + 1)}>
            <h2 id={titleId} className="text-section text-fg">
              {section.title}
            </h2>
            {section.groups ? <ToolPairs groups={section.groups} /> : <List tools={section.tools} labelledBy={titleId} />}
          </section>
        )
      })}
    </Container>
  )

  return (
    <>
      <title>{`${info.title} · Moldak`}</title>
      {phone ? (
        <PhoneStage category={category}>
          <PhoneCategory category={category} alert={alert} openButton={openButton('w-full rounded-full!')} />
        </PhoneStage>
      ) : (
        desktop
      )}

      <FileActionSheet opened={media.opened} onClose={media.close} onChooseAnother={media.open} />
      <PageDropOverlay active={dragging} />
    </>
  )
}
