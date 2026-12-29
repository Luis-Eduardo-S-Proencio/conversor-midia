import { Rewind, Snowflake, VolumeX } from 'lucide-react'
import { cx } from '../../../components/ui/cx'
import { Icon } from '../../../components/ui/Icon'
import { speedLabel } from '../../../core/video/effects'
import { isFreeze, type Piece, type Tile } from '../../../core/video/timeline'
import { thumbnailAt, type ThumbnailSet } from './settings'

interface PieceTilesProps {
  tiles: readonly Tile[]
  thumbnails: ThumbnailSet
  tileWidth: number
  height: number
}

/** As miniaturas à vista de um pedaço, cada uma um recorte da imagem que tem todas. */
export function PieceTiles({ tiles, thumbnails, tileWidth, height }: PieceTilesProps) {
  return tiles.map((tile) => {
    const shown = thumbnailAt(thumbnails, tile.source)
    if (!shown) return null
    const { sheet, cell } = shown
    return (
      <span
        key={tile.left}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bg-no-repeat"
        style={{
          left: tile.left,
          width: tileWidth,
          height,
          backgroundImage: `url(${sheet.url})`,
          backgroundSize: `${tileWidth * sheet.count}px ${(tileWidth * sheet.height) / sheet.width}px`,
          backgroundPosition: `${-cell * tileWidth}px center`,
        }}
      />
    )
  })
}

/** O que o pedaço tem de diferente, à vista no canto dele: velocidade, ao contrário, quadro parado e, no celular, sem áudio. */
export function PieceBadge({ piece, muted = false, bottom = false }: { piece: Piece; muted?: boolean; bottom?: boolean }) {
  const frozen = isFreeze(piece)
  if (!frozen && piece.speed === 1 && !piece.reverse && !muted) return null
  return (
    <span aria-hidden="true" className={cx('pointer-events-none absolute left-1 z-10 flex items-center gap-0.5 rounded-sm bg-bg/80 px-1 text-[11px] leading-4 font-medium tabular-nums text-fg', bottom ? 'bottom-1' : 'top-1')}>
      {frozen ? <Icon icon={Snowflake} size="sm" className="size-3" /> : piece.reverse && <Icon icon={Rewind} size="sm" className="size-3" />}
      {!frozen && piece.speed !== 1 && speedLabel(piece.speed)}
      {!frozen && muted && <Icon icon={VolumeX} size="sm" className="size-3" />}
    </span>
  )
}
