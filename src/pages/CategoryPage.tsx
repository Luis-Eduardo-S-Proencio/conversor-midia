import { Plus } from 'lucide-react'
import { useId } from 'react'
import { categoryInfo, toolsInGroup, type Category } from '../app/tool-catalog'
import { Container } from '../components/layout/Container'
import { FilePickerButton } from '../components/tool/FilePickerButton'
import { PageDropOverlay } from '../components/tool/PageDropOverlay'
import { ToolGrid } from '../components/tool/ToolGrid'
import { usePageFileDrop } from '../components/tool/usePageFileDrop'
import { usePasteFiles } from '../components/tool/usePasteFiles'
import { Alert } from '../components/ui/Alert'
import { AUDIO_ACCEPT, IMAGE_ACCEPT, OPEN_ACCEPT, PDF_ACCEPT, VIDEO_ACCEPT } from '../features/open/accept'
import { FileActionSheet } from '../features/open/FileActionSheet'
import { useOpenMedia } from '../features/open/useOpenMedia'

interface OpenText {
  button: string
  accept: string
  formats: string
}

const OPEN: Partial<Record<Category, OpenText>> = {
  image: { button: 'Abrir imagens', accept: IMAGE_ACCEPT, formats: 'JPG, PNG, WEBP, HEIC, AVIF, GIF e BMP, até 50 MB cada.' },
  video: { button: 'Abrir vídeo', accept: VIDEO_ACCEPT, formats: 'MP4, MOV e WEBM, até 1 GB.' },
  document: { button: 'Abrir PDF', accept: PDF_ACCEPT, formats: 'PDF até 100 MB e 500 páginas. Word, Excel e PowerPoint em DOCX, XLSX e PPTX.' },
  audio: { button: 'Abrir áudio', accept: AUDIO_ACCEPT, formats: 'MP3, WAV, M4A, AAC, OGG e FLAC, até 300 MB.' },
}

/**
 * Página de uma categoria: o que dá para abrir, atalhos para os grupos e as ferramentas agrupadas pela
 * finalidade. Soltar e colar valem em qualquer ponto da página.
 */
export function CategoryPage({ category }: { category: Category }) {
  const info = categoryInfo(category)
  const open = OPEN[category]
  const baseId = useId()
  const media = useOpenMedia()
  const dragging = usePageFileDrop(media.open, true)
  usePasteFiles(media.open, true)

  return (
    <>
      <title>{`${info.title} · Media Tools`}</title>
      <Container className="grid gap-8 pt-3 pb-12 md:pt-8 lg:gap-10 lg:pt-10">
        <header className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div className="grid gap-2">
            <h1 className="text-title text-fg">{info.title}</h1>
            <p className="max-w-text text-body text-fg-muted">
              {info.description} {open?.formats}
            </p>
          </div>
          {open && (
            <FilePickerButton variant="primary" size="lg" icon={Plus} accept={category === 'document' ? `${open.accept},${OPEN_ACCEPT}` : open.accept} onFiles={media.open} className="max-sm:w-full">
              {open.button}
            </FilePickerButton>
          )}
          {media.error && (
            <Alert variant="error" title="Não deu para abrir" className="lg:col-span-2">
              {media.error}
            </Alert>
          )}
        </header>

        {info.groups.length > 1 && (
          <nav aria-label={`Grupos de ${info.title}`} className="scroller-x -mx-(--gutter) px-(--gutter)">
            {info.groups.map((group) => (
              <a
                key={group.id}
                href={`#${group.id}`}
                className="pressable flex h-11 shrink-0 items-center rounded-full border border-border-strong bg-surface-1 px-4 text-sm font-medium whitespace-nowrap text-fg-muted hover:bg-surface-2 hover:text-fg"
              >
                {group.title}
              </a>
            ))}
          </nav>
        )}

        {info.groups.map((group) => (
          <section key={group.id} id={group.id} tabIndex={-1} aria-labelledby={`${baseId}-${group.id}`} className="grid scroll-mt-24 gap-3 focus:outline-none">
            <h2 id={`${baseId}-${group.id}`} className="text-section text-fg">
              {group.title}
            </h2>
            <ToolGrid tools={toolsInGroup(category, group.id)} labelledBy={`${baseId}-${group.id}`} />
          </section>
        ))}
      </Container>

      <FileActionSheet opened={media.opened} onClose={media.close} onChooseAnother={media.open} />
      <PageDropOverlay active={dragging} />
    </>
  )
}
