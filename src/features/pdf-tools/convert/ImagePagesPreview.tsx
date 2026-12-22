import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '../../../components/ui/Button'
import { DIGIT_HEIGHT, NUMBER_GRAY, planImagePages, type ImagePage, type ImagePageSize } from '../../../core/pdf/image-pages'
import type { KitFile, WorkspaceProps } from '../../kit/types'
import { imagePagesOptions, isImageSize, type ConvertInfo, type ConvertSettings, type ImageSize } from './conversions'
import { usePageSwipe } from './usePageSwipe'

const SIZE_NAMES: Record<ImagePageSize, string> = { a4: 'A4', a5: 'A5', a3: 'A3', letter: 'Carta', legal: 'Ofício', image: 'do tamanho da imagem' }
const percent = (value: number, total: number) => `${(value / total) * 100}%`
const gray = Math.round(NUMBER_GRAY * 255)

interface PageViewProps {
  page: ImagePage
  images: ReadonlyArray<KitFile<ConvertInfo>>
  label: string
}

function pageLabel(page: ImagePage, index: number, total: number, size: ImagePageSize): string {
  const count = page.images.length
  const shape = size === 'image' ? '' : page.width > page.height ? ', paisagem' : ', retrato'
  return `Página ${index + 1} de ${total}: ${count} ${count === 1 ? 'imagem' : 'imagens'}, ${SIZE_NAMES[size]}${shape}${page.number === null ? '' : ', com o número da página embaixo'}`
}

/** Uma página como sairá no PDF: o mesmo plano, em porcentagens da página. */
function PageView({ page, images, label }: PageViewProps) {
  const { number } = page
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
      {number !== null && (
        <span
          aria-hidden="true"
          data-page-number
          // Na prévia pequena (celular), a letra no tamanho de verdade seria um pontinho: há um mínimo que dá para ler.
          // Aí ela pode passar da faixa, e o fundo de papel a separa da imagem.
          className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-sm bg-paper px-1 leading-none"
          // A cor do número é a que vai para o arquivo (um dado da página, não da interface).
          style={{
            top: `min(${percent(number.baseline - (number.size * DIGIT_HEIGHT) / 2, page.height)}, calc(100% - 0.4rem))`,
            fontSize: `max(0.6875rem, ${(number.size / page.width) * 100}cqw)`,
            color: `rgb(${gray} ${gray} ${gray})`,
            fontFamily: 'Helvetica, Arial, sans-serif',
          }}
        >
          {number.value}
        </span>
      )}
    </div>
  )
}

/**
 * Imagens para PDF: a página que vai sair, desenhada pelo plano do arquivo (`planImagePages`), que muda na hora com as
 * opções. Uma página por vez, com anterior e próxima, ou arrastando com o dedo; no celular, fica presa no alto enquanto
 * as opções rolam.
 */
export function ImagePagesPreview<O extends ConvertSettings>({ files, options }: Pick<WorkspaceProps<O, ConvertInfo>, 'files' | 'options'>) {
  const [wanted, setWanted] = useState(0)
  const images = files.filter((item): item is KitFile<ConvertInfo> & { info: ImageSize } => isImageSize(item.info))
  const settings = imagePagesOptions(options)
  const pages = planImagePages(
    images.map((item) => item.info),
    settings,
  )
  const last = Math.max(0, pages.length - 1)
  const current = Math.min(wanted, last)
  const turn = (step: number) => setWanted(Math.min(last, Math.max(0, current + step)))
  const { track, touching, handlers } = usePageSwipe({ previous: current > 0, next: current < last }, turn)
  if (pages.length === 0) return null
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-secondary tabular-nums text-fg-muted" aria-live="polite">
          Página {current + 1} de {pages.length}
        </p>
        <div className="flex items-center gap-1">
          <IconButton icon={ChevronLeft} label="Página anterior" disabled={current === 0} onClick={() => turn(-1)} />
          <IconButton icon={ChevronRight} label="Próxima página" tooltipAlign="end" disabled={current === last} onClick={() => turn(1)} />
        </div>
      </div>
      <div {...handlers} className="h-[var(--preview-max-h,55dvh)] min-h-[var(--preview-min-h,16rem)] touch-pan-y touch-pinch-zoom overflow-hidden rounded-lg bg-surface-2 p-3 select-none [container-type:size]">
        <div ref={track} className="relative size-full">
          {(touching ? [current - 1, current, current + 1] : [current]).map((index) => {
            const page = pages[index]
            if (!page) return null
            const side = index - current
            return (
              // As vizinhas ficam fora da área à vista, a uma largura inteira dela (o conteúdo e as duas folgas de 0,75rem).
              <div key={index} aria-hidden={side !== 0} className="absolute inset-0 grid place-items-center" style={side === 0 ? undefined : { transform: `translateX(calc(${side} * (100% + 1.5rem)))` }}>
                <PageView page={page} images={images} label={pageLabel(page, index, pages.length, settings.size)} />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
