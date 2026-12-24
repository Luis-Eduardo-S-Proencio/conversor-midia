import { Plus } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { categoryInfo, type Category } from '../app/tool-catalog'
import { pageSections } from '../app/tool-sections'
import { Container } from '../components/layout/Container'
import { CategoryEmblem } from '../components/tool/CategoryEmblem'
import { PhoneStage } from '../components/layout/PhoneStage'
import { FilePickerButton } from '../components/tool/FilePickerButton'
import { PageDropOverlay } from '../components/tool/PageDropOverlay'
import { ToolApps } from '../components/tool/ToolApps'
import { ToolPairs } from '../components/tool/ToolPairs'
import { usePageFileDrop } from '../components/tool/usePageFileDrop'
import { usePasteFiles } from '../components/tool/usePasteFiles'
import { Alert } from '../components/ui/Alert'
import { riseIndex } from '../components/ui/rise-index'
import { useMediaQuery } from '../components/ui/useMediaQuery'
import { AUDIO_ACCEPT, IMAGE_ACCEPT, OPEN_ACCEPT, PDF_ACCEPT, VIDEO_ACCEPT } from '../features/open/accept'
import { FileActionSheet } from '../features/open/FileActionSheet'
import { useOpenMedia } from '../features/open/useOpenMedia'
import { DesktopCategory } from './category/DesktopCategory'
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
 * Página de uma categoria: no computador e no tablet, `DesktopCategory`; no celular, `PhoneCategory` (mesma regra do
 * Início). Soltar e colar valem em qualquer ponto da página.
 */
export function CategoryPage({ category }: { category: Category }) {
  const info = categoryInfo(category)
  const open = OPEN[category]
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
    <Alert variant="error" title="Não foi possível abrir" className="md:col-span-2">
      {media.error}
    </Alert>
  )

  return (
    <>
      <title>{`${info.title} · Moldak`}</title>
      {phone ? (
        <PhoneStage category={category}>
          <PhoneCategory category={category} alert={alert} openButton={openButton('w-full rounded-full!')} />
        </PhoneStage>
      ) : (
        <DesktopCategory category={category} formats={open?.formats} alert={alert} openButton={openButton('rounded-full! px-6.5!')} />
      )}

      <FileActionSheet opened={media.opened} onClose={media.close} onChooseAnother={media.open} />
      <PageDropOverlay active={dragging} />
    </>
  )
}
