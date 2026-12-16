import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '../../../components/ui/Button'
import { NUMBER_GRAY, NUMBER_SIZE, numberBaseline, planImagePages, type ImagePage, type ImagePageSize } from '../../../core/pdf/image-pages'
import type { KitFile, WorkspaceProps } from '../../kit/types'
import { imagePagesOptions, isImageSize, type ConvertInfo, type ConvertSettings, type ImageSize } from './conversions'

const SIZE_NAMES: Record<ImagePageSize, string> = { a4: 'A4', a5: 'A5', a3: 'A3', letter: 'Carta', legal: 'Ofício', image: 'do tamanho da imagem' }
const percent = (value: number, total: number) => `${(value / total) * 100}%`
const gray = Math.round(NUMBER_GRAY * 255)

interface PageViewProps {
  page: ImagePage
  images: ReadonlyArray<KitFile<ConvertInfo>>
  margin: number
  label: string
}

/** Uma página como sairá no PDF: o mesmo plano, em porcentagens da página. */
function PageView({ page, images, margin, label }: PageViewProps) {
  return (
    <div
      role="img"
      aria-label={label}
      className="relative overflow-hidden bg-paper shadow-sm [container-type:inline-size]"
      style={{ aspectRatio: `${page.width} / ${page.height}`, width: `min(100cqw, calc(100cqh * ${page.width / page.height}))` }}
    >
      {page.images.map(({ index, cell, image }) => {
        const url = images[index]?.thumbnailUrl
        return (
          <div key={index} className="absolute overflow-hidden" style={{ left: percent(cell.x, page.width), top: percent(cell.y, page.height), width: percent(cell.width, page.width), height: percent(cell.height, page.height) }}>
            {url ? (
              <img
                src={url}
                alt=""
                draggable={false}
                className="absolute max-w-none"
                style={{ left: percent(image.x - cell.x, cell.width), top: percent(image.y - cell.y, cell.height), width: percent(image.width, cell.width), height: percent(image.height, cell.height) }}
              />
            ) : (
              <span className="absolute inset-0 bg-surface-3" />
            )}
          </div>
        )
      })}
      {page.number !== null && (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 text-center leading-none"
          // A cor do número é a que vai para o arquivo (um dado da página, não da interface).
          style={{ top: percent(numberBaseline(page, margin) - NUMBER_SIZE * 0.75, page.height), fontSize: `${(NUMBER_SIZE / page.width) * 100}cqw`, color: `rgb(${gray} ${gray} ${gray})`, fontFamily: 'Helvetica, Arial, sans-serif' }}
        >
          {page.number}
        </span>
      )}
    </div>
  )
}

/**
 * Imagens para PDF: a página que vai sair, desenhada pelo plano do arquivo (`planImagePages`), que muda na hora com as
 * opções. Uma página por vez, com anterior e próxima; no celular, fica presa no alto enquanto as opções rolam.
 */
export function ImagePagesPreview<O extends ConvertSettings>({ files, options }: Pick<WorkspaceProps<O, ConvertInfo>, 'files' | 'options'>) {
  const [wanted, setWanted] = useState(0)
  const images = files.filter((item): item is KitFile<ConvertInfo> & { info: ImageSize } => isImageSize(item.info))
  const settings = imagePagesOptions(options)
  const pages = planImagePages(
    images.map((item) => item.info),
    settings,
  )
  const current = Math.min(wanted, Math.max(0, pages.length - 1))
  const page = pages[current]
  if (!page) return null
  const count = page.images.length
  const shape = settings.size === 'image' ? '' : page.width > page.height ? ', paisagem' : ', retrato'
  const label = `Página ${current + 1} de ${pages.length}: ${count} ${count === 1 ? 'imagem' : 'imagens'}, ${SIZE_NAMES[settings.size]}${shape}`
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-secondary tabular-nums text-fg-muted" aria-live="polite">
          Página {current + 1} de {pages.length}
        </p>
        <div className="flex items-center gap-1">
          <IconButton icon={ChevronLeft} label="Página anterior" disabled={current === 0} onClick={() => setWanted(current - 1)} />
          <IconButton icon={ChevronRight} label="Próxima página" tooltipAlign="end" disabled={current >= pages.length - 1} onClick={() => setWanted(current + 1)} />
        </div>
      </div>
      <div className="h-[var(--preview-max-h,55dvh)] min-h-[var(--preview-min-h,16rem)] rounded-lg bg-surface-2 p-3 [container-type:size]">
        <div className="grid size-full place-items-center">
          <PageView page={page} images={images} margin={settings.margin} label={label} />
        </div>
      </div>
    </div>
  )
}
